/**
 * Configurações › WhatsApp Business: liga o espelho das etiquetas QUENTE e FRIO do CRM
 * (um lead a cada 5 minutos), conecta a conta por QR code, roda um teste na hora e mostra
 * o andamento e os erros. Desligado por padrão. A automação fica no main (`whatsapp_*`).
 */
import { useCallback, useEffect, useState } from "react";
import { invoke } from "../../lib/desktop-bridge";

type Estado = {
  ligado: boolean;
  sessao: string;
  erro: string | null;
  pausado: boolean;
  espelhados: number;
  ultimo: { nome: string; etiqueta: string; em: string } | null;
};

const msg = (e: unknown): string =>
  String(e)
    .replace(/^Error:\s*/, "")
    .replace(/^Error invoking remote method '[^']+': (Error: )?/, "");

export function WhatsappSettings() {
  const [estado, setEstado] = useState<Estado | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const carregar = useCallback(async () => {
    try {
      setEstado(await invoke<Estado>("whatsapp_estado"));
    } catch (e) {
      setErro(msg(e));
    }
  }, []);

  useEffect(() => {
    void carregar();
    const t = setInterval(() => void carregar(), 15000);
    return () => clearInterval(t);
  }, [carregar]);

  async function agir(fn: () => Promise<unknown>) {
    setErro(null);
    setOcupado(true);
    try {
      await fn();
      await carregar();
    } catch (e) {
      setErro(msg(e));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div className="conexao">
      <div className="conexao-topo">
        <b>WhatsApp Business (etiquetas)</b>
        <span className={`pilula ${estado?.ligado ? "ok" : ""}`}>
          <i />
          {estado?.pausado
            ? "Pausado por erros"
            : estado?.ligado
              ? "Espelhando"
              : "Desligado"}
        </span>
      </div>
      <p className="hint">
        Copia as etiquetas QUENTE e FRIO do CRM para o WhatsApp Business, um
        lead a cada 5 minutos, usando o WhatsApp Web deste computador. Recurso
        não oficial: o WhatsApp pode mudar a página ou limitar a conta.
      </p>
      <div className="grid">
        <button
          className="plain"
          disabled={ocupado}
          onClick={() => void agir(() => invoke("whatsapp_conectar"))}
        >
          Conectar (QR code)
        </button>
        <button
          className="plain"
          disabled={ocupado}
          onClick={() => void agir(() => invoke("whatsapp_testar"))}
        >
          {ocupado ? "Testando…" : "Testar agora"}
        </button>
        <button
          className="primary"
          disabled={ocupado}
          onClick={() =>
            void agir(() =>
              invoke("whatsapp_ligar", { ligado: !estado?.ligado }),
            )
          }
        >
          {estado?.ligado ? "Desligar" : "Ligar"}
        </button>
      </div>
      {estado && (
        <p className="hint">
          Sessão: {estado.sessao === "logado" ? "conectada" : estado.sessao} ·
          Leads espelhados: {estado.espelhados}
          {estado.ultimo &&
            ` · Último: ${estado.ultimo.etiqueta} em ${new Date(estado.ultimo.em).toLocaleString("pt-BR")}`}
        </p>
      )}
      {(erro || estado?.erro) && (
        <p className="error" role="alert">
          {erro ?? estado?.erro}
        </p>
      )}
    </div>
  );
}
