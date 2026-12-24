/**
 * D-1 (dueño 22-12): menciones con @ en grupos, la parte pura (sin pantalla). El texto lleva «@Nombre» a la vista y, dentro del mismo
 * cifrado y de la misma firma, a quién se refiere: {type:'nexo_txt', t:'hola @Ana', mn:[['nx…','Ana']]}. Una versión vieja ve «@Ana».
 * Se busca por el nombre y no por su posición: si el mensaje se edita y el nombre ya no está, deja de ser una mención.
 */
var NX = /^nx[0-9a-z]{8}$/;
var MAX_MN = 32, MAX_NOMBRE = 60;
var LETRA = /[\p{L}\p{N}_]/u;

/** Las menciones de un mensaje: [[NEXO ID, nombre]]. Viene de otro teléfono: lo que no tenga esa forma se salta. */
export function menciones(content) {
  if (typeof content !== 'string' || content.charAt(0) !== '{' || content.indexOf('"mn"') < 0) return [];
  var o = null;
  try { o = JSON.parse(content); } catch (e) { return []; }
  if (!o || o.type !== 'nexo_txt' || !Array.isArray(o.mn)) return [];
  return o.mn.slice(0, MAX_MN).filter(function(x) {
    return Array.isArray(x) && typeof x[0] === 'string' && NX.test(x[0].toLowerCase()) && typeof x[1] === 'string' && !!x[1] && x[1].length <= MAX_NOMBRE;
  }).map(function(x) { return [x[0].toLowerCase(), x[1]]; });
}

/** El texto en trozos: [{ t, nx }] (nx solo en los que son una mención). Gana el nombre más largo («Ana María» antes que «Ana»); dos
 *  personas con el mismo nombre, en el orden en que se mencionaron. */
export function trozos(texto, mn, usados) { // usados: la cuenta sigue entre los pedazos de un mismo mensaje
  var s = String(texto == null ? '' : texto), out = [], desde = 0, i = -1; usados = usados || {};
  var orden = (mn || []).slice().sort(function(a, b) { return b[1].length - a[1].length; });
  while ((i = s.indexOf('@', i + 1)) >= 0) {
    if (i > 0 && LETRA.test(s.charAt(i - 1))) continue; // un correo
    var hay = null;
    for (var k = 0; k < orden.length && !hay; k++) {
      var n = orden[k][1], tras = s.charAt(i + 1 + n.length);
      if (s.substr(i + 1, n.length) === n && !(tras && LETRA.test(tras) && LETRA.test(n.charAt(n.length - 1)))) hay = n;
    }
    if (!hay) continue;
    var iguales = orden.filter(function(x) { return x[1] === hay; }), v = usados['@' + hay] || 0;
    usados['@' + hay] = v + 1;
    if (i > desde) out.push({ t: s.slice(desde, i) });
    out.push({ t: '@' + hay, nx: iguales[Math.min(v, iguales.length - 1)][0] });
    desde = i + 1 + hay.length; i = desde - 1;
  }
  if (desde < s.length) out.push({ t: s.slice(desde) });
  return out;
}

/** ¿Este mensaje menciona a `yo` (y su nombre sigue en el texto)? */
export function meMenciona(content, yo) {
  var mn = menciones(content); yo = String(yo || '').toLowerCase();
  if (!yo || !mn.some(function(x) { return x[0] === yo; })) return false;
  try { return trozos(JSON.parse(content).t, mn).some(function(z) { return z.nx === yo; }); } catch (e) { return false; }
}

/** Al enviar: { t, mn }, el texto y a quién menciona. miembros = [[nx, como lo veo yo, su nombre]]: el tercero es el que viaja (un apodo
 *  que le puse yo no sale de mi teléfono). elegidos = los NEXO ID tocados en la lista, en su orden. Un nombre escrito a mano vale si solo
 *  lo lleva un miembro; si lo llevan dos y no se eligió, no se adivina. */
export function buscaMenciones(texto, miembros, elegidos) {
  var cand = (miembros || []).filter(function(m) { return m[1] && m[2] && m[2].length <= MAX_NOMBRE; }), cola = (elegidos || []).slice(), mn = [], t = '';
  trozos(texto, cand).forEach(function(z) {
    if (!z.nx) { t += z.t; return; }
    var los = cand.filter(function(m) { return '@' + m[1] === z.t; });
    var i = cola.findIndex(function(nx) { return los.some(function(m) { return m[0] === nx; }); }), nx = i >= 0 ? cola.splice(i, 1)[0] : los.length === 1 ? los[0][0] : '';
    var m = los.find(function(x) { return x[0] === nx; });
    if (!m || mn.length >= MAX_MN) { t += z.t; return; }
    t += '@' + m[2]; mn.push([m[0], m[2]]);
  });
  // el mismo dos veces, una; si dos personas llevan el mismo nombre se queda la lista entera (cuenta el orden)
  return { t: t, mn: mn.filter(function(x, i) { return mn.some(function(y) { return y[1] === x[1] && y[0] !== x[0]; }) || mn.findIndex(function(y) { return y[0] === x[0] && y[1] === x[1]; }) === i; }) };
}

/** Lo que se está escribiendo tras una @ justo antes del cursor: { desde, q } o null. */
export function enCurso(texto, cursor) {
  var a = String(texto || '').slice(0, cursor), i = a.lastIndexOf('@');
  if (i < 0 || (i > 0 && LETRA.test(a.charAt(i - 1)))) return null;
  var q = a.slice(i + 1);
  return q.length > 30 || /[\n@]/.test(q) || /^\s/.test(q) ? null : { desde: i, q: q };
}
