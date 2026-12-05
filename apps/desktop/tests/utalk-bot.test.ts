/**
 * Testes (Vitest) de src/shared/utalk-bot.ts: nomes do bot do carro, leitura do bot modelo e
 * montagem do corpo de criação (só título, gatilho, etiqueta do carro, fotos e texto mudam) e da
 * ligação no PRIMEIRO CONTATO.
 */
import { describe, expect, it } from "vitest";
import modeloJson from "./fixtures/utalk-bot-modelo.json";
import primeiroJson from "./fixtures/utalk-primeiro-contato.json";
import {
  botComMesmoNome,
  botsApagadosNoPrimeiroContato,
  corpoComLigacao,
  corpoDoBotNovo,
  corpoSemLigacao,
  ligadoNoPrimeiroContato,
  mensagemPronta,
  novoIdDePasso,
  padraoDaFrase,
  ehFotoNumerada,
  etiquetaDoCarroNoModelo,
  idDoBotDoLink,
  localizarPassos,
  nomesDoBot,
  semMarca,
  textoWhatsApp,
  type BotUtalk,
} from "../src/shared/utalk-bot";

const modelo = () => structuredClone(modeloJson.bot) as BotUtalk;

describe("nomes do bot", () => {
  it("segue o padrão título com marca e gatilho sem a marca", () => {
    expect(nomesDoBot({ nome: "Volkswagen Saveiro", ano: "2022" })).toEqual({
      titulo: "Volkswagen Saveiro 2022",
      gatilho: "Saveiro 2022",
      etiqueta: "Saveiro 2022",
    });
  });

  it("usa o ano-modelo e limpa espaços repetidos", () => {
    expect(nomesDoBot({ nome: "Jeep  Renegade ", ano: "2016/2017" })).toEqual({
      titulo: "Jeep Renegade 2017",
      gatilho: "Renegade 2017",
      etiqueta: "Renegade 2017",
    });
  });

  it("reconhece marcas de duas palavras e nome de uma palavra", () => {
    expect(semMarca("Land Rover Discovery Sport")).toBe("Discovery Sport");
    expect(semMarca("Mercedes-Benz C180")).toBe("C180");
    expect(semMarca("Strada")).toBe("Strada");
  });
});

describe("link do bot modelo", () => {
  it("extrai o id do link do editor ou aceita o id", () => {
    expect(
      idDoBotDoLink(
        "https://app-utalk.umbler.com/settings/bots/editor/BotFicticio_0001",
      ),
    ).toBe("BotFicticio_0001");
    expect(idDoBotDoLink("  BotFicticio_0001 ")).toBe("BotFicticio_0001");
    expect(idDoBotDoLink("https://exemplo.com/qualquer")).toBeNull();
  });
});

describe("bot modelo", () => {
  it("acha início, etiquetas, fotos e texto pela cadeia de passos", () => {
    const p = localizarPassos(modelo());
    expect(p.inicio.id).toBe("PassoInicio0001");
    expect(p.etiquetas.id).toBe("PassoEtiquetas1");
    expect(p.fotos.id).toBe("PassoFotos00001");
    expect(p.texto.id).toBe("PassoTexto00001");
    expect(p.ordem).toHaveLength(8);
  });

  it("explica quando o modelo não tem o texto do carro", () => {
    const m = modelo();
    m.steps = m.steps.filter((s) => s.id !== "PassoTexto00001");
    m.steps.find((s) => s.id === "PassoEspera0001")!.nextStepId =
      "PassoEndereco01";
    expect(() => localizarPassos(m)).toThrow(/texto do carro/);
  });

  it("acha a etiqueta do carro pelo nome do gatilho", () => {
    const p = localizarPassos(modelo());
    const etiquetas = [
      { id: "EtiquetaFixa001", name: "1 CALL", emoji: "🔥" },
      { id: "EtiquetaCarro01", name: "Carro Teste 2020", emoji: "🚘" },
    ];
    expect(etiquetaDoCarroNoModelo(p, etiquetas)?.id).toBe("EtiquetaCarro01");
  });
});

describe("corpo do bot novo", () => {
  const trocas = {
    titulo: "Fiat Strada 2023",
    gatilho: "Strada 2023",
    etiquetaAntigaId: "EtiquetaCarro01",
    etiquetaNovaId: "EtiquetaNova001",
    fotoIds: ["F1", "F2", "F3"],
    texto: "Fiat Strada 2023.\n\n*VALOR: R$ 99.900,00*",
  };

  it("troca só título, gatilho, etiqueta do carro, fotos e texto", () => {
    const c = corpoDoBotNovo(modelo(), trocas, "Org1");
    expect(c).toMatchObject({
      Title: "Fiat Strada 2023",
      OrganizationId: "Org1",
      Trigger: "ChatCreated",
      ChannelIds: [],
      GroupIds: [],
      Order: 1,
      Final: false,
    });
    const passo = (id: string) => c.Steps.find((s) => s.Id === id)!;
    expect(passo("PassoInicio0001")).toMatchObject({
      _t: "CreateFlowchartBotManualStartedEventModel",
      TriggerName: "Strada 2023",
      NextStepId: "PassoSaudacao01",
      Position: { X: 0, Y: 0 },
    });
    expect(passo("PassoEtiquetas1").ContactTags).toEqual([
      "EtiquetaFixa001",
      "EtiquetaNova001",
    ]);
    expect(passo("PassoFotos00001").OrganizationFileIds).toEqual([
      "F1",
      "F2",
      "F3",
    ]);
    expect(passo("PassoTexto00001").Message).toBe(trocas.texto);
    // O resto fica como no modelo (saudação, espera, endereço e áudio).
    expect(passo("PassoSaudacao01").Message).toBe("Olá! Tudo bem?");
    expect(passo("PassoEspera0001")).toMatchObject({
      _t: "CreateWaitingActionModel",
      Interval: {
        _t: "WaitingActionFixedIntervalModel",
        Interval: "00:00:30",
      },
    });
    expect(passo("PassoAudio00001")).toMatchObject({
      OrganizationFileIds: ["AudioFixo000001"],
      WaitForDelivery: true,
      ConfirmationTimeout: "00:02:00",
    });
    expect(c.Steps.every((s) => !("CreatedAtUTC" in s))).toBe(true);
  });

  it("não altera o modelo lido", () => {
    const m = modelo();
    corpoDoBotNovo(m, trocas, "Org1");
    expect(m).toEqual(modeloJson.bot);
  });
});

describe("apoio", () => {
  it("pega o texto do WhatsApp do DES.md", () => {
    const des =
      "# ANUNCIO\n\n## MENSAGEM PRONTA\n\nOlá! tenho interesse\n\n---\n\n## MENSAGEM PARA O WHATSAPP\n\nCarro 2020.\n\n*VALOR: R$ 1,00*\n";
    expect(textoWhatsApp(des)).toBe("Carro 2020.\n\n*VALOR: R$ 1,00*");
    expect(textoWhatsApp(null)).toBe("");
  });

  it("só aceita fotos numeradas", () => {
    expect(
      ["1.jpg", "10.JPEG", "2.png", "capa.jpg", "1_sem_fundo.png"].filter(
        ehFotoNumerada,
      ),
    ).toEqual(["1.jpg", "10.JPEG", "2.png"]);
  });

  it("acha bot existente com o mesmo título ou gatilho", () => {
    const bots = [modelo()];
    expect(botComMesmoNome(bots, "outro", "carro teste 2020")).not.toBeNull();
    expect(botComMesmoNome(bots, "Outro", "Outro 2021")).toBeNull();
  });
});

describe("PRIMEIRO CONTATO", () => {
  const primeiro = () => structuredClone(primeiroJson.bot) as BotUtalk;
  const ligacao = {
    botId: "BotNovo0000001",
    eventoId: "PassoInicio0001",
    frase: "Olá! tenho interesse: Fiat Strada 1.3 (2023)",
    novoId: "PassoNovo000001",
  };

  it("põe a frase antes do resto e cria o passo que dispara o bot", () => {
    const c = corpoComLigacao(primeiro(), ligacao);
    expect(c).toMatchObject({
      Title: "PRIMEIRO CONTATO",
      Trigger: "ChatCreated",
      ChannelIds: ["CanalFicticio01"],
      Order: -100,
      Active: true,
      Final: false,
      UpdateManualStartReferences: false,
    });
    const regex = c.Steps.find((s) => s.Id === "PassoRegex00001")!;
    expect(regex._t).toBe("CreateRegexStepModel");
    expect(regex.Options).toEqual([
      {
        Target: "Content",
        Pattern: "Olá! tenho interesse: Marca Ficticia Carro Antigo 2019",
        StepId: "PassoIniciar001",
      },
      {
        Target: "Content",
        Pattern: "(?s)Olá! tenho interesse: Fiat Strada 1\\.3 \\(2023\\)",
        StepId: "PassoNovo000001",
      },
      { Target: "Content", Pattern: ".*", StepId: "PassoResto00001" },
    ]);
    expect(c.Steps.find((s) => s.Id === "PassoNovo000001")).toEqual({
      _t: "CreateStartManualEntryActionModel",
      BotId: "BotNovo0000001",
      ManualEventId: "PassoInicio0001",
      InitialData: {},
      Schedule: null,
      NextStepId: null,
      ChannelId: null,
      Parallel: false,
      Position: { X: 950, Y: 350 },
      Id: "PassoNovo000001",
    });
    expect(c.Steps).toHaveLength(5);
  });

  it("não altera o bot lido", () => {
    const p = primeiro();
    corpoComLigacao(p, ligacao);
    expect(p).toEqual(primeiroJson.bot);
  });

  it("sabe se o bot já está ligado e acha bots apagados", () => {
    expect(ligadoNoPrimeiroContato(primeiro(), "BotAntigo00001")).toBe(true);
    expect(ligadoNoPrimeiroContato(primeiro(), "BotNovo0000001")).toBe(false);
    expect(
      botsApagadosNoPrimeiroContato(primeiro(), new Set(["PrimeiroCont001"])),
    ).toEqual(["BotAntigo00001"]);
  });

  it("explica quando o PRIMEIRO CONTATO não tem o Regex", () => {
    const p = primeiro();
    p.steps = p.steps.filter((s) => s._t !== "RegexStepModel");
    expect(() => corpoComLigacao(p, ligacao)).toThrow(/Regex/);
  });

  it("frase, padrão e id de passo", () => {
    expect(
      mensagemPronta(
        "# ANUNCIO\n\n## MENSAGEM PRONTA\n\nOlá! tenho interesse: Fiat Strada 2023\n",
      ),
    ).toBe("Olá! tenho interesse: Fiat Strada 2023");
    expect(padraoDaFrase(" Olá! tenho interesse: HB20 ")).toBe(
      "(?s)Olá! tenho interesse: HB20",
    );
    expect(novoIdDePasso()).toMatch(/^[A-Za-z0-9_-]{16}$/);
    // ObjectId em base64url com a data no começo, como os ids reais do uTalk.
    const agora = Date.UTC(2026, 11, 5, 19, 5, 49);
    const id = novoIdDePasso(() => 0.5, agora);
    const bytes = Uint8Array.from(
      atob(id.replace(/-/g, "+").replace(/_/g, "/")),
      (c) => c.charCodeAt(0),
    );
    expect(bytes.length).toBe(12);
    expect(new DataView(bytes.buffer).getUint32(0) * 1000).toBe(agora);
    expect(id.startsWith("axRgj")).toBe(true);
    expect(novoIdDePasso(() => 0.5, agora)).not.toBe(id);
  });
  it("tira a frase e o passo do bot do carro e mantém o resto", () => {
    const c = corpoSemLigacao(primeiro(), "BotAntigo00001")!;
    expect(c.Steps.map((s) => s.Id)).toEqual([
      "PassoChegada001",
      "PassoRegex00001",
      "PassoResto00001",
    ]);
    expect(c.Steps[1].Options).toEqual([
      { Target: "Content", Pattern: ".*", StepId: "PassoResto00001" },
    ]);
    expect(corpoSemLigacao(primeiro(), "OutroBot000001")).toBeNull();
  });
});
