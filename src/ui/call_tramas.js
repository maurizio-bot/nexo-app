/**
 * F-126: cuenta las TRAMAS de voz de la llamada (20 ms cada una con Opus) para el diagnóstico. Los paquetes no dicen si falta voz: uno
 * lleva 1, 2 o 3 tramas nuevas según el reloj del teléfono, así que menos paquetes por segundo puede ser la voz completa.
 * Formato 3 (redundancia): [3, n, índice de la 1.ª trama (4 B), …]: las repetidas no cuentan dos veces y se sabe cuáles faltan.
 * Los formatos 1 y 2 no llevan índice: solo se cuentan. Aparte de call_media.js: ahí el índice es de lo que suena; aquí, de lo que pasa.
 */
var SALTO = 250;     // como call_media.js: 5 s hacia atrás = el otro empezó de nuevo
var HUECO_MAX = 3000; // 60 s de voz: un salto mayor no es una pérdida, es otra cuenta
var GUARDA = 500;    // huecos recordados, por si la trama llega tarde

/** st = { n: tramas distintas, faltan, fin, huecos }; undefined al empezar. bytes: el paquete en claro */
export function sumaTramas(st, bytes) {
  st = st || { n: 0, faltan: 0, fin: -1, huecos: new Set() };
  if (!bytes || bytes.length < 2 || !bytes[1]) return st;
  var n = bytes[1];
  if (bytes[0] !== 3) { st.n += n; return st; }
  if (bytes.length < 6) return st;
  var ini = ((bytes[2] << 24) | (bytes[3] << 16) | (bytes[4] << 8) | bytes[5]) >>> 0, i;
  if (st.fin < 0 || ini + n + SALTO < st.fin || ini - st.fin > HUECO_MAX) { st.fin = ini; st.huecos.clear(); } // primera, o cuenta nueva
  for (i = st.fin; i < ini; i++) { st.faltan++; st.huecos.add(i); if (st.huecos.size > GUARDA) st.huecos.delete(st.huecos.values().next().value); }
  for (i = ini; i < ini + n; i++) {
    if (i >= st.fin) st.n++;
    else if (st.huecos.delete(i)) { st.n++; st.faltan--; } // llegó tarde, o repetida en el paquete siguiente
  }
  st.fin = Math.max(st.fin, ini + n);
  return st;
}

/** «, tramas de voz mandadas 1500, recibidas 1490 (faltan 10)»; vacío si aún no hubo voz */
export function tramasTexto(tx, rx) {
  if (!tx && !rx) return '';
  var f = function(s) { return (s ? s.n : 0) + (s && s.faltan ? ' (faltan ' + s.faltan + ')' : ''); }; // i18n-ok: texto del diagnóstico
  return ', tramas de voz mandadas ' + f(tx) + ', recibidas ' + f(rx); // i18n-ok: texto del diagnóstico
}
