"""Estúdio · neon do teto (L1) e cor neutra (L2), com carro sintético: o verde da parede e o neon
saem; seta acesa, placa dourada e carro de cor verde/amarela ficam como estão."""

import importlib.util
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

TEM_DEPENDENCIAS = all(importlib.util.find_spec(m) for m in ("numpy", "scipy", "PIL"))
NEON = (250, 190, 40)
SETA = (255, 170, 30)
PLACA = (205, 175, 95)


def carro(pintura=(200, 200, 205)):
    """Carro de frente 400×240 numa imagem 480×300: neon no teto e no capô, setas acesas nas
    pontas, placa dourada embaixo, vidro com folhagem e reflexo verde na lataria."""
    import numpy as np

    rgb = np.zeros((300, 480, 3), np.uint8)
    alpha = np.zeros((300, 480), np.uint8)
    alpha[40:280, 40:440] = 255
    rgb[40:280, 40:440] = pintura
    rgb[50:110, 90:390] = (30, 70, 35)  # para-brisa com a parede verde atrás
    rgb[42:52, 180:300] = NEON  # neon refletido no teto
    rgb[120:130, 210:270] = NEON  # neon refletido no capô
    rgb[150:162, 45:75] = SETA  # seta acesa (ponta esquerda)
    rgb[150:162, 405:435] = SETA
    rgb[220:250, 200:280] = PLACA
    rgb[170:200, 120:180] = (pintura[0] - 20, pintura[1] + 15, pintura[2] - 20)  # reflexo verde
    return rgb, alpha


@unittest.skipUnless(TEM_DEPENDENCIAS, "grupo 'recorte' não instalado")
class TestNeonDoTeto(unittest.TestCase):
    def test_neon_do_teto_sai_e_o_resto_fica(self):
        import numpy as np

        from studio import glass

        rgb, alpha = carro()
        saida = glass.tratar(rgb, alpha)
        teto = saida["rgb"][44:50, 200:280].astype(int)
        # o teto volta à cor em volta (pintura/vidro): nada de amarelo
        self.assertLess(int(np.abs(teto[..., 0] - teto[..., 2]).max()), 40)
        # capô, setas e placa não são da faixa do teto
        self.assertTrue(np.array_equal(saida["rgb"][150:162, 45:75], rgb[150:162, 45:75]))
        self.assertTrue(np.array_equal(saida["rgb"][220:250, 200:280], rgb[220:250, 200:280]))
        self.assertTrue(np.array_equal(saida["rgb"][122:128, 220:260], rgb[122:128, 220:260]))
        self.assertGreater(saida["relatorio"]["neon_teto"], 0)

    def test_carro_amarelo_nao_e_tocado(self):
        import numpy as np

        from studio import glass

        rgb, alpha = carro(pintura=(235, 200, 40))
        saida = glass.tratar(rgb, alpha)
        self.assertTrue(np.array_equal(saida["rgb"], rgb))
        self.assertFalse(saida["relatorio"]["aplicado"])


@unittest.skipUnless(TEM_DEPENDENCIAS, "grupo 'recorte' não instalado")
class TestCorNeutra(unittest.TestCase):
    def test_verde_sai_e_o_brilho_fica(self):
        import numpy as np

        from studio import despill, glass

        rgb, alpha = carro()
        saida = despill.tratar(rgb, alpha, "perspectiva")["rgb"]
        self.assertLessEqual(int(glass.excesso_de_verde(saida)[alpha > 0].max()), 1)
        # mesma luminância (até arredondamento) no vidro e no reflexo
        for sl in ((slice(60, 100), slice(100, 380)), (slice(170, 200), slice(120, 180))):
            antes = glass.luminancia(rgb[sl]).mean()
            depois = glass.luminancia(saida[sl]).mean()
            self.assertAlmostEqual(float(antes), float(depois), delta=1.5)
        # sem neon no capô fora da foto de frente
        self.assertTrue(np.array_equal(saida[120:130, 210:270], rgb[120:130, 210:270]))

    def test_neon_do_capo_sai_so_na_frente(self):
        import numpy as np

        from studio import despill

        rgb, alpha = carro()
        saida = despill.tratar(rgb, alpha, "simetrica")
        capo = saida["rgb"][121:129, 215:265].astype(int)
        self.assertLess(int(np.abs(capo[..., 0] - capo[..., 2]).max()), 30)
        # setas acesas nas pontas e a placa dourada ficam
        self.assertTrue(np.array_equal(saida["rgb"][150:162, 45:75], rgb[150:162, 45:75]))
        self.assertTrue(np.array_equal(saida["rgb"][150:162, 405:435], rgb[150:162, 405:435]))
        self.assertTrue(np.array_equal(saida["rgb"][220:250, 200:280], rgb[220:250, 200:280]))

    def test_carro_verde_nao_e_tocado(self):
        import numpy as np

        from studio import despill

        rgb, alpha = carro(pintura=(40, 150, 60))
        saida = despill.tratar(rgb, alpha, "perspectiva")
        self.assertTrue(np.array_equal(saida["rgb"], rgb))
        self.assertTrue(saida["relatorio"]["avisos"])

    def test_fora_do_carro_nada_muda(self):
        import numpy as np

        from studio import despill

        rgb, alpha = carro()
        rgb[0:30] = (40, 120, 40)  # parede fora do recorte
        saida = despill.tratar(rgb, alpha, "simetrica")["rgb"]
        self.assertTrue(np.array_equal(saida[0:30], rgb[0:30]))


@unittest.skipUnless(TEM_DEPENDENCIAS, "grupo 'recorte' não instalado")
class TestTetoSemBorrao(unittest.TestCase):
    def teto_escuro(self):
        """Teto preto fino com neon, friso prata logo abaixo e a parede verde em volta (fora do
        recorte): o caso do Sorento de frente."""
        import numpy as np

        rgb = np.zeros((200, 300, 3), np.uint8)
        rgb[:] = (40, 110, 45)  # parede verde (fundo)
        alpha = np.zeros((200, 300), np.uint8)
        alpha[40:190, 30:270] = 255
        rgb[40:190, 30:270] = (190, 190, 195)  # lataria prata
        rgb[40:52, 30:270] = (25, 25, 28)  # teto preto
        rgb[52:58, 30:270] = (215, 215, 220)  # friso prata
        rgb[42:50, 110:190] = NEON  # letreiro refletido no teto
        return rgb, alpha

    def test_neon_vira_teto_escuro_sem_trazer_parede_nem_prata(self):
        import numpy as np

        from studio import glass

        rgb, alpha = self.teto_escuro()
        saida = glass.tratar(rgb, alpha)["rgb"].astype(int)
        neon = saida[43:49, 120:180]
        self.assertLess(int(neon.max()), 80)  # escuro como o teto, nada de prata
        self.assertLess(int(np.abs(neon[..., 1] - neon[..., 0]).max()), 6)  # sem verde da parede
        self.assertLess(int(np.abs(neon[..., 0] - neon[..., 2]).max()), 6)  # sem amarelo

    def test_friso_prata_continua_nitido(self):
        import numpy as np

        from studio import glass

        rgb, alpha = self.teto_escuro()
        saida = glass.tratar(rgb, alpha)["rgb"].astype(int)
        # a passagem teto preto → friso prata continua um degrau, não uma rampa borrada
        self.assertTrue(np.array_equal(saida[53:58, 120:180], rgb[53:58, 120:180].astype(int)))
        self.assertLess(int(saida[51, 150].max()), 60)

    def test_preencher_com_alpha_ignora_o_fundo(self):
        import numpy as np

        from studio import glass

        rgb, alpha = self.teto_escuro()
        buraco = np.zeros(alpha.shape, bool)
        buraco[38:44, 140:160] = True  # encosta no fundo verde
        saida = glass.preencher(rgb, buraco, 3.0, alpha)[40:44, 140:160].astype(int)
        self.assertLess(int((saida[..., 1] - saida[..., 0]).max()), 6)


if __name__ == "__main__":
    unittest.main()
