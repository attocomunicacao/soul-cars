"""Estúdio · auditor (R2) e reparo (R3) do recorte, com carros sintéticos (sem foto real)."""

import importlib.util
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

TEM_DEPENDENCIAS = all(importlib.util.find_spec(m) for m in ("numpy", "scipy", "PIL"))

PAREDE = (40, 90, 40)
LATARIA = (185, 185, 190)
RETROVISOR = (245, 245, 245)


def carro_sintetico():
    """Foto 400×300 de um "carro" visto de frente sobre parede verde de folhagem (com textura,
    como a da loja): corpo, cabine com teto e dois retrovisores abaixo do teto. Devolve (rgb, alpha)."""
    import numpy as np

    folhas = np.random.default_rng(5).uniform(0.6, 1.4, (300, 400, 1))
    rgb = np.clip(np.array(PAREDE, np.float32) * folhas, 0, 255).astype(np.uint8)
    alpha = np.zeros((300, 400), dtype=np.uint8)
    partes = [
        ((150, 260, 60, 340), LATARIA),  # corpo
        ((80, 150, 110, 290), LATARIA),  # cabine e teto
        ((120, 140, 85, 110), RETROVISOR),  # retrovisor esquerdo
        ((120, 140, 290, 315), RETROVISOR),  # retrovisor direito
    ]
    for (y0, y1, x0, x1), cor in partes:
        rgb[y0:y1, x0:x1] = cor
        alpha[y0:y1, x0:x1] = 255
    return rgb, alpha


@unittest.skipUnless(TEM_DEPENDENCIAS, "grupo 'recorte' não instalado")
class TestAuditor(unittest.TestCase):
    def setUp(self):
        from studio import cutout_audit, cutout_repair, masks

        self.auditor, self.reparo, self.masks = cutout_audit, cutout_repair, masks

    def iou(self, a, b):
        a, b = self.masks.solido(a), self.masks.solido(b)
        return (a & b).sum() / (a | b).sum()

    def test_carro_inteiro_passa_limpo(self):
        # O vale entre o retrovisor e a cabine fica abaixo da faixa do teto: não é teto cortado.
        rgb, alpha = carro_sintetico()
        auditoria = self.auditor.auditar(rgb, alpha, alpha.copy())
        self.assertEqual(auditoria["problemas"], [])
        self.assertFalse(auditoria["bloqueia"])
        self.assertEqual(auditoria["nota"], 1.0)

    def test_teto_cortado_e_achado_e_fechado(self):
        rgb, alpha = carro_sintetico()
        estragado = alpha.copy()
        estragado[80:100, 150:250] = 0  # teto solar recortado como fundo
        auditoria = self.auditor.auditar(rgb, estragado)
        self.assertEqual([p["tipo"] for p in auditoria["problemas"]], ["teto_cortado"])
        self.assertTrue(auditoria["bloqueia"])
        reparo = self.reparo.reparar(rgb, estragado, auditoria)
        self.assertFalse(reparo["auditoria"]["bloqueia"])
        # o reparo termina com limpar_mascara: compara com o carro inteiro também limpo
        from media import background_removal

        self.assertGreater(self.iou(reparo["alpha"], background_removal.limpar_mascara(alpha)), 0.995)

    def test_vao_raso_entre_barras_de_teto_nao_e_erro(self):
        rgb, alpha = carro_sintetico()
        alpha[74:80, 115:130] = 255  # barra de teto esquerda
        alpha[74:80, 270:285] = 255  # barra de teto direita (vão de 6 px = 3% da altura)
        tipos = [p["tipo"] for p in self.auditor.auditar(rgb, alpha)["problemas"]]
        self.assertNotIn("teto_cortado", tipos)

    def test_retrovisor_perdido_volta_pela_segunda_opiniao(self):
        rgb, alpha = carro_sintetico()
        estragado = alpha.copy()
        estragado[120:140, 85:110] = 0
        auditoria = self.auditor.auditar(rgb, estragado, alpha.copy())
        self.assertIn("peca_perdida", [p["tipo"] for p in auditoria["problemas"]])
        reparo = self.reparo.reparar(rgb, estragado, auditoria, alpha.copy())
        self.assertEqual(reparo["alpha"][130, 95], 255)
        self.assertFalse(reparo["auditoria"]["bloqueia"])

    def test_sombra_no_chao_nao_e_peca(self):
        rgb, alpha = carro_sintetico()
        segunda = alpha.copy()
        segunda[260:275, 60:340] = 255  # o outro modelo pegou a sombra junto dos pneus
        rgb[260:275, 60:340] = (20, 20, 20)
        tipos = [p["tipo"] for p in self.auditor.auditar(rgb, alpha, segunda)["problemas"]]
        self.assertNotIn("peca_perdida", tipos)

    def test_sobra_de_parede_e_apagada(self):
        rgb, alpha = carro_sintetico()
        com_sobra = alpha.copy()
        com_sobra[180:230, 340:362] = 255  # pedaço da parede grudado na lateral
        auditoria = self.auditor.auditar(rgb, com_sobra, alpha.copy())
        self.assertIn("sobra_de_fundo", [p["tipo"] for p in auditoria["problemas"]])
        reparo = self.reparo.reparar(rgb, com_sobra, auditoria, alpha.copy())
        self.assertEqual(reparo["alpha"][200, 352], 0)
        self.assertEqual(reparo["alpha"][200, 300], 255)

    def test_carro_cortado_pela_borda_da_foto_bloqueia(self):
        rgb, alpha = carro_sintetico()
        alpha[150:260, 0:60] = 255  # o carro sai da foto pela esquerda
        auditoria = self.auditor.auditar(rgb, alpha)
        self.assertEqual(auditoria["problemas"][0]["tipo"], "carro_cortado_na_foto")
        self.assertTrue(self.reparo.reparar(rgb, alpha, auditoria)["auditoria"]["bloqueia"])

    def test_pneu_raspando_a_beira_de_baixo_nao_bloqueia(self):
        rgb, alpha = carro_sintetico()
        ys, xs = (alpha > 128).nonzero()
        alpha[ys.max() :, 150:155] = 255  # só a base de um pneu encosta embaixo
        tipos = [p["tipo"] for p in self.auditor.auditar(rgb, alpha)["problemas"]]
        self.assertNotIn("carro_cortado_na_foto", tipos)
        alpha[ys.max() :, 100:300] = 255  # a frente inteira sai por baixo: aí bloqueia
        tipos = [p["tipo"] for p in self.auditor.auditar(rgb, alpha)["problemas"]]
        self.assertIn("carro_cortado_na_foto", tipos)

    def test_vidro_semitransparente_vira_opaco(self):
        rgb, alpha = carro_sintetico()
        alpha[95:140, 130:270] = 180  # para-brisa com alfa parcial
        auditoria = self.auditor.auditar(rgb, alpha)
        self.assertIn("vidro_semitransparente", [p["tipo"] for p in auditoria["problemas"]])
        self.assertEqual(self.reparo.reparar(rgb, alpha, auditoria)["alpha"][110, 200], 255)

    def test_retrovisor_solto_volta_mesmo_sem_encostar(self):
        # GLA: retrovisor escuro sobre parede escura vem separado da coluna por um vão de parede.
        rgb, alpha = carro_sintetico()
        segunda = alpha.copy()
        segunda[120:140, 104:110] = 0  # na segunda opinião o retrovisor também está solto (vão de 6 px)
        estragado = alpha.copy()
        estragado[120:140, 85:110] = 0
        auditoria = self.auditor.auditar(rgb, estragado, segunda)
        self.assertIn("peca_perdida", [p["tipo"] for p in auditoria["problemas"]])
        reparo = self.reparo.reparar(rgb, estragado, auditoria, segunda)
        self.assertEqual(reparo["alpha"][130, 92], 255)

    def test_teto_raso_conta_quando_a_segunda_opiniao_confirma(self):
        # Yaris preto: o teto refletindo a parede perdeu uma faixa rasa (abaixo de 3,5% da altura).
        rgb, alpha = carro_sintetico()
        estragado = alpha.copy()
        estragado[80:85, 170:230] = 0  # 5 px = 2,8% da altura do carro
        self.assertNotIn("teto_cortado", [p["tipo"] for p in self.auditor.auditar(rgb, estragado)["problemas"]])
        auditoria = self.auditor.auditar(rgb, estragado, alpha.copy())
        self.assertIn("teto_cortado", [p["tipo"] for p in auditoria["problemas"]])
        self.assertEqual(self.reparo.reparar(rgb, estragado, auditoria, alpha.copy())["alpha"][82, 200], 255)

    def test_resumo_nao_leva_mascara_para_o_json(self):
        import json

        rgb, alpha = carro_sintetico()
        alpha[80:100, 150:250] = 0
        texto = json.dumps(self.auditor.resumo(self.auditor.auditar(rgb, alpha)))
        self.assertIn("teto_cortado", texto)


if __name__ == "__main__":
    unittest.main()
