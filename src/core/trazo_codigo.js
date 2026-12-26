// D-11 (chats ocultos): el dibujo con el que se abren, reducido a un código EXACTO para guardar solo su resumen con sal (Argon2id), nunca el trazo.
// El código es el lugar donde se dibuja y, de cada trazo, sus tramos rectos en 8 direcciones: no depende del tamaño, del sitio exacto, de la prisa
// ni del temblor. Un arco suave se vuelve tramos; por eso al ponerlo se pide dos veces y las dos tienen que dar lo mismo.
// Puro: sin pantalla, sin reloj y sin azar. Puntos: [{ x, y }] en píxeles, un arreglo por trazo.
export var TRAZO_MIN_TRAMOS = 3;      // menos que esto se hace sin querer (un toque, un deslizar, una esquina)
var DOBLA = 0.16;                     // lo que se separa de la recta para ser una esquina, sobre el tamaño del dibujo
var CORTO = 0.16;                     // un tramo más corto que esto es temblor

function _dist(p, a, b) { // de p al segmento a-b
  var dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}
function _esquinas(ps, tol) { // Douglas-Peucker, sin recursión (un trazo largo no agota la pila)
  var deja = new Array(ps.length).fill(false), pila = [[0, ps.length - 1]]; deja[0] = deja[ps.length - 1] = true;
  while (pila.length) {
    var par = pila.pop(), m = 0, k = -1;
    for (var i = par[0] + 1; i < par[1]; i++) { var d = _dist(ps[i], ps[par[0]], ps[par[1]]); if (d > m) { m = d; k = i; } }
    if (k > 0 && m > tol) { deja[k] = true; pila.push([par[0], k], [k, par[1]]); }
  }
  return ps.filter(function(_, i) { return deja[i]; });
}
function _valido(p) { return !!p && Number.isFinite(p.x) && Number.isFinite(p.y); }

/** El código del dibujo hecho en `lugar`, o '' si es demasiado simple para servir. */
export function trazoCodigo(lugar, trazos) {
  var ts = (Array.isArray(trazos) ? trazos : []).map(function(t) { return (Array.isArray(t) ? t : []).filter(_valido); }).filter(function(t) { return t.length > 1; });
  if (!lugar || !ts.length) return '';
  var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  ts.forEach(function(t) { t.forEach(function(p) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }); });
  var w = x1 - x0, h = y1 - y0, tam = Math.max(Math.sqrt(w * h), 0.4 * Math.max(w, h)); if (!(tam > 0)) return ''; // un zigzag ancho y bajo también tiene esquinas
  var n = 0, partes = ts.map(function(t) {
    var e = _esquinas(t, tam * DOBLA), s = '';
    for (var i = 1; i < e.length; i++) {
      var dx = e[i].x - e[i - 1].x, dy = e[i].y - e[i - 1].y; if (Math.hypot(dx, dy) < tam * CORTO) continue;
      var c = String((Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) + 8) % 8);
      if (s.slice(-1) !== c) { s += c; n++; }
    }
    return s;
  }).filter(Boolean);
  return n >= TRAZO_MIN_TRAMOS ? String(lugar) + '|' + partes.join('-') : '';
}
