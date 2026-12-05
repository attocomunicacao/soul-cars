"""Estúdio do Carrossel: cadeia de motores que leva a foto do pátio até a faixa de estúdio branco.

Cada motor tem uma função só, mede (funções puras sobre arrays numpy) e devolve um relatório.
Ordem: R1 recorte → R2 auditor do recorte → R3 reparo do recorte → R4 vista → P1..P4 geometria →
L1/L2 vidros e cor → C1 cenário → S1/S2 sombra e profundidade. `pipeline.py` orquestra e
`cli.py` é a bancada que grava a saída de cada etapa para conferência.
"""
