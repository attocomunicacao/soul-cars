/**
 * Onde cada coisa fica.
 *
 * Um lugar só para os caminhos, para nenhum módulo precisar adivinhar a
 * estrutura de pastas.
 *
 *   <raizDados>/            escolhida pelo usuário (Studio › Configurações)
 *   ├── ESTOQUE/            uma pasta por veículo (criada pelo Estoque)
 *   ├── dados/              CSVs do BNDV, balanco.json, RELATORIO.html
 *   └── .perfil-bndv/       sessão do navegador usada na extração
 *
 *   <userData>/             dados internos do app (AppData\Roaming\soul-cars-app)
 *   ├── config.json         preferências do app (inclusive a raizDados)
 *   ├── soul.db             banco do Studio
 *   ├── veiculos/<id>/fotos fotos do editor de criativos
 *   └── backups/            cópias diárias do banco
 */
import { app } from "electron";
import fs from "node:fs";
import { gravarAtomico } from "./atomic-write";
import { lerConfigJson } from "./config-json";
import path from "node:path";

export const URL_BNDV = "https://app.bndv.com.br/vehicles/search";
export const API_BNDV = "https://bndv-vehicle-api.azurewebsites.net/graphql";

/** Pastas internas do app: banco, fotos do editor, backups. */
export const userData = () => app.getPath("userData");
export const ARQUIVO_CONFIG = () => path.join(userData(), "config.json");
export const BANCO = () => path.join(userData(), "soul.db");
export const PASTA_VEICULOS = () => path.join(userData(), "veiculos");
export const PASTA_BACKUPS = () => path.join(userData(), "backups");

type Config = { raizDados?: string } & Record<string, unknown>;

let cache: Config | null = null;

export function lerConfig(): Config {
  if (cache) return cache;
  let texto: string | null = null;
  try {
    texto = fs.readFileSync(ARQUIVO_CONFIG(), "utf8");
  } catch {
    /* primeira execução: ainda não há config.json */
  }
  if (texto === null) return (cache = {});
  const lido = lerConfigJson(texto);
  if (!lido) {
    // Arquivo estragado: guarda uma cópia antes de recomeçar, para nada ser perdido em silêncio
    // (a raiz de dados e outras escolhas estão aqui dentro).
    try {
      fs.copyFileSync(ARQUIVO_CONFIG(), ARQUIVO_CONFIG() + ".invalido");
    } catch {
      /* sem permissão: segue mesmo assim */
    }
  }
  return (cache = (lido ?? {}) as Config);
}

export function gravarConfig(patch: Config) {
  const atual = { ...lerConfig(), ...patch };
  // Atômico: o config.json guarda a raiz de dados e os segredos cifrados; um arquivo cortado perderia tudo.
  gravarAtomico(ARQUIVO_CONFIG(), JSON.stringify(atual, null, 2));
  cache = atual;
  return atual;
}

/**
 * Raiz dos dados visíveis (ESTOQUE/ e dados/).
 *
 * Na primeira execução, se existir uma pasta de dados já usada (`dados-loja`
 * dentro do projeto), ela é adotada — assim as
 * pastas e o balanço já criados continuam valendo.
 */
export function raizDados(): string {
  const salva = lerConfig().raizDados;
  if (salva) return salva;
  const base = app.getAppPath();
  const candidatos = [
    path.resolve(base, "dados-loja"),
    path.resolve(base, "..", "dados-loja"),
  ];
  const herdada = candidatos.find((c) =>
    fs.existsSync(path.join(c, "ESTOQUE")),
  );
  const padrao = herdada ?? path.join(app.getPath("documents"), "SOUL Cars");
  gravarConfig({ raizDados: padrao });
  return padrao;
}

/**
 * Pasta ESTOQUE, sempre no disco local. O Google Drive é só canal de download e envio
 * (`drive/sync.ts`): o app nunca trabalha direto nele.
 */
export const ESTOQUE = () => path.join(raizDados(), "ESTOQUE");
/** Versões antigas e removidas guardadas pela sincronização. */
export const CONFLITOS_DRIVE = () => path.join(raizDados(), ".sync-conflitos");
/** Pasta do Drive vinculada ("" = nenhuma). */
export const PASTA_DRIVE = () => {
  const vinculada = lerConfig().drivePasta;
  return typeof vinculada === "string" ? vinculada.trim() : "";
};
export const DADOS = () => path.join(raizDados(), "dados");
export const PERFIL_BNDV = () => path.join(raizDados(), ".perfil-bndv");

export const CSV_VEICULOS = () => path.join(DADOS(), "bndv_veiculos.csv");
export const CSV_VENDAS = () => path.join(DADOS(), "bndv_vendas.csv");
export const BALANCO_JSON = () => path.join(DADOS(), "balanco.json");
export const RELATORIO_HTML = () => path.join(DADOS(), "RELATORIO.html");
export const INDICE_CSV = () => path.join(ESTOQUE(), "_INDICE.csv");

/** Cria as pastas de saída se ainda não existirem. */
export function garantir() {
  for (const p of [ESTOQUE(), DADOS()]) fs.mkdirSync(p, { recursive: true });
}

/** Recursos empacotados (ícone, logo): ao lado do .exe em produção. */
export function recurso(nome: string) {
  const base = app.isPackaged
    ? process.resourcesPath
    : path.resolve(app.getAppPath(), "resources");
  return path.join(base, nome);
}
