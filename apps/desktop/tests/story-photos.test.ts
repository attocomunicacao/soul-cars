/**
 * Testes (Vitest) das fotos dos Stories (Disponível e Vendido): quais números a pasta FOTOS
 * oferece (só originais numeradas, sem recortes nem peças do estúdio) e a leitura das fotos
 * pedidas pelo editor, com as que faltam. A ponte do Electron é simulada; nada toca disco.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const ponte = vi.hoisted(() => ({
  status: {} as Record<string, unknown>,
  lidos: [] as string[],
}));

vi.mock("../src/renderer/src/lib/desktop-bridge", () => ({
  invoke: vi.fn(async (comando: string, args: { caminho?: string }) => {
    if (comando === "producao_status") return ponte.status;
    if (comando === "estoque_ler") {
      ponte.lidos.push(args.caminho ?? "");
      if (args.caminho?.endsWith("2.jpeg")) throw new Error("não abriu");
      return new Uint8Array([1, 2, 3]).buffer;
    }
    throw new Error(`comando inesperado: ${comando}`);
  }),
  listen: vi.fn(),
}));

import {
  carregarFotosStories,
  listarFotosStories,
  numeroDaFoto,
} from "../src/renderer/src/lib/vehicle-files";

beforeEach(() => {
  ponte.lidos = [];
  ponte.status = {
    principal: "C:\\loja\\CARRO\\FOTOS\\1.jpeg",
    fotos: [
      "10.jpg",
      "1.jpeg",
      "1_sem_fundo.png",
      "2.jpeg",
      "6.PNG",
      "capa.jpg",
      "3.webp",
    ],
    estudio: ["1.png", "1.json"],
  };
});

describe("fotos dos Stories", () => {
  it("reconhece só as fotos originais numeradas", () => {
    expect(numeroDaFoto("6.jpeg")).toBe(6);
    expect(numeroDaFoto("12.PNG")).toBe(12);
    expect(numeroDaFoto("1_sem_fundo.png")).toBeNull();
    expect(numeroDaFoto("capa.jpg")).toBeNull();
    expect(numeroDaFoto("1.json")).toBeNull();
  });

  it("lista os números da pasta em ordem", async () => {
    const { numeros, pastaFotos } = await listarFotosStories("C:\\loja\\CARRO");
    expect(numeros).toEqual([1, 2, 3, 6, 10]);
    expect(pastaFotos).toBe("C:\\loja\\CARRO\\FOTOS");
  });

  it("lê as pedidas e devolve as que faltam", async () => {
    const { photos, faltam } = await carregarFotosStories(
      "C:\\loja\\CARRO",
      [1, 2, 6, 7],
    );
    expect(photos.map((p) => [p.numero, p.file.name, p.file.type])).toEqual([
      [1, "1.jpeg", "image/jpeg"],
      [6, "6.PNG", "image/png"],
    ]);
    // 2 existe mas não abriu; 7 não existe e nem é lido.
    expect(faltam).toEqual([2, 7]);
    expect(ponte.lidos).toEqual([
      "C:\\loja\\CARRO\\FOTOS\\1.jpeg",
      "C:\\loja\\CARRO\\FOTOS\\2.jpeg",
      "C:\\loja\\CARRO\\FOTOS\\6.PNG",
    ]);
  });
});
