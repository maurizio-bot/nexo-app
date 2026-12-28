/**
 * NEXO — Freno de lo que se mueve sin verse (F-191, dueño 26-12: «que cualquier animación de la app solo se active cuando esté a la vista del
 * usuario… si no lo está no tiene por qué activarse»). UNO para toda la app: lo que se agregue después también lo cumple.
 *  · Animaciones CSS que se repiten (infinite), también las de ::before/::after: se apuntan solas al empezar. Las de una sola vez no se tocan (hay
 *    código que espera su final).
 *  · Vídeos mudos en bucle (GIF, stickers): se apuntan solos al sonar «play».
 *  · Dibujos con reloj o por cuadros: alVerse(elemento, cb), que avisa al verse y al dejar de verse, o seVe(elemento).
 * Se para lo que sale del borde (IntersectionObserver), lo que tapa otra pantalla o lo que queda con la app escondida, y sigue desde donde iba.
 * Barato: solo avisos. Con algo tapado o a la vista se vuelve a mirar cuando cambia una pantalla (se abre, se cierra, un toque), no por reloj.
 * Ante la duda, se ve: nunca se para algo que el usuario pueda estar mirando.
 */
var _cajas = new Map();   // caja que se vigila → { els:Set, vids:Set, cbs:Set, par: paradas → su hora, dentro, tapa, ve }
var _io = null, _mo = null, _mira = null, _escondida = false;
var ASIENTA_MS = 350;     // lo que tarda en asentarse una pantalla que se abre; hasta entonces lo de debajo aún se ve
var MUEVE = /^(transform|translate|rotate|scale|top|left|right|bottom|inset.*|margin.*|offset(Distance|Path|Rotate))$/;

function _sinFin(a) { try { return a.effect.getTiming().iterations === Infinity; } catch (e) { return false; } }
// Las suyas y las de su ::before/::after, no las de sus hijos
function _anims(el) {
  try { return el.getAnimations({ subtree: true }).filter(function(a) { return a.effect && a.effect.target === el && _sinFin(a); }); } catch (e) { return []; }
}
function _tamano(el) { var q = el.getBoundingClientRect(); return q.width > 0 && q.height > 0; }
// Qué se vigila: el propio elemento; si la animación lo mueve de sitio (puede empezar fuera del borde y entrar), la caja quieta que lo contiene
function _caja(el, an) {
  var mueve = an.some(function(a) { return !a.effect.pseudoElement && a.effect.getKeyframes().some(function(k) { return Object.keys(k).some(function(p) { return MUEVE.test(p); }); }); });
  var c = mueve ? el.parentElement : el;
  while (c && c !== document.body && (!_tamano(c) || _anims(c).length && c !== el)) c = c.parentElement;
  return c || el;
}

// ---------- ¿la tapa otra pantalla? ----------
function _liso(e) { // ¿no deja ver lo de atrás?
  if (/^(VIDEO|IMG|CANVAS)$/.test(e.tagName)) return false;
  var s = getComputedStyle(e), m = /^rgba\(.*,\s*([\d.]+)\)$/.exec(s.backgroundColor), fondo = s.backgroundColor.indexOf('rgb') === 0 && (!m || +m[1] >= 0.9);
  if (!fondo || s.visibility === 'hidden') return false;
  for (var p = e; p && p !== document.documentElement; p = p.parentElement) if (+getComputedStyle(p).opacity < 0.9) return false;
  return true;
}
function _nivel(e) { var s = getComputedStyle(e); return s.position === 'static' ? -0.5 : (parseInt(s.zIndex, 10) || 0); }
// ¿a se pinta encima de b? Por la rama de cada uno bajo el padre común
function _encima(a, b) {
  var p = a.parentElement, ra = a, rb = b;
  while (p && !p.contains(b)) { ra = p; p = p.parentElement; }
  while (rb && rb.parentElement !== p) rb = rb.parentElement;
  if (!p || !rb) return false;
  var na = _nivel(ra), nb = _nivel(rb);
  return na !== nb ? na > nb : !!(rb.compareDocumentPosition(ra) & 4);
}
function _tapaEn(c, x, y) {
  var l = document.elementsFromPoint(x, y), W = window.innerWidth, H = window.innerHeight;
  for (var i = 0; i < l.length; i++) {
    var e = l[i];
    if (e === c || e.contains(c) || c.contains(e)) return null;
    var q = e.getBoundingClientRect();
    if (q.width * q.height >= W * H / 2 && _liso(e) && _encima(e, c)) return e; // una pantalla, no una barra ni un aviso
  }
  return null;
}
function _oculta(c) { // panel cerrado que sigue en su sitio, transparente
  for (var p = c.parentElement; p && p !== document.documentElement; p = p.parentElement) if (getComputedStyle(p).opacity === '0' && !p.getAnimations().length) return p; // saliendo poco a poco no cuenta
  return getComputedStyle(c).visibility === 'hidden' ? c : null;
}
function _tapada(c) {
  if (typeof document.elementsFromPoint !== 'function') return null;
  var o = _oculta(c); if (o) return o;
  var q = c.getBoundingClientRect(), x0 = Math.max(0, q.left), y0 = Math.max(0, q.top), x1 = Math.min(window.innerWidth, q.right), y1 = Math.min(window.innerHeight, q.bottom), w = x1 - x0, h = y1 - y0, tapa = null;
  if (w <= 0 || h <= 0) return null;
  var pts = [[0.5, 0.5], [0.08, 0.08], [0.92, 0.92]];
  for (var i = 0; i < pts.length; i++) { tapa = _tapaEn(c, x0 + w * pts[i][0], y0 + h * pts[i][1]); if (!tapa) return null; }
  return tapa;
}

// ---------- parar y seguir ----------
function _enMiniatura(c) { return document.documentElement.classList.contains('nx-pip') && !c.closest('#app'); } // la llamada, con la app detrás
function _pon(c, r) {
  var ve = r.dentro !== false && !r.tapa && (!_escondida || _enMiniatura(c)), antes = r.ve; r.ve = ve;
  r.els.forEach(function(el) { _anims(el).forEach(function(a) {
    if (!ve && a.playState === 'running') { r.par.set(a, a.startTime); a.pause(); }
    // con su hora de antes: queda como si no hubiera parado, y las que iban a la vez (los círculos de «esperando») siguen a la vez
  }); });
  if (ve && r.par.size) { r.par.forEach(function(t0, a) { if (a.playState === 'paused') { if (t0 === null) a.play(); else a.startTime = t0; } }); r.par.clear(); }
  r.vids.forEach(function(v) {
    if (!ve && !v.paused) { v.__nxFreno = 1; v.pause(); }
    else if (ve && v.__nxFreno) { v.__nxFreno = 0; var p = v.play(); if (p && p.catch) p.catch(function() {}); }
  });
  if (antes !== ve) r.cbs.forEach(function(cb) { try { cb(ve); } catch (e) { console.warn('[FRENO] ' + (e && e.message)); } }); // i18n-ok: registro
}
function _fuera(c) { if (_io) _io.unobserve(c); _cajas.delete(c); }
function _limpia() {
  _cajas.forEach(function(r, c) {
    if (c.isConnected) { r.estuvo = true; r.els.forEach(function(el) { if (!el.isConnected) r.els.delete(el); }); r.par.forEach(function(x, a) { if (a.playState !== 'paused') r.par.delete(a); }); r.vids.forEach(function(v) { if (!v.isConnected) r.vids.delete(v); }); }
    if (c.isConnected ? !(r.els.size || r.vids.size || r.cbs.size) : r.estuvo) _fuera(c);
  });
}

// ---------- cuándo mirar ----------
// Se vigilan las pantallas (hijos de body y de #app) y, si algo está tapado, lo que lo tapa y donde cuelga: al quitarse, sigue al momento
function _vigila() {
  if (!_mo) return;
  _mo.disconnect(); if (!_cajas.size) return;
  var op = { childList: true, attributes: true, attributeOldValue: true, attributeFilter: ['class', 'style', 'hidden'] }, ya = new Set();
  var ve = function(e, o) { if (e && !ya.has(e)) { ya.add(e); _mo.observe(e, o || op); } };
  var solo = { attributes: true, attributeOldValue: true, attributeFilter: ['class', 'style', 'hidden'] };
  _cajas.forEach(function(r) { for (var p = r.tapa; p && p !== document.documentElement; p = p.parentElement) ve(p); });
  ve(document.documentElement, solo); ve(document.body); Array.prototype.forEach.call(document.body.children, function(e) { ve(e, solo); });
}
// F-210: escribir la misma clase no es un cambio (el reloj de la llamada reescribe las de su pantalla cada segundo y lo de debajo se soltaba un
// tercio del tiempo). Cuenta cómo estaba antes del primer aviso de cada atributo y cómo queda al final, no los pasos de en medio
function _deVerdad(ms) {
  var ya = new Map();
  return ms.filter(function(m) {
    if (m.type !== 'attributes') return true;
    var a = ya.get(m.target); if (!a) ya.set(m.target, a = {});
    if (a[m.attributeName]) return false;
    a[m.attributeName] = 1; return m.oldValue !== m.target.getAttribute(m.attributeName);
  });
}
function _cambio(ms) {
  ms = _deVerdad(ms); if (!ms.length) return;
  var suelta = false;
  if (_escondida && ms.some(function(m) { return m.target === document.documentElement; })) _visible(); // entra o sale de la miniatura de la llamada
  ms.forEach(function(m) { _cajas.forEach(function(r, c) {
    if (!r.tapa) return;
    var toca = m.type === 'attributes' ? m.target.contains(r.tapa) : !r.tapa.isConnected || Array.prototype.some.call(m.removedNodes, function(n) { return n.contains(r.tapa); });
    if (toca && m.type === 'attributes' && r.tapa.isConnected) { var t = _tapada(c); if (t && _asentada(t)) { if (t !== r.tapa) { r.tapa = t; suelta = true; } return; } } // cambió algo suyo (la pantalla de llamada, cada poco) y sigue tapando, quieta
    if (toca) { r.tapa = null; suelta = true; _pon(c, r); } // empieza a quitarse: lo de debajo ya se mueve; si era otra cosa, se vuelve a parar al mirar
  }); });
  if (suelta || ms.some(function(m) { return m.type === 'attributes' || m.addedNodes.length || m.removedNodes.length; })) _pronto();
}
function _pronto() { if (_cajas.size && !_mira) _mira = setTimeout(_repasa, ASIENTA_MS); }
function _repasa() {
  _mira = null; _limpia(); if (_escondida) return;
  var cambios = [];
  _cajas.forEach(function(r, c) { if (r.dentro === false) return; var antes = r.tapa; r.tapa = _tapada(c); if (antes !== r.tapa) cambios.push([c, r]); }); // primero medir todo; luego tocar
  cambios.forEach(function(x) { _pon(x[0], x[1]); });
  _vigila();
}
function _rec(c) {
  var r = _cajas.get(c);
  if (!r) {
    r = { els: new Set(), vids: new Set(), cbs: new Set(), par: new Map(), dentro: undefined, tapa: null, ve: undefined, estuvo: false }; _cajas.set(c, r);
    if (!_io && typeof IntersectionObserver === 'function') _io = new IntersectionObserver(function(es) {
      var entra = false; es.forEach(function(e) { var q = _cajas.get(e.target); if (!q) return; if (e.isIntersecting && !q.dentro) entra = true; q.dentro = e.isIntersecting; if (!q.dentro) q.tapa = null; _pon(e.target, q); });
      if (entra) _pronto();
    });
    if (_io) _io.observe(c);
    if (_cajas.size === 1) _vigila();
    _pronto();
  }
  return r;
}

// ---------- quién se apunta ----------
function _empieza(e) {
  var el = e.target; if (!el || !el.getAnimations || getComputedStyle(el, e.pseudoElement || null).animationIterationCount.indexOf('infinite') < 0) return;
  var an = _anims(el); if (!an.length) return;
  _cajas.forEach(function(r) { r.els.delete(el); });
  var c = _caja(el, an), r = _rec(c); r.els.add(el);
  if (!r.tapa && r.ve !== false && !_escondida) { var t = _tapada(c); if (t && _asentada(t)) { r.tapa = t; _vigila(); } } // nace debajo de una pantalla ya puesta: no espera a la siguiente mirada
  if (r.tapa || r.ve === false || _escondida) _pon(c, r);
}
function _asentada(t) { // ni entrando ni saliendo: mientras se mueve, lo de debajo aún se ve
  for (var p = t; p && p !== document.documentElement; p = p.parentElement) if (p.getAnimations && p.getAnimations().some(function(a) { return a.playState === 'running' && !_sinFin(a); })) return false;
  return true;
}
function _suena(e) {
  var v = e.target; if (!v || v.tagName !== 'VIDEO' || !v.loop || !v.muted) return; // con sonido no es solo un dibujo
  var r = _rec(v); r.vids.add(v); if (r.ve === false || _escondida) _pon(v, r);
}
/** cb(true/false) al empezar a verse y al dejar de verse (la primera vez, en cuanto se sabe). Devuelve la función que lo quita. */
export function alVerse(el, cb) {
  if (typeof IntersectionObserver !== 'function') { cb(!_escondida); var f = function() { cb(document.visibilityState !== 'hidden'); }; document.addEventListener('visibilitychange', f); return function() { document.removeEventListener('visibilitychange', f); }; }
  var r = _rec(el); r.cbs.add(cb); if (r.ve !== undefined) cb(r.ve);
  return function() { r.cbs.delete(cb); };
}
/** ¿Se ve? Solo de lo apuntado con alVerse; de lo demás, que sí mientras la app esté a la vista. */
export function seVe(el) { var r = _cajas.get(el); return r && r.ve !== undefined ? r.ve : !_escondida; }
/** Dibuja por cuadros mientras se ve: pinta(ts) en cada cuadro; ts es 0 en el primero después de haber estado parado. Devuelve la función que lo acaba. */
export function porCuadros(el, pinta) {
  var id = 0, vivo = true, primero = true;
  var cuadro = function(ts) { id = 0; if (!vivo) return; pinta(primero ? 0 : ts); primero = false; if (vivo && !id && anda) id = window.requestAnimationFrame(cuadro); }, anda = false;
  var quita = alVerse(el, function(ve) { anda = ve; if (ve && !id) { primero = true; id = window.requestAnimationFrame(cuadro); } else if (!ve && id) { window.cancelAnimationFrame(id); id = 0; } });
  return function() { vivo = false; if (id) window.cancelAnimationFrame(id); id = 0; quita(); };
}

function _visible() { _escondida = document.visibilityState === 'hidden'; _limpia(); _cajas.forEach(function(r, c) { _pon(c, r); }); if (!_escondida) _pronto(); }
if (typeof window !== 'undefined' && typeof document !== 'undefined' && document.addEventListener) {
  _escondida = document.visibilityState === 'hidden';
  document.addEventListener('visibilitychange', _visible);
  window.addEventListener('resize', _visible); // giro de pantalla, teclado y miniatura de la llamada
  if (typeof IntersectionObserver === 'function' && typeof document.documentElement.getAnimations === 'function') {
    if (typeof MutationObserver === 'function') _mo = new MutationObserver(_cambio);
    window.addEventListener('animationstart', _empieza); // después de los de document: envio_estado.js pone en hora sus círculos
    ['play', 'playing'].forEach(function(n) { document.addEventListener(n, _suena, true); });
    ['transitionend', 'animationend', 'click'].forEach(function(n) { document.addEventListener(n, _pronto, { capture: true, passive: true }); });
  }
}
