"""Bancada do estúdio: roda a cadeia de motores numa pasta de veículo e grava cada etapa.

Uso (da pasta apps/engine):
    uv run --all-groups python -m studio.cli <pasta do veículo> --saida <pasta de saída> [--fotos 1,2,4]

Grava, por foto, `<n>_R1_recorte.jpg`, `<n>_R2_auditoria.jpg`, `<n>_R3_reparo.jpg`…, além de
`folha.jpg` (folha de contato) e `relatorio.json`. Não altera nada na pasta do veículo.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path


def _modelos() -> None:
    # Mesma regra do app (main/studio/models.ts): reaproveita ~/.rembg se já tiver modelos.
    if "U2NET_HOME" not in os.environ:
        padrao = Path.home() / ".rembg"
        if (padrao / "models").is_dir():
            os.environ["U2NET_HOME"] = str(padrao)


def main(argv: list[str] | None = None) -> int:
    """Lê os argumentos, roda a cadeia e imprime o resumo (bloqueio, nota e ações por foto)."""
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    parser = argparse.ArgumentParser(description="Bancada do estúdio do Carrossel")
    parser.add_argument("pasta", type=Path)
    parser.add_argument("--saida", type=Path, required=True)
    parser.add_argument("--fotos", default="1,2,4")
    args = parser.parse_args(argv)
    _modelos()
    from studio import pipeline

    fotos = tuple(int(n) for n in args.fotos.split(","))
    resultado = pipeline.processar_pasta(
        args.pasta,
        args.saida,
        fotos,
        progresso=lambda pct, texto="": print(f"[{pct:3d}%] {texto}", file=sys.stderr),
    )
    for foto in resultado["fotos"]:
        etapas = foto.get("etapas", {})
        antes = [p["tipo"] for p in etapas.get("R2_auditoria", {}).get("problemas", [])]
        acoes = [f"{a['tipo']}:{a['como']}" for a in etapas.get("R3_reparo", {}).get("acoes", [])]
        resumo = {
            "foto": foto["foto"],
            "bloqueia": foto["bloqueia"],
            "nota": foto.get("nota"),
            "achou": antes,
            "acoes": acoes,
            "nivel": etapas.get("P1_nivelamento"),
            "vista": etapas.get("R4_vista", {}).get("vista"),
            "avisos": foto.get("avisos"),
        }
        print(json.dumps(resumo, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
