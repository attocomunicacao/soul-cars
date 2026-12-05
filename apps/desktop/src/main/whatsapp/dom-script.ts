/**
 * Roteiro que roda DENTRO do WhatsApp Web (via `executeJavaScript`) para aplicar uma etiqueta
 * do WhatsApp Business na conversa aberta. É o único ponto frágil do espelho: se o WhatsApp
 * mudar a página, só este arquivo precisa de ajuste. Os textos casam em português e inglês.
 * Cada função devolve uma string de código que resolve com `{ ok, erro? }`.
 */

/** Nome da etiqueta entra serializado (JSON) para não permitir injeção de código. */
const lit = (s: string) => JSON.stringify(s);

/** Código comum: esperar, achar elemento por texto e clicar. */
const AJUDAS = `
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const achar = async (fn, ms = 8000) => {
  const fim = Date.now() + ms;
  while (Date.now() < fim) { const e = fn(); if (e) return e; await esperar(250); }
  return null;
};
const porTexto = (seletor, rx) =>
  [...document.querySelectorAll(seletor)].find((e) => rx.test((e.getAttribute("aria-label") || "") + " " + (e.textContent || "")));
`;

/** Diz se o WhatsApp Web está logado (lista de conversas visível) ou mostrando o QR. */
export const roteiroEstadoSessao = () => `(() => {
  if (document.querySelector('canvas[aria-label*="QR" i], div[data-ref]')) return "qr";
  if (document.querySelector('#pane-side, [data-testid="chat-list"]')) return "logado";
  return "carregando";
})()`;

/** Aplica a etiqueta (criando-a se não existir) na conversa que já está aberta. */
export const roteiroEtiquetar = (etiqueta: string) => `(async () => {
  ${AJUDAS}
  try {
    const nome = ${lit(etiqueta)};
    if (await achar(() => document.querySelector('[data-testid="popup-contents"], [role="dialog"]') &&
        /não está no whatsapp|not on whatsapp|invalid/i.test(document.body.innerText), 1500))
      return { ok: false, erro: "Número sem WhatsApp." };
    const menu = await achar(() => porTexto('header [role="button"], header button', /menu|mais op|more/i));
    if (!menu) return { ok: false, erro: "Menu da conversa não encontrado." };
    menu.click();
    const item = await achar(() => porTexto('[role="menuitem"], li, [role="button"]', /etiquetar conversa|label chat/i));
    if (!item) return { ok: false, erro: "Esta conta não tem etiquetas (WhatsApp Business?)." };
    item.click();
    let linha = await achar(() => porTexto('[role="dialog"] [role="checkbox"], [role="dialog"] label, [role="dialog"] li', new RegExp("^\\\\s*" + nome + "\\\\s*$", "i")), 4000);
    if (!linha) {
      const nova = await achar(() => porTexto('[role="dialog"] [role="button"], [role="dialog"] button', /nova etiqueta|new label/i));
      if (!nova) return { ok: false, erro: "Botão de nova etiqueta não encontrado." };
      nova.click();
      const campo = await achar(() => document.querySelector('[role="dialog"] input, [role="dialog"] [contenteditable="true"]'));
      if (!campo) return { ok: false, erro: "Campo do nome da etiqueta não encontrado." };
      campo.focus();
      document.execCommand("insertText", false, nome);
      const salvar = await achar(() => porTexto('[role="dialog"] [role="button"], [role="dialog"] button', /salvar|save|ok|concluir/i));
      salvar && salvar.click();
      linha = await achar(() => porTexto('[role="dialog"] [role="checkbox"], [role="dialog"] label, [role="dialog"] li', new RegExp("^\\\\s*" + nome + "\\\\s*$", "i")));
    }
    if (!linha) return { ok: false, erro: "Etiqueta não apareceu na lista." };
    const marcada = linha.getAttribute("aria-checked") === "true" || !!linha.querySelector('input:checked');
    if (!marcada) linha.click();
    const confirmar = await achar(() => porTexto('[role="dialog"] [role="button"], [role="dialog"] button', /salvar|save|concluir|ok/i));
    confirmar && confirmar.click();
    await esperar(800);
    return { ok: true };
  } catch (e) {
    return { ok: false, erro: "Falha no roteiro: " + (e && e.message ? e.message : String(e)) };
  }
})()`;
