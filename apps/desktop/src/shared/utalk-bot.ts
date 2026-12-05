/**
 * Bot do uTalk por veículo: regras puras (sem Electron, sem rede) para montar o bot de um carro a
 * partir do bot modelo. O bot modelo é lido da API interna do editor do uTalk
 * (`internal-api/v1/bots/{id}`) e o novo é criado duplicando-o com quatro trocas: título, gatilho
 * manual, etiqueta do carro, fotos e texto do carro (bloco "MENSAGEM PARA O WHATSAPP" do DES.md).
 * Saudação, esperas, endereço e áudio do modelo ficam iguais. Também monta a ligação do bot do
 * carro no bot PRIMEIRO CONTATO (frase do anúncio no Regex → "Iniciar bot manual"). Formato
 * documentado em `docs/crm/utalk-bots.md`.
 */
import { blocosDeCopia } from "./publication";

/** Passo do fluxo como o editor devolve na leitura (chaves em camelCase, `_t` = tipo). */
export type PassoBot = {
  _t: string;
  id: string;
  nextStepId?: string | null;
  [chave: string]: unknown;
};

/** Bot como o editor devolve em `GET bots/{id}` (campo `bot`) e na lista `GET bots/`. */
export type BotUtalk = {
  id?: string;
  title: string;
  triggers?: string[];
  manualTriggers?: string[];
  steps: PassoBot[];
  channels?: unknown[];
  groupIds?: string[];
  order?: number;
};

/** Etiqueta do uTalk (`GET tags/`). */
export type EtiquetaUtalk = {
  id: string;
  name: string;
  emoji?: string | null;
  color?: string | null;
};

/** Passos do modelo que mudam de um carro para outro. */
export type PassosDoModelo = {
  inicio: PassoBot;
  etiquetas: PassoBot;
  fotos: PassoBot;
  texto: PassoBot;
  /** Passos na ordem da cadeia `nextStepId`, a partir do início. */
  ordem: PassoBot[];
};

const INICIO = "FlowchartBotManualStartedEventModel";
const ENVIO = "SendMessageActionModel";
const ETIQUETA = "TagActionModel";
/** Endereço do editor de um bot (para abrir no navegador). */
export const URL_EDITOR_BOT =
  "https://app-utalk.umbler.com/settings/bots/editor/";

const ID = /^[A-Za-z0-9_-]{8,40}$/;

/** Id do bot a partir do link do editor (`…/settings/bots/editor/<id>`) ou do próprio id; null se não reconhecer. */
export function idDoBotDoLink(texto: string): string | null {
  const t = texto.trim();
  const m = /\/bots\/editor\/([A-Za-z0-9_-]{8,40})(?:[/?#]|$)/.exec(t);
  if (m) return m[1];
  return ID.test(t) ? t : null;
}

/** Marcas de duas palavras: o modelo começa na terceira. */
const MARCAS_DUPLAS = [
  "land rover",
  "alfa romeo",
  "aston martin",
  "mercedes benz",
  "rolls royce",
];

const espacos = (s: string) => s.replace(/\s+/g, " ").trim();

/** Ano de 4 dígitos (o último, para "2021/2022"); o texto original se não houver. */
function anoCurto(ano: string | null | undefined) {
  const anos = String(ano ?? "").match(/\d{4}/g);
  return anos ? anos[anos.length - 1] : espacos(String(ano ?? ""));
}

/** Nome comercial sem a marca ("Volkswagen Saveiro" → "Saveiro"); nome de uma palavra fica igual. */
export function semMarca(nome: string) {
  const partes = espacos(nome).split(" ");
  if (partes.length < 2) return partes.join(" ");
  const duas = partes.slice(0, 2).join(" ").toLowerCase().replace(/-/g, " ");
  return partes
    .slice(MARCAS_DUPLAS.includes(duas) && partes.length > 2 ? 2 : 1)
    .join(" ");
}

/**
 * Nomes do bot de um veículo, no padrão dos bots existentes: título "Volkswagen Saveiro 2022" e
 * gatilho/etiqueta "Saveiro 2022" (modelo sem a marca + ano).
 */
export function nomesDoBot(v: { nome: string; ano: string | null }) {
  const ano = anoCurto(v.ano);
  const titulo = espacos(`${v.nome} ${ano}`);
  const gatilho = espacos(`${semMarca(v.nome)} ${ano}`);
  return { titulo, gatilho, etiqueta: gatilho };
}

/** Compara nomes de etiqueta/gatilho sem acento, caixa nem espaços repetidos. */
export const mesmoNome = (a: string, b: string) => {
  const n = (s: string) =>
    espacos(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  return n(a) === n(b);
};

const arquivosDo = (p: PassoBot) =>
  Array.isArray(p.organizationFileIds)
    ? (p.organizationFileIds as string[])
    : [];

/**
 * Acha, no bot modelo, os passos que mudam por carro: início (gatilho manual), etiquetas, fotos
 * (primeiro envio com arquivos antes do texto) e texto do carro (mensagem com "VALOR:"). Lança um
 * erro claro se o modelo não tiver o formato esperado.
 */
export function localizarPassos(bot: BotUtalk): PassosDoModelo {
  const porId = new Map(bot.steps.map((p) => [p.id, p]));
  const inicio = bot.steps.find((p) => p._t === INICIO);
  if (!inicio)
    throw new Error(
      "O bot modelo mudou: não achei o início com gatilho manual (passo Iniciar).",
    );
  const ordem: PassoBot[] = [];
  const vistos = new Set<string>();
  for (
    let p: PassoBot | undefined = inicio;
    p && !vistos.has(p.id);
    p = p.nextStepId ? porId.get(p.nextStepId) : undefined
  ) {
    vistos.add(p.id);
    ordem.push(p);
  }
  const iTexto = ordem.findIndex(
    (p) =>
      p._t === ENVIO &&
      typeof p.message === "string" &&
      /VALOR\s*:/i.test(p.message),
  );
  if (iTexto < 0)
    throw new Error(
      'O bot modelo mudou: não achei a mensagem com o texto do carro (a que tem "VALOR:").',
    );
  const fotos = ordem
    .slice(0, iTexto)
    .find((p) => p._t === ENVIO && arquivosDo(p).length > 0);
  if (!fotos)
    throw new Error(
      "O bot modelo mudou: não achei o envio das fotos antes do texto do carro.",
    );
  const etiquetas = ordem.find(
    (p) => p._t === ETIQUETA && String(p.option ?? "Add") === "Add",
  );
  if (!etiquetas)
    throw new Error(
      "O bot modelo mudou: não achei o passo que adiciona as etiquetas.",
    );
  return { inicio, etiquetas, fotos, texto: ordem[iTexto], ordem };
}

/**
 * Etiqueta do carro no modelo: a que tem o nome do gatilho do modelo ("Saveiro 2022"); senão a
 * única com emoji de carro. As demais etiquetas do passo (ex.: "1 CALL") são fixas.
 */
export function etiquetaDoCarroNoModelo(
  passos: PassosDoModelo,
  etiquetas: EtiquetaUtalk[],
): EtiquetaUtalk | null {
  const ids = (passos.etiquetas.contactTags as string[] | undefined) ?? [];
  const doPasso = etiquetas.filter((e) => ids.includes(e.id));
  const gatilho = String(passos.inicio.triggerName ?? "");
  return (
    doPasso.find((e) => gatilho && mesmoNome(e.name, gatilho)) ??
    (doPasso.filter((e) => e.emoji === "🚘").length === 1
      ? doPasso.find((e) => e.emoji === "🚘")!
      : null)
  );
}

/** Texto do carro para o bot: o bloco "MENSAGEM PARA O WHATSAPP" do DES.md ("" se faltar). */
export function textoWhatsApp(desMd: string | null | undefined) {
  return (
    blocosDeCopia(desMd ?? "").find(
      (b) => b.label === "MENSAGEM PARA O WHATSAPP",
    )?.text ?? ""
  );
}

/** Máximo de arquivos que o uTalk aceita num passo de envio de arquivos do bot (acima disso, erro 400). */
export const MAX_FOTOS_BOT = 10;

/** Foto numerada da pasta FOTOS (1.jpg, 2.jpeg, 10.png…): as que vão no bot. */
export const ehFotoNumerada = (nome: string) =>
  /^\d+\.(jpe?g|png|webp)$/i.test(nome.trim());

/** Chaves em PascalCase, como o editor envia na gravação; `_t` fica como está. */
function pascal(valor: unknown): unknown {
  if (Array.isArray(valor)) return valor.map(pascal);
  if (!valor || typeof valor !== "object") return valor;
  return Object.fromEntries(
    Object.entries(valor as Record<string, unknown>).map(([k, v]) => [
      k === "_t" ? k : k[0].toUpperCase() + k.slice(1),
      pascal(v),
    ]),
  );
}

/** Um passo lido convertido para o formato de gravação (`Create<Tipo>`, sem data de criação). */
function passoParaGravar(p: PassoBot) {
  const { createdAtUTC: _criado, ...resto } = p;
  const gravado = pascal(resto) as Record<string, unknown>;
  gravado._t = p._t.startsWith("Create") ? p._t : `Create${p._t}`;
  return gravado;
}

/** Canais do bot (a leitura traz `{ id }`, a gravação espera só os ids). */
function idsDosCanais(bot: BotUtalk) {
  return (bot.channels ?? []).map((c) =>
    c && typeof c === "object" && "id" in c ? (c as { id: string }).id : c,
  );
}

export type TrocasDoBot = {
  titulo: string;
  gatilho: string;
  /** Id da etiqueta do carro no modelo (sai do passo); null se o modelo não tiver. */
  etiquetaAntigaId: string | null;
  etiquetaNovaId: string;
  fotoIds: string[];
  texto: string;
};

/**
 * Corpo de `POST internal-api/v1/bots/flowchart/` que cria o bot do carro: cópia do modelo (mesmos
 * passos, ids e posições, como faz o "Duplicar" do editor) com as trocas do veículo.
 */
export function corpoDoBotNovo(
  modelo: BotUtalk,
  trocas: TrocasDoBot,
  organizationId: string,
) {
  const passos = localizarPassos(modelo);
  const steps = modelo.steps.map((original) => {
    const p: PassoBot = structuredClone(original);
    if (p.id === passos.inicio.id) p.triggerName = trocas.gatilho;
    if (p.id === passos.etiquetas.id) {
      const atuais = ((p.contactTags as string[] | undefined) ?? []).filter(
        (id) => id !== trocas.etiquetaAntigaId && id !== trocas.etiquetaNovaId,
      );
      p.contactTags = [...atuais, trocas.etiquetaNovaId];
    }
    if (p.id === passos.fotos.id) {
      p.organizationFileIds = [...trocas.fotoIds];
      p.organizationFileId = null;
    }
    if (p.id === passos.texto.id) p.message = trocas.texto;
    return passoParaGravar(p);
  });
  return {
    Steps: steps,
    ChannelIds: idsDosCanais(modelo),
    Trigger: "ChatCreated",
    OrganizationId: organizationId,
    Title: trocas.titulo,
    Order: modelo.order ?? 1,
    Final: false,
    GroupIds: modelo.groupIds ?? [],
    SnapshotTitle: null,
  };
}

// ------------------------------------------------------------ PRIMEIRO CONTATO
//
// O bot "PRIMEIRO CONTATO" recebe a primeira mensagem do cliente. Um passo Regex compara a mensagem
// com a frase pronta de cada anúncio ("Olá! tenho interesse: <carro>") e, se casar, segue para um
// passo "Iniciar bot manual" que dispara o bot do carro. A última opção (".*") pega o resto e fica
// sempre por último.

/** Título do bot que distribui a primeira mensagem para o bot de cada carro. */
export const TITULO_PRIMEIRO_CONTATO = "PRIMEIRO CONTATO";
const INICIAR_MANUAL = "StartManualEntryActionModel";
const REGEX = "RegexStepModel";

/** Frase pronta do anúncio: o bloco "MENSAGEM PRONTA" do DES.md ("" se faltar). */
export function mensagemPronta(desMd: string | null | undefined) {
  return (
    blocosDeCopia(desMd ?? "").find((b) => b.label === "MENSAGEM PRONTA")
      ?.text ?? ""
  );
}

/** Padrão do Regex para a frase (como o editor grava hoje: `(?s)` + texto, com o ponto escapado). */
export function padraoDaFrase(frase: string) {
  return "(?s)" + frase.trim().replace(/[\\^$.|?*+()[\]{}]/g, "\\$&");
}

let contadorDeIds = Math.floor(Math.random() * 0xffffff);

/**
 * Id novo de passo no formato do uTalk: um ObjectId do MongoDB (4 bytes de data em segundos,
 * 5 aleatórios e 3 de contador) em base64url, 16 caracteres. O servidor converte o id para
 * ObjectId; texto aleatório que não segue esse formato é recusado com erro 400.
 */
export function novoIdDePasso(
  aleatorio: () => number = Math.random,
  agora: number = Date.now(),
) {
  const bytes = new Uint8Array(12);
  const segundos = Math.floor(agora / 1000);
  bytes[0] = (segundos >>> 24) & 0xff;
  bytes[1] = (segundos >>> 16) & 0xff;
  bytes[2] = (segundos >>> 8) & 0xff;
  bytes[3] = segundos & 0xff;
  for (let i = 4; i < 9; i++) bytes[i] = Math.floor(aleatorio() * 256) & 0xff;
  contadorDeIds = (contadorDeIds + 1) & 0xffffff;
  bytes[9] = (contadorDeIds >>> 16) & 0xff;
  bytes[10] = (contadorDeIds >>> 8) & 0xff;
  bytes[11] = contadorDeIds & 0xff;
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

const ehResto = (padrao: string) =>
  /^(\(\?s\))?\.\*$/.test(String(padrao).trim());

type OpcaoRegex = { target: string; pattern: string; stepId: string };

/** Passo Regex do PRIMEIRO CONTATO; lança erro claro se o bot não tiver. */
function regexDoPrimeiroContato(bot: BotUtalk) {
  const regex = bot.steps.find((p) => p._t === REGEX);
  if (!regex || !Array.isArray(regex.options))
    throw new Error(
      `O bot ${TITULO_PRIMEIRO_CONTATO} mudou: não achei o passo Regex das frases dos anúncios.`,
    );
  return regex as PassoBot & { options: OpcaoRegex[] };
}

/** Confere se o PRIMEIRO CONTATO tem o passo Regex das frases (lança erro claro se não tiver). */
export function conferirPrimeiroContato(bot: BotUtalk) {
  regexDoPrimeiroContato(bot);
}

/** Diz se o PRIMEIRO CONTATO já tem uma frase que leva ao bot do carro. */
export function ligadoNoPrimeiroContato(primeiro: BotUtalk, botId: string) {
  const regex = regexDoPrimeiroContato(primeiro);
  const alvos = new Set(regex.options.map((o) => o.stepId));
  return primeiro.steps.some(
    (p) => p._t === INICIAR_MANUAL && p.botId === botId && alvos.has(p.id),
  );
}

/** Títulos/ids dos bots que o PRIMEIRO CONTATO dispara mas não existem mais (o editor não salva assim). */
export function botsApagadosNoPrimeiroContato(
  primeiro: BotUtalk,
  idsExistentes: Set<string>,
) {
  return primeiro.steps
    .filter(
      (p) =>
        p._t === INICIAR_MANUAL &&
        typeof p.botId === "string" &&
        !idsExistentes.has(p.botId),
    )
    .map((p) => p.botId as string);
}

export type Ligacao = {
  botId: string;
  /** Id do passo de início (gatilho manual) do bot do carro. */
  eventoId: string;
  frase: string;
  novoId: string;
};

/**
 * Corpo de `PUT internal-api/v1/bots/flowchart/{id}/` com o bot do carro ligado no PRIMEIRO CONTATO:
 * um passo "Iniciar bot manual" novo e a frase no Regex, antes da opção final ".*".
 */
export function corpoComLigacao(primeiro: BotUtalk, l: Ligacao) {
  const regex = regexDoPrimeiroContato(primeiro);
  const manuais = primeiro.steps.filter((p) => p._t === INICIAR_MANUAL);
  const pos = (p: PassoBot) =>
    (p.position as { x?: number; y?: number } | undefined) ?? {};
  const baixo = Math.max(0, ...manuais.map((p) => pos(p).y ?? 0));
  const novo: PassoBot = {
    _t: INICIAR_MANUAL,
    botId: l.botId,
    manualEventId: l.eventoId,
    initialData: {},
    schedule: null,
    nextStepId: null,
    channelId: null,
    parallel: false,
    position: { x: pos(manuais[0] ?? regex).x ?? 950, y: baixo + 350 },
    id: l.novoId,
  };
  const opcao: OpcaoRegex = {
    target: "Content",
    pattern: padraoDaFrase(l.frase),
    stepId: l.novoId,
  };
  const steps = primeiro.steps.map((original) => {
    if (original.id !== regex.id) return passoParaGravar(original);
    const opcoes = [...regex.options];
    const resto = opcoes.findIndex((o) => ehResto(o.pattern));
    opcoes.splice(resto < 0 ? opcoes.length : resto, 0, opcao);
    return passoParaGravar({ ...structuredClone(original), options: opcoes });
  });
  steps.push(passoParaGravar(novo));
  return corpoParaSalvar(primeiro, steps);
}

/**
 * Corpo de `PUT internal-api/v1/bots/flowchart/{id}/` com o bot do carro desligado do PRIMEIRO
 * CONTATO: sai o passo "Iniciar bot" que o dispara e a frase do Regex que leva a esse passo.
 * Null se o PRIMEIRO CONTATO não dispara esse bot (nada a salvar).
 */
export function corpoSemLigacao(primeiro: BotUtalk, botId: string) {
  const regex = regexDoPrimeiroContato(primeiro);
  const saem = new Set(
    primeiro.steps
      .filter((p) => p._t === INICIAR_MANUAL && p.botId === botId)
      .map((p) => p.id),
  );
  if (!saem.size) return null;
  const steps = primeiro.steps
    .filter((p) => !saem.has(p.id))
    .map((original) =>
      passoParaGravar(
        original.id === regex.id
          ? {
              ...structuredClone(original),
              options: regex.options.filter((o) => !saem.has(o.stepId)),
            }
          : original,
      ),
    );
  return corpoParaSalvar(primeiro, steps);
}

/** Corpo de salvamento (PUT) de um bot existente, com os passos já no formato de gravação. */
function corpoParaSalvar(bot: BotUtalk, steps: Record<string, unknown>[]) {
  const b = bot as BotUtalk & { active?: boolean; final?: boolean };
  return {
    UpdateManualStartReferences: false,
    ChannelIds: idsDosCanais(bot),
    Trigger: "ChatCreated",
    Title: bot.title,
    Order: bot.order ?? 1,
    Final: b.final ?? false,
    Active: b.active ?? true,
    GroupIds: bot.groupIds ?? [],
    SnapshotTitle: null,
    Steps: steps,
  };
}

/** Bot do uTalk já existente com o mesmo título ou gatilho manual (evita criar dois para o carro). */
export function botComMesmoNome(
  bots: BotUtalk[],
  titulo: string,
  gatilho: string,
): BotUtalk | null {
  return (
    bots.find(
      (b) =>
        mesmoNome(b.title ?? "", titulo) ||
        (b.manualTriggers ?? []).some((g) => mesmoNome(g, gatilho)),
    ) ?? null
  );
}
