/**
 * vf_bin.js — F-141 (dueño 24-12: «¿hay alguna forma de reducir el gasto?» de la videollamada).
 * Por la conexión directa por internet el paquete de voz o imagen iba en JSON con base64: un tercio más de datos. Aquí va en binario.
 * Lo cifrado no cambia (mismo IV, mismo sello de id, sentido, clase y número): solo cambia el envoltorio.
 *   [0] 0xB1 · [1] clase (0 = voz, o su letra) · [2..5] número · [6] largo del id · id de la llamada · iv + cifrado
 * Solo se manda a quien lo dice en la señal 'rtc' (b:1, call_p2p.js); con una versión anterior, JSON como siempre.
 * Al final, el orden de las imágenes que llegan (F-232); va aquí y no en un archivo suyo para no pasar del tope de 600 módulos al abrir.
 * Además lleva la cuenta de lo gastado por llamada: imagen y voz, por camino, mandado y recibido (para el diagnóstico).
 */
var MARCA = 0xB1, CAB = 7;

export function vfPack(id, seq, kind, sellado) {
  var c = String(id), n = c.length;
  if (n < 1 || n > 64 || /[^\x21-\x7e]/.test(c)) return null;
  var u = new Uint8Array(CAB + n + sellado.length);
  u[0] = MARCA; u[1] = kind ? kind.charCodeAt(0) : 0;
  new DataView(u.buffer).setUint32(2, seq >>> 0);
  u[6] = n;
  for (var i = 0; i < n; i++) u[CAB + i] = c.charCodeAt(i);
  u.set(sellado, CAB + n);
  return u;
}

// → { p: el paquete como si viniera en JSON (sin d), raw: iv + cifrado } o null si no es de estos
export function vfUnpack(datos) {
  var u;
  try { u = new Uint8Array(datos).slice(); } catch (e) { return null; }
  if (u.length < CAB || u[0] !== MARCA) return null;
  var n = u[6], k = u[1];
  if (n < 1 || n > 64 || u.length < CAB + n + 29 || (k && (k < 97 || k > 122))) return null;
  var c = '';
  for (var i = 0; i < n; i++) c += String.fromCharCode(u[CAB + i]);
  var p = { type: 'vf', c: c, s: new DataView(u.buffer).getUint32(2) };
  if (k) p.k = String.fromCharCode(k);
  return { p: p, raw: u.subarray(CAB + n) };
}

// Lo gastado: o = { 'p2p': { m: [imagen, voz], r: [imagen, voz] }, … } (m = mandado, r = recibido; en bytes)
export function gastoSuma(o, camino, kind, bytes, recibido) {
  o = o || {};
  var g = o[camino] || (o[camino] = { m: [0, 0], r: [0, 0] });
  g[recibido ? 'r' : 'm'][kind === 'v' || kind === 's' ? 0 : 1] += bytes;
  return o;
}
export function gastoCamino(link) { var k = String(link || '').replace(/:.*$/, '').toLowerCase(); return /^(lan|net|p2p|wfd)$/.test(k) ? k : 'ble'; }
export function gastoTexto(o) {
  var mb = function(b) { return (b / 1048576).toFixed(2); };
  return Object.keys(o || {}).map(function(k) {
    var g = o[k];
    return k + ': mandado imagen ' + mb(g.m[0]) + ' MB y voz ' + mb(g.m[1]) + ' MB, recibido imagen ' + mb(g.r[0]) + ' MB y voz ' + mb(g.r[1]) + ' MB'; // i18n-ok: diagnóstico
  }).join(' · ');
}

/**
 * F-232 (diagnóstico del dueño 27-12: 57 y 116 fallos al decodificar en 37 min de videollamada directa, con casi nada de voz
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

/**
 * F-235: LA IMAGEN DEL OTRO, EN ORDEN Y SIN HUECOS, TAMBIÉN EN GRUPO (lo de F-232, por tramo). Por la conexión directa nada se repite y
 * cada imagen se apoya en la anterior: con una perdida, la siguiente no se puede abrir y la imagen de ese participante se queda quieta. Quien recibe
 * pide solo la que falta (dentro del 'k' de siempre) y espera un momento a las de detrás; quien manda repite ESA MISMA, ya cifrada (vf_bin.js).
 */
var RTT_CADA_MS = 5000;

/** Lo que mando por este tramo. Solo lo sellado con SU llave: lo de la llave común no puede salir por la directa */
export function imagenGuarda(leg, s, sellado) { (leg.vGuarda || (leg.vGuarda = crearGuarda())).mete(s, sellado); }

/** Llegó una imagen suya, ya descifrada y sin repetir */
export function imagenLlega(gc, g, leg, s, b) {
  var viva = function() { return gc.gc === g && leg.state === 'active' && !g.held; };
  var now = Date.now(), p = gc._p2p;
  if (p && typeof p.rtt === 'function' && now - (leg.vRttAt || 0) > RTT_CADA_MS) { leg.vRttAt = now; Promise.resolve(p.rtt(leg.nx)).then(function(ms) { leg.vRtt = ms; }, function() {}); }
  if (!leg.vOrden) leg.vOrden = crearOrden({
    entrega: function(x) { if (viva() && g.hub && g.hub.playVideo) g.hub.playVideo(leg.nx, x); },
    pide: function(l) { if (viva()) gc._sendTo(leg, pideTexto(l), 'k'); },
    completa: function() { if (viva()) gc._askKey(leg.nx); },
    rtt: function() { return leg.vRtt; }
  });
  leg.vOrden.llega(s, b);
}

/** Su 'k': ¿pide que repita algunas mías? (si no, es «manda una completa») */
export function imagenOtraVez(gc, g, leg, pt, b64) {
  if (!(pt.length > 4 && pt[0] === 2)) return false;
  var link = gc._link(leg.nx);
  if (!leg.vGuarda || !gc._sendOk(link, 'v')) return true;
  var directa = /^p2p:/i.test(String(link));
  leg.vGuarda.saca(pt).forEach(function(x) {
    var t = (directa && gc._p2p.bin(leg.nx) && vfPack(leg.id, x.s, 'v', x.b)) || JSON.stringify({ type: 'vf', c: leg.id, s: x.s, d: b64(x.b), k: 'v' });
    g.gasto = gastoSuma(g.gasto, gastoCamino(link), 'v', t.length, false);
    if (directa) gc._p2p.send(leg.nx, t); else Promise.resolve(gc.ble._sendMessageNative(link, t, null)).catch(function() {});
  });
  return true;
}

/** Tramo abierto otra vez: su numeración empieza de nuevo */
export function imagenDeCero(leg) { if (leg.vOrden) leg.vOrden.cierra(); leg.vOrden = null; leg.vGuarda = null; }
