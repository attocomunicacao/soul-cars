'use strict';
/* Layout 06 · Carrossel — 1080 × 1440 (3:4); especificação na skill /carrossel.
   Reprodução da peça de referência da Soul Cars: friso preto com quatro filetes
   dourados, modelo em cobre metálico com o ano em preto ao lado, três trapézios
   técnicos (preço · combustível · câmbio), foto do carro em estúdio e rodapé
   geométrico com contatos e logotipo.
   A faixa da foto vem pronta do motor (FOTOS/ESTUDIO/<n>.png: carro revisado, nivelado,
   em estúdio branco, com sombra e profundidade). Um PNG sem fundo escolhido à mão
   continua aceito: fica centralizado sobre o estúdio do CSS, com a sombra de chão. */
window.Layout6 = (() => {
  const LARGURA = 1080;
  const TEXTO_DO_BOTAO = 'Gerar fotos 1, 2 e 4 no estúdio';
  // Dentro do app há motor: o Carrossel sai sempre das peças do estúdio.
  const NO_APP = new URLSearchParams(location.search).has('app');
  const ALTURA = 1440;
  const ALTURA_FOTO = 598;

  const icone = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const WHATSAPP = icone(
    '<path d="M12 2.9a9.1 9.1 0 0 0-7.8 13.8L3 21l4.4-1.2A9.1 9.1 0 1 0 12 2.9Z"/>' +
      '<path d="M8.9 7.6c.3 0 .5.1.7.5l.7 1.6c.1.3.1.5-.1.8l-.5.6c-.2.2-.2.4-.1.6.5 1 1.6 2 2.6 2.5.2.1.4.1.6-.1l.6-.6c.2-.2.5-.3.8-.2l1.6.7c.3.2.5.4.5.7 0 1-.8 1.8-1.8 1.8-3.2 0-6.9-3.7-6.9-6.9 0-1 .8-1.8 1.3-2Z"/>'
  );
  const INSTAGRAM = icone(
    '<rect x="3.2" y="3.2" width="17.6" height="17.6" rx="5"/>' +
      '<circle cx="12" cy="12" r="4.1"/><circle cx="17.1" cy="6.9" r="1.05" fill="#96704d" stroke="none"/>'
  );
  const SITE = icone(
    '<circle cx="12" cy="12" r="9"/><path d="M3.2 12h17.6"/>' +
      '<path d="M12 3c2.4 2.5 3.6 5.6 3.6 9S14.4 18.5 12 21c-2.4-2.5-3.6-5.6-3.6-9S9.6 5.5 12 3Z"/>'
  );

  const root = document.createElement('article');
  root.id = 'creative6';
  root.hidden = true;
  root.setAttribute('role', 'tabpanel');
  root.setAttribute('aria-labelledby', 'tab-layout6');
  root.innerHTML = `
    <div class="v-head">
      <div class="v-title" data-max="230" data-min="90" data-limite="960">
        <h2 class="v-model"><span class="v-it"></span></h2>
        <p class="v-year"><span class="v-it"></span></p>
      </div>
      <p class="v-version v-fit" data-max="58" data-min="26"><span class="v-it"></span></p>
      <div class="v-extra"><i class="v-dot"></i><b><span class="v-it"></span></b></div>
    </div>
    <div class="v-top">
      <i class="v-stripe" style="left:650px"></i><i class="v-stripe" style="left:676px"></i>
      <i class="v-stripe" style="left:702px"></i><i class="v-stripe" style="left:728px"></i>
    </div>
    <div class="v-cards">
      <div class="v-card v-card-price"></div>
      <div class="v-card v-card-fuel"></div>
      <div class="v-card v-card-gear"></div>
      <p class="v-label v-price-label">VALOR À VISTA</p>
      <i class="v-rule v-price-rule"></i>
      <p class="v-value v-price v-fit" data-max="80" data-min="36"><span class="v-it"></span></p>
      <p class="v-label v-fuel-label">COMBUSTÍVEL</p>
      <i class="v-rule v-fuel-rule"></i>
      <p class="v-value v-fuel v-fit" data-max="92" data-min="34"><span class="v-it"></span></p>
      <p class="v-label v-gear-label">CÂMBIO</p>
      <i class="v-rule v-gear-rule"></i>
      <p class="v-value v-gear v-fit" data-max="82" data-min="28"><span class="v-it"></span></p>
    </div>
    <div class="v-photo">
      <img class="v-estudio" alt="" hidden><img class="v-shadow v-layer" alt="" hidden>
      <div class="v-car"><img data-mirror="image-main" alt="" hidden></div>
    </div>
    <div class="v-foot">
      <div class="v-copper"></div><div class="v-copper-edge"></div><div class="v-black"></div>
      <p class="v-contact v-c1">${WHATSAPP}<span></span></p>
      <p class="v-contact v-c2">${INSTAGRAM}<span></span></p>
      <p class="v-contact v-c3">${SITE}<span></span></p>
      <div class="v-logo">
        <div class="v-mark"><img src="assets/soul-logo.png" alt="Soul Cars"></div>
        <div class="v-word"><img src="assets/soul-logo.png" alt=""></div>
      </div>
    </div>`;
  document.querySelector('#preview-scale').append(root);

  // Campos que não existem na ficha do veículo: diferencial verificado e contatos da loja.
  // data-ajuste faz o app guardar estes valores junto dos demais ajustes do veículo.
  const extras = document.createElement('fieldset');
  extras.className = 'v-inputs';
  extras.innerHTML =
    '<legend><span>02</span> Carrossel</legend>' +
    '<p class="field-hint">Três peças em 1080 × 1440, com as fotos 1, 2 e 4 da pasta levadas ao estúdio branco.</p>' +
    '<label>Diferencial <span class="muted">(opcional, só o que for verdadeiro)</span>' +
    '<input name="v-diferencial" data-ajuste placeholder="COM TETO SOLAR" autocomplete="off"></label>' +
    '<label>WhatsApp<input name="v-telefone" data-ajuste value="11 96595-2083" autocomplete="off"></label>' +
    '<div class="field-row">' +
    '<label>Instagram<input name="v-instagram" data-ajuste value="@soulcarsveiculos" autocomplete="off"></label>' +
    '<label>Site<input name="v-site" data-ajuste value="soulcars.com.br" autocomplete="off"></label>' +
    '</div>' +
    '<details class="v-studio-controls"><summary>Sombra do PNG escolhido à mão</summary>' +
    '<p class="field-hint">Só para PNG carregado à mão. A peça gerada no estúdio já vem com sombra e profundidade.</p>' +
    '<label>Sombra no piso<input name="v-sombra" data-ajuste type="range" min="0" max="100" value="68" aria-label="Sombra no piso da Carrossel"></label>' +
    '<label>Suavidade da sombra<input name="v-suavidade" data-ajuste type="range" min="0" max="100" value="55" aria-label="Suavidade da sombra da Carrossel"></label>' +
    '</details>';
  document.querySelector('#editor-form').append(extras);
  extras.addEventListener('input', sync);
  extras.addEventListener('change', sync);

  // estudio: faixa pronta do motor; image: PNG sem fundo (escolhido à mão ou da pasta).
  const slides = [1, 2, 4].map((numero) => ({ numero, image: null, estudio: null, avisos: [], version: 0 }));
  const slideJobs = new Map();
  let slideIndex = 0;
  const carousel = document.createElement('div');
  carousel.className = 'v-carousel-controls';
  carousel.innerHTML = '<p class="field-hint">Carrossel com 3 peças · fotos 1, 2 e 4. Cada peça mantém os dados e o estúdio, trocando a foto do veículo.</p>' +
    '<div class="v-carousel-grid">' + slides.map((slide, index) =>
      `<div class="v-carousel-card"><button type="button" data-v-slide="${index}" aria-pressed="${index === 0}"><img alt="Foto ${slide.numero} do carrossel" hidden><span>Peça ${index + 1} · foto ${slide.numero}</span></button><button type="button" class="v-refazer" data-v-refazer="${index}" hidden title="Gera de novo esta peça no estúdio (recorte, nivelamento e perspectiva)">Refazer no estúdio</button><label>Escolher PNG<input type="file" accept="image/png" data-v-upload="${index}" aria-label="PNG da foto ${slide.numero} da Carrossel"></label></div>`
    ).join('') + '</div>' +
    '<label>Peça em edição<select name="v-slide" data-ajuste>' + slides.map((slide, index) => `<option value="${index}">Peça ${index + 1} · foto ${slide.numero}</option>`).join('') + '</select></label>' +
    '<button type="button" class="v-crop-carousel">' + TEXTO_DO_BOTAO + '</button>' +
    '<p class="field-hint v-carousel-status" aria-live="polite">' + (NO_APP ? 'As peças que faltarem no estúdio são geradas ao clicar em Baixar.' : 'Escolha os PNGs sem fundo das fotos 1, 2 e 4.') + '</p>' +
    '<ul class="v-carousel-avisos" hidden></ul>';
  extras.insertBefore(carousel, extras.querySelector('.v-studio-controls'));
  const statusEl = carousel.querySelector('.v-carousel-status');
  const avisosEl = carousel.querySelector('.v-carousel-avisos');
  /** Quantas peças estão prontas e o que o motor avisou de cada foto (vista diferente da
   *  esperada, recorte que continuou suspeito). */
  function mostrarSituacao() {
    // No app só conta a peça do estúdio (nivelada); fora dele, o PNG à mão também vale.
    const prontas = slides.filter((s) => s.estudio || (!NO_APP && s.image)).length;
    statusEl.textContent = prontas === 3
      ? 'As 3 peças estão prontas. Baixar gera as três.'
      : NO_APP
        ? `${prontas} de 3 peças no estúdio. Baixar gera as que faltam (cerca de 1 minuto por foto).`
        : `${prontas} de 3 fotos prontas.`;
    const itens = slides.flatMap((s) => [
      ...(s.bloqueia ? [`Foto ${s.numero}: o recorte continuou suspeito. Confira a peça antes de publicar.`] : []),
      ...s.avisos.map((a) => `Foto ${s.numero}: ${a}`),
      ...(NO_APP && s.image && !s.estudio ? [`Foto ${s.numero}: ainda sem o estúdio (nivelamento e perspectiva). Baixar gera a peça.`] : [])
    ]);
    avisosEl.replaceChildren(...itens.map((t) => Object.assign(document.createElement('li'), { textContent: t })));
    avisosEl.hidden = !itens.length;
  }
  const slideSelect = carousel.querySelector('[name="v-slide"]');
  const previewNav = document.createElement('nav');
  previewNav.className = 'v-preview-nav';
  previewNav.hidden = true;
  previewNav.setAttribute('aria-label', 'Visualizar peças da Carrossel');
  previewNav.innerHTML = '<span>Carrossel</span>' + slides.map((slide, index) =>
    `<button type="button" data-v-preview="${index}" aria-pressed="${index === 0}">Peça ${index + 1}<small>Foto ${slide.numero}</small></button>`
  ).join('');
  document.querySelector('#preview-stage').before(previewNav);
  previewNav.querySelectorAll('button').forEach((button) => button.addEventListener('click', () => {
    selectSlide(button.dataset.vPreview);
    slideSelect.dispatchEvent(new Event('change', { bubbles: true }));
  }));
  function selectSlide(index, forExport = false) {
    if (!forExport && typeof exporting !== 'undefined' && exporting) return;
    slideIndex = Math.max(0, Math.min(2, Number(index) || 0));
    slideSelect.value = String(slideIndex);
    carousel.querySelectorAll('[data-v-slide]').forEach((button) => button.setAttribute('aria-pressed', String(Number(button.dataset.vSlide) === slideIndex)));
    root.dataset.slide = String(slideIndex + 1);
    previewNav.querySelectorAll('button').forEach((button) => button.setAttribute('aria-pressed', String(Number(button.dataset.vPreview) === slideIndex)));
    sync();
  }
  carousel.querySelectorAll('[data-v-slide]').forEach((button) => button.addEventListener('click', () => selectSlide(button.dataset.vSlide)));
  slideSelect.addEventListener('change', () => selectSlide(slideSelect.value));
  function loadSlide(index, file, restoring = false) {
    const slide = slides[index];
    if (!slide || !file || (typeof exporting !== 'undefined' && exporting)) return Promise.resolve();
    const version = ++slide.version;
    const job = (async () => {
      if (file.type !== 'image/png' || file.size > 30 * 1024 * 1024) throw Error('Use um PNG sem fundo de até 30 MB.');
      const image = new Image();
      image.src = await readFile(file);
      await image.decode();
      if (image.naturalWidth * image.naturalHeight > 50000000) throw Error('A foto excede 50 megapixels.');
      if (!hasTransparency(image) || !caixaOpaca(image)) throw Error('A foto do carrossel precisa ter o carro recortado e fundo transparente.');
      if (version !== slide.version) return;
      slide.image = image;
      // PNG escolhido agora substitui a peça do estúdio, que foi feita com o recorte anterior.
      if (!restoring) {
        slide.estudio = null;
        slide.avisos = [];
        slide.bloqueia = false;
      }
      if (!slide.estudio) miniatura(index, image.src);
      mostrarSituacao();
      if (!restoring && window.SOUL_APP) window.parent.postMessage({ type: 'soul:vitrine-photo', numero: slide.numero, file }, location.origin);
      sync();
    })().catch((error) => {
      statusEl.textContent = error.message;
      throw error;
    }).finally(() => { if (version === slide.version) slideJobs.delete(index); });
    slideJobs.set(index, job);
    return job;
  }
  function miniatura(index, src) {
    const thumb = carousel.querySelector(`[data-v-slide="${index}"] img`);
    thumb.src = src;
    thumb.hidden = false;
  }
  /** Peça pronta do estúdio: imagem opaca na proporção da faixa (1080 × 598). */
  async function loadEstudio(index, file, avisos = [], bloqueia = false) {
    const slide = slides[index];
    if (!slide || !file) return;
    if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 40 * 1024 * 1024) throw Error('Peça do estúdio inválida.');
    const image = new Image();
    image.src = await readFile(file);
    await image.decode();
    if (Math.abs(image.naturalWidth / image.naturalHeight - LARGURA / ALTURA_FOTO) > 0.02) throw Error(`A peça do estúdio da foto ${slide.numero} não tem a proporção da faixa.`);
    slide.version++;
    slide.estudio = image;
    slide.avisos = avisos;
    slide.bloqueia = bloqueia;
    miniatura(index, image.src);
    mostrarSituacao();
    sync();
  }
  carousel.querySelectorAll('[data-v-upload]').forEach((input) => input.addEventListener('change', () => {
    const file = input.files?.[0];
    input.value = '';
    loadSlide(Number(input.dataset.vUpload), file).catch(() => {});
  }));
  const cropButton = carousel.querySelector('.v-crop-carousel');
  cropButton.hidden = !NO_APP;
  const refazerButtons = [...carousel.querySelectorAll('[data-v-refazer]')];
  refazerButtons.forEach((button) => { button.hidden = !NO_APP; });
  // Pedido em andamento ao app: resolve quando as peças chegam, rejeita se o motor falhar.
  let espera = null;
  /** Pede ao app as peças do estúdio (todas, ou só `numero` com `refazer`). A promessa termina
   *  quando as peças novas estiverem carregadas; `aoAndar` recebe o andamento em texto. */
  function gerarNoEstudio(pedido = {}, aoAndar = null) {
    if (espera) {
      if (aoAndar) espera.aoAndar = aoAndar;
      return espera.promise;
    }
    let resolve, reject;
    const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
    espera = { promise, resolve, reject, aoAndar };
    statusEl.textContent = 'Preparando o estúdio…';
    cropButton.disabled = true;
    refazerButtons.forEach((b) => { b.disabled = true; });
    window.parent.postMessage({ type: 'soul:vitrine-crop', ...pedido }, location.origin);
    return promise;
  }
  cropButton.addEventListener('click', () => { gerarNoEstudio().catch(() => {}); });
  refazerButtons.forEach((button) => button.addEventListener('click', () => {
    const slide = slides[Number(button.dataset.vRefazer)];
    if (slide) gerarNoEstudio({ numero: slide.numero, refazer: true }).catch(() => {});
  }));
  /** Peças (números das fotos) que ainda não têm a versão do estúdio carregada. */
  function faltamNoEstudio() {
    return slides.filter((s) => !s.estudio).map((s) => s.numero);
  }
  async function loadPhotos(photos) {
    // Fica em slideJobs até todas as peças decodificarem: a exportação (ready) espera.
    const job = Promise.allSettled(photos.map(async ({ numero, file, estudio, avisos, bloqueia }) => {
      const index = slides.findIndex((s) => s.numero === numero);
      if (index < 0) return;
      if (file) await loadSlide(index, file, true);
      if (estudio) await loadEstudio(index, estudio, avisos || [], Boolean(bloqueia));
    }).map((p) => p.catch((error) => { statusEl.textContent = error.message; throw error; })));
    slideJobs.set('fotos', job);
    await job;
    if (slideJobs.get('fotos') === job) slideJobs.delete('fotos');
    sync();
  }
  function validateCarousel() {
    // No app a peça sempre sai do estúdio (nivelada); o PNG cru à mão só vale fora do app.
    const faltam = NO_APP ? faltamNoEstudio() : slides.filter((s) => !s.estudio && !s.image).map((s) => s.numero);
    if (faltam.length) throw Error(`Carrossel: falta gerar no estúdio ${faltam.length === 1 ? 'a foto' : 'as fotos'} ${faltam.join(', ')}.`);
  }

  // A caixa opaca só pode ser medida com a foto decodificada.
  root.querySelector('.v-car img').addEventListener('load', () => sync());

  const value = (key) => document.querySelector(`[name="${key}"]`)?.value.trim() ?? '';

  /** Largura útil da caixa. O itálico real já entra na largura de layout; sobra só o
   *  avanço dos 3° de skew, daí a folga pequena.
   *  (scrollWidth não serve aqui: ele já inclui o avanço da transformação.) */
  const limiteDe = (el) =>
    (el.dataset.limite ? +el.dataset.limite : el.clientWidth) - Math.round(el.clientHeight * 0.03);

  const cabe = (el) => (el.querySelector('.v-it') ?? el).offsetWidth <= limiteDe(el);

  /** Reduz a fonte até o texto caber na caixa. */
  function fit(el) {
    for (let size = +el.dataset.max; size >= +el.dataset.min; size--) {
      el.style.fontSize = size + 'px';
      if (cabe(el)) break;
    }
  }

  /** Caixa opaca do recorte, em pixels da foto. O PNG sem fundo costuma ter margem
   *  transparente em volta; sem isso o carro sairia pequeno e solto no meio da faixa. */
  const caixas = new Map();
  function caixaOpaca(img) {
    const chave = img.currentSrc || img.src;
    if (caixas.has(chave)) return caixas.get(chave);
    let caixa = null;
    try {
      const escala = Math.min(1, 320 / img.naturalWidth);
      const l = Math.max(1, Math.round(img.naturalWidth * escala));
      const a = Math.max(1, Math.round(img.naturalHeight * escala));
      const tela = document.createElement('canvas');
      tela.width = l;
      tela.height = a;
      const ctx = tela.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, l, a);
      const alfa = ctx.getImageData(0, 0, l, a).data;
      const bottom = new Array(l).fill(-1);
      let x0 = l, y0 = a, x1 = -1, y1 = -1;
      for (let y = 0; y < a; y++)
        for (let x = 0; x < l; x++)
          // Só o corpo sólido define a caixa: a sombra residual semitransparente do
          // PNG não pode encolher o carro em relação às outras peças.
          if (alfa[(y * l + x) * 4 + 3] > 160) {
            if (x < x0) x0 = x;
            if (x > x1) x1 = x;
            if (y < y0) y0 = y;
            if (y > y1) y1 = y;
            bottom[x] = y;
          }
      if (x1 >= x0 && y1 >= y0)
        caixa = { x: x0 / escala, y: y0 / escala, largura: (x1 - x0 + 1) / escala, altura: (y1 - y0 + 1) / escala };
      if (caixa) {
        // Pneus formam mínimos locais no contorno, inclusive quando a roda
        // traseira está mais alta pela perspectiva. Uma divisão ao meio erra
        // este caso e confunde o para-choque com o segundo pneu.
        const smooth = bottom.map((_, x) => {
          const values = bottom.slice(Math.max(0, x - 2), x + 3).sort((a, b) => a - b);
          return values[Math.floor(values.length / 2)];
        });
        const radius = Math.max(4, Math.round((x1 - x0) * 0.09));
        const candidates = [];
        for (let x = x0; x <= x1; x++) {
          const base = smooth[x];
          if (base < y0 + (y1 - y0) * 0.52 || base < Math.max(...smooth.slice(Math.max(x0, x - 4), x + 5))) continue;
          const left = Math.min(...smooth.slice(Math.max(x0, x - radius), x + 1));
          const right = Math.min(...smooth.slice(x, Math.min(x1 + 1, x + radius + 1)));
          const prominence = base - Math.max(left, right);
          if (prominence >= 2) candidates.push({ x, y: base, prominence });
        }
        candidates.sort((a, b) => b.prominence - a.prominence || b.y - a.y);
        const picked = [];
        for (const candidate of candidates) {
          if (picked.every((p) => Math.abs(p.x - candidate.x) > (x1 - x0) * 0.23)) {
            // Centro da região de contato em vez da primeira coluna do pneu.
            const near = candidates.filter((p) => Math.abs(p.x - candidate.x) < radius && Math.abs(p.y - candidate.y) <= 2);
            picked.push({ x: near.reduce((sum, p) => sum + p.x, 0) / near.length, y: candidate.y });
          }
          if (picked.length === 2) break;
        }
        if (picked.length === 2) caixa.contacts = picked.sort((a, b) => a.x - b.x).map((p) => ({ x: p.x / escala, y: p.y / escala }));
        else {
          // Na vista frontal o para-choque une os mínimos dos pneus. Procura
          // o contato nas faixas externas, usando alfa sólido: a sombra residual
          // semitransparente do PNG não pode definir a altura do chão.
          const contatoFrontal = (inicio, fim) => {
            const colunas = [];
            for (let x = Math.ceil(x0 + (x1 - x0) * inicio); x <= x0 + (x1 - x0) * fim; x++)
              if (bottom[x] >= y0 + (y1 - y0) * 0.6) colunas.push({ x, y: bottom[x] });
            if (!colunas.length) return null;
            const base = Math.max(...colunas.map((p) => p.y));
            const apoio = colunas.filter((p) => p.y >= base - 2);
            return { x: apoio.reduce((s, p) => s + p.x, 0) / apoio.length / escala, y: base / escala };
          };
          const frontais = [contatoFrontal(0.02, 0.10), contatoFrontal(0.90, 0.98)];
          if (frontais.every(Boolean)) caixa.contacts = frontais;
        }
      }
    } catch {
      caixa = null; // foto de outra origem: segue o enquadramento simples
    }
    caixas.set(chave, caixa);
    return caixa;
  }

  /** Encaixa o PNG escolhido à mão na faixa: até 860 px de largura e 540 px de altura (a
   *  caixa .v-car), apoiado no piso com 40 px de respiro, centralizado pela caixa do carro e
   *  com a sombra de contato sob os pneus. A peça do estúdio não passa por aqui. */
  function enquadrar(hero) {
    const alvo = hero.parentElement; // .v-car
    const caixa = hero.naturalWidth ? caixaOpaca(hero) : null;
    if (!caixa) {
      hero.style.cssText = '';
      return null;
    }
    const LARGURA_ALVO = alvo.offsetWidth;
    const ALTURA_ALVO = alvo.offsetHeight;
    const k = Math.min(LARGURA_ALVO / caixa.largura, ALTURA_ALVO / caixa.altura);
    const centro = caixa.x + caixa.largura / 2;
    Object.assign(hero.style, {
      width: `${hero.naturalWidth * k}px`,
      height: `${hero.naturalHeight * k}px`,
      objectFit: 'fill',
      left: `${alvo.offsetWidth / 2 - centro * k}px`,
      top: `${alvo.offsetHeight - (caixa.y + caixa.altura) * k}px`
    });
    return {
      x: (LARGURA - alvo.offsetWidth) / 2 + parseFloat(hero.style.left),
      y: alvo.offsetTop + parseFloat(hero.style.top),
      width: hero.naturalWidth * k,
      height: hero.naturalHeight * k,
      scale: k,
      bounds: caixa
    };
  }

  // PNG escolhido à mão: só a sombra de chão do CarGrounding, sem brilho nem contorno.
  let studioKey = '';
  function studioLayers(hero, geometry) {
    const shadowImg = root.querySelector('.v-shadow');
    if (!geometry) {
      shadowImg.hidden = true;
      studioKey = '';
      return;
    }
    const scale = Math.max(1, Math.min(3, window.renderScale || 1));
    const [strength, softness] = ['v-sombra', 'v-suavidade'].map((name) => Number(value(name)) / 100);
    const usesMain = hero.src === document.querySelector('#image-main').src;
    const grounding = usesMain ? window.CarGrounding?.snapshot?.() : null;
    const key = JSON.stringify([hero.src, geometry, scale, strength, softness, grounding?.points]);
    if (studioKey === key) return;
    const { x, y, bounds, scale: k } = geometry;
    const carWidth = bounds.largura * k;
    const base = y + (bounds.y + bounds.altura) * k;
    const center = x + (bounds.x + bounds.largura / 2) * k;
    // O painel de pneus usa uma imagem contain de 870 × 650. Converte os seus
    // pontos de volta ao recorte e então ao enquadramento exclusivo da Carrossel.
    const sourceScale = Math.min(870 / hero.naturalWidth, 650 / hero.naturalHeight);
    const sourceX = (870 - hero.naturalWidth * sourceScale) / 2;
    const sourceY = 650 - hero.naturalHeight * sourceScale;
    const automatic = bounds.contacts;
    const points = automatic && (!usesMain || !window.CarGrounding?.contactsAdjusted?.())
      ? automatic.map((p) => ({ x: x + p.x * k, y: y + p.y * k }))
      : grounding?.points?.length === 2
      ? grounding.points.map((p) => ({
          x: x + (p.x - sourceX) / sourceScale * k,
          y: y + (p.y - sourceY) / sourceScale * k
        }))
      : [{ x: center - carWidth * 0.34, y: base }, { x: center + carWidth * 0.34, y: base }];
    const [a, b] = points;
    const cy = (a.y + b.y) / 2;
    const canvas = () => {
      const c = document.createElement('canvas');
      c.width = LARGURA * scale;
      c.height = ALTURA_FOTO * scale;
      const ctx = c.getContext('2d');
      ctx.scale(scale, scale);
      return { c, ctx };
    };
    shadowImg.hidden = strength <= 0;
    if (strength > 0) {
      const { c: shadowCanvas, ctx: shadow } = canvas();
      window.CarGrounding.paintFloorShadow(shadow, {
        points,
        width: carWidth,
        strength,
        soft: softness,
        depth: carWidth * 0.075,
        bodyCenter: { x: center, y: (cy + base) / 2 }
      });
      shadowImg.src = shadowCanvas.toDataURL('image/png');
    }
    studioKey = key;
  }

  // Os controles compartilhados de pneus também reposicionam estas camadas.
  let studioFrame = 0;
  for (const event of ['input', 'change', 'click']) document.addEventListener(event, (e) => {
    if (!e.target.closest?.('.grounding-controls')) return;
    cancelAnimationFrame(studioFrame);
    studioFrame = requestAnimationFrame(sync);
  });

  /** Versão + câmbio sem repetir o câmbio: tira as siglas (AT, MT, AUT) quando o câmbio
   *  vai por extenso e não repete a palavra se a versão já a traz. */
  function versaoSemRepetir(versao, cambio) {
    const v = versao.toUpperCase().trim();
    const c = cambio.toUpperCase().trim();
    if (!c) return v;
    const normal = (t) => t.normalize('NFD').replace(/[̀-ͯ]/g, '');
    const limpa = v.split(/\s+/).filter((t) => t && !/^(AT|MT|AUT\.?)$/.test(t)).join(' ');
    return normal(limpa).includes(normal(c)) ? limpa : `${limpa} ${c}`.trim();
  }

  const texto = (seletor, valor) => {
    const el = root.querySelector(seletor);
    (el.querySelector('.v-it') ?? el).textContent = valor;
  };

  function sync() {
    previewNav.hidden = window.Layouts?.current !== 6;
    const escondido = root.hidden;
    if (escondido) {
      root.style.visibility = 'hidden';
      root.hidden = false;
    }

    // Foto: a peça do estúdio ocupa a faixa inteira. Sem ela, o recorte transparente ganha
    // o estúdio do CSS e a sombra de chão; a foto com fundo próprio preenche a faixa.
    const estudio = slides[slideIndex].estudio;
    const estudioImg = root.querySelector('.v-estudio');
    estudioImg.hidden = !estudio;
    if (estudio && estudioImg.src !== estudio.src) estudioImg.src = estudio.src;
    const principal = estudio ? null : slides[slideIndex].image ?? (slideIndex === 0 ? document.querySelector('#image-main') : null);
    const comFundo = !estudio && !slides[slideIndex].image && slideIndex === 0 ? window.OriginalFloor?.source : null;
    const recortada = principal && (slides[slideIndex].image || principal.classList.contains('transparent')) && principal.getAttribute('src');
    const foto = root.querySelector('.v-photo');
    const hero = root.querySelector('.v-car img');
    foto.classList.toggle('v-pronta', Boolean(estudio));
    foto.classList.toggle('v-real', !recortada && Boolean(comFundo));
    if (!recortada && comFundo) {
      hero.removeAttribute('data-mirror');
      hero.hidden = false;
      if (hero.src !== comFundo.src) hero.src = comFundo.src;
    } else {
      hero.removeAttribute('data-mirror');
      hero.hidden = !principal || principal.hidden || !principal.getAttribute('src');
      if (!hero.hidden && hero.src !== principal.src) hero.src = principal.src;
    }
    foto.classList.toggle('v-studio', Boolean(recortada && !hero.hidden));
    if (recortada && !hero.hidden && hero.complete && hero.naturalWidth) studioLayers(hero, enquadrar(hero));
    else {
      hero.style.cssText = '';
      studioLayers(hero, null);
    }

    // Cabeçalho: modelo sem a marca e sem o ano, com o ano em preto à direita.
    const titulo = value('titulo')
      .toUpperCase()
      .replace(/\b(?:19|20)\d{2}(?:\/(?:\d{2}|\d{4}))?\b/g, '')
      .trim();
    const ano = value('ano').replace(/^ANO\s*/i, '');
    texto('.v-model', window.Layouts?.model?.() || titulo);
    texto('.v-year', ano);
    texto('.v-version', versaoSemRepetir(value('subtitulo'), value('terceiro-titulo')));

    const diferencial = value('v-diferencial').toUpperCase();
    const extra = root.querySelector('.v-extra');
    extra.hidden = !diferencial;
    if (diferencial) texto('.v-extra b', diferencial);

    // Cartões técnicos.
    const bruto = value('valor').replace(/^R\$\s*/i, '');
    const [inteiro, centavos = '00'] = bruto.split(',');
    texto('.v-price', `R$ ${inteiro || '0'},${centavos.padEnd(2, '0').slice(0, 2)}`);
    texto('.v-fuel', value('fuel').toUpperCase());
    texto('.v-gear', value('terceiro-titulo').toUpperCase());

    // Rodapé. O painel claro termina no chevron, que avança sobre as linhas do meio:
    // cada linha tem o seu limite e o texto encolhe até caber.
    const LIMITES = [280, 245, 265];
    ['.v-c1', '.v-c2', '.v-c3'].forEach((seletor, i) => {
      const linha = root.querySelector(seletor);
      const alvo = linha.querySelector('span');
      alvo.textContent = value(['v-telefone', 'v-instagram', 'v-site'][i]);
      for (let corpo = 27; corpo >= 19; corpo--) {
        linha.style.fontSize = `${corpo}px`;
        if (alvo.offsetWidth <= LIMITES[i]) break;
      }
    });

    // Modelo e ano numa linha só: o maior corpo em que o conjunto cabe na largura útil.
    // offsetWidth é medida de layout: não sofre o scale da prévia.
    const titulo6 = root.querySelector('.v-title');
    for (let corpo = +titulo6.dataset.max; corpo >= +titulo6.dataset.min; corpo--) {
      titulo6.style.fontSize = `${corpo}px`;
      if (titulo6.offsetWidth <= +titulo6.dataset.limite) break;
    }

    // A versão vai até o marcador do diferencial; sem ele, usa a linha inteira.
    const versao = root.querySelector('.v-version');
    versao.style.width = `${extra.hidden ? 960 : Math.max(320, 1080 - 70 - extra.offsetWidth - 40 - 60)}px`;

    root.querySelectorAll('.v-fit').forEach(fit);
    if (escondido) {
      root.hidden = true;
      root.style.visibility = '';
    }
  }

  async function ready() {
    await Promise.all([...slideJobs.values()]);
    await Promise.all([
      document.fonts.load('italic 800 230px "Barlow Condensed"'),
      document.fonts.load('600 31px "Barlow Condensed"')
    ]);
    await document.fonts.ready;
    if (!window.SOUL_BARLOW_CSS || !document.fonts.check('italic 800 230px "Barlow Condensed"'))
      throw Error('A fonte do layout Carrossel não carregou. Verifique a pasta assets.');
    sync();
    await Promise.all([...root.querySelectorAll('img:not([hidden])')].map((i) => i.decode()));
    // Após decodificar a foto nova, mede seu alfa e gera as camadas na resolução
    // de exportação. Aguarda os PNGs antes de html-to-image capturar o layout.
    sync();
    await Promise.all([...root.querySelectorAll('.v-layer:not([hidden])')].map((i) => i.decode()));
  }

  function errors() {
    const escondido = root.hidden;
    if (escondido) {
      root.style.visibility = 'hidden';
      root.hidden = false;
    }
    const titulo6 = root.querySelector('.v-title');
    const estourou = titulo6.offsetWidth > +titulo6.dataset.limite || [...root.querySelectorAll('.v-fit')].some((el) => !cabe(el));
    if (escondido) {
      root.hidden = true;
      root.style.visibility = '';
    }
    return estourou;
  }

  let falhou = false;
  return { sync, ready, errors, loadPhotos, selectSlide, validateCarousel, faltamNoEstudio, gerarNoEstudio,
    get currentSlide() { return slideIndex; },
    setCropping(active) {
      cropButton.disabled = active;
      refazerButtons.forEach((b) => { b.disabled = active; });
      cropButton.textContent = active ? 'Gerando no estúdio…' : TEXTO_DO_BOTAO;
      if (active) {
        falhou = false;
        return;
      }
      if (!falhou) mostrarSituacao();
      // O app termina mandando as peças e depois "cropping: false": espera elas decodificarem.
      if (espera) {
        const pedido = espera;
        espera = null;
        Promise.resolve(slideJobs.get('fotos')).then(() => pedido.resolve(), () => pedido.resolve());
      }
    },
    /** Andamento enviado pelo app enquanto o motor gera as peças. */
    setProgress(texto) {
      if (!texto) return;
      statusEl.textContent = texto;
      espera?.aoAndar?.(texto);
    },
    /** O app não conseguiu gerar as peças: mostra o motivo e destrava quem esperava. */
    setError(texto) {
      falhou = true;
      statusEl.textContent = texto || 'Não foi possível gerar as peças no estúdio.';
      if (espera) {
        const pedido = espera;
        espera = null;
        pedido.reject(new Error(statusEl.textContent));
      }
    },
    largura: LARGURA, altura: ALTURA };
})();
