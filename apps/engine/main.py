"""Motor de automação do SOUL Cars Studio.

Protocolo: uma requisição JSON por linha no stdin ({"method", "params"}),
uma resposta JSON por linha no stdout ({"result"} ou {"error"}).
Arquivos trafegam em base64. Nunca use print() para depuração: escreva em sys.stderr.
Bibliotecas pesadas são importadas só no primeiro uso (o ping responde na hora).
"""

import base64
import json
import platform
import sys
import time
from pathlib import Path

STARTED = time.time()


def _bytes(params, key="arquivo"):
    """Conteúdo do arquivo: em base64 (anexo do navegador) ou lido de 'origem' (já no disco)."""
    origem = params.get("origem")
    if origem:
        try:
            return Path(origem).read_bytes()
        except OSError as exc:
            raise ValueError(f"Não foi possível ler {origem}: {exc}") from exc
    try:
        return base64.b64decode(params[key])
    except Exception as exc:  # noqa: BLE001
        raise ValueError("Arquivo não recebido corretamente.") from exc


def progresso(pct: float, texto: str = "") -> None:
    """Avisa o app do andamento: linha própria no stdout, antes da resposta final.
    O app mostra a porcentagem; quem não entende a linha simplesmente a ignora."""
    linha = json.dumps({"progress": {"pct": max(0, min(100, round(pct))), "texto": texto}})
    sys.stdout.write(linha + "\n")
    sys.stdout.flush()


def ping(_params):
    return {"python": platform.python_version(), "uptime_s": round(time.time() - STARTED, 1)}


def ler_crlv(params):
    from documents import crlv

    data = _bytes(params)
    try:
        return _ler_com_ocr_se_preciso(data, params.get("senha"))
    except crlv.SenhaNecessaria as exc:
        return {"senha": str(exc)}


def _precisa_de_ocr(result) -> bool:
    """Sem texto nenhum, ou com os campos principais vazios: é um PDF "de imagem"."""
    if not result["paginas"]:
        return False
    essenciais = [result["values"].get(k) for k in ("renavam", "placa", "marca", "chassi")]
    return len(result["sem_texto"]) == result["paginas"] or sum(map(bool, essenciais)) < 2


def _ler_com_ocr_se_preciso(data, senha, incluir_texto=False):
    from documents import crlv

    result = crlv.read_pdf(data, senha, incluir_texto=incluir_texto)
    if not _precisa_de_ocr(result):
        return result
    try:
        ocr_result = _crlv_por_ocr(data, senha)
    except Exception as exc:  # noqa: BLE001 — sem OCR, devolve o que o texto deu
        result["ocr_erro"] = str(exc)
        return result
    if incluir_texto:
        # O texto integral do DOC.md vem do próprio OCR: o PDF escaneado não tem texto.
        ocr_result["paginas_texto"] = ocr_result.pop("paginas_ocr", []) or result.get("paginas_texto", [])
    else:
        ocr_result.pop("paginas_ocr", None)
    return ocr_result


def _crlv_por_ocr(data, senha):
    """PDF escaneado: renderiza cada página e aplica a mesma leitura por posição."""
    import io

    from documents import crlv
    from documents import ocr
    import pdfplumber

    pages = []
    with pdfplumber.open(io.BytesIO(data), password=senha or "") as pdf:
        for page in pdf.pages:
            scale = 300 / 72  # 300 dpi: o CRLV escaneado tem letra miúda
            image = page.to_image(resolution=300).original.convert("RGB")
            pages.append(
                {"items": ocr.pagina_pdf_itens(image, scale), "width": float(page.width), "height": float(page.height)}
            )
    result = crlv.sanitizar(crlv.extract(pages))
    result.update(paginas=len(pages), sem_texto=[], ocr=True, paginas_ocr=[crlv.lines(p["items"]) for p in pages])
    return result


def ocr_equipamentos(params):
    from documents import ocr

    return ocr.equipamentos(_bytes(params), params.get("modo", "auto"))


def remover_fundo(params):
    """Recorta a foto. Com 'origem' (caminho), grava o PNG no disco (ex.: FOTOS/1_sem_fundo.png);
    senão, devolve o PNG em base64 para o editor de criativos."""
    from media import background_removal as fundo

    modelo = params.get("modelo") or fundo.MODELO
    if params.get("origem"):
        caminho = fundo.remover_arquivo(params["origem"], params.get("destino"), modelo, progresso)
        return {"caminho": caminho}
    png = fundo.remover(_bytes(params), modelo, progresso)
    return {"png": base64.b64encode(png).decode("ascii")}


def aquecer_recorte(params):
    """Carrega as bibliotecas e o modelo de recorte agora, para o primeiro recorte não esperar (~10 s)."""
    from media import background_removal as fundo

    fundo._sessao(fundo.MODELO)
    return {"pronto": True, "modelo": fundo.MODELO}


def estudio_carrossel(params):
    """Peça do Carrossel pronta: carro da foto <numero> num estúdio branco, com sombra e
    profundidade. Grava FOTOS/ESTUDIO/<numero>.png e o relatório ao lado."""
    from studio import pipeline

    numero = int(params["numero"])
    if numero not in pipeline.FOTOS_DO_CARROSSEL:
        raise ValueError("O Carrossel usa as fotos 1, 2 e 4.")
    return pipeline.gerar_estudio(
        Path(params["pasta"]), numero, progresso=progresso, refazer=bool(params.get("refazer"))
    )


def gerar_doc_md(params):
    """DOC.md do CRLV, no mesmo formato do sistema antigo."""
    from documents import crlv

    dados = _bytes(params)
    try:
        resultado = _ler_com_ocr_se_preciso(dados, params.get("senha"), incluir_texto=True)
    except crlv.SenhaNecessaria as exc:
        return {"senha": str(exc)}
    markdown = crlv.markdown(
        resultado["values"], resultado.get("paginas_texto", []), params.get("texto_integral", True)
    )
    return {"values": resultado["values"], "markdown": markdown, "conflicts": resultado["conflicts"]}


def soulia_planilha(params):
    """Grava a planilha da Soul IA a partir de um JSON temporário. Ver apps/engine/spreadsheets/soul_ai_sheet.py."""
    from spreadsheets import soul_ai_sheet as sp

    return sp.exportar(params["entrada"], params["saida"])


def cnw_buscar(params):
    """Versões do modelo no Carros na Web (catálogo do site)."""
    from specs import carros_na_web as cnw

    return cnw.buscar(params.get("nome") or "", params.get("ano"))


def cnw_ficha(params):
    """Ficha técnica + equipamentos DE SÉRIE de uma versão do Carros na Web."""
    from specs import carros_na_web as cnw

    return cnw.ficha(params.get("codigo"), params.get("referer"))


def ficha_web_buscar(params):
    """Versões do modelo/ano nas fontes da web (com reserva, sem chave nem custo)."""
    from specs import web_lookup as ficha_web

    return ficha_web.buscar(params.get("nome") or "", params.get("ano"))


def ficha_web_ficha(params):
    """Ficha da versão escolhida na fonte de onde ela veio."""
    from specs import web_lookup as ficha_web

    return ficha_web.ficha(params.get("codigo"))


def cnw_texto(params):
    """Dados técnicos a partir do texto da ficha, colado pela pessoa (sem acessar o site)."""
    from specs import carros_na_web as cnw

    return cnw.ficha_texto(params.get("texto") or "")


def fotos_organizar(params):
    """Ordem sugerida das fotos do veículo (a IA olha cada uma). Não renomeia nada."""
    from media import photo_organizer as fotos

    return fotos.organizar(params, progresso)


METHODS = {
    "ping": ping,
    "ler_crlv": ler_crlv,
    "ocr_equipamentos": ocr_equipamentos,
    "remover_fundo": remover_fundo,
    "aquecer_recorte": aquecer_recorte,
    "estudio_carrossel": estudio_carrossel,
    "gerar_doc_md": gerar_doc_md,
    "cnw_buscar": cnw_buscar,
    "cnw_ficha": cnw_ficha,
    "cnw_texto": cnw_texto,
    "ficha_web_buscar": ficha_web_buscar,
    "ficha_web_ficha": ficha_web_ficha,
    "fotos_organizar": fotos_organizar,
    "soulia_planilha": soulia_planilha,
}


def _erro(exc: BaseException) -> dict:
    """Resposta de erro; o detalhe técnico vai só para o stderr (o app o grava no log)."""
    print(f"[engine] {type(exc).__name__}: {exc}", file=sys.stderr)
    if isinstance(exc, KeyError):
        return {"error": f"Campo ausente na requisição: {exc}"}
    return {"error": str(exc)}


def processar_linha(linha: str) -> str:
    """Trata uma requisição e devolve a linha de resposta (sempre um JSON de uma linha).

    Nenhuma falha escapa daqui: erro do método, requisição malformada e resposta que não vira
    JSON (bytes, Path, numpy…) voltam como {"error": ...}. Se isso derrubasse o laço, o app só
    veria "O motor foi encerrado", sem o motivo.
    """
    try:
        request = json.loads(linha.lstrip("﻿"))
        if not isinstance(request, dict):
            raise ValueError("A requisição deve ser um objeto JSON com method e params.")
        handler = METHODS.get(request.get("method"))
        if handler is None:
            raise ValueError(f"Método desconhecido: {request.get('method')}")
        params = request.get("params")
        if params is None:
            params = {}
        if not isinstance(params, dict):
            raise ValueError("params deve ser um objeto JSON.")
        resposta = {"result": handler(params)}
    except Exception as exc:  # noqa: BLE001 - todo erro volta para a interface
        resposta = _erro(exc)
    try:
        # allow_nan=False: NaN/Infinity não são JSON válido e o JSON.parse do app rejeitaria a linha.
        return json.dumps(resposta, ensure_ascii=False, allow_nan=False)
    except (TypeError, ValueError) as exc:
        return json.dumps(_erro(exc), ensure_ascii=False)


def main():
    # O app fala UTF-8; sem isso o Windows usa cp1252 nos pipes e os acentos quebram.
    sys.stdin.reconfigure(encoding="utf-8")
    sys.stdout.reconfigure(encoding="utf-8")
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    for line in sys.stdin:
        if not line.strip():
            continue
        sys.stdout.write(processar_linha(line) + "\n")
        sys.stdout.flush()


if __name__ == "__main__":
    main()
