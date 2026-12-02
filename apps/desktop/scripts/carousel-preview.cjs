// Prévia do Carrossel (Layout 06) sem abrir o app: carrega o editor de criativos no
// Electron, preenche dados fictícios, aplica os recortes das fotos 1, 2 e 4 e salva as
// três peças em PNG — a mesma captura (html-to-image) da exportação do editor.
// Uso: npm run carousel:preview -w apps/desktop -- [--fotos <pasta FOTOS>] [--out <pasta>]
//      [--titulo "KIA SORENTO 2013"] [--versao "3.5 V6 4X4"] [--cambio AUTOMÁTICO]
//      [--valor 74.900] [--ano 2013] [--combustivel Gasolina] [--diferencial "BAIXO KM"]
// A pasta FOTOS precisa de `1_sem_fundo.png`, `2_sem_fundo.png` e `4_sem_fundo.png`; quando
// existe `<n>.jpeg|jpg|png|webp`, ela vira o piso real da peça. Sem --fotos, usa uma silhueta
// sintética (como o smoke). Os PNGs vão para --out (padrão: pasta temporária do sistema) e
// nunca para o repositório.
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
  opcao("out", fs.mkdtempSync(path.join(os.tmpdir(), "soul-carrossel-"))),
);
const pastaFotos = opcao("fotos", "");
const dados = {
  titulo: opcao("titulo", "KIA SORENTO 2013"),
  subtitulo: opcao("versao", "3.5 V6 4X4 AT"),
  "terceiro-titulo": opcao("cambio", "AUTOMÁTICO"),
  valor: opcao("valor", "74.900"),
  ano: opcao("ano", "2013"),
  km: opcao("km", "98.000"),
  fuel: opcao("combustivel", "Gasolina"),
  "v-diferencial": opcao("diferencial", "BAIXO KM"),
};

/** Lê as fotos da pasta como base64 (recorte + original opcional). */
function fotos() {
  if (!pastaFotos) return null;
  return [1, 2, 4].map((numero) => {
    const recorte = path.join(pastaFotos, `${numero}_sem_fundo.png`);
    if (!fs.existsSync(recorte)) throw new Error(`Falta ${recorte}`);
    const original = ["jpeg", "jpg", "png", "webp"]
      .map((ext) => path.join(pastaFotos, `${numero}.${ext}`))
      .find((p) => fs.existsSync(p));
    const tipo = (p) =>
      ({
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".png": "image/png",
        ".webp": "image/webp",
      })[path.extname(p).toLowerCase()];
    return {
      numero,
      recorte: fs.readFileSync(recorte).toString("base64"),
      original: original
        ? {
            b64: fs.readFileSync(original).toString("base64"),
            tipo: tipo(original),
          }
        : null,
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
      const fotos = ${JSON.stringify(fotos())};
      const esperar = async (f, msg) => { for (let i = 0; i < 100; i++) { if (f()) return; await new Promise(r => setTimeout(r, 100)); } throw Error(msg); };
      await esperar(() => window.Layout6 && window.htmlToImage, 'Editor não carregou');
      document.querySelector('#tab-layout6').click();
      const form = document.querySelector('#editor-form');
      for (const [chave, valor] of Object.entries(dados)) {
        const campo = form.elements.namedItem(chave);
        if (!campo) continue;
        campo.value = valor;
        campo.dispatchEvent(new Event('input', { bubbles: true }));
      }
      const arquivo = (b64, tipo, nome) => new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], nome, { type: tipo });
      let lista;
      if (fotos) lista = fotos.map(f => ({ numero: f.numero, file: arquivo(f.recorte, 'image/png', f.numero + '.png'), original: f.original ? arquivo(f.original.b64, f.original.tipo, 'o' + f.numero) : undefined }));
      else {
        const c = document.createElement('canvas'); c.width = 800; c.height = 400; const g = c.getContext('2d');
        g.fillStyle = '#8a8a8a'; g.fillRect(60, 90, 680, 200); g.fillStyle = '#202020'; g.beginPath(); g.arc(200, 290, 60, 0, 7); g.arc(600, 290, 60, 0, 7); g.fill();
        const blob = await new Promise(r => c.toBlob(r, 'image/png'));
        lista = [1, 2, 4].map(numero => ({ numero, file: new File([blob], numero + '.png', { type: 'image/png' }) }));
      }
      await window.Layout6.loadPhotos(lista);
      window.Layout6.validateCarousel();
      const pecas = [];
      const alvo = document.querySelector('#creative6');
      for (const peca of [0, 1, 2]) {
        window.Layout6.selectSlide(peca, true);
        window.renderScale = 2;
        await window.Layout6.ready();
        const estourou = window.Layout6.errors();
        alvo.hidden = false;
        alvo.classList.remove('preview-inactive');
        const canvas = await htmlToImage.toCanvas(alvo, {
          width: window.Layout6.largura, height: window.Layout6.altura,
          canvasWidth: window.Layout6.largura * 2, canvasHeight: window.Layout6.altura * 2, pixelRatio: 1,
          fontEmbedCSS: window.SOUL_FONT_CSS + (window.SOUL_CONDENSED_CSS || '') + (window.SOUL_BARLOW_CSS || '') + (window.SOUL_LATO_CSS || ''),
          filter: (n) => !(n.tagName === 'IMG' && n.hidden),
          style: { transform: 'none', margin: '0' }
        });
        pecas.push({ png: canvas.toDataURL('image/png'), estourou });
      }
      return pecas;
    })()`);
    fs.mkdirSync(saida, { recursive: true });
    resultado.forEach(({ png, estourou }, i) => {
      const arquivo = path.join(saida, `carrossel-${i + 1}.png`);
      fs.writeFileSync(arquivo, Buffer.from(png.split(",")[1], "base64"));
      const { width, height } = nativeImage.createFromPath(arquivo).getSize();
      console.log(
        `${arquivo} (${width} × ${height})${estourou ? " · TEXTO ESTOURANDO" : ""}`,
      );
    });
    clearTimeout(tempo);
    app.exit(0);
  } catch (erro) {
    console.error("PRÉVIA falhou:", erro.message || erro);
    app.exit(1);
  }
});
