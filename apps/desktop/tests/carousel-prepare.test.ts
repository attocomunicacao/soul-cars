/**
 * Testes (Vitest) do preparo do Carrossel no estúdio (`prepararCarrossel`): ordem das fotos,
 * andamento repassado, ouvinte do motor sempre desligado, foto faltando e peças já prontas.
 * A ponte do Electron e o motor são simulados; nada toca disco.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const ponte = vi.hoisted(() => ({
  status: {} as Record<string, unknown>,
  ouvinte: null as null | ((ev: { payload: unknown }) => void),
  desligado: 0,
  chamadas: [] as { numero: number; refazer: boolean }[],
  falharNa: null as number | null,
}));

vi.mock("../src/renderer/src/lib/desktop-bridge", () => ({
  invoke: vi.fn(async (comando: string) => {
    if (comando === "producao_status") return ponte.status;
    throw new Error(`comando inesperado: ${comando}`);
  }),
  listen: vi.fn(
    async (_canal: string, fn: (ev: { payload: unknown }) => void) => {
      ponte.ouvinte = fn;
      return () => {
        ponte.desligado++;
        ponte.ouvinte = null;
      };
    },
  ),
}));

vi.mock("../src/renderer/src/lib/engine-client", () => ({
  engine: vi.fn(
    async (
      metodo: string,
      p: { pasta: string; numero: number; refazer: boolean },
    ) => {
      if (metodo !== "estudio_carrossel") throw new Error(metodo);
      ponte.chamadas.push({ numero: p.numero, refazer: p.refazer });
      ponte.ouvinte?.({ payload: { pct: 50, texto: "nivelando" } });
      if (ponte.falharNa === p.numero) throw new Error("motor falhou");
      return {
        numero: p.numero,
        caminho: `${p.pasta}\\ESTUDIO\\${p.numero}.png`,
        bloqueia: p.numero === 4,
        nota: 1,
        avisos: p.numero === 2 ? ["vista diferente da esperada"] : [],
        refeita: true,
      };
    },
  ),
}));

import {
  faltamNoEstudio,
  prepararCarrossel,
  resumoDoCarrossel,
} from "../src/renderer/src/lib/vehicle-files";

const PASTA = "C:\\ESTOQUE\\1_TESTE";
function statusCom(fotos: string[], estudio: string[] = []) {
  ponte.status = {
    fotos,
    principal: fotos.includes("1.jpeg") ? `${PASTA}\\FOTOS\\1.jpeg` : null,
    estudio,
  };
}

beforeEach(() => {
  ponte.ouvinte = null;
  ponte.desligado = 0;
  ponte.chamadas = [];
  ponte.falharNa = null;
});

describe("prepararCarrossel", () => {
  it("gera as fotos 1, 2 e 4 em ordem e repassa o andamento", async () => {
    statusCom(["1.jpeg", "2.jpeg", "3.jpeg", "4.jpeg"]);
    const andamento: string[] = [];
    const pecas = await prepararCarrossel(PASTA, (t) => andamento.push(t));
    expect(ponte.chamadas).toEqual([
      { numero: 1, refazer: false },
      { numero: 2, refazer: false },
      { numero: 4, refazer: false },
    ]);
    expect(pecas.map((p) => p.numero)).toEqual([1, 2, 4]);
    expect(andamento).toContain("Peça 2 de 3 (foto 2)…");
    expect(andamento).toContain("Peça 3 de 3 (foto 4) · nivelando (50%)");
    expect(ponte.desligado).toBe(1);
  });

  it("refaz só a foto pedida", async () => {
    statusCom(["1.jpeg", "2.jpeg", "4.jpeg"]);
    await prepararCarrossel(PASTA, undefined, { numero: 2, refazer: true });
    expect(ponte.chamadas).toEqual([{ numero: 2, refazer: true }]);
  });

  it("foto faltando para antes de chamar o motor", async () => {
    statusCom(["1.jpeg", "2.jpeg"]);
    await expect(prepararCarrossel(PASTA)).rejects.toThrow(
      /fotos 4 do Carrossel/,
    );
    expect(ponte.chamadas).toEqual([]);
  });

  it("desliga o ouvinte do motor mesmo quando ele falha", async () => {
    statusCom(["1.jpeg", "2.jpeg", "4.jpeg"]);
    ponte.falharNa = 2;
    await expect(prepararCarrossel(PASTA)).rejects.toThrow("motor falhou");
    expect(ponte.desligado).toBe(1);
    expect(ponte.ouvinte).toBeNull();
  });
});

describe("faltamNoEstudio", () => {
  it("lista as peças sem PNG em FOTOS/ESTUDIO (sem diferenciar maiúsculas)", async () => {
    statusCom(["1.jpeg", "2.jpeg", "4.jpeg"], ["1.PNG", "1.json", "2.json"]);
    expect(await faltamNoEstudio(PASTA)).toEqual([2, 4]);
  });
});

describe("resumoDoCarrossel", () => {
  it("junta a contagem com os avisos de cada foto", () => {
    const texto = resumoDoCarrossel([
      {
        numero: 1,
        caminho: "",
        bloqueia: false,
        nota: 1,
        avisos: [],
        refeita: false,
      },
      {
        numero: 2,
        caminho: "",
        bloqueia: false,
        nota: 1,
        avisos: ["vista diferente"],
        refeita: true,
      },
      {
        numero: 4,
        caminho: "",
        bloqueia: true,
        nota: 0.4,
        avisos: [],
        refeita: true,
      },
    ]);
    expect(texto).toContain("3 de 3 peças");
    expect(texto).toContain("Foto 2: vista diferente");
    expect(texto).toContain("Foto 4: o recorte continuou suspeito");
  });
});
