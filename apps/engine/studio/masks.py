"""Ferramentas de máscara comuns aos motores do estúdio (sem modelo, só numpy/scipy).

A máscara do carro é `alpha > 128` ("sólido"). As medidas usam a caixa do sólido para que os
limites (frações da altura e da largura do carro) valham para qualquer resolução de foto.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from scipy import ndimage

LIMITE_SOLIDO = 128


@dataclass(frozen=True)
class Caixa:
    """Caixa do carro em pixels (inclusiva)."""

    x0: int
    y0: int
    x1: int
    y1: int

    @property
    def largura(self) -> int:
        return self.x1 - self.x0 + 1

    @property
    def altura(self) -> int:
        return self.y1 - self.y0 + 1

    def lista(self) -> list[int]:
        return [self.x0, self.y0, self.x1, self.y1]


def solido(alpha: np.ndarray) -> np.ndarray:
    """Máscara booleana do corpo sólido do carro."""
    return alpha > LIMITE_SOLIDO


def caixa(mascara: np.ndarray) -> Caixa | None:
    """Caixa dos pixels verdadeiros, ou None se a máscara estiver vazia."""
    linhas = np.nonzero(mascara.any(axis=1))[0]
    colunas = np.nonzero(mascara.any(axis=0))[0]
    if linhas.size == 0:
        return None
    return Caixa(int(colunas[0]), int(linhas[0]), int(colunas[-1]), int(linhas[-1]))


def caixa_de(regiao: np.ndarray) -> list[int]:
    """Caixa de uma região como lista [x0, y0, x1, y1] (vazia: [0, 0, 0, 0])."""
    c = caixa(regiao)
    return c.lista() if c else [0, 0, 0, 0]


def carro(mascara: np.ndarray) -> np.ndarray:
    """O corpo do carro e as peças soltas perto dele (mesma regra da limpeza do recorte R1)."""
    from media.background_removal import manter_carro

    return manter_carro(mascara)


def cor_do_fundo(rgb: np.ndarray, alpha: np.ndarray, janela: int = 61) -> tuple[np.ndarray, np.ndarray]:
    """Cor média do fundo em volta de cada ponto (só pixels transparentes da janela) e onde ela
    existe. Devolve (media HxWx3, tem_fundo HxW)."""
    fundo = (alpha < 16).astype(np.float32)
    peso = ndimage.uniform_filter(fundo, size=janela)
    soma = ndimage.uniform_filter(rgb.astype(np.float32) * fundo[..., None], size=(janela, janela, 1))
    tem = peso > 0.05
    return soma / np.maximum(peso, 1e-6)[..., None], tem


def parecido_com_fundo(rgb: np.ndarray, alpha: np.ndarray, tolerancia: float = 60.0) -> np.ndarray:
    """Pixels cuja cor (suavizada 5×5) está perto da cor do fundo vizinho."""
    cor = ndimage.uniform_filter(rgb.astype(np.float32), size=(5, 5, 1))
    media, tem = cor_do_fundo(rgb, alpha)
    return tem & (np.linalg.norm(cor - media, axis=2) < tolerancia)


def pedacos(mascara: np.ndarray, minimo: int = 1) -> list[np.ndarray]:
    """Componentes conexos com área mínima, cada um como máscara booleana."""
    rotulos, n = ndimage.label(mascara)
    if n == 0:
        return []
    tamanhos = ndimage.sum(mascara, rotulos, range(1, n + 1))
    return [rotulos == i for i, t in zip(range(1, n + 1), tamanhos) if t >= minimo]


def encosta(regiao: np.ndarray, corpo: np.ndarray, distancia: int = 3) -> bool:
    """A região encosta no carro (até `distancia` pixels)?"""
    return bool((regiao & ndimage.binary_dilation(corpo, iterations=distancia)).any())


def perfil_de_cima(mascara: np.ndarray, c: Caixa) -> np.ndarray:
    """Primeira linha sólida de cada coluna da caixa (float; NaN em coluna vazia)."""
    recorte = mascara[:, c.x0 : c.x1 + 1]
    tem = recorte.any(axis=0)
    topo = np.argmax(recorte, axis=0).astype(np.float64)
    topo[~tem] = np.nan
    return topo
