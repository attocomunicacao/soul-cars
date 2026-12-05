/**
 * Fotos do editor de criativos por veículo (slots main/left/center/right/original):
 * salvar, carregar, importar da pasta, escolher as fotos da vitrine, preparar as peças
 * do Carrossel no estúdio do motor e ler as fotos originais dos Stories.
 */
import { invoke, listen } from "./desktop-bridge";
import {
  gerarEstudio,
  statusProducao,
  type PecaDoEstudio,
} from "./production-status";

export type Slot = "main" | "left" | "center" | "right" | "original";
/** Todos os slots válidos (o main confere de novo; aqui a interface recusa antes de enviar). */
export const SLOTS: readonly Slot[] = [
  "main",
  "left",
  "center",
  "right",
  "original",
];
/** Diz se o valor vindo do editor (iframe) é um slot conhecido. */
export const ehSlot = (v: unknown): v is Slot =>
  typeof v === "string" && (SLOTS as readonly string[]).includes(v);
export type FotoSalva = { slot: Slot; mime: string; nome: string };

const enc = encodeURIComponent;

export async function salvarFoto(veiculo: number, slot: Slot, file: File) {
  await invoke("foto_salvar", new Uint8Array(await file.arrayBuffer()), {
    headers: {
      "x-veiculo": String(veiculo),
      "x-slot": slot,
      "x-mime": file.type,
      "x-nome": enc(file.name || "imagem colada"),
    },
  });
}

/** Fotos salvas do veículo, prontas para o editor (File preserva nome e tipo). */
export async function carregarFotos(
  veiculo: number,
  slots?: readonly Slot[],
): Promise<{ slot: Slot; file: File }[]> {
  const lista = await invoke<FotoSalva[]>("fotos_listar", { veiculo });
  return Promise.all(
    lista
      .filter((f) => !slots || slots.includes(f.slot))
      .map(async (f) => {
        const bytes = await invoke<ArrayBuffer>("foto_ler", {
          veiculo,
          slot: f.slot,
        });
        return {
          slot: f.slot,
          file: new File([bytes], f.nome, { type: f.mime }),
        };
      }),
  );
}

/** Importa as fotos numeradas na pasta do estoque: 1 (principal), 6 (traseira), 7 (interna). */
export const importarFotosPadrao = (veiculo: number, pasta: string) =>
  invoke<number>("fotos_importar_padrao", { veiculo, pasta });

export const contarFotos = async (veiculo: number) =>
  (await invoke<FotoSalva[]>("fotos_listar", { veiculo })).length;

export const FOTOS_VITRINE = [1, 2, 4] as const;
export type NumeroVitrine = (typeof FOTOS_VITRINE)[number];

/** As três peças usam recortes independentes da pasta, sem trocar a principal. */
export async function localizarFotosVitrine(pasta: string) {
  const status = await statusProducao(pasta);
  const pastaFotos =
    status.principal?.replace(/[\\/][^\\/]+$/, "") ?? `${pasta}\\FOTOS`;
  return {
    pastaFotos,
    fotos: FOTOS_VITRINE.map((numero) => {
      const original = status.fotos.find((nome) =>
        new RegExp(`^${numero}\\.(jpeg|jpg|webp|png)$`, "i").test(nome),
      );
      const recorte = status.fotos.find(
        (nome) => nome.toLowerCase() === `${numero}_sem_fundo.png`,
      );
      return {
        numero,
        origem: original ? `${pastaFotos}\\${original}` : null,
        recorte: recorte ? `${pastaFotos}\\${recorte}` : null,
      };
    }),
    /** Arquivos já gravados em FOTOS/ESTUDIO, em minúsculas. */
    estudio: new Set((status.estudio ?? []).map((n) => n.toLowerCase())),
  };
}

/** Peças do Carrossel que ainda não têm o PNG do estúdio em FOTOS/ESTUDIO. */
export async function faltamNoEstudio(pasta: string) {
  const { estudio } = await localizarFotosVitrine(pasta);
  return FOTOS_VITRINE.filter((n) => !estudio.has(`${n}.png`));
}

/**
 * Prepara as peças do Carrossel no motor (fotos 1, 2 e 4, uma por vez): recorte revisado,
 * carro nivelado, perspectiva, cor, cenário branco, sombra e profundidade. A peça já pronta e
 * sem mudança volta na hora. `aoAndar` recebe o andamento em texto ("Peça 2 de 3 · …").
 * Com `numero`, prepara só aquela foto; `refazer` ignora a peça já pronta.
 */
export async function prepararCarrossel(
  pasta: string,
  aoAndar: (texto: string) => void = () => {},
  opcoes: { numero?: NumeroVitrine; refazer?: boolean } = {},
): Promise<PecaDoEstudio[]> {
  const { fotos, pastaFotos } = await localizarFotosVitrine(pasta);
  const alvo = fotos.filter(
    (f) => opcoes.numero === undefined || f.numero === opcoes.numero,
  );
  const faltam = alvo.filter((f) => !f.origem).map((f) => f.numero);
  if (faltam.length)
    throw new Error(
      `Faltam na pasta FOTOS as fotos ${faltam.join(", ")} do Carrossel. Renomeie as fotos pela ordem do painel (1, 2, 3…) e tente de novo.`,
    );
  let etapa = "";
  const desligar = await listen<{ pct: number; texto: string }>(
    "engine:progresso",
    (ev) =>
      aoAndar(
        `${etapa} · ${ev.payload.texto || "processando"} (${ev.payload.pct}%)`,
      ),
  );
  try {
    const pecas: PecaDoEstudio[] = [];
    for (const [i, f] of alvo.entries()) {
      etapa = `Peça ${i + 1} de ${alvo.length} (foto ${f.numero})`;
      aoAndar(`${etapa}…`);
      pecas.push(await gerarEstudio(pastaFotos, f.numero, !!opcoes.refazer));
    }
    return pecas;
  } finally {
    desligar();
  }
}

/** Resumo do estúdio para mostrar ao usuário: quantas peças e os avisos de cada foto. */
export function resumoDoCarrossel(pecas: PecaDoEstudio[]) {
  const alertas = pecas.flatMap((p) => [
    ...(p.bloqueia
      ? [`Foto ${p.numero}: o recorte continuou suspeito; confira a peça.`]
      : []),
    ...p.avisos.map((a) => `Foto ${p.numero}: ${a}`),
  ]);
  const base =
    pecas.length === 1
      ? `Foto ${pecas[0].numero} refeita no estúdio.`
      : `Carrossel pronto no estúdio: ${pecas.length} de ${pecas.length} peças.`;
  return alertas.length ? `${base} ${alertas.join(" ")}` : base;
}

/** Peça do Carrossel carregada para o editor: o recorte (se houver) e a peça pronta do estúdio. */
export type FotoVitrine = {
  numero: NumeroVitrine;
  file?: File;
  estudio?: File;
  avisos: string[];
  bloqueia: boolean;
};

/** Lê um arquivo da pasta do veículo; null se ele não existir ou não abrir. */
async function lerSeExistir(pasta: string, caminho: string) {
  try {
    return await invoke<ArrayBuffer>("estoque_ler", { raiz: pasta, caminho });
  } catch {
    return null;
  }
}

/**
 * Peças do Carrossel já prontas na pasta: o recorte `<n>_sem_fundo.png` e a peça do estúdio
 * `FOTOS/ESTUDIO/<n>.png`, com os avisos do relatório `<n>.json`. Foto sem nenhum dos dois fica de fora.
 */
export async function carregarFotosVitrine(
  pasta: string,
): Promise<FotoVitrine[]> {
  const {
    fotos,
    pastaFotos,
    estudio: noEstudio,
  } = await localizarFotosVitrine(pasta);
  // Só lê o que existe: tentar abrir peça ainda não gerada enche o log de erros.
  const doEstudio = (nome: string) =>
    noEstudio.has(nome)
      ? lerSeExistir(pasta, `${pastaFotos}\\ESTUDIO\\${nome}`)
      : null;
  const lidas = await Promise.all(
    fotos.map(async (foto): Promise<FotoVitrine | null> => {
      const [recorte, estudio, relatorio] = await Promise.all([
        foto.recorte ? lerSeExistir(pasta, foto.recorte) : null,
        doEstudio(`${foto.numero}.png`),
        doEstudio(`${foto.numero}.json`),
      ]);
      if (!recorte && !estudio) return null;
      let avisos: string[] = [];
      let bloqueia = false;
      if (relatorio) {
        try {
          const dados = JSON.parse(new TextDecoder().decode(relatorio)) as {
            avisos?: unknown;
            bloqueia?: unknown;
          };
          if (Array.isArray(dados.avisos))
            avisos = dados.avisos.filter(
              (a): a is string => typeof a === "string",
            );
          bloqueia = dados.bloqueia === true;
        } catch {
          // relatório ilegível: a peça vale, sem avisos
        }
      }
      return {
        numero: foto.numero,
        file: recorte
          ? new File([recorte], `${foto.numero}_sem_fundo.png`, {
              type: "image/png",
            })
          : undefined,
        estudio: estudio
          ? new File([estudio], `${foto.numero}_estudio.png`, {
              type: "image/png",
            })
          : undefined,
        avisos,
        bloqueia,
      };
    }),
  );
  return lidas.filter((f): f is FotoVitrine => f !== null);
}

/** Nome de foto original numerada (`6.jpeg`, `12.png`…) → número; recortes e outros → null. */
export function numeroDaFoto(nome: string): number | null {
  const m = /^(\d{1,2})\.(jpe?g|png|webp)$/i.exec(nome);
  return m ? Number(m[1]) : null;
}

/** Números das fotos originais da pasta FOTOS, em ordem e sem repetir. */
export async function listarFotosStories(pasta: string) {
  const { fotos, principal } = await statusProducao(pasta);
  const numeros = [
    ...new Set(fotos.map(numeroDaFoto).filter((n): n is number => n !== null)),
  ].sort((a, b) => a - b);
  return {
    pastaFotos: principal?.replace(/[\\/][^\\/]+$/, "") ?? `${pasta}\\FOTOS`,
    numeros,
    nomes: fotos,
  };
}

/**
 * Lê as fotos originais pedidas pelos Stories (com o fundo da loja, sem recorte). Devolve as
 * encontradas como File e, em `faltam`, os números sem foto na pasta.
 */
export async function carregarFotosStories(
  pasta: string,
  numeros: readonly number[],
): Promise<{ photos: { numero: number; file: File }[]; faltam: number[] }> {
  const { pastaFotos, nomes } = await listarFotosStories(pasta);
  const lidas = await Promise.all(
    numeros.map(async (numero) => {
      const nome = nomes.find((n) => numeroDaFoto(n) === numero);
      const bytes = nome
        ? await lerSeExistir(pasta, `${pastaFotos}\\${nome}`)
        : null;
      if (!nome || !bytes) return { numero, file: null };
      const ext = nome.split(".").pop()!.toLowerCase();
      const type =
        ext === "png"
          ? "image/png"
          : ext === "webp"
            ? "image/webp"
            : "image/jpeg";
      return { numero, file: new File([bytes], nome, { type }) };
    }),
  );
  return {
    photos: lidas.flatMap((l) =>
      l.file ? [{ numero: l.numero, file: l.file }] : [],
    ),
    faltam: lidas.filter((l) => !l.file).map((l) => l.numero),
  };
}

export const apagarArquivosVeiculo = (veiculo: number) =>
  invoke("veiculo_apagar_arquivos", { veiculo });

/** destino: pasta do veículo no estoque (grava em <destino>\CRIATIVO); sem ela, Imagens\SOUL Cars\<pasta>. */
export async function salvarCriativo(
  pasta: string,
  nome: string,
  blob: Blob,
  destino?: string | null,
): Promise<string> {
  return invoke<string>(
    "criativo_salvar",
    new Uint8Array(await blob.arrayBuffer()),
    {
      headers: {
        "x-pasta": enc(pasta),
        "x-nome": enc(nome),
        "x-destino": enc(destino ?? ""),
      },
    },
  );
}
