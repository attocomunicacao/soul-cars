/**
 * Cliente dos comandos `drive_*`: estado, download, envio e andamento da sincronização.
 */
import type {
  EstadoDrive,
  OpcoesEnvio,
  PastaEnvio,
} from "../../../shared/drive-state";
import { invoke } from "./desktop-bridge";

export type SituacaoDrive = {
  pasta: string;
  distribuidor: boolean;
  pastaConflitos: string;
  estado: EstadoDrive;
};

/** Evento de janela que reabre o pop-up (disparado pelas Configurações). */
export const ABRIR_DRIVE = "soul:drive-abrir";

export const situacaoDrive = () => invoke<SituacaoDrive>("drive_estado");
export const vincularDrive = (pasta: string) =>
  invoke<SituacaoDrive>("drive_vincular", { pasta });
export const desvincularDrive = () =>
  invoke<SituacaoDrive>("drive_desvincular");
export const definirDistribuidor = (ativo: boolean) =>
  invoke<SituacaoDrive>("drive_distribuidor_definir", { ativo });
export const baixarDrive = (restaurar = false) =>
  invoke<SituacaoDrive>("drive_baixar", { restaurar });
export const cancelarDrive = () => invoke<void>("drive_cancelar");
export const planejarEnvio = () => invoke<PastaEnvio[]>("drive_envio_planejar");
export const enviarAoDrive = (opcoes: OpcoesEnvio) =>
  invoke<SituacaoDrive>("drive_envio_executar", { ...opcoes });

/** Assina o andamento; devolve a função que desliga. */
export const ouvirDrive = (fn: (estado: EstadoDrive) => void) =>
  window.soul.ouvir<EstadoDrive>("drive:progresso", fn);

/** Pede ao pop-up para aparecer e acompanhar a operação em curso. */
export const abrirPopupDrive = () =>
  window.dispatchEvent(new Event(ABRIR_DRIVE));

export const tamanhoLegivel = (bytes: number) =>
  bytes >= 1e9
    ? `${(bytes / 1e9).toFixed(1)} GB`
    : bytes >= 1e6
      ? `${(bytes / 1e6).toFixed(1)} MB`
      : `${Math.ceil(bytes / 1e3)} KB`;
