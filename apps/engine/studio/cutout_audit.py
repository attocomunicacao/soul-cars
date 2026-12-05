"""Motor R2 · Auditor do recorte: acha recorte errado antes de qualquer outra etapa.

Erros que procura (cada um vira um "problema" com tipo, mensagem, caixa e região):
- carro_cortado_na_foto: o carro encosta na borda da foto (falta pedaço; não há o que fazer);
- teto_cortado: vale no contorno de cima, na altura do teto (teto solar/panorâmico recortado
  como fundo porque a parede aparece através do vidro);
- peca_perdida: a segunda opinião (outro modelo) vê carro encostado no recorte onde o modelo
  principal viu fundo, e a cor não é a da parede (ex.: retrovisor branco sobre parede verde);
- sobra_de_fundo: o recorte tem um pedaço na borda que a segunda opinião não tem e que tem a
  cor e a textura da parede vizinha (lataria lisa refletindo a parede não conta);
- vidro_semitransparente: miolo do carro com alfa parcial (vidro que deixaria o cenário vazar).

Graves bloqueiam a peça até o reparo (R3) resolver ou o usuário refazer o recorte. Tudo aqui é
medida pura sobre arrays: sem modelo e sem disco.
"""

from __future__ import annotations

import numpy as np
from scipy import ndimage

from media import background_removal as recorte
from studio import masks

# Teto: o vale só conta se o nível de cima (a "tampa" do vale) estiver nesta fração do alto do
# carro. Mais abaixo é o vale natural entre retrovisor e coluna, ou entre capô e para-brisa.
TETO_FAIXA = 0.12
# Profundidade e largura mínimas (frações da altura/largura do carro) para ser teto cortado.
# Medido na Sorento: o vão natural entre as barras de teto, de frente, fica abaixo de 2%.
TETO_PROFUNDIDADE = 0.035
TETO_LARGURA = 0.05
# Com a segunda opinião cobrindo o vão (ela vê carro ali), basta um vão mais raso. Medido no
# Yaris preto: o teto refletindo a parede perdeu uma faixa de 2,9% da altura em 7% da largura.
TETO_PROFUNDIDADE_CONFIRMADA = 0.012
TETO_LARGURA_CONFIRMADA = 0.03
TETO_COBERTURA = 0.6
# Peça perdida / sobra: área mínima (fração da área do carro).
PECA_AREA = 0.0008
# Distância máxima (fração da largura do carro) de uma peça solta até o corpo.
PECA_DISTANCIA = 0.03
# Sombra no chão não é peça: ignora o que a segunda opinião acrescenta nos 15% de baixo.
PECA_FAIXA_DO_CHAO = 0.15
# Sobra de fundo: fração mínima dos pixels com a cor da parede vizinha.
SOBRA_COR = 0.6
# Vidro semitransparente: fração mínima do miolo do carro com alfa parcial.
VIDRO_FRACAO = 0.005
# Borda da foto: pixels sólidos na borda (fração da altura do carro) para dizer que cortou.
BORDA_FRACAO = 0.01
# Embaixo, o pneu raspando a beira da foto não tira nada visível: só conta um contato largo.
BORDA_BAIXO_FRACAO = 0.05

PESO = {"grave": 0.4, "aviso": 0.1}


def _problema(tipo: str, nivel: str, mensagem: str, regiao: np.ndarray, area_carro: int, **medidas) -> dict:
    return {
        "tipo": tipo,
        "nivel": nivel,
        "mensagem": mensagem,
        "caixa": masks.caixa_de(regiao),
        "area": round(float(np.count_nonzero(regiao)) / max(area_carro, 1), 5),
        "medidas": medidas,
        "regiao": regiao,
    }


def _borda(sol: np.ndarray, c: masks.Caixa, area: int) -> list[dict]:
    minimo = max(3, int(c.altura * BORDA_FRACAO))
    lados = {
        "esquerda": sol[:, 0],
        "direita": sol[:, -1],
        "cima": sol[0, :],
        "baixo": sol[-1, :],
    }
    minimo_baixo = max(minimo, int(c.largura * BORDA_BAIXO_FRACAO))
    cortados = [
        lado
        for lado, linha in lados.items()
        if np.count_nonzero(linha) >= (minimo_baixo if lado == "baixo" else minimo)
    ]
    if not cortados:
        return []
    regiao = np.zeros_like(sol)
    regiao[:, :2] |= sol[:, :2] if "esquerda" in cortados else False
    regiao[:, -2:] |= sol[:, -2:] if "direita" in cortados else False
    regiao[:2, :] |= sol[:2, :] if "cima" in cortados else False
    regiao[-2:, :] |= sol[-2:, :] if "baixo" in cortados else False
    return [
        _problema(
            "carro_cortado_na_foto",
            "grave",
            f"O carro encosta na borda da foto ({', '.join(cortados)}): falta um pedaço. Use outra foto.",
            regiao,
            area,
            lados=cortados,
        )
    ]


def vales_do_teto(sol: np.ndarray, c: masks.Caixa, outra: np.ndarray | None = None) -> list[dict]:
    """Vales do contorno de cima na faixa do teto. Com `outra` (máscara da segunda opinião), um
    vão que ela cobre vale a partir de um limite mais raso. Devolve, por vale, as colunas
    (x0, x1), a profundidade e a largura (pixels), se foi confirmado e a região do vale."""
    topo = masks.perfil_de_cima(sol, c)
    altura = np.where(np.isnan(topo), 0.0, c.y1 - np.nan_to_num(topo, nan=c.y1))
    # Nível da "água": o menor entre o máximo à esquerda e o máximo à direita de cada coluna.
    tampa = np.minimum(np.maximum.accumulate(altura), np.maximum.accumulate(altura[::-1])[::-1])
    vale = tampa - altura
    dentro = vale > 0.5
    rotulos, n = ndimage.label(dentro)
    achados = []
    for i in range(1, n + 1):
        cols = np.nonzero(rotulos == i)[0]
        a, b = int(cols[0]), int(cols[-1])
        linha_tampa = c.y1 - tampa[a : b + 1]  # linha (y) da tampa em cada coluna
        nivel = (float(linha_tampa.min()) - c.y0) / c.altura
        profundidade = float(vale[a : b + 1].max())
        largura = b - a + 1
        if nivel > TETO_FAIXA:
            continue
        if profundidade < c.altura * TETO_PROFUNDIDADE_CONFIRMADA or largura < c.largura * TETO_LARGURA_CONFIRMADA:
            continue
        regiao = np.zeros_like(sol)
        for k, x in enumerate(range(c.x0 + a, c.x0 + b + 1)):
            y_tampa = int(round(linha_tampa[k]))
            y_topo = int(topo[a + k]) if not np.isnan(topo[a + k]) else c.y1
            regiao[y_tampa:y_topo, x] = True
        cobertura = np.count_nonzero(outra & regiao) if outra is not None else 0
        confirmado = bool(cobertura >= TETO_COBERTURA * np.count_nonzero(regiao)) and outra is not None
        fundo = profundidade >= c.altura * TETO_PROFUNDIDADE and largura >= c.largura * TETO_LARGURA
        if not (fundo or confirmado):
            continue
        achados.append(
            {
                "colunas": (c.x0 + a, c.x0 + b),
                "profundidade": profundidade,
                "largura": largura,
                "confirmado": confirmado,
                "regiao": regiao,
            }
        )
    return achados


def _teto(sol: np.ndarray, c: masks.Caixa, area: int, outra: np.ndarray | None) -> list[dict]:
    return [
        _problema(
            "teto_cortado",
            "grave",
            "O teto parece recortado (comum em teto solar/panorâmico): há um vão no alto do carro.",
            v["regiao"],
            area,
            profundidade=round(v["profundidade"] / c.altura, 4),
            largura=round(v["largura"] / c.largura, 4),
            confirmado=v["confirmado"],
        )
        for v in vales_do_teto(sol, c, outra)
    ]


def _vidro(alpha: np.ndarray, sol: np.ndarray, c: masks.Caixa, area: int) -> list[dict]:
    raio = max(2, c.largura // 100)
    miolo = ndimage.binary_erosion(ndimage.binary_fill_holes(sol), iterations=raio)
    parcial = miolo & (alpha < 250)
    fracao = np.count_nonzero(parcial) / max(np.count_nonzero(miolo), 1)
    if fracao < VIDRO_FRACAO:
        return []
    return [
        _problema(
            "vidro_semitransparente",
            "aviso",
            "Parte do carro (vidros) ficou semitransparente: o cenário vazaria por ela.",
            parcial,
            area,
            fracao=round(fracao, 4),
        )
    ]


def _segunda_opiniao(rgb, alpha, sol, outra, c: masks.Caixa, area: int) -> list[dict]:
    minimo = max(30, int(area * PECA_AREA))
    perto_do_fundo = masks.parecido_com_fundo(rgb, alpha)
    problemas = []

    faltando = ndimage.binary_opening(outra & ~sol, iterations=2)
    limite_chao = c.y1 - c.altura * PECA_FAIXA_DO_CHAO
    # peça solta (retrovisor separado da coluna por um vão de parede) conta se estiver perto
    perto = max(3, int(c.largura * PECA_DISTANCIA))
    for p in masks.pedacos(faltando, minimo):
        if not masks.encosta(p, sol, perto):
            continue
        ys = np.nonzero(p)[0]
        if ys.mean() > limite_chao:
            continue  # sombra ou piso junto dos pneus
        cor_de_parede = np.count_nonzero(p & perto_do_fundo) / np.count_nonzero(p)
        if cor_de_parede > 0.5:
            continue
        problemas.append(
            _problema(
                "peca_perdida",
                "grave",
                "Uma peça do carro (ex.: retrovisor) ficou fora do recorte.",
                p,
                area,
                cor_de_parede=round(cor_de_parede, 3),
            )
        )

    sobrando = ndimage.binary_opening(sol & ~outra, iterations=2)
    fora = ndimage.binary_dilation(~ndimage.binary_fill_holes(sol), iterations=3)
    faixa_teto = c.y0 + c.altura * 0.15
    tex = recorte.textura(rgb)
    fundo = alpha < 16
    for p in masks.pedacos(sobrando, minimo):
        if not (p & fora).any():
            continue  # miolo (vidro que o outro modelo vazou): não é sobra
        if np.nonzero(p)[0].mean() < faixa_teto:
            continue  # teto solar: a parede aparece pelo vidro, mas é carro
        cor_de_parede = np.count_nonzero(p & perto_do_fundo) / np.count_nonzero(p)
        if cor_de_parede < SOBRA_COR:
            continue
        if not recorte.parece_parede(p, tex, fundo):
            continue  # liso: lataria refletindo a parede, não a parede
        problemas.append(
            _problema(
                "sobra_de_fundo",
                "aviso",
                "Sobrou um pedaço da parede/piso grudado no carro.",
                p,
                area,
                cor_de_parede=round(cor_de_parede, 3),
            )
        )
    return problemas


def auditar(rgb: np.ndarray, alpha: np.ndarray, segunda: np.ndarray | None = None) -> dict:
    """Audita um recorte. `rgb` HxWx3 uint8 da foto original, `alpha` HxW uint8 do recorte e,
    opcional, `segunda` HxW uint8 (alfa de outro modelo) para comparar. Devolve
    {nota (0..1), bloqueia, problemas[], segunda_opiniao}; cada problema traz a `regiao`
    (máscara booleana) para o reparo e para o desenho de conferência."""
    sol = masks.solido(alpha)
    c = masks.caixa(sol)
    if c is None:
        vazio = np.zeros_like(sol)
        return {
            "nota": 0.0,
            "bloqueia": True,
            "segunda_opiniao": segunda is not None,
            "problemas": [_problema("sem_carro", "grave", "O recorte está vazio.", vazio, 1)],
        }
    area = int(np.count_nonzero(sol))
    outra = masks.carro(masks.solido(segunda)) if segunda is not None else None
    problemas = _borda(sol, c, area) + _teto(sol, c, area, outra) + _vidro(alpha, sol, c, area)
    if outra is not None:
        problemas += _segunda_opiniao(rgb, alpha, sol, outra, c, area)
    nota = max(0.0, 1.0 - sum(PESO[p["nivel"]] for p in problemas))
    return {
        "nota": round(nota, 3),
        "bloqueia": any(p["nivel"] == "grave" for p in problemas),
        "segunda_opiniao": segunda is not None,
        "problemas": problemas,
    }


def resumo(auditoria: dict) -> dict:
    """Auditoria sem as máscaras (para o relatório JSON)."""
    return {**auditoria, "problemas": [{k: v for k, v in p.items() if k != "regiao"} for p in auditoria["problemas"]]}
