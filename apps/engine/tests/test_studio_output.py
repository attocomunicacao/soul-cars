"""Estúdio · saída para o app: `gerar_estudio` grava a faixa e o relatório em FOTOS/ESTUDIO, não refaz
o que já está atualizado e guarda o cache fora da pasta do veículo, um por foto. A cadeia de
motores é substituída por uma falsa (os modelos de recorte não rodam aqui)."""

import importlib.util
import json
import os
import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

TEM_DEPENDENCIAS = all(importlib.util.find_spec(m) for m in ("numpy", "scipy", "PIL"))


@unittest.skipUnless(TEM_DEPENDENCIAS, "grupo 'recorte' não instalado")
class TestSaida(unittest.TestCase):
    def setUp(self):
        import numpy as np
        from PIL import Image

        from studio import pipeline

        self.pipeline = pipeline
        self.tmp = tempfile.TemporaryDirectory()
        self.fotos = Path(self.tmp.name) / "VEICULO" / "FOTOS"
        self.fotos.mkdir(parents=True)
        self.cache = Path(self.tmp.name) / "cache"
        Image.fromarray(np.full((40, 60, 3), 128, np.uint8)).save(self.fotos / "1.jpg")
        self.chamadas = []

        def falsa(original, recorte_png=None, cache=None, **_):
            self.chamadas.append(cache)
            faixa = np.full((1238, 2160, 3), 240, np.uint8)
            relatorio = {"foto": original.name, "bloqueia": False, "nota": 0.9, "avisos": ["vista?"], "etapas": {}}
            recorte = np.zeros((40, 60, 4), np.uint8)
            recorte[10:30, 15:45] = (200, 30, 30, 255)
            return {"relatorio": relatorio, "faixa": faixa, "recorte": recorte}

        self.patch = mock.patch.object(pipeline, "processar_foto", side_effect=falsa)
        self.patch.start()

    def tearDown(self):
        self.patch.stop()
        self.tmp.cleanup()

    def test_grava_faixa_e_relatorio(self):
        from PIL import Image

        r = self.pipeline.gerar_estudio(self.fotos, 1, cache=self.cache)
        self.assertTrue(r["refeita"])
        self.assertEqual(r["avisos"], ["vista?"])
        self.assertEqual(Path(r["caminho"]), self.fotos / "ESTUDIO" / "1.png")
        self.assertEqual(Image.open(r["caminho"]).size, (2160, 1238))
        relatorio = json.loads((self.fotos / "ESTUDIO" / "1.json").read_text(encoding="utf-8"))
        self.assertEqual(relatorio["versao"], self.pipeline.VERSAO)

    def test_nao_refaz_o_que_esta_atualizado(self):
        self.pipeline.gerar_estudio(self.fotos, 1, cache=self.cache)
        r = self.pipeline.gerar_estudio(self.fotos, 1, cache=self.cache)
        self.assertFalse(r["refeita"])
        self.assertEqual(len(self.chamadas), 1)
        # pedir de novo refaz
        self.assertTrue(self.pipeline.gerar_estudio(self.fotos, 1, cache=self.cache, refazer=True)["refeita"])

    def test_foto_nova_refaz(self):
        self.pipeline.gerar_estudio(self.fotos, 1, cache=self.cache)
        futuro = time.time() + 60
        os.utime(self.fotos / "1.jpg", (futuro, futuro))
        self.assertTrue(self.pipeline.gerar_estudio(self.fotos, 1, cache=self.cache)["refeita"])

    def test_foto_trocada_no_mesmo_numero_refaz(self):
        """Depois de reorganizar, a "foto 1" é outra (com data mais antiga): refaz assim mesmo."""
        import numpy as np
        from PIL import Image

        self.pipeline.gerar_estudio(self.fotos, 1, cache=self.cache)
        Image.fromarray(np.zeros((50, 70, 3), np.uint8)).save(self.fotos / "1.jpg")
        os.utime(self.fotos / "1.jpg", (1_000_000, 1_000_000))
        self.assertTrue(self.pipeline.gerar_estudio(self.fotos, 1, cache=self.cache)["refeita"])

    def test_recorte_novo_refaz(self):
        from PIL import Image

        self.pipeline.gerar_estudio(self.fotos, 1, cache=self.cache)
        Image.new("RGBA", (60, 40)).save(self.fotos / "1_sem_fundo.png")
        self.assertTrue(self.pipeline.gerar_estudio(self.fotos, 1, cache=self.cache)["refeita"])

    def test_grava_o_recorte_revisado_para_o_trafego_pago(self):
        """Sem `1_sem_fundo.png`, a peça grava o recorte revisado ali, e isso não a faz parecer velha."""
        from PIL import Image

        self.pipeline.gerar_estudio(self.fotos, 1, cache=self.cache)
        recorte = Image.open(self.fotos / "1_sem_fundo.png")
        self.assertEqual((recorte.mode, recorte.size), ("RGBA", (60, 40)))
        self.assertEqual(recorte.getpixel((0, 0))[3], 0)
        self.assertEqual(recorte.getpixel((30, 20))[3], 255)
        self.assertFalse(self.pipeline.gerar_estudio(self.fotos, 1, cache=self.cache)["refeita"])

    def test_peca_antiga_sem_recorte_refaz(self):
        self.pipeline.gerar_estudio(self.fotos, 1, cache=self.cache)
        (self.fotos / "1_sem_fundo.png").unlink()
        self.assertTrue(self.pipeline.gerar_estudio(self.fotos, 1, cache=self.cache)["refeita"])
        self.assertTrue((self.fotos / "1_sem_fundo.png").is_file())

    def test_nao_sobrescreve_o_recorte_existente(self):
        from PIL import Image

        Image.new("RGBA", (60, 40), (1, 2, 3, 255)).save(self.fotos / "1_sem_fundo.png")
        self.pipeline.gerar_estudio(self.fotos, 1, cache=self.cache)
        self.assertEqual(Image.open(self.fotos / "1_sem_fundo.png").getpixel((0, 0)), (1, 2, 3, 255))

    def test_versao_antiga_refaz(self):
        self.pipeline.gerar_estudio(self.fotos, 1, cache=self.cache)
        arquivo = self.fotos / "ESTUDIO" / "1.json"
        arquivo.write_text(json.dumps({"versao": 0}), encoding="utf-8")
        self.assertTrue(self.pipeline.gerar_estudio(self.fotos, 1, cache=self.cache)["refeita"])

    def test_cache_fora_da_pasta_e_um_por_foto(self):
        self.pipeline.gerar_estudio(self.fotos, 1, cache=self.cache)
        outra = Path(self.tmp.name) / "OUTRO" / "FOTOS"
        outra.mkdir(parents=True)
        (outra / "1.jpg").write_bytes((self.fotos / "1.jpg").read_bytes())
        self.pipeline.gerar_estudio(outra, 1, cache=self.cache)
        a, b = self.chamadas
        self.assertNotEqual(a, b)  # a "foto 1" de carros diferentes não divide o cache
        self.assertEqual(a.parent, self.cache)

    def test_sem_a_foto_explica(self):
        with self.assertRaises(ValueError):
            self.pipeline.gerar_estudio(self.fotos, 2, cache=self.cache)


if __name__ == "__main__":
    unittest.main()
