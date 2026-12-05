'use strict';
/* Layouts 07 e 08 · Stories — 03 · Disponível e 04 · Vendido, 1080 × 1920 (9:16).
   Peças para os Stories anunciando a situação do veículo: três fotos reais da pasta FOTOS
   empilhadas (padrão 2 · 1 · 6 de cima para baixo, escolhidas no painel e salvas por veículo), véu escuro, fitas
   cruzadas (verde no Disponível, vermelho no Vendido), símbolo da loja, título em duas linhas, linha do veículo, preço (só no
   Disponível) e o losango com o ícone da situação.
   As duas peças dividem as mesmas fotos e o mesmo painel; muda só o texto e o ícone.
   No app, as fotos vêm da pasta do veículo: o editor pede ao app (soul:story-request) e
   recebe a lista de fotos da pasta (soul:story-list) e os arquivos (soul:story-photos). */
window.Stories = (() => {
  const LARGURA = 1080;
  const ALTURA = 1920;
  const PADRAO = [2, 1, 6];
  const MAIOR_NUMERO = 30;
  const NO_APP = new URLSearchParams(location.search).has('app');

  const CHECK =
    '<svg viewBox="0 0 80 80" aria-hidden="true"><circle cx="40" cy="40" r="38" fill="#0b0b0b"/>' +
    '<path d="M22 41.5 34.5 54 58 28" fill="none" stroke="#fff" stroke-width="8.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const CARRINHO =
    '<svg viewBox="0 0 80 80" aria-hidden="true"><path d="M5 12h11l9 38h37l9-28H21" fill="none" stroke="#0b0b0b" stroke-width="7.5" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<path d="M25 50 21 60h44" fill="none" stroke="#0b0b0b" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<path d="M26 22h43l-7 22H31Z" fill="#0b0b0b"/><circle cx="29" cy="69" r="6" fill="#0b0b0b"/><circle cx="60" cy="69" r="6" fill="#0b0b0b"/></svg>';

  const PECAS = [
    { numero: 7, chave: 'disponivel', aba: '03 · Disponível', fita: 'DISPONÍVEL', linhas: ['DISPONÍVEL', 'NO ESTOQUE!'], icone: CHECK, preco: true },
    { numero: 8, chave: 'vendido', aba: '04 · Vendido', fita: 'VENDIDO', linhas: ['VEÍCULO', 'VENDIDO!'], icone: CARRINHO, preco: false }
  ];

  // Fotos por número: src (data URL) carregada, null quando a pasta não tem a foto.
  const fotos = new Map();
  const pedidas = new Set();
  const cargas = new Map();
  // Foto escolhida à mão (fora do app) para uma faixa; vence o número.
  const avulsas = [null, null, null];
  let disponiveis = null; // números com foto na pasta, quando o app informa

  const value = (key) => document.querySelector(`[name="${key}"]`)?.value.trim() ?? '';

  function criarPeca(peca) {
    const root = document.createElement('article');
    root.id = `creative${peca.numero}`;
    root.className = 's-story';
    root.hidden = true;
    root.setAttribute('role', 'tabpanel');
    root.setAttribute('aria-labelledby', `tab-layout${peca.numero}`);
    const fita = `${peca.fita} - `.repeat(10);
    root.innerHTML = `
      <div class="s-photos">
        <div class="s-band"><img alt="" hidden></div>
        <div class="s-band"><img alt="" hidden></div>
        <div class="s-band"><img alt="" hidden></div>
      </div>
      <div class="s-veil"></div>
      <div class="s-logo"><img src="assets/soul-logo.png" alt="Soul Cars"></div>
      <h2 class="s-title" data-max="160" data-min="90">
        <span class="s-line s-line-1"><span class="s-it">${peca.linhas[0]}</span></span>
        <span class="s-line s-line-2"><span class="s-it">${peca.linhas[1]}</span></span>
      </h2>
      <p class="s-vehicle" data-max="36" data-min="22"><span></span></p>
      ${peca.preco ? '<p class="s-price" data-max="50" data-min="34"><span></span></p>' : ''}
      <div class="s-badge">${peca.icone}</div>
      <div class="s-tape s-tape-1"><span>${fita}</span></div>
      <div class="s-tape s-tape-2"><span>${fita}</span></div>
      <div class="s-tape s-tape-3"><span>${fita}</span></div>
      <div class="s-tape s-tape-4"><span>${fita}</span></div>`;
    document.querySelector('#preview-scale').append(root);
    return { ...peca, root };
  }
  const pecas = PECAS.map(criarPeca);

  // Barra acima da prévia, compartilhada pelas duas peças (o formulário lateral fica oculto
  // na aba Criativos, como no Carrossel). data-ajuste: o app guarda os valores por veículo.
  const painel = document.createElement('nav');
  painel.className = 's-toolbar';
  painel.hidden = true;
  painel.setAttribute('aria-label', 'Fotos e atualização dos Stories');
  const opcoes = (padrao) =>
    Array.from({ length: MAIOR_NUMERO }, (_, i) => i + 1)
      .map((n) => `<option value="${n}"${n === padrao ? ' selected' : ''}>Foto ${n}</option>`)
      .join('');
  painel.innerHTML =
    '<div class="s-bands">' +
    PADRAO.map((padrao, i) =>
      `<div class="s-band-control">` +
      `<label>Faixa ${i + 1}<select name="s-foto-${i + 1}" data-ajuste aria-label="Foto da faixa ${i + 1} dos Stories">${opcoes(padrao)}</select></label>` +
      `<input type="range" name="s-pos-${i + 1}" data-ajuste min="0" max="100" value="50" title="Enquadramento vertical" aria-label="Enquadramento vertical da faixa ${i + 1} dos Stories">` +
      (NO_APP ? '' : `<label class="s-upload">Escolher<input type="file" accept="image/png,image/jpeg,image/webp" data-s-upload="${i}" aria-label="Foto da faixa ${i + 1} dos Stories"></label>`) +
      `</div>`
    ).join('') +
    '</div>' +
    `<button type="button" class="s-atualizar" title="Busca de novo as fotos da pasta e volta à ordem padrão (fotos ${PADRAO.join(' · ')}, de cima para baixo)">Atualizar criativo</button>` +
    '<ul class="s-avisos" hidden></ul>';
  document.querySelector('#preview-stage').before(painel);
  // Durante a exportação os controles ficam travados, como os do formulário.
  document.addEventListener('soul:exporting', (event) => {
    painel.querySelectorAll('select,input,button').forEach((el) => { el.disabled = Boolean(event.detail); });
  });
  const avisosEl = painel.querySelector('.s-avisos');

  /** Números escolhidos para as três faixas. */
  const escolhidos = () => [1, 2, 3].map((i) => Number(value(`s-foto-${i}`)) || PADRAO[i - 1]);

  /** Marca nos seletores as fotos que não existem na pasta. */
  function marcarOpcoes() {
    painel.querySelectorAll('select').forEach((select) => {
      for (const option of select.options) {
        const n = Number(option.value);
        option.textContent = disponiveis && !disponiveis.includes(n) ? `Foto ${n} (sem foto)` : `Foto ${n}`;
      }
    });
  }

  /** Pede ao app as fotos escolhidas que ainda não chegaram. Só depois da lista da pasta. */
  function pedirFaltantes() {
    if (!window.SOUL_APP || !disponiveis) return;
    const faltam = escolhidos().filter((n) => !fotos.has(n) && !pedidas.has(n) && disponiveis.includes(n));
    for (const n of escolhidos()) if (!disponiveis.includes(n) && !fotos.get(n)) fotos.set(n, null);
    if (!faltam.length) return;
    faltam.forEach((n) => pedidas.add(n));
    window.parent.postMessage({ type: 'soul:story-request', numeros: faltam }, location.protocol === 'file:' ? '*' : location.origin);
  }

  async function lerImagem(file) {
    // eslint-disable-next-line no-undef -- readFile é global do script.js
    const src = await readFile(file);
    const image = new Image();
    image.src = src;
    await image.decode();
    if (image.naturalWidth * image.naturalHeight > 50000000) throw Error('A foto excede 50 megapixels.');
    return src;
  }

  /** Recebe do app a lista de números com foto na pasta FOTOS. */
  function setDisponiveis(lista) {
    disponiveis = (Array.isArray(lista) ? lista : []).filter((n) => Number.isInteger(n) && n > 0);
    marcarOpcoes();
    pedirFaltantes();
    sync();
  }

  /** Carrega as fotos enviadas pelo app ({numero, file}) e marca as que faltaram. */
  function loadPhotos(photos = [], faltam = []) {
    const job = Promise.allSettled(
      photos.map(async ({ numero, file }) => {
        if (!Number.isInteger(numero) || !(file instanceof Blob)) return;
        try {
          fotos.set(numero, await lerImagem(file));
        } catch {
          fotos.set(numero, null);
        } finally {
          pedidas.delete(numero);
        }
      })
    ).then(() => {
      // Uma resposta atrasada não apaga a foto que já chegou.
      for (const n of faltam) if (Number.isInteger(n)) { if (!fotos.get(n)) fotos.set(n, null); pedidas.delete(n); }
      sync();
    });
    cargas.set(job, job);
    job.finally(() => cargas.delete(job));
    return job;
  }

  painel.addEventListener('change', (event) => {
    const input = event.target.closest?.('[data-s-upload]');
    if (input) {
      const file = input.files?.[0];
      input.value = '';
      if (!file) return;
      const indice = Number(input.dataset.sUpload);
      const job = lerImagem(file)
        .then((src) => { avulsas[indice] = src; sync(); })
        .catch((error) => mostrarAvisos([error.message]));
      cargas.set(job, job);
      job.finally(() => cargas.delete(job));
      return;
    }
    if (event.target.tagName === 'SELECT') {
      // Trocar o número volta a faixa para a foto da pasta.
      avulsas[Number(event.target.name.slice(-1)) - 1] = null;
      pedirFaltantes();
    }
    sync();
  });
  painel.addEventListener('input', sync);

  /** Atualizar criativo: volta as faixas à ordem padrão e ao enquadramento central, esquece
   *  as fotos já lidas e pede ao app a lista da pasta de novo (fotos renomeadas ou trocadas).
   *  Os novos valores são salvos no veículo pela ponte do app, como qualquer ajuste. */
  painel.querySelector('.s-atualizar').addEventListener('click', () => {
    PADRAO.forEach((numero, i) => {
      painel.querySelector(`[name="s-foto-${i + 1}"]`).value = String(numero);
      painel.querySelector(`[name="s-pos-${i + 1}"]`).value = '50';
    });
    // Fora do app não há pasta: as fotos escolhidas à mão continuam.
    if (window.SOUL_APP) {
      avulsas.fill(null);
      fotos.clear();
      pedidas.clear();
      disponiveis = null;
      window.parent.postMessage({ type: 'soul:story-refresh' }, location.protocol === 'file:' ? '*' : location.origin);
    }
    // "input" repinta e faz a ponte salvar os novos valores no veículo.
    painel.querySelector('[name="s-foto-1"]').dispatchEvent(new Event('input', { bubbles: true }));
  });

  function mostrarAvisos(itens) {
    avisosEl.replaceChildren(...itens.map((t) => Object.assign(document.createElement('li'), { textContent: t })));
    avisosEl.hidden = !itens.length;
  }

  /** Foto de cada faixa: a escolhida à mão ou a da pasta. */
  const fontes = () => escolhidos().map((n, i) => avulsas[i] ?? fotos.get(n) ?? null);

  /** Versão sem repetir o câmbio (mesma regra do Carrossel). */
  const versao = (v, c) => window.Layouts?.versao?.(v, c) ?? `${v} ${c}`.trim();

  function textoVeiculo(peca) {
    const titulo = value('titulo')
      .toUpperCase()
      .replace(/\b(?:19|20)\d{2}(?:\/(?:\d{2}|\d{4}))?\b/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    const ano = value('ano').replace(/^ANO\s*/i, '');
    const cambio = value('terceiro-titulo').toUpperCase();
    if (peca.preco) return [titulo, versao(value('subtitulo'), cambio), ano].filter(Boolean).join(' ');
    // O câmbio já vem em campo próprio: a versão perde as siglas (AT, MT, AUT).
    const versaoLimpa = value('subtitulo').toUpperCase().split(/\s+/).filter((t) => t && !(cambio && /^(AT|MT|AUT\.?)$/.test(t))).join(' ');
    const modelo = [titulo, versaoLimpa].filter(Boolean).join(' ');
    return [modelo, value('fuel').toUpperCase(), cambio, ano].filter(Boolean).join(' | ');
  }

  function textoPreco() {
    const bruto = value('valor').replace(/^R\$\s*/i, '');
    const [inteiro, centavos = '00'] = bruto.split(',');
    return `R$ ${inteiro || '0'},${centavos.padEnd(2, '0').slice(0, 2)}`;
  }

  /** Reduz o corpo até cada linha caber na largura (medida de layout, sem o scale da prévia). */
  function fit(el, linhas, limite) {
    for (let corpo = +el.dataset.max; corpo >= +el.dataset.min; corpo--) {
      el.style.fontSize = `${corpo}px`;
      if (linhas.every((l) => l.offsetWidth <= limite)) return true;
    }
    return false;
  }

  // Largura útil: 940 px, menos a folga do avanço do skew no título.
  const LIMITE = LARGURA - 2 * 70;

  function syncPeca(peca) {
    const { root } = peca;
    const escondido = root.hidden;
    if (escondido) {
      root.style.visibility = 'hidden';
      root.hidden = false;
    }
    const imagens = root.querySelectorAll('.s-band img');
    fontes().forEach((src, i) => {
      imagens[i].hidden = !src;
      if (src && imagens[i].getAttribute('src') !== src) imagens[i].src = src;
    });
    [1, 2, 3].forEach((i) => root.style.setProperty(`--s-pos-${i}`, `${Number(value(`s-pos-${i}`) || 50)}%`));

    const titulo = root.querySelector('.s-title');
    peca.estouro = !fit(titulo, [...titulo.querySelectorAll('.s-it')], LIMITE - Math.round(titulo.offsetHeight * 0.03));

    let topo = titulo.offsetTop + titulo.offsetHeight + 26;
    const veiculo = root.querySelector('.s-vehicle');
    veiculo.querySelector('span').textContent = textoVeiculo(peca);
    veiculo.style.top = `${topo}px`;
    // Uma linha só, enquanto couber em 28 px ou mais; depois quebra em até duas linhas.
    veiculo.classList.remove('s-wrap');
    veiculo.dataset.min = '28';
    if (!fit(veiculo, [veiculo.querySelector('span')], LIMITE)) {
      veiculo.classList.add('s-wrap');
      veiculo.dataset.min = '22';
      let coube = false;
      for (let corpo = +veiculo.dataset.max; corpo >= 22 && !coube; corpo--) {
        veiculo.style.fontSize = `${corpo}px`;
        coube = veiculo.offsetHeight <= Math.ceil(corpo * 1.34 * 2) + 1;
      }
      if (!coube) peca.estouro = true;
    }
    topo += veiculo.offsetHeight + 14;
    const preco = root.querySelector('.s-price');
    if (preco) {
      preco.querySelector('span').textContent = textoPreco();
      preco.style.top = `${topo}px`;
      if (!fit(preco, [preco.querySelector('span')], LIMITE)) peca.estouro = true;
    }
    if (escondido) {
      root.hidden = true;
      root.style.visibility = '';
    }
  }

  function sync() {
    pecas.forEach(syncPeca);
    const itens = escolhidos().flatMap((n, i) =>
      !avulsas[i] && fotos.has(n) && fotos.get(n) === null ? [`Faixa ${i + 1}: a foto ${n} não está na pasta FOTOS.`] : []
    );
    mostrarAvisos(itens);
  }

  async function ready() {
    await Promise.all([...cargas.values()]);
    await Promise.all([
      document.fonts.load('italic 800 150px "Barlow Condensed"'),
      document.fonts.load('italic 900 46px "Barlow Condensed"'),
      document.fonts.load('300 36px Montserrat'),
      document.fonts.load('500 50px Montserrat')
    ]);
    await document.fonts.ready;
    if (!window.SOUL_BARLOW_CSS || !document.fonts.check('italic 800 150px "Barlow Condensed"'))
      throw Error('A fonte dos Stories não carregou. Verifique a pasta assets.');
    sync();
    await Promise.all(pecas.flatMap((p) => [...p.root.querySelectorAll('img:not([hidden])')].map((i) => i.decode())));
  }

  /** Confere se as três faixas têm foto; lança o erro para o usuário. */
  function validate() {
    const faltam = fontes().flatMap((src, i) => (src ? [] : [i + 1]));
    if (faltam.length) {
      const numeros = escolhidos();
      throw Error(`Stories: falta a foto ${faltam.map((f) => numeros[f - 1]).join(', ')} na pasta FOTOS (faixa ${faltam.join(', ')}). Escolha outra foto no painel.`);
    }
  }

  const api = (peca) => ({
    sync,
    ready,
    validate,
    /** true quando algum texto não coube nem no menor corpo. */
    errors() {
      syncPeca(peca);
      return Boolean(peca.estouro);
    },
    chave: peca.chave,
    largura: LARGURA,
    altura: ALTURA
  });
  window.Layout7 = api(pecas[0]);
  window.Layout8 = api(pecas[1]);
  return { sync, loadPhotos, setDisponiveis, escolhidos, painel };
})();
