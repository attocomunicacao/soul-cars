"""Composição da faixa da peça: cenário (C1) × sombra (S1) + carro + profundidade (S2), no padrão
fixo da peça.

O carro (já corrigido pela geometria, P4) cresce até encostar na largura ou na altura máxima do
padrão, com os pneus na linha do piso e o eixo (na frente, o da grade medido pelo P3; nas outras
vistas, o meio da caixa) no centro da peça. A mesma transformação leva o mapa de sombra, que é
multiplicado no cenário antes de o carro entrar por cima. O recorte é reamostrado com o alfa
pré-multiplicado, para a borda não puxar o preto do fundo transparente.
"""

from __future__ import annotations

import numpy as np
from PIL import Image

from studio import depth, masks, scene, shadow

# Força da sombra do piso real (0 a 1).
FORCA_DA_SOMBRA = 0.9


def encaixe(
    alpha: np.ndarray, padrao: scene.Padrao, escala: float, eixo: float | None = None
) -> tuple[float, float, float]:
    """Escala e deslocamento (k, dx, dy) que levam a foto corrigida à faixa: ponto (x, y) da foto
    vai para (x·k + dx, y·k + dy) na faixa em `escala`."""
    c = masks.caixa(alpha > 128)
    if c is None:
        raise ValueError("Recorte vazio: não há carro para pôr no estúdio.")
    k = min(padrao.largura * escala / c.largura, padrao.altura * escala / c.altura)
    centro = eixo if eixo is not None else (c.x0 + c.x1 + 1) / 2
    return k, padrao.centro * escala - centro * k, padrao.chao * escala - (c.y1 + 1) * k


def _levar(imagem: Image.Image, tamanho: tuple[int, int], k: float, dx: float, dy: float, fundo=0) -> Image.Image:
    # PIL AFFINE usa a inversa: ponto da saída → ponto da origem
    return imagem.transform(
        tamanho, Image.AFFINE, (1 / k, 0, -dx / k, 0, 1 / k, -dy / k), Image.BICUBIC, fillcolor=fundo
    )


def compor(
    rgb: np.ndarray,
    alpha: np.ndarray,
    sombra: np.ndarray | None,
    padrao: scene.Padrao = scene.PADRAO,
    escala: float = 2.0,
    eixo: float | None = None,
    forca: float = FORCA_DA_SOMBRA,
    efeitos=depth.EFEITOS,
    contato: bool = False,
) -> dict:
    """Monta a faixa com os efeitos de profundidade (S2) escolhidos. Com `contato`, a sombra de
    contato sob os pneus é desenhada aqui, na faixa: na foto ela seria cortada pela borda de baixo
    quando o pneu encosta no fim do quadro (virava uma linha reta sob a roda). Devolve {faixa
    (HxWx3 uint8), encaixe (k, dx, dy)}."""
    fundo = scene.cenario(padrao, escala).astype(np.float32) / 255
    tamanho = (fundo.shape[1], fundo.shape[0])
    k, dx, dy = encaixe(alpha, padrao, escala, eixo)
    if sombra is not None:
        mapa = np.asarray(_levar(Image.fromarray(sombra.astype(np.float32), "F"), tamanho, k, dx, dy, 1.0))
        fundo *= (1 - forca * (1 - np.clip(mapa, 0, 1)))[..., None]
    carro = Image.fromarray(np.dstack([rgb, alpha])).convert("RGBa")
    carro = np.asarray(_levar(carro, tamanho, k, dx, dy), dtype=np.float32) / 255  # pré-multiplicado
    a = carro[..., 3:4]
    if contato:
        fundo *= (1 - forca * (1 - shadow.contato(np.rint(a[..., 0] * 255).astype(np.uint8))))[..., None]
    fundo, cor = depth.aplicar(fundo, carro[..., :3], a, efeitos)
    faixa = cor + fundo * (1 - a)
    return {"faixa": np.clip(np.rint(faixa * 255), 0, 255).astype(np.uint8), "encaixe": (k, dx, dy)}
