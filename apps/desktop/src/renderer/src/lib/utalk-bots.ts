/**
 * Bots do uTalk pela interface: prévia e criação do bot de um veículo, ligação no PRIMEIRO CONTATO
 * e o link do bot modelo. Tudo roda no main (`main/crm/utalk-bots.ts`), com o login da aba
 * Atendimento do app.
 */
import { invoke } from "./desktop-bridge";

export type RegistroBotUtalk = {
  veiculo_id: number;
  bot_id: string;
  etiqueta_id: string;
  titulo: string;
  gatilho: string;
  criado_em?: string;
};

export type PreviaBotUtalk = {
  titulo: string;
  gatilho: string;
  etiqueta: string;
  etiquetaExiste: boolean;
  fotos: string[];
  /** Fotos numeradas além do limite de 10 do uTalk: não vão no bot. */
  fotosDeFora: string[];
  texto: string;
  frase: string;
  pendencias: string[];
  registro: RegistroBotUtalk | null;
};

export type NomesBot = { titulo?: string; gatilho?: string };

/** Endereço do editor de um bot no uTalk. */
export const urlDoBot = (botId: string) =>
  `https://app-utalk.umbler.com/settings/bots/editor/${botId}`;

/** Bot já criado pelo app para o veículo (só o registro local, sem rede). */
export const registroBotUtalk = (veiculoId: number) =>
  invoke<RegistroBotUtalk | null>("utalk_bot_registro", { veiculoId });

/** Prévia do bot do veículo (nada é criado). */
export const previaBotUtalk = (veiculoId: number, nomes: NomesBot = {}) =>
  invoke<PreviaBotUtalk>("utalk_bot_previa", { veiculoId, ...nomes });

/** Cria a etiqueta, envia as fotos e cria o bot duplicando o modelo. */
export const criarBotUtalk = (veiculoId: number, nomes: NomesBot) =>
  invoke<RegistroBotUtalk & { url: string }>("utalk_bot_criar", {
    veiculoId,
    ...nomes,
  });

export type LigacaoBotUtalk = {
  existe: boolean;
  ligado: boolean;
  pendencias: string[];
} | null;

/** Se o bot criado do veículo ainda existe e está ligado no PRIMEIRO CONTATO (consulta o uTalk). */
export const ligacaoBotUtalk = (veiculoId: number) =>
  invoke<LigacaoBotUtalk>("utalk_bot_ligacao", { veiculoId });

/** Liga no PRIMEIRO CONTATO o bot já criado do veículo. */
export const ligarBotUtalk = (veiculoId: number) =>
  invoke<boolean>("utalk_bot_ligar", { veiculoId });

/** Bot do carro que "Remover do uTalk" apagaria (null se o carro não tem bot no uTalk). */
export const previaRemocaoBotUtalk = (veiculoId: number) =>
  invoke<{ botId: string; titulo: string; ligado: boolean } | null>(
    "utalk_bot_remocao_previa",
    { veiculoId },
  );

/** Carro vendido: tira o bot do PRIMEIRO CONTATO e apaga o bot no uTalk. */
export const removerBotUtalk = (veiculoId: number, botId: string) =>
  invoke<{ titulo: string }>("utalk_bot_remover", { veiculoId, botId });

/** Id do bot modelo cadastrado (null se não houver). */
export const lerBotModelo = () => invoke<string | null>("utalk_bot_modelo_ler");

/** Lê o bot modelo do link, confere os passos e salva. */
export const salvarBotModelo = (link: string) =>
  invoke<{ id: string; titulo: string; passos: number; fotos: number }>(
    "utalk_bot_modelo_salvar",
    { link },
  );
