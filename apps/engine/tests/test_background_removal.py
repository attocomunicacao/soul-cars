"""Recorte de fundo (apps/engine/media/background_removal.py): modelo padrão rápido e limpeza da máscara."""

import importlib.util
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

TEM_DEPENDENCIAS = all(importlib.util.find_spec(m) for m in ("numpy", "scipy", "PIL"))


@unittest.skipUnless(TEM_DEPENDENCIAS, "grupo 'recorte' não instalado")
class TestFundo(unittest.TestCase):
    def setUp(self):
        from media import background_removal as fundo

        self.fundo = fundo

    def test_modelo_padrao_e_o_lite(self):
        # Medido: lite 14 a 24 s por foto (mantém teto e vidros escuros), completo 35 a 60 s,
        # ISNet 2 a 4 s mas corta teto solar. O padrão não pode voltar para o ISNet sem rever isso.
        self.assertEqual(self.fundo.MODELO, "birefnet-general-lite")
        self.assertEqual(self.fundo.MODELO_RAPIDO, "isnet-general-use")
        self.assertEqual(self.fundo.MODELO_QUALIDADE, "birefnet-general")

    def test_numba_sem_jit_para_o_smart_app_control(self):
        # Com JIT, o pymatting (importado pelo rembg) carrega numba/np/ufunc/workqueue.pyd, que o
        # Smart App Control bloqueia: "DLL load failed while importing workqueue".
        import os

        self.assertEqual(os.environ.get("NUMBA_DISABLE_JIT"), "1")

    def test_limpar_mascara_mantem_o_maior_objeto_e_fecha_buracos(self):
        import numpy as np

        alpha = np.zeros((120, 160), dtype=np.uint8)
        alpha[20:100, 20:120] = 255  # o carro
        alpha[50:60, 50:60] = 0  # vidro: buraco dentro do carro
        alpha[5:10, 140:150] = 255  # sobra solta, longe do carro
        saida = self.fundo.limpar_mascara(alpha)
        self.assertEqual(saida[55, 55], 255)  # buraco preenchido
        self.assertEqual(saida[7, 145], 0)  # sobra removida
        self.assertEqual(saida[60, 60], 255)  # carro intacto

    def test_limpar_mascara_mantem_retrovisor_solto_perto_do_carro(self):
        import numpy as np

        alpha = np.zeros((200, 300), dtype=np.uint8)
        alpha[60:180, 40:260] = 255  # o carro
        alpha[70:85, 262:280] = 255  # retrovisor a 2 px do carro, separado por um vão de parede
        alpha[5:12, 5:12] = 255  # sobra pequena e longe
        saida = self.fundo.limpar_mascara(alpha)
        self.assertEqual(saida[78, 270], 255)
        self.assertEqual(saida[8, 8], 0)

    def test_limpar_mascara_nao_fecha_vao_de_parede_entre_retrovisor_e_coluna(self):
        import numpy as np

        alpha = np.zeros((200, 300), dtype=np.uint8)
        alpha[100:180, 40:260] = 255  # corpo
        alpha[40:100, 90:210] = 255  # cabine
        alpha[80:95, 60:84] = 255  # retrovisor encostado no corpo por baixo, vão de parede até a cabine
        alpha[96:100, 60:90] = 255
        saida = self.fundo.limpar_mascara(alpha)
        self.assertEqual(saida[85, 87], 0)  # vão de parede (alfa zero) continua transparente

    def test_limpar_mascara_fecha_fresta_que_o_modelo_ja_achava_carro(self):
        import numpy as np

        alpha = np.zeros((200, 300), dtype=np.uint8)
        alpha[60:180, 40:260] = 255
        alpha[60:70, 140:146] = 90  # fresta no teto com alfa parcial: é carro
        saida = self.fundo.limpar_mascara(alpha)
        self.assertEqual(saida[64, 143], 255)


if __name__ == "__main__":
    unittest.main()
