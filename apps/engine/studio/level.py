"""Motor P1 · Nivelamento (rolagem): o celular girado deixa um retrovisor mais baixo que o outro.

Primeiro motor da geometria, porque todas as outras medidas (prumo, eixo, enquadramento) supõem
o horizonte nivelado. Porta para Python do que o editor fazia em `car-align.js`:
- vista simétrica (frente/traseira centralizada): a silhueta diz que a vista é simétrica, e o
  giro sai das bordas de dentro da frente (faróis, grade, neblina, placa) casadas com o próprio
  espelho. Medido na Sorento, GLA e Yaris: a silhueta errava até 0,6° (retrovisores podem estar
  regulados diferentes); as bordas deixam neblina e placa na mesma linha. Se as bordas não
  derem medida firme, vale o giro da silhueta;
- vista em perspectiva (3/4, lateral): usa as linhas quase verticais de dentro da carroceria
  (portas, colunas, faróis), que ficam no prumo quando a câmera está nivelada.

Convenção: `angulo` em graus no sentido anti-horário, o mesmo de `PIL.Image.rotate`; aplicar
`imagem.rotate(angulo)` nivela o carro. Medidas puras sobre arrays (sem disco).
"""

from __future__ import annotations

import numpy as np
from PIL import Image
from scipy import ndimage

from studio import masks

# Abaixo disso o giro não aparece na peça; acima, a medida provavelmente errou.
ANGULO_MINIMO = 0.25
ANGULO_MAXIMO = 6.0
# Concordância (interseção sobre união) da silhueta inteira com o espelho para ser frente/traseira.
SIMETRIA_MINIMA = 0.9
# Fração de cima da caixa do carro usada para nivelar a vista simétrica.
PARTE_DE_CIMA = 0.55
# Bordas da frente: faixa da altura do carro usada (faróis até a placa; o para-brisa reflete
# o ambiente e fica de fora) e correlação mínima com o espelho para confiar no giro.
BORDAS_FAIXA = (0.35, 0.9)
BORDAS_CORRELACAO = 0.6
# Vista em perspectiva: só gira se esta fração (ponderada) das bordas verticais concordar com a
# reta ajustada. Medido: linhas retas de verdade dão 0,99; Sorento, GLA e Yaris em 3/4 dão de 0,31
# a 0,44, porque portas e colunas são curvas ou inclinadas por desenho. Ali o giro medido (até
# 1,9°) é ruído e não se aplica.
CONCORDANCIA_MINIMA = 0.75
# A medida roda numa cópia reduzida a esta largura (640: as bordas da frente precisam de detalhe).
LARGURA_ANALISE = 640


def reduzir(mascara: np.ndarray, rgb: np.ndarray | None = None, largura: int = LARGURA_ANALISE):
    """Cópia reduzida da máscara (e da foto) para medir rápido. Devolve (mascara, rgb, escala)."""
    escala = min(1.0, largura / mascara.shape[1])
    if escala == 1.0:
        return mascara, rgb, 1.0
    tamanho = (max(1, round(mascara.shape[1] * escala)), max(1, round(mascara.shape[0] * escala)))
    m = np.array(Image.fromarray(mascara.astype(np.uint8) * 255).resize(tamanho, Image.BILINEAR)) > 127
    r = np.array(Image.fromarray(rgb).resize(tamanho, Image.BILINEAR)) if rgb is not None else None
    return m, r, escala


def girar_mascara(mascara: np.ndarray, angulo: float) -> np.ndarray:
    """Máscara girada `angulo` graus (anti-horário) em volta do centro, no mesmo tamanho."""
    if angulo == 0:
        return mascara
    return ndimage.rotate(mascara.astype(np.uint8), angulo, reshape=False, order=0, mode="constant") > 0


def simetria(mascara: np.ndarray, fracao: float = 1.0) -> tuple[float, float]:
    """Melhor concordância da silhueta com o próprio espelho e o eixo dela. `fracao` limita a
    medida à parte de cima da caixa. O eixo é procurado perto do meio da silhueta. Devolve
    (nota de 0 a 1, eixo em pixels contínuos: o centro do pixel x é x + 0,5)."""
    c = masks.caixa(mascara)
    if c is None:
        return 0.0, mascara.shape[1] / 2
    corte = c.y0 + max(1, int(round(c.altura * fracao)))
    m = mascara[c.y0 : corte, c.x0 : c.x1 + 1]
    largura = m.shape[1]
    espelho = m[:, ::-1]
    total = np.count_nonzero(m)
    folga = max(2, largura // 10)
    melhor = (0.0, 0)
    # deslocar o espelho k colunas põe o eixo em (largura - 1 + k) / 2 (coordenada local)
    for k in range(-folga, folga + 1):
        if k >= 0:
            inter = np.count_nonzero(m[:, k:] & espelho[:, : largura - k])
        else:
            inter = np.count_nonzero(m[:, : largura + k] & espelho[:, -k:])
        nota = inter / (2 * total - inter) if total else 0.0
        if nota > melhor[0]:
            melhor = (nota, k)
    return melhor[0], c.x0 + (largura - 1 + melhor[1]) / 2 + 0.5


def melhor_giro(mascara: np.ndarray, fracao: float = PARTE_DE_CIMA) -> tuple[float, float]:
    """Giro que deixa a parte de cima mais simétrica: passo de 0,5° e depois de 0,1°.
    Devolve (angulo, nota)."""

    def nota(a: float) -> float:
        return simetria(girar_mascara(mascara, a), fracao)[0]

    grossos = np.arange(-ANGULO_MAXIMO, ANGULO_MAXIMO + 1e-9, 0.5)
    centro = max(grossos, key=nota)
    finos = np.arange(centro - 0.5, centro + 0.5 + 1e-9, 0.1)
    melhor = max(finos, key=nota)
    return float(round(melhor, 2)), nota(melhor)


def _correlacao_espelhada(faixa: np.ndarray) -> float:
    """Maior correlação normalizada entre a faixa e o próprio espelho, com o eixo perto do meio."""
    largura = faixa.shape[1]
    espelho = faixa[:, ::-1]
    melhor = 0.0
    for k in range(-(largura // 12), largura // 12 + 1):
        a, b = (faixa[:, k:], espelho[:, : largura - k]) if k >= 0 else (faixa[:, : largura + k], espelho[:, -k:])
        den = np.sqrt((a * a).sum() * (b * b).sum())
        if den > 0:
            melhor = max(melhor, float((a * b).sum() / den))
    return melhor


def giro_pelas_bordas(rgb: np.ndarray, mascara: np.ndarray) -> tuple[float, float]:
    """Giro (anti-horário) que deixa as bordas de dentro da frente/traseira simétricas: passo de
    0,5° entre ±3° e depois de 0,1°. Devolve (angulo, correlação de 0 a 1)."""
    g = ndimage.gaussian_filter(rgb.astype(np.float32).mean(axis=2), 1.0)
    borda = ndimage.gaussian_filter(np.hypot(ndimage.sobel(g, 1), ndimage.sobel(g, 0)), 1.5)

    def nota(angulo: float) -> float:
        b = ndimage.rotate(borda, angulo, reshape=False, order=1) if angulo else borda
        m = girar_mascara(mascara, angulo)
        c = masks.caixa(m)
        if c is None:
            return 0.0
        y0 = int(c.y0 + c.altura * BORDAS_FAIXA[0])
        y1 = int(c.y0 + c.altura * BORDAS_FAIXA[1])
        miolo = ndimage.binary_erosion(m, iterations=4)
        return _correlacao_espelhada((b * miolo)[y0:y1, c.x0 : c.x1 + 1])

    centro = max(np.arange(-3.0, 3.0 + 1e-9, 0.5), key=nota)
    melhor = max(np.arange(centro - 0.4, centro + 0.4 + 1e-9, 0.1), key=nota)
    return float(round(melhor, 2)), nota(melhor)


def bordas_verticais(rgb: np.ndarray, mascara: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray] | None:
    """Bordas quase verticais (até 10°) de dentro do carro, só as 20% mais fortes (reflexo e
    textura de pintura ficam de fora). Devolve (x, inclinação em graus, força) ou None."""
    # suaviza antes do Sobel: linha nítida e quase vertical vira escada de degraus verticais
    lum = ndimage.gaussian_filter(rgb.astype(np.float32).mean(axis=2), 1.2)
    raio = max(3, round(mascara.shape[1] / 120))
    miolo = ndimage.binary_erosion(mascara, iterations=raio)
    gx = ndimage.sobel(lum, axis=1)
    gy = ndimage.sobel(lum, axis=0)
    forca = np.hypot(gx, gy)
    # gradiente horizontal = linha vertical; o ângulo diz para onde a linha tomba
    angulo = (np.degrees(np.arctan2(gy, gx)) + 90) % 180 - 90
    ok = miolo & (forca >= 1) & (np.abs(angulo) < 10)
    if np.count_nonzero(ok) < 300:
        return None
    ys, xs = np.nonzero(ok)
    a, f = angulo[ok], forca[ok]
    forte = f >= np.quantile(f, 0.8)
    return xs[forte].astype(np.float64), a[forte].astype(np.float64), f[forte].astype(np.float64)


def ajustar_verticais(xs, angulos, pesos, centro: float) -> tuple[float, float, float]:
    """Inclinação das verticais como reta em função da coluna: a + b·(x − centro), por mínimos
    quadrados ponderados com descarte dos pontos a mais de 3° da reta (duas rodadas).
    `a` é a inclinação no centro óptico (o giro do celular); `b` (graus por pixel) é a
    convergência das verticais, que vem do celular apontado para baixo ou para cima e é
    corrigida pelo prumo (P2), não pelo giro. Devolve (a, b, concordância), em que a
    concordância é a fração ponderada das bordas a menos de 3° da reta."""
    usar = np.ones_like(xs, dtype=bool)
    a = b = 0.0
    for _ in range(3):
        x, y, w = xs[usar] - centro, angulos[usar], pesos[usar]
        matriz = np.stack([np.ones_like(x), x], axis=1) * np.sqrt(w)[:, None]
        (a, b), *_ = np.linalg.lstsq(matriz, y * np.sqrt(w), rcond=None)
        usar = np.abs(angulos - (a + b * (xs - centro))) < 3.0
        if np.count_nonzero(usar) < 50:
            break
    return float(a), float(b), float(pesos[usar].sum() / pesos.sum())


def giro_pelas_verticais(rgb: np.ndarray, mascara: np.ndarray) -> tuple[float, float, float] | None:
    """Giro (anti-horário) que põe no prumo as verticais do centro da foto, a convergência delas
    (graus por largura da foto) e a concordância do ajuste. None se houver pouca linha."""
    bordas = bordas_verticais(rgb, mascara)
    if bordas is None:
        return None
    largura = mascara.shape[1]
    a, b, concordancia = ajustar_verticais(*bordas, centro=largura / 2)
    # Em coordenadas de imagem (y para baixo), uma linha que tomba `a` graus volta ao prumo
    # girando a imagem `a` graus no sentido anti-horário.
    return a, b * largura, concordancia


def _limpo(angulo: float) -> float:
    return 0.0 if abs(angulo) < ANGULO_MINIMO or abs(angulo) > ANGULO_MAXIMO else round(angulo, 2)


def medir(rgb: np.ndarray, alpha: np.ndarray) -> dict:
    """Mede o nivelamento de um recorte. Devolve {angulo, vista ("simetrica" | "perspectiva"),
    simetria (nota da silhueta inteira), metodo} e, na perspectiva, a convergência das verticais
    (graus de diferença entre as bordas esquerda e direita da foto; medida para o prumo, P2)."""
    sol, rgb_p, _ = reduzir(masks.solido(alpha), rgb)
    if masks.caixa(sol) is None:
        return {"angulo": 0.0, "vista": "desconhecida", "simetria": 0.0, "metodo": "sem_carro"}
    angulo, _ = melhor_giro(sol)
    inteira, _ = simetria(girar_mascara(sol, angulo))
    if inteira >= SIMETRIA_MINIMA:
        pelas_bordas, correlacao = giro_pelas_bordas(rgb_p, sol)
        firme = correlacao >= BORDAS_CORRELACAO
        return {
            "angulo": _limpo(pelas_bordas if firme else angulo),
            "vista": "simetrica",
            "simetria": round(float(inteira), 3),
            "metodo": "bordas" if firme else "silhueta",
            "silhueta": round(angulo, 2),
            "correlacao": round(correlacao, 3),
        }
    vertical = giro_pelas_verticais(rgb_p, sol)
    if vertical is None:
        return {"angulo": 0.0, "vista": "perspectiva", "simetria": round(simetria(sol)[0], 3), "metodo": "sem_linhas"}
    giro, convergencia, concordancia = vertical
    confiavel = concordancia >= CONCORDANCIA_MINIMA
    return {
        "angulo": _limpo(giro) if confiavel else 0.0,
        "vista": "perspectiva",
        "simetria": round(simetria(sol)[0], 3),
        "metodo": "verticais" if confiavel else "verticais_inconclusivas",
        "medido": round(giro, 2),
        "concordancia": round(concordancia, 3),
        "convergencia": round(convergencia, 2),
    }
