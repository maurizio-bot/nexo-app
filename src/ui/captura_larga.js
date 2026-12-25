/**
 * NEXO — Captura larga (D-18, dueño 22-12): un tramo del chat, aunque no quepa en la pantalla, en UNA sola imagen.
 *
 * Se marcan el primer y el último mensaje (selección de siempre, msg_select.js) y sale todo lo que hay entre los dos, tal como se ve.
 * Cómo: el tramo se copia fuera de la vista, cada elemento con su estilo ya calculado, y se pinta en un lienzo por medio de un SVG
 * (foreignObject). Nada sale del teléfono: lo que no esté ya aquí se queda sin pintar. Primero se enseña; se guarda o se comparte solo
 * si se pide. Con las capturas bloqueadas (Ajustes, Seguridad) no se ofrece: sería la misma captura por otra puerta.
 */
import { t } from './i18n.js';
import { _getCurrentContactId } from './chat_format.js';
import { capturasBloqueadas } from './app_lock.js';
import { blobForUrl } from './blob_registry.js';
import { _saveMediaToGallery } from './file_card.js';
import { _showInfoToast, _showPermissionError } from './ui_bits.js';

export var CAP_ALTO_MAX = 16000, CAP_PUNTOS_MAX = 24e6; // lo que aguanta un lienzo de Android sin quedar en blanco
// Cada punto son 4 bytes en memoria: con poca RAM la imagen sale menos nítida, no se rechaza (a 480 px de ancho y todo el alto son 7,7 M)
function _puntosMax() { var g = Number(navigator.deviceMemory) || 4; return g <= 2 ? 8e6 : g <= 4 ? 16e6 : CAP_PUNTOS_MAX; }
var CAP_ID = 'nexo-captura', SVG = 'http://www.w3.org/2000/svg', XHTML = 'http://www.w3.org/1999/xhtml';
var _enCurso = false, _turno = 0; // _turno: la que venció su tope no sigue pintando mientras sale otra
var TOPE_MS = 45000, TOPE_FOTO_MS = 8000; // toda la captura, y cada imagen suelta: una que no acaba de cargar no la deja a medias para siempre
function _tope(p, ms, alFinal) {
  var h, fin = new Promise(function(ok, no) { h = setTimeout(function() { if (alFinal === undefined) no(new Error('tiempo')); else ok(alFinal); }, ms); });
  return Promise.race([p, fin]).finally(function() { clearTimeout(h); });
}
function _topeTodo() { return typeof window.NEXO_CAP_TOPE_MS === 'number' ? window.NEXO_CAP_TOPE_MS : TOPE_MS; }

export function capturaPuede() { return !capturasBloqueadas(); }

function _mc() { return document.getElementById('messages-container'); }
function _el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt) e.textContent = txt; return e; }
function _cuadro() { return new Promise(function(r) { setTimeout(r, 1000); requestAnimationFrame(function() { requestAnimationFrame(r); }); }); } // con la app oculta no hay cuadros: sigue al segundo

// Lo que hay en el chat desde el primero hasta el último de los marcados, avisos de día incluidos
export function capturaTramo(ids) {
  var mc = _mc(), hijos = mc ? Array.prototype.slice.call(mc.children) : [], a = -1, b = -1;
  hijos.forEach(function(e, i) { if (e.dataset && ids.indexOf(e.dataset.msgId) >= 0) { if (a < 0) a = i; b = i; } });
  return a < 0 ? [] : hijos.slice(a, b + 1).filter(function(e) { return !e.classList.contains('progress-placeholder') && e.offsetParent !== null; }); // lo que no se ve (buscando en el chat) no sale
}

/** Qué tamaño tiene la imagen: nítida si cabe y más ligera si el tramo es largo; 0 = no cabe ni a su tamaño normal. */
export function capturaEscala(w, h, dpr) {
  var s = Math.min(3, Math.max(1, dpr || 1), CAP_ALTO_MAX / h, Math.sqrt(_puntosMax() / (w * h)));
  return s >= 1 ? s : 0;
}

// Un bloque de burbujas juntas cortado por el tramo: el trozo que queda tiene que ser un bloque entero (chat_layout.js)
function _bloques(caja) {
  var g = [], cierra = function() {
    if (!g.length) return;
    var fin = g[g.length - 1];
    g.forEach(function(e, i) {
      e.classList.remove('nx-blk-first', 'nx-blk-mid', 'nx-blk-last');
      if (g.length === 1) e.classList.remove('nx-blk');
      else e.classList.add(i === 0 ? 'nx-blk-first' : i === g.length - 1 ? 'nx-blk-last' : 'nx-blk-mid');
    });
    if (g.length > 1) g[0].style.setProperty('--nx-blk-h', (fin.offsetTop + fin.offsetHeight - g[0].offsetTop) + 'px');
    else { g[0].style.removeProperty('background-size'); g[0].style.removeProperty('background-position'); }
    g = [];
  };
  Array.prototype.forEach.call(caja.children, function(e) {
    if (!e.classList.contains('nx-blk') || e.classList.contains('nx-blk-first')) cierra();
    if (e.classList.contains('nx-blk')) g.push(e);
    if (e.classList.contains('nx-blk-last')) cierra();
  });
  cierra();
}

function _aData(blob) {
  return new Promise(function(ok, no) { var r = new FileReader(); r.onload = function() { ok(String(r.result)); }; r.onerror = no; r.readAsDataURL(blob); });
}
// Una imagen de la app como data: (dentro del SVG no se carga nada de fuera); '' si no está aquí
function _urlData(u) {
  if (/^data:/.test(u)) return Promise.resolve(u);
  var b = /^blob:/.test(u) ? blobForUrl(u) : null;
  if (b) return _aData(b).catch(function() { return ''; });
  if (/^blob:/.test(u) || new URL(u, location.href).origin !== location.origin) return Promise.resolve('');
  return _tope(fetch(u).then(function(r) { return r.ok ? r.blob().then(_aData) : ''; }), TOPE_FOTO_MS, '').catch(function() { return ''; });
}
function _fondosData(css) {
  var us = [], re = /url\("([^"]*)"\)/g, m;
  while ((m = re.exec(css))) if (us.indexOf(m[1]) < 0 && !/^data:/.test(m[1])) us.push(m[1]);
  return Promise.all(us.map(_urlData)).then(function(ds) {
    us.forEach(function(u, i) { css = css.split('url("' + u + '")').join(ds[i] ? 'url("' + ds[i] + '")' : 'none'); });
    return css;
  });
}
// Un vídeo o un dibujo, como la imagen que enseña ahora, al tamaño con que sale (un cuadro de vídeo entero son 8 MB o más)
function _foto(orig, s) {
  try {
    if (orig.localName === 'video' && orig.readyState < 2) return ''; // aún sin imagen: su portada
    var c = document.createElement('canvas'), r = orig.getBoundingClientRect();
    c.width = orig.videoWidth || orig.width || Math.round(r.width); c.height = orig.videoHeight || orig.height || Math.round(r.height);
    if (!(c.width > 0 && c.height > 0)) return '';
    var k = Math.min(1, Math.max(r.width * s / c.width, r.height * s / c.height) || 1);
    c.width = Math.ceil(c.width * k); c.height = Math.ceil(c.height * k);
    var g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(orig, 0, 0, c.width, c.height);
    var d = c.toDataURL('image/png'); c.width = c.height = 0;
    return d;
  } catch (e) { return ''; }
}

// Una foto, al tamaño con que sale en la captura: entera (12 MB de memoria cada una de 2000 × 1500) un tramo con muchas no cabe en el teléfono
function _fotoChica(o, s) {
  try {
    var r = o.getBoundingClientRect(), nw = o.naturalWidth, nh = o.naturalHeight, k = Math.max(r.width * s / nw, r.height * s / nh);
    if (!o.complete || !(k > 0 && k < 0.8) || nw * nh < 250000) return ''; // pequeña ya: tal cual
    var c = document.createElement('canvas'); c.width = Math.ceil(nw * k); c.height = Math.ceil(nh * k);
    var g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(o, 0, 0, c.width, c.height);
    var d = c.toDataURL('image/webp', 0.92); c.width = c.height = 0; // webp: ligera y guarda lo transparente
    return d.length > 100 ? d : '';
  } catch (e) { return ''; }
}

var SIN = /^(animation|transition|cursor|user-select|-webkit-user|touch-action|will-change|pointer-events|scroll|overscroll|backdrop-filter|-webkit-backdrop|content-visibility|contain|view-transition|inset-|block-size|inline-size|min-block|min-inline|max-block|max-inline|perspective-origin|transform-origin$)/;
// El estilo calculado, solo lo que se aparta de lo normal de su etiqueta
function _estilos() {
  var base = {}, marco = document.createElement('iframe');
  marco.setAttribute('aria-hidden', 'true'); marco.style.cssText = 'position:fixed;left:-9999px;width:10px;height:10px;border:0;visibility:hidden;';
  document.body.appendChild(marco);
  var doc = marco.contentDocument;
  return {
    de: function(cs, tag) {
      if (!base[tag]) {
        var e = doc.createElement(tag); doc.body.appendChild(e);
        var v = marco.contentWindow.getComputedStyle(e), o = {}; for (var j = 0; j < v.length; j++) o[v[j]] = v.getPropertyValue(v[j]);
        base[tag] = o; e.remove();
      }
      var b = base[tag], css = '';
      for (var i = 0; i < cs.length; i++) {
        var p = cs[i]; if (SIN.test(p) || p.charAt(0) === '-' && p.charAt(1) === '-') continue;
        var x = cs.getPropertyValue(p);
        // lo que se hereda se escribe siempre: su valor «normal» aquí sería el del padre, no el de la etiqueta
        if (x !== b[p] || /^(color|font|line-height|letter|word|white-space|text-|direction|visibility|overflow-wrap|list-style|-webkit-text)/.test(p)) css += p + ':' + x + ';';
      }
      return css;
    },
    fin: function() { marco.remove(); }
  };
}

// Lo que un SVG no admite: controles y medios emojis (un texto cortado o mandado así dejaba sin captura todo el tramo)
function _limpio(s) { return s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/\p{Cs}/gu, '\ufffd'); }

// La copia (ya maquetada, fuera de la vista) → el texto de un SVG que no depende de nada
function _svg(caja, w, h, s) {
  var est = _estilos(), clases = new Map(), reglas = [], espera = [], pseudo = 0;
  var clase = function(css) { var k = clases.get(css); if (!k) { k = 'c' + clases.size; clases.set(css, k); } return k; };
  var copia = function(o) {
    if (o.nodeType === 3) return document.createTextNode(_limpio(o.nodeValue));
    if (o.nodeType !== 1) return null;
    var tag = o.localName, cs = getComputedStyle(o);
    if (cs.display === 'none' || /^(script|style|iframe|audio|input|textarea)$/.test(tag)) return null;
    var svg = o.namespaceURI === SVG, esFoto = tag === 'video' || tag === 'canvas', n;
    if (svg) { n = o.cloneNode(false); n.removeAttribute('class'); n.removeAttribute('style'); } else n = document.createElement(esFoto ? 'img' : tag);
    var nom = clase(est.de(cs, svg ? 'span' : esFoto ? 'img' : tag));
    ['::before', '::after'].forEach(function(q) {
      if (svg) return;
      var ps = getComputedStyle(o, q), c = ps.getPropertyValue('content');
      if (!c || c === 'none' || c === 'normal' || ps.display === 'none') return;
      var pn = 'p' + (pseudo++); nom += ' ' + pn; reglas.push({ sel: '.' + pn + q, css: est.de(ps, 'span') + 'content:' + c + ';' });
    });
    n.setAttribute('class', nom);
    if (tag === 'img' || esFoto) {
      n.setAttribute('alt', '');
      var viva = esFoto && o._nxViva || o, u = esFoto ? _foto(viva, s) || (o.poster || '') : _fotoChica(o, s) || (o.currentSrc || o.src);
      if (u) espera.push(_urlData(u).then(function(d) { if (d) n.setAttribute('src', d); }));
      return n;
    }
    for (var c = o.firstChild; c; c = c.nextSibling) { var k = copia(c); if (k) n.appendChild(k); }
    return n;
  };
  var raiz = copia(caja);
  est.fin();
  raiz.setAttribute('xmlns', XHTML);
  raiz.setAttribute('style', 'position:static;left:auto;top:auto;margin:0;width:' + w + 'px;height:' + h + 'px;');
  clases.forEach(function(k, css) { reglas.unshift({ sel: '.' + k, css: css }); });
  return Promise.all(espera).then(function() { return Promise.all(reglas.map(function(r) { return _fondosData(r.css).then(function(c) { return r.sel + '{' + c + '}'; }); })); }).then(function(rs) {
    var cab = document.createElementNS(XHTML, 'style'); cab.textContent = _limpio(rs.join('\n'));
    raiz.insertBefore(cab, raiz.firstChild);
    return _limpio('<svg xmlns="' + SVG + '" width="' + w + '" height="' + h + '"><foreignObject x="0" y="0" width="100%" height="100%">' + new window.XMLSerializer().serializeToString(raiz) + '</foreignObject></svg>');
  });
}

function _imagen(src) {
  return new Promise(function(ok, no) { var i = new Image(); i.onload = function() { ok(i); }; i.onerror = function() { no(new Error('imagen')); }; i.src = src; });
}

/** Los mensajes marcados y todo lo que hay entre ellos → { url, w, h } de la imagen. Lanza Error('largo') si no cabe. */
export async function capturaHaz(ids, nombre) {
  var mc = _mc(), tramo = capturaTramo(ids), cid = _getCurrentContactId();
  var mids = tramo.map(function(e) { return e.dataset.msgId; }).filter(Boolean);
  // los que siguen en el chat, con su mensaje sin borrar
  var vivos = function() { return mids.filter(function(id) { return Array.prototype.some.call(mc.children, function(e) { return e.dataset.msgId === id && !e.querySelector('.msg-deleted'); }); }).length; }, antes = vivos();
  if (!mc || !tramo.length) throw new Error('vacio');
  var w = mc.clientWidth, caja = mc.cloneNode(false), mio = _turno, sigue = function() { if (mio !== _turno) throw new Error('vencida'); };
  // Con el mismo id valen las mismas reglas; va DESPUÉS del de verdad, así que quien lo busca encuentra el de siempre
  caja.setAttribute('aria-hidden', 'true');
  caja.style.cssText = 'position:fixed !important;left:-20000px !important;top:0 !important;right:auto !important;bottom:auto !important;width:' + w + 'px !important;height:auto !important;min-height:0 !important;max-height:none !important;overflow:visible !important;transform:none !important;opacity:1 !important;pointer-events:none !important;padding-top:12px !important;padding-bottom:12px !important;';
  try {
    if (nombre) { var tit = _el('div', '', nombre); tit.dir = 'auto'; tit.style.cssText = 'flex:none;align-self:stretch;text-align:center;font-size:15px;font-weight:700;line-height:1.3;padding:2px 12px 8px;overflow-wrap:anywhere;color:var(--nx-text,#e5e5e5);'; caja.appendChild(tit); }
    tramo.forEach(function(e) {
      var c = e.cloneNode(true); c.classList.remove('msg-selected');
      // sin su id: quien busca un mensaje en la página encuentra el de verdad, nunca la copia
      [c].concat(Array.prototype.slice.call(c.querySelectorAll('[data-msg-id]'))).forEach(function(x) { x.removeAttribute('data-msg-id'); });
      c.style.animation = 'none'; c.style.transition = 'none'; c.style.flexShrink = '0';
      var de = e.querySelectorAll('video,canvas'), a = c.querySelectorAll('video,canvas');
      Array.prototype.forEach.call(a, function(x, i) { x._nxViva = de[i]; if (x.localName === 'video') { x.removeAttribute('autoplay'); x.preload = 'none'; x.style.boxSizing = 'border-box'; x.style.width = de[i].offsetWidth + 'px'; x.style.height = de[i].offsetHeight + 'px'; } });
      caja.appendChild(c);
    });
    mc.parentNode.insertBefore(caja, mc.nextSibling);
    _bloques(caja);
    await Promise.all(Array.prototype.map.call(caja.querySelectorAll('img'), function(i) { return i.decode ? _tope(i.decode(), TOPE_FOTO_MS, null).catch(function() {}) : null; }));
    await _cuadro(); sigue();
    var h = Math.ceil(caja.getBoundingClientRect().height), s = capturaEscala(w, h, window.devicePixelRatio);
    if (!s) throw new Error('largo');
    var p = _svg(caja, w, h, s); caja.remove(); // ya está leída: no se queda en la página mientras se pinta
    var txt = await p; sigue();
    var img = await _imagen('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(txt));
    if (img.decode) await _tope(img.decode(), TOPE_FOTO_MS, null).catch(function() {});
    sigue();
    var cv = document.createElement('canvas'); cv.width = Math.floor(w * s); cv.height = Math.floor(h * s);
    var g = cv.getContext('2d');
    g.fillStyle = (getComputedStyle(document.documentElement).getPropertyValue('--nx-bg') || '').trim() || '#000'; g.fillRect(0, 0, cv.width, cv.height);
    g.drawImage(img, 0, 0, cv.width, cv.height);
    var url = cv.toDataURL('image/png');
    if (url.length > 6e6) url = cv.toDataURL('image/jpeg', 0.92); // con muchas fotos, un PNG pesa demasiado
    if (url.length < 100) throw new Error('lienzo');
    if (_getCurrentContactId() !== cid || vivos() !== antes) throw new Error('cambio'); // se salió del chat, o se borró algo mientras tanto
    var r = { url: url, w: cv.width, h: cv.height };
    cv.width = cv.height = 0;
    return r;
  } finally { caja.remove(); }
}

var _compartiendo = 0; // el menú del teléfono tarda en salir y otro envío borraría la imagen del primero: hasta que conteste, y 3 s más
function _comparte(url) {
  if (_compartiendo) return;
  _compartiendo = 1;
  var pl = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE, mal = function() { _compartiendo = 0; _showPermissionError(t('capl_share_fail', 'No se pudo compartir la imagen')); };
  if (!pl || typeof pl.shareImage !== 'function') { mal(); return; }
  var mime = url.substring(5, url.indexOf(';'));
  Promise.resolve(pl.shareImage({ base64: url.substring(url.indexOf(',') + 1), mime: mime })).then(function(r) { if (!r || !r.shared) mal(); else setTimeout(function() { _compartiendo = 0; }, 3000); }).catch(mal);
}

function _ensena(r) {
  var old = document.getElementById(CAP_ID); if (old) old.remove();
  var sh = _el('div', 'nx-panel nx-capl'); sh.id = CAP_ID; // .nx-panel: atrás y deslizar la cierran (capas.js)
  var cab = _el('div', 'nx-page-head nx-sheet-head'); cab.appendChild(_el('div', 'nx-page-title', t('capl_title', 'Captura larga'))); sh.appendChild(cab);
  // salida a la vista, con palabra y no con ✕ (dueño 03-12: ninguna «x» en las pantallas)
  var x = _el('button', 'nx-capl-x', t('chat_close', 'Cerrar')); x.type = 'button'; x.id = 'nexo-captura-cierra'; x.addEventListener('click', function() { sh.remove(); }); cab.appendChild(x);
  var cuerpo = _el('div', 'nx-panel-body nx-capl-body'), img = _el('img', 'nx-capl-img'); img.alt = t('capl_title', 'Captura larga'); img.src = r.url;
  cuerpo.appendChild(img); sh.appendChild(cuerpo);
  var pie = _el('div', 'nx-capl-pie'), com = _el('button', 'nx-btn', t('nav_compartir', 'Compartir')), gua = _el('button', 'nx-btn nx-btn-primary', t('media_save_gallery', 'Guardar en galería'));
  com.type = gua.type = 'button'; com.id = 'nexo-captura-comparte'; gua.id = 'nexo-captura-guarda'; gua.setAttribute('data-palabra', '1');
  com.addEventListener('click', function() { if (capturaPuede()) _comparte(r.url); else sh.remove(); });
  gua.addEventListener('click', function() { if (capturaPuede()) _saveMediaToGallery(r.url, 'image', gua); else sh.remove(); });
  pie.appendChild(com); pie.appendChild(gua); sh.appendChild(pie);
  document.body.appendChild(sh);
}

// «Preparando…» a la vista hasta que sale la captura o el aviso de que no se pudo
function _prepara(si) {
  var e = document.getElementById('nexo-captura-prep'); if (e) e.remove();
  if (!si) return;
  e = _el('div', 'nx-capl-prep', t('prof_move_preparing', 'Preparando…')); e.id = 'nexo-captura-prep'; e.setAttribute('role', 'status');
  document.body.appendChild(e);
}

/** Hace la captura y la enseña (nada se guarda solo). */
export async function capturaLarga(ids, nombre) {
  if (!capturaPuede()) return false;
  _prepara(true); // también con una en marcha: el toque se contesta
  if (_enCurso) return false;
  _enCurso = true; _turno++;
  try {
    await _cuadro(); // que se vea antes de ponerse a pintar
    var r = await _tope(capturaHaz(ids, nombre), _topeTodo());
    if (!capturaPuede()) throw new Error('bloqueada'); // mientras tanto
    _ensena(r); return true;
  }
  catch (e) {
    console.warn('[CAPTURA] ' + (e && e.message));
    if (e && e.message === 'largo') _showInfoToast(t('capl_long', 'Es demasiado largo para una sola imagen. Elige un tramo más corto.'));
    else _showPermissionError(t('capl_fail', 'No se pudo hacer la captura'));
    return false;
  } finally { _enCurso = false; _turno++; _prepara(false); }
}
