/**
 * D-9 (dueño 24-12 21:06 UTC): el látigo de quien lo recibe es un TENTÁCULO (morado → azul → cian, con ventosas): entra por la derecha, se arma,
 * cruza la pantalla, pega con la punta (salpicón y burbujas de agua que suben y revientan) y ENTONCES se sacude la conversación. Es el del video
 * que aprobó («justo como me lo imaginé», nexo-private diagnosticos/capturas/D-9_latigo_burbujas_24-12): no rediseñar. Un lienzo encima que no
 * recibe toques y se quita al acabar (1,9 s); uno a la vez.
 */
export var TRUENO_MS = 400, DURA_MS = 1900, TENT_MS = 1000;
// [segundo, cuánto se aparta a la derecha, ángulo de la base, cuánto se enrosca la punta]
var KF = [[0, 300, 292, 225], [.26, 0, 284, 235], [.34, -6, 245, 130], [.40, -10, 216, 0], [.47, -10, 209, -38], [.62, 0, 226, 40], [1, 320, 285, 210]];
var suave = function(u) { return u * u * (3 - 2 * u); };
export function posturaEn(t) {
  for (var i = 1; i < KF.length; i++) if (t <= KF[i][0]) {
    var a = KF[i - 1], b = KF[i], u = Math.max(0, (t - a[0]) / (b[0] - a[0])); if (i !== 2 && i !== 3) u = suave(u); // el golpe, a velocidad pareja
    return [1, 2, 3].map(function(j) { return a[j] + (b[j] - a[j]) * u; });
  }
  return KF[KF.length - 1].slice(1);
}
// La muestra se dibujó a 393×851: se escala al ancho y entra a la misma altura de la pantalla
function _dibuja(x, t, w, h) {
  var N = 70, L = 440, z = w / 393, k = posturaEn(t), px = 425 + k[0], py = h / z * .693, P = [], i, p;
  x.save(); x.scale(z, z);
  var x0 = px, y0 = py;
  for (i = 0; i <= N; i++) { var s = i / N, a = (k[1] + k[2] * Math.pow(s, 1.35)) * Math.PI / 180; P.push([px, py, a, Math.pow(1 - s, .85) * 27 + 2.5]); px += Math.cos(a) * L / N; py += Math.sin(a) * L / N; }
  var f = P[N], g = x.createLinearGradient(x0, y0, f[0], f[1]); g.addColorStop(0, '#7a2cff'); g.addColorStop(.55, '#3b6bff'); g.addColorStop(1, '#00e0ff');
  x.save(); x.shadowColor = 'rgba(0,0,0,.65)'; x.shadowBlur = 22; x.shadowOffsetY = 9; x.beginPath();
  for (i = 0; i <= N; i++) { p = P[i]; x.lineTo(p[0] - Math.sin(p[2]) * p[3], p[1] + Math.cos(p[2]) * p[3]); }
  for (i = N; i >= 0; i--) { p = P[i]; x.lineTo(p[0] + Math.sin(p[2]) * p[3], p[1] - Math.cos(p[2]) * p[3]); }
  x.closePath(); x.fillStyle = g; x.fill(); x.restore();
  x.beginPath(); x.arc(f[0], f[1], 2.8, 0, 7); x.fillStyle = '#00e0ff'; x.fill();
  for (i = 6; i < N - 4; i += 5) { // ventosas
    p = P[i]; var r = p[3] * .27, X = p[0] - Math.sin(p[2]) * p[3] * .58, Y = p[1] + Math.cos(p[2]) * p[3] * .58;
    x.beginPath(); x.arc(X, Y, r, 0, 7); x.fillStyle = 'rgba(200,235,255,.85)'; x.fill();
    x.beginPath(); x.arc(X, Y, r * .5, 0, 7); x.fillStyle = 'rgba(60,60,190,.75)'; x.fill();
  }
  x.restore();
}
var azar = function(i, k) { var v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); }; // siempre las mismas burbujas
function _burbujas(x, t, w, h) {
  var q = t - TRUENO_MS / 1000; if (q < 0 || q > 1.5) return;
  var z = w / 393, k = posturaEn(.44), a = 425 + k[0], b = h / z * .693, i, j;
  for (i = 0; i < 70; i++) { var g0 = (k[1] + k[2] * Math.pow(i / 70, 1.35)) * Math.PI / 180; a += Math.cos(g0) * 440 / 70; b += Math.sin(g0) * 440 / 70; }
  var IX = Math.max(34, a), IY = b, an, d;
  x.save(); x.scale(z, z);
  if (q < .2) { // el salpicón
    var v = q / .2; x.strokeStyle = 'rgba(170,235,255,' + .8 * (1 - v) + ')'; x.lineWidth = 3 * (1 - v) + .6; x.beginPath(); x.ellipse(IX, IY, 8 + v * 46, 5 + v * 30, 0, 0, 7); x.stroke();
    for (j = 0; j < 12; j++) { an = -Math.PI * (.02 + .96 * azar(j, 9)); d = 14 + v * (46 + 40 * azar(j, 8)); x.beginPath(); x.arc(IX + Math.cos(an) * d, IY + Math.sin(an) * d + 60 * v * v, 2.6 * (1 - v) + .8, 0, 7); x.fillStyle = 'rgba(150,230,255,' + (1 - v) + ')'; x.fill(); }
  }
  for (j = 0; j < 26; j++) {
    var u = (q - azar(j, 1) * .12) / (.65 + .7 * azar(j, 2)); if (u <= 0 || u >= 1.12) continue;
    an = -Math.PI * azar(j, 3); d = (24 + 105 * azar(j, 4)) * (1 - Math.exp(-6 * u));
    var r = (4.5 + 14 * Math.pow(azar(j, 5), 1.6)) * Math.min(1, u * 7 + .25), X = IX + Math.cos(an) * d + Math.sin(q * 7 + j) * 4, Y = IY + Math.sin(an) * d * .55 - 95 * u * u * (.6 + azar(j, 6));
    if (u >= 1) { // revienta
      var e = (u - 1) / .12; x.strokeStyle = 'rgba(180,240,255,' + (1 - e) * .9 + ')'; x.lineWidth = 1.3;
      for (i = 0; i < 6; i++) { var c = i * Math.PI / 3 + j; x.beginPath(); x.moveTo(X + Math.cos(c) * (r + e * 3), Y + Math.sin(c) * (r + e * 3)); x.lineTo(X + Math.cos(c) * (r + 3 + e * 5), Y + Math.sin(c) * (r + 3 + e * 5)); x.stroke(); }
      continue;
    }
    var g = x.createRadialGradient(X - r * .3, Y - r * .35, r * .1, X, Y, r); g.addColorStop(0, 'rgba(220,250,255,.30)'); g.addColorStop(.65, 'rgba(70,170,255,.12)'); g.addColorStop(1, 'rgba(120,225,255,.55)');
    x.beginPath(); x.arc(X, Y, r, 0, 7); x.fillStyle = g; x.fill(); x.strokeStyle = 'rgba(170,238,255,.85)'; x.lineWidth = 1; x.stroke();
    x.beginPath(); x.ellipse(X - r * .36, Y - r * .42, r * .26, r * .15, -.7, 0, 7); x.fillStyle = 'rgba(255,255,255,.9)'; x.fill();
  }
  x.restore();
}
/** Saca el tentáculo; `trueno` se llama en el golpe (0,40 s). Con otro en pantalla (ráfaga), ese se va y empieza este. */
export function sacaTentaculo(trueno) {
  var viejo = document.getElementById('nx-tentaculo'); if (viejo) viejo.remove();
  var c = document.createElement('canvas'), w = window.innerWidth || 360, h = window.innerHeight || 640, d = Math.min(window.devicePixelRatio || 1, 2), x = null, t0 = 0;
  c.id = 'nx-tentaculo'; c.setAttribute('aria-hidden', 'true'); c.width = Math.round(w * d); c.height = Math.round(h * d);
  c.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:9500;'; // encima del chat, debajo de una llamada
  document.body.appendChild(c);
  try { x = c.getContext('2d'); } catch (e) {}
  var cuadro = function(ts) {
    if (!c.isConnected) return;
    if (!t0) t0 = ts; var t = (ts - t0) / 1000; if (t * 1000 >= DURA_MS) return;
    try { x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, w, h); if (t * 1000 <= TENT_MS) _dibuja(x, t, w, h); _burbujas(x, t, w, h); } catch (e) { x = null; return; }
    window.requestAnimationFrame(cuadro);
  };
  if (x) window.requestAnimationFrame(cuadro);
  setTimeout(function() { if (trueno) trueno(); }, TRUENO_MS);
  setTimeout(function() { c.remove(); }, DURA_MS); // también si la app se fue a segundo plano a mitad
  return true;
}
