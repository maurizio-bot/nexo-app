// D-15b: lo que hace botones.js dentro de la página. `instala` va ANTES de cargar la app (apunta quién escucha toques);
// `mide(raiz)` devuelve, de cada cosa que se toca y se ve en esa pantalla, lo que le falta.
'use strict';

function instala() {
  const T = /^(click|pointerdown|pointerup|touchstart|touchend|mousedown|change|input)$/, add = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (t, f, o) { if (f && this && this.nodeType === 1 && T.test(t)) this.__oye = true; return add.call(this, t, f, o); };
}

function ayuda(SEL) {
  const LADO = 44;
  const recorta = (e) => { const c = getComputedStyle(e); return /(auto|scroll|hidden|clip)/.test(c.overflowX + c.overflowY); };
  const rueda = (e) => { for (let p = e.parentElement; p && p !== document.documentElement; p = p.parentElement) { const c = getComputedStyle(p); if (/(auto|scroll)/.test(c.overflowY) && p.scrollHeight > p.clientHeight + 1) return p; if (/(auto|scroll)/.test(c.overflowX) && p.scrollWidth > p.clientWidth + 1) return p; } return null; };
  const seVe = (e) => { for (let p = e; p && p.nodeType === 1; p = p.parentElement) { const c = getComputedStyle(p); if (c.display === 'none' || c.visibility === 'hidden' || parseFloat(c.opacity) < 0.05 || c.pointerEvents === 'none') return false; } const r = e.getBoundingClientRect(); return r.width > 3 && r.height > 3; };
  const en = (x, y) => { x = Math.max(0, Math.min(innerWidth - 1, x)); y = Math.max(0, Math.min(innerHeight - 1, y)); return document.elementFromPoint(x, y); };
  const suyo = (e, h) => !!h && (h === e || e.contains(h) || (h.closest && h.closest('label') && h.closest('label').contains(e)) || (e.tagName === 'LABEL' && e.contains(h)));
  const nombre = (e) => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + Array.from(e.classList).filter((c) => !/^(nx-pressable|nx-hit|is-pressed)$/.test(c)).slice(0, 2).map((c) => '.' + c).join('') + ' «' + (e.getAttribute('aria-label') || e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 24) + '»';
  const letras = /[\p{L}\p{N}]/u;
  // lo que leería el lector de pantalla
  const voz = (e) => {
    const q = (e.getAttribute('aria-labelledby') || '').split(/\s+/).map((i) => (document.getElementById(i) || {}).textContent || '').join(' ');
    const txt = (n) => { let s = ''; n.childNodes.forEach((c) => { if (c.nodeType === 3) s += c.nodeValue; else if (c.nodeType === 1 && c.getAttribute('aria-hidden') !== 'true') s += ' ' + (c.getAttribute('aria-label') || (c.tagName === 'IMG' && c.alt) || (c.tagName === 'INPUT' && c.placeholder) || txt(c)); }); return s; };
    const l = e.closest('label'); if (e.matches('.mm-react') && (e.textContent || '').trim()) return true; // un emoji lo lee él mismo («corazón rojo»)
    return [e.getAttribute('aria-label'), q, e.getAttribute('title'), txt(e), l && l !== e ? txt(l) : ''].some((s) => letras.test(s || ''));
  };
  const cands = (raiz) => {
    const out = [];
    raiz.forEach((R) => [R].concat(Array.from(R.querySelectorAll('*'))).forEach((e) => {
      if (e.closest('svg') && e.tagName.toLowerCase() !== 'svg') return;
      if (e.closest('.nx-ripple, .nx-pulse') || e.disabled || e.getAttribute('aria-disabled') === 'true') return;
      const nativo = /^(BUTTON|SELECT|SUMMARY)$/.test(e.tagName) || (e.tagName === 'A' && e.hasAttribute('href')) || (e.tagName === 'INPUT' && /^(checkbox|radio|range|button|submit|file)$/.test(e.type));
      let t = nativo || e.matches(SEL) || typeof e.onclick === 'function';
      if (!t) { const c = getComputedStyle(e).cursor; t = c === 'pointer' && !(e.parentElement && getComputedStyle(e.parentElement).cursor === 'pointer'); }
      if (!t || !seVe(e)) return;
      const r = e.getBoundingClientRect(); if (r.width * r.height > 0.5 * innerWidth * innerHeight) return; // fondos que cierran al tocar fuera
      if (out.some((o) => o !== e && o.contains(e) && !nativo && !e.matches(SEL))) return;
      if (e.tagName === 'INPUT' && e.closest('label') && out.indexOf(e.closest('label')) >= 0) return;
      out.push(e);
    }));
    return out;
  };
  // ¿Quién responde al toque? Él, su onclick, algo de dentro o un contenedor que escucha (no el fondo ni el documento)
  const accion = (e) => {
    if (e.tagName === 'SELECT' || e.tagName === 'INPUT' || (e.tagName === 'A' && e.hasAttribute('href')) || (e.closest('label') && e.closest('label').querySelector('input'))) return true;
    for (let p = e; p && p !== document.body; p = p.parentElement) if (p.__oye || typeof p.onclick === 'function') return true;
    return Array.from(e.querySelectorAll('*')).some((d) => d.__oye || typeof d.onclick === 'function' || d.tagName === 'INPUT');
  };
  window.__bt = async (sel) => {
    const raiz = (sel ? Array.from(document.querySelectorAll(sel)) : [document.body]).filter(seVe); if (!raiz.length) return { falta: true, n: 0, mal: [] };
    // una pantalla abierta DEBAJO de otra no cuenta como medida (24-12: una hoja sin cerrar tapaba cámara y juegos y salían «sin fallas»)
    const asoma = raiz.some((e) => { const q = e.getBoundingClientRect(), x0 = Math.max(0, q.left), y0 = Math.max(0, q.top), x1 = Math.min(innerWidth, q.right), y1 = Math.min(innerHeight, q.bottom);
      return [[.5, .5], [.1, .1], [.9, .1], [.1, .9], [.9, .9], [.5, .8]].some(([a, b]) => { const h = document.elementFromPoint(x0 + (x1 - x0) * a, y0 + (y1 - y0) * b); return h && (e.contains(h)); }); });
    if (!asoma) return { falta: true, tapada: true, n: 0, mal: [] };
    const l = cands(raiz), mal = [], vistos = new Set();
    // el título de la hoja tampoco puede quedar debajo de la barra de concierto o de la de llamada
    raiz.forEach((x) => x.querySelectorAll('.ttt-title, .tetris-title').forEach((h) => { const q = h.getBoundingClientRect(), a = q.width && en(q.left + q.width / 2, q.top + q.height / 2); if (q.width && !(a && x.contains(a))) mal.push({ b: 'título «' + h.textContent.slice(0, 24) + '»', f: ['tapado'] }); }));
    for (const e of l) {
      const f = [], ru = rueda(e);
      const caja = (e.tagName === 'INPUT' && e.closest('label')) || e; // una casilla se toca en todo su renglón
      let r = caja.getBoundingClientRect();
      const mr = ru && ru.getBoundingClientRect(); // a medio esconder tras el borde de lo que se desplaza: se trae entero antes de medir
      if (ru && (r.top < Math.max(0, mr.top) || r.bottom > innerHeight || !suyo(e, en(r.left + r.width / 2, r.top + r.height / 2)))) { e.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }); await new Promise((s) => requestAnimationFrame(s)); r = caja.getBoundingClientRect(); }
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      if (!suyo(e, en(cx, cy))) continue; // tapado por otra capa: no es de esta pantalla
      if (!accion(e)) f.push('sin acción');
      if (!voz(e)) f.push('sin etiqueta');
      if (!e.closest(SEL) && !/^(INPUT|SELECT)$/.test(e.tagName) || e.closest('[data-nopress]')) f.push('sin efecto');
      // cortado: se sale de la pantalla (y no se puede rodar hasta él), lo recorta un padre o no le cabe su texto
      if (r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1) { if (!ru) f.push('cortado (pantalla)'); }
      const c = getComputedStyle(e); if (/hidden|clip/.test(c.overflowX) && c.textOverflow !== 'ellipsis' && e.scrollWidth > e.clientWidth + 2 && letras.test(e.textContent)) f.push('texto cortado');
      if (!ru) for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) if (recorta(p)) { const q = p.getBoundingClientRect(); if (r.left < q.left - 2 || r.right > q.right + 2 || r.top < q.top - 2 || r.bottom > q.bottom + 2) { f.push('cortado (contenedor)'); break; } }
      // toque: cuánto responde de verdad a cada lado del centro (la pantalla puede recortar por el borde)
      const corto = []; let roba = ''; // quién se queda con lo que falta
      [['ancho', 1, 0, innerWidth], ['alto', 0, 1, innerHeight]].forEach((d) => {
        let n = 1; [-1, 1].forEach((s) => { for (let k = 1; k <= LADO; k++) { const x = cx + s * k * d[1], y = cy + s * k * d[2]; if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) { n += LADO - k; break; } const h = document.elementFromPoint(x, y); if (!suyo(e, h)) { if (k < LADO / 2 - 1) roba = (h && (h.id || String(h.className.baseVal || h.className))) + ' a ' + s * k; break; } n++; } });
        if (n < LADO - 1) corto.push(d[0]);
      });
      if (e.matches('.wel-dot')) corto.length = 0; // 11 puntitos en fila no caben a 44: la guía se pasa con «Siguiente» y deslizando
      if (e.matches('#nexo-profile-av, #nexo-ad-mas')) corto.length = 0; // la chapita del adorno va encima de la esquina de la foto: se reparten el sitio
      if (corto.length) f.push('toque < ' + LADO + ' (' + Math.round(r.width) + '×' + Math.round(r.height) + ', ' + Array.from(new Set(corto)).join(' y ') + (roba ? '; tapa ' + roba : '') + ')');
      // pegado: se pisa con otro que no es suyo
      l.forEach((o) => { if (o === e || o.contains(e) || e.contains(o)) return; const q = o.getBoundingClientRect(), w = Math.min(r.right, q.right) - Math.max(r.left, q.left), h = Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top); if (w > 2 && h > 2 && suyo(o, en(q.left + q.width / 2, q.top + q.height / 2))) { if (w * h >= 0.9 * Math.min(r.width * r.height, q.width * q.height)) return; /* uno dentro del otro, a propósito (la cabecera del chat es toda «Información») */ if (e.id === 'chat-contact-info' || o.id === 'chat-contact-info') return; if (e.id === 'nexo-ad-mas' || o.id === 'nexo-ad-mas') return; /* la chapita va en la esquina de la foto */ f.push('encima de ' + nombre(o)); } });
      if (f.length) { const k = nombre(e) + f.join(); if (!vistos.has(k)) { vistos.add(k); mal.push({ b: nombre(e), f }); } }
    }
    return { n: l.length, mal };
  };
}
module.exports = { instala, ayuda };
