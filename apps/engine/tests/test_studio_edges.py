"""Estúdio · bordas do recorte: lataria lisa refletindo a parede não é "sobra de fundo", a
simetria não cola chão no pneu e o recorte com zoom (R5) troca só a borda, sem emenda."""

import importlib.util
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

TEM_DEPENDENCIAS = all(importlib.util.find_spec(m) for m in ("numpy", "scipy", "PIL"))


def parede(altura=300, largura=400, semente=3):
    """Folhagem: verde com textura forte."""
    import numpy as np

    rng = np.random.default_rng(semente)
    base = np.empty((altura, largura, 3), np.float32)
    base[:] = (45, 90, 45)
    base *= rng.uniform(0.4, 1.6, (altura, largura, 1))
    return np.clip(base, 0, 255).astype(np.uint8)


@unittest.skipUnless(TEM_DEPENDENCIAS, "grupo 'recorte' não instalado")
class TestTextura(unittest.TestCase):
    def test_lataria_lisa_nao_parece_parede(self):
        import numpy as np

        from media import background_removal as recorte

        rgb = parede()
        rgb[100:200, 100:300] = (60, 85, 60)  # lataria refletindo o verde, lisa
        fundo = np.ones(rgb.shape[:2], bool)
        fundo[100:200, 100:300] = False
        lataria = np.zeros_like(fundo)
        lataria[120:180, 120:160] = True
        tex = recorte.textura(rgb)
        self.assertFalse(recorte.parece_parede(lataria, tex, fundo))
        # um pedaço da própria parede, sim
        pedaco = np.zeros_like(fundo)
        pedaco[20:60, 20:60] = True
        self.assertTrue(recorte.parece_parede(pedaco, tex, fundo))

    def test_contra_o_piso_liso_na_duvida_fica_no_carro(self):
        import numpy as np

        from media import background_removal as recorte

        rgb = np.full((300, 400, 3), 200, np.uint8)  # piso claro e liso
        rgb[100:200, 100:300] = (205, 205, 210)  # lataria prata, quase da cor do piso
        rgb[100:200, 290:292] = 255  # friso de luz na borda
        fundo = np.ones(rgb.shape[:2], bool)
        fundo[100:200, 100:300] = False
        faixa = np.zeros_like(fundo)
        faixa[100:200, 285:300] = True
        self.assertFalse(recorte.parece_parede(faixa, recorte.textura(rgb), fundo))

    def test_simetria_nao_cola_chao_no_pneu(self):
        import numpy as np

        from media import background_removal as recorte

        rgb = parede()
        alpha = np.zeros((300, 400), np.uint8)
        alpha[80:260, 100:300] = 255
        rgb[80:260, 100:300] = (200, 200, 205)
        # do lado esquerdo, embaixo, um "pedaço" (sombra/chão) que o direito não tem
        alpha[250:270, 80:100] = 255
        rgb[250:270, 80:100] = (60, 60, 60)
        rgb[250:270, 300:320] = (60, 60, 60)  # e o mesmo chão do outro lado, fora do recorte
        saida = recorte.completar_simetria(rgb, alpha)
        self.assertLess(int(saida[260, 310]), 128)


@unittest.skipUnless(TEM_DEPENDENCIAS, "grupo 'recorte' não instalado")
class TestZoom(unittest.TestCase):
    def setUp(self):
        from studio import edge_refine

        self.r5 = edge_refine

    def carro(self):
        import numpy as np

        alpha = np.zeros((400, 600), np.uint8)
        alpha[100:350, 100:500] = 255
        return alpha

    def test_regioes_nos_retrovisores_e_na_base(self):
        caixas = self.r5.caixas(self.carro())
        self.assertEqual(set(caixas), {"retrovisor_esquerdo", "retrovisor_direito", "base_esquerda", "base_direita"})
        x0, y0, x1, y1 = caixas["retrovisor_esquerdo"]
        self.assertLess(x0, 100)  # vai além do carro, onde fica o retrovisor
        self.assertGreater(y0, 100)

    def test_zoom_acrescenta_braco_na_borda(self):

        alpha = self.carro()
        caixas = self.r5.caixas(alpha)
        x0, y0, x1, y1 = caixas["retrovisor_esquerdo"]
        z = alpha[y0:y1, x0:x1].copy()
        # o zoom vê o braço do retrovisor, colado no carro, no meio da região
        meio_y = (y1 - y0) // 2
        z[meio_y - 3 : meio_y + 3, 100 - x0 - 20 : 100 - x0] = 255
        saida = self.r5.juntar(alpha, {"retrovisor_esquerdo": z}, caixas)
        self.assertGreater(int(saida[y0 + meio_y, 92]), 200)

    def test_zoom_nao_traz_ilha_solta(self):
        import numpy as np

        alpha = self.carro()
        caixas = self.r5.caixas(alpha)
        x0, y0, x1, y1 = caixas["retrovisor_esquerdo"]
        z = alpha[y0:y1, x0:x1].copy()
        meio_y = (y1 - y0) // 2
        z[meio_y - 3 : meio_y + 3, 100 - x0 - 20 : 100 - x0] = 255  # braço colado: fica
        z[15:22, 15:21] = 255  # caixa da parede, solta (fora da faixa de emenda): sai
        novo = self.r5.juntar(alpha, {"retrovisor_esquerdo": z}, caixas)
        saida = self.r5.sem_ilhas_novas(novo, alpha)
        self.assertGreater(int(saida[y0 + meio_y, 92]), 200)
        self.assertGreater(int(novo[y0 + 18, x0 + 18]), 128)  # o zoom a trouxe
        self.assertEqual(int(np.asarray(saida[y0 + 18, x0 + 18])), 0)  # e ela saiu

    def test_miolo_fica_com_o_recorte_inteiro(self):
        import numpy as np

        alpha = self.carro()
        caixas = self.r5.caixas(alpha)
        zoom = {nome: np.zeros((c[3] - c[1], c[2] - c[0]), np.uint8) for nome, c in caixas.items()}
        saida = self.r5.juntar(alpha, zoom, caixas)
        # o zoom "esqueceu" a carroceria (perdeu o contexto): o miolo continua carro
        self.assertEqual(int(saida[300, 250]), 255)
        # na borda, vale o zoom
        self.assertLess(int(saida[345, 250]), 128)

    def test_sem_emenda_na_borda_da_regiao(self):
        import numpy as np

        peso = self.r5.peso_da_regiao(100, 200, (False, False, False, False))
        self.assertEqual(float(peso[0, 100]), 0.0)
        self.assertAlmostEqual(float(peso[50, 100]), 1.0)
        self.assertLess(float(np.abs(np.diff(peso[50])).max()), 0.2)
        # borda da foto: sem emenda (peso cheio até a beira)
        peso = self.r5.peso_da_regiao(100, 200, (True, False, False, False))
        self.assertAlmostEqual(float(peso[50, 0]), 1.0)


@unittest.skipUnless(TEM_DEPENDENCIAS, "grupo 'recorte' não instalado")
class TestTeto(unittest.TestCase):
    """Teto de vidro contra a parede: o recorte levou um "morro" de parede em cima do teto."""

    def cena(self):
        import numpy as np

        rgb = parede(300, 400)
        alpha = np.zeros((300, 400), np.uint8)
        alpha[100:260, 60:340] = 255
        rgb[100:260, 60:340] = (20, 20, 22)  # carro preto e liso
        alpha[80:100, 150:250] = 255  # o "morro": parede que entrou no recorte, colada no teto
        rgb[150:180, 120:160] = parede(30, 40, semente=9)  # vidro lateral mostrando a folhagem
        return rgb, alpha

    def test_tira_a_parede_colada_no_teto_e_mais_nada(self):
        import numpy as np

        from studio import edge_refine

        rgb, alpha = self.cena()
        caixa = (0, 60, 400, 200)
        zoom = alpha[60:200].copy()
        zoom[80 - 60 : 100 - 60, 150:250] = 0  # o zoom acerta o teto
        zoom[150 - 60 : 180 - 60, 120:160] = 0  # mas apaga o vidro lateral
        zoom[100 - 60 : 110 - 60, 60:80] = 0  # e uma quina preta e lisa do carro
        saida = edge_refine.aparar_teto(rgb, alpha, zoom, caixa)
        self.assertLess(int(saida[90, 200]), 128)  # morro saiu
        self.assertEqual(int(saida[165, 140]), 255)  # vidro lateral ficou (não encosta no fundo)
        self.assertEqual(int(saida[105, 70]), 255)  # quina lisa ficou (não é parede)
        self.assertTrue(np.array_equal(saida[200:], alpha[200:]))  # fora da faixa, nada muda

    def test_fresta_entre_friso_e_traseira_volta(self):
        """Veloster: a aparagem levou junto a fresta preta entre o friso do teto e a traseira; o
        friso ficava solto como uma ponta. A fresta estreita volta; o morro largo continua fora."""
        import numpy as np

        from studio import edge_refine

        antes = np.zeros((300, 400), np.uint8)
        antes[100:260, 60:340] = 255  # carro (largura 280 → raio do fechamento 2 px)
        antes[60:100, 150:250] = 255  # morro de parede, largo
        antes[96:100, 250:330] = 255  # friso do teto e a fresta preta até a traseira
        saida = antes.copy()
        tirado = np.zeros(antes.shape, bool)
        tirado[60:100, 150:250] = True  # o morro sai
        tirado[98:100, 250:330] = True  # e a fresta de 2 px entre o friso e a traseira também
        saida[tirado] = 0
        final = edge_refine.sem_entalhes_no_teto(saida, antes, tirado)
        self.assertEqual(int(final[99, 290]), 255)  # fresta voltou
        self.assertLess(int(final[70, 200]), 128)  # morro continua fora
        self.assertTrue(np.array_equal(final[~tirado], saida[~tirado]))  # só mexe no que saiu

    def test_caixa_do_teto_no_alto_do_carro(self):
        import numpy as np

        from studio import edge_refine

        alpha = np.zeros((400, 600), np.uint8)
        alpha[100:350, 100:500] = 255
        x0, y0, x1, y1 = edge_refine.caixa_do_teto(alpha)
        self.assertLess(y0, 100)
        self.assertLess(y1, 225)
        self.assertGreater(x0, 100)
        self.assertLess(x1, 500)


@unittest.skipUnless(TEM_DEPENDENCIAS, "grupo 'recorte' não instalado")
class TestMordidaNaBase(unittest.TestCase):
    def caso(self):
        """Recorte com um pneu embaixo; o zoom da base morde o pneu (entalhe de 20 px) e acerta a
        borda de baixo (2 px)."""
        import numpy as np

        antes = np.zeros((200, 300), np.uint8)
        antes[40:160, 40:260] = 255
        antes[160:190, 60:120] = 255  # pneu
        zoom = antes.copy()
        zoom[165:190, 80:110] = 0  # mordida no pneu
        zoom[158:160, 150:250] = 0  # acerto de borda
        regioes = {"base_esquerda": (0, 120, 150, 200), "base_direita": (150, 120, 300, 200)}
        return antes, zoom, regioes

    def test_mordida_volta_quando_a_segunda_opiniao_ve_carro(self):
        from studio import edge_refine

        antes, zoom, regioes = self.caso()
        saida = edge_refine.sem_mordidas_na_base(zoom, antes, antes, regioes)
        self.assertEqual(int(saida[180, 95]), 255)  # o pneu voltou
        self.assertEqual(int(saida[159, 200]), 0)  # o acerto de borda fica

    def test_mordida_fica_quando_a_segunda_opiniao_ve_fundo(self):
        import numpy as np

        from studio import edge_refine

        antes, zoom, regioes = self.caso()
        segunda = antes.copy()
        segunda[160:190, 60:120] = 0  # a segunda opinião também não vê o "pneu"
        saida = edge_refine.sem_mordidas_na_base(zoom, antes, segunda, regioes)
        self.assertTrue(np.array_equal(saida, zoom))

    def test_so_na_base(self):
        import numpy as np

        from studio import edge_refine

        antes, zoom, _ = self.caso()
        saida = edge_refine.sem_mordidas_na_base(zoom, antes, antes, {"retrovisor_esquerdo": (0, 120, 150, 200)})
        self.assertTrue(np.array_equal(saida, zoom))


if __name__ == "__main__":
    unittest.main()
