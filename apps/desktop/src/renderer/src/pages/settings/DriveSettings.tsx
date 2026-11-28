/**
 * Configuração do Google Drive como canal de download e distribuição.
 *
 * Vincula a pasta (pelo link ou pelo seletor), dispara a verificação e, no computador
 * distribuidor, envia as alterações depois de mostrar a prévia e pedir confirmação.
 * O app sempre trabalha no ESTOQUE local.
 */
import { useCallback, useEffect, useState } from "react";
import { extrairIdPastaDrive } from "../../../../shared/drive-link";
import type { PastaEnvio } from "../../../../shared/drive-state";
import { textoDoErro } from "../../app/components";
import { invoke, open } from "../../lib/desktop-bridge";
import {
  abrirPopupDrive,
  baixarDrive,
  definirDistribuidor,
  desvincularDrive,
  enviarAoDrive,
  planejarEnvio,
  situacaoDrive,
  tamanhoLegivel,
  vincularDrive,
  type SituacaoDrive,
} from "../../lib/drive-client";

type Deteccao =
  | { situacao: "link-invalido" }
  | { situacao: "encontrada"; caminho: string }
  | { situacao: "ambigua"; candidatos: string[] }
  | { situacao: "drive-nao-encontrado" }
  | { situacao: "pasta-nao-adicionada" };

const AVISOS: Record<Exclude<Deteccao["situacao"], "encontrada">, string> = {
  "link-invalido": "Esse link não parece ser de uma pasta do Google Drive.",
  "drive-nao-encontrado":
    "Não achei o Google Drive para Desktop neste computador. Instale e entre com a sua conta; depois tente de novo.",
  "pasta-nao-adicionada":
    "O Drive está instalado, mas a pasta ainda não está neste computador. Abra o link no navegador, escolha “Organizar › Adicionar atalho ao Meu Drive” e tente de novo.",
  ambigua: "Achei mais de uma pasta. Escolha a pasta ESTOQUE manualmente.",
};

const contagem = (p: PastaEnvio) =>
  [
    p.novo && `${p.novo} novo(s)`,
    p.alterado && `${p.alterado} alterado(s)`,
    p.removido && `${p.removido} removido(s)`,
    p.conflito && `${p.conflito} em conflito`,
  ]
    .filter(Boolean)
    .join(", ");

/** Prévia do envio: o usuário escolhe as pastas e confirma. */
function PreviaEnvio({
  pastas,
  ocupado,
  enviar,
  cancelar,
}: {
  pastas: PastaEnvio[];
  ocupado: boolean;
  enviar: (marcadas: string[], removidos: boolean, conflitos: boolean) => void;
  cancelar: () => void;
}) {
  const [marcadas, setMarcadas] = useState(
    () => new Set(pastas.map((p) => p.pasta)),
  );
  const [removidos, setRemovidos] = useState(false);
  const [conflitos, setConflitos] = useState(false);
  const escolhidas = pastas.filter((p) => marcadas.has(p.pasta));
  const soma = (campo: "novo" | "alterado" | "removido" | "conflito") =>
    escolhidas.reduce((s, p) => s + p[campo], 0);
  const total =
    soma("novo") +
    soma("alterado") +
    (removidos ? soma("removido") : 0) +
    (conflitos ? soma("conflito") : 0);

  const alternar = (pasta: string) =>
    setMarcadas((atual) => {
      const novo = new Set(atual);
      if (!novo.delete(pasta)) novo.add(pasta);
      return novo;
    });

  if (!pastas.length)
    return (
      <div role="status" className="notice com-fechar">
        <span>Nada para enviar: o Drive já está em dia.</span>
        <button className="plain small" onClick={cancelar}>
          Fechar
        </button>
      </div>
    );

  return (
    <div>
      <div className="actions">
        <button
          className="plain small"
          onClick={() => setMarcadas(new Set(pastas.map((p) => p.pasta)))}
        >
          Marcar todas
        </button>
        <button className="plain small" onClick={() => setMarcadas(new Set())}>
          Desmarcar todas
        </button>
      </div>
      <ul className="lista-envio">
        {pastas.map((p) => (
          <li key={p.pasta}>
            <label className="linha-marcar">
              <input
                type="checkbox"
                checked={marcadas.has(p.pasta)}
                onChange={() => alternar(p.pasta)}
              />
              <span>
                <strong>{p.pasta || "Arquivos na raiz"}</strong> — {contagem(p)}{" "}
                ({tamanhoLegivel(p.bytes)})
              </span>
            </label>
          </li>
        ))}
      </ul>
      <label className="linha-marcar">
        <input
          type="checkbox"
          checked={removidos}
          onChange={(e) => setRemovidos(e.target.checked)}
        />
        <span>
          Retirar do Drive o que apaguei aqui ({soma("removido")}). Vai para a
          pasta _REMOVIDOS.
        </span>
      </label>
      <label className="linha-marcar">
        <input
          type="checkbox"
          checked={conflitos}
          onChange={(e) => setConflitos(e.target.checked)}
        />
        <span>
          Substituir no Drive os arquivos em conflito ({soma("conflito")}). A
          versão antiga vai para _REMOVIDOS.
        </span>
      </label>
      <div className="actions">
        <button
          className="primary"
          disabled={ocupado || !total}
          onClick={() => enviar([...marcadas], removidos, conflitos)}
        >
          Confirmar envio de {total} arquivo(s)
        </button>
        <button className="plain" onClick={cancelar}>
          Cancelar
        </button>
      </div>
    </div>
  );
}

/** Seção de Configurações: vincular, verificar e distribuir o ESTOQUE pelo Google Drive. */
export function DriveSettings() {
  const [drive, setDrive] = useState<SituacaoDrive | null>(null);
  const [link, setLink] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState("");
  const [previa, setPrevia] = useState<PastaEnvio[] | null>(null);

  /** Roda uma ação mostrando o erro de operação ao usuário. */
  const executar = useCallback(async (fn: () => Promise<void>) => {
    setOcupado(true);
    setAviso("");
    try {
      await fn();
    } catch (e) {
      setAviso(textoDoErro(e));
    } finally {
      setOcupado(false);
    }
  }, []);

  useEffect(() => {
    void executar(async () => setDrive(await situacaoDrive()));
  }, [executar]);

  /** Vincula e já começa o primeiro download. */
  const vincular = async (pasta: string) => {
    setPrevia(null);
    await vincularDrive(pasta);
    setDrive(await baixarDrive());
    abrirPopupDrive();
  };

  const procurar = () =>
    executar(async () => {
      const r = await invoke<Deteccao>("estoque_drive_detectar", { link });
      if (r.situacao === "encontrada") await vincular(r.caminho);
      else setAviso(AVISOS[r.situacao]);
    });

  const escolherManual = () =>
    executar(async () => {
      const p = await open({
        directory: true,
        title: "Selecione a pasta ESTOQUE do Drive",
      });
      if (typeof p === "string") await vincular(p);
    });

  const verificar = (restaurar: boolean) =>
    executar(async () => {
      setDrive(await baixarDrive(restaurar));
      abrirPopupDrive();
    });

  return (
    <section>
      <h3>Google Drive</h3>
      <p>
        O Drive serve só para baixar e distribuir os arquivos: o app trabalha no
        estoque deste computador. É preciso ter o Google Drive para Desktop
        instalado.
      </p>
      <div className="campo-com-botao">
        <label>
          Link da pasta
          <input
            value={link}
            placeholder="https://drive.google.com/drive/folders/…"
            onChange={(e) => setLink(e.target.value)}
          />
        </label>
        <button
          disabled={ocupado || !extrairIdPastaDrive(link)}
          onClick={procurar}
        >
          Procurar e vincular
        </button>
      </div>
      <div className="actions" style={{ marginTop: 14 }}>
        <button className="plain" disabled={ocupado} onClick={escolherManual}>
          Escolher a pasta manualmente…
        </button>
        {drive?.pasta && (
          <>
            <button
              className="plain"
              disabled={ocupado}
              onClick={() => void verificar(false)}
            >
              Verificar sincronização agora
            </button>
            <button
              className="plain"
              disabled={ocupado}
              title="Traz de volta também o que foi apagado neste computador"
              onClick={() => void verificar(true)}
            >
              Baixar tudo novamente
            </button>
            <button
              className="plain"
              disabled={ocupado}
              onClick={() =>
                void executar(async () => {
                  setPrevia(null);
                  setDrive(await desvincularDrive());
                })
              }
            >
              Desvincular
            </button>
          </>
        )}
      </div>
      <p>
        <strong>Pasta do Drive:</strong> {drive?.pasta || "nenhuma"}
      </p>

      {drive?.pasta && (
        <>
          <label className="linha-marcar">
            <input
              type="checkbox"
              checked={drive.distribuidor}
              disabled={ocupado}
              onChange={(e) => {
                const ativo = e.target.checked;
                setPrevia(null);
                void executar(async () =>
                  setDrive(await definirDistribuidor(ativo)),
                );
              }}
            />
            <span>Este computador distribui o estoque</span>
          </label>
          <p>
            Marque só no computador que organiza os arquivos. Nos demais, dê
            apenas permissão de leitor na pasta do Drive.
          </p>
          {drive.distribuidor && !previa && (
            <button
              disabled={ocupado}
              onClick={() =>
                void executar(async () => setPrevia(await planejarEnvio()))
              }
            >
              {ocupado ? "Aguarde…" : "Enviar alterações ao Drive…"}
            </button>
          )}
          {drive.distribuidor && previa && (
            <PreviaEnvio
              pastas={previa}
              ocupado={ocupado}
              cancelar={() => setPrevia(null)}
              enviar={(pastas, removidos, conflitos) =>
                void executar(async () => {
                  setDrive(
                    await enviarAoDrive({ pastas, removidos, conflitos }),
                  );
                  setPrevia(null);
                  abrirPopupDrive();
                })
              }
            />
          )}
        </>
      )}

      {aviso && (
        <div role="alert" className="notice error">
          <span>{aviso}</span>
        </div>
      )}
    </section>
  );
}
