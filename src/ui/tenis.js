/**
 * D-21: TENIS 2D de dos, en vivo (duelo.js). Cada uno ve su lado abajo. Un golpe viaja como UN evento con a dónde va la pelota y cuánto tarda:
 *   gol {x, z, d}  la pelota sale de x y llega a z (0..1000 del campo, visto por quien golpea) en d ms;   pto   no llegué: punto para ti.
 * Quien recibe la ve venir entera desde que le llega el evento: el retraso del camino se queda en el lado de quien ya golpeó (la pelota espera
 * al fondo), no le quita tiempo a nadie. En pausa, con la pantalla cerrada o la app en segundo plano, la pelota se queda donde está. Saca quien perdió el
 * punto (el primero, quien invitó). Gana el primero que llega a 7.
 * Puntaje (clasificación): 100 por punto y 10 por pelota devuelta; los dos teléfonos cuentan lo mismo.
 */
import { abreDuelo, dueloLlega, manda, acaba, enPantalla, corre, pintaMarcador, lienzo } from './duelo.js';
import { t } from './i18n.js';

var META = 7, ALCANCE = 130, D_MAX = 1700, D_MIN = 620;
var num = function(v, a, b) { return typeof v === 'number' && isFinite(v) && v >= a && v <= b; };
var tope = function(v) { return Math.max(40, Math.min(960, Math.round(v))); };

function arranca(g) { g.st = { yo: 0, el: 0, golYo: 0, golEl: 0, r: 500, toques: 0, p: null, saco: g.invito, timer: null }; if (g.st.saco) _saque(g); }
function _saque(g) { clearTimeout(g.st.timer); g.st.p = null; g.st.saco = true; g.st.timer = setTimeout(function() { _saca(g); }, 1300); }
function _saca(g) {
  if (g.fase !== 'juego' || !g.st.saco) return;
  if (!corre(g)) { g.corria = false; para(g); return; }
  g.st.saco = false; g.st.toques = 0; _golpea(g, g.st.r, tope(200 + Math.random() * 600));
}
function _golpea(g, x, z) {
  if (g.st.toques) g.st.golYo++; // el saque no cuenta
  var d = Math.max(D_MIN, D_MAX - g.st.toques * 80); g.st.toques++;
  g.st.p = { x: x, z: z, d: d, t0: Date.now(), va: true };
  manda(g, { e: 'gol', x: Math.round(x), z: Math.round(z), d: d });
}
function llega(g, ev) {
  if (g.fase !== 'juego') return;
  var s = g.st;
  if (ev.e === 'gol' && num(ev.x, 0, 1000) && num(ev.z, 0, 1000) && num(ev.d, D_MIN, D_MAX)) {
    if (s.saco || (s.p && !s.p.va)) return; // no le tocaba golpear
    if (s.toques) s.golEl++; s.toques++; s.p = { x: 1000 - ev.x, z: 1000 - ev.z, d: ev.d, t0: Date.now(), va: false }; if (corre(g)) _espera(g, ev.d); else s.par = Date.now();
  } else if (ev.e === 'pto' && s.p && s.p.va) { s.yo++; s.p = null; _tras(g); }
}
function _espera(g, ms) { clearTimeout(g.st.timer); g.st.timer = setTimeout(function() { _llegaPelota(g); }, ms); }
function _llegaPelota(g) {
  var s = g.st, p = s.p; if (g.fase !== 'juego' || !p || p.va) return;
  if (!corre(g)) { g.corria = false; para(g); return; }
  var fuera = p.z - s.r;
  if (Math.abs(fuera) <= ALCANCE) { _golpea(g, p.z, tope(p.z + fuera * 5 + (Math.random() - 0.5) * 160)); return; }
  s.el++; s.p = null; manda(g, { e: 'pto' }); _tras(g);
  if (g.fase === 'juego') _saque(g);
}
// Se para: la pelota queda quieta donde va. Al seguir, continúa desde ahí; si fui yo quien salió de la app, la veo venir otra vez entera
function para(g) { var s = g.st; clearTimeout(s.timer); s.par = Date.now(); if (!enPantalla(g)) s.sali = true; }
function sigue(g) {
  var s = g.st, p = s.p, ya = Date.now(); if (g.fase !== 'juego' || !s.par) return;
  if (p) p.t0 = p.va || !s.sali ? p.t0 + ya - s.par : ya;
  s.par = 0; s.sali = false;
  if (s.saco) _saque(g); else if (p && !p.va) _espera(g, Math.max(0, p.t0 + p.d - ya));
}
function _tras(g) { g.st.toques = 0; pintaMarcador(g); if (g.st.yo >= META || g.st.el >= META) { clearTimeout(g.st.timer); acaba(g, g.st.yo > g.st.el, g.st.yo * 100 + g.st.golYo * 10, g.st.el * 100 + g.st.golEl * 10); } }

function monta(g, campo) {
  var s = g.st, v = lienzo(campo, 1.45, function(c, w, h) { _dibuja(g, c, w, h); }, 222), vivo = true;
  var ay = document.createElement('div'); ay.className = 'duelo-ayuda duelo-mando'; ay.textContent = t('game_ten_a', 'Arrastra para mover la raqueta'); campo.appendChild(ay);
  var mueve = function(e) { e.preventDefault(); if (g.pausaYo || g.pausaEl) return; // en el 3-2-1 sí: es para estar listo
     var q = e.touches ? e.touches[0] : e; if (!q) return; var r = v.lienzo.getBoundingClientRect(); s.r = Math.max(0, Math.min(1000, (q.clientX - r.left) / (r.width || 1) * 1000)); };
  [v.lienzo, ay].forEach(function(z) { ['touchstart', 'touchmove'].forEach(function(n) { z.addEventListener(n, mueve, { passive: false }); }); z.addEventListener('mousemove', mueve); }); // debajo de la cancha está el pulgar: ahí también se mueve
  var tecla = function(e) { if (g.pausaYo || g.pausaEl) return; if (e.key === 'ArrowLeft') s.r = Math.max(0, s.r - 60); else if (e.key === 'ArrowRight') s.r = Math.min(1000, s.r + 60); };
  window.addEventListener('keydown', tecla);
  (function cuadro() { if (!vivo) return; v.pinta(); window.requestAnimationFrame(cuadro); })();
  g.quita = function() { vivo = false; window.removeEventListener('keydown', tecla); };
}
function desmonta(g) { if (g.quita) { g.quita(); g.quita = null; } }
function _dibuja(g, c, w, h) {
  var s = g.st, X = function(x) { return 14 + x / 1000 * (w - 28); }, arr = 26, aba = h - 26;
  c.fillStyle = '#0b2a3a'; c.fillRect(0, 0, w, h);
  c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 2; c.strokeRect(14, arr, w - 28, aba - arr);
  c.beginPath(); c.moveTo(w / 2, h * 0.27); c.lineTo(w / 2, h * 0.73); c.moveTo(14, h * 0.27); c.lineTo(w - 14, h * 0.27); c.moveTo(14, h * 0.73); c.lineTo(w - 14, h * 0.73); c.stroke();
  c.strokeStyle = '#fff'; c.lineWidth = 3; c.beginPath(); c.moveTo(4, h / 2); c.lineTo(w - 4, h / 2); c.stroke();
  var ancho = ALCANCE / 1000 * (w - 28), p = s.p, raq = function(x, y, col) { c.fillStyle = col; c.beginPath(); if (c.roundRect) c.roundRect(X(x) - ancho, y - 5, ancho * 2, 10, 5); else c.rect(X(x) - ancho, y - 5, ancho * 2, 10); c.fill(); };
  var k = p ? Math.max(0, Math.min(1, ((s.par || Date.now()) - p.t0) / p.d)) : 0;
  raq(!p ? 500 : p.va ? 500 + (p.z - 500) * k : p.x + (500 - p.x) * k, arr, '#a855f7'); raq(s.r, aba, '#00c8ff');
  if (p || s.saco) {
    var x = p ? p.x + (p.z - p.x) * k : s.r, y = p ? (p.va ? aba - (aba - arr) * k : arr + (aba - arr) * k) : aba - 14, alto = p ? Math.sin(k * Math.PI) : 0;
    c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.arc(X(x), y + 3, 7, 0, 7); c.fill();
    c.fillStyle = '#d9f84a'; c.beginPath(); c.arc(X(x), y - alto * 16, 8 + alto * 4, 0, 7); c.fill();
  }
}
var J = { id: 'tenis', emoji: '🎾', nombre: function() { return t('game_ten_t', 'Tenis versus'); }, arranca: arranca, llega: llega, monta: monta, desmonta: desmonta, para: para, sigue: sigue,
  marcador: function(g) { return g.fase === 'juego' || g.st.yo !== undefined ? t('game_you', 'Tú') + ' ' + (g.st.yo | 0) + ' – ' + (g.st.el | 0) + ' ' + g.oppName : ''; } };
export function openTenis(cid) { return abreDuelo(J, cid); }
export function tenisLlega(de, act) { dueloLlega(J, de, act); }
