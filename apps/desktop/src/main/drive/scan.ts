/**
 * Leitura assíncrona de uma árvore ESTOQUE (local ou no Drive) e pareamento das pastas.
 *
 * Tudo com `fs.promises`: ler o Drive pode ser lento e não pode travar a janela.
 * Sem `electron`.
 */
import fs from "node:fs";
import path from "node:path";
import {
  arquivoSincronizavel,
  pastaSincronizavel,
  type Assinatura,
} from "../../shared/drive-sync-plan";

export type ArquivoVisto = Assinatura & {
  /** Caminho relativo à raiz, com `/`. */
  rel: string;
  caminho: string;
};

export type Arvore = {
  /** Chave: caminho relativo em minúsculas. */
  arquivos: Map<string, ArquivoVisto>;
  /** Pastas do primeiro nível (nomes reais). */
  pastas: string[];
  /** Pastas do primeiro nível (minúsculas) que não puderam ser lidas por inteiro. */
  incompletas: Set<string>;
};

/** Pastas do primeiro nível lidas ao mesmo tempo. */
const SIMULTANEAS = 4;

/** Roda `fn` sobre os itens com no máximo `limite` ao mesmo tempo. */
export async function emParalelo<T>(
  itens: T[],
  limite: number,
  fn: (item: T) => Promise<void>,
) {
  let proximo = 0;
  const trabalhador = async () => {
    while (proximo < itens.length) await fn(itens[proximo++]!);
  };
  await Promise.all(
    Array.from({ length: Math.min(limite, itens.length) }, trabalhador),
  );
}

export const assinaturaDe = async (
  caminho: string,
): Promise<Assinatura | undefined> => {
  try {
    const st = await fs.promises.stat(caminho);
    return st.isFile()
      ? { tamanho: st.size, mtime: Math.trunc(st.mtimeMs) }
      : undefined;
  } catch (erro) {
    if ((erro as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw erro;
  }
};

/**
 * Lê a árvore. Falha se a raiz não puder ser lida (Drive desconectado); uma subpasta com erro
 * só marca a pasta do veículo como incompleta.
 */
export async function lerArvore(
  raiz: string,
  sinal?: AbortSignal,
): Promise<Arvore> {
  const arvore: Arvore = {
    arquivos: new Map(),
    pastas: [],
    incompletas: new Set(),
  };
  const anotar = async (caminho: string, rel: string, topo: string) => {
    try {
      const a = await assinaturaDe(caminho);
      if (a) arvore.arquivos.set(rel.toLowerCase(), { ...a, rel, caminho });
    } catch {
      arvore.incompletas.add(topo.toLowerCase());
    }
  };
  const descer = async (dir: string, rel: string, topo: string) => {
    sinal?.throwIfAborted();
    let entradas: fs.Dirent[];
    try {
      entradas = await fs.promises.readdir(dir, { withFileTypes: true });
    } catch {
      arvore.incompletas.add(topo.toLowerCase());
      return;
    }
    for (const e of entradas) {
      const caminho = path.join(dir, e.name);
      const filho = `${rel}/${e.name}`;
      if (e.isDirectory()) {
        if (pastaSincronizavel(e.name)) await descer(caminho, filho, topo);
      } else if (e.isFile() && arquivoSincronizavel(e.name))
        await anotar(caminho, filho, topo);
    }
  };

  const topo = await fs.promises.readdir(raiz, { withFileTypes: true });
  for (const e of topo)
    if (e.isFile() && arquivoSincronizavel(e.name))
      await anotar(path.join(raiz, e.name), e.name, "");
  arvore.pastas = topo
    .filter((e) => e.isDirectory() && pastaSincronizavel(e.name))
    .map((e) => e.name);
  await emParalelo(arvore.pastas, SIMULTANEAS, (nome) =>
    descer(path.join(raiz, nome), nome, nome),
  );
  return arvore;
}

const idBndv = (nome: string) => /^(\d+)_/.exec(nome)?.[1] ?? null;

/**
 * Pareia as pastas do Drive com as locais: pelo nome e, se não houver, pelo ID do BNDV
 * (o nome pode diferir entre computadores). Devolve nome no Drive (minúsculas) → nome local.
 */
export function parearPastas(
  remotas: string[],
  locais: string[],
): Map<string, string> {
  const porNome = new Map(locais.map((n) => [n.toLowerCase(), n]));
  const nomesRemotos = new Set(remotas.map((n) => n.toLowerCase()));
  const livres = new Map<string, string | null>();
  for (const local of locais) {
    const id = idBndv(local);
    if (!id || nomesRemotos.has(local.toLowerCase())) continue;
    livres.set(id, livres.has(id) ? null : local); // ID repetido: não adivinhar
  }
  const mapa = new Map<string, string>();
  for (const remota of remotas) {
    const chave = remota.toLowerCase();
    const id = idBndv(remota);
    const local = porNome.get(chave) ?? (id ? livres.get(id) : null);
    mapa.set(chave, local ?? remota);
    if (id) livres.delete(id);
  }
  return mapa;
}

/** Troca o primeiro trecho do caminho relativo segundo o mapa de pastas. */
export function traduzirRel(rel: string, mapa: Map<string, string>): string {
  const corte = rel.indexOf("/");
  if (corte < 0) return rel;
  const topo = rel.slice(0, corte);
  return (mapa.get(topo.toLowerCase()) ?? topo) + rel.slice(corte);
}
