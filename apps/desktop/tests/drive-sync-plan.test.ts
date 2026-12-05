/** Testes das regras de download e envio do Drive. */
import { describe, expect, it } from "vitest";
import {
  arquivoSincronizavel,
  decidirDownload,
  decidirEnvio,
  pastaSincronizavel,
  type Base,
} from "../src/shared/drive-sync-plan";

const v1 = { tamanho: 10, mtime: 1_000_000 };
const v2 = { tamanho: 20, mtime: 2_000_000 };
const v3 = { tamanho: 30, mtime: 3_000_000 };
const base: Base = { remoto: v1, local: v1, conflito: false };
const rel = "111_FORD/FOTOS/1.jpg";
const baixa = (
  v: Partial<Parameters<typeof decidirDownload>[0]>,
  pastaNoDrive = true,
) => decidirDownload({ rel, ...v }, { pastaNoDrive });

describe("decidirDownload", () => {
  it("baixa o que não existe aqui", () => {
    expect(baixa({ remoto: v1 })).toBe("baixar");
  });
  it("não traz de volta o que foi apagado aqui, salvo ao restaurar", () => {
    expect(baixa({ remoto: v1, base })).toBe("nada");
    expect(
      decidirDownload(
        { rel, remoto: v1, base },
        { pastaNoDrive: true, restaurar: true },
      ),
    ).toBe("baixar");
    expect(baixa({ remoto: v2, base })).toBe("baixar");
  });
  it("substitui quando só o Drive mudou e mantém quando só o local mudou", () => {
    expect(baixa({ remoto: v2, local: v1, base })).toBe("substituir");
    expect(baixa({ remoto: v1, local: v2, base })).toBe("nada");
    expect(baixa({ remoto: v2, local: v3, base })).toBe("conflito");
  });
  it("na primeira vez adota o Drive ou compara o conteúdo", () => {
    expect(baixa({ remoto: v1, local: v1 })).toBe("registrar");
    expect(baixa({ remoto: v2, local: v1 })).toBe("adotar");
    expect(baixa({ remoto: { ...v1, mtime: 9_000_000 }, local: v1 })).toBe(
      "comparar",
    );
  });
  it("só remove arquivo intacto de uma pasta que ainda está no Drive", () => {
    expect(baixa({ local: v1, base })).toBe("remover");
    expect(baixa({ local: v1, base }, false)).toBe("nada");
    expect(baixa({ local: v2, base })).toBe("nada");
    expect(baixa({ local: v1 })).toBe("nada");
    expect(baixa({ base })).toBe("esquecer");
  });
  it("trata sidecar e INFO.md de forma própria", () => {
    const sidecar = "111_FORD/.soul-veiculo.json";
    expect(baixa({ rel: sidecar, remoto: v2, local: v1, base })).toBe(
      "sidecar",
    );
    expect(
      baixa({ rel: "111_FORD/INFO.md", remoto: v2, local: v3, base }),
    ).toBe("nada");
  });
});

describe("decidirEnvio", () => {
  const envia = (v: Partial<Parameters<typeof decidirEnvio>[0]>) =>
    decidirEnvio({ rel, ...v });
  it("classifica novo, alterado, removido e conflito", () => {
    expect(envia({ local: v1 })).toBe("novo");
    expect(envia({ local: v2, remoto: v1, base })).toBe("alterado");
    expect(envia({ remoto: v1, base })).toBe("removido");
    expect(envia({ local: v2, remoto: v3, base })).toBe("conflito");
    expect(
      envia({ local: v1, remoto: v2, base: { ...base, conflito: true } }),
    ).toBe("conflito");
  });
  it("não envia o que está igual ou foi apagado no Drive", () => {
    expect(envia({ local: v1, remoto: v1, base })).toBeNull();
    expect(envia({ local: v1, base })).toBeNull();
    expect(envia({ remoto: v1 })).toBeNull();
  });
});

describe("o que entra na sincronização", () => {
  it("inclui o sidecar e ignora temporários, índice e pastas internas", () => {
    expect(arquivoSincronizavel(".soul-veiculo.json")).toBe(true);
    expect(arquivoSincronizavel("1.jpg.parcial")).toBe(false);
    expect(arquivoSincronizavel("_INDICE.csv")).toBe(false);
    expect(pastaSincronizavel(".soul_tmp")).toBe(false);
    expect(pastaSincronizavel("_REMOVIDOS")).toBe(false);
  });
});
