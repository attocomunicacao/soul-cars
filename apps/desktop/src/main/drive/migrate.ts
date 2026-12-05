/**
 * Migração de quem usava o ESTOQUE direto no Drive (1.4 e 1.5) para o modelo de download.
 *
 * A pasta vinculada (`estoquePasta`) vira a origem (`drivePasta`) e os veículos voltam a apontar
 * para o ESTOQUE local. Nenhum arquivo é movido aqui. Sem `electron`.
 */
import type { DatabaseSync } from "node:sqlite";
import { rebasearBanco } from "../studio/estoque-rebase";

export function migrarVinculoDrive(deps: {
  lerConfig: () => Record<string, unknown>;
  gravarConfig: (patch: Record<string, unknown>) => unknown;
  banco: () => DatabaseSync;
  estoqueLocal: () => string;
}): boolean {
  const antiga = deps.lerConfig().estoquePasta;
  if (typeof antiga !== "string" || !antiga.trim()) return false;
  // Primeiro o banco: se falhar, a configuração antiga continua e a migração é refeita.
  rebasearBanco(deps.banco(), deps.estoqueLocal());
  deps.gravarConfig({ drivePasta: antiga, estoquePasta: "" });
  return true;
}
