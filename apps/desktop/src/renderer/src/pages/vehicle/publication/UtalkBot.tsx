/**
 * Publicação › Bot do uTalk: prepara a prévia do bot do veículo (título, gatilho, etiqueta, fotos
 * numeradas, texto e frase do anúncio, tirados do DES.md), pede confirmação, cria o bot duplicando o
 * bot modelo e o liga no PRIMEIRO CONTATO. Mostra o progresso de cada etapa, se o bot já criado está
 * ligado e o link para abri-lo no uTalk. Quando o carro é vendido, "Remover do uTalk" tira o bot do
 * PRIMEIRO CONTATO e o apaga, depois de confirmar.
 */
import { useCallback, useEffect, useState } from "react";
import { textoDoErro } from "../../../app/components";
import { invoke } from "../../../lib/desktop-bridge";
import {
  criarBotUtalk,
  ligacaoBotUtalk,
  ligarBotUtalk,
  previaBotUtalk,
  previaRemocaoBotUtalk,
  registroBotUtalk,
  removerBotUtalk,
  urlDoBot,
  type LigacaoBotUtalk,
  type PreviaBotUtalk,
  type RegistroBotUtalk,
} from "../../../lib/utalk-bots";

/** Cartão do bot do uTalk na aba Publicação da ficha. */
export function UtalkBot({
  veiculoId,
  onBusy,
}: {
  veiculoId: number;
  onBusy: (ocupado: boolean) => void;
}) {
  const [registro, setRegistro] = useState<RegistroBotUtalk | null>(null);
  const [ligacao, setLigacao] = useState<LigacaoBotUtalk>(null);
  const [previa, setPrevia] = useState<PreviaBotUtalk | null>(null);
  const [remocao, setRemocao] = useState<{
    botId: string;
    titulo: string;
    ligado: boolean;
  } | null>(null);
  const [titulo, setTitulo] = useState("");
  const [gatilho, setGatilho] = useState("");
  const [etapa, setEtapa] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupadoLocal] = useState(false);

  /** Relê o registro local e, se houver bot, a situação dele no uTalk. */
  const recarregar = useCallback(async () => {
    const r = await registroBotUtalk(veiculoId);
    setRegistro(r);
    setLigacao(r ? await ligacaoBotUtalk(veiculoId) : null);
  }, [veiculoId]);

  useEffect(() => {
    let ativo = true;
    registroBotUtalk(veiculoId)
      .then(async (r) => {
        if (!ativo) return;
        setRegistro(r);
        if (!r) return;
        const l = await ligacaoBotUtalk(veiculoId);
        if (ativo) setLigacao(l);
      })
      .catch(() => {
        /* sem login ou sem rede: o cartão continua usável e mostra o erro ao agir */
      });
    return () => {
      ativo = false;
    };
  }, [veiculoId]);

  useEffect(
    () => window.soul.ouvir<string>("utalk-bot:progresso", (t) => setEtapa(t)),
    [],
  );

  async function rodar(fn: () => Promise<void>) {
    setOcupadoLocal(true);
    onBusy(true);
    setErro("");
    try {
      await fn();
    } catch (e) {
      setEtapa("");
      setErro(textoDoErro(e));
    } finally {
      setOcupadoLocal(false);
      onBusy(false);
    }
  }

  const preparar = (nomes = {}) =>
    rodar(async () => {
      setEtapa("Lendo o bot modelo e o PRIMEIRO CONTATO no uTalk…");
      const p = await previaBotUtalk(veiculoId, nomes);
      setPrevia(p);
      setTitulo(p.titulo);
      setGatilho(p.gatilho);
      setEtapa("");
    });

  const criar = () =>
    rodar(async () => {
      try {
        const r = await criarBotUtalk(veiculoId, { titulo, gatilho });
        setPrevia(null);
        setEtapa(`Bot "${r.titulo}" criado e ligado no PRIMEIRO CONTATO.`);
      } finally {
        // O bot pode ter sido criado mesmo se a ligação falhou: o cartão mostra o que ficou.
        await recarregar().catch(() => undefined);
      }
    });

  const ligar = () =>
    rodar(async () => {
      await ligarBotUtalk(veiculoId);
      await recarregar();
    });

  const prepararRemocao = () =>
    rodar(async () => {
      setPrevia(null);
      setEtapa("Procurando o bot deste carro no uTalk…");
      const r = await previaRemocaoBotUtalk(veiculoId);
      setEtapa("");
      if (!r) {
        await recarregar();
        throw new Error("Este carro não tem bot no uTalk.");
      }
      setRemocao(r);
    });

  const remover = () =>
    rodar(async () => {
      if (!remocao) return;
      try {
        const r = await removerBotUtalk(veiculoId, remocao.botId);
        setRemocao(null);
        setEtapa(`Bot "${r.titulo}" removido do uTalk.`);
      } finally {
        await recarregar().catch(() => undefined);
      }
    });

  const mudouNome =
    !!previa && (titulo !== previa.titulo || gatilho !== previa.gatilho);
  const apagado = ligacao?.existe === false;

  return (
    <section className="panel">
      <div className="actions">
        <h3>Bot do uTalk</h3>
        {registro && !apagado && (
          <button
            onClick={() =>
              invoke("open_url", { url: urlDoBot(registro.bot_id) }).catch(
                (e) => setErro(textoDoErro(e)),
              )
            }
          >
            Abrir no uTalk
          </button>
        )}
        {registro && ligacao?.existe && !ligacao.ligado && (
          <button className="primary" disabled={ocupado} onClick={ligar}>
            Ligar no PRIMEIRO CONTATO
          </button>
        )}
        {!previa && !remocao && (
          <button disabled={ocupado} onClick={prepararRemocao}>
            Remover do uTalk (vendido)
          </button>
        )}
        {!previa && !remocao && (
          <button
            className={registro && !apagado ? "" : "primary"}
            disabled={ocupado}
            onClick={() => preparar()}
          >
            {registro && !apagado ? "Criar outro bot" : "Preparar bot no uTalk"}
          </button>
        )}
      </div>
      <p>
        Duplica o bot modelo (Configurações › Conexões) trocando o título, o
        gatilho, a etiqueta do carro, as fotos numeradas e o texto do carro, e
        liga o bot no PRIMEIRO CONTATO pela frase do anúncio. Usa o login da aba
        Atendimento.
      </p>
      {registro && (
        <p className={apagado ? "notice error" : "notice"}>
          {apagado ? "O bot foi apagado no uTalk: " : "Bot criado: "}
          <b>{registro.titulo}</b> · gatilho “{registro.gatilho}”
          {registro.criado_em ? ` · ${registro.criado_em}` : ""}
          {ligacao?.existe &&
            (ligacao.ligado
              ? " · ligado no PRIMEIRO CONTATO."
              : " · ainda não está ligado no PRIMEIRO CONTATO.")}
        </p>
      )}
      {ligacao && ligacao.pendencias.length > 0 && !ligacao.ligado && (
        <p className="notice error" role="alert">
          {ligacao.pendencias.join(" ")}
        </p>
      )}
      {previa && (
        <div>
          <div className="grid">
            <label>
              Título do bot
              <input
                value={titulo}
                disabled={ocupado}
                onChange={(e) => setTitulo(e.target.value)}
              />
            </label>
            <label>
              Gatilho e etiqueta do carro
              <input
                value={gatilho}
                disabled={ocupado}
                onChange={(e) => setGatilho(e.target.value)}
              />
            </label>
          </div>
          <p>
            Etiqueta “{gatilho}”:{" "}
            {previa.etiquetaExiste && !mudouNome
              ? "já existe e será reaproveitada"
              : "será criada"}
            . {previa.fotos.length} foto(s): {previa.fotos.join(", ")}.
            {previa.fotosDeFora.length > 0 &&
              ` O uTalk aceita no máximo ${previa.fotos.length} fotos por bot; ficam de fora: ${previa.fotosDeFora.join(", ")}.`}
          </p>
          <p>
            Frase no PRIMEIRO CONTATO: <b>{previa.frase}</b>
          </p>
          <pre>{previa.texto || "(sem texto)"}</pre>
          {previa.pendencias.length > 0 && (
            <ul className="notice error" role="alert">
              {previa.pendencias.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          )}
          <div className="actions">
            {mudouNome ? (
              <button
                className="primary"
                disabled={ocupado}
                onClick={() => preparar({ titulo, gatilho })}
              >
                Conferir de novo
              </button>
            ) : (
              <button
                className="primary"
                disabled={ocupado || previa.pendencias.length > 0}
                onClick={criar}
              >
                Confirmar e criar no uTalk
              </button>
            )}
            <button
              className="plain"
              disabled={ocupado}
              onClick={() => setPrevia(null)}
            >
              Cancelar
            </button>
          </div>
        </div>
      )}
      {remocao && (
        <div className="notice error" role="alert">
          <p>
            Remover do uTalk o bot <b>{remocao.titulo}</b>?{" "}
            {remocao.ligado
              ? "Primeiro ele sai do PRIMEIRO CONTATO (a frase e o passo que o dispara) e depois o bot é apagado."
              : "Ele não está no PRIMEIRO CONTATO; só o bot será apagado."}{" "}
            Não dá para desfazer. A etiqueta e as fotos ficam no uTalk.
          </p>
          <div className="actions">
            <button className="primary" disabled={ocupado} onClick={remover}>
              Confirmar e remover
            </button>
            <button
              className="plain"
              disabled={ocupado}
              onClick={() => setRemocao(null)}
            >
              Cancelar
            </button>
          </div>
        </div>
      )}
      {etapa && (
        <p role="status" className="notice">
          {etapa}
        </p>
      )}
      {erro && (
        <p role="alert" className="notice error">
          {erro}
        </p>
      )}
    </section>
  );
}
