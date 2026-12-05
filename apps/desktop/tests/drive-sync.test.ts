/** Testes do motor de sincronização com duas pastas temporárias e dados fictícios. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { migrarVinculoDrive } from "../src/main/drive/migrate";
import { criarSincronizacao } from "../src/main/drive/sync";
import { MIGRACOES } from "../src/main/studio/schema";

const CARRO = "111_FORD_KA_ABC1D23";
let raiz: string;
let drive: string;
let local: string;
let conflitos: string;
let db: DatabaseSync;

beforeEach(() => {
  raiz = fs.mkdtempSync(path.join(os.tmpdir(), "soul-drive-"));
  drive = path.join(raiz, "drive");
  local = path.join(raiz, "local");
  conflitos = path.join(raiz, "conflitos");
  fs.mkdirSync(drive);
  db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE config(chave TEXT PRIMARY KEY, valor TEXT)");
  db.exec(MIGRACOES.find((m) => m.versao === 8)!.sql);
});
afterEach(() => {
  db.close();
  fs.rmSync(raiz, { recursive: true, force: true });
});

function sincronizacao(emitir: (n: string, c: unknown) => void = () => {}) {
  let anterior = "";
  return criarSincronizacao({
    banco: () => db,
    pastaDrive: () => drive,
    estoqueLocal: () => local,
    pastaConflitos: () => conflitos,
    raizAnterior: () => anterior,
    lembrarRaiz: (r) => (anterior = r),
    emitir,
    espacoLivre: async () => Number.MAX_SAFE_INTEGER,
  });
}

/** Grava com uma data própria, para a mudança não depender do relógio. */
let relogio = 1_700_000_000;
function gravar(base: string, rel: string, texto: string) {
  const arquivo = path.join(base, rel);
  fs.mkdirSync(path.dirname(arquivo), { recursive: true });
  fs.writeFileSync(arquivo, texto);
  relogio += 60;
  fs.utimesSync(arquivo, relogio, relogio);
}
const ler = (base: string, rel: string) =>
  fs.readFileSync(path.join(base, rel), "utf8");
const existe = (base: string, rel: string) =>
  fs.existsSync(path.join(base, rel));
/** Caminhos relativos de tudo que foi guardado. */
const guardados = () =>
  fs.existsSync(conflitos)
    ? fs
        .readdirSync(conflitos, { recursive: true, encoding: "utf8" })
        .map((p) => p.replaceAll("\\", "/"))
    : [];

const FOTO = `${CARRO}/FOTOS/1.jpg`;

describe("download", () => {
  it("baixa tudo e não repete na segunda vez", async () => {
    gravar(drive, FOTO, "a");
    gravar(drive, `${CARRO}/DES.md`, "texto");
    const s = sincronizacao();
    expect((await s.baixar()).resumo.baixados).toBe(2);
    expect(ler(local, FOTO)).toBe("a");
    const depois = await s.baixar();
    expect(depois.fase).toBe("concluido");
    expect(depois.resumo.baixados).toBe(0);
  });

  it("atualiza o que mudou no Drive e preserva os dois lados em conflito", async () => {
    gravar(drive, FOTO, "a");
    gravar(drive, `${CARRO}/DES.md`, "v1");
    const s = sincronizacao();
    await s.baixar();
    gravar(drive, FOTO, "bb");
    gravar(drive, `${CARRO}/DES.md`, "do drive");
    gravar(local, `${CARRO}/DES.md`, "editado aqui");
    const r = await s.baixar();
    expect(ler(local, FOTO)).toBe("bb");
    expect(ler(local, `${CARRO}/DES.md`)).toBe("editado aqui");
    expect(r.resumo.conflitos).toEqual([`${CARRO}/DES.md`]);
    expect(guardados().some((p) => p.endsWith("DES.md"))).toBe(true);
    expect((await s.baixar()).resumo.conflitos).toEqual([]);
  });

  it("na primeira vez adota o Drive e guarda a cópia local antiga", async () => {
    gravar(local, FOTO, "antiga");
    gravar(drive, FOTO, "nova do drive");
    const r = await sincronizacao().baixar();
    expect(ler(local, FOTO)).toBe("nova do drive");
    expect(r.resumo.conflitos).toEqual([FOTO]);
    expect(guardados().some((p) => p.includes("locais/"))).toBe(true);
  });

  it("move para a quarentena o que sumiu do Drive, mas não a pasta inteira", async () => {
    gravar(drive, FOTO, "a");
    gravar(drive, `${CARRO}/DES.md`, "v1");
    const s = sincronizacao();
    await s.baixar();
    fs.rmSync(path.join(drive, FOTO));
    expect((await s.baixar()).resumo.removidos).toBe(1);
    expect(existe(local, FOTO)).toBe(false);
    fs.rmSync(path.join(drive, CARRO), { recursive: true });
    expect((await s.baixar()).resumo.removidos).toBe(0);
    expect(existe(local, `${CARRO}/DES.md`)).toBe(true);
  });

  it("pareia a pasta pelo ID do BNDV sem duplicar", async () => {
    gravar(local, "111_FORD_KA_ANTIGO/INFO.md", "x");
    gravar(drive, FOTO, "a");
    await sincronizacao().baixar();
    expect(ler(local, "111_FORD_KA_ANTIGO/FOTOS/1.jpg")).toBe("a");
    expect(existe(local, CARRO)).toBe(false);
  });

  it("não mexe em nada com o Drive indisponível", async () => {
    gravar(local, FOTO, "a");
    fs.rmSync(drive, { recursive: true });
    const r = await sincronizacao().baixar();
    expect(r.fase).toBe("indisponivel");
    expect(ler(local, FOTO)).toBe("a");
  });

  it("cancela sem deixar arquivo parcial", async () => {
    gravar(drive, FOTO, "a");
    const s = sincronizacao((_n, c) => {
      if ((c as { fase: string }).fase === "baixando") s.cancelar();
    });
    expect((await s.baixar()).fase).toBe("cancelado");
    expect(existe(local, FOTO)).toBe(false);
    expect(existe(local, `${FOTO}.parcial`)).toBe(false);
  });
});

describe("envio", () => {
  const tudo = { pastas: [CARRO], removidos: true, conflitos: false };

  it("mostra a prévia e envia novos, alterados e removidos", async () => {
    gravar(drive, FOTO, "a");
    gravar(drive, `${CARRO}/DES.md`, "v1");
    const s = sincronizacao();
    await s.baixar();
    gravar(local, `${CARRO}/DES.md`, "versão 2");
    gravar(local, `${CARRO}/CRIATIVO/arte.png`, "png");
    fs.rmSync(path.join(local, FOTO));

    expect(await s.planejarEnvio()).toMatchObject([
      { pasta: CARRO, novo: 1, alterado: 1, removido: 1, conflito: 0 },
    ]);
    expect(ler(drive, `${CARRO}/DES.md`)).toBe("v1");

    const r = await s.enviar(tudo);
    expect(r.resumo).toMatchObject({ enviados: 2, removidos: 1, erros: [] });
    expect(ler(drive, `${CARRO}/DES.md`)).toBe("versão 2");
    expect(existe(drive, FOTO)).toBe(false);
    const antigos = fs.readdirSync(path.join(drive, "_REMOVIDOS"), {
      recursive: true,
      encoding: "utf8",
    });
    expect(antigos.some((p) => p.endsWith("1.jpg"))).toBe(true);
    expect(await s.planejarEnvio()).toEqual([]);
  });

  it("não substitui arquivo em conflito sem a marcação", async () => {
    gravar(drive, `${CARRO}/DES.md`, "v1");
    const s = sincronizacao();
    await s.baixar();
    gravar(drive, `${CARRO}/DES.md`, "de outra pessoa");
    gravar(local, `${CARRO}/DES.md`, "meu");
    await s.baixar();
    await s.enviar(tudo);
    expect(ler(drive, `${CARRO}/DES.md`)).toBe("de outra pessoa");
    await s.enviar({ ...tudo, conflitos: true });
    expect(ler(drive, `${CARRO}/DES.md`)).toBe("meu");
  });
});

describe("migração do vínculo antigo", () => {
  it("troca estoquePasta por drivePasta e reaponta os veículos", () => {
    db.exec("CREATE TABLE veiculos(pasta TEXT)");
    db.exec("CREATE TABLE estoque_pastas(caminho TEXT)");
    db.prepare("INSERT INTO veiculos VALUES (?)").run(
      `G:\\My Drive\\ESTOQUE\\${CARRO}`,
    );
    let config: Record<string, unknown> = {
      estoquePasta: "G:\\My Drive\\ESTOQUE",
    };
    const deps = {
      lerConfig: () => config,
      gravarConfig: (p: Record<string, unknown>) =>
        (config = { ...config, ...p }),
      banco: () => db,
      estoqueLocal: () => "C:\\Dados\\ESTOQUE",
    };
    expect(migrarVinculoDrive(deps)).toBe(true);
    expect(config).toEqual({
      estoquePasta: "",
      drivePasta: "G:\\My Drive\\ESTOQUE",
    });
    expect(db.prepare("SELECT pasta FROM veiculos").get()).toMatchObject({
      pasta: `C:\\Dados\\ESTOQUE\\${CARRO}`,
    });
    expect(migrarVinculoDrive(deps)).toBe(false);
  });
});
