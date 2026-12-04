"""Motor S1 · Sombra de contato a partir do piso real da foto original.

A sombra verdadeira do carro está no piso da foto. Colar o piso como está levaria junto a cor e a
textura do concreto (e o verde da parede refletido). Aqui sai só a sombra: a razão entre a
luminância do piso perto do carro e a do piso "limpo" (estimada pelo piso mais longe, numa média
larga e ponderada). Razão 1 = piso sem sombra; 0,4 = piso com 60% menos luz. Essa razão, sem cor
e um pouco suavizada, é multiplicada no cenário branco.

Além da sombra larga, a foto esconde o contato: o recorte termina onde o pneu toca o chão, e é
ali que fica a faixa mais escura. `contato` desenha essa faixa (neutra, curta e macia) sob as
partes do carro que encostam na linha do piso.

Só conta como piso o que não é carro, fica da metade de baixo do carro para baixo e tem pouca
saturação (a parede verde fica de fora). A sombra se apaga numa elipse em volta da base do carro,
para nada do resto da foto vir junto. Medidas puras sobre arrays.
"""

from __future__ import annotations

import numpy as np
from scipy import ndimage

from studio import masks

# Piso: saturação máxima (0 a 1) e começo (fração da altura do carro acima da base).
SATURACAO_DO_PISO = 0.4
PISO_ACIMA_DA_BASE = 0.35
# Piso "limpo": a esta distância do carro (fração da largura) já não há sombra dele.
DISTANCIA_LIMPA = 0.14
# Elipse em que a sombra vale (frações da largura do carro): meia largura e meia altura.
ELIPSE = (0.62, 0.16)
# Suavização da sombra: sigma = largura do carro / SUAVIDADE (≈ 9 px num carro de 1100 px).
SUAVIDADE = 120
# Contato: faixa de baixo do carro que conta como "encostando no chão" (fração da altura),
# espessura da sombra de contato (fração da largura) e escurecimento no ponto de contato.
CONTATO_FAIXA = 0.03
CONTATO_ESPESSURA = 0.012
CONTATO_FORCA = 0.55
BRILHO_MINIMO_DA_COR = 60  # abaixo disto o pixel não conta como colorido
# Fechamento da sombra (altura, largura em fração da largura do carro): preenche dentes e buracos
# claros estreitos sob o para-choque (piso visto entre as rodas, halo do recorte), que no branco
# viram manchas.
FECHAMENTO = (0.025, 0.07)
# A foto acaba (quase sempre logo abaixo dos pneus): a sombra some suavemente até a borda do
# quadro, nesta distância (fração da largura do carro), para não virar um corte reto na faixa.
BORDA_DO_QUADRO = 0.09
# Escurecimento máximo aceito (evita buracos pretos onde o piso tinha mancha).
RAZAO_MINIMA = 0.15


def _media_ponderada(valores: np.ndarray, pesos: np.ndarray, sigma: float) -> np.ndarray:
    soma = ndimage.gaussian_filter(valores * pesos, sigma)
    peso = ndimage.gaussian_filter(pesos, sigma)
    return np.where(peso > 1e-4, soma / np.maximum(peso, 1e-6), np.nan)


def piso_limpo(lum: np.ndarray, longe: np.ndarray, sigma: float) -> np.ndarray:
    """Luminância do piso sem sombra em cada ponto: média local do piso longe do carro. Quando a
    foto acaba logo abaixo dos pneus não há piso longe por perto; aí a média vai buscando mais
    longe (sigma maior) e, no fim, usa a mediana de todo o piso longe."""
    pesos = longe.astype(np.float32)
    limpo = _media_ponderada(lum, pesos, sigma)
    for fator in (3, 9):
        faltam = ~np.isfinite(limpo)
        if not faltam.any():
            break
        limpo[faltam] = _media_ponderada(lum, pesos, sigma * fator)[faltam]
    limpo[~np.isfinite(limpo)] = float(np.median(lum[longe]))
    return limpo


def mapa(
    rgb: np.ndarray, alpha: np.ndarray, com_contato: bool = True, foto: np.ndarray | None = None
) -> np.ndarray:
    """Mapa de sombra (HxW float32, 1 = sem sombra) da foto original alinhada ao recorte. Sem
    `com_contato`, só a sombra do piso: o contato fica para a faixa (`compose`), onde há espaço
    abaixo do pneu mesmo quando a foto acaba logo depois dele. `foto` (HxW bool) marca os pixels
    que vieram da foto: o giro e a simetria do P4 deixam cunhas pretas nas bordas da tela, que não
    são piso (contadas como piso "limpo", anulavam a sombra real logo abaixo do carro)."""
    carro = alpha > 16
    c = masks.caixa(alpha > 128)
    saida = np.ones(alpha.shape, np.float32)
    if c is None:
        return saida
    altura, largura = alpha.shape
    f = rgb.astype(np.float32)
    lum = f @ np.array([0.299, 0.587, 0.114], np.float32)
    maximo = f.max(axis=2)
    # Num pixel quase preto, 3 níveis de diferença entre canais dariam "saturação" alta e o
    # piso sombreado sob o para-choque seria descartado como reflexo colorido.
    saturacao = (maximo - f.min(axis=2)) / np.maximum(maximo, BRILHO_MINIMO_DA_COR)
    y = np.arange(altura, dtype=np.float32)[:, None]
    x = np.arange(largura, dtype=np.float32)[None, :]

    piso = ~carro & (y >= c.y1 - c.altura * PISO_ACIMA_DA_BASE) & (saturacao < SATURACAO_DO_PISO)
    if foto is not None:
        piso &= foto
    # A borda do recorte tem um halo de fundo; o piso começa um pouco depois dela.
    piso &= ~ndimage.binary_dilation(carro, iterations=2) | (y > c.y1)
    longe = piso & ~ndimage.binary_dilation(carro, iterations=max(3, int(c.largura * DISTANCIA_LIMPA)))
    if np.count_nonzero(longe) < 100:
        return saida
    limpo = piso_limpo(lum, longe, c.largura * 0.12)
    validos = piso & np.isfinite(limpo)
    razao = np.where(validos, lum / np.maximum(np.nan_to_num(limpo, nan=1.0), 1.0), 1.0)
    razao = np.clip(razao, RAZAO_MINIMA, 1.0).astype(np.float32)
    # Buracos (pixel excluído pelo halo do recorte, por reflexo colorido ou por estar sob o carro)
    # não podem virar branco no meio da sombra: a razão vem dos vizinhos válidos (convolução
    # normalizada), o que também tira a textura do concreto. Longe de tudo, sem sombra (1).
    sigma = max(2.0, c.largura / SUAVIDADE)
    preenchida = _media_ponderada(razao, validos.astype(np.float32), sigma)
    cobertura = ndimage.gaussian_filter(validos.astype(np.float32), sigma * 2)
    razao = np.where(np.isfinite(preenchida), preenchida, 1.0)
    razao = 1 - (1 - razao) * np.clip(cobertura * 4, 0, 1)
    razao = fechar(razao, c.largura)

    cx = (c.x0 + c.x1) / 2
    elipse = ((x - cx) / (c.largura * ELIPSE[0])) ** 2 + ((y - c.y1) / (c.largura * ELIPSE[1])) ** 2
    peso = np.clip(1.4 - elipse, 0, 1) ** 1.5 * borda_do_quadro(alpha.shape, c.largura)
    saida = 1 - (1 - razao) * peso
    if not com_contato:
        return saida.astype(np.float32)
    return np.minimum(saida, contato(alpha)).astype(np.float32)


def fechar(razao: np.ndarray, largura_do_carro: float) -> np.ndarray:
    """Fechamento morfológico da escuridão (1 - razão): reentrâncias claras menores que
    FECHAMENTO somem; a sombra não cresce para fora. Suaviza a costura depois."""
    altura = max(3, int(largura_do_carro * FECHAMENTO[0]) | 1)
    largura = max(3, int(largura_do_carro * FECHAMENTO[1]) | 1)
    escuro = ndimage.grey_closing(1 - razao, size=(altura, largura))
    escuro = ndimage.gaussian_filter(escuro, max(1.0, altura / 4))
    return (1 - np.maximum(escuro, 1 - razao)).astype(np.float32)


def borda_do_quadro(forma: tuple[int, int], largura_do_carro: float) -> np.ndarray:
    """Peso (HxW, 0 a 1) que vai a zero, em curva suave, nas bordas de baixo e dos lados da foto."""
    altura, largura = forma[:2]
    faixa = max(4.0, largura_do_carro * BORDA_DO_QUADRO)
    y = np.arange(altura, dtype=np.float32)[:, None]
    x = np.arange(largura, dtype=np.float32)[None, :]
    distancia = np.minimum(np.minimum(altura - 1 - y, x), largura - 1 - x)
    t = np.clip(distancia / faixa, 0, 1)
    return t * t * (3 - 2 * t)


def contato(alpha: np.ndarray) -> np.ndarray:
    """Sombra de contato (HxW float32, 1 = sem sombra) logo abaixo do que encosta no chão."""
    solido = alpha > 128
    c = masks.caixa(solido)
    saida = np.ones(alpha.shape, np.float32)
    if c is None:
        return saida
    base = np.zeros_like(solido)
    y0 = int(c.y1 - c.altura * CONTATO_FAIXA)
    base[y0 : c.y1 + 1] = solido[y0 : c.y1 + 1]
    espessura = max(1.5, c.largura * CONTATO_ESPESSURA)
    # A sombra nasce na base e escorre para a frente (para baixo), mais larga que alta.
    nucleo = ndimage.gaussian_filter(base.astype(np.float32), (espessura * 0.6, espessura * 1.4))
    nucleo = ndimage.shift(nucleo, (espessura * 0.5, 0), order=1, mode="constant")
    nucleo /= max(float(nucleo.max()), 1e-6)
    return 1 - CONTATO_FORCA * np.clip(nucleo * 1.6, 0, 1)
