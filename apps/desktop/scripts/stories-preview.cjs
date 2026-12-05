// Prévia dos Stories (03 · Disponível e 04 · Vendido, 1080 × 1920) sem abrir o app: carrega o
// editor de criativos no Electron, preenche dados fictícios, aplica três fotos e salva as duas
// peças em PNG — a mesma captura (html-to-image) da exportação do editor.
// Uso: node_modules/.bin/electron scripts/stories-preview.cjs [--fotos <pasta FOTOS>]
//      [--numeros 2,1,6] [--out <pasta>] [--titulo "CHEVROLET CRUZE 2014"] [--versao "LT 1.8 AT"]
//      [--cambio AUTOMÁTICO] [--valor 59.900] [--ano 2014] [--combustivel Flex]
// Na pasta FOTOS usa as originais `<n>.jpeg|jpg|png|webp`; sem --fotos, gera fotos sintéticas.
// Os PNGs vão para --out (padrão: pasta temporária do sistema), nunca para o repositório.
const { app, BrowserWindow, nativeImage } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");

const args = process.argv.slice(2);
const opcao = (nome, padrao) => {
  const i = args.indexOf(`--${nome}`);
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : padrao;
};
const saida = path.resolve(
  opcao("out", fs.mkdtempSync(path.join(os.tmpdir(), "soul-stories-"))),
);
const pastaFotos = opcao("fotos", "");
const numeros = opcao("numeros", "2,1,6").split(",").map(Number);
const dados = {
  titulo: opcao("titulo", "CHEVROLET CRUZE 2014"),
  subtitulo: opcao("versao", "LT 1.8 AT"),
  "terceiro-titulo": opcao("cambio", "AUTOMÁTICO"),
  valor: opcao("valor", "59.900"),
  ano: opcao("ano", "2014"),
  km: opcao("km", "98.000"),
  fuel: opcao("combustivel", "Flex"),
};

/** Lê as fotos originais da pasta como base64. */
function fotos() {
  if (!pastaFotos) return null;
  return numeros.map((numero) => {
    const nome = fs
      .readdirSync(pastaFotos)
      .find((n) => new RegExp(`^${numero}\\.(jpe?g|png|webp)$`, "i").test(n));
    if (!nome) throw new Error(`Falta a foto ${numero} em ${pastaFotos}`);
    const ext = nome.split(".").pop().toLowerCase();
    return {
      numero,
      tipo:
        ext === "png"
          ? "image/png"
          : ext === "webp"
            ? "image/webp"
            : "image/jpeg",
      b64: fs.readFileSync(path.join(pastaFotos, nome)).toString("base64"),
    };
  });
}

app.whenReady().then(async () => {
  const tempo = setTimeout(() => {
    console.error("PRÉVIA: tempo excedido");
    app.exit(1);
  }, 180000);
  try {
    const janela = new BrowserWindow({
      show: false,
      width: 1600,
      height: 1200,
      // Só para a prévia local: o html-to-image precisa ler a logo por file://.
      webPreferences: { webSecurity: false, backgroundThrottling: false },
    });
    await janela.loadFile(
      path.resolve(
        __dirname,
        "../src/renderer/public/creative-editor/index.html",
      ),
    );
    const resultado = await janela.webContents.executeJavaScript(`(async () => {
      const dados = ${JSON.stringify(dados)};
      const numeros = ${JSON.stringify(numeros)};
      const fotos = ${JSON.stringify(fotos())};
      const esperar = async (f, msg) => { for (let i = 0; i < 100; i++) { if (f()) return; await new Promise(r => setTimeout(r, 100)); } throw Error(msg); };
      await esperar(() => window.Stories && window.htmlToImage, 'Editor não carregou');
      const form = document.querySelector('#editor-form');
      for (const [chave, valor] of Object.entries(dados)) {
        const campo = form.elements.namedItem(chave);
        if (!campo) continue;
        campo.value = valor;
        campo.dispatchEvent(new Event('input', { bubbles: true }));
      }
      numeros.forEach((n, i) => { document.querySelector('[name="s-foto-' + (i + 1) + '"]').value = String(n); });
      let lista;
      if (fotos) lista = fotos.map(f => ({ numero: f.numero, file: new File([Uint8Array.from(atob(f.b64), c => c.charCodeAt(0))], f.numero + '.jpg', { type: f.tipo }) }));
      else lista = await Promise.all(numeros.map(async (numero, i) => {
        const c = document.createElement('canvas'); c.width = 1600; c.height = 1067; const g = c.getContext('2d');
        g.fillStyle = '#2f4a2a'; g.fillRect(0, 0, 1600, 520); g.fillStyle = '#9a9a96'; g.fillRect(0, 520, 1600, 547);
        g.fillStyle = '#151515'; g.fillRect(300 + i * 60, 360, 1000, 380); g.beginPath(); g.arc(520 + i * 60, 740, 110, 0, 7); g.arc(1080 + i * 60, 740, 110, 0, 7); g.fill();
        const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.9));
        return { numero, file: new File([blob], numero + '.jpg', { type: 'image/jpeg' }) };
      }));
      await window.Stories.loadPhotos(lista);
      const pecas = [];
      for (const numero of [7, 8]) {
        document.querySelector('#tab-layout' + numero).click();
        const layout = window['Layout' + numero];
        await layout.ready();
        layout.validate();
        const estourou = layout.errors();
        const alvo = document.querySelector('#creative' + numero);
        alvo.hidden = false;
        const canvas = await htmlToImage.toCanvas(alvo, {
          width: layout.largura, height: layout.altura,
          canvasWidth: layout.largura, canvasHeight: layout.altura, pixelRatio: 1,
          fontEmbedCSS: window.SOUL_FONT_CSS + (window.SOUL_CONDENSED_CSS || '') + (window.SOUL_BARLOW_CSS || '') + (window.SOUL_LATO_CSS || ''),
          filter: (n) => !(n.tagName === 'IMG' && n.hidden),
          style: { transform: 'none', margin: '0' }
        });
        pecas.push({ nome: 'stories-' + layout.chave, png: canvas.toDataURL('image/png'), estourou });
      }
      return pecas;
    })()`);
    fs.mkdirSync(saida, { recursive: true });
    for (const { nome, png, estourou } of resultado) {
      const arquivo = path.join(saida, `${nome}.png`);
      fs.writeFileSync(arquivo, Buffer.from(png.split(",")[1], "base64"));
      const { width, height } = nativeImage.createFromPath(arquivo).getSize();
      console.log(
        `${arquivo} (${width} × ${height})${estourou ? " · TEXTO ESTOURANDO" : ""}`,
      );
    }
    clearTimeout(tempo);
    app.exit(0);
  } catch (erro) {
    console.error("PRÉVIA falhou:", erro.message || erro);
    app.exit(1);
  }
});
