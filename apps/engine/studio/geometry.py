"""Motor P4 · Composição da geometria: aplica numa única reamostragem o giro do nivelamento (P1)
a rampa do centro do teto (P3) e a simetria dos lados da frente, ao recorte e à foto original do mesmo jeito.

Os motores anteriores só medem. Aplicar cada correção em sequência reamostraria a foto várias
vezes e deixaria a imagem mais mole; aqui cada pixel de saída é buscado uma vez só na foto de
origem (mapeamento inverso, interpolação bicúbica). A tela cresce para nada do carro ser
cortado pelo giro. Recorte e foto original do mesmo tamanho continuam sobrepostos: o piso real
segue exatamente sob os pneus.

Convenção do giro: graus no sentido anti-horário, o mesmo de `PIL.Image.rotate(expand=True)`.
"""

from __future__ import annotations

import math

import numpy as np
from scipy import ndimage

from studio import yaw


def tamanho_girado(largura: int, altura: int, angulo: float) -> tuple[int, int]:
    """Tamanho da tela que cabe a imagem girada inteira (mesma conta do PIL com expand=True)."""
    c, s = math.cos(math.radians(angulo)), math.sin(math.radians(angulo))
    xs = [c * x + s * y for x, y in ((0, 0), (largura, 0), (largura, altura), (0, altura))]
    ys = [-s * x + c * y for x, y in ((0, 0), (largura, 0), (largura, altura), (0, altura))]
    return math.ceil(max(xs)) - math.floor(min(xs)), math.ceil(max(ys)) - math.floor(min(ys))


def ponto_girado(x: float, y: float, largura: int, altura: int, angulo: float) -> tuple[float, float]:
    """Onde o ponto (x, y) da foto de origem cai na tela girada (mesma conta da transformação)."""
    lg, ag = tamanho_girado(largura, altura, angulo)
    c, s = math.cos(math.radians(angulo)), math.sin(math.radians(angulo))
    dx, dy = x - largura / 2, y - altura / 2
    return lg / 2 + c * dx + s * dy, ag / 2 - s * dx + c * dy


def aplicar(
    imagem: np.ndarray,
    angulo: float = 0.0,
    rampa: dict | None = None,
    ordem: int = 3,
    simetria: dict | None = None,
) -> np.ndarray:
    """Aplica giro, rampa e simetria a uma imagem HxW ou HxWxC (uint8). `rampa` = {topo, altura,
    desvio, limite} em pixels da tela já girada (ver yaw.deslocamentos); `simetria` = medida de
    yaw.medir_simetria com o `eixo`, na tela já girada e com a rampa. Devolve a imagem nova."""
    altura, largura = imagem.shape[:2]
    lg, ag = tamanho_girado(largura, altura, angulo)
    if not angulo and not rampa and not simetria:
        return imagem.copy()
    yo, xo = np.mgrid[0:ag, 0:lg].astype(np.float64)
    if simetria:
        # inversa: o ponto de saída vem de mais perto (lado alargado) ou mais longe (estreitado) do eixo
        esquerda, direita = yaw.escalas_da_simetria(ag, simetria)
        eixo = simetria["eixo"]
        xo = np.where(xo < eixo, eixo + (xo - eixo) / esquerda[:, None], eixo + (xo - eixo) / direita[:, None])
    if rampa:
        xo = xo - yaw.deslocamentos(ag, rampa["topo"], rampa["altura"], rampa["desvio"], rampa["limite"])[:, None]
    c, s = math.cos(math.radians(angulo)), math.sin(math.radians(angulo))
    dx, dy = xo - lg / 2, yo - ag / 2
    # inversa do giro anti-horário (eixo y para baixo)
    xs = largura / 2 + c * dx - s * dy
    ys = altura / 2 + s * dx + c * dy
    canais = imagem[..., None] if imagem.ndim == 2 else imagem
    saida = np.empty((ag, lg, canais.shape[2]), dtype=np.uint8)
    for k in range(canais.shape[2]):
        valores = ndimage.map_coordinates(
            canais[..., k].astype(np.float32), [ys, xs], order=ordem, mode="constant", cval=0.0, prefilter=ordem > 1
        )
        saida[..., k] = np.clip(np.rint(valores), 0, 255).astype(np.uint8)
    return saida[..., 0] if imagem.ndim == 2 else saida
