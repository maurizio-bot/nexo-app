/**
 * NEXO — Editar una foto antes de mandarla (03-12; pedido del dueño: «editar imágenes», como en las otras apps).
 * En «Antes de enviar» (gallery_review.js) tocar una FOTO abre este editor a pantalla completa:
 *  - Dibujar (lápiz con 6 colores), Texto (se escribe abajo y se arrastra con el dedo), Girar 90°, Recortar (marco con 4 esquinas),
 *    Deshacer y «Listo». La ✕ o el atrás de Android (chat_nav.js, por __nexoClose) salen sin cambiar nada.
 *  - Girar y recortar «aplanan» lo dibujado (queda pegado a la foto); el lápiz y los textos se deshacen de uno en uno.
 *  - La foto se trabaja a 2048 px como mucho (al mandar se comprime a 1600 px de todos modos) y sale en JPEG 92 % como un File
 *    nuevo con el mismo nombre; el envío sigue igual (pickers.js manda el arreglo de archivos tal cual).
 *  - 03-12 (dueño): con DOS DEDOS sobre un texto o un sticker (o sobre la foto: el último tocado, marcado con un recuadro) se agranda,
 *    se achica y se inclina. El texto se parte solo en las líneas que hagan falta para caber a lo ancho y nunca pasa de lo alto
 *    de la foto (_wrap/_fitText). Stickers: los del pack y los propios (imagen), se ponen al centro y se mueven igual.
 *  - 03-12 (dueño, opción A): MÚSICA (solo con opts.music: galería y estados; la cámara no). Se elige una canción del teléfono,
 *    desde qué segundo y 15 o 30 s; con «Listo» la foto sale como un VIDEO corto (foto quieta + ese trozo de canción, webm) que
 *    va por el camino de siempre de los videos. Se graba en tiempo real (tarda lo que dura el trozo), en silencio.
 */
import { t } from './i18n.js';
import { STICKER_ORDER, stickerAsset, loadUserStickers, getUserStickers } from './stickers.js';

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
  '#nexo-photo-edit .pe-hint{width:100%;text-align:center;font-size:12.5px;opacity:.75}' +
  '#nexo-photo-edit .pe-stk{display:flex;gap:6px;overflow-x:auto;width:100%;padding:2px 0}' +
  '#nexo-photo-edit .pe-stk button{min-width:52px;height:52px;padding:4px;border-radius:12px}#nexo-photo-edit .pe-stk img{width:44px;height:44px;object-fit:contain}' +
  '#nexo-photo-edit .pe-mrow{display:flex;gap:8px;align-items:center;width:100%}#nexo-photo-edit .pe-mrow input{flex:1;min-width:0}' +
  '#nexo-photo-edit .pe-mfrom{font-size:13px;white-space:nowrap}#nexo-photo-edit .pe-mpick{max-width:60%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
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

// Pura: parte `text` en líneas que quepan en maxW (measure(str) → ancho). Una palabra más ancha que maxW se corta por letras.
export function _wrap(measure, text, maxW) {
  var out = [];
  String(text || '').split(/\n/).forEach(function(par) {
    var line = '';
    par.split(/\s+/).filter(Boolean).forEach(function(w) {
      var tryL = line ? line + ' ' + w : w;
      if (measure(tryL) <= maxW) { line = tryL; return; }
      if (line) out.push(line);
      line = '';
      if (measure(w) <= maxW) { line = w; return; }
      var cur = '';
      Array.from(w).forEach(function(ch) { if (cur && measure(cur + ch) > maxW) { out.push(cur); cur = ch; } else cur += ch; });
      line = cur;
    });
    if (line) out.push(line);
  });
  return out.length ? out : [''];
}
var LH = 1.2;   // alto de línea (× tamaño de letra)
// Pura: el tamaño pedido `s` se baja lo justo para que las líneas quepan en el alto H; ancho máx. W. measureAt(str, s) → ancho.
export function _fitText(measureAt, text, s, W, H) {
  s = Math.max(12, Math.round(s));
  var lines = _wrap(function(x) { return measureAt(x, s); }, text, W);
  while (s > 12 && lines.length * s * LH > H) {
    s = Math.max(12, Math.floor(s * 0.94));
    lines = _wrap(function(x) { return measureAt(x, s); }, text, W);
  }
  return { s: s, lines: lines };
}

// file: la foto. onDone(nuevoFile) solo si se cambió algo y se tocó «Listo». Devuelve el overlay (o null si no es una foto).
export var MUSIC_LENS = [15, 30];
var VID_MAX_SIDE = 1280;
function _mmss(x) { x = Math.max(0, Math.floor(x || 0)); return Math.floor(x / 60) + ':' + ('0' + (x % 60)).slice(-2); }
// La foto (lienzo) + un trozo de la canción → video webm (en tiempo real, sin sonar). onProg(segundos). Promesa de Blob.
export function _photoMusicVideo(src, music, onProg) {
  return new Promise(function(resolve, reject) {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (typeof MediaRecorder === 'undefined' || !AC || typeof src.captureStream !== 'function') { reject(new Error('sin grabador')); return; }
    var k = Math.min(1, VID_MAX_SIDE / Math.max(src.width, src.height));
    var vc = _canvas(Math.max(2, Math.round(src.width * k / 2) * 2), Math.max(2, Math.round(src.height * k / 2) * 2)), vx = vc.getContext('2d');
    var draw = function() { vx.drawImage(src, 0, 0, vc.width, vc.height); };
    draw();
    var url = '', a = new Audio(), ac = null, rec = null, timer = null, wd = null, done = false;
    var end = function(err, blob) {
      if (done) return; done = true;
      clearInterval(timer); clearTimeout(wd);
      try { a.pause(); } catch (e) {} try { a.removeAttribute('src'); a.load(); } catch (e) {}
      try { if (url) URL.revokeObjectURL(url); } catch (e) {} try { if (ac) ac.close(); } catch (e) {}
      if (err) reject(err); else resolve(blob);
    };
    try { url = URL.createObjectURL(music.file); } catch (e) { end(e); return; }
    wd = setTimeout(function() { end(new Error('la canción no cargó')); }, 15000); // i18n-ok: registro
    a.preload = 'auto'; a.onerror = function() { end(new Error('el teléfono no puede leer la canción')); }; // i18n-ok: registro
    a.src = url;
    a.addEventListener('loadedmetadata', function() { try { a.currentTime = music.start || 0; } catch (e) {} }, { once: true });
    a.addEventListener('canplay', function go() {
      a.removeEventListener('canplay', go);
      if (done || rec) return;
      clearTimeout(wd);
      try {
        ac = new AC();
        var dest = ac.createMediaStreamDestination(); ac.createMediaElementSource(a).connect(dest);
        var tracks = vc.captureStream(4).getVideoTracks().concat(dest.stream.getAudioTracks());
        var mime = ['video/webm;codecs=vp8,opus', 'video/webm'].filter(function(m) { return MediaRecorder.isTypeSupported(m); })[0] || '';
        rec = new MediaRecorder(new MediaStream(tracks), Object.assign(mime ? { mimeType: mime } : {}, { videoBitsPerSecond: 350000, audioBitsPerSecond: 96000 }));
      } catch (e) { end(e); return; }
      var parts = [], t0 = 0;
      rec.ondataavailable = function(e) { if (e.data && e.data.size) parts.push(e.data); };
      rec.onstop = function() { end(null, new Blob(parts, { type: 'video/webm' })); };
      rec.onerror = function() { end(new Error('error del grabador')); }; // i18n-ok: registro
      var startRec = function() {
        rec.start(1000); t0 = Date.now();
        timer = setInterval(function() {
          draw();
          var sec = (Date.now() - t0) / 1000;
          try { if (onProg) onProg(Math.min(music.len, Math.floor(sec))); } catch (e) {}
          if (sec >= music.len || a.ended) { clearInterval(timer); try { rec.stop(); } catch (e) { end(e); } }
        }, 250);
      };
      Promise.resolve(ac.resume && ac.resume()).catch(function() {}).then(function() { return a.play(); })
        .then(startRec, function(e) { end(e || new Error('no se pudo reproducir')); }); // i18n-ok: registro
    });
  });
}

export function openPhotoEditor(file, onDone, opts) {
  if (!file || String(file.type || '').indexOf('image') !== 0) return null;
  var old = document.getElementById('nexo-photo-edit');
  if (old && typeof old.__nexoClose === 'function') old.__nexoClose();
  _css();
  var ov = document.createElement('div');
  ov.id = 'nexo-photo-edit'; ov.setAttribute('role', 'dialog');
  var L = {
    cancel: t('media_cancel', 'Cancelar'), done: t('pe_done', 'Listo'), draw: t('pe_draw', 'Dibujar'), text: t('pe_text', 'Texto'),
    rot: t('pe_rotate', 'Girar'), crop: t('pe_crop', 'Recortar'), undo: t('pe_undo', 'Deshacer'), apply: t('pe_apply', 'Aplicar'),
    ph: t('pe_text_ph', 'Escribe el texto…'), add: t('pe_add', 'Poner'), stk: t('pe_sticker', 'Sticker'),
    mus: t('pe_music', 'Música'), pick: t('pe_music_pick', 'Elegir canción'), from: t('pe_music_from', 'Desde'),
    rm: t('pe_music_remove', 'Quitar'), prep: t('pe_music_prep', 'Preparando'), fail: t('pe_music_fail', 'No se pudo poner la música; se manda la foto sola'),
    hint: t('pe_pinch', 'Con dos dedos: más grande, más chico o inclinado')
  };
  ov.innerHTML = '<div class="pe-top"><button type="button" class="pe-x" aria-label="' + L.cancel + '">✕</button>' +
    '<button type="button" class="pe-undo" aria-label="' + L.undo + '" title="' + L.undo + '">↶</button>' +
    '<button type="button" class="pe-done">' + L.done + '</button></div>' +
    '<div class="pe-stage"><canvas></canvas></div><div class="pe-row"></div>' +
    '<div class="pe-tools"><button type="button" data-m="draw">✏️ ' + L.draw + '</button><button type="button" data-m="text">Aa ' + L.text + '</button>' +
    '<button type="button" data-m="stk">😀 ' + L.stk + '</button>' + (opts && opts.music ? '<button type="button" data-m="mus">🎵 ' + L.mus + '</button>' : '') + '<button type="button" data-m="rot" aria-label="' + L.rot + '">⟳</button><button type="button" data-m="crop">⛶ ' + L.crop + '</button></div>';
  var cv = ov.querySelector('canvas'), stage = ov.querySelector('.pe-stage'), row = ov.querySelector('.pe-row');
  var base = null, strokes = [], texts = [], sel = null, music = null, mAud = null, ptrs = {}, pinch = null, undo = [], mode = '', color = COLORS[2], changed = false, closed = false, url = '';
  var crop = null, cropEl = null, drag = null, busy = false;

  function lw() { return Math.max(3, Math.round(Math.max(base.width, base.height) * 0.008)); }
  function fs() { return Math.max(18, Math.round(Math.max(base.width, base.height) * 0.06)); }
  function paint(ctx, ui) {
    ctx.drawImage(base, 0, 0);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    strokes.forEach(function(s) {
      ctx.strokeStyle = s.c; ctx.lineWidth = s.w; ctx.beginPath();
      s.p.forEach(function(p, i) { if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); });
      if (s.p.length === 1) ctx.lineTo(s.p[0][0] + 0.1, s.p[0][1]);
      ctx.stroke();
    });
    texts.forEach(function(x) {
      ctx.save(); ctx.translate(x.x, x.y); ctx.rotate(x.r || 0);
      if (x.k === 's') { if (x.img && x.img.complete && x.img.naturalWidth) ctx.drawImage(x.img, -x.w / 2, -x.w / 2, x.w, x.w); }
      else {
        ctx.font = 'bold ' + x.s + 'px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.lineWidth = Math.max(2, x.s / 8); ctx.lineJoin = 'round'; ctx.strokeStyle = x.c === '#111111' ? '#fff' : '#000'; ctx.fillStyle = x.c;
        var n = x.lines.length;
        x.lines.forEach(function(l, i) { var y = (i - (n - 1) / 2) * x.s * LH; ctx.strokeText(l, 0, y); ctx.fillText(l, 0, y); });
      }
      if (ui && x === sel) { var b = box(x); ctx.setLineDash([b.hw / 8, b.hw / 10]); ctx.lineWidth = Math.max(2, lw() / 2); ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.strokeRect(-b.hw, -b.hh, b.hw * 2, b.hh * 2); ctx.setLineDash([]); }
      ctx.restore();
    });
  }
  function measureAt(str, s) { var ctx = cv.getContext('2d'); ctx.font = 'bold ' + s + 'px sans-serif'; return ctx.measureText(str).width; }
  function fit(x) { var f = _fitText(measureAt, x.v, x.s, base.width * 0.92, base.height * 0.98); x.s = f.s; x.lines = f.lines; }
  function box(x) {
    if (x.k === 's') return { hw: x.w / 2 + 6, hh: x.w / 2 + 6 };
    var w = 0; x.lines.forEach(function(l) { w = Math.max(w, measureAt(l, x.s)); });
    return { hw: w / 2 + x.s * 0.3, hh: x.lines.length * x.s * LH / 2 + x.s * 0.2 };
  }
  function render() { if (!base) return; if (cv.width !== base.width || cv.height !== base.height) { cv.width = base.width; cv.height = base.height; } paint(cv.getContext('2d'), true); placeCrop(); }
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
        pushUndo('t'); var it = { k: 't', v: v, c: color, s: fs(), r: 0, x: base.width / 2, y: base.height / 2 }; fit(it); texts.push(it); sel = it; changed = true; inp.value = ''; render();
        console.log('[ATTACH] Editar foto: texto puesto');
      };
      ok.addEventListener('click', put);
      inp.addEventListener('keydown', function(e) { if (e.key === 'Enter') { e.preventDefault(); put(); } });
      var r2 = document.createElement('div'); r2.className = 'pe-row'; r2.style.width = '100%'; r2.appendChild(inp); r2.appendChild(ok);
      row.style.flexWrap = 'wrap'; row.appendChild(r2); hint();
    }
    if (mode === 'stk') stickerRow();
    if (mode === 'mus') musicRow();
    if (mode === 'crop') startCrop();
  }
  function hint() { var h = document.createElement('div'); h.className = 'pe-hint'; h.textContent = L.hint; row.style.flexWrap = 'wrap'; row.appendChild(h); }
  function addSticker(src) {
    if (!base) return;
    var img = new Image(), w = Math.round(Math.min(base.width, base.height) * 0.3);
    pushUndo('s'); var it = { k: 's', img: img, w: w, r: 0, x: base.width / 2, y: base.height / 2 }; texts.push(it); sel = it; changed = true;
    img.onload = function() { render(); }; img.src = src; render();
    console.log('[ATTACH] Editar foto: sticker puesto');
  }
  function stickerRow() {
    var g = document.createElement('div'); g.className = 'pe-stk';
    var put = function(src, lab) { var b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-label', lab); var im = document.createElement('img'); im.src = src; im.alt = ''; b.appendChild(im); b.addEventListener('click', function() { addSticker(src); }); g.appendChild(b); };
    STICKER_ORDER.forEach(function(id) { var a = stickerAsset(id); if (a) put(a, id); });
    var mine = function() { getUserStickers().forEach(function(u) { if (u && u.img) put(u.img, u.id || 'propio'); }); };
    if (getUserStickers().length) mine(); else { try { loadUserStickers().then(function() { if (mode === 'stk' && g.isConnected) mine(); }); } catch (e) {} }
    row.appendChild(g); hint();
  }
  function stopPreview() { if (mAud) { try { mAud.pause(); } catch (e) {} } }
  function setMusic(f, start, len) {
    stopPreview();
    if (mAud && mAud._u) { try { URL.revokeObjectURL(mAud._u); } catch (e) {} }
    mAud = null; music = null;
    if (!f) { if (mode === 'mus') musicRow(); return; }
    music = { file: f, name: String(f.name || '').replace(/\.[a-z0-9]+$/i, '') || L.mus, dur: 0, start: start || 0, len: len || MUSIC_LENS[0] };
    mAud = new Audio(); mAud.preload = 'metadata';
    try { mAud._u = URL.createObjectURL(f); mAud.src = mAud._u; } catch (e) {}
    mAud.addEventListener('loadedmetadata', function() { if (music && isFinite(mAud.duration)) { music.dur = mAud.duration; if (mode === 'mus') musicRow(); } });
    console.log('[ATTACH] Editar foto: música elegida (' + Math.round((f.size || 0) / 1024) + ' KB)');
    if (mode === 'mus') musicRow();
  }
  function musicRow() {
    if (mode !== 'mus') return;
    row.innerHTML = ''; row.style.flexWrap = 'wrap';
    var fin = document.createElement('input'); fin.type = 'file'; fin.accept = 'audio/*'; fin.style.display = 'none';
    fin.addEventListener('change', function() { var f = fin.files && fin.files[0]; if (f) setMusic(f); });
    row.appendChild(fin);
    var pick = document.createElement('button'); pick.type = 'button'; pick.className = 'pe-mpick';
    pick.textContent = music ? '🎵 ' + music.name : '🎵 ' + L.pick;
    pick.addEventListener('click', function() { try { fin.value = ''; } catch (e) {} fin.click(); });
    row.appendChild(pick);
    if (!music) return;
    var rm = document.createElement('button'); rm.type = 'button'; rm.textContent = L.rm; rm.addEventListener('click', function() { setMusic(null); });
    row.appendChild(rm);
    var r2 = document.createElement('div'); r2.className = 'pe-mrow';
    var play = document.createElement('button'); play.type = 'button'; play.textContent = '▶';
    play.addEventListener('click', function() {
      if (!mAud) return;
      if (!mAud.paused) { stopPreview(); play.textContent = '▶'; return; }
      try { mAud.currentTime = music.start; } catch (e) {}
      var p = mAud.play(); if (p && p.catch) p.catch(function() {});
      play.textContent = '⏸';
      var stopAt = music.start + music.len;
      mAud.ontimeupdate = function() { if (mAud.currentTime >= stopAt) { stopPreview(); play.textContent = '▶'; } };
    });
    var lab = document.createElement('span'); lab.className = 'pe-mfrom';
    var rg = document.createElement('input'); rg.type = 'range'; rg.min = '0'; rg.step = '1';
    var maxS = Math.max(0, Math.floor((music.dur || 0) - music.len)); rg.max = String(maxS); rg.value = String(Math.min(music.start, maxS)); rg.disabled = !maxS;
    var showFrom = function() { lab.textContent = L.from + ' ' + _mmss(music.start); };
    rg.addEventListener('input', function() { music.start = +rg.value || 0; showFrom(); });
    showFrom();
    r2.appendChild(play); r2.appendChild(lab); r2.appendChild(rg);
    MUSIC_LENS.forEach(function(n) {
      var b = document.createElement('button'); b.type = 'button'; b.textContent = n + ' s'; b.className = music.len === n ? 'on' : '';
      b.addEventListener('click', function() { music.len = n; musicRow(); });
      r2.appendChild(b);
    });
    row.appendChild(r2);
  }
  function rotate() {
    if (mode === 'crop') endCrop(false);
    pushUndo('r');
    var src = flat(), c = _canvas(src.height, src.width), x = c.getContext('2d');
    x.translate(c.width, 0); x.rotate(Math.PI / 2); x.drawImage(src, 0, 0);
    base = c; strokes = []; texts = []; sel = null; changed = true; render();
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
        base = c; strokes = []; texts = []; sel = null; changed = true;
        console.log('[ATTACH] Editar foto: recortada a ' + p.w + '×' + p.h);
      }
    }
    if (cropEl) cropEl.remove();
    cropEl = null; crop = null; render();
  }
  function hitText(p) {
    for (var i = texts.length - 1; i >= 0; i--) {
      var x = texts[i], b = box(x), dx = p[0] - x.x, dy = p[1] - x.y, c = Math.cos(-(x.r || 0)), sn = Math.sin(-(x.r || 0));
      if (Math.abs(dx * c - dy * sn) <= b.hw && Math.abs(dx * sn + dy * c) <= b.hh) return x;
    }
    return null;
  }
  // dos dedos: tamaño e inclinación del texto/sticker tocado o, si no, del último elegido
  function startPinch() {
    var ids = Object.keys(ptrs); if (ids.length < 2) return;
    var a = ptrs[ids[0]], b = ptrs[ids[1]], tg = hitText(a) || hitText(b) || hitText([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]) || sel;
    if (!tg || texts.indexOf(tg) < 0) { pinch = null; return; }
    if (drag && drag.stroke) { var k = strokes.indexOf(drag.stroke); if (k >= 0) strokes.splice(k, 1); var u = undo.pop(); if (u && u.k !== 'd') undo.push(u); }
    if (!(drag && drag.text === tg)) pushUndo('p');
    drag = null; sel = tg;
    pinch = { it: tg, ids: [ids[0], ids[1]], d0: Math.max(1, Math.hypot(b[0] - a[0], b[1] - a[1])), a0: Math.atan2(b[1] - a[1], b[0] - a[0]), s0: tg.k === 's' ? tg.w : tg.s, r0: tg.r || 0 };
    render();
  }
  function movePinch() {
    var a = ptrs[pinch.ids[0]], b = ptrs[pinch.ids[1]]; if (!a || !b) return;
    var k = Math.hypot(b[0] - a[0], b[1] - a[1]) / pinch.d0, it = pinch.it;
    it.r = pinch.r0 + Math.atan2(b[1] - a[1], b[0] - a[0]) - pinch.a0;
    if (it.k === 's') it.w = Math.max(24, Math.min(Math.max(base.width, base.height) * 1.5, pinch.s0 * k));
    else { it.s = pinch.s0 * k; fit(it); }
    changed = true; render();
  }
  stage.addEventListener('pointerdown', function(e) {
    if (!base) return;
    var p = pt(e);
    try { stage.setPointerCapture(e.pointerId); } catch (er) {}
    ptrs[e.pointerId] = p;
    if (Object.keys(ptrs).length >= 2) { if (mode !== 'crop') startPinch(); return; }
    if (mode === 'crop' && crop) {
      var nx = p[0] / cv.width, ny = p[1] / cv.height, best = null, bd = 0.08;
      [['x0', 'y0'], ['x1', 'y0'], ['x0', 'y1'], ['x1', 'y1']].forEach(function(k) { var d = Math.hypot(crop[k[0]] - nx, crop[k[1]] - ny); if (d < bd) { bd = d; best = k; } });
      drag = best ? { crop: best } : null; return;
    }
    var tx = mode !== 'draw' && hitText(p);
    if (tx) { pushUndo('m'); sel = tx; drag = { text: tx, dx: tx.x - p[0], dy: tx.y - p[1] }; render(); return; }
    if (mode === 'draw') { pushUndo('d'); var s = { c: color, w: lw(), p: [p] }; strokes.push(s); drag = { stroke: s }; changed = true; render(); }
  });
  stage.addEventListener('pointermove', function(e) {
    if (ptrs[e.pointerId]) ptrs[e.pointerId] = pt(e);
    if (pinch) { movePinch(); return; }
    if (!drag) return;
    var p = pt(e);
    if (drag.crop) { crop[drag.crop[0]] = Math.max(0, Math.min(1, p[0] / cv.width)); crop[drag.crop[1]] = Math.max(0, Math.min(1, p[1] / cv.height)); placeCrop(); return; }
    if (drag.text) { drag.text.x = p[0] + drag.dx; drag.text.y = p[1] + drag.dy; changed = true; render(); return; }
    if (drag.stroke) { drag.stroke.p.push(p); render(); }
  });
  function up(e) { delete ptrs[e.pointerId]; if (pinch && pinch.ids.indexOf(String(e.pointerId)) >= 0) pinch = null; drag = null; }
  stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);
  ov.querySelector('.pe-undo').addEventListener('click', function() {
    var u = undo.pop(); if (!u) return;
    if (mode === 'crop') endCrop(false);
    base = u.base; strokes = u.strokes; texts = u.texts; sel = null; render();
    if (!undo.length) changed = false;
  });
  ov.querySelectorAll('.pe-tools button').forEach(function(b) { b.addEventListener('click', function(e) { e.stopPropagation(); setMode(b.dataset.m); }); });
  window.addEventListener('resize', placeCrop);
  function close() {
    if (closed) return;
    closed = true;
    window.removeEventListener('resize', placeCrop);
    if (url) { try { URL.revokeObjectURL(url); } catch (e) {} }
    stopPreview(); if (mAud && mAud._u) { try { URL.revokeObjectURL(mAud._u); } catch (e) {} }
    base = null; undo = []; strokes = []; texts = [];
    if (ov.parentNode) ov.remove();
  }
  ov.__nxSetMusic = function(f, start, len) { setMusic(f, start, len); };   // para las pruebas (len corto)
  ov.__nxItems = function() { return texts.map(function(x) { return { k: x.k, s: x.s, w: x.w, r: x.r, lines: x.lines && x.lines.slice(), sel: x === sel }; }); };   // para las pruebas
  ov.__nexoClose = function() { if (!closed) console.log('[ATTACH] Editar foto: salir sin cambios'); close(); };
  ov.querySelector('.pe-x').addEventListener('click', function(e) { e.stopPropagation(); ov.__nexoClose(); });
  ov.querySelector('.pe-done').addEventListener('click', function(e) {
    e.stopPropagation();
    if (closed) return;
    if (mode === 'crop') endCrop(true);
    if ((!changed && !music) || !base) { close(); return; }
    if (busy) return;
    var out = flat();
    var name = String(file.name || 'foto').replace(/\.[a-z0-9]+$/i, '') + '.jpg';
    if (music) {
      busy = true; stopPreview();
      var btn = ov.querySelector('.pe-top .pe-done'), m = music;
      btn.textContent = L.prep + '… 0/' + m.len + ' s';
      console.log('[ATTACH] Editar foto: con música (' + m.len + ' s desde ' + _mmss(m.start) + '), preparando el video');
      _photoMusicVideo(out, m, function(sec) { btn.textContent = L.prep + '… ' + sec + '/' + m.len + ' s'; }).then(function(vb) {
        if (closed) return;
        var vn = name.replace(/\.jpg$/, '.webm'), vf;
        try { vf = new File([vb], vn, { type: 'video/webm', lastModified: Date.now() }); } catch (er) { vf = vb; vf.name = vn; }
        vf.__nxReady = true;   // ya está listo para mandar: no se recodifica otra vez
        console.log('[ATTACH] Editar foto: video con música listo (' + Math.round(vb.size / 1024) + ' KB)');
        out.toBlob(function(pb) { close(); try { onDone(vf, { preview: pb }); } catch (er2) { console.warn('[ATTACH] Editar foto: ' + (er2 && er2.message)); } }, 'image/jpeg', 0.85);
      }).catch(function(err) {
        busy = false; btn.textContent = L.done;
        console.warn('[ATTACH] Editar foto: sin música (' + ((err && err.message) || err) + ')');
        setMusic(null); changed = true;
        var n = document.createElement('div'); n.className = 'pe-hint'; n.textContent = L.fail; row.appendChild(n);
      });
      return;
    }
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
