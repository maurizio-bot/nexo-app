/**
 * firma_trazo.js — SEG-M2 parte 3 / SEG-N (dueño 22-12: «cuenta cómo la hace»): comparar firmas hechas con el dedo. Puro: ni pantalla, ni red, ni archivos.
 * Una firma = trazos [[x, y, ms], …] tal como los da la pantalla. Se compara el RECORRIDO en el tiempo (por dónde pasa, hacia dónde, a qué ritmo y dónde levanta
 * el dedo), no el dibujo final: copiar la forma despacio no basta. El umbral es de cada persona: sale de cuánto varían sus tres muestras.
 * LÍMITE: una firma se puede imitar. Suma a las demás pruebas; nunca basta sola (lo decide quien llama). Los números de aquí se ajustan midiendo en teléfonos.
 */
export var FIRMA_V = 1, FIRMA_N = 64, FIRMA_MUESTRAS = 3;
var PISO = 0.30, TECHO = 0.62, HOLGURA = 1.5, BANDA = 8, DUR_MAX = 1.9;

function _limpia(trazos) { // → puntos [x, y, t, levanta] con números de verdad y el tiempo hacia delante
  var ps = [], t0 = null, ult = -1;
  (Array.isArray(trazos) ? trazos : []).slice(0, 60).forEach(function(tr) {
    var ini = true;
    (Array.isArray(tr) ? tr : []).slice(0, 4000).forEach(function(p) {
      var x = Number(p && p[0]), y = Number(p && p[1]), t = Number(p && p[2]);
      if (!isFinite(x) || !isFinite(y) || !isFinite(t)) return;
      if (t0 === null) t0 = t; t -= t0; if (t <= ult) t = ult + 1; ult = t;
      ps.push([x, y, t, ini && ps.length ? 1 : 0]); ini = false;
    });
  });
  return ps;
}
/** Una firma lista para guardar o comparar: { v, d: duración ms, k: trazos, a: ancho/alto ×100, p: [x, y, …] ×1000, u: [dónde levanta] } | null si no es una firma (muy corta o muy simple) */
export function firmaMuestra(trazos) {
  var ps = _limpia(trazos); if (ps.length < 12) return null;
  var d = ps[ps.length - 1][2], largo = 0, giro = 0, ang = null, i, x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  ps.forEach(function(p) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); });
  var w = x1 - x0, h = y1 - y0, lado = Math.max(w, h); if (!(lado > 0)) return null;
  for (i = 1; i < ps.length; i++) if (!ps[i][3]) {
    var dx = ps[i][0] - ps[i - 1][0], dy = ps[i][1] - ps[i - 1][1], l = Math.hypot(dx, dy); largo += l;
    if (l > lado / 60) { var a = Math.atan2(dy, dx); if (ang !== null) { var g = Math.abs(a - ang); giro += Math.min(g, 2 * Math.PI - g); } ang = a; }
  }
  if (d < 350 || d > 30000 || largo < 1.2 * lado || giro < 3) return null; // una raya o un garabato de un toque no distingue a nadie
  // a puntos iguales EN EL TIEMPO: así el ritmo queda dentro de la forma
  var xs = [], ys = [], us = [], j = 0;
  for (i = 0; i < FIRMA_N; i++) {
    var t = d * i / (FIRMA_N - 1); while (j < ps.length - 2 && ps[j + 1][2] < t) j++;
    var p = ps[j], q = ps[j + 1], f = Math.max(0, Math.min(1, (t - p[2]) / (q[2] - p[2]))); xs.push(p[0] + (q[0] - p[0]) * f); ys.push(p[1] + (q[1] - p[1]) * f); us.push(q[3] ? 1 : 0);
  }
  var mx = xs.reduce(_s, 0) / FIRMA_N, my = ys.reduce(_s, 0) / FIRMA_N, r = Math.sqrt(xs.reduce(function(s, x, n) { return s + (x - mx) * (x - mx) + (ys[n] - my) * (ys[n] - my); }, 0) / FIRMA_N) || 1, out = [];
  for (i = 0; i < FIRMA_N; i++) out.push(Math.round(1000 * (xs[i] - mx) / r), Math.round(1000 * (ys[i] - my) / r));
  return { v: FIRMA_V, d: Math.round(d), k: ps.filter(function(z) { return z[3]; }).length + 1, a: Math.round(100 * w / Math.max(h, lado / 20)), p: out, u: us };
}
function _s(a, b) { return a + b; }
export function firmaVale(m) {
  return !!m && m.v === FIRMA_V && m.d >= 350 && m.d <= 30000 && m.k >= 1 && m.k <= 60 && m.a > 0 && Array.isArray(m.p) && m.p.length === 2 * FIRMA_N && Array.isArray(m.u) && m.u.length === FIRMA_N &&
    m.p.every(function(x) { return typeof x === 'number' && Math.abs(x) < 20000; });
}
function _rasgos(m) {
  var P = m.p, n = FIRMA_N, r = [], i, vs = [];
  for (i = 0; i < n; i++) { var a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), dx = (P[2 * b] - P[2 * a]) / 1000, dy = (P[2 * b + 1] - P[2 * a + 1]) / 1000, v = Math.hypot(dx, dy); vs.push(v); r.push([P[2 * i] / 1000, P[2 * i + 1] / 1000, dx / (v + 0.05), dy / (v + 0.05), v, m.u[i] ? 1 : 0]); }
  var mv = vs.reduce(_s, 0) / n || 1; r.forEach(function(x) { x[4] = x[4] / mv; });
  return r;
}
var PESO = [1, 1, 0.45, 0.45, 0.5, 0.4];
/** Distancia entre dos firmas: 0 = la misma; crece con la forma, el orden y el ritmo */
export function firmaDistancia(a, b) {
  var A = _rasgos(a), B = _rasgos(b), n = FIRMA_N, prev = new Float64Array(n + 1).fill(Infinity), i, j; prev[0] = 0;
  for (i = 1; i <= n; i++) {
    var cur = new Float64Array(n + 1).fill(Infinity);
    for (j = Math.max(1, i - BANDA); j <= Math.min(n, i + BANDA); j++) {
      var c = 0; for (var k = 0; k < 6; k++) { var z = A[i - 1][k] - B[j - 1][k]; c += PESO[k] * z * z; }
      c = Math.sqrt(c); cur[j] = Math.min(prev[j - 1] + c, prev[j] + c * 1.15, cur[j - 1] + c * 1.15);
    }
    prev = cur;
  }
  return prev[n] / n + 0.12 * Math.abs(Math.log(a.a / b.a)) + 0.05 * Math.min(3, Math.abs(a.k - b.k)) + 0.15 * Math.abs(Math.log(a.d / b.d));
}
/** Las tres muestras → { u: su umbral } | { err: 'simple' | 'distintas' } (no se parecen entre sí: hay que repetirlas) */
export function firmaPerfil(ms) {
  if (!Array.isArray(ms) || ms.length !== FIRMA_MUESTRAS || !ms.every(firmaVale)) return { err: 'simple' };
  var ds = [firmaDistancia(ms[0], ms[1]), firmaDistancia(ms[0], ms[2]), firmaDistancia(ms[1], ms[2])], max = Math.max.apply(null, ds);
  if (max > TECHO) return { err: 'distintas', ds: ds };
  return { u: Math.min(TECHO, Math.max(PISO, HOLGURA * ds.reduce(_s, 0) / 3)), ds: ds };
}
/** ¿Es la misma persona? → { ok, d, u } (d y u solo para medir: a quien firma se le dice sí o no) */
export function firmaCompara(ms, m) {
  var p = firmaPerfil(ms); if (p.err || !firmaVale(m)) return { ok: false };
  var ds = ms.map(function(x) { return firmaDistancia(x, m); }).sort(function(a, b) { return a - b; }), d = (ds[0] + ds[1]) / 2, dur = ms.map(function(x) { return x.d; }).sort(function(a, b) { return a - b; })[1];
  return { ok: d <= p.u && Math.max(m.d / dur, dur / m.d) <= DUR_MAX, d: d, u: p.u };
}
var TAM = 13 + 4 * FIRMA_N; // duración, trazos, proporción, puntos (enteros de 16 bits) y dónde levanta (un bit por punto)
/** Muestras → bytes, para guardarlas y mandarlas */
export function firmaEmpaca(ms) {
  var o = new Uint8Array(TAM * ms.length), v = new DataView(o.buffer);
  ms.forEach(function(m, n) {
    var b = n * TAM; v.setUint16(b, m.d); v.setUint8(b + 2, m.k); v.setUint16(b + 3, m.a);
    m.p.forEach(function(x, i) { v.setInt16(b + 5 + 2 * i, x); }); m.u.forEach(function(x, i) { if (x) o[b + 5 + 4 * FIRMA_N + (i >> 3)] |= 1 << (i & 7); });
  });
  return o;
}
/** Bytes → las n muestras | null */
export function firmaDesempaca(u8, n) {
  if (!u8 || u8.length !== TAM * n) return null; var v = new DataView(u8.buffer, u8.byteOffset, u8.length), ms = [];
  for (var j = 0; j < n; j++) {
    var b = j * TAM, m = { v: FIRMA_V, d: v.getUint16(b), k: v.getUint8(b + 2), a: v.getUint16(b + 3), p: [], u: [] }, i;
    for (i = 0; i < 2 * FIRMA_N; i++) m.p.push(v.getInt16(b + 5 + 2 * i));
    for (i = 0; i < FIRMA_N; i++) m.u.push((u8[b + 5 + 4 * FIRMA_N + (i >> 3)] >> (i & 7)) & 1);
    if (!firmaVale(m)) return null; ms.push(m);
  }
  return ms;
}
