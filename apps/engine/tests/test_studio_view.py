"""Estúdio · vista (R4): cada peça do Carrossel pede uma vista; a diferente vira aviso."""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from studio import view  # noqa: E402

SIMETRICA = {"vista": "simetrica"}
PERSPECTIVA = {"vista": "perspectiva"}


class TestVista(unittest.TestCase):
    def test_padrao_das_tres_pecas_confere(self):
        self.assertTrue(view.avaliar(1, PERSPECTIVA, "frente", 0.9)["confere"])
        self.assertTrue(view.avaliar(2, SIMETRICA, "frente", 0.9)["confere"])
        self.assertTrue(view.avaliar(4, PERSPECTIVA, "traseira", 0.9)["confere"])

    def test_foto_trocada_vira_aviso(self):
        r = view.avaliar(2, PERSPECTIVA, "traseira", 0.8)
        self.assertFalse(r["confere"])
        self.assertIn("traseira em 3/4", r["aviso"])
        self.assertIn("frente centralizada", r["aviso"])

    def test_sem_modelo_de_imagem_nao_bloqueia(self):
        r = view.avaliar(1, PERSPECTIVA, None, 0.0)
        self.assertTrue(r["confere"])
        self.assertIn("não conferida", r["aviso"])

    def test_foto_fora_do_carrossel_nao_tem_vista_esperada(self):
        r = view.avaliar(7, SIMETRICA, "frente", 0.9)
        self.assertTrue(r["confere"])
        self.assertIsNone(r["esperada"])


if __name__ == "__main__":
    unittest.main()
