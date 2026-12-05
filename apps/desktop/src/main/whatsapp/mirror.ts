/**
 * Espelho de etiquetas uTalk → WhatsApp Business. Usa uma janela própria do WhatsApp Web
 * (sessão `persist:whatsapp`, login por QR guardado), oculta por padrão, e a cada 5 minutos
 * etiqueta UM lead (QUENTE ou FRIO, o mais recente pendente). Desligado por padrão.
 * Lê o CRM só do cache local; nada é escrito no uTalk. A decisão do que etiquetar fica em
 * `shared/whatsapp-mirror.ts`; o roteiro da página, em `dom-script.ts`.
 */
import { BrowserWindow } from "electron";
import {
  ESTADO_ESPELHO_VAZIO,
  escolherProximo,
  registrarFalha,
  registrarSucesso,
  telefoneParaWhatsapp,
  type EstadoEspelho,
} from "../../shared/whatsapp-mirror";
import { arquivoInterno, gravarJson, lerJson } from "../core/json-store";
import { dadosLeads } from "../crm/leads";
import { roteiroEstadoSessao, roteiroEtiquetar } from "./dom-script";

const INTERVALO_MS = 5 * 60 * 1000;
const FALHAS_SEGUIDAS_PARA_PAUSAR = 3;
const UA_CHROME =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

const ARQ = () => arquivoInterno("whatsapp-mirror", "state.json");

type Arquivo = {
  ligado: boolean;
  estado: EstadoEspelho;
  ultimo: { nome: string; etiqueta: string; em: string } | null;
};
type Info = { sessao: string; erro: string | null; pausado: boolean };

let janela: BrowserWindow | null = null;
let timer: NodeJS.Timeout | null = null;
let rodando = false;
let seguidas = 0;
let saindo = false;
const info: Info = { sessao: "desconhecida", erro: null, pausado: false };

const ler = (): Arquivo =>
  lerJson<Arquivo>(ARQ(), {
    ligado: false,
    estado: ESTADO_ESPELHO_VAZIO,
    ultimo: null,
  });
const gravar = (a: Arquivo) => gravarJson(ARQ(), a);

/** Janela do WhatsApp Web (criada sob demanda, oculta). */
function obterJanela(): BrowserWindow {
  if (janela && !janela.isDestroyed()) return janela;
  janela = new BrowserWindow({
    show: false,
    width: 1100,
    height: 760,
    title: "WhatsApp Business",
    autoHideMenuBar: true,
    webPreferences: {
      partition: "persist:whatsapp",
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      backgroundThrottling: false,
    },
  });
  const wc = janela.webContents;
  wc.setUserAgent(UA_CHROME);
  wc.setWindowOpenHandler(() => ({ action: "deny" }));
  wc.on("will-navigate", (e, url) => {
    if (!/^https:\/\/([^/]+\.)?whatsapp\.(com|net)\//i.test(url))
      e.preventDefault();
  });
  wc.session.setPermissionRequestHandler((_c, _p, responder) =>
    responder(false),
  );
  // Fechar a janela só a esconde: a sessão e o roteiro continuam.
  janela.on("close", (e) => {
    if (!saindo) {
      e.preventDefault();
      janela?.hide();
    }
  });
  void wc.loadURL("https://web.whatsapp.com/");
  return janela;
}

/** Estado do login lido da página. */
async function lerSessao(): Promise<string> {
  const j = obterJanela();
  try {
    return String(await j.webContents.executeJavaScript(roteiroEstadoSessao()));
  } catch {
    return "carregando";
  }
}

/** Mostra a janela para o usuário ler o QR code. */
export function conectarWhatsapp() {
  const j = obterJanela();
  j.show();
  j.focus();
}

/** Uma rodada: etiqueta no máximo um lead. */
async function rodarUmaVez(): Promise<void> {
  if (rodando) return;
  rodando = true;
  try {
    const arq = ler();
    const snapshot = dadosLeads().snapshot;
    if (!snapshot) {
      info.erro = "Abra o CRM · Leads para carregar os leads primeiro.";
      return;
    }
    const sessao = await lerSessao();
    info.sessao = sessao;
    if (sessao !== "logado") {
      info.erro = 'WhatsApp não conectado: use "Conectar (QR code)".';
      return;
    }
    const p = escolherProximo(snapshot, arq.estado);
    if (!p) {
      info.erro = "Nenhum lead QUENTE/FRIO pendente.";
      return;
    }
    const j = obterJanela();
    await j.webContents.loadURL(
      `https://web.whatsapp.com/send?phone=${telefoneParaWhatsapp(p.telefone)}`,
    );
    await new Promise((r) => setTimeout(r, 6000));
    const r = (await j.webContents.executeJavaScript(
      roteiroEtiquetar(p.etiqueta),
    )) as { ok: boolean; erro?: string };
    if (r.ok) {
      seguidas = 0;
      info.erro = null;
      gravar({
        ...arq,
        estado: registrarSucesso(arq.estado, p),
        ultimo: {
          nome: p.nome,
          etiqueta: p.etiqueta,
          em: new Date().toISOString(),
        },
      });
    } else {
      seguidas++;
      info.erro = r.erro ?? "Falha ao etiquetar.";
      gravar({ ...arq, estado: registrarFalha(arq.estado, p) });
      if (seguidas >= FALHAS_SEGUIDAS_PARA_PAUSAR) {
        info.pausado = true;
        parar();
      }
    }
  } catch (e) {
    info.erro = e instanceof Error ? e.message : String(e);
  } finally {
    rodando = false;
  }
}

/** Roda um ciclo agora, com a janela visível para acompanhar (teste manual). */
export async function testarWhatsapp() {
  const j = obterJanela();
  j.show();
  await rodarUmaVez();
  return estadoWhatsapp();
}

function iniciar() {
  if (timer) return;
  info.pausado = false;
  seguidas = 0;
  timer = setInterval(() => void rodarUmaVez(), INTERVALO_MS);
  timer.unref();
}
function parar() {
  if (timer) clearInterval(timer);
  timer = null;
}

/** Liga ou desliga o espelho (grava a preferência). */
export function ligarWhatsapp(ligado: boolean) {
  gravar({ ...ler(), ligado });
  if (ligado) {
    obterJanela();
    iniciar();
  } else parar();
  return estadoWhatsapp();
}

/** Retoma ao abrir o app, se estava ligado. */
export function retomarWhatsapp() {
  if (ler().ligado) {
    obterJanela();
    iniciar();
  }
}

/** Resumo para a tela de Configurações. */
export function estadoWhatsapp() {
  const a = ler();
  return {
    ligado: a.ligado,
    sessao: info.sessao,
    erro: info.erro,
    pausado: info.pausado,
    espelhados: Object.keys(a.estado.aplicadas).length,
    ultimo: a.ultimo,
  };
}

/** Libera a janela ao sair do app. */
export function fecharWhatsapp() {
  saindo = true;
  parar();
  if (janela && !janela.isDestroyed()) janela.destroy();
  janela = null;
}
