/**
 * Regras da sincronização com o Google Drive: o que baixar e o que enviar.
 *
 * O app trabalha só com o ESTOQUE local; o Drive é canal de download e de distribuição.
 * A comparação usa três versões de cada arquivo: a do Drive, a local e a base (a última em comum,
 * guardada em `drive_arquivos`), para saber qual lado mudou. Regra pura, sem disco nem Electron.
 */
import { NOME_SIDECAR } from "./vehicle-sidecar";
import { ehTemporario } from "./intake-rules";

export type Assinatura = { tamanho: number; mtime: number };

export type Base = {
  remoto: Assinatura;
  local: Assinatura;
  /** Os dois lados mudaram: o local foi mantido e o Drive guardado à parte. */
  conflito: boolean;
};

export type Versoes = {
  /** Caminho relativo ao ESTOQUE, com `/`. */
  rel: string;
  remoto?: Assinatura | undefined;
  local?: Assinatura | undefined;
  base?: Base | undefined;
};

/** O Drive e sistemas FAT arredondam a data de modificação. */
const TOLERANCIA_MS = 2000;

/** Pasta criada no Drive para o que o distribuidor removeu ou substituiu. */
export const PASTA_REMOVIDOS = "_REMOVIDOS";

export function mudou(a: Assinatura, b: Assinatura): boolean {
  return a.tamanho !== b.tamanho || Math.abs(a.mtime - b.mtime) > TOLERANCIA_MS;
}

const nomeDe = (rel: string) => rel.slice(rel.lastIndexOf("/") + 1);
export const ehSidecar = (rel: string) => nomeDe(rel) === NOME_SIDECAR;
/** INFO.md/txt são gerados pelo "Atualizar BNDV" em cada computador. */
const ehGerado = (rel: string) => /^info\.(md|txt)$/i.test(nomeDe(rel));

/** O arquivo entra na sincronização? Temporários e o índice gerado ficam de fora. */
export function arquivoSincronizavel(nome: string): boolean {
  if (nome === NOME_SIDECAR) return true;
  return !ehTemporario(nome) && nome.toLowerCase() !== "_indice.csv";
}

/** A pasta entra na sincronização? Ocultas (`.soul_tmp`) e `_REMOVIDOS` ficam de fora. */
export function pastaSincronizavel(nome: string): boolean {
  return !nome.startsWith(".") && nome !== PASTA_REMOVIDOS;
}

export type AcaoDownload =
  /** Não há local: copia do Drive. */
  | "baixar"
  /** O Drive mudou e o local está intacto: substitui. */
  | "substituir"
  /** Primeira sincronização com arquivo diferente: o Drive vale e o local antigo é guardado. */
  | "adotar"
  /** Os dois já são iguais (ou o local deve ficar): só anota a base. */
  | "registrar"
  /** Mesmo tamanho: o motor compara o conteúdo e, se diferir, adota o do Drive. */
  | "comparar"
  /** Os dois mudaram: o motor compara o conteúdo antes de declarar conflito. */
  | "conflito"
  /** Sumiu do Drive e o local está intacto: vai para a quarentena. */
  | "remover"
  /** Sumiu dos dois lados: apaga a anotação. */
  | "esquecer"
  /** Sidecar dos dois lados: vence o registro mais recente. */
  | "sidecar"
  | "nada";

export function decidirDownload(
  v: Versoes,
  opcoes: {
    /** A pasta do veículo foi lida no Drive sem erro (senão, nada é removido). */
    pastaNoDrive: boolean;
    /** "Baixar tudo novamente": traz de volta o que foi apagado aqui. */
    restaurar?: boolean;
  },
): AcaoDownload {
  const { remoto, local, base } = v;
  if (!remoto) {
    if (!base || !opcoes.pastaNoDrive) return "nada";
    if (!local) return "esquecer";
    return mudou(local, base.local) ? "nada" : "remover";
  }
  if (!local) {
    if (base && !opcoes.restaurar && !mudou(remoto, base.remoto)) return "nada";
    return "baixar";
  }
  if (ehSidecar(v.rel))
    return mudou(remoto, local) ? "sidecar" : base ? "nada" : "registrar";
  if (ehGerado(v.rel)) return base ? "nada" : "registrar";
  if (!base) {
    if (!mudou(remoto, local)) return "registrar";
    return remoto.tamanho === local.tamanho ? "comparar" : "adotar";
  }
  if (!mudou(remoto, base.remoto)) return "nada";
  return mudou(local, base.local) || base.conflito ? "conflito" : "substituir";
}

export type TipoEnvio = "novo" | "alterado" | "conflito" | "removido";

/** O que o distribuidor teria a enviar deste arquivo (ou `null`, se nada). */
export function decidirEnvio(v: Versoes): TipoEnvio | null {
  const { remoto, local, base } = v;
  if (local && !remoto) {
    // Já esteve no Drive e o local não mudou: quem apagou foi o Drive; o download cuida disso.
    return base && !mudou(local, base.local) ? null : "novo";
  }
  if (!local)
    return remoto && base && !mudou(remoto, base.remoto) ? "removido" : null;
  if (!remoto) return null;
  if (!base) return mudou(remoto, local) ? "conflito" : null;
  const mudouLocal = mudou(local, base.local);
  if (base.conflito) return "conflito";
  if (!mudouLocal) return null;
  return mudou(remoto, base.remoto) ? "conflito" : "alterado";
}
