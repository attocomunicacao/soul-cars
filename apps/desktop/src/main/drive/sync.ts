/**
 * Motor da sincronização com o Drive: download para o ESTOQUE local e envio do distribuidor.
 *
 * As regras estão em `shared/drive-sync-plan.ts`; aqui ficam a leitura das duas árvores, as
 * cópias, o registro da base (`drive_arquivos`) e o andamento. Nada é apagado: versões antigas
 * e removidas são movidas (`.sync-conflitos` aqui, `_REMOVIDOS` no Drive).
 * Sem `electron`: banco, pastas e eventos são injetados.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import {
  PASTA_REMOVIDOS,
  decidirDownload,
  decidirEnvio,
  type AcaoDownload,
  type Base,
  type TipoEnvio,
  type Versoes,
} from "../../shared/drive-sync-plan";
import {
  emAndamento,
  type EstadoDrive,
  type OpcoesEnvio,
  type PastaEnvio,
} from "../../shared/drive-state";
import { lerSidecar } from "../../shared/vehicle-sidecar";
import { copiarArquivo, mover } from "./copy";
import {
  assinaturaDe,
  emParalelo,
  lerArvore,
  parearPastas,
  traduzirRel,
  type ArquivoVisto,
  type Arvore,
} from "./scan";

export type DependenciasSync = {
  banco: () => DatabaseSync;
  /** Pasta ESTOQUE do Drive ("" = não vinculada). */
  pastaDrive: () => string;
  estoqueLocal: () => string;
  /** Onde ficam as versões guardadas neste computador. */
  pastaConflitos: () => string;
  /** ESTOQUE local da última sincronização: se mudar, a base deixa de valer. */
  raizAnterior: () => string;
  lembrarRaiz: (raiz: string) => void;
  emitir: (nome: string, carga: unknown) => void;
  /** Bytes livres no disco da pasta (injetável nos testes). */
  espacoLivre?: (pasta: string) => Promise<number>;
};

const SIMULTANEAS = 2;
const FOLGA_DISCO = 500 * 1024 * 1024;
const LEITURA = "estoque_leitura:v2:";

const espacoLivreReal = async (pasta: string) => {
  const s = await fs.promises.statfs(pasta);
  return s.bavail * s.bsize;
};

const carimbo = () => new Date().toISOString().replace(/[:.]/g, "-");
const mensagem = (e: unknown) => (e instanceof Error ? e.message : String(e));
const topoDe = (rel: string) =>
  rel.includes("/") ? rel.slice(0, rel.indexOf("/")) : "";

async function hash(caminho: string): Promise<string> {
  const h = crypto.createHash("sha256");
  for await (const pedaco of fs.createReadStream(caminho))
    h.update(pedaco as Buffer);
  return h.digest("hex");
}
const iguais = async (a: string, b: string) =>
  (await hash(a)) === (await hash(b));

async function dataDoSidecar(caminho: string): Promise<number> {
  const s = lerSidecar(await fs.promises.readFile(caminho, "utf8"));
  return s ? Date.parse(s.atualizadoEm) : 0;
}

// ------------------------------------------------------------- base
type LinhaBase = {
  chave: string;
  remoto_tamanho: number;
  remoto_mtime: number;
  local_tamanho: number;
  local_mtime: number;
  conflito: number;
};

function lerBase(db: DatabaseSync): Map<string, Base> {
  const linhas = db
    .prepare("SELECT * FROM drive_arquivos")
    .all() as unknown as LinhaBase[];
  return new Map(
    linhas.map((l) => [
      l.chave,
      {
        remoto: { tamanho: l.remoto_tamanho, mtime: l.remoto_mtime },
        local: { tamanho: l.local_tamanho, mtime: l.local_mtime },
        conflito: !!l.conflito,
      },
    ]),
  );
}

function gravarBase(db: DatabaseSync, chave: string, b: Base) {
  db.prepare(
    `INSERT OR REPLACE INTO drive_arquivos
       (chave, remoto_tamanho, remoto_mtime, local_tamanho, local_mtime, conflito)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(
    chave,
    b.remoto.tamanho,
    b.remoto.mtime,
    b.local.tamanho,
    b.local.mtime,
    b.conflito ? 1 : 0,
  );
}

const esquecerBase = (db: DatabaseSync, chave: string) =>
  db.prepare("DELETE FROM drive_arquivos WHERE chave = ?").run(chave);

/** Zera a base (ao vincular outra pasta): a próxima sincronização compara tudo de novo. */
export const limparBase = (db: DatabaseSync) =>
  db.exec("DELETE FROM drive_arquivos");

// ------------------------------------------------------------- comparação
type Item = Versoes & {
  /** Caminho relativo no Drive em minúsculas (chave da base). */
  chave: string;
  remoto?: ArquivoVisto | undefined;
  local?: ArquivoVisto | undefined;
  /** Caminho completo local e no Drive, existindo ou não. */
  caminhoLocal: string;
  caminhoDrive: string;
  /** A pasta do veículo foi lida sem erro em cada lado. */
  pastaNoDrive: boolean;
  pastaLocalCompleta: boolean;
};

/** Junta Drive, local e base arquivo por arquivo, pareando as pastas dos veículos. */
function comparar(
  drive: Arvore,
  local: Arvore,
  base: Map<string, Base>,
  raizDrive: string,
  raizLocal: string,
): Item[] {
  const paraLocal = parearPastas(drive.pastas, local.pastas);
  const paraDrive = new Map(
    [...paraLocal].map(([remota, nome]) => {
      const real = drive.pastas.find((p) => p.toLowerCase() === remota)!;
      return [nome.toLowerCase(), real] as const;
    }),
  );
  const pastasDrive = new Set(drive.pastas.map((p) => p.toLowerCase()));
  const locaisPorChave = new Map(
    [...local.arquivos.values()].map((a) => [
      traduzirRel(a.rel, paraDrive).toLowerCase(),
      a,
    ]),
  );
  const chaves = new Set([
    ...drive.arquivos.keys(),
    ...locaisPorChave.keys(),
    ...base.keys(),
  ]);
  return [...chaves].map((chave) => {
    const remoto = drive.arquivos.get(chave);
    const aqui = locaisPorChave.get(chave);
    const relDrive = remoto?.rel ?? traduzirRel(aqui?.rel ?? chave, paraDrive);
    const relLocal = aqui?.rel ?? traduzirRel(relDrive, paraLocal);
    const topo = topoDe(chave);
    return {
      chave,
      rel: relDrive,
      remoto,
      local: aqui,
      base: base.get(chave),
      caminhoLocal: aqui?.caminho ?? path.join(raizLocal, relLocal),
      caminhoDrive: remoto?.caminho ?? path.join(raizDrive, relDrive),
      pastaNoDrive:
        (!topo || pastasDrive.has(topo)) && !drive.incompletas.has(topo),
      pastaLocalCompleta: !local.incompletas.has(
        topoDe(relLocal).toLowerCase(),
      ),
    };
  });
}

export function criarSincronizacao(deps: DependenciasSync) {
  const novoEstado = (operacao: EstadoDrive["operacao"]): EstadoDrive => ({
    fase: "parado",
    operacao,
    feitos: 0,
    total: 0,
    bytes: 0,
    bytesTotal: 0,
    arquivo: "",
    mensagem: "",
    resumo: {
      baixados: 0,
      enviados: 0,
      removidos: 0,
      conflitos: [],
      erros: [],
    },
  });
  let estado = novoEstado("download");
  let controle: AbortController | null = null;
  let ultimoAviso = 0;

  const avisar = (forcar = true) => {
    if (!forcar && Date.now() - ultimoAviso < 250) return;
    ultimoAviso = Date.now();
    deps.emitir("drive:progresso", estado);
  };

  /** Lê o Drive e o ESTOQUE local e compara com a base. Drive ilegível lança erro. */
  async function levantar(sinal: AbortSignal) {
    const raizDrive = deps.pastaDrive();
    if (!raizDrive) throw new Error("Nenhuma pasta do Drive vinculada.");
    const raizLocal = deps.estoqueLocal();
    let drive: Arvore;
    try {
      drive = await lerArvore(raizDrive, sinal);
    } catch (e) {
      sinal.throwIfAborted();
      throw Object.assign(new Error(mensagem(e)), { indisponivel: true });
    }
    await fs.promises.mkdir(raizLocal, { recursive: true });
    const local = await lerArvore(raizLocal, sinal);
    const db = deps.banco();
    if (deps.raizAnterior() !== raizLocal) {
      limparBase(db);
      deps.lembrarRaiz(raizLocal);
    }
    return {
      raizDrive,
      raizLocal,
      itens: comparar(drive, local, lerBase(db), raizDrive, raizLocal),
    };
  }

  /** Executa uma operação por vez, traduzindo cancelamento e Drive ausente em estado. */
  async function operar(
    operacao: EstadoDrive["operacao"],
    fn: (sinal: AbortSignal) => Promise<void>,
  ): Promise<EstadoDrive> {
    if (controle) return estado;
    controle = new AbortController();
    const sinal = controle.signal;
    estado = { ...novoEstado(operacao), fase: "verificando" };
    avisar();
    try {
      await fn(sinal);
      sinal.throwIfAborted();
      estado.fase = "concluido";
    } catch (e) {
      if (sinal.aborted) estado.fase = "cancelado";
      else if ((e as { indisponivel?: boolean }).indisponivel) {
        estado.fase = "indisponivel";
        estado.mensagem = mensagem(e);
      } else {
        estado.fase = "erro";
        estado.mensagem = mensagem(e);
      }
    } finally {
      controle = null;
      estado.arquivo = "";
      avisar();
    }
    return estado;
  }

  /** Roda cada item com limite de cópias; um arquivo com erro não derruba os demais. */
  async function executar<T extends Item>(
    itens: T[],
    sinal: AbortSignal,
    fn: (item: T) => Promise<void>,
  ) {
    await emParalelo(itens, SIMULTANEAS, async (item) => {
      sinal.throwIfAborted();
      estado.arquivo = item.rel;
      try {
        await fn(item);
      } catch (e) {
        sinal.throwIfAborted();
        estado.resumo.erros.push(`${item.rel}: ${mensagem(e)}`);
      }
      estado.feitos++;
      avisar(false);
    });
  }

  const contar = (bytes: number) => {
    estado.bytes += bytes;
    avisar(false);
  };

  const COM_COPIA: AcaoDownload[] = ["baixar", "substituir", "adotar"];

  /** Traz do Drive o que é novo ou mudou. Nunca rejeita: o resultado está no estado. */
  function baixar(opcoes: { restaurar?: boolean } = {}) {
    return operar("download", async (sinal) => {
      const { raizLocal, itens } = await levantar(sinal);
      const db = deps.banco();
      const quando = carimbo();
      const guardados = path.join(deps.pastaConflitos(), quando);
      const alteradas = new Set<string>();
      const trabalho = itens
        // Sem ler a pasta local por inteiro, um arquivo existente pareceria novo.
        .filter((item) => item.pastaLocalCompleta)
        .map((item) => ({
          ...item,
          acao: decidirDownload(item, {
            pastaNoDrive: item.pastaNoDrive,
            restaurar: opcoes.restaurar ?? false,
          }),
        }))
        .filter((i) => i.acao !== "nada");

      estado.total = trabalho.length;
      estado.bytesTotal = trabalho
        .filter((i) => COM_COPIA.includes(i.acao))
        .reduce((s, i) => s + i.remoto!.tamanho, 0);
      if (estado.bytesTotal) {
        const livre = await (deps.espacoLivre ?? espacoLivreReal)(raizLocal);
        if (livre < estado.bytesTotal + FOLGA_DISCO)
          throw new Error(
            `Espaço insuficiente no disco: o download precisa de ${Math.ceil(
              (estado.bytesTotal + FOLGA_DISCO) / 1e9,
            )} GB livres.`,
          );
        estado.fase = "baixando";
      }
      avisar();

      const marcar = (caminho: string) => {
        const topo = topoDe(
          path.relative(raizLocal, caminho).split(path.sep).join("/"),
        );
        if (topo) alteradas.add(path.join(raizLocal, topo));
      };

      /** Anota que os dois lados estão em dia com o que há no disco agora. */
      const anotar = async (item: Item) =>
        gravarBase(db, item.chave, {
          remoto: item.remoto!,
          local: (await assinaturaDe(item.caminhoLocal))!,
          conflito: false,
        });

      const copiar = async (item: Item, guardarLocal: boolean) => {
        await copiarArquivo(item.caminhoDrive, item.caminhoLocal, {
          sinal,
          aoCopiar: contar,
          antesDePublicar: async () => {
            if (guardarLocal)
              await mover(
                item.caminhoLocal,
                path.join(guardados, "locais", item.rel),
              );
          },
        });
        await anotar(item);
        estado.resumo.baixados++;
        marcar(item.caminhoLocal);
        if (guardarLocal) estado.resumo.conflitos.push(item.rel);
      };

      try {
        await executar(trabalho, sinal, async (item) => {
          switch (item.acao) {
            case "baixar":
            case "substituir":
              return copiar(item, false);
            case "adotar":
              return copiar(item, true);
            case "comparar":
              if (await iguais(item.caminhoDrive, item.caminhoLocal))
                return anotar(item);
              return copiar(item, true);
            case "registrar":
              return anotar(item);
            case "conflito": {
              if (await iguais(item.caminhoDrive, item.caminhoLocal))
                return anotar(item);
              await copiarArquivo(
                item.caminhoDrive,
                path.join(guardados, "drive", item.rel),
                { sinal },
              );
              gravarBase(db, item.chave, {
                remoto: item.remoto!,
                local: item.base!.local,
                conflito: true,
              });
              estado.resumo.conflitos.push(item.rel);
              return;
            }
            case "sidecar": {
              const [noDrive, aqui] = await Promise.all([
                dataDoSidecar(item.caminhoDrive),
                dataDoSidecar(item.caminhoLocal),
              ]);
              if (noDrive > aqui) return copiar(item, false);
              // O local é mais novo: fica pendente de envio (base local = versão do Drive).
              gravarBase(db, item.chave, {
                remoto: item.remoto!,
                local: item.remoto!,
                conflito: false,
              });
              return;
            }
            case "remover":
              await mover(
                item.caminhoLocal,
                path.join(guardados, "removidos", item.rel),
              );
              esquecerBase(db, item.chave);
              estado.resumo.removidos++;
              marcar(item.caminhoLocal);
              return;
            case "esquecer":
              esquecerBase(db, item.chave);
          }
        });
      } finally {
        // Faz a leitura das pastas rever o que mudou (a data do arquivo é a do Drive).
        const apagar = db.prepare("DELETE FROM config WHERE chave = ?");
        for (const pasta of alteradas) apagar.run(`${LEITURA}${pasta}`);
      }
    });
  }

  type ItemEnvio = Item & { tipo: TipoEnvio };

  const pendentes = (itens: Item[]): ItemEnvio[] =>
    itens.flatMap((item) => {
      const tipo = decidirEnvio(item);
      // Falha de leitura local não é remoção.
      if (!tipo || (tipo === "removido" && !item.pastaLocalCompleta)) return [];
      if (!item.pastaNoDrive && item.remoto) return [];
      return [{ ...item, tipo }];
    });

  /** Prévia do envio, agrupada por pasta de veículo. Não grava nada no Drive. */
  async function planejarEnvio(): Promise<PastaEnvio[]> {
    if (controle) throw new Error("Aguarde a sincronização terminar.");
    controle = new AbortController();
    try {
      const { itens } = await levantar(controle.signal).catch((e) => {
        if ((e as { indisponivel?: boolean }).indisponivel)
          throw new Error(
            "Não consegui ler a pasta do Drive. Confira se o Google Drive para Desktop está aberto.",
          );
        throw e;
      });
      const grupos = new Map<string, PastaEnvio>();
      for (const item of pendentes(itens)) {
        const pasta = topoDe(item.rel);
        const g = grupos.get(pasta) ?? {
          pasta,
          bytes: 0,
          novo: 0,
          alterado: 0,
          conflito: 0,
          removido: 0,
        };
        g[item.tipo]++;
        g.bytes += item.local?.tamanho ?? 0;
        grupos.set(pasta, g);
      }
      return [...grupos.values()].sort((a, b) =>
        a.pasta.localeCompare(b.pasta),
      );
    } finally {
      controle = null;
    }
  }

  /** Envia o que foi confirmado. Remoções e conflitos só com a marcação explícita. */
  function enviar(opcoes: OpcoesEnvio) {
    return operar("envio", async (sinal) => {
      const { raizDrive, itens } = await levantar(sinal);
      const db = deps.banco();
      const escolhidas = new Set(opcoes.pastas);
      const antigos = path.join(raizDrive, PASTA_REMOVIDOS, carimbo());
      const trabalho = pendentes(itens).filter(
        (i) =>
          escolhidas.has(topoDe(i.rel)) &&
          (i.tipo !== "removido" || opcoes.removidos) &&
          (i.tipo !== "conflito" || opcoes.conflitos),
      );
      estado.fase = "enviando";
      estado.total = trabalho.length;
      estado.bytesTotal = trabalho.reduce(
        (s, i) => s + (i.local?.tamanho ?? 0),
        0,
      );
      avisar();

      await executar(trabalho, sinal, async (item) => {
        // O Drive pode ter mudado desde a leitura: nunca substituir o que não foi visto.
        const agora = await assinaturaDe(item.caminhoDrive);
        if (
          agora?.tamanho !== item.remoto?.tamanho ||
          agora?.mtime !== item.remoto?.mtime
        )
          throw new Error("Mudou no Drive agora há pouco; sincronize de novo.");
        if (item.tipo === "removido") {
          await mover(item.caminhoDrive, path.join(antigos, item.rel));
          esquecerBase(db, item.chave);
          estado.resumo.removidos++;
          return;
        }
        await copiarArquivo(item.caminhoLocal, item.caminhoDrive, {
          sinal,
          aoCopiar: contar,
          antesDePublicar: async () => {
            if (item.tipo === "conflito" && agora)
              await mover(item.caminhoDrive, path.join(antigos, item.rel));
          },
        });
        gravarBase(db, item.chave, {
          remoto: (await assinaturaDe(item.caminhoDrive))!,
          local: (await assinaturaDe(item.caminhoLocal))!,
          conflito: false,
        });
        estado.resumo.enviados++;
      });
    });
  }

  return {
    estado: () => estado,
    ocupado: () => !!controle || emAndamento(estado.fase),
    baixar,
    planejarEnvio,
    enviar,
    cancelar: () => controle?.abort(),
  };
}
