/**
 * D-21: LABERINTO VERSUS (duelo.js). Cada uno corre en SU laberinto comiendo puntos y huyendo de los fantasmas; con la pastilla grande se los puede
 * comer, y cada fantasma comido se le aparece al rival. Gana el que aguanta más: quien pierde sus 3 vidas pierde. Como en el Tetris versus,
 * solo viajan los efectos:   fan   te mando un fantasma;   over {s}   perdí, con mis puntos;   fin {s}   gané, con los míos.
 * Si los dos pierden a la vez, decide el puntaje. El resultado se apunta cuando llega la respuesta del otro.
 */
import { abreDuelo, muestra, dueloLlega, manda, acaba, enPantalla, pintaMarcador, lienzo } from './duelo.js';
import { haptic } from './haptics.js';
import { t } from './i18n.js';

// # pared · . punto · o pastilla · = casa de los fantasmas (ellos salen, yo no entro) · espacio = pasillo sin punto
export var PLANO = [
  '###############',
  '#o.....#.....o#',
  '#.##.#.#.#.##.#',
  '#.#..#...#..#.#',
  '#...##.#.##...#',
  '###....#....###',
  '#...##   ##...#',
  '#.#.##===##.#.#',
  '#.#.##===##.#.#',
  '#...#######...#',
  '###.........###',
  '#...##.#.##...#',
  '#.#....#....#.#',
  '#.##.#.#.#.##.#',
  '#o...#...#...o#',
  '#.##.......##.#',
  '###############',
];
var AN = PLANO[0].length, AL = PLANO.length, DIR = [[1, 0], [0, 1], [-1, 0], [0, -1]], CASA = [7, 7], SALIDA = [7, 10];
var PASO = 165, PASO_F = 215, SUSTO = 6000, MAX_EXTRA = 3, EXTRA_MS = 15000, MAX_FAN = 200, COL = ['#ff4d6d', '#ffb703', '#4cc9f0', '#c77dff'];

export function nuevoLab(azar) {
  var G = { azar: azar || Math.random, puntos: 0, vidas: 3, ronda: 1, susto: 0, y: null, fan: [], quedan: 0, celdas: null, sale: 0, muerto: false };
  _llena(G); _coloca(G); return G;
}
function _llena(G) { G.quedan = 0; G.celdas = PLANO.map(function(f) { return f.split('').map(function(c) { if (c === '.' || c === 'o') G.quedan++; return c === '.' ? 1 : c === 'o' ? 2 : 0; }); }); }
function _coloca(G) {
  var ex = G.fan.filter(function(f) { return f.hasta; }).length;
  G.y = { x: SALIDA[0], y: SALIDA[1], px: SALIDA[0], py: SALIDA[1], d: -1, q: -1, k: 0 }; G.susto = 0; G.fan = [];
  for (var i = 0; i < 3; i++) _pon(G, i, 800 + i * 2500, 0);
  for (var j = 0; j < ex; j++) _pon(G, 3, 1500 + j * 1000, EXTRA_MS);
}
function _pon(G, col, sale, hasta) { G.fan.push({ x: 6 + (col % 3), y: CASA[1], px: 6 + (col % 3), py: CASA[1], d: 3, k: 0, col: col, sale: sale, hasta: hasta, asusta: false }); }
export function extraLab(G) { if (G.muerto || G.fan.filter(function(f) { return f.hasta; }).length >= MAX_EXTRA) return false; _pon(G, 3, 600, EXTRA_MS); return true; }
function _pasa(x, y, fantasma) { var c = (PLANO[y] || '')[x]; return c !== undefined && c !== '#' && (fantasma || c !== '='); }

/** Avanza ms. Devuelve lo que pasó: { comidos, murio, ronda }. */
export function avanzaLab(G, ms) {
  var r = { comidos: 0, murio: false, ronda: false };
  for (var q = Math.min(ms, 400); q > 0 && !G.muerto; q -= 20) _tic(G, Math.min(20, q), r);
  return r;
}
function _tic(G, ms, r) {
  var y = G.y, vel = Math.max(0.6, 1 - (G.ronda - 1) * 0.07);
  G.susto = Math.max(0, G.susto - ms); if (!G.susto) G.fan.forEach(function(f) { f.asusta = false; });
  y.k += ms / PASO;
  if (y.k >= 1 || y.d < 0) {
    if (y.k >= 1) { y.k -= 1; } y.px = y.x; y.py = y.y;
    if (y.q >= 0 && _pasa(y.x + DIR[y.q][0], y.y + DIR[y.q][1])) y.d = y.q;
    if (y.d >= 0 && _pasa(y.x + DIR[y.d][0], y.y + DIR[y.d][1])) { y.x += DIR[y.d][0]; y.y += DIR[y.d][1]; } else { y.d = -1; y.k = 0; }
    var c = G.celdas[y.y][y.x];
    if (c) {
      G.celdas[y.y][y.x] = 0; G.quedan--; G.puntos += c === 2 ? 50 : 10;
      if (c === 2) { G.susto = SUSTO; G.fan.forEach(function(f) { if (f.sale <= 0) { f.asusta = true; f.d = (f.d + 2) % 4; } }); }
      if (!G.quedan) { G.ronda++; G.puntos += 500; r.ronda = true; _llena(G); _coloca(G); return; }
    }
  }
  for (var i = G.fan.length - 1; i >= 0; i--) {
    var f = G.fan[i];
    if (f.sale > 0) { f.sale -= ms; continue; }
    if (f.hasta) { f.hasta -= ms; if (f.hasta <= 0) { G.fan.splice(i, 1); continue; } }
    f.k += ms / (PASO_F * vel * (f.asusta ? 1.6 : 1));
    if (f.k >= 1) { f.k -= 1; f.px = f.x; f.py = f.y; _rumbo(G, f); f.x += DIR[f.d][0]; f.y += DIR[f.d][1]; }
    var dx = (f.px + (f.x - f.px) * f.k) - (y.px + (y.x - y.px) * Math.min(1, y.k)), dy = (f.py + (f.y - f.py) * f.k) - (y.py + (y.y - y.py) * Math.min(1, y.k));
    if (dx * dx + dy * dy > 0.42) continue;
    if (f.asusta) { r.comidos++; G.puntos += 200; if (f.hasta) G.fan.splice(i, 1); else { f.x = f.px = CASA[0]; f.y = f.py = CASA[1]; f.k = 0; f.sale = 3000; f.asusta = false; f.d = 3; } continue; }
    G.vidas--; r.murio = true;
    if (G.vidas <= 0) G.muerto = true; else _coloca(G);
    return;
  }
}
// En cada cruce: casi siempre hacia mí (asustado, al revés), a veces al azar; nunca media vuelta si hay otra salida
function _rumbo(G, f) {
  var en = PLANO[f.y][f.x] === '=', op = [0, 1, 2, 3].filter(function(d) { var x = f.x + DIR[d][0], y = f.y + DIR[d][1]; return _pasa(x, y, en) && d !== (f.d + 2) % 4; });
  if (!op.length) { f.d = (f.d + 2) % 4; return; }
  if (en) { f.d = op.indexOf(3) >= 0 ? 3 : op[0]; return; }
  if (G.azar() < (f.col === 0 ? 0.1 : 0.35)) { f.d = op[Math.floor(G.azar() * op.length)]; return; }
  var dist = function(d) { return Math.abs(f.x + DIR[d][0] - G.y.x) + Math.abs(f.y + DIR[d][1] - G.y.y); };
  op.sort(function(a, b) { return f.asusta ? dist(b) - dist(a) : dist(a) - dist(b); }); f.d = op[0];
}

// ---------- El duelo ----------
function arranca(g) { g.st = { G: nuevoLab(), mandados: 0, recibidos: 0, yo: false }; }
var puntos = function(v) { return typeof v === 'number' && isFinite(v) && v >= 0 && v <= 10000000 ? Math.floor(v) : 0; };
function pasa(g, ms) {
  var s = g.st; if (g.fase !== 'juego' || s.yo) return;
  var r = avanzaLab(s.G, ms), n = r.comidos + (r.ronda ? 2 : 0);
  if (r.murio) haptic('reject'); else if (n) haptic('confirm');
  for (var i = 0; i < n; i++) { s.mandados++; manda(g, { e: 'fan' }); }
  if (s.G.muerto) { s.yo = true; manda(g, { e: 'over', s: s.G.puntos }); }
  if (n || r.murio || s.vio !== s.G.puntos) { s.vio = s.G.puntos; pintaMarcador(g); }
}
function llega(g, ev) {
  var s = g.st; if (g.fase !== 'juego') return;
  if (ev.e === 'fan') { if (++s.recibidos <= MAX_FAN) { extraLab(s.G); pintaMarcador(g); } return; }
  if (ev.e === 'over') {
    var su = puntos(ev.s), mi = s.G.puntos;
    if (s.yo) acaba(g, mi === su ? null : mi > su, mi, su); // los dos a la vez
    else { manda(g, { e: 'fin', s: mi }); acaba(g, true, mi, su); }
  } else if (ev.e === 'fin' && s.yo) acaba(g, false, s.G.puntos, puntos(ev.s));
}
function monta(g, campo) {
  var s = g.st, v = lienzo(campo, AL / AN, function(c, w, h) { _dibuja(g, c, w, h); }), vivo = true, antes = 0, ini = null;
  var ay = document.createElement('div'); ay.className = 'duelo-ayuda'; ay.textContent = t('game_lab_a', 'Desliza para moverte. Cómete un fantasma y le aparece a {n}').replace('{n}', g.oppName); campo.appendChild(ay);
  var hacia = function(dx, dy) { if (Math.max(Math.abs(dx), Math.abs(dy)) < 14) return false; s.G.y.q = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 0 : 2) : (dy > 0 ? 1 : 3); return true; };
  campo.style.touchAction = 'none';
  campo.ontouchstart = function(e) { var q = e.touches[0]; ini = [q.clientX, q.clientY]; };
  campo.ontouchmove = function(e) { e.preventDefault(); var q = e.touches[0]; if (ini && hacia(q.clientX - ini[0], q.clientY - ini[1])) ini = [q.clientX, q.clientY]; };
  var tecla = function(e) { var d = { ArrowRight: 0, ArrowDown: 1, ArrowLeft: 2, ArrowUp: 3 }[e.key]; if (d !== undefined) s.G.y.q = d; };
  window.addEventListener('keydown', tecla);
  (function cuadro(ts) { if (!vivo) return; if (antes && ts && enPantalla(g)) pasa(g, ts - antes); antes = ts || 0; v.pinta(); window.requestAnimationFrame(cuadro); })();
  g.quita = function() { vivo = false; window.removeEventListener('keydown', tecla); campo.ontouchstart = campo.ontouchmove = null; };
}
function desmonta(g) { if (g.quita) { g.quita(); g.quita = null; } }
function _dibuja(g, c, w, h) {
  var s = g.st, G = s.G, u = w / AN, x, y;
  c.fillStyle = '#070b18'; c.fillRect(0, 0, w, h);
  for (y = 0; y < AL; y++) for (x = 0; x < AN; x++) {
    var m = PLANO[y][x];
    if (m === '#') { c.fillStyle = '#17306b'; c.fillRect(x * u + 1, y * u + 1, u - 2, u - 2); }
    else if (m === '=') { c.fillStyle = 'rgba(168,85,247,.18)'; c.fillRect(x * u, y * u, u, u); }
    if (G.celdas[y][x]) { c.fillStyle = G.celdas[y][x] === 2 ? '#fbbf24' : '#e2e8f0'; c.beginPath(); c.arc((x + .5) * u, (y + .5) * u, G.celdas[y][x] === 2 ? u * .3 : u * .1, 0, 7); c.fill(); }
  }
  var en = function(o) { var k = Math.min(1, Math.max(0, o.k)); return [(o.px + (o.x - o.px) * k + .5) * u, (o.py + (o.y - o.py) * k + .5) * u]; };
  G.fan.forEach(function(f) {
    var q = en(f), r = u * .42; c.fillStyle = f.asusta ? (G.susto < 1600 && Math.floor(G.susto / 200) % 2 ? '#fff' : '#3b5bff') : COL[f.col];
    c.beginPath(); c.arc(q[0], q[1], r, Math.PI, 0); c.lineTo(q[0] + r, q[1] + r); c.lineTo(q[0] + r / 2, q[1] + r * .7); c.lineTo(q[0], q[1] + r); c.lineTo(q[0] - r / 2, q[1] + r * .7); c.lineTo(q[0] - r, q[1] + r); c.fill();
    c.fillStyle = '#fff'; [-.38, .38].forEach(function(o) { c.beginPath(); c.arc(q[0] + o * r, q[1] - r * .1, r * .24, 0, 7); c.fill(); });
  });
  // yo: un círculo con el degradado de Nexbeat y dos ojos hacia donde voy
  var p = en(G.y), R = u * .44, gr = c.createLinearGradient(p[0] - R, p[1] - R, p[0] + R, p[1] + R); gr.addColorStop(0, '#00c8ff'); gr.addColorStop(1, '#a855f7');
  c.fillStyle = gr; c.beginPath(); c.arc(p[0], p[1], R, 0, 7); c.fill();
  var d = G.y.d >= 0 ? DIR[G.y.d] : [0, 0]; c.fillStyle = '#fff';
  [-.32, .32].forEach(function(o) { c.beginPath(); c.arc(p[0] + o * R + d[0] * R * .25, p[1] - R * .1 + d[1] * R * .25, R * .2, 0, 7); c.fill(); });
  if (s.yo) { c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; c.textAlign = 'center'; c.font = '600 18px sans-serif'; c.fillText(t('chat_ttt_lost', 'perdiste'), w / 2, h / 2); }
}
var J = { id: 'lab', emoji: '👻', nombre: function() { return t('game_lab_t', 'Laberinto versus'); }, arranca: arranca, llega: llega, monta: monta, desmonta: desmonta,
  marcador: function(g) { var G = g.st.G; return G ? '♥'.repeat(Math.max(0, G.vidas)) + ' · ★ ' + G.puntos + ' · 👻 ' + g.st.mandados + '/' + g.st.recibidos : ''; } };
export function openLaberinto(cid) { return muestra(abreDuelo(J, cid)); }
export function laberintoLlega(de, act) { dueloLlega(J, de, act); }
try { if (typeof window !== 'undefined') window.__nexoLab = { pasa: pasa, plano: PLANO }; } catch (e) {} // pruebas
