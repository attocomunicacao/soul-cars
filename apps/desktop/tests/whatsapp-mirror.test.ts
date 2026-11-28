/** Testes das regras puras do espelho de etiquetas uTalk → WhatsApp Business. */
import { describe, expect, it } from "vitest";
import type { LeadCrm, SnapshotCrm } from "../src/shared/crm-leads";
import {
  ESTADO_ESPELHO_VAZIO,
  escolherProximo,
  normalizarTelefone,
  registrarFalha,
  registrarSucesso,
  telefoneParaWhatsapp,
} from "../src/shared/whatsapp-mirror";

const lead = (
  id: string,
  phone: string,
  tagIds: string[],
  lastActive: string,
) => ({ id, name: `Lead ${id}`, phone, tagIds, lastActive }) as LeadCrm;

const snap = (leads: LeadCrm[]): SnapshotCrm => ({
  organization: { id: "o", name: "Loja" },
  tags: [
    { id: "q", name: "🔥 QUENTE", groupIds: [] },
    { id: "f", name: "FRIO", groupIds: [] },
    { id: "x", name: "FIESTA 2016", groupIds: [] },
  ],
  groups: [],
  members: [],
  leads,
  fetchedAt: "2026-01-01T00:00:00Z",
});

describe("normalizarTelefone", () => {
  it("trata com e sem DDI e com e sem o 9 como o mesmo número", () => {
    const a = normalizarTelefone("(11) 91234-5678");
    expect(a).toBe("551112345678");
    expect(normalizarTelefone("+55 11 1234-5678")).toBe(a);
    expect(normalizarTelefone("5511912345678")).toBe(a);
  });
  it("rejeita número curto", () => {
    expect(normalizarTelefone("1234")).toBe("");
  });
  it("devolve o formato com 9 para abrir a conversa", () => {
    expect(telefoneParaWhatsapp("551112345678")).toBe("5511912345678");
  });
});

describe("escolherProximo", () => {
  const s = snap([
    lead("1", "11911111111", ["q"], "2026-01-01"),
    lead("2", "11922222222", ["f"], "2026-01-03"),
    lead("3", "11933333333", ["x"], "2026-01-04"),
    lead("4", "", ["q"], "2026-01-05"),
  ]);

  it("pega o mais recente com QUENTE/FRIO e telefone válido", () => {
    const p = escolherProximo(s, ESTADO_ESPELHO_VAZIO);
    expect(p?.leadId).toBe("2");
    expect(p?.etiqueta).toBe("FRIO");
  });
  it("não repete o que já foi aplicado e segue para o próximo", () => {
    const p1 = escolherProximo(s, ESTADO_ESPELHO_VAZIO)!;
    const est = registrarSucesso(ESTADO_ESPELHO_VAZIO, p1);
    expect(escolherProximo(s, est)?.leadId).toBe("1");
  });
  it("reaplica quando a temperatura muda", () => {
    const p = escolherProximo(s, ESTADO_ESPELHO_VAZIO)!;
    const est = registrarSucesso(ESTADO_ESPELHO_VAZIO, {
      ...p,
      etiqueta: "QUENTE",
    });
    expect(escolherProximo(s, est)?.leadId).toBe("2");
  });
  it("pula lead que esgotou as tentativas", () => {
    let est = ESTADO_ESPELHO_VAZIO;
    const p = escolherProximo(s, est)!;
    for (let i = 0; i < 3; i++) est = registrarFalha(est, p);
    expect(escolherProximo(s, est)?.leadId).toBe("1");
  });
  it("devolve null sem pendências", () => {
    expect(escolherProximo(snap([]), ESTADO_ESPELHO_VAZIO)).toBeNull();
  });
});
