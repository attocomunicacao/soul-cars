/**
 * Tipos da sincronização com o Drive trocados entre o processo principal e a interface.
 */
import type { TipoEnvio } from "./drive-sync-plan";

export type FaseDrive =
  | "parado"
  | "verificando"
  | "baixando"
  | "enviando"
  | "concluido"
  | "cancelado"
  | "indisponivel"
  | "erro";

export type ResumoDrive = {
  baixados: number;
  enviados: number;
  removidos: number;
  conflitos: string[];
  erros: string[];
};

export type EstadoDrive = {
  fase: FaseDrive;
  operacao: "download" | "envio";
  feitos: number;
  total: number;
  bytes: number;
  bytesTotal: number;
  arquivo: string;
  mensagem: string;
  resumo: ResumoDrive;
};

/** O que há para enviar em cada pasta de veículo (prévia mostrada antes de confirmar). */
export type PastaEnvio = { pasta: string; bytes: number } & Record<
  TipoEnvio,
  number
>;

export type OpcoesEnvio = {
  /** Pastas marcadas na prévia ("" = arquivos soltos na raiz). */
  pastas: string[];
  removidos: boolean;
  conflitos: boolean;
};

export const emAndamento = (fase: FaseDrive) =>
  fase === "verificando" || fase === "baixando" || fase === "enviando";
