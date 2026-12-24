/**
 * D-9 (dueño 24-12 21:06 UTC): el látigo de quien lo recibe es un TENTÁCULO (morado → azul → cian, con ventosas): entra por la derecha, se arma,
 * cruza la pantalla, truena en la punta (chispas) y ENTONCES se sacude la conversación. Muestra aprobada por él:
 * nexo-private diagnosticos/capturas/D-9_latigo_tentaculo_24-12. Es un lienzo encima que no recibe toques y se quita al acabar (1 s); uno a la vez.
 */
export var TRUENO_MS = 400, DURA_MS = 1000;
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
  x.clearRect(0, 0, w, h); x.save(); x.scale(z, z);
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
  var u = (t - TRUENO_MS / 1000) / .16;
  if (u > 0 && u < 1) { // chispas del trueno
    x.strokeStyle = 'rgba(190,255,255,' + (1 - u) + ')'; x.lineCap = 'round'; x.lineWidth = 4 * (1 - u) + 1;
    for (var j = 0; j < 10; j++) { var an = j * Math.PI / 5 + .2, r1 = 10 + u * 30, r2 = r1 + (j % 2 ? 16 : 28) * (1 - u * .4); x.beginPath(); x.moveTo(f[0] + Math.cos(an) * r1, f[1] + Math.sin(an) * r1); x.lineTo(f[0] + Math.cos(an) * r2, f[1] + Math.sin(an) * r2); x.stroke(); }
  }
  x.restore();
}
/** Saca el tentáculo; `trueno` se llama en el golpe (0,40 s). false si ya hay uno en pantalla. */
export function sacaTentaculo(trueno) {
  if (document.getElementById('nx-tentaculo')) return false;
  var c = document.createElement('canvas'), w = window.innerWidth || 360, h = window.innerHeight || 640, d = Math.min(window.devicePixelRatio || 1, 2), x = null, t0 = 0;
  c.id = 'nx-tentaculo'; c.setAttribute('aria-hidden', 'true'); c.width = Math.round(w * d); c.height = Math.round(h * d);
  c.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:9500;'; // encima del chat, debajo de una llamada
  document.body.appendChild(c);
  try { x = c.getContext('2d'); } catch (e) {}
  var cuadro = function(ts) {
    if (!c.isConnected) return;
    if (!t0) t0 = ts; var t = (ts - t0) / 1000; if (t * 1000 >= DURA_MS) return;
    try { x.setTransform(d, 0, 0, d, 0, 0); _dibuja(x, t, w, h); } catch (e) { x = null; return; }
    window.requestAnimationFrame(cuadro);
  };
  if (x) window.requestAnimationFrame(cuadro);
  setTimeout(function() { if (trueno) trueno(); }, TRUENO_MS);
  setTimeout(function() { c.remove(); }, DURA_MS); // también si la app se fue a segundo plano a mitad
  return true;
}
