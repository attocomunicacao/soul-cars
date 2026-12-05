/**
 * Pop-up "Verificar sincronização do Drive".
 *
 * Aparece ao abrir o app quando há uma pasta do Drive vinculada, e o download começa sozinho.
 * Pode ser deixado em segundo plano (vira um aviso no topo). Sem novidade, fecha sozinho.
 * Também acompanha o envio disparado nas Configurações.
 */
import { useEffect, useRef, useState } from "react";
import { emAndamento, type EstadoDrive } from "../../../shared/drive-state";
import { openPath } from "../lib/desktop-bridge";
import {
  ABRIR_DRIVE,
  baixarDrive,
  cancelarDrive,
  ouvirDrive,
  situacaoDrive,
  tamanhoLegivel,
} from "../lib/drive-client";
import { textoDoErro } from "./components";

type Modo = "fechado" | "aberto" | "segundo-plano";

const FECHA_SOZINHO_MS = 2500;

function titulo(e: EstadoDrive) {
  const envio = e.operacao === "envio";
  switch (e.fase) {
    case "baixando":
      return "Baixando do Drive";
    case "enviando":
      return "Enviando ao Drive";
    case "concluido":
      return envio ? "Envio concluído" : "Estoque sincronizado";
    case "cancelado":
      return "Sincronização cancelada";
    case "indisponivel":
      return "Drive indisponível";
    case "erro":
      return "Não foi possível sincronizar";
    default:
      return "Verificando sincronização do Drive…";
  }
}

const semNovidade = (e: EstadoDrive) =>
  e.fase === "concluido" &&
  e.operacao === "download" &&
  !e.resumo.baixados &&
  !e.resumo.removidos &&
  !e.resumo.conflitos.length &&
  !e.resumo.erros.length;

export function DriveSyncDialog({ aoMudar }: { aoMudar: () => void }) {
  const [modo, setModo] = useState<Modo>("fechado");
  const [estado, setEstado] = useState<EstadoDrive | null>(null);
  const [pastaConflitos, setPastaConflitos] = useState("");
  const [erro, setErro] = useState("");
  const faseAnterior = useRef("parado");

  // Ao abrir o app: se há Drive vinculado, mostra o pop-up e começa o download.
  useEffect(() => {
    let vivo = true;
    const receber = (e: EstadoDrive) => {
      const terminou = !emAndamento(e.fase);
      if (terminou && faseAnterior.current !== e.fase) {
        // Mesmo cancelado, o que já chegou precisa aparecer na lista.
        if (e.resumo.baixados || e.resumo.removidos) aoMudar();
      }
      faseAnterior.current = e.fase;
      setEstado({ ...e });
    };
    const desligar = ouvirDrive(receber);
    const iniciar = async () => {
      const s = await situacaoDrive();
      if (!vivo || !s.pasta) return;
      setPastaConflitos(s.pastaConflitos);
      setModo("aberto");
      receber((await baixarDrive()).estado);
    };
    const reabrir = () => {
      setModo("aberto");
      void situacaoDrive()
        .then((s) => {
          setPastaConflitos(s.pastaConflitos);
          receber(s.estado);
        })
        .catch((e) => setErro(textoDoErro(e)));
    };
    window.addEventListener(ABRIR_DRIVE, reabrir);
    void iniciar().catch((e) => {
      setErro(textoDoErro(e));
      setModo("aberto");
    });
    return () => {
      vivo = false;
      desligar();
      window.removeEventListener(ABRIR_DRIVE, reabrir);
    };
  }, [aoMudar]);

  useEffect(() => {
    if (!estado || !semNovidade(estado)) return;
    const timer = setTimeout(() => setModo("fechado"), FECHA_SOZINHO_MS);
    return () => clearTimeout(timer);
  }, [estado]);

  if (modo === "fechado") return null;
  const rodando = !!estado && emAndamento(estado.fase);
  const porcento = estado?.bytesTotal
    ? Math.min(100, Math.round((estado.bytes / estado.bytesTotal) * 100))
    : 0;

  if (modo === "segundo-plano")
    return (
      <div role="status" className="notice com-fechar">
        <span>
          {estado ? titulo(estado) : "Sincronizando"}
          {rodando && estado?.bytesTotal ? ` · ${porcento}%` : ""}
        </span>
        <button className="plain small" onClick={() => setModo("aberto")}>
          Ver
        </button>
      </div>
    );

  const tentarDeNovo = () => {
    setErro("");
    void baixarDrive()
      .then((s) => setEstado({ ...s.estado }))
      .catch((e) => setErro(textoDoErro(e)));
  };

  return (
    <div className="sheet-backdrop sheet-topo">
      <div
        className="sheet sheet-estreita"
        role="dialog"
        aria-modal="true"
        aria-labelledby="drive-titulo"
      >
        <div className="sheet-head">
          <h2 id="drive-titulo">
            {estado ? titulo(estado) : "Verificando sincronização do Drive…"}
          </h2>
        </div>
        <div className="sheet-body" aria-live="polite">
          {estado?.bytesTotal && rodando ? (
            <>
              <progress value={estado.bytes} max={estado.bytesTotal} />
              <p>
                {estado.feitos} de {estado.total} arquivos ·{" "}
                {tamanhoLegivel(estado.bytes)} de{" "}
                {tamanhoLegivel(estado.bytesTotal)}
              </p>
              <p className="quebra">{estado.arquivo}</p>
            </>
          ) : rodando ? (
            <p>
              Comparando os arquivos. Você pode continuar usando o app em
              segundo plano.
            </p>
          ) : null}

          {estado?.fase === "concluido" && (
            <p>
              {semNovidade(estado)
                ? "Nenhum arquivo novo. Tudo em dia."
                : estado.operacao === "envio"
                  ? `${estado.resumo.enviados} arquivo(s) enviado(s), ${estado.resumo.removidos} movido(s) para _REMOVIDOS. Mantenha o Google Drive para Desktop aberto até ele terminar de subir.`
                  : `${estado.resumo.baixados} arquivo(s) baixado(s), ${estado.resumo.removidos} retirado(s) do estoque local.`}
            </p>
          )}
          {estado?.fase === "indisponivel" && (
            <p>
              Não consegui ler a pasta do Drive. Confira se o Google Drive para
              Desktop está aberto. O app segue com os arquivos deste computador.
            </p>
          )}
          {estado?.fase === "cancelado" && (
            <p>
              O que já foi copiado fica salvo; o restante vem na próxima vez.
            </p>
          )}

          {!!estado?.resumo.conflitos.length && !rodando && (
            <details>
              <summary>
                {estado.resumo.conflitos.length} arquivo(s) diferentes nos dois
                lados (uma das versões foi guardada)
              </summary>
              <pre>{estado.resumo.conflitos.join("\n")}</pre>
              <button
                className="plain"
                onClick={() =>
                  void openPath(pastaConflitos).catch((e) =>
                    setErro(textoDoErro(e)),
                  )
                }
              >
                Abrir versões guardadas
              </button>
            </details>
          )}
          {!!estado?.resumo.erros.length && (
            <details>
              <summary>
                {estado.resumo.erros.length} arquivo(s) com erro
              </summary>
              <pre>{estado.resumo.erros.join("\n")}</pre>
            </details>
          )}
          {(erro || estado?.fase === "erro") && (
            <div role="alert" className="notice error">
              <span>{erro || estado?.mensagem}</span>
            </div>
          )}

          <div className="actions">
            {rodando ? (
              <>
                <button
                  className="primary"
                  onClick={() => setModo("segundo-plano")}
                >
                  Continuar em segundo plano
                </button>
                <button
                  className="plain"
                  onClick={() =>
                    void cancelarDrive().catch((e) => setErro(textoDoErro(e)))
                  }
                >
                  Cancelar
                </button>
              </>
            ) : (
              <>
                <button className="primary" onClick={() => setModo("fechado")}>
                  Fechar
                </button>
                {estado && estado.fase !== "concluido" && (
                  <button className="plain" onClick={tentarDeNovo}>
                    Tentar de novo
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
