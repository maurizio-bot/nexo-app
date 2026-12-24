/**
 * vf_bin.js — F-141 (dueño 24-12: «¿hay alguna forma de reducir el gasto?» de la videollamada).
 * Por la conexión directa por internet el paquete de voz o imagen iba en JSON con base64: un tercio más de datos. Aquí va en binario.
 * Lo cifrado no cambia (mismo IV, mismo sello de id, sentido, clase y número): solo cambia el envoltorio.
 *   [0] 0xB1 · [1] clase (0 = voz, o su letra) · [2..5] número · [6] largo del id · id de la llamada · iv + cifrado
 * Solo se manda a quien lo dice en la señal 'rtc' (b:1, call_p2p.js); con una versión anterior, JSON como siempre.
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
