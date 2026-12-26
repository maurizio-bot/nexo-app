/**
 * D-10 (dibujo aprobado por el dueño, 24-12): mientras el contacto escribe, el pulpito de Nexbeat teclea junto a su nombre, en la
 * cabecera del chat. Es el mismo trazo del logo: cada punto sabe de qué tentáculo es y cuánto se mueve con él; los ojos son huecos
 * (se ve el fondo, también en modo sol). Gasta lo mínimo: 20 cuadros por segundo y solo con ese chat a la vista; quieto si el teléfono
 * pide menos movimiento. Para el lector de pantalla es una imagen que dice «escribiendo…».
 */
import { t } from './i18n.js';
import { alVerse } from './freno_vista.js'; // F-191
import { PULPO } from './pulpo_trazo.js';

var CUADRO_MS = 50, VUELTA_MS = 1800, K = 2048 / 430, NS = 'http://www.w3.org/2000/svg';
// tentáculos: base y largo en px del dibujo de 430
var T = [{ b: [150, 212], l: 125 }, { b: [190, 262], l: 120 }, { b: [240, 258], l: 90 }, { b: [285, 222], l: 125 }, { b: [270, 185], l: 125 }];
var TECLAS = [52, 132, 212, 292, 372], LADO = [-14, 0, 14, 0];
var _svg = null, _cuerpo = null, _teclas = [], _puntos = null, _timer = null, _on = false, _ajusta = null;

function _suave(u) { return u < 0 ? 0 : u > 1 ? 1 : u * u * (3 - 2 * u); }
// de qué tentáculo es un punto del trazo (−1 = cabeza)
function _cual(x, y) {
  if (x > 58 && Math.hypot((x - 163) / 101, (y - 103) / 94) < 1.04 && !(x > 262)) return -1;
  if (x < 170 && y < 281 && y > 120 && (x < 66 || y > 140)) return 0;
  if (x < 217 && y > 250) return 1;
  if (x >= 217 && x < 345 && y > 258) return 2;
  if (x > 341 || (x > 290 && (x - 292) * 39 + (y - 204) * 50 > 0)) return 3;
  return x > 262 && y < 206 ? 4 : -1;
}
function _lee() {
  var tok = PULPO.match(/[A-Z]|-?[\d.]+/g), out = [], c = '', i = 0;
  while (i < tok.length) {
    if (/[A-Z]/.test(tok[i])) { c = tok[i++]; if (c === 'Z') { out.push(['Z', []]); continue; } }
    var ps = [];
    for (var k = c === 'C' ? 3 : 1; k > 0; k--, i += 2) {
      var x = (tok[i] - 8) / K, y = (tok[i + 1] - 8) / K, n = _cual(x, y);
      ps.push(n < 0 ? [x, y, -1, 0] : [x, y, n, _suave((Math.hypot(x - T[n].b[0], y - T[n].b[1]) - 12) / T[n].l)]);
    }
    out.push([c, ps]);
  }
  return out;
}
// Un cuadro. v = 0…1, una vuelta: cuatro golpes (izquierda, derecha, izquierda, derecha)
function _dibuja(v) {
  var c = v * 4 % 4, n = Math.floor(c), u = c - n, golpe = Math.pow(Math.sin(u * Math.PI), 1.5), izq = n % 2 === 0, w = v * Math.PI * 2;
  var dx = LADO[n] + (LADO[(n + 1) % 4] - LADO[n]) * (u > 0.75 ? _suave((u - 0.75) * 4) : 0), sube = -golpe * 5;
  var giro = [0.16 * Math.sin(w * 2), izq ? 0.05 - 0.2 * golpe : 0.16, izq ? -0.18 : -0.03 + 0.12 * golpe, 0.16 * Math.sin(w * 2 + 2), 0.2 * Math.sin(w * 2 + 4)];
  var baja = [0, izq ? 26 * golpe : -10, izq ? -10 : 22 * golpe, 0, 0], sen = giro.map(Math.sin), cs = giro.map(Math.cos), d = '';
  _puntos.forEach(function(s) {
    d += s[0] + s[1].map(function(q) {
      var x = q[0], y = q[1], i = q[2], k = q[3];
      if (i >= 0) {
        var a = giro[i] * k, co = k === 1 ? cs[i] : Math.cos(a), se = k === 1 ? sen[i] : Math.sin(a), X = x - T[i].b[0], Y = y - T[i].b[1];
        x = T[i].b[0] + X * co - Y * se; y = T[i].b[1] + X * se + Y * co + baja[i] * k;
      }
      return (x + dx).toFixed(1) + ' ' + (y + 30 + sube * (i === 1 || i === 2 ? 1 - k : 1)).toFixed(1);
    }).join(' ');
  });
  _cuerpo.setAttribute('d', d);
  var hx = (izq ? 72 : 296) + dx, cerca = 0;
  TECLAS.forEach(function(x, i) { if (Math.abs(x - hx) < Math.abs(TECLAS[cerca] - hx)) cerca = i; });
  _teclas.forEach(function(r, i) { var ya = i === cerca && golpe > 0.45; r.setAttribute('class', ya ? 'ya' : ''); r.setAttribute('y', ya ? 428 : 422); });
}
function _el(tag, attrs, en) { var e = document.createElementNS(NS, tag); Object.keys(attrs).forEach(function(k) { e.setAttribute(k, attrs[k]); }); en.appendChild(e); return e; }
function _crea() {
  var hd = document.getElementById('chat-header');
  if (_svg && _svg.parentNode) return true;
  if (!hd) return false;
  _puntos = _puntos || _lee();
  _svg = _el('svg', { id: 'nx-pulpito', viewBox: '-10 10 450 440', role: 'img', 'aria-hidden': 'true' }, hd);
  var g = _el('linearGradient', { id: 'nxpulpitog', gradientUnits: 'userSpaceOnUse', x1: -13, y1: 17, x2: 417, y2: 447 }, _el('defs', {}, _svg));
  [['0', '#00e0ff'], ['.5', '#3b6bff'], ['1', '#7a2cff']].forEach(function(s) { _el('stop', { offset: s[0], 'stop-color': s[1] }, g); });
  _teclas = TECLAS.map(function(x) { return _el('rect', { x: x - 30, y: 422, width: 60, height: 15, rx: 7.5 }, _svg); });
  _cuerpo = _el('path', { fill: 'url(#nxpulpitog)', 'fill-rule': 'evenodd' }, _svg);
  _dibuja(0);
  if (_sinVer) _sinVer(); _sinVer = alVerse(_svg, function(ve) { _ve = ve; if (ve) _anda(); else _para(); });
  return true;
}
function _quieto() { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } }
function _aLaVista() { return _on && _ve && document.visibilityState !== 'hidden' && document.body.classList.contains('chat-view-active'); }
var _ve = true, _sinVer = null; // fuera de la vista o con otra pantalla encima no toca (freno_vista.js)
function _para() { clearInterval(_timer); _timer = null; }
function _anda() {
  if (_timer || !_aLaVista()) return;
  if (_quieto()) { _dibuja(0); return; }
  _timer = setInterval(function() { if (_aLaVista()) _dibuja(Date.now() % VUELTA_MS / VUELTA_MS); else _para(); }, CUADRO_MS);
}

/** ¿Está? */
export function pulpitoOn() { return _on; }
/** A quién avisar cuando sale o se va, para que la cabecera se acomode. */
export function pulpitoAlCambiar(f) { _ajusta = f; }
/** Su sitio en la cabecera (px): al final del nombre si cabe antes de los botones; con un nombre largo, entre la foto y el nombre, donde va
 *  el símbolo del camino (que se aparta mientras tanto): el nombre no se encoge ni se mueve. */
export function pulpitoSitio(finNombre, botones, camino) {
  if (!_svg) return;
  var cabe = finNombre + 8 + 24 <= botones - 4;
  _svg.style.left = Math.round(cabe ? finNombre + 8 : camino) + 'px';
  _svg.parentNode.classList.toggle('pulpo-izq', !cabe && _on);
}

/** Sale (el contacto está escribiendo) o se va. Repetirlo no cambia nada. */
export function pulpito(on) {
  on = !!on;
  if (on && !_crea()) return;
  if (on !== _on) {
    _on = on;
    _svg.setAttribute('aria-hidden', on ? 'false' : 'true');
    if (on) _svg.setAttribute('aria-label', t('viva_escribe', 'escribiendo…'));
    if (_ajusta) _ajusta(); // antes de verse: sale ya en su sitio
    _svg.classList.toggle('on', on);
  }
  if (on) _anda(); else { _para(); _svg && _svg.parentNode && _svg.parentNode.classList.remove('pulpo-izq'); }
}
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', function() { if (_on) _anda(); });
