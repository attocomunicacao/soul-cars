"""Estúdio · cenário branco (C1), sombra do piso real (S1) e composição da faixa, com imagens
sintéticas: cenário sem cor, sombra sem a textura/cor do piso e carro no padrão fixo da peça."""

import importlib.util
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

TEM_DEPENDENCIAS = all(importlib.util.find_spec(m) for m in ("numpy", "scipy", "PIL"))


def foto_com_sombra(largura=600, altura=400):
    """Carro retangular sobre piso de concreto bege com textura, sombra escura sob ele e parede
    verde no alto. Devolve (rgb, alpha)."""
    import numpy as np

    rng = np.random.default_rng(1)
    y, x = np.mgrid[0:altura, 0:largura]
    rgb = np.empty((altura, largura, 3), np.float32)
    rgb[:] = (190, 180, 160)  # concreto bege
    rgb += rng.normal(0, 8, (altura, largura, 1))  # textura
    rgb[y < 150] = (40, 120, 40)  # parede verde
    alpha = np.zeros((altura, largura), np.uint8)
    alpha[160:300, 150:450] = 255
    sombra = np.exp(-(((x - 300) / 200.0) ** 2 + ((y - 305) / 18.0) ** 2))
    rgb *= (1 - 0.6 * sombra)[..., None]
    rgb[alpha > 0] = (120, 120, 130)
    return np.clip(rgb, 0, 255).astype(np.uint8), alpha


@unittest.skipUnless(TEM_DEPENDENCIAS, "grupo 'recorte' não instalado")
class TestCenario(unittest.TestCase):
    def test_cenario_neutro_e_claro(self):
        import numpy as np

        from studio import scene

        fundo = scene.cenario(scene.PECAS[2], escala=1.0)
        self.assertEqual(fundo.shape, (scene.ALTURA, scene.LARGURA, 3))
        # sem cor: R = G = B em todo pixel (nada de dourado)
        self.assertTrue(np.array_equal(fundo[..., 0], fundo[..., 1]))
        self.assertTrue(np.array_equal(fundo[..., 1], fundo[..., 2]))
        self.assertGreater(fundo.mean(), 225)
        # o piso onde o carro pousa é o mais claro
        pouso = fundo[int(scene.PECAS[2].chao), int(scene.PECAS[2].centro), 0]
        self.assertGreaterEqual(int(pouso), int(fundo[10, 10, 0]))

    def test_todas_as_pecas_tem_o_mesmo_piso(self):
        from studio import scene

        chao = {p.chao for p in scene.PECAS.values()}
        centro = {p.centro for p in scene.PECAS.values()}
        self.assertEqual(len(chao), 1)
        self.assertEqual(len(centro), 1)


@unittest.skipUnless(TEM_DEPENDENCIAS, "grupo 'recorte' não instalado")
class TestSombra(unittest.TestCase):
    def test_sombra_vem_do_piso_sem_textura(self):
        import numpy as np

        from studio import shadow

        rgb, alpha = foto_com_sombra()
        mapa = shadow.mapa(rgb, alpha)
        self.assertLess(mapa[308, 300], 0.6)  # sob o carro: escuro
        self.assertGreater(mapa[380, 40], 0.95)  # piso longe: sem sombra
        self.assertGreater(mapa[60, 300], 0.99)  # parede: nada vem junto
        # a textura do concreto não passa: o piso longe fica liso
        self.assertLess(float(np.std(mapa[360:395, 20:120])), 0.02)

    def test_sombra_some_antes_da_borda_da_foto(self):
        import numpy as np

        from studio import shadow

        # carro encostado no fim do quadro, com a sombra cortada pela borda de baixo
        rgb, alpha = foto_com_sombra()
        rgb, alpha = rgb[:340], alpha[:340]
        mapa = shadow.mapa(rgb, alpha)
        self.assertGreater(float(mapa[-1, 200:400].min()), 0.97)  # na borda: nada
        self.assertLess(float(mapa[305, 300]), 0.75)  # perto do carro: continua
        # sem degrau: de linha em linha a sombra muda pouco até a borda
        self.assertLess(float(np.abs(np.diff(mapa[300:, 300])).max()), 0.12)

    def test_borda_preta_do_giro_nao_conta_como_piso(self):
        import numpy as np

        from studio import geometry, shadow

        # foto que acaba logo abaixo dos pneus, girada e com a tela crescida (P4): as cunhas
        # pretas de fora da foto não podem virar piso "limpo" e apagar a sombra sob o centro
        rgb, alpha = foto_com_sombra()
        rgb, alpha = rgb[:345], alpha[:345]
        rgb = geometry.aplicar(rgb, 1.5)
        alpha = geometry.aplicar(alpha, 1.5)
        dentro = geometry.aplicar(np.full((345, 600), 255, np.uint8), 1.5, ordem=1) >= 250
        mapa = shadow.mapa(rgb, alpha, com_contato=False, foto=dentro)
        c = np.argwhere(alpha > 128)
        y1, cx = int(c[:, 0].max()), int(c[:, 1].mean())
        self.assertLess(float(mapa[y1 + 6, cx]), 0.75)

    def test_contato_so_sob_o_que_encosta(self):
        from studio import shadow

        _, alpha = foto_com_sombra()
        mapa = shadow.contato(alpha)
        self.assertLess(mapa[301, 300], 0.7)
        self.assertGreater(mapa[150, 300], 0.99)
        self.assertGreater(mapa[303, 50], 0.99)

    def test_sem_carro_sem_sombra(self):
        import numpy as np

        from studio import shadow

        rgb, alpha = foto_com_sombra()
        self.assertTrue(np.all(shadow.mapa(rgb, np.zeros_like(alpha)) == 1))


@unittest.skipUnless(TEM_DEPENDENCIAS, "grupo 'recorte' não instalado")
class TestFaixa(unittest.TestCase):
    def test_carro_no_padrao_da_peca(self):
        import numpy as np

        from studio import compose, masks, scene

        rgb, alpha = foto_com_sombra()
        padrao = scene.PECAS[1]
        saida = compose.compor(rgb, alpha, None, padrao, escala=1.0)
        faixa = saida["faixa"]
        self.assertEqual(faixa.shape, (scene.ALTURA, scene.LARGURA, 3))
        # onde ficou o carro (cinza-azulado escuro) na faixa
        carro = (faixa[..., 2].astype(int) - faixa[..., 0] > 4) & (faixa[..., 0] < 160)
        c = masks.caixa(carro)
        self.assertAlmostEqual(c.y1 + 1, padrao.chao, delta=2)
        self.assertAlmostEqual((c.x0 + c.x1 + 1) / 2, padrao.centro, delta=2)
        # encosta na largura ou na altura máxima, sem passar
        self.assertTrue(abs(c.largura - padrao.largura) <= 2 or abs(c.altura - padrao.altura) <= 2)
        self.assertLessEqual(c.largura, padrao.largura + 2)
        # o verde da parede da foto não entra
        verde = (faixa[..., 1].astype(int) - faixa[..., 0] > 20).sum()
        self.assertEqual(int(verde), 0)
        self.assertTrue(np.all(faixa[5, 5] == faixa[5, 5, 0]))

    def test_sombra_escurece_o_piso_sob_o_carro(self):
        from studio import compose, scene, shadow

        rgb, alpha = foto_com_sombra()
        sem = compose.compor(rgb, alpha, None, escala=1.0)["faixa"]
        com = compose.compor(rgb, alpha, shadow.mapa(rgb, alpha), escala=1.0)["faixa"]
        chao, centro = int(scene.PADRAO.chao), int(scene.PADRAO.centro)
        self.assertLess(int(com[chao + 3, centro, 0]), int(sem[chao + 3, centro, 0]) - 30)
        self.assertEqual(int(com[20, 20, 0]), int(sem[20, 20, 0]))


@unittest.skipUnless(TEM_DEPENDENCIAS, "numpy/scipy não instalados")
class TestFechamento(unittest.TestCase):
    def test_piso_quase_preto_sob_o_carro_conta_como_sombra(self):
        import numpy as np

        from studio import shadow

        rgb = np.full((300, 400, 3), 180, np.uint8)  # piso claro
        alpha = np.zeros((300, 400), np.uint8)
        alpha[80:200, 80:320] = 255
        rgb[80:200, 80:320] = 40
        rgb[200:215, 100:300] = (5, 3, 2)  # sombra quase preta logo abaixo (canais "desiguais")
        m = shadow.mapa(rgb, alpha)
        self.assertLess(float(m[205, 200]), 0.4)

    def test_dente_claro_estreito_some_e_a_sombra_nao_cresce(self):
        import numpy as np

        from studio import shadow

        razao = np.ones((200, 400), np.float32)
        razao[100:140, 50:350] = 0.3  # sombra sob o carro
        razao[100:115, 190:205] = 1.0  # dente claro sob o para-choque
        saida = shadow.fechar(razao, 400)
        self.assertLess(float(saida[105, 197]), 0.6)  # o dente foi fechado
        self.assertGreater(float(saida[60, 200]), 0.99)  # longe, continua sem sombra
        self.assertGreater(float(saida[120, 20]), 0.99)  # e não se espalha para os lados


@unittest.skipUnless(TEM_DEPENDENCIAS, "grupo 'recorte' não instalado")
class TestContatoNaFaixa(unittest.TestCase):
    def test_pneu_no_fim_da_foto_sem_linha_reta_embaixo(self):
        import numpy as np

        from studio import compose, scene, shadow

        # a foto acaba 4 px abaixo do pneu: o contato não pode ser cortado pela borda dela
        rgb, alpha = foto_com_sombra()
        c_y1 = int(np.nonzero((alpha > 128).any(axis=1))[0][-1])
        rgb, alpha = rgb[: c_y1 + 5], alpha[: c_y1 + 5]
        mapa = shadow.mapa(rgb, alpha, com_contato=False)
        faixa = compose.compor(rgb, alpha, mapa, scene.PECAS[1], escala=1.0, efeitos=(), contato=True)["faixa"]
        coluna = faixa[int(scene.PECAS[1].chao) : int(scene.PECAS[1].chao) + 40, int(scene.PECAS[1].centro), 0]
        self.assertLess(int(coluna[1]), 200)  # há contato logo abaixo do pneu
        self.assertLess(int(np.abs(np.diff(coluna.astype(int))).max()), 25)  # e ele some sem degrau


if __name__ == "__main__":
    unittest.main()
