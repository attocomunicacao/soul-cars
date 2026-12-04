"""Motor R5 · Recorte com zoom nas bordas difíceis: retrovisores, base (rodas e parte de baixo) e teto.

O modelo de recorte trabalha com a foto reduzida a 1024 px; um retrovisor ocupa ~150 px e o
braço dele, poucos pixels. Contra a parede de folhagem escura, o braço e a base preta somem e o
retrovisor fica "flutuando"; na base, a borda do pneu e da parte de baixo sai serrilhada.

Aqui o mesmo modelo roda de novo só em cada região (5 a 6 vezes maior para ele) e o resultado
substitui o recorte perto da borda do carro. No miolo da carroceria fica o recorte da foto
inteira: sem o resto do carro, o modelo perde o contexto e abriria buracos (grade, para-choque).
Perto das bordas da região a troca é gradual, para não aparecer emenda. Na base o zoom só acerta
a borda: quando ele "morde" fundo no recorte (pneu contra a sombra escura do piso, protetor de
baixo) e a segunda opinião ainda vê carro ali, o miolo da mordida volta. As regiões ficam em
cache, como a segunda opinião, porque cada uma leva de 10 a 20 s no processador.

No teto o zoom só tira. Um teto de vidro reflete a parede de folhagem e o recorte da foto inteira
leva junto um "morro" de parede (caso do Veloster). O zoom acerta essa linha, mas também apaga o
que se vê através dos vidros e pedaços pretos lisos (capô, retrovisor). Por isso sai do recorte só
o pedaço que o zoom diz ser fundo, encostado no fundo de fora e com a textura da folhagem em volta.

Testado e descartado: decidir pela cor (o braço preto e as sombras da folhagem têm a mesma cor e
textura) e o zoom com o modelo rápido (ele isola só a carcaça do retrovisor e perde o braço).
"""

from __future__ import annotations

from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

from studio import masks

# Regiões (frações da caixa do carro): x0, y0, x1, y1 relativos a (x0, y0, largura, altura).
REGIOES = {
    "retrovisor_esquerdo": (-0.06, 0.12, 0.30, 0.50),
    "retrovisor_direito": (0.70, 0.12, 1.06, 0.50),
    "base_esquerda": (-0.04, 0.70, 0.52, 1.04),
    "base_direita": (0.48, 0.70, 1.04, 1.04),
}
# Faixa do teto (mesmas frações): só tira o que for parede colada no teto.
TETO = (0.12, -0.06, 0.88, 0.3)
MIOLO = 0.02  # profundidade (fração da largura) a partir da qual vale o recorte da foto inteira
OPACO = 230  # alfa a partir do qual o pixel conta como carro inteiro na mordida
MORDIDA_PROFUNDA = 6  # px: o zoom da base pode tirar até aqui para dentro do recorte (acerto de borda)
ENTALHE = 0.005  # raio (fração da largura do carro) do fechamento que devolve frestas abertas no teto
EMENDA = 0.1 # faixa (fração do lado da região) em que a troca vai de 0 a 1 perto da borda dela


def caixas(alpha: np.ndarray) -> dict[str, tuple[int, int, int, int]]:
    """Caixas (x0, y0, x1, y1) de cada região, em pixels da foto, dentro dela."""
    c = masks.caixa(alpha > 128)
    if c is None:
        return {}
    altura, largura = alpha.shape
    saida = {}
    for nome, (a, b, d, e) in REGIOES.items():
        x0 = max(0, int(c.x0 + a * c.largura))
        y0 = max(0, int(c.y0 + b * c.altura))
        x1 = min(largura, int(c.x0 + d * c.largura))
        y1 = min(altura, int(c.y0 + e * c.altura))
        if x1 - x0 > 16 and y1 - y0 > 16:
            saida[nome] = (x0, y0, x1, y1)
    return saida


def caixa_do_teto(alpha: np.ndarray) -> tuple[int, int, int, int] | None:
    """Caixa (x0, y0, x1, y1) da faixa do teto, em pixels da foto."""
    c = masks.caixa(alpha > 128)
    if c is None:
        return None
    altura, largura = alpha.shape
    a, b, d, e = TETO
    x0, y0 = max(0, int(c.x0 + a * c.largura)), max(0, int(c.y0 + b * c.altura))
    x1, y1 = min(largura, int(c.x0 + d * c.largura)), min(altura, int(c.y0 + e * c.altura))
    return (x0, y0, x1, y1) if x1 - x0 > 16 and y1 - y0 > 16 else None


def aparar_teto(rgb: np.ndarray, alpha: np.ndarray, zoom: np.ndarray, caixa: tuple[int, int, int, int]) -> np.ndarray:
    """Tira do recorte a parede colada no teto: pedaço que o zoom diz ser fundo, que encosta no
    fundo de fora do carro e que tem a textura da parede em volta. Só tira, nunca acrescenta."""
    from media import background_removal as recorte

    x0, y0, x1, y1 = caixa
    sl = (slice(y0, y1), slice(x0, x1))
    fundo = alpha < 16
    candidatos = np.zeros(alpha.shape, bool)
    candidatos[sl] = (alpha[sl] > 128) & (zoom < 128)
    if not candidatos.any():
        return alpha
    encosta = ndimage.binary_dilation(fundo, iterations=2)
    rotulos, n = ndimage.label(candidatos)
    tex = recorte.textura(rgb)
    tirar = np.zeros(alpha.shape, bool)
    for i, fatia in enumerate(ndimage.find_objects(rotulos), start=1):
        pedaco = rotulos == i
        if np.count_nonzero(pedaco) < 30 or not (pedaco & encosta).any():
            continue
        if recorte.parece_parede(pedaco, tex, fundo):
            tirar |= pedaco
    if not tirar.any():
        return alpha
    # borda macia: no pedaço vale o alfa do zoom, um pouco para fora também
    perto = ndimage.binary_dilation(tirar, iterations=2) & ndimage.binary_dilation(candidatos, iterations=2)
    saida = alpha.copy()
    z = np.zeros_like(alpha)
    z[sl] = zoom
    saida[perto] = np.minimum(alpha[perto], z[perto])
    return sem_entalhes_no_teto(saida, alpha, perto)


def sem_entalhes_no_teto(saida: np.ndarray, antes: np.ndarray, tirado: np.ndarray) -> np.ndarray:
    """Devolve ao teto os entalhes estreitos que a aparagem abriu. O pedaço de parede tirado pode
    vir colado a uma fresta preta de carro (no Veloster, entre o friso do teto e a traseira): sem
    ela o friso fica solto como uma ponta e o fundo aparece por baixo. Um fechamento morfológico
    pequeno acha essas frestas; só volta o que a aparagem tirou."""
    c = masks.caixa(antes > 128)
    if c is None:
        return saida
    raio = max(2, int(round(c.largura * ENTALHE)))
    y, x = np.ogrid[-raio : raio + 1, -raio : raio + 1]
    disco = x * x + y * y <= raio * raio
    solido = saida > 128
    # margem para o fechamento não colar no limite da imagem
    fechado = ndimage.binary_closing(np.pad(solido, raio + 1), structure=disco)[
        raio + 1 : -(raio + 1), raio + 1 : -(raio + 1)
    ]
    volta = fechado & ~solido & tirado
    if not volta.any():
        return saida
    final = saida.copy()
    final[volta] = antes[volta]
    return final


def peso_da_regiao(altura: int, largura: int, borda_da_foto: tuple[bool, bool, bool, bool]) -> np.ndarray:
    """Peso (HxW, 0 a 1) da região: 1 no meio, caindo a 0 nas bordas dela (menos onde a borda da
    região é a borda da foto: ali não há emenda). `borda_da_foto` = (esquerda, topo, direita, baixo)."""
    y = np.arange(altura, dtype=np.float32)[:, None]
    x = np.arange(largura, dtype=np.float32)[None, :]
    faixa_x, faixa_y = max(2.0, largura * EMENDA), max(2.0, altura * EMENDA)
    esq = np.ones_like(x) if borda_da_foto[0] else np.clip(x / faixa_x, 0, 1)
    dir_ = np.ones_like(x) if borda_da_foto[2] else np.clip((largura - 1 - x) / faixa_x, 0, 1)
    topo = np.ones_like(y) if borda_da_foto[1] else np.clip(y / faixa_y, 0, 1)
    baixo = np.ones_like(y) if borda_da_foto[3] else np.clip((altura - 1 - y) / faixa_y, 0, 1)
    p = np.minimum(np.minimum(esq, dir_), np.minimum(topo, baixo))
    return p * p * (3 - 2 * p)


def juntar(alpha: np.ndarray, zoom: dict[str, np.ndarray], regioes: dict[str, tuple[int, int, int, int]]) -> np.ndarray:
    """Troca o recorte pelo do zoom perto da borda do carro, região por região."""
    c = masks.caixa(alpha > 128)
    if c is None:
        return alpha.copy()
    miolo = ndimage.binary_erosion(alpha > 128, iterations=max(2, int(c.largura * MIOLO)))
    miolo = ndimage.gaussian_filter(miolo.astype(np.float32), 2.0)
    altura, largura = alpha.shape
    saida = alpha.astype(np.float32)
    for nome, (x0, y0, x1, y1) in regioes.items():
        if nome not in zoom:
            continue
        borda = (x0 == 0, y0 == 0, x1 == largura, y1 == altura)
        peso = peso_da_regiao(y1 - y0, x1 - x0, borda) * (1 - miolo[y0:y1, x0:x1])
        z = zoom[nome].astype(np.float32)
        saida[y0:y1, x0:x1] = saida[y0:y1, x0:x1] * (1 - peso) + z * peso
    return np.clip(np.rint(saida), 0, 255).astype(np.uint8)


def sem_ilhas_novas(novo: np.ndarray, antes: np.ndarray) -> np.ndarray:
    """O zoom só acrescenta o que se liga ao carro de antes (braço do retrovisor, borda do pneu).
    Pedaço novo e solto (uma caixa na parede dentro da região do retrovisor) sai."""
    solido = novo > 128
    rotulos, n = ndimage.label(solido)
    if n <= 1:
        return novo
    ligados = np.unique(rotulos[solido & (antes > 128)])
    soltos = solido & ~np.isin(rotulos, ligados[ligados > 0])
    if not soltos.any():
        return novo
    saida = novo.copy()
    saida[ndimage.binary_dilation(soltos, iterations=2) & (antes <= 128)] = 0
    return saida


def sem_mordidas_na_base(
    novo: np.ndarray,
    antes: np.ndarray,
    segunda: np.ndarray,
    regioes: dict[str, tuple[int, int, int, int]],
) -> np.ndarray:
    """Na base, o zoom só acerta a borda: um pedaço que ele tira e que entra mais de
    `MORDIDA_PROFUNDA` px no recorte de antes, onde a segunda opinião ainda vê carro, volta.
    Foi o caso do pneu da frente contra a sombra escura do piso (entalhe de ~30 px) e do protetor
    de baixo da frente: o zoom, sem o resto do carro, toma a peça preta pelo piso."""
    saida = novo.copy()
    solido = antes > 128
    profundidade = ndimage.distance_transform_edt(solido)
    for nome, (x0, y0, x1, y1) in regioes.items():
        if not nome.startswith("base"):
            continue
        sl = (slice(y0, y1), slice(x0, x1))
        # mordida inclui o que o zoom deixou meio transparente (o fundo apareceria através)
        tirado = solido[sl] & (novo[sl] < OPACO)
        rotulos, n = ndimage.label(tirado)
        for i in range(1, n + 1):
            pedaco = rotulos == i
            if profundidade[sl][pedaco].max() <= MORDIDA_PROFUNDA:
                continue  # acerto de borda
            if (segunda[sl][pedaco] > 128).mean() < 0.5:
                continue  # a segunda opinião também vê fundo: o zoom tem razão
            # volta o miolo da mordida (e a borda dele até a mesma profundidade); a parte rasa do
            # pedaço, longe do miolo (sombra do piso colada no recorte), fica como o zoom decidiu
            miolo = pedaco & (profundidade[sl] > MORDIDA_PROFUNDA)
            volta = ndimage.binary_dilation(miolo, iterations=MORDIDA_PROFUNDA + 1) & pedaco
            saida[sl][volta] = np.maximum(saida[sl][volta], antes[sl][volta])
    return saida


def recortar_regioes(foto: Image.Image, regioes: dict, cache: Path | None = None, prefixo: str = "") -> dict:
    """Roda o modelo principal em cada região (ou lê do cache). Devolve {nome: alfa da região}."""
    from media import background_removal as recorte

    saida = {}
    for nome, caixa in regioes.items():
        arquivo = cache / f"{prefixo}_zoom_{nome}_{'_'.join(map(str, caixa))}.png" if cache else None
        if arquivo and arquivo.is_file():
            saida[nome] = np.array(Image.open(arquivo).convert("L"))
            continue
        saida[nome] = recorte.mascara(foto.crop(caixa))
        if arquivo:
            arquivo.parent.mkdir(parents=True, exist_ok=True)
            Image.fromarray(saida[nome]).save(arquivo)
    return saida


def refinar(
    foto: Image.Image,
    alpha: np.ndarray,
    cache: Path | None = None,
    prefixo: str = "",
    segunda: np.ndarray | None = None,
) -> dict:
    """Aplica o R5. Com `segunda` (recorte do modelo rápido), o zoom da base não morde o carro.
    Devolve {alpha, mudou (bool), relatorio}."""
    from media import background_removal as recorte

    regioes = caixas(alpha)
    if not regioes:
        return {"alpha": alpha.copy(), "mudou": np.zeros(alpha.shape, bool), "relatorio": {"regioes": []}}
    teto = caixa_do_teto(alpha)
    todas = {**regioes, **({"teto": teto} if teto else {})}
    zoom = recortar_regioes(foto, todas, cache, prefixo)
    novo = juntar(alpha, zoom, regioes)
    if segunda is not None:
        novo = sem_mordidas_na_base(novo, alpha, segunda, regioes)
    if teto:
        novo = aparar_teto(np.array(foto), novo, zoom["teto"], teto)
        regioes = todas
    novo = recorte.limpar_mascara(sem_ilhas_novas(novo, alpha))
    mudou = (novo > 128) != (alpha > 128)
    return {
        "alpha": novo,
        "mudou": mudou,
        "relatorio": {"regioes": sorted(regioes), "pixels_mudados": int(np.count_nonzero(mudou))},
    }
