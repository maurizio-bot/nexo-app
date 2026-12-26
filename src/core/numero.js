// F-166: un número de teléfono, escrito como sea, en su forma única. Función PURA y aparte de busca_datos.js, para que quien solo quiera el
// número no cargue el cálculo de la llave. Prueba: tests/sim/buscadatos.js.
// Un número se puede leer de varias maneras (con o sin lo que se añade al marcar, con su prefijo sin «+», llamando a otro país). Se miran TODAS:
// gana la que da un móvil de verdad; si ninguna, la que da un número de ese país; si ninguna, y venía con prefijo,
// la del largo justo (series nuevas). Si en ese escalón salen dos números DISTINTOS, no se adivina: '' (se pide con prefijo).
import { NUMERO_TABLA } from './numero_tabla.js';

var _pais = null, _porPref = null;
function _todo(e) { return e ? new RegExp('^(?:' + e + ')$') : null; }
function _tabla() {
  if (_pais) return;
  _pais = {}; _porPref = {};
  NUMERO_TABLA.split(';').forEach(function(f) {
    var x = f.split(' '), c = { pre: x[1], salT: x[2], uno: x[3], marT: x[4], queda: x[5], lar: x[6].split(',').map(Number), movT: x[7], forT: x[8], lista: false };
    _pais[x[0]] = c; (_porPref[c.pre] = _porPref[c.pre] || []).push(c);
  });
}
function _arma(c) { // las expresiones, solo las del país que se usa
  if (!c.lista) { c.sal = _todo(c.salT); c.mar = c.marT ? new RegExp('^(?:' + c.marT + ')') : null; c.mov = _todo(c.movT); c.forma = _todo(c.forT); c.lista = true; }
  return c;
}
// Sin lo que se añade al marcar dentro del país (0, 8, 06, 1, la compañía…)
function _sinMarcar(c, n) {
  var m = c.mar && c.mar.exec(n);
  if (!m || !m[0]) return n;
  var g = m.length > 1 && m[m.length - 1] !== undefined;
  return c.queda && (g || m.length === 1) ? n.replace(c.mar, c.queda) : n.substring(m[0].length);
}
// Lo que cambió al pasar de los años y mucha gente sigue escribiendo: el 1 de los móviles de México y el 9 de los de Argentina
function _hoy(pre, n) { return pre === '52' ? n.replace(/^1(?=\d{10}$)/, '') : pre === '54' ? n.replace(/^9(?=\d{10}$)/, '') : n; }
// Las lecturas de `n` (sin prefijo de país) en un país. `con` = traía el prefijo delante. Cada una: [escalón, número]
function _lee(c, n, con, sale) {
  _arma(c);
  var l = [n], antes = c.pre === '52' && /^(?:01|044|045)(\d{10})$/.exec(n);
  if (c.uno && n.indexOf(c.uno) === 0) l.push(n.substring(c.uno.length));
  l.push(_sinMarcar(c, n));
  if (antes) l.push(antes[1]);
  if (con) l = l.concat(l.map(function(x) { return _hoy(c.pre, x); }));
  var mejor = 9, r = '';
  l.forEach(function(x) {
    var e = c.mov && c.mov.test(x) ? 0 : c.lar.indexOf(x.length) < 0 ? 9 : c.forma.test(x) ? 1 : con && x === n && x[0] !== '0' ? 2 : 9;
    if (e < mejor) { mejor = e; r = x; } // a igualdad, tal como está escrito
  });
  if (mejor < 9) { r = '+' + c.pre + _hoy(c.pre, r); if (r.length >= 8 && r.length <= 16) sale.push([mejor, r]); }
}
// Con el prefijo de un país delante (ningún prefijo es el principio de otro)
function _internacional(n, sale) {
  for (var i = 1; i <= 3; i++) { var l = _porPref[n.substring(0, i)]; if (l) { l.forEach(function(c) { _lee(c, n.substring(i), true, sale); }); return; } }
}
function _elige(sale) {
  var e = Math.min.apply(null, sale.map(function(x) { return x[0]; }).concat(9)), l = sale.filter(function(x) { return x[0] === e; });
  return l.length && l.every(function(x) { return x[1] === l[0][1]; }) ? l[0][1] : '';
}
var CEROS = [0x0660, 0x06f0, 0x0966, 0x09e6, 0x0a66, 0x0ae6, 0x0b66, 0x0be6, 0x0c66, 0x0ce6, 0x0d66, 0x0e50, 0x0ed0, 0x1040, 0x17e0, 0xff10]; // el 0 de cada escritura
function _limpia(s) {
  var o = '';
  for (var i = 0; i < s.length; i++) {
    var c = s.charCodeAt(i), z = CEROS.filter(function(x) { return c >= x && c < x + 10; })[0];
    o += z ? String(c - z) : s[i];
  }
  return o.replace(/\uff0b/g, '+').replace(/[\s\u00ad\u00b7\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff().\/~\-\u2010-\u2015\u2053\u2212\u30fc\uff08\uff09\uff0d-\uff0f\uff5e]/g, '');
}

/**
 * Número en su forma única, '+' y cifras; '' si no vale o si se puede leer de dos maneras. `pais` = el de la SIM ('MX'), para lo escrito sin
 * prefijo; sin él, solo con prefijo. Lo que sale se enseña antes de buscar.
 */
export function numeroNorm(texto, pais) {
  if (typeof texto !== 'string' || texto.length > 60) return '';
  _tabla();
  var p = typeof pais === 'string' ? pais.toUpperCase() : '', c = Object.prototype.hasOwnProperty.call(_pais, p) ? _pais[p] : null, sale = [];
  // «+34 (0) 612…»: ese 0 no se marca desde fuera; se mira con él y sin él
  [texto, texto.replace(/[(\uff08]\s*0\s*[)\uff09]/, '')].forEach(function(x, i) {
    var t = _limpia(x);
    if (!/^\+?\d{4,25}$/.test(t) || (i && x === texto)) return;
    if (t[0] === '+') return _internacional(t.substring(1), sale);
    if (/^00/.test(t)) _internacional(t.substring(2), sale);
    if (!c) return;
    _arma(c);
    for (var k = 2; k <= 6; k++) if (c.sal.test(t.substring(0, k)) && !(k === 2 && /^00/.test(t))) _internacional(t.substring(k), sale);
    if (/^00/.test(t)) return; // ningún número de un país empieza por 00
    if (!i) { _lee(c, t, false, sale); if (t.indexOf(c.pre) === 0) _lee(c, t.substring(c.pre.length), true, sale); }
  });
  var r = _elige(sale), otra = [];
  if (r) _internacional(r.substring(1), otra);
  return r && _elige(otra) === r ? r : ''; // lo que sale, vuelto a leer, tiene que dar lo mismo
}
