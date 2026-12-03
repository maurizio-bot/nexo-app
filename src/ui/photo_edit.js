/**
 * NEXO — Editar una foto antes de mandarla (03-12; pedido del dueño: «editar imágenes», como en las otras apps).
 * En «Antes de enviar» (gallery_review.js) tocar una FOTO abre este editor a pantalla completa:
 *  - Dibujar (lápiz con 6 colores), Texto (se escribe abajo y se arrastra con el dedo), Girar 90°, Recortar (marco con 4 esquinas),
 *    Deshacer y «Listo». La ✕ o el atrás de Android (chat_nav.js, por __nexoClose) salen sin cambiar nada.
 *  - Girar y recortar «aplanan» lo dibujado (queda pegado a la foto); el lápiz y los textos se deshacen de uno en uno.
 *  - La foto se trabaja a 2048 px como mucho (al mandar se comprime a 1600 px de todos modos) y sale en JPEG 92 % como un File
 *    nuevo con el mismo nombre; el envío sigue igual (pickers.js manda el arreglo de archivos tal cual).
 */
import { t } from './i18n.js';

var MAX_SIDE = 2048, MAX_UNDO = 6;
var COLORS = ['#ffffff', '#111111', '#ff3b30', '#ffcc00', '#34c759', '#0a84ff'];
var CSS = '#nexo-photo-edit{position:fixed;inset:0;z-index:9210;background:#000;display:flex;flex-direction:column;color:#fff;touch-action:none;' +
  'font-family:inherit}#nexo-photo-edit .pe-top,#nexo-photo-edit .pe-tools{display:flex;align-items:center;justify-content:space-between;' +
  'gap:6px;padding:10px 12px}#nexo-photo-edit .pe-top{padding-top:calc(10px + env(safe-area-inset-top,0px))}' +
  '#nexo-photo-edit .pe-tools{padding-bottom:calc(10px + env(safe-area-inset-bottom,0px));justify-content:space-around}' +
  '#nexo-photo-edit button{background:rgba(255,255,255,.12);color:#fff;border:0;border-radius:18px;min-width:44px;min-height:40px;' +
  'padding:0 12px;font-size:15px}#nexo-photo-edit button.on{background:#fff;color:#000}#nexo-photo-edit .pe-done{background:var(--nx-cyan,#0a84ff)}' +
  '#nexo-photo-edit .pe-stage{flex:1;position:relative;display:flex;align-items:center;justify-content:center;overflow:hidden}' +
  '#nexo-photo-edit canvas{max-width:100%;max-height:100%;display:block}' +
  '#nexo-photo-edit .pe-row{display:flex;gap:8px;justify-content:center;padding:4px 12px;min-height:40px;align-items:center}' +
  '#nexo-photo-edit .pe-dot{width:30px;height:30px;min-width:30px;border-radius:50%;padding:0;border:2px solid rgba(255,255,255,.5)}' +
  '#nexo-photo-edit .pe-dot.on{border:3px solid #fff;transform:scale(1.15)}' +
  '#nexo-photo-edit .pe-row input{flex:1;min-width:0;font-size:16px;padding:8px 10px;border-radius:16px;border:0}' +
  '#nexo-photo-edit .pe-crop{position:absolute;border:2px solid #fff;box-shadow:0 0 0 9999px rgba(0,0,0,.55);pointer-events:none}' +
  '#nexo-photo-edit .pe-h{position:absolute;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;background:#fff}';

function _css() {
  if (document.getElementById('nexo-photo-edit-css')) return;
  var st = document.createElement('style'); st.id = 'nexo-photo-edit-css'; st.textContent = CSS; document.head.appendChild(st);
}
function _canvas(w, h) { var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
function _loadImage(file) {
  return new Promise(function(res, rej) {
    var url = '';
    try { url = URL.createObjectURL(file); } catch (e) { rej(e); return; }
    var img = new Image();
    img.onload = function() { res({ img: img, url: url }); };
    img.onerror = function() { try { URL.revokeObjectURL(url); } catch (e) {} rej(new Error('no se pudo leer la foto')); }; // i18n-ok: registro
    img.src = url;
  });
}

// Pura (sin pantalla): rectángulo de recorte en píxeles a partir del marco normalizado (0–1), dentro de la foto y de al menos 16 px.
export function _cropPx(r, w, h) {
  var x0 = Math.max(0, Math.min(1, Math.min(r.x0, r.x1))), x1 = Math.max(0, Math.min(1, Math.max(r.x0, r.x1)));
  var y0 = Math.max(0, Math.min(1, Math.min(r.y0, r.y1))), y1 = Math.max(0, Math.min(1, Math.max(r.y0, r.y1)));
  var x = Math.round(x0 * w), y = Math.round(y0 * h);
  return { x: x, y: y, w: Math.max(16, Math.min(w - x, Math.round((x1 - x0) * w))), h: Math.max(16, Math.min(h - y, Math.round((y1 - y0) * h))) };
}

// file: la foto. onDone(nuevoFile) solo si se cambió algo y se tocó «Listo». Devuelve el overlay (o null si no es una foto).
export function openPhotoEditor(file, onDone) {
  if (!file || String(file.type || '').indexOf('image') !== 0) return null;
  var old = document.getElementById('nexo-photo-edit');
  if (old && typeof old.__nexoClose === 'function') old.__nexoClose();
  _css();
  var ov = document.createElement('div');
  ov.id = 'nexo-photo-edit'; ov.setAttribute('role', 'dialog');
  var L = {
    cancel: t('media_cancel', 'Cancelar'), done: t('pe_done', 'Listo'), draw: t('pe_draw', 'Dibujar'), text: t('pe_text', 'Texto'),
    rot: t('pe_rotate', 'Girar'), crop: t('pe_crop', 'Recortar'), undo: t('pe_undo', 'Deshacer'), apply: t('pe_apply', 'Aplicar'),
    ph: t('pe_text_ph', 'Escribe el texto…'), add: t('pe_add', 'Poner')
  };
  ov.innerHTML = '<div class="pe-top"><button type="button" class="pe-x" aria-label="' + L.cancel + '">✕</button>' +
    '<button type="button" class="pe-undo" aria-label="' + L.undo + '" title="' + L.undo + '">↶</button>' +
    '<button type="button" class="pe-done">' + L.done + '</button></div>' +
    '<div class="pe-stage"><canvas></canvas></div><div class="pe-row"></div>' +
    '<div class="pe-tools"><button type="button" data-m="draw">✏️ ' + L.draw + '</button><button type="button" data-m="text">Aa ' + L.text + '</button>' +
    '<button type="button" data-m="rot" aria-label="' + L.rot + '">⟳</button><button type="button" data-m="crop">⛶ ' + L.crop + '</button></div>';
  var cv = ov.querySelector('canvas'), stage = ov.querySelector('.pe-stage'), row = ov.querySelector('.pe-row');
  var base = null, strokes = [], texts = [], undo = [], mode = '', color = COLORS[2], changed = false, closed = false, url = '';
  var crop = null, cropEl = null, drag = null;

  function lw() { return Math.max(3, Math.round(Math.max(base.width, base.height) * 0.008)); }
  function fs() { return Math.max(18, Math.round(Math.max(base.width, base.height) * 0.06)); }
  function paint(ctx) {
    ctx.drawImage(base, 0, 0);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    strokes.forEach(function(s) {
      ctx.strokeStyle = s.c; ctx.lineWidth = s.w; ctx.beginPath();
      s.p.forEach(function(p, i) { if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); });
      if (s.p.length === 1) ctx.lineTo(s.p[0][0] + 0.1, s.p[0][1]);
      ctx.stroke();
    });
    texts.forEach(function(x) {
      ctx.font = 'bold ' + x.s + 'px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = Math.max(2, x.s / 8); ctx.strokeStyle = x.c === '#111111' ? '#fff' : '#000'; ctx.strokeText(x.v, x.x, x.y);
      ctx.fillStyle = x.c; ctx.fillText(x.v, x.x, x.y);
    });
  }
  function render() { if (!base) return; if (cv.width !== base.width || cv.height !== base.height) { cv.width = base.width; cv.height = base.height; } paint(cv.getContext('2d')); placeCrop(); }
  function flat() { var c = _canvas(base.width, base.height); paint(c.getContext('2d')); return c; }
  function pushUndo(kind) { undo.push({ k: kind, base: base, strokes: strokes.slice(), texts: texts.map(function(x) { return Object.assign({}, x); }) }); if (undo.length > MAX_UNDO) undo.shift(); }
  function pt(e) {
    var r = cv.getBoundingClientRect();
    return [(e.clientX - r.left) / Math.max(1, r.width) * cv.width, (e.clientY - r.top) / Math.max(1, r.height) * cv.height];
  }
  function setMode(m) {
    if (m === 'rot') { rotate(); return; }
    if (mode === 'crop' && m !== 'crop') endCrop(false);
    mode = mode === m ? '' : m;
    ov.querySelectorAll('.pe-tools button').forEach(function(b) { b.classList.toggle('on', b.dataset.m === mode); });
    row.innerHTML = '';
    if (mode === 'draw' || mode === 'text') {
      COLORS.forEach(function(c) {
        var d = document.createElement('button'); d.type = 'button'; d.className = 'pe-dot' + (c === color ? ' on' : '');
        d.style.background = c; d.setAttribute('aria-label', c);
        d.addEventListener('click', function() { color = c; row.querySelectorAll('.pe-dot').forEach(function(o) { o.classList.toggle('on', o === d); }); });
        row.appendChild(d);
      });
    }
    if (mode === 'text') {
      var inp = document.createElement('input'); inp.type = 'text'; inp.maxLength = 80; inp.placeholder = L.ph; inp.enterKeyHint = 'done';
      var ok = document.createElement('button'); ok.type = 'button'; ok.textContent = L.add;
      var put = function() {
        var v = String(inp.value || '').trim(); if (!v) return;
        pushUndo('t'); texts.push({ v: v, c: color, s: fs(), x: base.width / 2, y: base.height / 2 }); changed = true; inp.value = ''; render();
        console.log('[ATTACH] Editar foto: texto puesto');
      };
      ok.addEventListener('click', put);
      inp.addEventListener('keydown', function(e) { if (e.key === 'Enter') { e.preventDefault(); put(); } });
      var r2 = document.createElement('div'); r2.className = 'pe-row'; r2.style.width = '100%'; r2.appendChild(inp); r2.appendChild(ok);
      row.style.flexWrap = 'wrap'; row.appendChild(r2);
    }
    if (mode === 'crop') startCrop();
  }
  function rotate() {
    if (mode === 'crop') endCrop(false);
    pushUndo('r');
    var src = flat(), c = _canvas(src.height, src.width), x = c.getContext('2d');
    x.translate(c.width, 0); x.rotate(Math.PI / 2); x.drawImage(src, 0, 0);
    base = c; strokes = []; texts = []; changed = true; render();
    console.log('[ATTACH] Editar foto: girada 90°');
  }
  function startCrop() {
    crop = { x0: 0.05, y0: 0.05, x1: 0.95, y1: 0.95 };
    cropEl = document.createElement('div'); cropEl.className = 'pe-crop';
    ['00', '10', '01', '11'].forEach(function(k) { var h = document.createElement('div'); h.className = 'pe-h'; h.dataset.k = k; cropEl.appendChild(h); });
    stage.appendChild(cropEl);
    var ap = document.createElement('button'); ap.type = 'button'; ap.className = 'pe-done'; ap.textContent = L.apply;
    ap.addEventListener('click', function() { endCrop(true); setMode('crop'); });
    row.appendChild(ap);
    placeCrop();
  }
  function placeCrop() {
    if (!cropEl || !crop) return;
    var r = cv.getBoundingClientRect(), s = stage.getBoundingClientRect();
    var x0 = Math.min(crop.x0, crop.x1), x1 = Math.max(crop.x0, crop.x1), y0 = Math.min(crop.y0, crop.y1), y1 = Math.max(crop.y0, crop.y1);
    cropEl.style.left = (r.left - s.left + x0 * r.width) + 'px'; cropEl.style.top = (r.top - s.top + y0 * r.height) + 'px';
    cropEl.style.width = ((x1 - x0) * r.width) + 'px'; cropEl.style.height = ((y1 - y0) * r.height) + 'px';
    cropEl.querySelectorAll('.pe-h').forEach(function(h) { h.style.left = (h.dataset.k[0] === '1' ? 100 : 0) + '%'; h.style.top = (h.dataset.k[1] === '1' ? 100 : 0) + '%'; });
  }
  function endCrop(apply) {
    if (apply && crop && base) {
      var p = _cropPx(crop, base.width, base.height);
      if (p.w < base.width || p.h < base.height) {
        pushUndo('c');
        var src = flat(), c = _canvas(p.w, p.h); c.getContext('2d').drawImage(src, p.x, p.y, p.w, p.h, 0, 0, p.w, p.h);
        base = c; strokes = []; texts = []; changed = true;
        console.log('[ATTACH] Editar foto: recortada a ' + p.w + '×' + p.h);
      }
    }
    if (cropEl) cropEl.remove();
    cropEl = null; crop = null; render();
  }
  function hitText(p) {
    for (var i = texts.length - 1; i >= 0; i--) {
      var x = texts[i], ctx = cv.getContext('2d'); ctx.font = 'bold ' + x.s + 'px sans-serif';
      var w = ctx.measureText(x.v).width / 2 + x.s * 0.3, h = x.s * 0.8;
      if (Math.abs(p[0] - x.x) <= w && Math.abs(p[1] - x.y) <= h) return x;
    }
    return null;
  }
  stage.addEventListener('pointerdown', function(e) {
    if (!base) return;
    var p = pt(e);
    try { stage.setPointerCapture(e.pointerId); } catch (er) {}
    if (mode === 'crop' && crop) {
      var nx = p[0] / cv.width, ny = p[1] / cv.height, best = null, bd = 0.08;
      [['x0', 'y0'], ['x1', 'y0'], ['x0', 'y1'], ['x1', 'y1']].forEach(function(k) { var d = Math.hypot(crop[k[0]] - nx, crop[k[1]] - ny); if (d < bd) { bd = d; best = k; } });
      drag = best ? { crop: best } : null; return;
    }
    var tx = mode !== 'draw' && hitText(p);
    if (tx) { pushUndo('m'); drag = { text: tx, dx: tx.x - p[0], dy: tx.y - p[1] }; return; }
    if (mode === 'draw') { pushUndo('d'); var s = { c: color, w: lw(), p: [p] }; strokes.push(s); drag = { stroke: s }; changed = true; render(); }
  });
  stage.addEventListener('pointermove', function(e) {
    if (!drag) return;
    var p = pt(e);
    if (drag.crop) { crop[drag.crop[0]] = Math.max(0, Math.min(1, p[0] / cv.width)); crop[drag.crop[1]] = Math.max(0, Math.min(1, p[1] / cv.height)); placeCrop(); return; }
    if (drag.text) { drag.text.x = p[0] + drag.dx; drag.text.y = p[1] + drag.dy; changed = true; render(); return; }
    if (drag.stroke) { drag.stroke.p.push(p); render(); }
  });
  function up() { drag = null; }
  stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);
  ov.querySelector('.pe-undo').addEventListener('click', function() {
    var u = undo.pop(); if (!u) return;
    if (mode === 'crop') endCrop(false);
    base = u.base; strokes = u.strokes; texts = u.texts; render();
    if (!undo.length) changed = false;
  });
  ov.querySelectorAll('.pe-tools button').forEach(function(b) { b.addEventListener('click', function(e) { e.stopPropagation(); setMode(b.dataset.m); }); });
  window.addEventListener('resize', placeCrop);
  function close() {
    if (closed) return;
    closed = true;
    window.removeEventListener('resize', placeCrop);
    if (url) { try { URL.revokeObjectURL(url); } catch (e) {} }
    base = null; undo = []; strokes = []; texts = [];
    if (ov.parentNode) ov.remove();
  }
  ov.__nexoClose = function() { if (!closed) console.log('[ATTACH] Editar foto: salir sin cambios'); close(); };
  ov.querySelector('.pe-x').addEventListener('click', function(e) { e.stopPropagation(); ov.__nexoClose(); });
  ov.querySelector('.pe-done').addEventListener('click', function(e) {
    e.stopPropagation();
    if (closed) return;
    if (mode === 'crop') endCrop(true);
    if (!changed || !base) { close(); return; }
    var out = flat();
    var name = String(file.name || 'foto').replace(/\.[a-z0-9]+$/i, '') + '.jpg';
    out.toBlob(function(b) {
      close();
      if (!b) { console.warn('[ATTACH] Editar foto: no se pudo guardar'); return; }
      var f;
      try { f = new File([b], name, { type: 'image/jpeg', lastModified: Date.now() }); } catch (er) { f = b; f.name = name; }
      console.log('[ATTACH] Editar foto: lista (' + out.width + '×' + out.height + ', ' + Math.round(b.size / 1024) + ' KB)');
      try { onDone(f); } catch (er2) { console.warn('[ATTACH] Editar foto: ' + (er2 && er2.message)); }
    }, 'image/jpeg', 0.92);
  });
  document.body.appendChild(ov);
  _loadImage(file).then(function(o) {
    url = o.url;
    if (closed) { try { URL.revokeObjectURL(url); } catch (e) {} return; }
    var w = o.img.naturalWidth || o.img.width, h = o.img.naturalHeight || o.img.height, k = Math.min(1, MAX_SIDE / Math.max(w, h, 1));
    base = _canvas(w * k, h * k); base.getContext('2d').drawImage(o.img, 0, 0, base.width, base.height);
    render();
    console.log('[ATTACH] Editar foto: abierta (' + base.width + '×' + base.height + ')');
  }).catch(function(err) { console.warn('[ATTACH] Editar foto: ' + (err && err.message)); close(); });
  return ov;
}
