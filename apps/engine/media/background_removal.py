"""Remoção de fundo local (rembg).

Porta do antigo remover_fundo.py: mantém só o maior objeto (o carro) e preenche buracos internos,
para que vidros e para-brisa não fiquem transparentes.

Modelo padrão: BiRefNet-lite (~224 MB). Medido em foto de 1600x1200, só no processador:
  - BiRefNet completo (~900 MB): 35 a 60 s por foto; recorta bem o teto e os vidros escuros;
  - BiRefNet-lite: 14 a 24 s por foto, com a mesma qualidade nos vidros e no teto solar;
  - ISNet (~180 MB): 2 a 4 s por foto, mas pode cortar vidros escuros e teto solar (MODELO_RAPIDO).
O modelo é baixado no primeiro uso.
"""

from __future__ import annotations

import io
import os
from functools import lru_cache
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

# O rembg importa o pymatting (alpha matting, que não usamos), e ele compila funções paralelas
# do numba já na importação. Isso carrega a DLL numba/np/ufunc/workqueue.pyd, que o Smart App
# Control do Windows bloqueia ("An Application Control policy has blocked this file").
# Sem o JIT, o numba não carrega DLL nenhuma e o recorte não muda (só usamos only_mask).
os.environ.setdefault("NUMBA_DISABLE_JIT", "1")

MODELO = "birefnet-general-lite"
MODELO_RAPIDO = "isnet-general-use"  # ~4 s, mas pode cortar vidro escuro e teto solar
MODELO_QUALIDADE = "birefnet-general"  # ~45 s; só se o recorte padrão falhar numa foto
MAX_PIXELS = 50_000_000


@lru_cache(maxsize=2)
def _sessao(modelo: str):
    from rembg import new_session

    return new_session(modelo)


# Peças soltas que continuam sendo do carro: um retrovisor escuro sobre parede escura costuma vir
# separado da coluna por um vão de parede. Fica se estiver a até PECA_DISTANCIA (fração da largura
# do carro) do corpo e tiver ao menos PECA_AREA_MINIMA da área dele. Medido na GLA: o retrovisor
# tinha 0,7% da área e ficava a ~1% da largura; sobras de piso e parede ficam bem abaixo da área.
PECA_DISTANCIA = 0.03
PECA_AREA_MINIMA = 0.001
# Alfa médio mínimo para o fechamento de frestas entrar no carro (ver limpar_mascara).
FECHAMENTO_ALFA = 40


def manter_carro(solido: np.ndarray) -> np.ndarray:
    """O maior objeto (o corpo do carro) e as peças soltas perto dele (retrovisores, antena).
    Sobras pequenas ou longe do carro somem."""
    rotulos, n = ndimage.label(solido)
    if n <= 1:
        return solido.copy()
    indices = range(1, n + 1)
    tamanhos = ndimage.sum(solido, rotulos, indices)
    corpo_id = int(np.argmax(tamanhos)) + 1
    corpo = rotulos == corpo_id
    colunas = np.nonzero(corpo.any(axis=0))[0]
    distancia = max(2, int((colunas[-1] - colunas[0] + 1) * PECA_DISTANCIA))
    vizinhanca = ndimage.binary_dilation(corpo, iterations=distancia)
    perto = ndimage.maximum(vizinhanca, rotulos, indices)
    manter = [
        i
        for i, t, p in zip(indices, tamanhos, perto)
        if i == corpo_id or (p and t >= tamanhos[corpo_id - 1] * PECA_AREA_MINIMA)
    ]
    return np.isin(rotulos, manter)


def limpar_mascara(alpha: np.ndarray) -> np.ndarray:
    """Mantém o carro e as peças soltas dele, fecha vidros e buracos e apaga resíduos de fora."""
    solido = manter_carro(alpha > 128)
    # preenche vidros e qualquer buraco fechado dentro do carro
    preenchido = ndimage.binary_fill_holes(solido)
    # O fechamento junta vidros abertos por uma fresta, mas também fecharia o vão de parede entre o
    # retrovisor e a coluna. Só entra o que o modelo já achava um pouco carro (alfa médio acima de
    # FECHAMENTO_ALFA); vão de parede vem com alfa quase zero.
    fechado = ndimage.binary_fill_holes(ndimage.binary_closing(preenchido, structure=np.ones((15, 15)), iterations=2))
    extra = fechado & ~preenchido
    rotulos, n = ndimage.label(extra)
    if n:
        indices = range(1, n + 1)
        medias = ndimage.mean(alpha.astype(np.float32), rotulos, indices)
        preenchido = preenchido | np.isin(rotulos, [i for i, m in zip(indices, medias) if m > FECHAMENTO_ALFA])
    saida = alpha.copy()
    saida[preenchido & ~(alpha > 128)] = 255  # buracos viram opacos
    saida[~ndimage.binary_dilation(preenchido, iterations=3)] = 0  # resíduos fora do carro somem
    return saida


# Simetria (fotos de frente e de traseira): a silhueta espelhada tem que coincidir com a
# original em pelo menos SIMETRIA_MINIMA (interseção sobre união). Em 3/4 e lateral fica
# bem abaixo disso e nada é alterado.
SIMETRIA_MINIMA = 0.85
# Diferença de cor (RGB, 0 a 441) para considerar "a mesma peça" do outro lado do carro
# ou "o mesmo fundo" da vizinhança.
COR_PARECIDA = 60.0
# Do outro lado a mesma peça pode estar na sombra: a tolerância é maior que a do fundo.
COR_DO_OUTRO_LADO = 100.0
# Acima disso (fração da área do carro), a mudança deixa de ser um retrovisor ou uma
# sobra de parede: a foto provavelmente não é simétrica e a máscara fica como veio.
MUDANCA_MAXIMA = 0.04
# Parede de folhagem é muito texturizada; lataria refletindo a parede é lisa. Um pedaço só é
# tirado como "fundo" se a textura dele for ao menos esta fração da textura do fundo vizinho.
TEXTURA_DO_FUNDO = 0.7
# E o fundo em volta precisa ser folhagem (oscilação do detalhe fino ≥ isto; folhagem ~18–21,
# piso liso ~7–9). Contra o piso claro a cor prata do carro e a do concreto se confundem: na
# dúvida, o pedaço fica no carro.
TEXTURA_DE_FOLHAGEM = 12.0
# Faixa de baixo do carro (fração da altura) em que a simetria não acrescenta nada: ali o outro
# lado tem sombra e piso, e o espelho colaria chão no pneu.
FAIXA_DO_CHAO = 0.12


def textura(rgb: np.ndarray) -> np.ndarray:
    """Detalhe fino da luminância (float32): luminância menos a versão desfocada. Na folhagem
    oscila muito; na lataria, mesmo refletindo a parede, fica perto de zero."""
    lum = rgb.astype(np.float32) @ np.array([0.299, 0.587, 0.114], np.float32)
    return lum - ndimage.gaussian_filter(lum, 1.5)


def parece_parede(pedaco: np.ndarray, tex: np.ndarray, fundo: np.ndarray) -> bool:
    """True se o pedaço tem textura de parede: o fundo em volta é folhagem e a oscilação do detalhe
    fino só dentro do pedaço (longe da borda, que tem o contraste carro/fundo) é ao menos
    TEXTURA_DO_FUNDO × a do fundo em volta."""
    if not pedaco.any():
        return False
    miolo = ndimage.binary_erosion(pedaco, iterations=2)
    if np.count_nonzero(miolo) < 20:
        miolo = pedaco
    anel = ndimage.binary_dilation(pedaco, iterations=25) & ndimage.binary_erosion(fundo, iterations=3)
    if np.count_nonzero(anel) < 20:
        return False
    fundo_em_volta = float(np.std(tex[anel]))
    if fundo_em_volta < TEXTURA_DE_FOLHAGEM:
        return False
    return float(np.std(tex[miolo])) >= TEXTURA_DO_FUNDO * fundo_em_volta


def tirar_lisos(pedacos: np.ndarray, rgb: np.ndarray, fundo: np.ndarray) -> np.ndarray:
    """Dos pedacos (bool), mantém só os que parecem parede pela textura."""
    rotulos, n = ndimage.label(pedacos)
    if n == 0:
        return pedacos
    tex = textura(rgb)
    saida = np.zeros_like(pedacos)
    for i, fatia in enumerate(ndimage.find_objects(rotulos), 1):
        y0, y1 = max(0, fatia[0].start - 30), fatia[0].stop + 30
        x0, x1 = max(0, fatia[1].start - 30), fatia[1].stop + 30
        local = (slice(y0, y1), slice(x0, x1))
        pedaco = rotulos[local] == i
        if parece_parede(pedaco, tex[local], fundo[local]):
            saida[local] |= pedaco
    return saida


def _eixo_simetria(solido: np.ndarray) -> tuple[int, float]:
    """Acha o eixo vertical de simetria da silhueta. Devolve (2 × coluna do eixo, IoU)."""
    altura, largura = solido.shape
    passo = max(1, largura // 400)
    pequeno = solido[::passo, ::passo]
    colunas = np.nonzero(pequeno.any(axis=0))[0]
    if colunas.size == 0:
        return 0, 0.0

    def iou(soma: int, mascara: np.ndarray) -> float:
        # espelho de x é soma − x; colunas fora da imagem contam como vazias
        w = mascara.shape[1]
        espelho = np.zeros_like(mascara)
        x = np.arange(w)
        origem = soma - x
        ok = (origem >= 0) & (origem < w)
        espelho[:, x[ok]] = mascara[:, origem[ok]]
        uniao = np.count_nonzero(mascara | espelho)
        return np.count_nonzero(mascara & espelho) / uniao if uniao else 0.0

    centro = int(colunas[0] + colunas[-1])
    folga = max(2, (colunas[-1] - colunas[0]) // 8)
    melhor = max(range(centro - folga, centro + folga + 1), key=lambda s: iou(s, pequeno))
    # refina na resolução cheia, em volta do melhor eixo da cópia reduzida
    cheia = melhor * passo + (passo - 1)
    candidatos = range(cheia - 2 * passo, cheia + 2 * passo + 1)
    soma = max(candidatos, key=lambda s: iou(s, solido))
    return soma, iou(soma, solido)


def _espelhar(matriz: np.ndarray, soma: int, vazio=0) -> np.ndarray:
    """Espelha as colunas em volta do eixo (x → soma − x); o que cai fora fica `vazio`."""
    largura = matriz.shape[1]
    saida = np.full_like(matriz, vazio)
    x = np.arange(largura)
    origem = soma - x
    ok = (origem >= 0) & (origem < largura)
    saida[:, x[ok]] = matriz[:, origem[ok]]
    return saida


def completar_simetria(rgb: np.ndarray, alpha: np.ndarray) -> np.ndarray:
    """Em foto de frente ou de traseira, completa pela simetria do carro o que o modelo
    perdeu (ex.: um retrovisor branco sobre parede verde) e tira sobras de fundo presas
    de um lado só. Só aceita pixels cuja cor na foto confirme a mudança: um pedaço é
    acrescentado se parece com a peça do outro lado e não com o fundo vizinho, e é retirado
    se parece com o fundo vizinho. Em 3/4, lateral ou foto sem simetria, devolve a máscara
    sem mudança. Nada é acrescentado na faixa do chão, e só sai o que tem textura de parede."""
    solido = alpha > 128
    area = np.count_nonzero(solido)
    if area == 0:
        return alpha
    soma, simetria = _eixo_simetria(solido)
    if simetria < SIMETRIA_MINIMA:
        return alpha

    cor = ndimage.uniform_filter(rgb.astype(np.float32), size=(5, 5, 1))
    cor_espelhada = _espelhar(cor, soma)
    solido_espelhado = _espelhar(solido, soma, False)

    # cor média do fundo em volta de cada ponto (janela larga, só pixels transparentes)
    fundo = (alpha < 16).astype(np.float32)
    peso = ndimage.uniform_filter(fundo, size=61)
    media_fundo = ndimage.uniform_filter(rgb.astype(np.float32) * fundo[..., None], size=(61, 61, 1))
    tem_fundo = peso > 0.05
    media_fundo = media_fundo / np.maximum(peso, 1e-6)[..., None]
    perto_do_fundo = tem_fundo & (np.linalg.norm(cor - media_fundo, axis=2) < COR_PARECIDA)

    # 1) acrescentar: o outro lado é carro, a cor bate com a do outro lado e não é o fundo
    igual_ao_outro_lado = np.linalg.norm(cor - cor_espelhada, axis=2) < COR_DO_OUTRO_LADO
    acrescentar = solido_espelhado & ~solido & igual_ao_outro_lado & ~perto_do_fundo
    linhas = np.flatnonzero(solido.any(axis=1))
    chao = linhas[-1] - (linhas[-1] - linhas[0]) * FAIXA_DO_CHAO
    acrescentar[int(chao) :] = False
    acrescentar = ndimage.binary_opening(acrescentar, iterations=2)
    acrescentar = _pedacos_grudados(acrescentar, solido, minimo=max(50, area // 2000))

    completo = solido | acrescentar
    # 2) retirar: do outro lado não há carro e a cor é a do fundo vizinho
    completo_espelhado = _espelhar(completo, soma, False)
    retirar = solido & ~completo_espelhado & perto_do_fundo
    retirar = ndimage.binary_opening(retirar, iterations=2)
    retirar = tirar_lisos(retirar, rgb, alpha < 16)

    mudanca = np.count_nonzero(acrescentar) + np.count_nonzero(retirar)
    if mudanca == 0 or mudanca > area * MUDANCA_MAXIMA:
        return alpha

    saida = alpha.copy()
    # a borda do pedaço acrescentado herda a suavidade da borda do outro lado
    alpha_espelhado = _espelhar(alpha, soma)
    zona = ndimage.binary_dilation(acrescentar, iterations=2)
    saida[zona] = np.maximum(saida[zona], alpha_espelhado[zona])
    saida[retirar] = 0
    return limpar_mascara(saida)


def _pedacos_grudados(pedacos: np.ndarray, carro: np.ndarray, minimo: int) -> np.ndarray:
    """Mantém só os pedaços com área mínima que encostam no carro."""
    rotulos, n = ndimage.label(pedacos)
    if n == 0:
        return pedacos
    vizinhanca = ndimage.binary_dilation(carro, iterations=3)
    indices = range(1, n + 1)
    tamanhos = ndimage.sum(pedacos, rotulos, indices)
    encostam = ndimage.maximum(vizinhanca, rotulos, indices)
    manter = [i for i, t, e in zip(indices, tamanhos, encostam) if t >= minimo and e]
    return np.isin(rotulos, manter)


def _abrir(data: bytes) -> Image.Image:
    try:
        image = Image.open(io.BytesIO(data))
        image.load()
    except Exception as exc:  # noqa: BLE001
        raise ValueError("Não foi possível abrir a foto. Use PNG, JPG ou WebP.") from exc
    if image.width * image.height > MAX_PIXELS:
        raise ValueError("A foto excede 50 megapixels.")
    return image.convert("RGB")


def mascara(imagem: Image.Image, modelo: str = MODELO) -> np.ndarray:
    """Alfa (HxW uint8) que o modelo dá para a foto, sem limpeza. O estúdio usa o modelo rápido
    como segunda opinião para auditar o recorte principal."""
    from rembg import remove

    return np.array(remove(imagem.convert("RGB"), session=_sessao(modelo), only_mask=True).convert("L"))


def remover(data: bytes, modelo: str = MODELO, progresso=None) -> bytes:
    """PNG com fundo transparente, nas MESMAS dimensões da foto original
    (o sistema de piso real depende do alinhamento com a foto com fundo)."""
    from rembg import remove

    # O recorte não tem como medir o avanço por dentro: o app mostra a etapa atual,
    # com as porcentagens tiradas do tempo médio de cada uma.
    aviso = progresso or (lambda pct, texto="": None)
    aviso(5, "Abrindo a foto")
    imagem = _abrir(data)
    aviso(15, "Carregando o modelo de recorte")
    sessao = _sessao(modelo)
    aviso(30, "Separando o carro do fundo")
    mascara = remove(imagem, session=sessao, only_mask=True)
    aviso(80, "Fechando vidros e acertando as bordas")
    alpha = limpar_mascara(np.array(mascara.convert("L")))
    aviso(92, "Gravando o PNG")
    rgba = imagem.convert("RGBA")
    rgba.putalpha(Image.fromarray(alpha))
    buf = io.BytesIO()
    rgba.save(buf, "PNG", optimize=False)
    aviso(100, "Recorte pronto")
    return buf.getvalue()


def remover_arquivo(origem: str, destino: str | None = None, modelo: str = MODELO, progresso=None) -> str:
    """Recorta um arquivo do disco. Sem destino, grava <nome>_sem_fundo.png ao lado."""
    src = Path(origem)
    if not src.is_file():
        raise ValueError(f"Foto não encontrada: {origem}")
    out = Path(destino) if destino else src.with_name(f"{src.stem}_sem_fundo.png")
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_bytes(remover(src.read_bytes(), modelo, progresso))
    return str(out)
