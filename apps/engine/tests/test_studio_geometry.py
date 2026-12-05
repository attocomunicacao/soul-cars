"""Estúdio · centro do teto (P3) e composição da geometria (P4). Porta dos casos de perspectiva de
tests/car-align.test.ts: teto escorregado volta ao eixo; frente com lateral centraliza pela grade."""

import importlib.util
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

TEM_DEPENDENCIAS = all(importlib.util.find_spec(m) for m in ("numpy", "scipy", "PIL"))
LARGURA, ALTURA = 480, 360


def frente(eixo: int = 240, teto: float = 0.0, lateral: int = 0):
    """Carro de frente: carroceria, cabine (com o alto escorregando `teto` px para a direita, em
    rampa até zero na base da cabine), grade e neblina simétricas em `eixo`; `lateral` px de
    lateral aparecendo à esquerda. Devolve (mascara bool, luminância uint8)."""
    import numpy as np

    y, x = np.mgrid[0:ALTURA, 0:LARGURA]
    dx = np.abs(x - eixo)
    cabine_x = np.abs(x - eixo - teto * np.clip(1 - (y - 70) / 80, 0, 1))
    corpo = (dx <= 140) & (y >= 150) & (y <= 290)
    lado = (x < eixo - 140) & (x >= eixo - 140 - lateral) & (y >= 150) & (y <= 290)
    cabine = (cabine_x <= 105) & (y >= 70) & (y < 150)
    mascara = corpo | lado | cabine
    lum = np.zeros((ALTURA, LARGURA), np.uint8)
    lum[mascara] = 180
    lum[lado] = 120
    lum[corpo & (dx <= 60) & (y >= 190) & (y <= 230)] = 40  # grade
    lum[corpo & (dx >= 90) & (dx <= 110) & (y >= 250) & (y <= 265)] = 60  # neblina
    return mascara, lum


@unittest.skipUnless(TEM_DEPENDENCIAS, "grupo 'recorte' não instalado")
class TestCentroDoTeto(unittest.TestCase):
    def setUp(self):
        from studio import yaw

        self.yaw = yaw

    def test_carro_fotografado_do_centro_nao_mexe(self):
        medida = self.yaw.medir(*frente())
        self.assertFalse(medida["aplicar"])
        self.assertAlmostEqual(medida["base"], 240.5, delta=0.6)

    def test_teto_escorregado_volta_ao_eixo(self):
        for teto in (8, -12):
            with self.subTest(teto=teto):
                medida = self.yaw.medir(*frente(teto=teto))
                self.assertTrue(medida["aplicar"])
                # o topo anda o mesmo tanto, para o lado contrário
                self.assertLessEqual(abs(medida["desvio"] + teto), 2)
                self.assertAlmostEqual(medida["base"], 240.5, delta=0.6)

    def test_frente_com_lateral_centraliza_pela_grade(self):
        # o meio do contorno estaria uns 12 px à esquerda; o eixo é o da grade
        medida = self.yaw.medir(*frente(lateral=25))
        self.assertAlmostEqual(medida["base"], 240.5, delta=1.0)

    def test_rampa_so_mexe_na_parte_de_cima(self):
        d = self.yaw.deslocamentos(300, topo=50, altura=200, desvio=10, limite=0.5)
        self.assertEqual(d[50], 10)
        self.assertAlmostEqual(d[100], 5)
        self.assertEqual(d[150], 0)
        self.assertEqual(d[299], 0)


@unittest.skipUnless(TEM_DEPENDENCIAS, "grupo 'recorte' não instalado")
class TestComposicao(unittest.TestCase):
    def setUp(self):
        from studio import geometry

        self.geometry = geometry

    def test_sem_correcao_devolve_copia(self):
        import numpy as np

        img = np.arange(12, dtype=np.uint8).reshape(3, 4)
        saida = self.geometry.aplicar(img)
        self.assertTrue(np.array_equal(saida, img))
        self.assertIsNot(saida, img)

    def test_giro_igual_ao_do_pil(self):
        import numpy as np
        from PIL import Image

        img = np.zeros((300, 400), np.uint8)
        img[100:200, 120:300] = 200
        for angulo in (2.0, -3.0):
            with self.subTest(angulo=angulo):
                pil = np.array(Image.fromarray(img).rotate(angulo, resample=Image.BILINEAR, expand=True), float)
                meu = self.geometry.aplicar(img, angulo, ordem=1).astype(float)
                h, w = min(pil.shape[0], meu.shape[0]), min(pil.shape[1], meu.shape[1])
                erro = min(
                    np.abs(pil[a : a + h - 1, b : b + w - 1] - meu[c : c + h - 1, d : d + w - 1]).mean()
                    for a in (0, 1)
                    for b in (0, 1)
                    for c in (0, 1)
                    for d in (0, 1)
                )
                self.assertLess(erro, 1.0)

    def test_recorte_e_foto_continuam_sobrepostos(self):
        import numpy as np

        mascara, lum = frente(teto=10)
        alpha = mascara.astype(np.uint8) * 255
        rampa = {"topo": 70, "altura": 220, "desvio": -10, "limite": 0.4}
        a = self.geometry.aplicar(alpha, 1.5, rampa, ordem=0) > 128
        f = self.geometry.aplicar(lum, 1.5, rampa, ordem=0)
        self.assertTrue(np.array_equal(a, f > 0))

    def test_rampa_centraliza_o_teto(self):
        import numpy as np

        from studio import yaw

        mascara, lum = frente(teto=10)
        medida = yaw.medir(mascara, lum)
        rampa = {k: medida[k] for k in ("topo", "altura", "desvio", "limite")}
        corrigida = self.geometry.aplicar(mascara.astype(np.uint8) * 255, 0.0, rampa, ordem=1) > 128
        depois = yaw.medir(corrigida, self.geometry.aplicar(lum, 0.0, rampa, ordem=1))
        self.assertLess(abs(depois["desvio"]), 2)
        self.assertFalse(depois["aplicar"])


@unittest.skipUnless(TEM_DEPENDENCIAS, "grupo 'recorte' não instalado")
class TestSimetriaDosLados(unittest.TestCase):
    def pesado(self, eixo=240.0, extra=0.12):
        """Frente cujo lado esquerdo fica mais largo para baixo: meia-largura 100 à direita e
        100·(1 + extra·f) à esquerda, f de 0 (teto) a 1 (base)."""
        import numpy as np

        y, x = np.mgrid[0:ALTURA, 0:LARGURA].astype(float)
        topo, base = 40, 320
        f = np.clip((y - topo) / (base - topo), 0, 1)
        dentro = (y >= topo) & (y <= base)
        return dentro & (x >= eixo - 100 * (1 + extra * f)) & (x < eixo + 100)

    def test_mede_o_lado_mais_largo(self):
        from studio import yaw

        medida = yaw.medir_simetria(self.pesado(), 240.0)
        self.assertTrue(medida["aplicar"])
        self.assertAlmostEqual(medida["a"], 1.0, delta=0.02)
        self.assertAlmostEqual(medida["b"], 0.12, delta=0.02)

    def test_carro_equilibrado_nao_mexe(self):
        from studio import yaw

        self.assertFalse(yaw.medir_simetria(self.pesado(extra=0.0), 240.0)["aplicar"])

    def test_aplicada_iguala_os_lados_e_mantem_a_largura(self):
        import numpy as np

        from studio import geometry, yaw

        mascara = self.pesado()
        medida = yaw.medir_simetria(mascara, 240.0)
        saida = geometry.aplicar((mascara * 255).astype(np.uint8), 0.0, None, ordem=1, simetria={**medida, "eixo": 240.0}) > 128
        for y in (100, 200, 300):
            linha = np.nonzero(saida[y])[0]
            esquerda, direita = 240.0 - linha[0], linha[-1] + 1 - 240.0
            with self.subTest(y=y):
                self.assertAlmostEqual(esquerda / direita, 1.0, delta=0.03)
                antes = np.nonzero(mascara[y])[0]
                self.assertAlmostEqual(len(linha), len(antes), delta=3)


if __name__ == "__main__":
    unittest.main()
