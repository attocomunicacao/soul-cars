"""Motor S2 · Profundidade: o que faz o carro parecer estar no estúdio, e não colado nele.

Cada efeito é uma camada separada, ligada por nome, para comparar e escolher:

- envolvente (light wrap): perto da borda, a luz branca do estúdio "abraça" o carro, como
  acontece numa foto real; sem isso a borda fica recortada demais.
- oclusao: penumbra larga e muito suave no piso em volta da base, maior que a sombra de contato;
  dá peso ao carro.
- reflexo: reflexo sutil do carro no piso (espelhado na linha dos pneus), sumindo rápido.
- volume: luz de cima no próprio carro: o alto um pouco mais claro e a parte de baixo um pouco
  mais escura, como num estúdio com softbox no teto.

Tudo trabalha na faixa já montada (cenário em float 0 a 1 e carro pré-multiplicado) e só mexe em
luminância (sem cor).
"""

from __future__ import annotations

import numpy as np
from scipy import ndimage

EFEITOS = ("envolvente", "oclusao", "reflexo", "volume")

ENVOLVENTE_RAIO = 0.006  # fração da largura do carro
ENVOLVENTE_FORCA = 0.35
OCLUSAO_RAIO = 0.06
OCLUSAO_FORCA = 0.22
REFLEXO_FORCA = 0.12
REFLEXO_ALTURA = 0.18  # fração da altura do carro em que o reflexo some
VOLUME_ALTO = 1.04
VOLUME_BAIXO = 0.9


def _caixa(a: np.ndarray):
    ys, xs = np.nonzero(a > 0.5)
    if not len(ys):
        return None
    return ys.min(), ys.max(), xs.min(), xs.max()


def volume(carro: np.ndarray, a: np.ndarray) -> np.ndarray:
    """Multiplica o carro (pré-multiplicado) por uma rampa vertical: VOLUME_ALTO no teto,
    VOLUME_BAIXO na base."""
    c = _caixa(a[..., 0])
    if c is None:
        return carro
    y0, y1 = c[0], c[1]
    y = np.arange(carro.shape[0], dtype=np.float32)[:, None, None]
    t = np.clip((y - y0) / max(1, y1 - y0), 0, 1)
    rampa = VOLUME_ALTO + (VOLUME_BAIXO - VOLUME_ALTO) * t**1.3
    return np.minimum(carro * rampa, a)


def envolvente(carro: np.ndarray, a: np.ndarray, fundo: np.ndarray) -> np.ndarray:
    """Mistura no carro, perto da borda, a luz do cenário desfocada."""
    c = _caixa(a[..., 0])
    if c is None:
        return carro
    raio = max(1.5, (c[3] - c[2]) * ENVOLVENTE_RAIO)
    dentro = ndimage.gaussian_filter(a[..., 0], raio)
    borda = np.clip((1 - dentro) * 2, 0, 1) * a[..., 0]
    luz = ndimage.gaussian_filter(fundo, (raio * 2, raio * 2, 0))
    peso = (ENVOLVENTE_FORCA * borda)[..., None]
    # só clareia: a luz do estúdio é mais clara que a borda do carro
    return carro * (1 - peso) + np.maximum(carro, luz * a) * peso


def oclusao(fundo: np.ndarray, a: np.ndarray) -> np.ndarray:
    """Penumbra larga no piso em volta da base do carro."""
    c = _caixa(a[..., 0])
    if c is None:
        return fundo
    y0, y1, x0, x1 = c
    base = np.zeros(a.shape[:2], np.float32)
    faixa = max(1, int((y1 - y0) * 0.12))
    base[y1 - faixa : y1 + 1] = a[y1 - faixa : y1 + 1, :, 0]
    raio = (x1 - x0) * OCLUSAO_RAIO
    sombra = ndimage.gaussian_filter(base, (raio * 0.5, raio))
    sombra = sombra / max(float(sombra.max()), 1e-6)
    return fundo * (1 - OCLUSAO_FORCA * sombra)[..., None]


def reflexo(fundo: np.ndarray, carro: np.ndarray, a: np.ndarray) -> np.ndarray:
    """Reflexo do carro no piso, espelhado na linha dos pneus e sumindo rápido."""
    c = _caixa(a[..., 0])
    if c is None:
        return fundo
    y0, y1 = c[0], c[1]
    altura = fundo.shape[0]
    alcance = max(2, int((y1 - y0) * REFLEXO_ALTURA))
    saida = fundo.copy()
    for d in range(1, min(alcance, altura - 1 - y1) + 1):
        origem = y1 - d + 1
        if origem < 0:
            break
        peso = REFLEXO_FORCA * (1 - d / alcance) ** 2
        linha_a = a[origem, :, 0][:, None]
        cor = carro[origem] / np.maximum(linha_a, 1e-6)
        mistura = peso * linha_a
        saida[y1 + d] = saida[y1 + d] * (1 - mistura) + cor * mistura
    return ndimage.gaussian_filter(saida, (1.0, 1.0, 0)) * (saida != fundo) + fundo * (saida == fundo)


def aplicar(fundo: np.ndarray, carro: np.ndarray, a: np.ndarray, efeitos=EFEITOS) -> tuple[np.ndarray, np.ndarray]:
    """Aplica os efeitos escolhidos. `fundo` HxWx3 float (cenário já com a sombra), `carro`
    HxWx3 pré-multiplicado e `a` HxWx1 (0 a 1). Devolve (fundo, carro)."""
    if "oclusao" in efeitos:
        fundo = oclusao(fundo, a)
    if "reflexo" in efeitos:
        fundo = reflexo(fundo, carro, a)
    if "volume" in efeitos:
        carro = volume(carro, a)
    if "envolvente" in efeitos:
        carro = envolvente(carro, a, fundo)
    return fundo, carro
