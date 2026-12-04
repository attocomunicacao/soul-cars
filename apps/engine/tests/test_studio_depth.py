"""Estúdio · S2 profundidade: luz envolvente, oclusão larga, reflexo no piso e volume, com um
carro sintético (retângulo cinza) num cenário branco."""

import importlib.util
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

TEM_DEPENDENCIAS = all(importlib.util.find_spec(m) for m in ("numpy", "scipy"))


def cena():
    """Fundo branco 200x300, carro cinza (0.3) em [60:150, 50:250], pré-multiplicado."""
    import numpy as np

    fundo = np.full((200, 300, 3), 0.97, np.float32)
    a = np.zeros((200, 300, 1), np.float32)
    a[60:150, 50:250] = 1.0
    carro = np.full((200, 300, 3), 0.3, np.float32) * a
    return fundo, carro, a


@unittest.skipUnless(TEM_DEPENDENCIAS, "numpy/scipy não instalados")
class TestProfundidade(unittest.TestCase):
    def setUp(self):
        from studio import depth

        self.s2 = depth

    def test_sem_efeitos_nada_muda(self):
        import numpy as np

        fundo, carro, a = cena()
        f, c = self.s2.aplicar(fundo, carro, a, ())
        np.testing.assert_array_equal(f, fundo)
        np.testing.assert_array_equal(c, carro)

    def test_oclusao_escurece_o_piso_perto_da_base_e_nao_longe(self):
        fundo, carro, a = cena()
        f = self.s2.oclusao(fundo, a)
        self.assertLess(float(f[155, 150, 0]), 0.94)  # logo abaixo da base
        self.assertAlmostEqual(float(f[10, 150, 0]), 0.97, places=3)  # alto da parede
        self.assertAlmostEqual(float(f[155, 5, 0]), 0.97, places=2)  # longe, de lado

    def test_reflexo_so_abaixo_do_carro_e_some(self):
        fundo, carro, a = cena()
        f = self.s2.reflexo(fundo, carro, a)
        self.assertLess(float(f[152, 150, 0]), 0.95)  # logo abaixo: um pouco do cinza
        self.assertAlmostEqual(float(f[190, 150, 0]), 0.97, places=3)  # passou do alcance
        self.assertAlmostEqual(float(f[40, 150, 0]), 0.97, places=3)  # acima: nada

    def test_volume_clareia_o_alto_escurece_a_base_e_respeita_o_alfa(self):
        import numpy as np

        fundo, carro, a = cena()
        c = self.s2.volume(carro, a)
        self.assertGreater(float(c[61, 150, 0]), 0.3)
        self.assertLess(float(c[149, 150, 0]), 0.3)
        self.assertTrue(np.all(c <= a + 1e-6))  # pré-multiplicado válido

    def test_envolvente_so_clareia_a_borda(self):
        fundo, carro, a = cena()
        c = self.s2.envolvente(carro, a, fundo)
        self.assertGreater(float(c[100, 50, 0]), 0.3)  # na borda
        self.assertAlmostEqual(float(c[100, 150, 0]), 0.3, places=4)  # no miolo
        self.assertEqual(float(c[100, 20, 0]), 0.0)  # fora do carro continua vazio

    def test_sem_carro_devolve_igual(self):
        import numpy as np

        fundo, carro, a = cena()
        a[:] = 0
        carro[:] = 0
        f, c = self.s2.aplicar(fundo, carro, a)
        np.testing.assert_array_equal(f, fundo)
        np.testing.assert_array_equal(c, carro)


if __name__ == "__main__":
    unittest.main()
