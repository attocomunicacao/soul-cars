"""Motor P3 · Centro (guinada), só na foto de frente/traseira centralizada.

Com o fotógrafo um pouco fora do centro, o teto (mais atrás que o para-choque) escorrega para o
lado: o meio do teto não fica sobre o logotipo e um lado do teto parece maior. O motor mede:
- o eixo verdadeiro da frente pelas cores (grade, logotipo, faróis), entre 45% e 85% da altura
  do carro. O meio da silhueta erraria, porque aparece uma faixa da lateral daquele lado;
- o meio da silhueta do teto (2% a 30% da altura), ajustado por uma reta.
A correção (aplicada pela composição, P4) desloca cada linha de cima em rampa até o eixo da
frente, como arrastar os cantos de cima no Transformar do Photoshop; da altura do capô para baixo
nada se move, então pneus e piso ficam no lugar.

Embaixo o problema é outro: o lado mais perto da câmera fica mais largo (capô, farol e para-choque
"pesam" para um lado). `medir_simetria` mede a razão entre as meias-larguras em volta do eixo, e a
composição estreita um lado e alarga o outro na mesma proporção, linha a linha, até os dois lados
ficarem iguais; a largura total do carro não muda. Porta de `medirPerspectiva` do `car-align.js`.
Medidas puras sobre arrays, na foto já nivelada (P1).
"""

from __future__ import annotations

import numpy as np

# O desvio do teto é corrigido entre estes limites (fração da largura do carro). Abaixo do
# mínimo não aparece; acima do máximo o fotógrafo estava tão de lado que a correção entortaria
# o carro, e a foto fica como está.
DESVIO_MINIMO = 0.006
DESVIO_MAXIMO = 0.06
# Faixas (frações da altura do carro, de cima para baixo).
FAIXA_TETO = (0.02, 0.30)
FAIXA_CORPO = (0.55, 0.85)
FAIXA_CORES = (0.45, 0.85)
# Simetria dos lados (capô e para-choque): linhas medidas (frações da altura) e limites da
# diferença entre os lados que é corrigida (abaixo não aparece; acima a foto é de lado demais).
FAIXA_SIMETRIA = (0.05, 0.97)
SIMETRIA_MINIMA = 0.015
SIMETRIA_MAXIMA = 0.15
# Uma diferença de cor menor que esta (0 a 255) não decide o eixo: foto lisa fica no da silhueta.
DIFERENCA_CLARA = 0.5


def eixo_das_cores(mascara: np.ndarray, lum: np.ndarray, v0: int, v1: int, perto: float, folga: int) -> float:
    """Coluna contínua do eixo da frente pelas cores nas linhas v0..v1: a posição, perto de
    `perto`, em que a luminância espelhada mais se parece com a original."""
    m = mascara[v0 : v1 + 1]
    lu = lum[v0 : v1 + 1].astype(np.float32)
    largura = m.shape[1]

    def diferenca(soma: int) -> float:
        # espelho do pixel u em volta do eixo contínuo X é 2X − 1 − u = soma − u
        u = np.arange(max(0, soma - largura + 1), min(largura - 1, soma) + 1)
        if u.size == 0:
            return np.inf
        e = soma - u
        ok = m[:, u] & m[:, e]
        n = np.count_nonzero(ok)
        return float(np.abs(lu[:, u] - lu[:, e])[ok].sum() / n) if n else np.inf

    inicial = int(round(2 * perto - 1))
    melhor_soma, melhor = inicial, diferenca(inicial)
    for passo in range(1, folga + 1):
        for soma in (inicial - passo, inicial + passo):
            d = diferenca(soma)
            if d < melhor - DIFERENCA_CLARA:
                melhor_soma, melhor = soma, d
    return (melhor_soma + 1) / 2


def medir(mascara: np.ndarray, lum: np.ndarray | None = None) -> dict | None:
    """Desvio do teto numa vista simétrica já nivelada. Devolve {base, topo, altura, desvio,
    limite, largura, aplicar} em pixels da máscara (desvio: quanto o topo anda para a direita;
    limite: fração da altura em que o deslocamento chega a zero) ou None sem medida."""
    linhas = np.nonzero(mascara.any(axis=1))[0]
    if linhas.size < 20:
        return None
    v0, v1 = int(linhas[0]), int(linhas[-1])
    altura = v1 - v0
    tem = mascara.any(axis=1)
    esquerda = np.argmax(mascara, axis=1)
    direita = mascara.shape[1] - 1 - np.argmax(mascara[:, ::-1], axis=1)
    meios = np.where(tem, (esquerda + direita + 1) / 2, np.nan)
    colunas = np.nonzero(mascara.any(axis=0))[0]
    largura = int(colunas[-1] - colunas[0] + 1)

    def faixa(f0: float, f1: float) -> tuple[np.ndarray, np.ndarray]:
        vs = np.arange(int(round(v0 + altura * f0)), int(v0 + altura * f1) + 1)
        vs = vs[~np.isnan(meios[vs])]
        return (vs - v0) / altura, meios[vs]

    _, corpo = faixa(*FAIXA_CORPO)
    f_teto, m_teto = faixa(*FAIXA_TETO)
    if corpo.size < 5 or f_teto.size < 5:
        return None
    silhueta = float(np.median(corpo))
    base = (
        eixo_das_cores(
            mascara,
            lum,
            int(round(v0 + altura * FAIXA_CORES[0])),
            int(round(v0 + altura * FAIXA_CORES[1])),
            silhueta,
            int(round(2 * largura * DESVIO_MAXIMO)),
        )
        if lum is not None
        else silhueta
    )
    b, a = np.polyfit(f_teto, m_teto, 1)  # meio do teto = a + b·f
    desvio = base - a
    # Onde a reta do teto encontra o meio do corpo: ali o escorregão acaba. Sem tendência clara, 60%.
    resto = silhueta - a
    encontro = resto / b if b != 0 and np.sign(b) == np.sign(resto) else 0.6
    limite = float(min(0.75, max(0.3, encontro)))
    aplicar = largura * DESVIO_MINIMO <= abs(desvio) <= largura * DESVIO_MAXIMO
    return {
        "base": float(base),
        "silhueta": silhueta,
        "topo": v0,
        "altura": altura,
        "desvio": float(desvio),
        "limite": limite,
        "largura": largura,
        "aplicar": bool(aplicar),
    }


def medir_simetria(mascara: np.ndarray, eixo: float) -> dict | None:
    """Peso dos lados em volta do eixo da frente, já com o teto centrado: razão entre a meia-largura
    da esquerda e a da direita em cada linha, ajustada por uma reta na altura do carro (o lado mais
    perto da câmera cresce para baixo, no capô e no para-choque). Linhas fora da reta (retrovisores)
    não contam. Devolve {topo, altura, a, b, aplicar} (razão = a + b·f, f de 0 no teto a 1 na base)
    ou None sem medida."""
    linhas = np.nonzero(mascara.any(axis=1))[0]
    if linhas.size < 20:
        return None
    v0, v1 = int(linhas[0]), int(linhas[-1])
    altura = max(1, v1 - v0)
    vs = np.arange(int(v0 + altura * FAIXA_SIMETRIA[0]), int(v0 + altura * FAIXA_SIMETRIA[1]) + 1)
    vs = vs[mascara[vs].any(axis=1)]
    esquerda = eixo - np.argmax(mascara[vs], axis=1)
    direita = mascara.shape[1] - np.argmax(mascara[vs, ::-1], axis=1) - eixo
    ok = (esquerda > 0) & (direita > 0)
    if np.count_nonzero(ok) < 10:
        return None
    f = (vs[ok] - v0) / altura
    razao = esquerda[ok] / direita[ok]
    b, a = np.polyfit(f, razao, 1)
    for _ in range(2):  # sem os retrovisores: saem as linhas longe da reta
        resto = np.abs(razao - (a + b * f))
        perto = resto <= max(0.01, 2.5 * float(np.median(resto)))
        if np.count_nonzero(perto) < 10:
            break
        b, a = np.polyfit(f[perto], razao[perto], 1)
    pior = max(abs(a - 1), abs(a + b - 1))
    return {
        "topo": float(v0),
        "altura": float(altura),
        "a": float(a),
        "b": float(b),
        "aplicar": bool(SIMETRIA_MINIMA <= pior <= SIMETRIA_MAXIMA),
    }


def escalas_da_simetria(altura_imagem: int, simetria: dict) -> tuple[np.ndarray, np.ndarray]:
    """Escala horizontal da esquerda e da direita (em volta do eixo) em cada linha da imagem: os
    dois lados ficam com a média das meias-larguras, então a largura total não muda."""
    y = np.arange(altura_imagem, dtype=np.float64)
    f = np.clip((y - simetria["topo"]) / max(simetria["altura"], 1.0), 0, 1)
    razao = np.clip(simetria["a"] + simetria["b"] * f, 1 - SIMETRIA_MAXIMA, 1 + SIMETRIA_MAXIMA)
    # meia-largura da esquerda = razao · direita; alvo = média das duas
    return (1 + 1 / razao) / 2, (1 + razao) / 2


def deslocamentos(altura_imagem: int, topo: float, altura: float, desvio: float, limite: float) -> np.ndarray:
    """Deslocamento horizontal (pixels, para a direita) de cada linha da imagem: `desvio` no topo
    do carro, caindo em rampa até zero em `limite` da altura dele; abaixo disso, zero."""
    y = np.arange(altura_imagem, dtype=np.float64)
    f = np.maximum(0.0, (y - topo) / max(altura, 1.0))
    return desvio * np.maximum(0.0, 1.0 - f / limite)
