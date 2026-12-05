/**
 * Regras puras do espelho de etiquetas uTalk → WhatsApp Business: normalização de telefone,
 * escolha do próximo lead a etiquetar (só QUENTE e FRIO, o mais recente primeiro) e o estado
 * do que já foi espelhado. Sem Electron: o main só executa o que estas funções decidem.
 */
import { classificarEtiqueta } from "./crm-tags";
import type { SnapshotCrm } from "./crm-leads";

/** Etiquetas espelhadas na primeira versão (nomes iguais aos do uTalk). */
export type Temperatura = "QUENTE" | "FRIO";

/** O que já foi aplicado no WhatsApp, por telefone normalizado. */
export type EstadoEspelho = {
  aplicadas: Record<string, Temperatura>;
  /** Tentativas que falharam por telefone (sem WhatsApp, página mudou etc.). */
  falhas: Record<string, number>;
};

export const ESTADO_ESPELHO_VAZIO: EstadoEspelho = {
  aplicadas: {},
  falhas: {},
};

/** Tentativas por lead antes de ele ser pulado. */
export const MAX_FALHAS_POR_LEAD = 3;

/**
 * Telefone só com dígitos, com DDI 55 e sem o 9º dígito inicial do celular, para que
 * "(11) 91234-5678" e "+55 11 1234-5678" sejam a mesma chave. Devolve "" se curto demais.
 */
export function normalizarTelefone(bruto: string): string {
  let d = bruto.replace(/\D/g, "").replace(/^0+/, "");
  if (d.length === 10 || d.length === 11) d = `55${d}`;
  if (d.length < 12) return "";
  // 55 + DDD(2) + 9 + 8 dígitos → remove o 9 extra
  if (d.length === 13 && d.startsWith("55") && d[4] === "9")
    d = d.slice(0, 4) + d.slice(5);
  return d;
}

/** Telefone completo para abrir a conversa no WhatsApp (com o 9, formato atual). */
export function telefoneParaWhatsapp(normalizado: string): string {
  if (normalizado.length === 12 && normalizado.startsWith("55"))
    return `${normalizado.slice(0, 4)}9${normalizado.slice(4)}`;
  return normalizado;
}

/** Temperatura do lead (QUENTE/FRIO) pelas etiquetas; QUENTE vence se tiver as duas. */
export function temperaturaDoLead(
  snapshot: SnapshotCrm,
  tagIds: string[],
): Temperatura | null {
  let achada: Temperatura | null = null;
  for (const id of tagIds) {
    const t = snapshot.tags.find((x) => x.id === id);
    if (!t) continue;
    const c = classificarEtiqueta(t.name, t.emoji);
    if (c.tipo !== "temperatura") continue;
    if (c.chave === "quente") return "QUENTE";
    achada = "FRIO";
  }
  return achada;
}

export type Pendente = {
  leadId: string;
  nome: string;
  telefone: string;
  etiqueta: Temperatura;
};

/**
 * Próximo lead a etiquetar: o de atividade mais recente cuja temperatura ainda não foi
 * aplicada (ou mudou). Pula leads sem telefone válido e os que esgotaram as tentativas.
 */
export function escolherProximo(
  snapshot: SnapshotCrm,
  estado: EstadoEspelho,
): Pendente | null {
  const ordenados = [...snapshot.leads].sort((a, b) =>
    b.lastActive.localeCompare(a.lastActive),
  );
  for (const lead of ordenados) {
    const etiqueta = temperaturaDoLead(snapshot, lead.tagIds);
    if (!etiqueta) continue;
    const telefone = normalizarTelefone(lead.phone);
    if (!telefone) continue;
    if ((estado.falhas[telefone] ?? 0) >= MAX_FALHAS_POR_LEAD) continue;
    if (estado.aplicadas[telefone] === etiqueta) continue;
    return { leadId: lead.id, nome: lead.name, telefone, etiqueta };
  }
  return null;
}

/** Estado depois de aplicar com sucesso. */
export function registrarSucesso(
  estado: EstadoEspelho,
  p: Pendente,
): EstadoEspelho {
  const falhas = { ...estado.falhas };
  delete falhas[p.telefone];
  return {
    aplicadas: { ...estado.aplicadas, [p.telefone]: p.etiqueta },
    falhas,
  };
}

/** Estado depois de uma falha naquele lead. */
export function registrarFalha(
  estado: EstadoEspelho,
  p: Pendente,
): EstadoEspelho {
  return {
    ...estado,
    falhas: {
      ...estado.falhas,
      [p.telefone]: (estado.falhas[p.telefone] ?? 0) + 1,
    },
  };
}
