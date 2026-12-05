"""Motor L2 · Neutralização de cor (despill) da lataria.

A parede verde aparece pelos vidros, se espelha na pintura (muito na cor preta) e tinge a borda
do recorte; o neon do letreiro se reflete no capô da foto de frente. Num estúdio branco a luz é neutra.

- Verde: em todo o carro, G não passa de max(R, B). A luminância perdida volta igual nos três
  canais, então o reflexo continua (mesmo brilho), só que cinza.
- Neon no capô: só na foto de frente (vista simétrica) e só no miolo do carro (largura 30–70%,
  altura 15–45%). Setas, LEDs e repetidores dos retrovisores ficam nas pontas; a placa fica
  embaixo. A mancha é preenchida com a cor da lataria em volta.

Proteção: carro verde (ou amarelo, para o neon) não é tocado: a cor é dele.
"""

from __future__ import annotations

import numpy as np

from studio import glass, masks

CAPO_X = (0.30, 0.70)
CAPO_Y = (0.15, 0.45)


def tirar_verde(rgb: np.ndarray, alpha: np.ndarray) -> np.ndarray:
    """Limita G a max(R, B) nos pixels do carro, devolvendo a luminância perdida em cinza."""
    f = rgb.astype(np.float32)
    teto = np.maximum(f[..., 0], f[..., 2])
    excesso = np.clip(f[..., 1] - teto, 0, None) * (alpha > 0)
    saida = f.copy()
    saida[..., 1] -= excesso
    saida += (0.587 * excesso)[..., None]
    return np.clip(np.rint(saida), 0, 255).astype(np.uint8)


def tratar(rgb: np.ndarray, alpha: np.ndarray, vista: str) -> dict:
    """Aplica o L2. `vista` vem do nivelamento ("simetrica" ou "perspectiva")."""
    c = masks.caixa(alpha > 128)
    vazio = np.zeros(alpha.shape, bool)
    if c is None:
        return {"rgb": rgb.copy(), "neon": vazio, "relatorio": {"aplicado": False}}
    relatorio: dict = {"aplicado": True, "avisos": []}
    saida = rgb
    if glass.carro_colorido(rgb, alpha, "verde"):
        relatorio["avisos"].append("carro verde: lataria não neutralizada")
        relatorio["verde"] = 0.0
    else:
        antes = np.count_nonzero((glass.excesso_de_verde(rgb) > glass.VERDE_EXCESSO) & (alpha > 128))
        relatorio["verde"] = round(antes / max(1, np.count_nonzero(alpha > 128)), 4)
        saida = tirar_verde(saida, alpha)
    neon = vazio
    if vista == "simetrica" and not glass.carro_colorido(rgb, alpha, "amarelo"):
        y = np.arange(alpha.shape[0])[:, None]
        x = np.arange(alpha.shape[1])[None, :]
        zona = (
            (x >= c.x0 + c.largura * CAPO_X[0])
            & (x <= c.x0 + c.largura * CAPO_X[1])
            & (y >= c.y0 + c.altura * CAPO_Y[0])
            & (y <= c.y0 + c.altura * CAPO_Y[1])
        )
        neon = glass.mascara_de_neon(saida, alpha, zona)
        saida = glass.preencher(saida, neon, max(2.0, c.largura * 0.006), alpha)
    relatorio["neon_capo"] = round(np.count_nonzero(neon) / max(1, np.count_nonzero(alpha > 128)), 4)
    return {"rgb": saida, "neon": neon, "relatorio": relatorio}
