"""Motor C1 · Cenário: estúdio branco infinito, só em tons neutros (R = G = B), e o padrão fixo de
cada peça do Carrossel.

O cenário é desenhado (não é foto): parede clara que escurece de leve para cima e para os cantos,
curva do horizonte suave atrás do carro (sem linha dura) e piso branco com uma área mais clara
onde o carro pousa, como a luz de cima de um estúdio. A gradação é só de luminância, para dar
profundidade sem puxar para cor nenhuma. Um ruído mínimo evita faixas (banding) no degradê.

Padrão das peças (faixa da foto de 1080 × 619 no layout 06): a posição não muda de um carro para
outro, só o tamanho. Cada peça tem o centro, a linha do piso (onde os pneus tocam) e a caixa
máxima do carro; o carro cresce até encostar na largura ou na altura máxima.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

LARGURA = 1080
ALTURA = 619


@dataclass(frozen=True)
class Padrao:
    """Onde o carro fica na faixa (pixels da faixa de 1080 × 619)."""

    centro: float  # coluna do eixo do carro
    chao: float  # linha em que os pneus tocam o piso
    largura: float  # largura máxima do carro
    altura: float  # altura máxima do carro
    horizonte: float  # linha da curva parede/piso atrás do carro


# Foto 1: frente em 3/4; foto 2: frente centralizada; foto 4: traseira em 3/4.
# O carro cresce até encostar na altura (teto a 30 px do alto da faixa) ou na largura (60 px de
# folga dos lados no 3/4). Os 54 px abaixo do piso ficam para a sombra e o reflexo.
PECAS = {
    1: Padrao(centro=540, chao=565, largura=960, altura=535, horizonte=330),
    2: Padrao(centro=540, chao=565, largura=800, altura=535, horizonte=330),
    4: Padrao(centro=540, chao=565, largura=960, altura=535, horizonte=330),
}
PADRAO = PECAS[1]

# Tons (0 a 1). Parede um pouco abaixo do branco para o carro claro não sumir; piso no branco.
PAREDE_ALTO = 0.95
PAREDE_HORIZONTE = 0.985
CURVA = 0.965  # vale suave na curva parede/piso: o olho lê como canto arredondado
PISO = 0.99
LUZ_DO_PISO = 1.0
CANTOS = 0.93  # vinheta nos cantos


def cenario(padrao: Padrao = PADRAO, escala: float = 2.0, semente: int = 7) -> np.ndarray:
    """Faixa do cenário (HxWx3 uint8) em `escala` × 1080 × 619."""
    largura, altura = round(LARGURA * escala), round(ALTURA * escala)
    y, x = np.mgrid[0:altura, 0:largura].astype(np.float32)
    v = y / escala  # coordenadas da faixa de 1080 × 619
    u = x / escala
    h = padrao.horizonte

    # Parede: do alto até o horizonte, clareando.
    t = np.clip(v / h, 0, 1)
    parede = PAREDE_ALTO + (PAREDE_HORIZONTE - PAREDE_ALTO) * (t**1.6)
    # Piso: do horizonte para a frente, chegando ao branco.
    s = np.clip((v - h) / (ALTURA - h), 0, 1)
    piso = PAREDE_HORIZONTE + (PISO - PAREDE_HORIZONTE) * np.sqrt(s)
    tom = np.where(v < h, parede, piso)
    # Curva: um vale largo e suave em volta do horizonte, sem linha.
    tom -= (PAREDE_HORIZONTE - CURVA) * np.exp(-(((v - h) / 38.0) ** 2))
    # Luz de cima no ponto onde o carro pousa.
    luz = np.exp(-(((u - padrao.centro) / (padrao.largura * 0.62)) ** 2 + ((v - padrao.chao) / 120.0) ** 2))
    tom = tom + (LUZ_DO_PISO - tom) * 0.85 * luz * (v > h)
    # Vinheta neutra.
    raio = ((u - LARGURA / 2) / (LARGURA * 0.62)) ** 2 + ((v - ALTURA * 0.55) / (ALTURA * 0.85)) ** 2
    tom *= 1 - (1 - CANTOS) * np.clip(raio, 0, 1) ** 1.5
    ruido = np.random.default_rng(semente).normal(0, 0.6 / 255, tom.shape).astype(np.float32)
    cinza = np.clip(np.rint((tom + ruido) * 255), 0, 255).astype(np.uint8)
    return np.repeat(cinza[..., None], 3, axis=2)
