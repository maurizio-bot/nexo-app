/**
 * voz_bt.js — la voz de la llamada por Bluetooth cuando el enlace no da para tanto (lejos, o con varios enlaces a la vez).
 * Cada paquete de voz (40 ms) es una escritura, y salen ~22 por segundo. Con menos hueco que ese, la cola del teléfono crecía sin tope: a los 40 s
 * el otro oía con 12 s de retraso, y nadie avisaba ni soltaba nada. Ahora el nativo dice cuánto lleva esperando lo primero de la cola (`atraso`) y:
 *  - sin atraso, como siempre: cada paquete según sale, con sus tramas repetidas;
 *  - con la cola esperando, se juntan 6 tramas (120 ms) por escritura y sin repetir ninguna (el Bluetooth ya reenvía lo que se pierde): ~8 por segundo;
 *  - si ni así, se deja vaciar la cola y se suelta la voz vieja: se oye algún corte, pero lo que se oye es de ahora.
 * Formato 3 (uno a uno: lleva el índice de cada trama y repite las dos anteriores) y formato 1 (llamada de grupo: tramas seguidas, sin repetir);
 * lo demás pasa tal cual.
 */
export var JUNTA_MS = 150, SUELTA_MS = 500, CALMA_MS = 5000, TRAMAS = 6, ESPERA_MAX_MS = 1000, FLOJA_MS = 3000, OLVIDA_MS = 6000;

function _lee(b, sigue) { // [3, n, índice (4 B), {largo (2 B), trama}…] o [1, n, {…}] → { ini, tramas } o null
  var con = !!b && b[0] === 3;
  if (!b || !b[1] || (con ? b.length < 6 : b[0] !== 1)) return null;
  var ini = con ? ((b[2] << 24) | (b[3] << 16) | (b[4] << 8) | b[5]) >>> 0 : sigue, o = con ? 6 : 2, tramas = [];
  for (var i = 0; i < b[1]; i++) {
    if (o + 2 > b.length) return null;
    var n = (b[o] << 8) | b[o + 1]; o += 2;
    if (o + n > b.length) return null;
    tramas.push(b.subarray(o, o + n)); o += n;
  }
  return { ini: ini, tramas: tramas };
}
function _arma(fmt, ini, tramas) {
  var cab = fmt === 3 ? [3, tramas.length, (ini >>> 24) & 255, (ini >>> 16) & 255, (ini >>> 8) & 255, ini & 255] : [1, tramas.length];
  var t = cab.length; tramas.forEach(function(f) { t += 2 + f.length; });
  var b = new Uint8Array(t), o = cab.length;
  b.set(cab);
  tramas.forEach(function(f) { b[o] = f.length >> 8; b[o + 1] = f.length & 255; b.set(f, o + 2); o += 2 + f.length; });
  return b;
}

// Voz y video en la misma escritura (video_bt.js). Encendido con el visto del dueño; en false, ni se anuncia ni se manda (tests: window.NEXO_VIDEO_BT)
var VIDEO_BT = true;
export function videoBtOn() { return typeof window !== 'undefined' && typeof window.NEXO_VIDEO_BT === 'boolean' ? window.NEXO_VIDEO_BT : VIDEO_BT; }
export var leeVoz = _lee, armaVoz = _arma, MEZCLA = 1;
/** [1, largo de la voz (2 B), voz, {nº de imagen (2 B), desde (2 B), total (2 B), largo (2 B), bytes}…]; el último trozo no lleva su largo: es lo que queda */
export function mezclaArma(voz, trozos) {
  var t = 3 + voz.length, ult = trozos.length - 1; trozos.forEach(function(p, i) { t += (i < ult ? 8 : 6) + p.b.length; });
  var b = new Uint8Array(t), d = new DataView(b.buffer), o = 3 + voz.length;
  b[0] = MEZCLA; d.setUint16(1, voz.length); b.set(voz, 3);
  trozos.forEach(function(p, i) { var m = i < ult ? 32768 : 0; d.setUint16(o, p.n); d.setUint16(o + 2, p.o | m); d.setUint16(o + 4, p.total); o += 6; if (m) { d.setUint16(o, p.b.length); o += 2; } b.set(p.b, o); o += p.b.length; });
  return b;
}
/** → { voz, trozos } o null si no es de estos */
export function mezclaLee(b) {
  if (!b || b.length < 3 || b[0] !== MEZCLA) return null;
  var d = new DataView(b.buffer, b.byteOffset, b.byteLength), n = d.getUint16(1), o = 3 + n, l = []; if (o > b.length) return null;
  while (o < b.length) {
    if (o + 6 > b.length) return null;
    var p = { n: d.getUint16(o), o: d.getUint16(o + 2), total: d.getUint16(o + 4) }, m = p.o & 32768; p.o &= 32767; o += 6;
    if (m && o + 2 > b.length) return null;
    var k = m ? d.getUint16(o) : b.length - o; if (m) o += 2;
    if (!k || o + k > b.length || p.total > 32767 || p.o + k > p.total) return null;
    p.b = b.subarray(o, o + k); o += k; l.push(p);
  }
  return { voz: b.subarray(3, 3 + n), trozos: l };
}

export function crearVozBt() {
  var junta = false, malAt = 0, noAntes = 0, maloDe = 0, maloAt = 0, fin = -1, ini = 0, fmt = 0, pend = [], me;
  me = {
    soltadas: 0, // tramas de voz vieja que no salieron
    /** Lo que dijo el nativo al encolar: ms que lleva esperando lo primero de la cola. Un nativo que no lo dice: nada cambia. */
    atraso: function(ms, now) {
      if (typeof ms !== 'number' || !(ms >= 0)) return;
      if (ms >= JUNTA_MS) { junta = true; malAt = now; } else if (junta && now - malAt >= CALMA_MS) junta = false;
      if (ms < SUELTA_MS) return;
      noAntes = Math.max(noAntes, now + Math.min(ESPERA_MAX_MS, ms - JUNTA_MS)); // vence solo; en grupo, manda el más lento
      if (now - maloAt >= OLVIDA_MS) maloDe = now;
      maloAt = now;
    },
    apretado: function() { return junta; },
    /** ¿Se le dice a la persona? Solo si ya se está soltando voz y lleva 3 s así (no por una foto que pasa); se quita a los 6 s de ir bien. */
    floja: function(now) { return !!maloAt && now - maloAt < OLVIDA_MS && maloAt - maloDe >= FLOJA_MS; },
    /** La voz ya sale por otro camino: nada que decir. */
    sano: function() { maloAt = 0; maloDe = 0; },
    /** Un paquete de voz del micrófono: devuelve lo que sale ahora, o null si espera al siguiente. */
    mete: function(b, now) {
      if (b && b[0] !== fmt && b[1]) { fmt = b[0]; fin = -1; } // otra manera de contar
      var p = _lee(b, Math.max(0, fin));
      if (!p) return b;
      var f = p.ini + p.tramas.length, cont = fin >= 0 && f > fin && p.ini <= fin;
      if (!cont) pend = []; // el primero, o la cuenta empezó de nuevo
      if (!pend.length) ini = cont ? fin : p.ini;
      pend = pend.concat(p.tramas.slice(cont ? fin - p.ini : 0)); fin = f;
      if (!junta) return pend.length > p.tramas.length ? me.saca() : (pend = [], b);
      if (now < noAntes) { var de = pend.length - TRAMAS; if (de > 0) { pend = pend.slice(de); ini += de; me.soltadas += de; } return null; }
      return pend.length >= TRAMAS ? me.saca() : null;
    },
    /** Lo que esperaba, para que salga ya (la llamada cambió de camino); null si nada. */
    saca: function() { var r = pend.length ? _arma(fmt, ini, pend) : null; pend = []; return r; }
  };
  return me;
}
