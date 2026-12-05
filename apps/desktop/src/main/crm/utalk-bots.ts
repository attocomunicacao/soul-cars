/**
 * Criação do bot do uTalk de um veículo (botão na Publicação da ficha), pela API interna do editor
 * de bots do uTalk (`internal-api/v1`). Ela não aceita o token pessoal: usa o login da aba
 * Atendimento do app (cookies da sessão `persist:utalk`). API não oficial: formato em
 * `docs/crm/utalk-bots.md`.
 *
 * Por ação manual do usuário: cria o bot do carro (com a etiqueta e as fotos) e o liga no bot
 * PRIMEIRO CONTATO (acrescenta a frase do anúncio e o passo que dispara o bot do carro); quando o
 * carro é vendido, desfaz a ligação e apaga o bot do carro. Não mexe nos outros passos nem nos outros
 * bots. Sem import de `electron`: o `fetch` da sessão, o banco e o disco são injetados.
 */
import { buscarComRetentativa, mensagemDeErroHttp } from "../core/http-retry";
import {
  botComMesmoNome,
  botsApagadosNoPrimeiroContato,
  conferirPrimeiroContato,
  corpoComLigacao,
  corpoDoBotNovo,
  corpoSemLigacao,
  etiquetaDoCarroNoModelo,
  idDoBotDoLink,
  ligadoNoPrimeiroContato,
  localizarPassos,
  MAX_FOTOS_BOT,
  mensagemPronta,
  mesmoNome,
  nomesDoBot,
  novoIdDePasso,
  textoWhatsApp,
  TITULO_PRIMEIRO_CONTATO,
  URL_EDITOR_BOT,
  type BotUtalk,
  type EtiquetaUtalk,
} from "../../shared/utalk-bot";

export const BASE_INTERNA = "https://app-utalk.umbler.com/internal-api/v1";

export type Buscar = (url: string, init: RequestInit) => Promise<Response>;

export class ErroBotUtalk extends Error {}

/** Veículo como o bot precisa (linha de `veiculos`). */
export type VeiculoDoBot = {
  id: number;
  nome: string;
  ano: string | null;
  pasta: string | null;
  des_md: string | null;
};

/** Registro local de um bot criado pelo app (tabela `utalk_bots`). */
export type RegistroBot = {
  veiculo_id: number;
  bot_id: string;
  etiqueta_id: string;
  titulo: string;
  gatilho: string;
  criado_em?: string;
};

export type DepsBotsUtalk = {
  buscar: Buscar;
  veiculo: (id: number) => VeiculoDoBot | null;
  /** Fotos numeradas da pasta do veículo (caminhos completos, em ordem natural). */
  fotos: (pasta: string) => string[];
  lerArquivo: (caminho: string) => Uint8Array;
  /** Id do bot modelo salvo nas Configurações (null se não cadastrado). */
  modeloId: () => string | null;
  registro: (veiculoId: number) => RegistroBot | null;
  registrar: (r: RegistroBot) => void;
  /** Apaga o registro local do bot do veículo (depois de removê-lo do uTalk). */
  esquecer: (veiculoId: number) => void;
  progresso?: (texto: string) => void;
  /** Id de passo novo (injetável nos testes). */
  novoId?: () => string;
};

/** Prévia do bot de um veículo, mostrada antes de confirmar. */
export type PreviaBot = {
  titulo: string;
  gatilho: string;
  etiqueta: string;
  etiquetaExiste: boolean;
  fotos: string[];
  /** Fotos numeradas além do limite do uTalk (MAX_FOTOS_BOT): não vão no bot. */
  fotosDeFora: string[];
  texto: string;
  /** Frase do anúncio que o PRIMEIRO CONTATO reconhece ("Olá! tenho interesse: …"). */
  frase: string;
  /** Impedem a criação (faltam dados, modelo não cadastrado, nome repetido…). */
  pendencias: string[];
  registro: RegistroBot | null;
};

const SEM_LOGIN =
  "O uTalk não reconheceu o login do app. Abra a aba Atendimento, entre no uTalk e tente de novo.";

const nomeDoArquivo = (caminho: string) =>
  caminho.split(/[\\/]/).pop() ?? caminho;

/** Tipo real da imagem pelos primeiros bytes (há fotos .jpeg que são PNG); senão pela extensão. */
export function tipoDaImagem(nome: string, bytes: Uint8Array) {
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e)
    return "image/png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return "image/jpeg";
  if (bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42)
    return "image/webp";
  return /\.png$/i.test(nome)
    ? "image/png"
    : /\.webp$/i.test(nome)
      ? "image/webp"
      : "image/jpeg";
}

/** Frase do anúncio do veículo: a "MENSAGEM PRONTA" do DES.md, ou o padrão com o título. */
const fraseDoVeiculo = (v: VeiculoDoBot, titulo: string) =>
  mensagemPronta(v.des_md) || `Olá! tenho interesse: ${titulo}`;

/** Cria o serviço de bots do uTalk com as dependências injetadas (Electron em produção, falsos nos testes). */
export function criarBotsUtalk(deps: DepsBotsUtalk) {
  const progresso = (t: string) => deps.progresso?.(t);
  const novoId = deps.novoId ?? (() => novoIdDePasso());

  /** Leitura na API interna: repete rede/5xx e espera em 429. */
  async function ler<T>(
    caminho: string,
    consulta: Record<string, string> = {},
  ) {
    const url = new URL(BASE_INTERNA + caminho);
    for (const [k, v] of Object.entries(consulta)) url.searchParams.set(k, v);
    let r: Response;
    try {
      r = await buscarComRetentativa(
        deps.buscar,
        url.toString(),
        { credentials: "include", headers: { Accept: "application/json" } },
        { timeoutMs: 30_000, tentativasTransitorias: 2, tentativas429: 3 },
      );
    } catch {
      throw new ErroBotUtalk(
        "Não consegui falar com o uTalk. Confira a internet e tente de novo.",
      );
    }
    if (r.status === 401 || r.status === 403) throw new ErroBotUtalk(SEM_LOGIN);
    if (!r.ok)
      throw new ErroBotUtalk(await mensagemDeErroHttp(r, "Leitura no uTalk"));
    return (await r.json()) as T;
  }

  /** Gravação: uma chamada só (nunca repete, para não duplicar nada), exceto 429. */
  async function gravar<T>(
    metodo: "POST" | "PUT" | "DELETE",
    caminho: string,
    corpo: string | FormData | null,
    contexto: string,
  ) {
    const json = typeof corpo === "string";
    let r: Response;
    try {
      r = await buscarComRetentativa(
        deps.buscar,
        BASE_INTERNA + caminho,
        {
          method: metodo,
          credentials: "include",
          headers: json
            ? { Accept: "application/json", "Content-Type": "application/json" }
            : { Accept: "application/json" },
          body: corpo,
        },
        { timeoutMs: 120_000, tentativas429: 3 },
      );
    } catch {
      throw new ErroBotUtalk(`${contexto}: o uTalk não respondeu.`);
    }
    if (r.status === 401 || r.status === 403) throw new ErroBotUtalk(SEM_LOGIN);
    if (!r.ok) throw new ErroBotUtalk(await mensagemDeErroHttp(r, contexto));
    return (await r.json()) as T;
  }

  /** Todas as páginas de uma lista (`{ items }`) do uTalk. */
  async function todas<T>(caminho: string, org: string) {
    const saida: T[] = [];
    for (let pagina = 0; pagina < 50; pagina++) {
      const r = await ler<{ items?: T[] } | T[]>(caminho, {
        organizationId: org,
        Skip: String(saida.length),
        Take: "100",
      });
      const itens = Array.isArray(r) ? r : (r.items ?? []);
      saida.push(...itens);
      if (Array.isArray(r) || itens.length < 100) break;
    }
    return saida;
  }

  async function organizacao() {
    const eu = await ler<{
      organizations?: { id: string; active?: boolean }[];
    }>("/members/me/");
    const orgs = eu.organizations ?? [];
    const org = orgs.find((o) => o.active !== false) ?? orgs[0];
    if (!org) throw new ErroBotUtalk("O login do uTalk não tem organização.");
    return org.id;
  }

  async function lerBot(org: string, id: string, nome: string) {
    const r = await ler<{ bot?: BotUtalk }>(`/bots/${id}/`, {
      organizationId: org,
    });
    if (!r.bot) throw new ErroBotUtalk(`${nome} não foi encontrado no uTalk.`);
    return r.bot;
  }

  /** O PRIMEIRO CONTATO completo (com passos), achado pelo título na lista de bots. */
  async function lerPrimeiroContato(org: string, bots: BotUtalk[]) {
    const resumo = bots.find((b) =>
      mesmoNome(b.title, TITULO_PRIMEIRO_CONTATO),
    );
    if (!resumo?.id)
      throw new ErroBotUtalk(
        `Não achei no uTalk o bot "${TITULO_PRIMEIRO_CONTATO}", que liga a frase do anúncio ao bot do carro.`,
      );
    return lerBot(org, resumo.id, `O bot ${TITULO_PRIMEIRO_CONTATO}`);
  }

  /** O que impede gravar o PRIMEIRO CONTATO: bots apagados que ele ainda dispara. */
  function problemasDoPrimeiroContato(primeiro: BotUtalk, bots: BotUtalk[]) {
    const apagados = botsApagadosNoPrimeiroContato(
      primeiro,
      new Set(bots.map((b) => b.id ?? "")),
    );
    return apagados.length
      ? [
          `O ${TITULO_PRIMEIRO_CONTATO} ainda dispara ${apagados.length} bot(s) que não existem mais, e o uTalk não salva assim. Abra o ${TITULO_PRIMEIRO_CONTATO} no editor, apague esses passos "Iniciar bot" e salve.`,
        ]
      : [];
  }

  /** Lê o bot modelo do link e confere se tem os passos esperados. */
  async function testarModelo(link: string) {
    const id = idDoBotDoLink(link);
    if (!id)
      throw new ErroBotUtalk(
        "Link inválido. Copie o endereço do editor do bot (…/settings/bots/editor/…).",
      );
    const org = await organizacao();
    const bot = await lerBot(org, id, "O bot modelo");
    const passos = localizarPassos(bot);
    return {
      id,
      titulo: bot.title,
      passos: passos.ordem.length,
      fotos: ((passos.fotos.organizationFileIds as string[]) ?? []).length,
    };
  }

  /** Junta o que a prévia e a criação precisam e lista o que impede criar. */
  async function preparar(
    veiculoId: number,
    nomes?: { titulo?: string; gatilho?: string },
  ) {
    const v = deps.veiculo(veiculoId);
    if (!v) throw new ErroBotUtalk("Veículo não encontrado.");
    const padrao = nomesDoBot(v);
    const titulo = nomes?.titulo?.trim() || padrao.titulo;
    const gatilho = nomes?.gatilho?.trim() || padrao.gatilho;
    const pendencias: string[] = [];
    const texto = textoWhatsApp(v.des_md);
    if (!texto)
      pendencias.push(
        'Falta o texto do carro: gere o DES.md na Ficha (bloco "MENSAGEM PARA O WHATSAPP").',
      );
    const todasAsFotos = v.pasta ? deps.fotos(v.pasta) : [];
    // O passo de arquivos do uTalk aceita no máximo 10: vão as primeiras, na ordem da pasta.
    const fotos = todasAsFotos.slice(0, MAX_FOTOS_BOT);
    const fotosDeFora = todasAsFotos.slice(MAX_FOTOS_BOT);
    if (!v.pasta) pendencias.push("Vincule a pasta do veículo na Produção.");
    else if (!fotos.length)
      pendencias.push("Não há fotos numeradas (1.jpg, 2.jpg…) na pasta FOTOS.");
    const modeloId = deps.modeloId();
    let contexto: {
      org: string;
      modelo: BotUtalk;
      etiquetas: EtiquetaUtalk[];
      bots: BotUtalk[];
      primeiro: BotUtalk;
    } | null = null;
    if (!modeloId)
      pendencias.push(
        "Cadastre o link do bot modelo em Configurações › Conexões › Bots do uTalk.",
      );
    else {
      const org = await organizacao();
      const [modelo, etiquetas, bots] = await Promise.all([
        lerBot(org, modeloId, "O bot modelo"),
        todas<EtiquetaUtalk>("/tags/", org),
        todas<BotUtalk>("/bots/", org),
      ]);
      localizarPassos(modelo);
      const primeiro = await lerPrimeiroContato(org, bots);
      conferirPrimeiroContato(primeiro);
      pendencias.push(...problemasDoPrimeiroContato(primeiro, bots));
      const repetido = botComMesmoNome(bots, titulo, gatilho);
      if (repetido)
        pendencias.push(
          `Já existe no uTalk o bot "${repetido.title}" com este título ou gatilho. Mude o título/gatilho ou confira o bot existente.`,
        );
      contexto = { org, modelo, etiquetas, bots, primeiro };
    }
    const frase = fraseDoVeiculo(v, titulo);
    return {
      v,
      titulo,
      gatilho,
      texto,
      frase,
      fotos,
      fotosDeFora,
      pendencias,
      contexto,
    };
  }

  /** Prévia do bot do veículo (nada é criado). */
  async function previa(
    veiculoId: number,
    nomes?: { titulo?: string; gatilho?: string },
  ): Promise<PreviaBot> {
    const p = await preparar(veiculoId, nomes);
    return {
      titulo: p.titulo,
      gatilho: p.gatilho,
      etiqueta: p.gatilho,
      etiquetaExiste: !!p.contexto?.etiquetas.some((e) =>
        mesmoNome(e.name, p.gatilho),
      ),
      fotos: p.fotos.map(nomeDoArquivo),
      fotosDeFora: p.fotosDeFora.map(nomeDoArquivo),
      texto: p.texto,
      frase: p.frase,
      pendencias: p.pendencias,
      registro: deps.registro(veiculoId),
    };
  }

  /** Grava a ligação do bot do carro no PRIMEIRO CONTATO (relê antes, para não perder edições). */
  async function gravarLigacao(
    org: string,
    primeiroId: string,
    botId: string,
    eventoId: string,
    frase: string,
  ) {
    progresso(`Ligando no ${TITULO_PRIMEIRO_CONTATO}…`);
    const primeiro = await lerBot(
      org,
      primeiroId,
      `O bot ${TITULO_PRIMEIRO_CONTATO}`,
    );
    if (ligadoNoPrimeiroContato(primeiro, botId)) return;
    const corpo = corpoComLigacao(primeiro, {
      botId,
      eventoId,
      frase,
      novoId: novoId(),
    });
    await gravar(
      "PUT",
      `/bots/flowchart/${primeiroId}/?organizationId=${encodeURIComponent(org)}`,
      JSON.stringify(corpo),
      `Ligar no ${TITULO_PRIMEIRO_CONTATO}`,
    );
  }

  /**
   * Cria a etiqueta do carro (ou reaproveita), envia as fotos, cria o bot duplicando o modelo e o
   * liga no PRIMEIRO CONTATO.
   */
  async function criar(
    veiculoId: number,
    nomes: { titulo?: string; gatilho?: string },
  ) {
    const p = await preparar(veiculoId, nomes);
    if (p.pendencias.length || !p.contexto)
      throw new ErroBotUtalk(p.pendencias.join(" "));
    const { org, modelo, etiquetas, primeiro } = p.contexto;
    const passos = localizarPassos(modelo);
    const antiga = etiquetaDoCarroNoModelo(passos, etiquetas);

    progresso(`Etiqueta "${p.gatilho}"…`);
    let etiqueta = etiquetas.find((e) => mesmoNome(e.name, p.gatilho)) ?? null;
    if (!etiqueta)
      etiqueta = await gravar<EtiquetaUtalk>(
        "POST",
        "/tags/",
        JSON.stringify({
          Name: p.gatilho,
          Emoji: antiga?.emoji ?? "🚘",
          Color: antiga?.color ?? "Umblerito",
          Description: null,
          OrganizationId: org,
          GroupIds: [],
        }),
        "Criar a etiqueta do carro",
      );

    const fotoIds: string[] = [];
    for (const [i, caminho] of p.fotos.entries()) {
      progresso(`Enviando foto ${i + 1} de ${p.fotos.length}…`);
      const nome = nomeDoArquivo(caminho);
      const bytes = deps.lerArquivo(caminho);
      const form = new FormData();
      form.append(
        "File",
        new Blob([new Uint8Array(bytes)], { type: tipoDaImagem(nome, bytes) }),
        nome,
      );
      form.append("OrganizationId", org);
      try {
        const r = await gravar<{ id: string }>(
          "POST",
          "/organization-files/",
          form,
          `Enviar a foto ${nome}`,
        );
        fotoIds.push(r.id);
      } catch (e) {
        throw new ErroBotUtalk(
          `${(e as Error).message} A etiqueta "${etiqueta.name}" já existe e será reaproveitada; ${fotoIds.length} foto(s) enviada(s) ficaram nos arquivos do uTalk.`,
        );
      }
    }

    progresso("Criando o bot…");
    const corpo = corpoDoBotNovo(
      modelo,
      {
        titulo: p.titulo,
        gatilho: p.gatilho,
        etiquetaAntigaId: antiga?.id ?? null,
        etiquetaNovaId: etiqueta.id,
        fotoIds,
        texto: p.texto,
      },
      org,
    );
    const criado = await gravar<{ id?: string; bot?: { id?: string } }>(
      "POST",
      "/bots/flowchart/",
      JSON.stringify(corpo),
      "Criar o bot",
    );
    const botId = criado.id ?? criado.bot?.id;
    if (!botId)
      throw new ErroBotUtalk("O uTalk não devolveu o id do bot criado.");
    const registro: RegistroBot = {
      veiculo_id: veiculoId,
      bot_id: botId,
      etiqueta_id: etiqueta.id,
      titulo: p.titulo,
      gatilho: p.gatilho,
    };
    deps.registrar(registro);

    // A cópia mantém os ids dos passos do modelo: o início do bot novo tem o id do início do modelo.
    try {
      await gravarLigacao(org, primeiro.id!, botId, passos.inicio.id, p.frase);
    } catch (e) {
      throw new ErroBotUtalk(
        `O bot "${p.titulo}" foi criado, mas não consegui ligá-lo no ${TITULO_PRIMEIRO_CONTATO}: ${(e as Error).message} Use "Ligar no ${TITULO_PRIMEIRO_CONTATO}" para tentar de novo.`,
      );
    }
    progresso(`Bot criado e ligado no ${TITULO_PRIMEIRO_CONTATO}.`);
    return { ...registro, url: URL_EDITOR_BOT + botId };
  }

  /** Situação da ligação do bot já criado do veículo (null se o app ainda não criou o bot). */
  async function ligacao(veiculoId: number) {
    const registro = deps.registro(veiculoId);
    if (!registro) return null;
    const org = await organizacao();
    const bots = await todas<BotUtalk>("/bots/", org);
    if (!bots.some((b) => b.id === registro.bot_id))
      return { existe: false, ligado: false, pendencias: [] as string[] };
    const primeiro = await lerPrimeiroContato(org, bots);
    return {
      existe: true,
      ligado: ligadoNoPrimeiroContato(primeiro, registro.bot_id),
      pendencias: problemasDoPrimeiroContato(primeiro, bots),
    };
  }

  /** Liga no PRIMEIRO CONTATO o bot já criado do veículo (quando a ligação falhou ou foi desfeita). */
  async function ligar(veiculoId: number) {
    const registro = deps.registro(veiculoId);
    const v = deps.veiculo(veiculoId);
    if (!registro || !v)
      throw new ErroBotUtalk("Crie o bot do veículo antes de ligar.");
    const org = await organizacao();
    const bots = await todas<BotUtalk>("/bots/", org);
    const primeiro = await lerPrimeiroContato(org, bots);
    const problemas = problemasDoPrimeiroContato(primeiro, bots);
    if (problemas.length) throw new ErroBotUtalk(problemas.join(" "));
    const bot = await lerBot(org, registro.bot_id, "O bot do carro");
    await gravarLigacao(
      org,
      primeiro.id!,
      registro.bot_id,
      localizarPassos(bot).inicio.id,
      fraseDoVeiculo(v, registro.titulo),
    );
    progresso(`Bot ligado no ${TITULO_PRIMEIRO_CONTATO}.`);
    return true;
  }

  /**
   * Bot do uTalk do veículo para remover: o que o app criou (registro) ou, para bots feitos à mão,
   * o que tem o título ou o gatilho do carro. Null se não houver nenhum.
   */
  async function alvoDaRemocao(veiculoId: number) {
    const v = deps.veiculo(veiculoId);
    if (!v) throw new ErroBotUtalk("Veículo não encontrado.");
    const registro = deps.registro(veiculoId);
    const org = await organizacao();
    const bots = await todas<BotUtalk>("/bots/", org);
    const nomes = nomesDoBot(v);
    const bot = registro
      ? bots.find((b) => b.id === registro.bot_id)
      : botComMesmoNome(bots, nomes.titulo, nomes.gatilho);
    return { org, bots, bot: bot?.id ? bot : null, registro };
  }

  /** O que "Remover do uTalk" vai apagar (para a confirmação); null se o carro não tem bot. */
  async function previaRemocao(veiculoId: number) {
    const { org, bots, bot } = await alvoDaRemocao(veiculoId);
    if (!bot) return null;
    const primeiro = await lerPrimeiroContato(org, bots);
    return {
      botId: bot.id!,
      titulo: bot.title,
      ligado: ligadoNoPrimeiroContato(primeiro, bot.id!),
    };
  }

  /**
   * Carro vendido: tira o bot do PRIMEIRO CONTATO (passo "Iniciar bot" e frase) e depois apaga o bot.
   * Nessa ordem o PRIMEIRO CONTATO nunca fica apontando para um bot apagado. A etiqueta e as fotos
   * ficam no uTalk. `botId` é o confirmado pelo usuário na prévia.
   */
  async function remover(veiculoId: number, botId: string) {
    const { org, bots, bot, registro } = await alvoDaRemocao(veiculoId);
    if (!bot || bot.id !== botId) {
      if (registro?.bot_id === botId) deps.esquecer(veiculoId);
      throw new ErroBotUtalk(
        "O bot deste carro não está mais no uTalk (ou mudou). Abra a ficha de novo para conferir.",
      );
    }
    const primeiro = await lerPrimeiroContato(org, bots);
    const corpo = corpoSemLigacao(primeiro, botId);
    if (corpo) {
      progresso(`Tirando do ${TITULO_PRIMEIRO_CONTATO}…`);
      await gravar(
        "PUT",
        `/bots/flowchart/${primeiro.id}/?organizationId=${encodeURIComponent(org)}`,
        JSON.stringify(corpo),
        `Tirar do ${TITULO_PRIMEIRO_CONTATO}`,
      );
    }
    progresso(`Apagando o bot "${bot.title}"…`);
    try {
      await gravar(
        "DELETE",
        `/bots/${botId}/?organizationId=${encodeURIComponent(org)}`,
        null,
        "Apagar o bot",
      );
    } catch (e) {
      throw new ErroBotUtalk(
        `${corpo ? `O bot já saiu do ${TITULO_PRIMEIRO_CONTATO}, mas ` : ""}não consegui apagá-lo: ${(e as Error).message} Tente "Remover do uTalk" de novo.`,
      );
    }
    deps.esquecer(veiculoId);
    progresso(`Bot "${bot.title}" removido do uTalk.`);
    return { titulo: bot.title };
  }

  return {
    previa,
    criar,
    testarModelo,
    ligacao,
    ligar,
    previaRemocao,
    remover,
  };
}
