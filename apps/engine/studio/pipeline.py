"""Orquestra a cadeia de motores do estúdio para as fotos do Carrossel (1, 2 e 4).

Por foto: R1 recorte (usa `<n>_sem_fundo.png` se já existir) → segunda opinião (modelo rápido,
guardada em cache) → R2 auditoria → R3 reparo → R5 recorte com zoom (retrovisores e base) → P1 nivelamento →
R4 vista → P3 centro do teto e simetria dos lados (só na vista simétrica) → P4 composição da geometria → L1 neon do
teto → L2 cor neutra → S1 sombra do piso real → C1 cenário e composição da faixa. O R4 vem depois do P1 porque usa a simetria do
carro já nivelado. O P2 (prumo) ainda não tem referência confiável e não corrige nada. A sombra
sai da foto como ela é; L1/L2 só mudam a cor do carro. Cada etapa grava o seu resultado em
`relatorio["etapas"]`; com `saida`, grava também os desenhos de conferência de cada etapa.
"""

from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

from media import background_removal as recorte
from studio import (
    compose,
    cutout_audit,
    cutout_repair,
    despill,
    edge_refine,
    geometry,
    glass,
    level,
    preview,
    scene,
    shadow,
    view,
    yaw,
)

FOTOS_DO_CARROSSEL = (1, 2, 4)
# Sobe quando a cadeia muda o resultado: a faixa gravada com outra versão é refeita.
VERSAO = 7
EXTENSOES = (".jpeg", ".jpg", ".png", ".webp", ".JPEG", ".JPG", ".PNG", ".WEBP")


def achar_original(pasta_fotos: Path, numero: int) -> Path | None:
    """Foto original `<n>.<ext>` na pasta FOTOS do veículo."""
    for ext in EXTENSOES:
        caminho = pasta_fotos / f"{numero}{ext}"
        if caminho.is_file():
            return caminho
    return None


def _alpha_de(caminho: Path, tamanho: tuple[int, int]) -> np.ndarray:
    imagem = Image.open(caminho)
    if imagem.size != tamanho:
        raise ValueError(f"{caminho.name} não tem o tamanho da foto original ({tamanho[0]}×{tamanho[1]}).")
    return np.array(imagem.convert("RGBA"))[..., 3]


def _segunda_opiniao(foto: Image.Image, cache: Path | None) -> np.ndarray:
    if cache and cache.is_file():
        guardada = Image.open(cache).convert("L")
        if guardada.size == foto.size:
            return np.array(guardada)
    alpha = recorte.mascara(foto, recorte.MODELO_RAPIDO)
    if cache:
        cache.parent.mkdir(parents=True, exist_ok=True)
        Image.fromarray(alpha).save(cache)
    return alpha


def processar_foto(
    original: Path,
    recorte_png: Path | None = None,
    cache: Path | None = None,
    saida: Path | None = None,
    rotulo: str = "",
    progresso=None,
    numero: int | None = None,
) -> dict:
    """Roda a cadeia numa foto. Devolve {relatorio, rgb, alpha, faixa, recorte}; `alpha` é o recorte
    final já nivelado e `recorte` é o RGBA revisado na geometria da foto original."""
    aviso = progresso or (lambda pct, texto="": None)
    foto = Image.open(original).convert("RGB")
    rgb = np.array(foto)
    etapas = {}

    aviso(5, f"{rotulo} R1 recorte")
    if recorte_png and recorte_png.is_file():
        alpha = _alpha_de(recorte_png, foto.size)
        etapas["R1_recorte"] = {"origem": recorte_png.name}
    else:
        alpha = recorte.limpar_mascara(recorte.mascara(foto))
        etapas["R1_recorte"] = {"origem": f"modelo {recorte.MODELO}"}

    aviso(35, f"{rotulo} segunda opinião")
    segunda = _segunda_opiniao(foto, cache / f"{original.stem}_segunda.png" if cache else None)

    aviso(60, f"{rotulo} R2 auditoria")
    auditoria = cutout_audit.auditar(rgb, alpha, segunda)
    etapas["R2_auditoria"] = cutout_audit.resumo(auditoria)

    aviso(75, f"{rotulo} R3 reparo")
    reparo = cutout_repair.reparar(rgb, alpha, auditoria, segunda)
    etapas["R3_reparo"] = {"acoes": reparo["acoes"], "auditoria": cutout_audit.resumo(reparo["auditoria"])}
    depois_do_reparo = reparo["alpha"]

    aviso(82, f"{rotulo} R5 recorte com zoom")
    refino = edge_refine.refinar(foto, depois_do_reparo, cache, original.stem, segunda)
    etapas["R5_refino"] = refino["relatorio"]
    final = refino["alpha"]

    aviso(85, f"{rotulo} P1 nivelamento")
    nivel = level.medir(rgb, final)
    etapas["P1_nivelamento"] = nivel

    aviso(92, f"{rotulo} R4 vista")
    lado, confianca = view.lado_pelo_clip(original)
    etapas["R4_vista"] = view.avaliar(numero or 0, nivel, lado, confianca)

    angulo = nivel["angulo"]
    rampa = None
    if nivel["vista"] == "simetrica":
        aviso(94, f"{rotulo} P3 centro do teto")
        rampa, etapas["P3_centro"] = _centro_do_teto(rgb, final, angulo)

    aviso(96, f"{rotulo} P4 geometria")
    simetria = None
    eixo_da_frente = (etapas.get("P3_centro") or {}).get("eixo")
    if eixo_da_frente is not None:
        # mede os lados com o teto já centrado, na mesma tela em que a simetria será aplicada
        provisorio = geometry.aplicar(final, angulo, rampa, ordem=0) > 128
        medida = yaw.medir_simetria(provisorio, eixo_da_frente)
        etapas["P3_simetria"] = {k: (round(v, 4) if isinstance(v, float) else v) for k, v in (medida or {}).items()}
        if medida and medida["aplicar"]:
            simetria = {**medida, "eixo": eixo_da_frente}
    rgb_final = geometry.aplicar(rgb, angulo, rampa, simetria=simetria)
    alpha_final = geometry.aplicar(final, angulo, rampa, simetria=simetria)
    etapas["P4_geometria"] = {
        "angulo": angulo,
        "rampa": rampa,
        "simetria": bool(simetria),
        "tamanho": [int(alpha_final.shape[1]), int(alpha_final.shape[0])],
    }

    aviso(96, f"{rotulo} L1 vidros e L2 cor")
    vidros = glass.tratar(rgb_final, alpha_final)
    cor = despill.tratar(vidros["rgb"], alpha_final, nivel["vista"])
    carro_rgb = cor["rgb"]
    etapas["L1_vidros"] = vidros["relatorio"]
    etapas["L2_cor"] = cor["relatorio"]

    aviso(97, f"{rotulo} S1 sombra e C1 cenário")
    # a sombra vem do piso da foto como ela é (o L1/L2 só mexe na cor do carro)
    # só o que veio da foto conta como piso: o giro e a simetria deixam bordas pretas na tela
    dentro = geometry.aplicar(np.full(final.shape, 255, np.uint8), angulo, rampa, ordem=1, simetria=simetria)
    dentro = ndimage.binary_erosion(dentro >= 250, iterations=2, border_value=1)
    sombra = shadow.mapa(rgb_final, alpha_final, com_contato=False, foto=dentro)
    padrao = scene.PECAS.get(numero or 0, scene.PADRAO)
    eixo = (etapas.get("P3_centro") or {}).get("eixo")
    faixa = compose.compor(carro_rgb, alpha_final, sombra, padrao, eixo=eixo, contato=True)
    etapas["C1_faixa"] = {"padrao": padrao.__dict__, "escala_do_carro": round(faixa["encaixe"][0], 4)}

    if saida:
        saida.mkdir(parents=True, exist_ok=True)
        base = saida / original.stem
        Image.fromarray(faixa["faixa"]).save(f"{base}_faixa.png")
        Image.fromarray(np.dstack([rgb_final, alpha_final])).save(f"{base}_P4_recorte.png")
        preview.folha(
            [
                ("antes", preview.recortado(rgb_final, alpha_final)),
                (
                    "neon apagado (magenta)",
                    preview.marcas(rgb_final, alpha_final, vidros["neon"] | cor["neon"]),
                ),
                ("L1 + L2", preview.recortado(carro_rgb, alpha_final)),
            ],
            largura_celula=700,
            colunas=3,
        ).save(f"{base}_L1_L2.jpg", quality=90)
        Image.fromarray(np.clip(sombra * 255, 0, 255).astype(np.uint8)).save(f"{base}_S1_sombra.jpg", quality=88)
        preview.sobre_cor(rgb, alpha).save(f"{base}_R1_recorte.jpg", quality=88)
        preview.auditoria(rgb, alpha, auditoria["problemas"]).save(f"{base}_R2_auditoria.jpg", quality=88)
        preview.reparo(rgb, alpha, depois_do_reparo).save(f"{base}_R3_reparo.jpg", quality=88)
        preview.reparo(rgb, depois_do_reparo, final).save(f"{base}_R5_refino.jpg", quality=88)
        antes_depois = preview.folha(
            [
                ("antes", preview.com_grade(rgb, final)),
                (f"nivelado {nivel['angulo']}°", preview.com_grade(rgb, final, nivel["angulo"])),
            ],
            largura_celula=800,
            colunas=2,
        )
        antes_depois.save(f"{base}_P1_nivelamento.jpg", quality=88)
        eixo = etapas.get("P3_centro", {}).get("eixo")
        preview.folha(
            [
                ("antes", preview.com_eixo(rgb, final, None)),
                ("P1 + P3 aplicados (P4)", preview.com_eixo(rgb_final, alpha_final, eixo)),
            ],
            largura_celula=800,
            colunas=2,
        ).save(f"{base}_P4_geometria.jpg", quality=88)

    depois = reparo["auditoria"]
    relatorio = {
        "foto": original.name,
        "bloqueia": depois["bloqueia"],
        "nota": depois["nota"],
        "avisos": [a for a in [etapas["R4_vista"]["aviso"]] if a],
        "etapas": etapas,
    }
    aviso(100, f"{rotulo} pronto")
    return {
        "relatorio": relatorio,
        "rgb": rgb_final,
        "alpha": alpha_final,
        "faixa": faixa["faixa"],
        # recorte revisado (R1→R5) na geometria da foto original: é o que o Tráfego Pago usa
        "recorte": np.dstack([rgb, final]),
    }


def _centro_do_teto(rgb: np.ndarray, alpha: np.ndarray, angulo: float) -> tuple[dict | None, dict]:
    """P3 na foto já girada pelo P1: mede numa cópia reduzida e devolve (rampa em pixels da tela
    girada em resolução cheia, ou None; relatório)."""
    girada = geometry.aplicar(alpha, angulo, ordem=0) > 128
    lum = geometry.aplicar(np.asarray(Image.fromarray(rgb).convert("L")), angulo, ordem=1)
    escala = min(1.0, level.LARGURA_ANALISE / girada.shape[1])
    tamanho = (round(girada.shape[1] * escala), round(girada.shape[0] * escala))
    m = np.array(Image.fromarray(girada.astype(np.uint8) * 255).resize(tamanho, Image.BILINEAR)) > 127
    lu = np.array(Image.fromarray(lum).resize(tamanho, Image.BILINEAR))
    medida = yaw.medir(m, lu)
    if medida is None:
        return None, {"aplicado": False, "motivo": "sem medida"}
    relatorio = {
        "aplicado": medida["aplicar"],
        "desvio": round(medida["desvio"] / escala, 1),
        "desvio_fracao": round(medida["desvio"] / medida["largura"], 4),
        "limite": round(medida["limite"], 3),
        "eixo": round(medida["base"] / escala, 1),
    }
    if not medida["aplicar"]:
        return None, relatorio
    rampa = {
        "topo": medida["topo"] / escala,
        "altura": medida["altura"] / escala,
        "desvio": medida["desvio"] / escala,
        "limite": medida["limite"],
    }
    return rampa, relatorio


def processar_pasta(pasta: Path, saida: Path, fotos=FOTOS_DO_CARROSSEL, progresso=None) -> dict:
    """Roda a cadeia nas fotos do Carrossel de um veículo e grava relatório e folha de contato."""
    pasta_fotos = pasta / "FOTOS"
    relatorios, celulas, faixas = [], [], []
    for numero in fotos:
        original = achar_original(pasta_fotos, numero)
        if not original:
            relatorios.append({"foto": str(numero), "bloqueia": True, "erro": "Foto original não encontrada."})
            continue
        r = processar_foto(
            original,
            pasta_fotos / f"{numero}_sem_fundo.png",
            cache=saida / "cache",
            saida=saida,
            rotulo=f"foto {numero}:",
            progresso=progresso,
            numero=numero,
        )
        relatorios.append(r["relatorio"])
        for etapa in ("R2_auditoria", "R3_reparo", "P4_geometria"):
            celulas.append((f"foto {numero} · {etapa}", Image.open(saida / f"{original.stem}_{etapa}.jpg")))
        faixas.append((f"peça {len(faixas) + 1} · foto {numero}", Image.fromarray(r["faixa"])))
    if celulas:
        preview.folha(celulas, colunas=3).save(saida / "folha.jpg", quality=88)
    if faixas:
        preview.folha(faixas, largura_celula=1080, colunas=1).save(saida / "carrossel.jpg", quality=92)
    resultado = {"pasta": pasta.name, "fotos": relatorios}
    (saida / "relatorio.json").write_text(json.dumps(resultado, ensure_ascii=False, indent=2), encoding="utf-8")
    return resultado


def pasta_de_cache() -> Path:
    """Cache do estúdio (segunda opinião e recortes com zoom): na pasta de dados do app, fora da
    pasta do veículo (que vai para o Drive)."""
    dados = os.environ.get("SOUL_DATA_DIR")
    base = Path(dados) if dados else Path(os.environ.get("APPDATA") or Path.home()) / "soul-cars-app"
    return base / "estudio-cache"


PASTA_DO_ESTUDIO = "ESTUDIO"  # subpasta de FOTOS: a listagem das fotos do carro não a enxerga


def _assinatura(arquivo: Path) -> str:
    """Tamanho e data do arquivo (vazio se ele não existe)."""
    if not arquivo.is_file():
        return ""
    info = arquivo.stat()
    return f"{info.st_size}|{int(info.st_mtime)}"


def _chave(original: Path) -> str:
    """Identifica a foto no cache: caminho, tamanho e data. Trocar a foto muda a chave."""
    texto = f"{original.resolve()}|{_assinatura(original)}"
    return hashlib.sha1(texto.encode("utf-8")).hexdigest()[:16]


def _fonte(original: Path, recorte_png: Path) -> str:
    """De onde a peça saiu: muda se a foto ou o recorte mudarem (inclusive depois de reorganizar
    as fotos, quando a "foto 1" passa a ser outra)."""
    return f"{original.name}|{_assinatura(original)}|{_assinatura(recorte_png)}"


def gerar_estudio(pasta_fotos: Path, numero: int, cache: Path | None = None, progresso=None, refazer=False) -> dict:
    """Gera a peça pronta do Carrossel: `FOTOS/ESTUDIO/<n>.png` (2160x1196, carro no estúdio com
    sombra e profundidade) e `FOTOS/ESTUDIO/<n>.json` (relatório). Sem `refazer`, a peça feita da
    mesma foto e do mesmo recorte, na mesma versão da cadeia, não é refeita. Sem `<n>_sem_fundo.png`
    na pasta, grava também o recorte revisado ali (é o que o criativo Tráfego Pago usa).
    Devolve {numero, caminho, bloqueia, nota, avisos, refeita}."""
    original = achar_original(pasta_fotos, numero)
    if not original:
        raise ValueError(f"Foto {numero} não encontrada em {pasta_fotos}.")
    recorte_png = pasta_fotos / f"{numero}_sem_fundo.png"
    pasta = pasta_fotos / PASTA_DO_ESTUDIO
    destino = pasta / f"{numero}.png"
    arquivo_relatorio = pasta / f"{numero}.json"
    fonte = _fonte(original, recorte_png)
    # sem o recorte na pasta, refaz para gravá-lo (peças de antes desta regra não o deixaram)
    if not refazer and destino.is_file() and recorte_png.is_file():
        try:
            anterior = json.loads(arquivo_relatorio.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            anterior = {}
        if anterior.get("versao") == VERSAO and anterior.get("fonte") == fonte:
            return {**_resumo(numero, destino, anterior), "refeita": False}
    cache = (cache or pasta_de_cache()) / _chave(original)
    r = processar_foto(original, recorte_png, cache=cache, rotulo=f"Foto {numero}:", progresso=progresso, numero=numero)
    relatorio = {"versao": VERSAO, "fonte": fonte, **r["relatorio"]}
    pasta.mkdir(exist_ok=True)
    Image.fromarray(r["faixa"]).save(destino, compress_level=6)
    if not recorte_png.is_file() and r.get("recorte") is not None:
        # O Tráfego Pago (layout 4) usa `<n>_sem_fundo.png` sobre o fundo: grava o recorte
        # revisado quando ainda não há um. A fonte é recalculada para a peça não parecer velha.
        Image.fromarray(r["recorte"], "RGBA").save(recorte_png, compress_level=6)
        relatorio["fonte"] = _fonte(original, recorte_png)
    arquivo_relatorio.write_text(json.dumps(relatorio, ensure_ascii=False, indent=2), encoding="utf-8")
    return {**_resumo(numero, destino, relatorio), "refeita": True}


def _resumo(numero: int, destino: Path, relatorio: dict) -> dict:
    return {
        "numero": numero,
        "caminho": str(destino),
        "bloqueia": bool(relatorio.get("bloqueia")),
        "nota": relatorio.get("nota"),
        "avisos": list(relatorio.get("avisos") or []),
    }
