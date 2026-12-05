/**
 * Registro dos layouts do editor de criativos (01 Tráfego Pago = 4, 02 Carrossel = 6,
 * 03 Stories Disponível = 7, 04 Stories Vendido = 8) e troca entre eles.
 */
 'use strict';
window.Layouts = (() => {
  const first = document.querySelector('#creative');
  const value = key => document.querySelector(`[name="${key}"]`)?.value.trim() ?? '';
  const LAYOUTS = [4, 6, 7, 8];
  let selected = 4, frame = 0;
  function model() {
    const title = value('titulo')
      .toUpperCase()
      .replace(/\b(?:19|20)\d{2}(?:\/(?:\d{2}|\d{4}))?\b/g, '')
      .trim();
    return (
      title
        .replace(
          /^(?:MERCEDES[- ]BENZ|LAND ROVER|ALFA ROMEO|FORD|RENAULT|CHEVROLET|VOLKSWAGEN|VW|FIAT|TOYOTA|HONDA|HYUNDAI|NISSAN|PEUGEOT|CITRO[EË]N|SUZUKI|JEEP|KIA|BMW|AUDI|VOLVO|BYD|CHERY|CAOA CHERY|MITSUBISHI)\s+/,
          ''
        )
        .trim() || title
    );
  }

  /** Versão + câmbio sem repetir o câmbio: tira as siglas (AT, MT, AUT) quando o câmbio
   *  vai por extenso e não repete a palavra se a versão já a traz. */
  function versao(versaoTexto, cambio) {
    const v = versaoTexto.toUpperCase().trim();
    const c = cambio.toUpperCase().trim();
    if (!c) return v;
    const normal = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const limpa = v.split(/\s+/).filter((t) => t && !/^(AT|MT|AUT\.?)$/.test(t)).join(' ');
    return normal(limpa).includes(normal(c)) ? limpa : `${limpa} ${c}`.trim();
  }

  function sync() { window.Layout4.sync(); window.Layout6.sync(); window.Stories?.sync(); }
  function choose(number) {
    if (typeof exporting !== 'undefined' && exporting) return;
    selected = LAYOUTS.includes(number) ? number : 4;
    for (const n of LAYOUTS) document.querySelector(`#creative${n}`).hidden = selected !== n;
    document.querySelector('#export-button').innerHTML = 'Baixar';
    document.querySelectorAll('[data-layout]').forEach(button => {
      const active = Number(button.dataset.layout) === selected;
      button.setAttribute('aria-selected', String(active)); button.tabIndex = active ? 0 : -1;
    });
    document.querySelector('.g-controls').closest('.editor-section')?.toggleAttribute('hidden', selected !== 4);
    document.querySelector('.v-inputs').closest('.editor-section')?.toggleAttribute('hidden', selected !== 6);
    // Barra dos Stories acima da prévia: aparece antes de a prévia ser redimensionada.
    document.querySelector('.s-toolbar')?.toggleAttribute('hidden', selected !== 7 && selected !== 8);
    window.ajustarPrevia?.(); sync();
    const resolution = document.querySelector('#export-resolution');
    const [largura, altura] = window.tamanhoDoLayout?.(selected) ?? [1080, 1920];
    if (resolution) for (const option of resolution.options) option.textContent = `${option.value === '1' ? 'Padrão' : 'Alta'} · ${largura * Number(option.value)} × ${altura * Number(option.value)}`;
  }
  document.querySelectorAll('[data-layout]').forEach(button => {
    button.addEventListener('click', () => choose(Number(button.dataset.layout)));
    button.addEventListener('keydown', event => {
      if (['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) {
        event.preventDefault();
        const i = LAYOUTS.indexOf(selected);
        choose(event.key === 'Home' ? LAYOUTS[0]
          : event.key === 'End' ? LAYOUTS[LAYOUTS.length - 1]
          : LAYOUTS[(i + (event.key === 'ArrowRight' ? 1 : LAYOUTS.length - 1)) % LAYOUTS.length]);
        document.querySelector(`[data-layout="${selected}"]`).focus();
      }
    });
  });
  new MutationObserver(() => { cancelAnimationFrame(frame); frame = requestAnimationFrame(sync); }).observe(first, {subtree:true, attributes:true});
  document.querySelector('#editor-form').addEventListener('input', sync);
  document.fonts.ready.then(sync);
  document.addEventListener('DOMContentLoaded', () => choose(4));
  async function zip(files) {
    const enc = new TextEncoder(),
      parts = [],
      central = [];
    let offset = 0;
    function crc(bytes) {
      let c = 0xffffffff;
      for (const b of bytes) {
        c ^= b;
        for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
      }
      return (c ^ 0xffffffff) >>> 0;
    }
    for (const file of files) {
      const bytes = new Uint8Array(await file.blob.arrayBuffer()),
        name = enc.encode(file.name),
        sum = crc(bytes);
      const local = new Uint8Array(30 + name.length),
        v = new DataView(local.buffer);
      v.setUint32(0, 0x04034b50, true);
      v.setUint16(4, 20, true);
      v.setUint16(6, 0x800, true);
      v.setUint32(14, sum, true);
      v.setUint32(18, bytes.length, true);
      v.setUint32(22, bytes.length, true);
      v.setUint16(26, name.length, true);
      local.set(name, 30);
      parts.push(local, bytes);
      const record = new Uint8Array(46 + name.length),
        r = new DataView(record.buffer);
      r.setUint32(0, 0x02014b50, true);
      r.setUint16(4, 20, true);
      r.setUint16(6, 20, true);
      r.setUint16(8, 0x800, true);
      r.setUint32(16, sum, true);
      r.setUint32(20, bytes.length, true);
      r.setUint32(24, bytes.length, true);
      r.setUint16(28, name.length, true);
      r.setUint32(42, offset, true);
      record.set(name, 46);
      central.push(record);
      offset += local.length + bytes.length;
    }
    const end = new Uint8Array(22),
      e = new DataView(end.buffer);
    e.setUint32(0, 0x06054b50, true);
    e.setUint16(8, files.length, true);
    e.setUint16(10, files.length, true);
    e.setUint32(
      12,
      central.reduce((sum, p) => sum + p.length, 0),
      true
    );
    e.setUint32(16, offset, true);
    return new Blob([...parts, ...central, end], { type: 'application/zip' });
  }
  return { get current() { return selected; }, layouts: LAYOUTS, sync, choose, zip, model, versao };
})();
