"""Motor L1 · Vidros e teto: tira do carro o neon do letreiro refletido no teto.

No teto (e no alto do para-brisa e do teto solar) se reflete o neon amarelo do letreiro da loja;
num estúdio branco ele não existiria. As manchas amarelo-laranja saturadas da faixa de cima do
carro viram cinza e escurecem até o tom do teto em volta, sem borrar a textura (o friso e o rack
continuam nítidos). Nenhuma luz do carro fica
nessa faixa (a brake-light é vermelha); setas, faróis e a placa ficam de fora pela posição.

O verde da parede visto pelos vidros não é apagado aqui: a despill (L2) tira o verde do carro
inteiro, vidros incluídos. Alisar a textura dos vidros foi testado e descartado: na pintura preta
o reflexo da parede tem o mesmo verde e a mesma textura, e o motor alisaria a lataria.

Também ficam aqui as medidas de cor usadas pelo L2 (matiz, luminância, excesso de verde, carro
colorido) e o preenchimento de manchas. Se o carro for amarelo, o motor não mexe e avisa.
"""

from __future__ import annotations

import numpy as np
from scipy import ndimage

from studio import masks

# Verde: excesso de G sobre max(R, B) (0 a 255) que conta como reflexo da parede.
VERDE_EXCESSO = 6
# Neon (matiz em graus, saturação e valor de 0 a 1).
NEON_MATIZ = (20.0, 65.0)
NEON_SATURACAO = 0.35
NEON_VALOR = 0.4
TETO_FAIXA = 0.13
TETO_ESCURO = 90  # luminância (0 a 255) abaixo da qual um pixel da mancha já é o teto por baixo
NEON_RESTO = 0.2  # fração do brilho do neon que sobra no teto (reflexo cinza discreto, sem letreiro)
# Proteção: carro de cor verde ou amarela.
CARRO_COLORIDO = 0.25


def hsv(rgb: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Matiz (graus), saturação e valor (0 a 1) de uma imagem RGB uint8."""
    f = rgb.astype(np.float32) / 255
    mx, mn = f.max(2), f.min(2)
    d = mx - mn
    r, g, b = f[..., 0], f[..., 1], f[..., 2]
    h = np.zeros_like(mx)
    m = d > 1e-6
    rr = m & (mx == r)
    gg = m & (mx == g) & ~rr
    bb = m & ~rr & ~gg
    h[rr] = ((g - b)[rr] / d[rr]) % 6
    h[gg] = (b - r)[gg] / d[gg] + 2
    h[bb] = (r - g)[bb] / d[bb] + 4
    return h * 60, d / np.maximum(mx, 1e-6), mx


def luminancia(rgb: np.ndarray) -> np.ndarray:
    """Luminância (float32, 0 a 255)."""
    return rgb.astype(np.float32) @ np.array([0.299, 0.587, 0.114], np.float32)


def excesso_de_verde(rgb: np.ndarray) -> np.ndarray:
    """G − max(R, B), em float32 (negativo quando não há verde sobrando)."""
    f = rgb.astype(np.float32)
    return f[..., 1] - np.maximum(f[..., 0], f[..., 2])


def carro_colorido(rgb: np.ndarray, alpha: np.ndarray, cor: str) -> bool:
    """True se a lataria (pixels claros o bastante, fora dos vidros) for desta cor: aí o verde ou o
    amarelo é do carro e não do ambiente."""
    carro = alpha > 128
    claro = carro & (luminancia(rgb) > 70)
    if np.count_nonzero(claro) < 100:
        return False
    h, s, _ = hsv(rgb)
    if cor == "verde":
        da_cor = (h > 70) & (h < 170) & (s > 0.25)
    else:
        da_cor = (h > NEON_MATIZ[0]) & (h < NEON_MATIZ[1]) & (s > 0.4)
    return float(np.count_nonzero(claro & da_cor)) / np.count_nonzero(claro) > CARRO_COLORIDO


def mascara_de_neon(rgb: np.ndarray, alpha: np.ndarray, zona: np.ndarray) -> np.ndarray:
    """Manchas de neon (amarelo-laranja saturado) dentro da zona, com o halo (bool)."""
    h, s, v = hsv(rgb)
    neon = (alpha > 16) & zona & (h > NEON_MATIZ[0]) & (h < NEON_MATIZ[1]) & (s > NEON_SATURACAO) & (v > NEON_VALOR)
    if not neon.any():
        return neon
    # halo: em volta da mancha, o brilho amarelado mais fraco também sai
    perto = ndimage.binary_dilation(neon, iterations=6)
    halo = perto & zona & (alpha > 16) & (h > NEON_MATIZ[0] - 5) & (h < NEON_MATIZ[1] + 5) & (s > 0.15)
    return ndimage.binary_dilation(neon | halo, iterations=2) & (alpha > 16)


def preencher(rgb: np.ndarray, buraco: np.ndarray, sigma: float, alpha: np.ndarray | None = None) -> np.ndarray:
    """Preenche o buraco com a cor da vizinhança (média ponderada que vai buscando mais longe).
    Com `alpha`, só o carro conta como vizinhança: o fundo (parede verde) não entra na média."""
    if not buraco.any():
        return rgb.copy()
    f = rgb.astype(np.float32)
    pesos = (~buraco).astype(np.float32)
    if alpha is not None:
        pesos *= alpha > 200
    saida = f.copy()
    falta = buraco.copy()
    for fator in (1, 3, 9):
        peso = ndimage.gaussian_filter(pesos, sigma * fator)
        for k in range(3):
            media = ndimage.gaussian_filter(f[..., k] * pesos, sigma * fator) / np.maximum(peso, 1e-6)
            saida[..., k][falta & (peso > 1e-3)] = media[falta & (peso > 1e-3)]
        falta &= peso <= 1e-3
        if not falta.any():
            break
    # borda macia: o preenchimento se mistura ao original em 1 a 2 px
    suave = np.clip(ndimage.gaussian_filter(buraco.astype(np.float32), 1.2) * 1.5, 0, 1)[..., None]
    suave = np.maximum(suave, buraco[..., None])
    return np.clip(np.rint(f * (1 - suave) + saida * suave), 0, 255).astype(np.uint8)


def neutralizar_teto(rgb: np.ndarray, alpha: np.ndarray, neon: np.ndarray, sigma: float) -> np.ndarray:
    """Tira o neon do teto sem borrar: o pixel vira cinza e, no miolo saturado da mancha, o brilho
    desce até o tom escuro do teto em volta (o reflexo só clareava). No halo fraco só a cor sai e o
    brilho fica, então o friso prata e as pontas do rack continuam nítidos. Preencher com a média da
    vizinhança foi descartado: a faixa escura do teto é fina e a média trazia o prata e a parede."""
    if not neon.any():
        return rgb.copy()
    lum = luminancia(rgb)
    _, s, _ = hsv(rgb)
    # tom de referência: o carro fora da mancha e, dentro dela, o que já é teto escuro sem cor (o
    # halo pode cobrir uma faixa de teto fina inteira; o brilho claro do letreiro não conta)
    referencia = ~neon | ((s < 0.2) & (lum < TETO_ESCURO))
    base = np.where((alpha > 200) & referencia, lum, 255.0)

    def escuro(tamanho: tuple[float, float]) -> np.ndarray:
        janela = (int(tamanho[0]) | 1, int(tamanho[1]) | 1)
        return ndimage.gaussian_filter(ndimage.grey_erosion(base, size=janela), sigma)

    ref = escuro((sigma * 4, sigma * 10))
    ref = np.where(ref > 250, escuro((sigma * 12, sigma * 30)), ref)  # mancha grande: busca mais longe
    alvo = np.minimum(lum, ref + NEON_RESTO * np.clip(lum - ref, 0, None))
    forca = np.clip((s - 0.2) / 0.3, 0, 1)  # 0 no halo fraco, 1 no neon saturado
    forca = np.maximum(forca, ndimage.grey_dilation(forca, size=3) * 0.8)
    novo = np.where(neon, lum * (1 - forca) + alvo * forca, lum)
    suave = np.maximum(np.clip(ndimage.gaussian_filter(neon.astype(np.float32), 1.0) * 1.5, 0, 1), neon)[..., None]
    saida = rgb.astype(np.float32) * (1 - suave) + novo[..., None] * suave
    return np.clip(np.rint(saida), 0, 255).astype(np.uint8)


def tratar(rgb: np.ndarray, alpha: np.ndarray) -> dict:
    """Aplica o L1. Devolve {rgb, neon (bool), relatorio}."""
    c = masks.caixa(alpha > 128)
    vazio = np.zeros(alpha.shape, bool)
    if c is None:
        return {"rgb": rgb.copy(), "neon": vazio, "relatorio": {"aplicado": False}}
    if carro_colorido(rgb, alpha, "amarelo"):
        return {
            "rgb": rgb.copy(),
            "neon": vazio,
            "relatorio": {"aplicado": False, "avisos": ["carro amarelo: neon do teto não tratado"]},
        }
    y = np.arange(alpha.shape[0])[:, None]
    zona = np.broadcast_to(y < c.y0 + c.altura * TETO_FAIXA, alpha.shape)
    neon = mascara_de_neon(rgb, alpha, zona)
    saida = neutralizar_teto(rgb, alpha, neon, max(2.0, c.largura * 0.006))
    total = max(1, np.count_nonzero(alpha > 128))
    return {
        "rgb": saida,
        "neon": neon,
        "relatorio": {"aplicado": True, "avisos": [], "neon_teto": round(np.count_nonzero(neon) / total, 4)},
    }
