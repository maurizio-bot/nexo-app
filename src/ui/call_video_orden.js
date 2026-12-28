/**
 * call_video_orden.js — F-232 (diagnóstico del dueño 27-12: 57 y 116 fallos al decodificar en 37 min de videollamada directa, con casi nada de voz
 * perdida). LA IMAGEN DEL OTRO, EN ORDEN Y SIN HUECOS.
 * PORQUÉ: por la conexión directa nada se repite (tiempo real) y una imagen va en varios trozos: basta perder uno para que no llegue. Cada imagen se
 * apoya en la anterior: con UNA que falte, el decodificador falla en la siguiente, se cierra y la imagen se queda quieta hasta otra completa.
 * CÓMO: quien recibe guarda un momento las que vienen detrás y pide solo la que falta (dentro del 'k' de siempre: [2, números]; una versión anterior
 * lo toma por «manda una completa»). Quien manda guarda las últimas ya cifradas y repite ESA MISMA (el mismo cifrado: no se vuelve a sellar nada).
 * Si no llega a tiempo, o faltan muchas seguidas, se pide una completa y hasta que llegue no se decodifica nada de lo que se apoya en el hueco.
 */
export var V_FALTAN = 5, V_PIDE_MS = 1500; // F-19: faltando tantas seguidas, una completa; y como mucho una cada tanto
var ESPERA_MIN_MS = 200, ESPERA_MAX_MS = 450, GUARDA_MAX = 30, GUARDA_MS = 2000, REPITE_MAX = 3;

/** o: entrega(bytes), pide([números]), completa(), rtt() → ms o null */
export function crearOrden(o) {
  var max = -1, esp = new Map(), reloj = null, mitad = null, rota = false, pideAt = 0, cerrado = false;
  var q = { pedidas: 0, llegaron: 0, tarde: 0 };
  function para() { clearTimeout(reloj); clearTimeout(mitad); reloj = mitad = null; }
  function completa() { var now = Date.now(); if (now - pideAt < V_PIDE_MS) return; pideAt = now; o.completa(); }
  function da(s, b) {
    max = s;
    if ((b[0] & 1) === 1) rota = false;
    if (rota) completa(); else o.entrega(b);
  }
  function primera() { return Math.min.apply(null, Array.from(esp.keys())); }
  function sigue() { while (esp.has(max + 1)) { var s = max + 1, b = esp.get(s); esp.delete(s); da(s, b); } }
  // Con V_FALTAN basta (ya se pide una completa): sin tope, un número disparatado hacía una lista tan larga que colgaba la app
  function faltan() { var l = []; if (esp.size) for (var s = max + 1, f = Math.max.apply(null, Array.from(esp.keys())); s < f && l.length < V_FALTAN; s++) if (!esp.has(s)) l.push(s); return l; }
  function pide(l) { if (l.length) { q.pedidas += l.length; o.pide(l); } }
  // Desde la que está guardada más atrás; lo de antes se da por perdido
  function salta(s) { max = s - 1; rota = true; sigue(); if (rota) completa(); }
  function arma() {
    para(); if (!esp.size || cerrado) return;
    var r = Number(o.rtt()), ms = Math.max(ESPERA_MIN_MS, Math.min(ESPERA_MAX_MS, r > 0 ? 2.5 * r + 80 : 300));
    mitad = setTimeout(function() { if (!cerrado) pide(faltan()); }, ms / 2);
    reloj = setTimeout(function() { if (cerrado || !esp.size) return; salta(primera()); arma(); }, ms);
  }
  /** s: su número. false = atrasada, ya no sirve */
  q.llega = function(s, b) {
    if (cerrado || !(s >= 0 && s <= 4294967295 && s % 1 === 0)) return false;
    if (max >= 0 && s <= max) { q.tarde++; return false; }
    if (esp.has(s)) return true;
    var antes = faltan();
    if (antes.indexOf(s) >= 0) q.llegaron++;
    if (max < 0 || s === max + 1 || (b[0] & 1) === 1) { // la que toca, o una completa: no necesita nada de lo de antes
      esp.forEach(function(x, k) { if (k <= s) esp.delete(k); });
      da(s, b); sigue(); arma(); return true;
    }
    esp.set(s, b);
    var l = faltan();
    if (l.length >= V_FALTAN) { para(); console.log('[CALL] Faltan ' + (s - max - 1) + ' imágenes seguidas: pido una completa'); salta(primera()); arma(); return true; } // i18n-ok: registro
    var nuevas = l.filter(function(x) { return antes.indexOf(x) < 0; });
    pide(nuevas); if (!reloj) arma();
    return true;
  };
  q.cierra = function() { cerrado = true; para(); esp.clear(); };
  return q;
}

/** Lo que mandé hace un momento, ya cifrado, por si el otro pide que se repita */
export function crearGuarda() {
  var l = new Map();
  return {
    mete: function(s, sellado) { var now = Date.now(); l.set(s, { b: sellado, at: now, n: 0 }); l.forEach(function(x, k) { if (l.size > GUARDA_MAX || now - x.at > GUARDA_MS) l.delete(k); }); },
    /** pt: lo pedido ([2, números de 4 bytes]) → [{ s, b }] */
    saca: function(pt) {
      var r = [], v = new DataView(pt.buffer, pt.byteOffset, pt.byteLength), now = Date.now();
      for (var i = 1; i + 4 <= pt.byteLength && r.length < V_FALTAN; i += 4) { var s = v.getUint32(i), x = l.get(s); if (x && now - x.at <= GUARDA_MS && x.n < REPITE_MAX) { x.n++; r.push({ s: s, b: x.b }); } }
      return r;
    }
  };
}
export function pideTexto(l) { var b = new Uint8Array(1 + 4 * l.length), v = new DataView(b.buffer); b[0] = 2; l.forEach(function(s, i) { v.setUint32(1 + 4 * i, s); }); return b; }
