/**
 * Testes (Vitest) de src/main/crm/utalk-bots.ts: prévia, criação do bot do carro e ligação no
 * PRIMEIRO CONTATO pela API interna do uTalk, com `fetch` falso (sem rede): ordem das chamadas,
 * etiqueta reaproveitada, login recusado, bot repetido, bots apagados no PRIMEIRO CONTATO e
 * gravações sem nova tentativa.
 */
import { describe, expect, it } from "vitest";
import modeloJson from "./fixtures/utalk-bot-modelo.json";
import primeiroJson from "./fixtures/utalk-primeiro-contato.json";
import {
  BASE_INTERNA,
  criarBotsUtalk,
  tipoDaImagem,
  type DepsBotsUtalk,
  type RegistroBot,
} from "../src/main/crm/utalk-bots";

const json = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status });

const DES =
  "# ANUNCIO\n\n## MENSAGEM PRONTA\n\nOlá! tenho interesse: Fiat Strada 2023\n\n---\n\n## MENSAGEM PARA O WHATSAPP\n\nFiat Strada 2023.\n\n*VALOR: R$ 99.900,00*\n";

type Chamada = { metodo: string; caminho: string; corpo: unknown };
type BotResumo = { id: string; title: string; manualTriggers?: string[] };

/** Bots que existem no uTalk falso por padrão: o PRIMEIRO CONTATO e o bot antigo que ele dispara. */
const BOTS_PADRAO: BotResumo[] = [
  { id: "PrimeiroCont001", title: "PRIMEIRO CONTATO" },
  { id: "BotAntigo00001", title: "Marca Ficticia Carro Antigo 2019" },
];

/** uTalk falso: responde pelo método e caminho e guarda as chamadas. */
function utalkFalso(
  opcoes: {
    etiquetas?: { id: string; name: string; emoji?: string }[];
    bots?: BotResumo[];
    primeiro?: unknown;
    status?: Partial<Record<string, number>>;
  } = {},
) {
  const chamadas: Chamada[] = [];
  let foto = 0;
  const buscar: DepsBotsUtalk["buscar"] = async (url, init) => {
    const u = new URL(url);
    const caminho = u.pathname.replace(new URL(BASE_INTERNA).pathname, "");
    const metodo = init.method ?? "GET";
    const corpo =
      typeof init.body === "string"
        ? JSON.parse(init.body)
        : init.body instanceof FormData
          ? Object.fromEntries(
              [...init.body.entries()].map(([k, v]) => [
                k,
                typeof v === "string" ? v : `arquivo:${(v as File).name}`,
              ]),
            )
          : null;
    chamadas.push({ metodo, caminho, corpo });
    expect(init.credentials).toBe("include");
    const st = opcoes.status?.[`${metodo} ${caminho}`];
    if (st) return json({ title: "falhou" }, st);
    if (caminho === "/members/me/")
      return json({ organizations: [{ id: "Org1", active: true }] });
    if (caminho === "/bots/")
      return json({ items: opcoes.bots ?? BOTS_PADRAO });
    if (caminho === "/bots/PrimeiroCont001/" && metodo === "GET")
      return json(opcoes.primeiro ?? primeiroJson);
    if (caminho.startsWith("/bots/") && metodo === "GET")
      return json(modeloJson);
    if (caminho === "/tags/" && metodo === "GET")
      return json({
        items: opcoes.etiquetas ?? [
          { id: "EtiquetaFixa001", name: "1 CALL" },
          { id: "EtiquetaCarro01", name: "Carro Teste 2020", emoji: "🚘" },
        ],
      });
    if (caminho === "/tags/")
      return json({ id: "EtiquetaNova001", name: "Strada 2023" });
    if (caminho === "/organization-files/") return json({ id: `F${++foto}` });
    if (caminho === "/bots/flowchart/")
      return json({ id: "BotNovo0000001", title: "x" });
    if (caminho.startsWith("/bots/") && metodo === "DELETE")
      return json({ bot: {} });
    if (caminho === "/bots/flowchart/PrimeiroCont001/" && metodo === "PUT")
      return json({ title: "PRIMEIRO CONTATO" });
    return json({}, 404);
  };
  return { buscar, chamadas };
}

function servico(
  buscar: DepsBotsUtalk["buscar"],
  extra: Partial<DepsBotsUtalk> = {},
) {
  const registros: RegistroBot[] = [];
  const bots = criarBotsUtalk({
    buscar,
    veiculo: () => ({
      id: 7,
      nome: "Fiat Strada",
      ano: "2023",
      pasta: "C:/estoque/7_FIAT_STRADA",
      des_md: DES,
    }),
    fotos: () => [
      "C:/estoque/7_FIAT_STRADA/FOTOS/1.jpg",
      "C:/estoque/7_FIAT_STRADA/FOTOS/2.jpg",
    ],
    lerArquivo: () => new Uint8Array([0xff, 0xd8, 0xff]),
    modeloId: () => "BotModeloFict01",
    registro: () => registros[registros.length - 1] ?? null,
    registrar: (r) => registros.push(r),
    esquecer: (id) => {
      const i = registros.findIndex((r) => r.veiculo_id === id);
      if (i >= 0) registros.splice(i, 1);
    },
    novoId: () => "PassoNovo000001",
    ...extra,
  });
  return { bots, registros };
}

const escritas = (chamadas: Chamada[]) =>
  chamadas.filter((c) => c.metodo !== "GET");

describe("prévia do bot", () => {
  it("monta nomes, fotos, texto e frase sem criar nada", async () => {
    const u = utalkFalso();
    const { bots } = servico(u.buscar);
    const p = await bots.previa(7);
    expect(p).toMatchObject({
      titulo: "Fiat Strada 2023",
      gatilho: "Strada 2023",
      etiquetaExiste: false,
      fotos: ["1.jpg", "2.jpg"],
      texto: "Fiat Strada 2023.\n\n*VALOR: R$ 99.900,00*",
      frase: "Olá! tenho interesse: Fiat Strada 2023",
      pendencias: [],
    });
    expect(escritas(u.chamadas)).toEqual([]);
  });

  it("leva só as 10 primeiras fotos (limite do uTalk) e mostra as que ficam de fora", async () => {
    const u = utalkFalso();
    const { bots } = servico(u.buscar, {
      fotos: () =>
        Array.from({ length: 12 }, (_, i) => `C:/p/FOTOS/${i + 1}.jpg`),
    });
    const p = await bots.previa(7);
    expect(p.fotos).toEqual(
      Array.from({ length: 10 }, (_, i) => `${i + 1}.jpg`),
    );
    expect(p.fotosDeFora).toEqual(["11.jpg", "12.jpg"]);
    expect(p.pendencias).toEqual([]);
  });

  it("lista o que falta: modelo, texto e fotos", async () => {
    const { bots } = servico(utalkFalso().buscar, {
      modeloId: () => null,
      fotos: () => [],
      veiculo: () => ({
        id: 7,
        nome: "Fiat Strada",
        ano: "2023",
        pasta: "C:/p",
        des_md: null,
      }),
    });
    const p = await bots.previa(7);
    expect(p.pendencias.join(" ")).toMatch(/texto do carro/);
    expect(p.pendencias.join(" ")).toMatch(/fotos numeradas/);
    expect(p.pendencias.join(" ")).toMatch(/bot modelo/);
  });

  it("bloqueia quando já existe bot com o mesmo gatilho", async () => {
    const { bots } = servico(
      utalkFalso({
        bots: [
          ...BOTS_PADRAO,
          {
            id: "BotStrada00001",
            title: "Fiat Strada 2023 antigo",
            manualTriggers: ["Strada 2023"],
          },
        ],
      }).buscar,
    );
    const p = await bots.previa(7);
    expect(p.pendencias.join(" ")).toMatch(/Já existe no uTalk/);
    await expect(bots.criar(7, {})).rejects.toThrow(/Já existe no uTalk/);
  });

  it("bloqueia quando o PRIMEIRO CONTATO dispara bot apagado", async () => {
    const u = utalkFalso({ bots: [BOTS_PADRAO[0]] });
    const { bots } = servico(u.buscar);
    const p = await bots.previa(7);
    expect(p.pendencias.join(" ")).toMatch(/1 bot\(s\) que não existem mais/);
    await expect(bots.criar(7, {})).rejects.toThrow(/não existem mais/);
    expect(escritas(u.chamadas)).toEqual([]);
  });

  it("avisa quando não há PRIMEIRO CONTATO", async () => {
    const { bots } = servico(
      utalkFalso({ bots: [{ id: "X1234567", title: "Outro" }] }).buscar,
    );
    await expect(bots.previa(7)).rejects.toThrow(/PRIMEIRO CONTATO/);
  });

  it("explica quando o login do app não vale", async () => {
    const { bots } = servico(
      utalkFalso({ status: { "GET /members/me/": 401 } }).buscar,
    );
    await expect(bots.previa(7)).rejects.toThrow(/aba Atendimento/);
  });
});

describe("criação do bot", () => {
  it("cria etiqueta, envia as fotos, cria o bot e liga no PRIMEIRO CONTATO", async () => {
    const u = utalkFalso();
    const { bots, registros } = servico(u.buscar);
    const r = await bots.criar(7, {});
    const e = escritas(u.chamadas);
    expect(e.map((c) => `${c.metodo} ${c.caminho}`)).toEqual([
      "POST /tags/",
      "POST /organization-files/",
      "POST /organization-files/",
      "POST /bots/flowchart/",
      "PUT /bots/flowchart/PrimeiroCont001/",
    ]);
    expect(e[0].corpo).toMatchObject({
      Name: "Strada 2023",
      Emoji: "🚘",
      OrganizationId: "Org1",
    });
    expect(e[1].corpo).toEqual({
      File: "arquivo:1.jpg",
      OrganizationId: "Org1",
    });
    const bot = e[3].corpo as {
      Title: string;
      Steps: { Id: string; [k: string]: unknown }[];
    };
    expect(bot.Title).toBe("Fiat Strada 2023");
    const passo = (id: string) => bot.Steps.find((s) => s.Id === id)!;
    expect(passo("PassoFotos00001").OrganizationFileIds).toEqual(["F1", "F2"]);
    expect(passo("PassoEtiquetas1").ContactTags).toEqual([
      "EtiquetaFixa001",
      "EtiquetaNova001",
    ]);
    const primeiro = e[4].corpo as {
      Steps: { Id: string; [k: string]: unknown }[];
    };
    expect(
      primeiro.Steps.find((s) => s.Id === "PassoNovo000001"),
    ).toMatchObject({
      _t: "CreateStartManualEntryActionModel",
      BotId: "BotNovo0000001",
      ManualEventId: "PassoInicio0001",
    });
    expect(r.url).toBe(
      "https://app-utalk.umbler.com/settings/bots/editor/BotNovo0000001",
    );
    expect(registros).toEqual([
      {
        veiculo_id: 7,
        bot_id: "BotNovo0000001",
        etiqueta_id: "EtiquetaNova001",
        titulo: "Fiat Strada 2023",
        gatilho: "Strada 2023",
      },
    ]);
  });

  it("reaproveita a etiqueta que já existe", async () => {
    const u = utalkFalso({
      etiquetas: [
        { id: "EtiquetaFixa001", name: "1 CALL" },
        { id: "EtiquetaCarro01", name: "Carro Teste 2020", emoji: "🚘" },
        { id: "EtiquetaStrada1", name: "strada  2023" },
      ],
    });
    const { bots } = servico(u.buscar);
    const r = await bots.criar(7, {});
    expect(
      u.chamadas.some((c) => c.metodo === "POST" && c.caminho === "/tags/"),
    ).toBe(false);
    expect(r.etiqueta_id).toBe("EtiquetaStrada1");
  });

  it("não repete o envio de foto que falhou e conta o que já foi feito", async () => {
    const u = utalkFalso({ status: { "POST /organization-files/": 500 } });
    const { bots, registros } = servico(u.buscar);
    await expect(bots.criar(7, {})).rejects.toThrow(
      /Enviar a foto 1\.jpg: erro 500.*0 foto\(s\) enviada/,
    );
    expect(
      u.chamadas.filter((c) => c.caminho === "/organization-files/"),
    ).toHaveLength(1);
    expect(registros).toEqual([]);
  });

  it("guarda o bot e explica quando só a ligação falhou", async () => {
    const u = utalkFalso({
      status: { "PUT /bots/flowchart/PrimeiroCont001/": 400 },
    });
    const { bots, registros } = servico(u.buscar);
    await expect(bots.criar(7, {})).rejects.toThrow(
      /foi criado, mas não consegui ligá-lo.*Ligar no PRIMEIRO CONTATO/,
    );
    expect(registros).toHaveLength(1);
  });
});

describe("ligação no PRIMEIRO CONTATO", () => {
  const registro: RegistroBot = {
    veiculo_id: 7,
    bot_id: "BotNovo0000001",
    etiqueta_id: "EtiquetaNova001",
    titulo: "Fiat Strada 2023",
    gatilho: "Strada 2023",
  };
  const comBotNovo = [
    ...BOTS_PADRAO,
    { id: "BotNovo0000001", title: "Fiat Strada 2023" },
  ];

  it("diz se o bot criado está ligado, sem gravar nada", async () => {
    const u = utalkFalso({ bots: comBotNovo });
    const { bots } = servico(u.buscar, { registro: () => registro });
    expect(await bots.ligacao(7)).toEqual({
      existe: true,
      ligado: false,
      pendencias: [],
    });
    expect(escritas(u.chamadas)).toEqual([]);
  });

  it("percebe que o bot foi apagado no uTalk", async () => {
    const { bots } = servico(utalkFalso().buscar, {
      registro: () => registro,
    });
    expect(await bots.ligacao(7)).toMatchObject({ existe: false });
  });

  it("liga o bot já criado e não liga duas vezes", async () => {
    const u = utalkFalso({ bots: comBotNovo });
    const { bots } = servico(u.buscar, { registro: () => registro });
    await bots.ligar(7);
    expect(escritas(u.chamadas).map((c) => c.caminho)).toEqual([
      "/bots/flowchart/PrimeiroCont001/",
    ]);
    const corpo = escritas(u.chamadas)[0].corpo as {
      Steps: { _t: string; Options?: { Pattern: string }[] }[];
    };
    const regex = corpo.Steps.find((s) => s._t === "CreateRegexStepModel")!;
    expect(regex.Options!.map((o) => o.Pattern)).toEqual([
      "Olá! tenho interesse: Marca Ficticia Carro Antigo 2019",
      "(?s)Olá! tenho interesse: Fiat Strada 2023",
      ".*",
    ]);

    // Com a ligação já feita, não grava de novo.
    const ligado = structuredClone(primeiroJson) as {
      bot: { steps: Record<string, unknown>[] };
    };
    ligado.bot.steps.push({
      ...ligado.bot.steps[2],
      id: "PassoNovo000001",
      botId: "BotNovo0000001",
    });
    (ligado.bot.steps[1].options as unknown[]).splice(1, 0, {
      target: "Content",
      pattern: "(?s)Olá! tenho interesse: Fiat Strada 2023",
      stepId: "PassoNovo000001",
    });
    const u2 = utalkFalso({ bots: comBotNovo, primeiro: ligado });
    await servico(u2.buscar, { registro: () => registro }).bots.ligar(7);
    expect(escritas(u2.chamadas)).toEqual([]);
  });
});

describe("remoção do carro vendido", () => {
  const registro: RegistroBot = {
    veiculo_id: 7,
    bot_id: "BotAntigo00001",
    etiqueta_id: "EtiquetaCarro01",
    titulo: "Marca Ficticia Carro Antigo 2019",
    gatilho: "Carro Antigo 2019",
  };

  it("tira do PRIMEIRO CONTATO antes de apagar o bot e esquece o registro", async () => {
    const u = utalkFalso();
    const { bots, registros } = servico(u.buscar);
    registros.push(registro);
    expect(await bots.previaRemocao(7)).toEqual({
      botId: "BotAntigo00001",
      titulo: "Marca Ficticia Carro Antigo 2019",
      ligado: true,
    });
    await bots.remover(7, "BotAntigo00001");
    const e = escritas(u.chamadas);
    expect(e.map((c) => `${c.metodo} ${c.caminho}`)).toEqual([
      "PUT /bots/flowchart/PrimeiroCont001/",
      "DELETE /bots/BotAntigo00001/",
    ]);
    const corpo = e[0].corpo as {
      Steps: { Id: string; Options?: { Pattern: string }[] }[];
    };
    expect(corpo.Steps.some((s) => s.Id === "PassoIniciar001")).toBe(false);
    expect(
      corpo.Steps.find((s) => s.Id === "PassoRegex00001")!.Options!.map(
        (o) => o.Pattern,
      ),
    ).toEqual([".*"]);
    expect(registros).toEqual([]);
  });

  it("acha pelo nome o bot feito à mão", async () => {
    const { bots } = servico(utalkFalso().buscar, {
      veiculo: () => ({
        id: 7,
        nome: "Marca Ficticia Carro Antigo",
        ano: "2019",
        pasta: "C:/p",
        des_md: null,
      }),
    });
    expect(await bots.previaRemocao(7)).toMatchObject({
      botId: "BotAntigo00001",
    });
  });

  it("sem bot do carro não apaga nada", async () => {
    const u = utalkFalso();
    const { bots } = servico(u.buscar);
    expect(await bots.previaRemocao(7)).toBeNull();
    await expect(bots.remover(7, "BotAntigo00001")).rejects.toThrow(
      /não está mais no uTalk/,
    );
    expect(escritas(u.chamadas)).toEqual([]);
  });

  it("explica quando o bot saiu do PRIMEIRO CONTATO mas não foi apagado", async () => {
    const u = utalkFalso({ status: { "DELETE /bots/BotAntigo00001/": 500 } });
    const { bots, registros } = servico(u.buscar);
    registros.push(registro);
    await expect(bots.remover(7, "BotAntigo00001")).rejects.toThrow(
      /já saiu do PRIMEIRO CONTATO, mas não consegui apagá-lo/,
    );
    expect(registros).toHaveLength(1);
  });
});

describe("tipo da imagem", () => {
  it("usa os bytes, não a extensão", () => {
    expect(
      tipoDaImagem("1.jpeg", new Uint8Array([0x89, 0x50, 0x4e, 0x47])),
    ).toBe("image/png");
    expect(tipoDaImagem("1.png", new Uint8Array([0xff, 0xd8, 0xff]))).toBe(
      "image/jpeg",
    );
  });
});
