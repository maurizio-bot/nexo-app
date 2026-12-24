/**
 * D-21: LABERINTO VERSUS (duelo.js). Cada uno corre en SU laberinto es un pulpito que come burbujas y huye de las medusas; con la perla las
 * aturde y las puede cazar, y cada medusa cazada se le aparece al rival. Gana el que aguanta más: quien pierde sus 3 vidas pierde. Como en el Tetris versus,
 * solo viajan los efectos:   fan   te mando una medusa;   over {s}   perdí, con mis puntos;   fin {s}   gané, con los míos.
 * Si los dos pierden a la vez, decide el puntaje. El resultado se apunta cuando llega la respuesta del otro.
 */
import { abreDuelo, dueloLlega, manda, acaba, enPantalla, pintaMarcador, lienzo } from './duelo.js';
import { haptic } from './haptics.js';
import { t } from './i18n.js';

// # roca · . burbuja · o perla · = casa de las medusas (ellas salen, yo no entro) · espacio = pasillo sin punto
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
var PASO = 165, PASO_F = 215, SUSTO = 6000, MAX_EXTRA = 3, EXTRA_MS = 15000, MAX_FAN = 200, COL = ['#ff7ab6', '#ffd166', '#9bf6c3', '#d0a2ff'];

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
  var ay = document.createElement('div'); ay.className = 'duelo-ayuda duelo-mando'; ay.textContent = t('game_lab_a', 'Desliza para moverte. Caza una medusa y le aparece a {n}').replace('{n}', g.oppName); campo.appendChild(ay);
  var hacia = function(dx, dy) { if (Math.max(Math.abs(dx), Math.abs(dy)) < 14) return false; s.G.y.q = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 0 : 2) : (dy > 0 ? 1 : 3); return true; };
  campo.style.touchAction = 'none';
  campo.ontouchstart = function(e) { var q = e.touches[0]; ini = [q.clientX, q.clientY]; };
  campo.ontouchmove = function(e) { e.preventDefault(); var q = e.touches[0]; if (ini && hacia(q.clientX - ini[0], q.clientY - ini[1])) ini = [q.clientX, q.clientY]; };
  var tecla = function(e) { var d = { ArrowRight: 0, ArrowDown: 1, ArrowLeft: 2, ArrowUp: 3 }[e.key]; if (d !== undefined) s.G.y.q = d; };
  window.addEventListener('keydown', tecla);
  (function cuadro(ts) { if (!vivo) return; if (antes && ts && !g.pausaEl && enPantalla(g)) pasa(g, ts - antes); antes = ts || 0; v.pinta(); window.requestAnimationFrame(cuadro); })();
  g.quita = function() { vivo = false; window.removeEventListener('keydown', tecla); campo.ontouchstart = campo.ontouchmove = null; };
}
function desmonta(g) { if (g.quita) { g.quita(); g.quita = null; } }
// Fondo del mar: yo soy el pulpito de Nexbeat; me persiguen medusas; se comen burbujas y la perla grande las deja aturdidas
function _dibuja(g, c, w, h) {
  var s = g.st, G = s.G, u = w / AN, x, y, tt = Date.now() / 1000;
  var mar = c.createLinearGradient(0, 0, 0, h); mar.addColorStop(0, '#06303d'); mar.addColorStop(1, '#03131f'); c.fillStyle = mar; c.fillRect(0, 0, w, h);
  c.lineCap = 'round'; c.lineJoin = 'round';
  // arrecife: rocas redondas unidas entre sí, no bloques
  var roca = function(gr, col) {
    c.strokeStyle = col; c.lineWidth = u * gr; c.beginPath();
    for (y = 0; y < AL; y++) for (x = 0; x < AN; x++) if (PLANO[y][x] === '#') {
      var cx = (x + .5) * u, cy = (y + .5) * u; c.moveTo(cx, cy); c.lineTo(cx + .01, cy);
      if (PLANO[y][x + 1] === '#') { c.moveTo(cx, cy); c.lineTo(cx + u, cy); }
      if (y + 1 < AL && PLANO[y + 1][x] === '#') { c.moveTo(cx, cy); c.lineTo(cx, cy + u); }
    }
    c.stroke();
  };
  roca(.66, '#2f8f83'); roca(.5, '#0f4f52');
  for (y = 0; y < AL; y++) for (x = 0; x < AN; x++) {
    var ce = G.celdas[y][x]; if (!ce) continue;
    var px = (x + .5) * u, py = (y + .5) * u + Math.sin(tt * 2 + x + y) * u * .05;
    if (ce === 2) { var pe = c.createRadialGradient(px - u * .1, py - u * .1, u * .04, px, py, u * .32); pe.addColorStop(0, '#fff'); pe.addColorStop(1, '#ff9ecb'); c.fillStyle = pe; c.beginPath(); c.arc(px, py, u * (.28 + .04 * Math.sin(tt * 4)), 0, 7); c.fill(); }
    else { c.strokeStyle = 'rgba(165,243,252,.85)'; c.lineWidth = 1.3; c.beginPath(); c.arc(px, py, u * .11, 0, 7); c.stroke(); }
  }
  var en = function(o) { var k = Math.min(1, Math.max(0, o.k)); return [(o.px + (o.x - o.px) * k + .5) * u, (o.py + (o.y - o.py) * k + .5) * u]; };
  // hilos que ondean: los de la medusa (finos) y los brazos del pulpito (gordos)
  var hilos = function(cx, cy, n, ancho, largo, gordo) {
    c.lineWidth = gordo;
    for (var i = 0; i < n; i++) { var hx = cx + (i / (n - 1) - .5) * ancho, on = Math.sin(tt * 7 + i * 1.7) * u * .09; c.beginPath(); c.moveTo(hx, cy); c.quadraticCurveTo(hx + on, cy + largo * .5, hx - on, cy + largo); c.stroke(); }
  };
  G.fan.forEach(function(f) {
    var q = en(f), r = u * .4, col = f.asusta ? (G.susto < 1600 && Math.floor(G.susto / 200) % 2 ? '#ffffff' : '#64748b') : COL[f.col], la = 1 + Math.sin(tt * 6 + f.col) * .08;
    c.strokeStyle = col; c.globalAlpha = .8; hilos(q[0], q[1], 5, r * 1.4, r * 1.05, 1.6); c.globalAlpha = .92;
    c.fillStyle = col; c.beginPath(); c.ellipse(q[0], q[1], r * la, r * .95, 0, Math.PI, 0); c.quadraticCurveTo(q[0], q[1] + r * .35, q[0] - r * la, q[1]); c.fill();
    c.globalAlpha = .45; c.fillStyle = '#fff'; c.beginPath(); c.ellipse(q[0] - r * .3, q[1] - r * .5, r * .26, r * .16, -.5, 0, 7); c.fill(); c.globalAlpha = 1;
  });
  var p = en(G.y), R = u * .4, gr = c.createLinearGradient(p[0] - R, p[1] - R, p[0] + R, p[1] + R); gr.addColorStop(0, '#00c8ff'); gr.addColorStop(1, '#a855f7');
  c.strokeStyle = gr; hilos(p[0], p[1] + R * .25, 4, R * 1.5, R * .85, u * .15);
  c.fillStyle = gr; c.beginPath(); c.ellipse(p[0], p[1] - R * .15, R * .95, R * .9, 0, 0, 7); c.fill();
  var d = G.y.d >= 0 ? DIR[G.y.d] : [0, 0];
  [-.36, .36].forEach(function(o) {
    c.fillStyle = '#fff'; c.beginPath(); c.arc(p[0] + o * R, p[1] - R * .2, R * .27, 0, 7); c.fill();
    c.fillStyle = '#0b1020'; c.beginPath(); c.arc(p[0] + o * R + d[0] * R * .1, p[1] - R * .2 + d[1] * R * .1, R * .14, 0, 7); c.fill();
  });
  if (s.yo) { c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; c.textAlign = 'center'; c.font = '600 18px sans-serif'; c.fillText(t('chat_ttt_lost', 'perdiste'), w / 2, h / 2); }
}
var J = { id: 'lab', suelto: true, emoji: '🐙', nombre: function() { return t('game_lab_t', 'Laberinto versus'); }, arranca: arranca, llega: llega, monta: monta, desmonta: desmonta,
  marcador: function(g) { var G = g.st.G; return G ? '♥'.repeat(Math.max(0, G.vidas)) + ' · ★ ' + G.puntos + ' · ↑' + g.st.mandados + ' ↓' + g.st.recibidos : ''; } };
export function openLaberinto(cid) { return abreDuelo(J, cid); }
export function laberintoLlega(de, act) { dueloLlega(J, de, act); }
try { if (typeof window !== 'undefined') window.__nexoLab = { pasa: pasa, plano: PLANO }; } catch (e) {} // pruebas
