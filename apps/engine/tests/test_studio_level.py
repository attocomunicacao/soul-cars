"""Estúdio · nivelamento (P1). Porta dos casos de tests/car-align.test.ts do editor: um carro
sintético girado por um ângulo conhecido tem de voltar ao prumo; um carro reto não pode girar."""

import importlib.util
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

TEM_DEPENDENCIAS = all(importlib.util.find_spec(m) for m in ("numpy", "scipy", "PIL"))
LARGURA, ALTURA = 480, 360


def carro_de_frente(giro: float = 0.0, eixo: int = 240):
    """Carro de frente (carroceria, cabine, retrovisores e pneus), simétrico em `eixo` e girado
    `giro` graus no sentido anti-horário (PIL). Devolve (rgb, alpha)."""
    import numpy as np
    from PIL import Image, ImageDraw

    alpha = Image.new("L", (LARGURA, ALTURA), 0)
    d = ImageDraw.Draw(alpha)
    d.rectangle([eixo - 140, 150, eixo + 140, 290], fill=255)  # carroceria
    d.rectangle([eixo - 105, 70, eixo + 105, 149], fill=255)  # cabine
    d.rectangle([eixo - 175, 120, eixo - 140, 145], fill=255)  # retrovisores
    d.rectangle([eixo + 140, 120, eixo + 175, 145], fill=255)
    d.rectangle([eixo - 135, 291, eixo - 95, 320], fill=255)  # pneus
    d.rectangle([eixo + 95, 291, eixo + 135, 320], fill=255)
    alpha = alpha.rotate(giro, resample=Image.NEAREST)
    a = np.array(alpha)
    rgb = np.zeros((ALTURA, LARGURA, 3), dtype=np.uint8)
    rgb[a > 0] = 180
    return rgb, a


def carro_de_lado(giro: float = 0.0):
    """Carro de 3/4 simplificado: carroceria assimétrica com portas (linhas verticais escuras)."""
    import numpy as np
    from PIL import Image, ImageDraw

    rgb = Image.new("RGB", (LARGURA, ALTURA), (0, 0, 0))
    alpha = Image.new("L", (LARGURA, ALTURA), 0)
    for img, cor in ((rgb, (180, 180, 180)), (alpha, 255)):
        d = ImageDraw.Draw(img)
        d.polygon([(40, 200), (120, 150), (200, 90), (380, 90), (440, 160), (440, 290), (40, 290)], fill=cor)
    d = ImageDraw.Draw(rgb)
    for x in (160, 240, 320, 400):
        d.line([(x, 120), (x, 280)], fill=(30, 30, 30), width=4)  # vãos das portas, colunas
    rgb = rgb.rotate(giro, resample=Image.BILINEAR)
    alpha = alpha.rotate(giro, resample=Image.NEAREST)
    return np.array(rgb), np.array(alpha)


@unittest.skipUnless(TEM_DEPENDENCIAS, "grupo 'recorte' não instalado")
class TestNivelamento(unittest.TestCase):
    def setUp(self):
        from studio import level

        self.level = level

    def test_nao_gira_carro_de_frente_no_prumo(self):
        medida = self.level.medir(*carro_de_frente(0))
        self.assertEqual(medida["vista"], "simetrica")
        self.assertEqual(medida["angulo"], 0.0)

    def test_desfaz_giro_e_nivela_os_retrovisores(self):
        for giro in (1.5, -2.0, 3.0):
            with self.subTest(giro=giro):
                medida = self.level.medir(*carro_de_frente(giro))
                self.assertEqual(medida["vista"], "simetrica")
                # o ângulo devolvido gira no sentido contrário ao erro da foto
                self.assertLessEqual(abs(medida["angulo"] + giro), 0.3)

    def test_frente_com_farois_nivela_pelas_bordas(self):
        # Retrovisores podem estar regulados diferentes: o giro fino vem de faróis e neblina.
        import numpy as np
        from PIL import Image, ImageDraw

        for giro in (1.0, -1.5):
            with self.subTest(giro=giro):
                rgb, alpha = carro_de_frente(0)
                img = Image.fromarray(rgb)
                d = ImageDraw.Draw(img)
                for x0 in (130, 310):  # faróis
                    d.rectangle([x0, 165, x0 + 40, 185], fill=(40, 40, 40))
                for x0 in (125, 335):  # neblina
                    d.ellipse([x0, 250, x0 + 20, 270], fill=(60, 60, 60))
                d.rectangle([200, 200, 280, 230], fill=(20, 20, 20))  # grade
                img = img.rotate(giro, resample=Image.BILINEAR)
                a = np.array(Image.fromarray(alpha).rotate(giro, resample=Image.NEAREST))
                medida = self.level.medir(np.array(img), a)
                self.assertEqual(medida["metodo"], "bordas")
                self.assertLessEqual(abs(medida["angulo"] + giro), 0.2)

    def test_eixo_do_carro_fora_do_centro(self):
        from studio import masks

        _, alpha = carro_de_frente(0, eixo=210)
        _, eixo = self.level.simetria(masks.solido(alpha))
        self.assertAlmostEqual(eixo, 210.5, delta=0.6)

    def test_vista_em_perspectiva_usa_as_verticais(self):
        reto = self.level.medir(*carro_de_lado(0))
        self.assertEqual(reto["vista"], "perspectiva")
        self.assertEqual(reto["angulo"], 0.0)
        for giro in (2.0, -3.0):
            with self.subTest(giro=giro):
                medida = self.level.medir(*carro_de_lado(giro))
                self.assertLessEqual(abs(medida["angulo"] + giro), 0.6)

    def test_linhas_desencontradas_nao_giram_o_carro(self):
        # Portas e colunas curvas/inclinadas por desenho: cada linha tomba para um lado.
        import numpy as np
        from PIL import Image, ImageDraw

        _, alpha = carro_de_lado(0)
        img = Image.new("RGB", (LARGURA, ALTURA), (180, 180, 180))
        d = ImageDraw.Draw(img)
        rng = np.random.default_rng(7)
        for i, x in enumerate(range(130, 420, 14)):
            inclinacao = (6 + rng.uniform(0, 3)) * (1 if i % 2 else -1)
            dx = 160 * np.tan(np.radians(inclinacao))
            d.line([(x, 120), (x + dx, 280)], fill=(30, 30, 30), width=3)
        medida = self.level.medir(np.array(img), alpha)
        self.assertEqual(medida["angulo"], 0.0)
        self.assertEqual(medida["metodo"], "verticais_inconclusivas")

    def test_sem_carro_devolve_zero(self):
        import numpy as np

        medida = self.level.medir(np.zeros((ALTURA, LARGURA, 3), np.uint8), np.zeros((ALTURA, LARGURA), np.uint8))
        self.assertEqual(medida["angulo"], 0.0)


if __name__ == "__main__":
    unittest.main()
