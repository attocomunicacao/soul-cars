"""Desenhos de conferência da bancada do estúdio (só para o usuário olhar; nada disso vai à peça).

- recorte sobre magenta: mostra sobra de fundo e buraco que o branco esconderia;
- auditoria: foto apagada fora do carro, contorno do recorte e regiões suspeitas em vermelho;
- reparo: o que entrou (verde) e o que saiu (vermelho) da máscara;
- folha de contato: várias imagens lado a lado com legenda.
"""

from __future__ import annotations

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

from studio import masks

MAGENTA = (255, 0, 255)


def sobre_cor(rgb: np.ndarray, alpha: np.ndarray, cor=MAGENTA) -> Image.Image:
    """Recorte composto sobre uma cor chapada."""
    a = (alpha.astype(np.float32) / 255.0)[..., None]
    fundo = np.empty_like(rgb, dtype=np.float32)
    fundo[...] = cor
    return Image.fromarray((rgb * a + fundo * (1 - a)).astype(np.uint8))


def _contorno(mascara: np.ndarray, espessura: int = 2) -> np.ndarray:
    return mascara & ~ndimage.binary_erosion(mascara, iterations=espessura)


def _pintar(base: np.ndarray, regiao: np.ndarray, cor, forca: float) -> None:
    base[regiao] = base[regiao] * (1 - forca) + np.array(cor, dtype=np.float32) * forca


def auditoria(rgb: np.ndarray, alpha: np.ndarray, problemas: list[dict]) -> Image.Image:
    """Foto com o carro em destaque e os problemas do auditor marcados com caixa e rótulo."""
    sol = masks.solido(alpha)
    base = rgb.astype(np.float32)
    base[~sol] *= 0.35
    _pintar(base, _contorno(sol), (0, 220, 255), 1.0)
    for p in problemas:
        _pintar(base, p["regiao"], (255, 40, 40), 0.6)
    imagem = Image.fromarray(base.astype(np.uint8))
    desenho = ImageDraw.Draw(imagem)
    for p in problemas:
        x0, y0, x1, y1 = p["caixa"]
        desenho.rectangle([x0 - 6, y0 - 6, x1 + 6, y1 + 6], outline=(255, 40, 40), width=4)
        desenho.text((x0, max(0, y0 - 22)), p["tipo"], fill=(255, 255, 0))
    return imagem


def reparo(rgb: np.ndarray, antes: np.ndarray, depois: np.ndarray) -> Image.Image:
    """Recorte reparado sobre magenta, com o que entrou em verde e o que saiu em vermelho."""
    a, d = masks.solido(antes), masks.solido(depois)
    base = np.asarray(sobre_cor(rgb, depois), dtype=np.float32)
    _pintar(base, d & ~a, (0, 255, 0), 0.55)
    _pintar(base, a & ~d, (255, 0, 0), 0.75)
    return Image.fromarray(base.astype(np.uint8))


def com_grade(rgb: np.ndarray, alpha: np.ndarray, angulo: float = 0.0, passo: int = 60) -> Image.Image:
    """Recorte sobre cinza claro, girado `angulo` graus (anti-horário), com linhas horizontais e
    verticais de referência para conferir retrovisores, soleira e colunas."""
    rgba = Image.fromarray(np.dstack([rgb, alpha]))
    if angulo:
        rgba = rgba.rotate(angulo, resample=Image.BICUBIC, expand=True)
    fundo = Image.new("RGBA", rgba.size, (225, 225, 225, 255))
    fundo.alpha_composite(rgba)
    desenho = ImageDraw.Draw(fundo)
    for y in range(0, fundo.height, passo):
        desenho.line([(0, y), (fundo.width, y)], fill=(255, 0, 120, 255), width=1)
    for x in range(0, fundo.width, passo * 2):
        desenho.line([(x, 0), (x, fundo.height)], fill=(0, 120, 255, 255), width=1)
    return fundo.convert("RGB")


def com_eixo(rgb: np.ndarray, alpha: np.ndarray, eixo: float | None, passo: int = 60) -> Image.Image:
    """Recorte sobre cinza claro com linhas horizontais e, se houver, a linha vertical do eixo da
    frente (o meio do teto deve ficar sobre ela)."""
    imagem = com_grade(rgb, alpha, 0.0, passo)
    if eixo is not None:
        desenho = ImageDraw.Draw(imagem)
        desenho.line([(eixo, 0), (eixo, imagem.height)], fill=(0, 170, 0), width=3)
    return imagem


def recortado(rgb: np.ndarray, alpha: np.ndarray, fundo: int = 238) -> Image.Image:
    """Só o carro (caixa do recorte) sobre cinza claro."""
    a = (alpha.astype(np.float32) / 255)[..., None]
    img = rgb.astype(np.float32) * a + fundo * (1 - a)
    ys, xs = np.nonzero(alpha > 128)
    if len(ys):
        img = img[ys.min() : ys.max() + 1, xs.min() : xs.max() + 1]
    return Image.fromarray(np.clip(img, 0, 255).astype(np.uint8))


def marcas(rgb: np.ndarray, alpha: np.ndarray, neon: np.ndarray) -> Image.Image:
    """Carro com o neon apagado marcado em magenta."""
    img = rgb.astype(np.float32).copy()
    img[neon] = img[neon] * 0.2 + np.array([255, 0, 255]) * 0.8
    return recortado(np.clip(img, 0, 255).astype(np.uint8), alpha)


def folha(imagens: list[tuple[str, Image.Image]], largura_celula: int = 560, colunas: int = 3) -> Image.Image:
    """Folha de contato: imagens reduzidas lado a lado, com a legenda embaixo de cada uma."""
    celulas = []
    for legenda, img in imagens:
        k = largura_celula / img.width
        celulas.append((legenda, img.convert("RGB").resize((largura_celula, max(1, round(img.height * k))))))
    altura_celula = max(c.height for _, c in celulas) + 28
    linhas = (len(celulas) + colunas - 1) // colunas
    saida = Image.new("RGB", (colunas * largura_celula, linhas * altura_celula), (24, 24, 24))
    desenho = ImageDraw.Draw(saida)
    for i, (legenda, c) in enumerate(celulas):
        x, y = (i % colunas) * largura_celula, (i // colunas) * altura_celula
        saida.paste(c, (x, y))
        desenho.text((x + 8, y + c.height + 6), legenda, fill=(235, 235, 235))
    return saida
