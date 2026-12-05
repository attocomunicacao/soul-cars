"""Motor R4 · Vista: confere se cada foto é a vista que a peça do Carrossel pede.

Padrão das peças: foto 1 = frente em 3/4, foto 2 = frente centralizada, foto 4 = traseira em 3/4.
Duas medidas independentes:
- centralizada × 3/4: simetria da silhueta já nivelada (a mesma do nivelamento, P1);
- frente × traseira: CLIP local (media/vision.py), somando as frases da vista reta e da 3/4.
  Medido na Sorento, GLA e Yaris: o CLIP acerta frente × traseira nas 9 fotos, mas confunde
  frente reta com 3/4, por isso essa parte fica com a geometria.
Vista diferente da esperada vira aviso (não bloqueia): o usuário pode ter um bom motivo.
"""

from __future__ import annotations

from pathlib import Path

FRASES = {
    "frente": [
        "a front three-quarter view of a car, showing the front and one side",
        "a car seen straight from the front, headlights and grille centered",
    ],
    "traseira": [
        "a rear three-quarter view of a car, showing the back and one side",
        "a car seen straight from behind, tail lights centered",
    ],
}
ESPERADA = {
    1: ("frente", "3/4"),
    2: ("frente", "centralizada"),
    4: ("traseira", "3/4"),
}
NOMES = {
    ("frente", "3/4"): "frente em 3/4",
    ("frente", "centralizada"): "frente centralizada",
    ("traseira", "3/4"): "traseira em 3/4",
    ("traseira", "centralizada"): "traseira centralizada",
}


def lado_pelo_clip(caminho: Path) -> tuple[str | None, float]:
    """Frente ou traseira pela foto original (CLIP). Devolve (lado, confiança de 0,5 a 1) ou
    (None, 0) se o modelo não estiver disponível."""
    try:
        from media import vision

        frases = FRASES["frente"] + FRASES["traseira"]
        chances = vision.pontuar([caminho], frases)[0]
    except Exception:  # noqa: BLE001 — sem modelo a vista só não é conferida
        return None, 0.0
    frente = float(chances[:2].sum())
    traseira = float(chances[2:].sum())
    total = frente + traseira or 1.0
    return ("frente", frente / total) if frente >= traseira else ("traseira", traseira / total)


def avaliar(numero: int, nivelamento: dict, lado: str | None, confianca: float) -> dict:
    """Junta a geometria (vista do nivelamento) e o lado do CLIP e compara com a peça.
    Devolve {vista, lado, enquadramento, esperada, confere, aviso}."""
    enquadramento = "centralizada" if nivelamento.get("vista") == "simetrica" else "3/4"
    esperada = ESPERADA.get(numero)
    vista = (lado, enquadramento)
    confere = esperada is None or lado is None or vista == esperada
    if lado is None:
        aviso = "Frente ou traseira não conferida (modelo de imagem indisponível)."
    elif confere:
        aviso = ""
    else:
        aviso = (
            f"A foto {numero} parece {NOMES.get(vista, '?')}, mas a peça pede "
            f"{NOMES.get(esperada, '?')}. Confira a ordem das fotos."
        )
    return {
        "vista": NOMES.get(vista, enquadramento) if lado else enquadramento,
        "lado": lado,
        "confianca_lado": round(confianca, 3),
        "enquadramento": enquadramento,
        "esperada": NOMES.get(esperada) if esperada else None,
        "confere": confere,
        "aviso": aviso,
    }
