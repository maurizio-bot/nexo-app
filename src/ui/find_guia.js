/**
 * F-250 (dueño 28-12, prueba real: «demasiado variable y llega a contradecirse… confunde»): «Buscar a…» sale de UN SOLO CÁLCULO. Cada
 * segundo entra lo que se sabe (metros por UWB, los dos GPS, la señal de Bluetooth, la brújula, si vas caminando: quieto nunca se dice «te acercas») y sale una cosa: color,
 * distancia, dirección con su margen de error y LA frase. La pantalla (find_ui.js) solo pinta lo que sale de aquí.
 *
 * Lo que da cada fuente (margen de la dirección, en grados a cada lado; con más de SI_DEG no hay flecha):
 *  - UWB: metros reales (decenas de centímetros) y, si el chip da ángulo, unos 10°; se sostiene unos segundos con la brújula.
 *  - GPS + brújula: el error de los dos GPS visto a esa distancia, más unos 15° de brújula. A 100 m con 10 m de error, unos 20°; a menos de
 *    unos 20 m no sirve. Sin brújula no hay flecha: se dice el rumbo (norte, sur…).
 *  - Señal al GIRAR: el cuerpo tapa la señal del que queda detrás; con una vuelta casi entera se ve de qué lado llega más fuerte. Unos 35°.
 *  - Señal al CAMINAR derecho: si sube, está hacia delante; si baja, hacia atrás. Unos 45°.
 *  - La señal sola nunca da metros: solo cerca, intermedio, juntos.
 * La señal fuerte acota la distancia (de lejos no se oye fuerte): si el GPS dice más de lo que la señal permite, el GPS no cuenta. Al revés
 * no: una señal floja puede ser un cuerpo en medio.
 * Puro (sin pantalla, sin reloj propio): tests/sim/conciertoguia.js.
 */
import { distM, bearingDeg, distShow } from './find_near.js';

var SI_DEG = 45, NO_DEG = 55;             // la flecha aparece con este margen o menos, y se va al pasar del segundo
var GIRO_MS = 25000, MOV_MS = 14000;      // lo que se mira hacia atrás: para la vuelta y para saber si te acercas
var LLEGA = [400, 120, 40, 15];          // a cuántos metros, como mucho, se oye con cada nivel de señal
var RANGO = { grey: 0, red: 1, yellow: 2, green: 3, blue: 4 };

function _rel(d) { return ((d % 360) + 540) % 360 - 180; }   // −180…180
function _gr(r) { return r * 180 / Math.PI; }

export function guiaNueva() { return { h: [], um: [], mov: 0, col: 'grey', m: null, pal: '', de: '', flecha: false, uwb: null, giro: null, rel: null, abs: null, junto: false, lejos: false, gd: null, camina: 0, probada: false }; }
/** La brújula: hacia dónde apunta el teléfono (varias por segundo; se guarda una cada 200 ms). */
export function guiaRumbo(G, h, now) {
  var u = G.h[G.h.length - 1];
  if (u && now - u.t < 200) { u.h = h; return; }
  G.h.push({ t: now, h: h });
  while (now - G.h[0].t > GIRO_MS + 5000) G.h.shift();
}
function _rumboEn(G, t) {
  var a = G.h, i = a.length - 1;
  while (i > 0 && a[i].t > t) i--;
  var x = a[i], y = a[i + 1];
  if (y && Math.abs(y.t - t) < Math.abs(x.t - t)) x = y;
  return x && Math.abs(x.t - t) <= 700 ? x.h : null;
}
// Cuánto se ha girado el teléfono en ese rato: el arco que cubre (0…360) y el hueco mayor sin mirar
function _arco(hs) {
  if (hs.length < 2) return 0;
  var s = hs.slice().sort(function(a, b) { return a - b; }), hueco = 360 - s[s.length - 1] + s[0];
  for (var i = 1; i < s.length; i++) hueco = Math.max(hueco, s[i] - s[i - 1]);
  return 360 - hueco;
}
// El ruido de la señal viene a rachas (una muestra se parece a la anterior): cuánto más ancho es el margen por eso
function _rachas(e) {
  var a = 0, b = 0;
  for (var i = 0; i < e.length; i++) { b += e[i] * e[i]; if (i) a += e[i] * e[i - 1]; }
  var q = Math.max(0.25, Math.min(0.8, b ? a / b + 0.1 : 0));
  return Math.sqrt((1 + q) / (1 - q));
}
// La vuelta: la señal contra el rumbo (r = a + b·cos + c·sen). null: aún no se ha dado; {no}: se dio y no se distingue
function _giro(p) {
  if (p.length < 10 || _arco(p.map(function(x) { return x.h; })) < 260) return null;
  var A = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], n = p.length;
  p.forEach(function(x) { var f = [1, Math.cos(x.h / 180 * Math.PI), Math.sin(x.h / 180 * Math.PI)]; for (var i = 0; i < 3; i++) { for (var j = 0; j < 3; j++) A[i][j] += f[i] * f[j]; A[i][3] += f[i] * x.r; } });
  for (var i = 0; i < 3; i++) {
    if (Math.abs(A[i][i]) < 0.5) return { no: true };
    for (var k = 0; k < 3; k++) if (k !== i) { var q = A[k][i] / A[i][i]; for (var j = i; j < 4; j++) A[k][j] -= q * A[i][j]; }
  }
  var a = A[0][3] / A[0][0], b = A[1][3] / A[1][1], c = A[2][3] / A[2][2], amp = Math.hypot(b, c), se = 0, res = [];
  p.forEach(function(x) { var d = x.r - a - b * Math.cos(x.h / 180 * Math.PI) - c * Math.sin(x.h / 180 * Math.PI); se += d * d; res.push(d); });
  se = Math.sqrt(Math.max(1, se / (n - 3)) * 2 / n) * _rachas(res);
  if (amp < 4 || amp / se < 3.2) return { no: true };
  return { abs: (_gr(Math.atan2(c, b)) + 360) % 360, sig: Math.hypot(30, _gr(se / amp)) };
}
// ¿Sube o baja la señal? La recta de los últimos 12 s: cuántos dB cambia y cuántas veces pasa de su propio ruido
function _recta(p) {
  var n = p.length;
  if (n < 7 || p[n - 1].t - p[0].t < 6000) return { d: 0, k: 0 };
  var mt = 0, mr = 0, tt = 0, tr = 0, e = 0, res = [];
  p.forEach(function(x) { mt += x.t / n; mr += x.r / n; });
  p.forEach(function(x) { tt += (x.t - mt) * (x.t - mt); tr += (x.t - mt) * (x.r - mr); });
  var v = tr / tt;
  p.forEach(function(x) { var d = x.r - mr - v * (x.t - mt); e += d * d; res.push(d); });
  return { d: v * (p[n - 1].t - p[0].t), k: Math.abs(v) / Math.sqrt(Math.max(1, e / (n - 2)) / tt) / _rachas(res) };
}
function _movSenal(G, p) {
  var r = _recta(p), s = r.d > 0 ? 1 : -1;
  if (Math.abs(r.d) >= 6 && r.k >= 2.8) return s;
  return G.mov && s === G.mov && Math.abs(r.d) >= 3 ? G.mov : 0;
}
// Por los metros: lo de ahora contra lo de hace 2 a 6 s, con un metro de por medio para decirlo y medio para dejar de decirlo
function _movMetros(G, m, now) {
  G.um = G.um.filter(function(x) { return now - x.t <= 6000; });
  var old = G.um.filter(function(x) { return now - x.t >= 2000; })[0];
  G.um.push({ t: now, m: m });
  if (!old) return 0;
  var d = old.m - m, s = d > 0 ? 1 : -1;
  return Math.abs(d) >= 1 || (s === G.mov && Math.abs(d) >= 0.5) ? s : 0;
}
function _colMetros(m, antes) { return m <= (antes === 'blue' ? 4 : 3) ? 'blue' : m <= (antes === 'blue' || antes === 'green' ? 12 : 10) ? 'green' : 'yellow'; }
// La palabra de la dirección: cinco trozos por lado; la que ya está dicha aguanta 8° más
var TROZOS = [['frente', 0, 20], ['frente_der', 20, 45], ['derecha', 45, 135], ['detras', 135, 180]];
function _palabra(rel, antes) {
  var a = Math.abs(rel), lado = rel < 0 ? 1 : 0, izq = { frente_der: 'frente_izq', derecha: 'izquierda' }, sale = 'detras';
  for (var i = 0; i < 4; i++) {
    var t = TROZOS[i], n = lado && izq[t[0]] || t[0];
    if (n === antes && a > t[1] - 8 && a <= t[2] + 8) return n;
    if (a >= t[1] && a < t[2]) sale = n;
  }
  return sale;
}
// Lo de abajo, que nunca desmiente a la flecha: no se dice «te acercas» con la flecha hacia atrás ni «te alejas» con ella al frente
function _chica(G) {
  if (G.mov && G.col !== 'blue' && (G.rel === null || (G.mov > 0 ? Math.abs(G.rel) <= 100 : Math.abs(G.rel) >= 80))) return G.mov > 0 ? 'acercas' : 'alejas';
  return G.flecha ? (G.abs === null ? 'nada' : 'gira') : 'nada';
}
/** Entre paso y paso, al girar el teléfono: la flecha y la palabra giran juntas. { dir, frase, chica } o null si no hay flecha. */
export function guiaGira(G, h) {
  if (!G.flecha || G.abs === null) return null;
  G.rel = _rel(G.abs - h); G.pal = _palabra(G.rel, G.pal);
  return { dir: G.rel, frase: G.pal, chica: _chica(G) };
}

/**
 * Un paso. e: { now, s: nearInfo, p: sus muestras [{t, r}], u: uwbNow o null, me, su: mi ubicación y la suya, h: rumbo o null, anda }.
 * Sale { col, sube, m (metros enteros o null), gps ({txt, rumbo, edad} o null), dir (grados a la derecha, o null), de, sig, frase, mov }.
 * frase: frente · frente_der · frente_izq · derecha · izquierda · detras (con flecha) · juntos · vuelta · camina · gps (rumbo sin brújula) ·
 * espera (falta una ubicación) · nada (no se oye y no hay más). chica, lo que la acompaña: acercas · alejas · gira · nada
 */
export function guiaPaso(G, e) {
  var now = e.now, hay = e.s.level >= 0, h = typeof e.h === 'number' ? e.h : null, antes = G.col;
  var p = hay ? e.p.map(function(x) { return { t: x.t, r: x.r, h: _rumboEn(G, x.t) }; }) : [];
  var fr = p.filter(function(x) { return now - x.t <= MOV_MS; });
  var arco = _arco(G.h.filter(function(x) { return now - x.t <= MOV_MS; }).map(function(x) { return x.h; }));
  if (e.anda) { G.camina++; if (G.camina >= 5) G.probada = false; } else G.camina = 0;

  // ── distancia ──
  var gps = null;
  if (e.me && e.su) {
    // sin noticias suyas pudo moverse (0,7 m por segundo); si sigue mandando la misma, es que está quieto y no crece
    var edad = now - e.su.ts, err = Math.hypot(e.me.ac || 0, e.su.ac || 0) + Math.max(0, now - (e.su.at || e.su.ts) - 15000) / 1000 * 0.7, d = distM(e.me, e.su);
    if (G.gd === null || Math.abs(d - G.gd) > Math.max(4, d * 0.06)) G.gd = d; // el número no baila
    G.junto = d <= Math.max(10, err) * (G.junto ? 1.3 : 1);
    G.lejos = hay && d - err > LLEGA[e.s.level] * (G.lejos ? 1 : 1.3);
    gps = { junto: G.junto, txt: distShow(Math.max(G.gd, 5), 0, 0).txt || '10 m', rumbo: bearingDeg(e.me, e.su), edad: edad, sig: Math.hypot(15, _gr(Math.atan2(Math.max(5, err), d))) };
    if (hay && (G.junto || G.lejos)) gps = null;
  }
  if (e.u) { if (G.m === null || Math.abs(e.u.m - G.m) > 0.7) G.m = Math.max(1, Math.round(e.u.m)); G.col = _colMetros(e.u.m, G.col); }
  else { G.m = null; G.col = hay ? (e.s.level >= 3 ? 'blue' : e.s.level === 2 ? 'green' : 'yellow') : gps ? (gps.junto ? 'yellow' : 'red') : e.su ? 'red' : 'grey'; }

  // ── ¿te acercas? Al girar, el cuerpo tapa y destapa: eso no es acercarse ──
  G.mov = e.u ? _movMetros(G, e.u.m, now) : hay && arco < 60 && e.anda ? _movSenal(G, fr) : 0;
  if (!e.u) G.um = [];

  // ── dirección: la fuente con menos margen; la que ya manda solo se cambia por una claramente mejor ──
  if (e.u && typeof e.u.az === 'number') {
    var az = e.u.az;
    if (G.rel !== null && G.de === 'uwb') { var s = _rel(az - G.rel); if (Math.abs(s) <= 15) az = _rel(G.rel + 0.4 * s); }
    G.uwb = { rel: az, abs: h === null ? null : h + az, sig: 10, at: now, crece: 6 };
  } else if (G.uwb && (G.uwb.abs === null || h === null)) G.uwb = null;
  if (!hay) G.giro = null;
  else if (h !== null) {
    var g = _giro(p.filter(function(x) { return x.h !== null && now - x.t <= GIRO_MS; }));
    if (g && g.no) { if (!G.giro) G.probada = true; } else if (g) { G.giro = { abs: g.abs, sig: g.sig, at: now, crece: 0.3 }; G.probada = false; }
    else if (G.mov && G.camina >= 6 && arco < 40) G.giro = { abs: h + (G.mov > 0 ? 0 : 180), sig: 45, at: now, crece: 0.5 };
  }
  var c = [];
  [['uwb', G.uwb], ['bt', G.giro]].forEach(function(x) {
    var o = x[1]; if (!o || (o.abs === null ? o.at !== now : h === null)) return;
    c.push({ de: x[0], rel: o.at === now && o.rel !== undefined ? o.rel : _rel(o.abs - h), sig: o.sig + o.crece * (now - o.at) / 1000 * (e.anda ? 3 : 1) });
  });
  if (gps && !gps.junto && h !== null) c.push({ de: 'gps', rel: _rel(gps.rumbo - h), sig: gps.sig });
  c.sort(function(a, b) { return a.sig - b.sig; });
  var x = c[0], ya = c.filter(function(o) { return o.de === G.de; })[0];
  if (x && ya && ya !== x && x.sig > ya.sig * 0.7) x = ya;
  G.flecha = !!x && x.sig <= (G.flecha && G.de === x.de ? NO_DEG : SI_DEG);
  G.de = G.flecha ? x.de : ''; G.rel = G.flecha ? x.rel : null;
  G.abs = G.flecha && h !== null ? h + x.rel : null;

  // ── la frase ──
  G.pal = G.flecha ? _palabra(G.rel, G.pal) : '';
  var f = G.flecha ? G.pal
    : G.col === 'blue' ? 'juntos'
    : hay || e.u ? (h === null || G.probada ? 'camina' : 'vuelta')
    : gps ? (gps.junto ? 'camina' : 'gps') : e.su ? 'espera' : 'nada';
  return { col: G.col, sube: RANGO[G.col] > RANGO[antes] && RANGO[antes] > 0, m: G.m, gps: gps, dir: G.rel, de: G.de, sig: G.flecha ? x.sig : null, frase: f, chica: _chica(G), mov: G.mov };
}
