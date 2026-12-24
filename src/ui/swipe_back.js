/**
 * NEXO — Deslizar el dedo desde el borde izquierdo para regresar, en TODAS las pantallas (D-15 parte 1, dueño 24-12: «el regreso a la
 * pantalla anterior»). Antes solo lo tenía el chat; en las demás dependía del gesto de Android, que no está con los tres botones.
 *
 * La pantalla de encima (capas.js) sigue al dedo; al soltar pasado el 30 % del ancho se cierra ELLA y nada más, con el mismo cierre que
 * el «atrás» de Android; si no, vuelve a su sitio.
 *  - Con el gesto de Android activo, el sistema se queda el dedo (touchcancel): aquí no se cierra nada y lo cierra él. Si su «atrás»
 *    llega mientras la pantalla termina de salir, se completa este cierre y no se cierra otra (gestoAtras).
 *  - Solo empieza si el dedo cae en la pantalla que se va a cerrar: con el bloqueo, una llamada que suena o un aviso encima, no hace nada.
 *  - No estorba a quien ya usa ese deslizar: responder un mensaje, dibujar o jugar en un lienzo, una barra, una fila que se desliza,
 *    la foto anterior del visor, la lámina anterior de la bienvenida, una imagen ampliada.
 */
import { capaDeArriba } from './capas.js';
import { zoomState } from './call_gestos.js';

var EDGE_PX = 30;     // dónde tiene que empezar el dedo (Estados y la lista usan el resto: su franja es de 32)
var SLOP_PX = 10;     // lo que se mueve antes de decidir si va de lado
var PASA = 0.30;      // parte del ancho para cerrar
var SALE_MS = 180, VUELVE_MS = 220, GUARDA_MS = 400;

var _g = null;        // el dedo: { capa, x0, y0, dx, W, on, tg, nodos }
var _fin = null;      // la pantalla está saliendo: termina ya
var _cierraChat = null;

function _capa() { return capaDeArriba(_cierraChat); }
function _tapa(el) { var b = el.getBoundingClientRect(); return b.width >= window.innerWidth - 2 && b.height >= window.innerHeight * 0.9; }
// ¿El dedo está en lo que se cerraría? Lo que no llena la pantalla (un menú, una búsqueda) vale también desde la app de debajo
function _toca(capa, tg) {
  if (capa.el && capa.el.contains(tg)) return true;
  var app = document.getElementById('app');
  return (!capa.el || !_tapa(capa.el)) && (tg === document.body || !!(app && app.contains(tg)));
}
// ¿Lo que hay bajo el dedo ya usa el deslizar de lado?
function _ocupado(tg, y) {
  var du = tg.closest('.duelo-campo'); if (du && du.querySelector('canvas')) return true; // D-21: en plena partida se juega deslizando en todo el campo
  if (tg.closest('#messages-container .message, canvas, input[type="range"], audio, .nc-pip')) return true; // 3223: sobre un mensaje manda responder
  if (tg.tagName === 'VIDEO' && tg.controls && y > tg.getBoundingClientRect().bottom - 72) return true;       // su barra de avance
  var v = tg.closest('#fullscreen-media-overlay');
  if (v) { var im = v.querySelector('img[data-zoom]'); if ((im && Number(im.dataset.zoom) > 1.02) || (typeof v.__nxHayAnterior === 'function' && v.__nxHayAnterior())) return true; }
  if (tg.closest('#nexo-call-screen, #nexo-gcall-screen') && zoomState().s > 1.01) return true;
  var w = tg.closest('#nexo-welcome-overlay');
  if (w && Number(w.dataset.lamina) > 0) return true;
  for (var e = tg; e && e !== document.body; e = e.parentElement) {
    if (e.scrollLeft > 2 && e.scrollWidth > e.clientWidth + 2 && /auto|scroll/.test(getComputedStyle(e).overflowX)) return true;
  }
  return false;
}

// ---------- Mover ----------
// En una hoja con velo se mueve la hoja, no el velo
function _nodos(capa) {
  if (!capa.el) return [];
  var m = /rgba\([^)]*,\s*([\d.]+)\)/.exec(getComputedStyle(capa.el).backgroundColor), l = [capa.el];
  if (!capa.chat && m && Number(m[1]) > 0 && Number(m[1]) < 0.9 && capa.el.children.length && _tapa(capa.el)) l = Array.prototype.slice.call(capa.el.children);
  return l.map(function(n) {
    // una animación de entrada que se queda puesta manda sobre el estilo: se suelta (ya terminó)
    try { n.getAnimations().forEach(function(a) { if (a.effect && a.effect.getComputedTiming().endTime !== Infinity) a.cancel(); }); } catch (e) {}
    var b = getComputedStyle(n).transform;
    return { n: n, tf: n.style.transform, tr: n.style.transition, op: n.style.opacity, base: b && b !== 'none' ? ' ' + b : '' };
  });
}
function _pon(g, x, ms) {
  g.nodos.forEach(function(k) {
    k.n.style.transition = ms ? 'transform ' + ms + 'ms ease-out, opacity ' + ms + 'ms ease-out' : 'none';
    k.n.style.transform = 'translateX(' + x + 'px)' + k.base;
    if (g.capa.chat) k.n.style.opacity = String(1 - 0.5 * x / g.W);
  });
}
// Como estaba antes del dedo, sin que se anime
function _limpia(g) {
  g.nodos.forEach(function(k) { k.n.style.transition = 'none'; k.n.style.transform = k.tf; k.n.style.opacity = k.op; });
  g.nodos.forEach(function(k) { void k.n.offsetWidth; k.n.style.transition = k.tr; });
}
function _mismaCapa(g) { var c = _capa(); return !!c && c.el === g.capa.el ? c : null; }

function _vuelve(g) {
  if (!g.on) return;
  _pon(g, 0, VUELVE_MS);
  _espera(g, VUELVE_MS, function() { _limpia(g); });
}
// Hace fn al acabar la animación, o antes si llega otro gesto o el «atrás»
function _espera(g, ms, fn) {
  var hecho = false;
  var t = setTimeout(function() { ya(); }, ms + 20);
  function ya() { if (hecho) return; hecho = true; clearTimeout(t); if (_fin === ya) _fin = null; fn(); }
  _fin = ya; ya.cierra = false;
  return ya;
}
function _cierra(g) {
  if (g.capa.chat) { // su cierre sigue la animación desde donde quedó el dedo
    g.nodos.forEach(function(k) { k.n.style.transition = k.tr; });
    g.capa.cerrar();
    return;
  }
  _pon(g, g.W, SALE_MS);
  _espera(g, g.nodos.length ? SALE_MS : 0, function() {
    var c = _mismaCapa(g);          // si entre medias llegó otra pantalla encima (una llamada), no se cierra nada
    if (c) c.cerrar();
    var quedan = g.nodos.some(function(k) { return k.n.isConnected; });
    if (!quedan) return;
    // la misma pantalla con otra cosa (una sección de Ajustes → su lista): a la vista ya. La que se va con su propia animación espera fuera
    if (!c || _mismaCapa(g)) _limpia(g); else setTimeout(function() { _limpia(g); }, GUARDA_MS);
  }).cierra = true;
}

/** El «atrás» de Android llegó: true si había una pantalla saliendo con el dedo (se completa y no hay que cerrar otra). */
export function gestoAtras() {
  if (_g) { var g = _g; _g = null; if (g.on) _limpia(g); }
  if (!_fin) return false;
  var cerraba = _fin.cierra; _fin();
  return cerraba;
}

// ---------- El dedo ----------
function _start(e) {
  if (_g) { var v = _g; _g = null; _vuelve(v); return; } // un segundo dedo: no es regresar
  var p = e.touches && e.touches[0], tg = e.target;
  if (!e.isTrusted || !p || e.touches.length !== 1 || p.clientX >= EDGE_PX || !tg || !tg.closest) return;
  if (_fin) { if (_fin.cierra) return; _fin(); }
  var capa = _capa();
  if (!capa || capa.propio || capa.fijo || !_toca(capa, tg) || _ocupado(tg, p.clientY)) return;
  _g = { capa: capa, x0: p.clientX, y0: p.clientY, dx: 0, W: window.innerWidth || 360, on: false, tg: tg, nodos: [] };
}
function _move(e) {
  if (!_g || !e.isTrusted) return;
  var p = e.touches[0], dx = p.clientX - _g.x0, dy = p.clientY - _g.y0;
  if (!_g.on) {
    if (Math.abs(dx) < SLOP_PX && Math.abs(dy) < SLOP_PX) return;
    if (dx <= Math.abs(dy) || !e.cancelable) { _g = null; return; } // hacia abajo o a la izquierda: es de la pantalla
    _g.on = true;
    // quien hubiera empezado algo con este dedo (tirar para actualizar, una pulsación larga) lo suelta
    try { _g.tg.dispatchEvent(new TouchEvent('touchcancel', { bubbles: true, touches: [], targetTouches: [], changedTouches: [] })); } catch (x) {}
    _g.nodos = _nodos(_g.capa);
  }
  _g.dx = Math.max(0, Math.min(dx, _g.W));
  _pon(_g, _g.dx, 0);
  e.preventDefault(); e.stopPropagation();
}
function _end(e) {
  var g = _g;
  if (!g || !e.isTrusted) return;
  _g = null;
  if (!g.on) return;
  e.stopPropagation();
  if (e.type === 'touchend' && g.dx > g.W * PASA && _mismaCapa(g)) _cierra(g); else _vuelve(g);
}

export function setupSwipeBack(cierraChat) {
  _cierraChat = cierraChat;
  document.addEventListener('touchstart', _start, { passive: true, capture: true });
  document.addEventListener('touchmove', _move, { passive: false, capture: true });
  document.addEventListener('touchend', _end, { passive: true, capture: true });
  document.addEventListener('touchcancel', _end, { passive: true, capture: true });
}
