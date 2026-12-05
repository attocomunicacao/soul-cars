/**
 * Aba Criativos: hospeda o editor de criativos (iframe em public/creative-editor) e
 * exporta as artes PNG para a pasta CRIATIVO do veículo. Para o Carrossel, pede ao motor
 * as peças do estúdio (fotos 1, 2 e 4) e repassa o andamento ao editor. Para os Stories
 * (Disponível e Vendido), informa as fotos da pasta e manda as originais que o editor pedir.
 */
import { textoDoErro } from "../../../app/components";
import { useEffect, useRef, useState } from "react";
import { atualizarVeiculo, type Veiculo } from "../../../lib/database";
import {
  carregarFotos,
  carregarFotosVitrine,
  carregarFotosStories,
  listarFotosStories,
  importarFotosPadrao,
  salvarCriativo,
  salvarFoto,
  localizarFotosVitrine,
  prepararCarrossel,
  resumoDoCarrossel,
  FOTOS_VITRINE,
  ehSlot,
} from "../../../lib/vehicle-files";
import { lerAjustes } from "../../../lib/creative-settings";
import {
  fuelLabel,
  formatNumber,
  shortGearbox,
} from "../../../lib/description-generator";
import { gravarNaPasta } from "../../../lib/production-status";

export function Creatives({
  veiculo: v,
  onChange,
  onBack,
}: {
  veiculo: Veiculo;
  onChange: (v: Veiculo) => void;
  onBack: () => void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const atual = useRef(v);
  atual.current = v;
  const [aviso, setAviso] = useState("");
  const post = (data: unknown) =>
    frame.current?.contentWindow?.postMessage(
      data,
      location.protocol === "file:" ? "*" : location.origin,
    );
  /** Gera no motor as peças do estúdio das fotos 1, 2 e 4 (uma por vez; a já pronta volta
   *  na hora) e manda o resultado ao editor. Com `numero`, refaz só aquela peça. Em erro,
   *  avisa o editor para destravar quem espera (o Baixar). */
  async function vitrine(pedido: { numero?: unknown; refazer?: unknown } = {}) {
    post({ type: "soul:vitrine-cropping", active: true });
    try {
      const pasta = v.pasta;
      if (!pasta) throw new Error("Vincule a pasta do veículo.");
      const numero = FOTOS_VITRINE.find((n) => n === pedido.numero);
      if (pedido.numero !== undefined && numero === undefined)
        throw new Error("Foto do carrossel inválida.");
      const temRecorte = async () =>
        (await localizarFotosVitrine(pasta)).fotos.some(
          (f) => f.numero === 1 && f.recorte,
        );
      const recorteAntes = await temRecorte();
      const pecas = await prepararCarrossel(
        pasta,
        (texto) => post({ type: "soul:vitrine-progress", texto }),
        { numero, refazer: pedido.refazer === true },
      );
      post({
        type: "soul:vitrine-photos",
        photos: await carregarFotosVitrine(pasta),
      });
      // O estúdio grava o recorte revisado da foto 1 quando ainda não havia um: o Tráfego
      // Pago passa a usá-lo no lugar da foto com fundo.
      if (!recorteAntes && (await temRecorte())) {
        await importarFotosPadrao(v.id, pasta);
        post({
          type: "soul:photos",
          photos: await carregarFotos(v.id, ["main"]),
          ajustes: lerAjustes(atual.current.ajustes).ajustes,
        });
      }
      setAviso(resumoDoCarrossel(pecas));
    } catch (e) {
      post({ type: "soul:vitrine-error", message: textoDoErro(e) });
      throw e;
    } finally {
      post({ type: "soul:vitrine-cropping", active: false });
    }
  }
  /** Manda ao editor os números das fotos originais da pasta (lista vazia sem pasta). */
  async function listaDosStories() {
    post({
      type: "soul:story-list",
      numeros: v.pasta ? (await listarFotosStories(v.pasta)).numeros : [],
    });
  }
  async function receber(event: MessageEvent) {
    if (
      event.source !== frame.current?.contentWindow ||
      (location.protocol !== "file:" && event.origin !== location.origin)
    )
      return;
    const data = event.data;
    try {
      switch (data?.type) {
        case "soul:ready": {
          post({ type: "soul:theme", theme: "light" });
          post({
            type: "soul:vehicle",
            revision: 1,
            fields: {
              titulo: [v.nome, v.ano].filter(Boolean).join(" "),
              subtitulo: v.versao || "",
              "terceiro-titulo": shortGearbox(v.cambio || ""),
              valor: v.preco == null ? "" : formatNumber(v.preco),
              ano: v.ano || "",
              km: v.km == null ? "" : formatNumber(v.km),
              fuel: fuelLabel(v.combustivel || ""),
              cor: v.cor || "",
            },
          });
          if (v.pasta) await importarFotosPadrao(v.id, v.pasta);
          const ajustesLidos = lerAjustes(v.ajustes);
          post({
            type: "soul:photos",
            photos: await carregarFotos(v.id),
            ajustes: ajustesLidos.ajustes,
          });
          if (ajustesLidos.corrompido)
            setAviso(
              "Os ajustes salvos deste veículo estavam corrompidos e foram ignorados. Ajuste de novo e eles serão regravados.",
            );
          if (v.pasta)
            post({
              type: "soul:vitrine-photos",
              photos: await carregarFotosVitrine(v.pasta),
            });
          // Stories: o editor pede as fotos que escolheu depois de saber quais existem.
          await listaDosStories();
          break;
        }
        case "soul:story-refresh":
          // Botão "Atualizar criativo": a pasta é lida de novo (fotos renomeadas ou trocadas).
          await listaDosStories();
          setAviso("Stories atualizados com as fotos da pasta.");
          break;
        case "soul:ajustes": {
          const ajustes = JSON.stringify(data.ajustes);
          await atualizarVeiculo(v.id, { ajustes });
          onChange({ ...atual.current, ajustes });
          break;
        }
        case "soul:back":
          onBack();
          break;
        case "soul:photo":
          if (!(data.file instanceof File) || !ehSlot(data.slot))
            throw new Error("Foto inválida.");
          await salvarFoto(v.id, data.slot, data.file);
          break;
        case "soul:story-request": {
          const numeros: unknown = data.numeros;
          if (
            !Array.isArray(numeros) ||
            numeros.length > 3 ||
            !numeros.every((n) => Number.isInteger(n) && n > 0 && n < 100)
          )
            throw new Error("Foto dos Stories inválida.");
          if (!v.pasta)
            throw new Error(
              "Vincule a pasta do veículo para usar as fotos nos Stories.",
            );
          post({
            type: "soul:story-photos",
            ...(await carregarFotosStories(v.pasta, numeros as number[])),
          });
          break;
        }
        case "soul:vitrine-crop":
          await vitrine({ numero: data.numero, refazer: data.refazer });
          break;
        case "soul:vitrine-photo": {
          if (
            !v.pasta ||
            !FOTOS_VITRINE.includes(data.numero) ||
            !(data.file instanceof File) ||
            data.file.type !== "image/png"
          )
            throw new Error("Foto do carrossel inválida.");
          const { pastaFotos } = await localizarFotosVitrine(v.pasta);
          await gravarNaPasta(
            pastaFotos,
            `${data.numero}_sem_fundo.png`,
            data.file,
          );
          break;
        }
        case "soul:export": {
          if (!(data.blob instanceof Blob))
            throw new Error("Exportação inválida.");
          const caminho = await salvarCriativo(
            [v.nome, v.ano].filter(Boolean).join(" "),
            data.name,
            data.blob,
            v.pasta,
          );
          post({
            type: "soul:export-result",
            ok: true,
            message: `Salvo em ${caminho}`,
          });
          setAviso(`Salvo em ${caminho}`);
          if (v.status === "rascunho") {
            await atualizarVeiculo(v.id, { status: "criativos" });
            onChange({ ...atual.current, status: "criativos" });
          }
          break;
        }
      }
    } catch (e) {
      setAviso(textoDoErro(e));
      // O editor espera a resposta do pedido: sem ela, a faixa ficaria carregando.
      if (data?.type === "soul:story-request")
        post({
          type: "soul:story-photos",
          photos: [],
          faltam: Array.isArray(data.numeros)
            ? data.numeros.filter((n: unknown) => Number.isInteger(n))
            : [],
        });
      if (data?.type === "soul:export")
        post({
          type: "soul:export-result",
          ok: false,
          message: textoDoErro(e),
        });
    }
  }
  // O ouvinte é registrado uma vez e chama sempre a versão mais recente de `receber`,
  // que enxerga o veículo e as funções atuais. O tratamento de erro está dentro dela.
  const ultimoReceber = useRef(receber);
  ultimoReceber.current = receber;
  useEffect(() => {
    const aoReceber = (event: MessageEvent) =>
      void ultimoReceber.current(event);
    window.addEventListener("message", aoReceber);
    return () => window.removeEventListener("message", aoReceber);
  }, []);
  return (
    <div className="editor">
      <div className="actions">
        <p role="status">
          {aviso ||
            "Ajustes e fotos são salvos automaticamente. Exporte para CRIATIVO."}
        </p>
      </div>
      <iframe
        ref={frame}
        src="./creative-editor/index.html?integrated=1&app=1&theme=light"
        title="Editor de criativos SOUL Cars"
      />
    </div>
  );
}
