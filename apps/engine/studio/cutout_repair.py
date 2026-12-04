"""Motor R3 · Reparo do recorte: corrige o que o auditor (R2) achou e audita de novo.

Cada correção é conservadora e fica registrada em `acoes`:
- teto_cortado: se a segunda opinião cobre o vão, usa o alfa dela; senão fecha o vão com uma
  reta entre os dois ombros do teto (o teto visto de lado ou de 3/4 é quase reto);
- peca_perdida: traz a peça com o alfa da segunda opinião (borda suave do outro modelo);
- sobra_de_fundo: apaga o pedaço com a cor da parede;
- vidro_semitransparente: deixa o miolo opaco (o motor de vidros, L1, trata a aparência);
- simetria (frente/traseira): `completar_simetria` do recorte (R1) completa o lado que faltou.
Problema grave que continuar depois do reparo bloqueia a peça.
"""

from __future__ import annotations

import numpy as np
from scipy import ndimage

from media import background_removal as recorte
from studio import cutout_audit, masks


def _fechar_vao(alpha: np.ndarray, regiao: np.ndarray) -> np.ndarray:
    """Fecha o vão do teto com a reta entre os ombros (topo das colunas vizinhas ao vão)."""
    sol = masks.solido(alpha)
    colunas = np.nonzero(regiao.any(axis=0))[0]
    a, b = int(colunas[0]), int(colunas[-1])
    esquerda, direita = max(0, a - 1), min(alpha.shape[1] - 1, b + 1)

    def topo(x: int) -> int:
        ys = np.nonzero(sol[:, x])[0]
        return int(ys[0]) if ys.size else alpha.shape[0] - 1

    y_esq, y_dir = topo(esquerda), topo(direita)
    saida = alpha.copy()
    for x in range(a, b + 1):
        t = (x - esquerda) / max(direita - esquerda, 1)
        y_reta = int(round(y_esq + (y_dir - y_esq) * t))
        ys = np.nonzero(sol[:, x])[0]
        y_atual = int(ys[0]) if ys.size else alpha.shape[0]
        if y_reta < y_atual:
            saida[y_reta:y_atual, x] = 255
    return saida


# Uma correção pode revelar outra (a simetria mexe no teto, por exemplo): até tantas passadas.
PASSADAS = 2


def reparar(rgb: np.ndarray, alpha: np.ndarray, auditoria: dict, segunda: np.ndarray | None = None) -> dict:
    """Aplica as correções e audita de novo, repetindo enquanto houver o que corrigir (até
    PASSADAS). Devolve {alpha, acoes[], auditoria (depois)}."""
    acoes = []
    for _ in range(PASSADAS):
        passada = _uma_passada(rgb, alpha, auditoria, segunda)
        acoes += passada["acoes"]
        alpha, auditoria = passada["alpha"], passada["auditoria"]
        if not passada["acoes"] or not auditoria["problemas"]:
            break
    return {"alpha": alpha, "acoes": acoes, "auditoria": auditoria}


def _uma_passada(rgb: np.ndarray, alpha: np.ndarray, auditoria: dict, segunda: np.ndarray | None) -> dict:
    saida = alpha.copy()
    acoes = []
    for p in auditoria["problemas"]:
        regiao = p["regiao"]
        tipo = p["tipo"]
        if tipo == "teto_cortado":
            if segunda is not None and np.count_nonzero(masks.solido(segunda) & regiao) > 0.6 * np.count_nonzero(
                regiao
            ):
                zona = ndimage.binary_dilation(regiao, iterations=2)
                saida[zona] = np.maximum(saida[zona], segunda[zona])
                acoes.append({"tipo": tipo, "como": "segunda_opiniao", "caixa": p["caixa"]})
            else:
                saida = _fechar_vao(saida, regiao)
                acoes.append({"tipo": tipo, "como": "reta_entre_os_ombros", "caixa": p["caixa"]})
        elif tipo == "peca_perdida" and segunda is not None:
            zona = ndimage.binary_dilation(regiao, iterations=2)
            saida[zona] = np.maximum(saida[zona], segunda[zona])
            acoes.append({"tipo": tipo, "como": "segunda_opiniao", "caixa": p["caixa"]})
        elif tipo == "sobra_de_fundo":
            saida[ndimage.binary_dilation(regiao, iterations=1)] = 0
            acoes.append({"tipo": tipo, "como": "apagado", "caixa": p["caixa"]})
        elif tipo == "vidro_semitransparente":
            saida[regiao] = 255
            acoes.append({"tipo": tipo, "como": "miolo_opaco", "caixa": p["caixa"]})

    simetrica = recorte.completar_simetria(rgb, saida)
    if not np.array_equal(simetrica, saida):
        mudou = masks.solido(simetrica) != masks.solido(saida)
        acoes.append({"tipo": "simetria", "como": "completar_simetria", "caixa": masks.caixa_de(mudou)})
        saida = simetrica

    if acoes:
        saida = recorte.limpar_mascara(saida)
    depois = cutout_audit.auditar(rgb, saida, segunda)
    return {"alpha": saida, "acoes": acoes, "auditoria": depois}
