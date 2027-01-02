// F-165/F-166, pieza 2: los cuatro mensajes de buscar a alguien (pregunta, respuesta, solicitud y aceptación): cómo se cierran, se abren y se
// firman. Funciones PURAS: el azar, la hora y las llaves entran por parámetro; sin red, pantalla, almacén ni registro.
// Abrir devuelve null si algo no cuadra, sin decir qué. Cerrar lanza 'forma' (dato mal hecho) o 'cabe' (no entra: quien llama achica la foto).
// Topes, repetidos, bloqueados y comprobar los certificados son de quien llama. Un mismo ejemplo fijo para esto y para el nativo:
// tests/vectores/busca_formato.json. Prueba: tests/sim/buscaformato.js.
import { sha256 } from '@noble/hashes/sha2.js';
import { hmac } from '@noble/hashes/hmac.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { schnorr } from '@noble/curves/secp256k1.js';
import { p256 } from '@noble/curves/nist.js';

export var CLARO = 22528 /* el evento entero, por debajo de 32.768: más que eso, relay.primal.net no lo quiere (medido 2-01) */, CERRADO = 30164 /* un mensaje cerrado a una llave, en base64 */, NOMBRE_MAX = 120, FOTO_MAX = 8192;
var CERT_MAX = 10, JWT_MAX = 4096, CM_MAX = 320, NM_MAX = 64, TARDE_S = 3 * 86400, PRONTO_S = 600;
var N_K1 = BigInt('0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141'); // orden de secp256k1 (los buzones)
var N_R1 = BigInt('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551'); // orden de P-256 (las llaves)
var CLASES = ['correo', 'numero'];

function _no(m) { throw new Error(m || 'forma'); }
function _utf8(s) { return new TextEncoder().encode(s); }
function _b64(u) { var s = ''; for (var i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); }
function _junta(l) {
  var n = 0, o, i = 0;
  l.forEach(function(x) { n += x.length; });
  o = new Uint8Array(n);
  l.forEach(function(x) { o.set(x, i); i += x.length; });
  return o;
}
function _bytes(u, n) { if (!(u instanceof Uint8Array) || (n !== undefined && u.length !== n)) _no(); return u; }
// base64 canónico: volver a codificar da lo mismo. `n` = largo exacto; `max` = como mucho
function _de64(t, n, max) {
  if (typeof t !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(t) || t.length % 4) _no();
  if (t.length > Math.ceil((n === undefined ? max : n) / 3) * 4) _no();
  var s = atob(t), o = new Uint8Array(s.length);
  for (var i = 0; i < s.length; i++) o[i] = s.charCodeAt(i);
  if ((n !== undefined && o.length !== n) || (max !== undefined && o.length > max) || _b64(o) !== t) _no();
  return o;
}
function _igual(a, b) { if (a.length !== b.length) return false; var d = 0; for (var i = 0; i < a.length; i++) d |= a[i] ^ b[i]; return d === 0; }
function _texto(s, max) { // sin medias letras (un sustituto suelto se codificaría distinto en cada lado)
  if (typeof s !== 'string' || /[\ud800-\udbff](?![\udc00-\udfff])|(?:[^\ud800-\udbff]|^)[\udc00-\udfff]/.test(s) || _utf8(s).length > max) _no();
  return s;
}
function _ts(n) { if (!Number.isSafeInteger(n) || n < 0) _no(); return n; }
function _fresco(ts, ahora) { var s = Math.floor(Number(ahora) / 1000); if (!(ts <= s + PRONTO_S && ts >= s - TARDE_S)) _no(); }
function _diaN(dia) {
  var ms = typeof dia === 'string' && /^\d{4}-\d\d-\d\d$/.test(dia) ? Date.parse(dia + 'T00:00:00Z') : NaN;
  if (!isFinite(ms) || new Date(ms).toISOString().substring(0, 10) !== dia) _no();
  return ms / 86400000;
}
function _clase(c) { if (CLASES.indexOf(c) < 0) _no(); return c; }
function _punto(u) { _bytes(u, 65); if (u[0] !== 4) _no(); p256.Point.fromBytes(u).assertValidity(); return u; }
function _punto64(t) { return _punto(_de64(t, 65)); }
function _cert(l) { if (!Array.isArray(l) || !l.length || l.length > CERT_MAX) _no(); l.forEach(function(x) { if (!_de64(x, undefined, CLARO).length) _no(); }); return l.slice(); }

/** De cada campo, su largo en 4 bytes (mayor primero) y sus bytes. Texto → UTF-8; número entero → sus cifras. */
export function LV() {
  var l = [];
  for (var i = 0; i < arguments.length; i++) {
    var a = arguments[i], b = typeof a === 'string' ? _utf8(a) : typeof a === 'number' ? _utf8(String(_ts(a))) : _bytes(a);
    l.push(new Uint8Array([b.length >>> 24, b.length >>> 16 & 255, b.length >>> 8 & 255, b.length & 255]), b);
  }
  return _junta(l);
}

/** Todos los mensajes miden lo mismo por dentro: largo (4 bytes), texto y ceros. */
export function rellena(texto) {
  var b = _utf8(texto), o = new Uint8Array(CLARO);
  if (b.length + 4 > CLARO) _no('cabe');
  new DataView(o.buffer).setUint32(0, b.length); o.set(b, 4);
  return o;
}
export function desrellena(u) {
  _bytes(u, CLARO);
  var n = new DataView(u.buffer, u.byteOffset, 4).getUint32(0), d = 0;
  if (n + 4 > CLARO) _no();
  for (var i = n + 4; i < CLARO; i++) d |= u[i];
  if (d) _no();
  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(u.subarray(4, n + 4));
}
// El texto de dentro solo vale escrito de UNA manera (claves en su orden, sin repetir, sin espacios, cifras a secas): si no, este lado y el
// nativo podrían leer cosas distintas del mismo mensaje. `mira` = la función que valida y arma el objeto
function _objeto(texto, mira) { var o = JSON.parse(texto); if (!o || o.v !== 1) _no(); o = mira(o); if (JSON.stringify(o) !== texto) _no(); return o; }

async function _aes(llave, iv, aad, dato, abre) {
  var k = await crypto.subtle.importKey('raw', _bytes(llave, 32), { name: 'AES-GCM' }, false, [abre ? 'decrypt' : 'encrypt']);
  var p = { name: 'AES-GCM', iv: _bytes(iv, 12), additionalData: aad, tagLength: 128 };
  return new Uint8Array(await (abre ? crypto.subtle.decrypt(p, k, dato) : crypto.subtle.encrypt(p, k, dato)));
}
// Cierre a una llave: `sk` × `pk` = la de usar y tirar de quien cierra (una por mensaje) × la del destino
function _llaveDe(nombre, sk, pk, sal, buz, pkD, pkE) {
  var z = p256.getSharedSecret(_bytes(sk, 32), _punto(pk), false).slice(1, 33);
  return hkdf(sha256, z, sal, LV(nombre, _bytes(buz, 32), pkD, pkE), 32);
}
async function _cierra(nombre, texto, sal, buz, pkD, az) {
  var pkE = p256.getPublicKey(_bytes(az.e, 32), false), claro = rellena(texto);
  return _b64(_junta([new Uint8Array([1]), pkE, _bytes(az.iv, 12), await _aes(_llaveDe(nombre, az.e, pkD, sal, buz, pkD, pkE), az.iv, LV(nombre, buz, pkE), claro, false)]));
}
async function _abre(nombre, contenido, sal, buz, sk) {
  var b = _de64(contenido, 1 + 65 + 12 + CLARO + 16);
  if (b[0] !== 1) _no();
  var pkE = b.slice(1, 66), pkD = p256.getPublicKey(_bytes(sk, 32), false);
  return desrellena(await _aes(_llaveDe(nombre, sk, pkE, sal, buz, pkD, pkE), b.slice(66, 78), LV(nombre, buz, pkE), b.subarray(78), true));
}

/** Nombre para mandar: 120 bytes como mucho, cortado en un carácter entero. */
export function cortaNombre(s) {
  var o = '', n = 0;
  for (var c of String(s || '')) {
    if (/^[\ud800-\udfff]$/.test(c)) continue;
    n += _utf8(c).length;
    if (n > NOMBRE_MAX) break;
    o += c;
  }
  return o;
}
/** NEXO ID que sale de una llave: lo mismo que nexoIdFromPk (ui/ble_helpers.js), que aquí no se puede traer porque arrastra pantallas. */
export function idDeLlave(k64) {
  var v = BigInt('0x' + bytesToHex(sha256(_utf8('NEXO-ID-v1|' + k64)).slice(0, 6))), s = '';
  for (var i = 0; i < 8; i++) { s = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'.charAt(Number(v % 36n)) + s; v /= 36n; }
  return 'NX' + s;
}

// ---------- 1. Pregunta: quien busca → la etiqueta del día. Cerrada con la llave de la clase y del mes ----------
export function preguntaReto(m, etiqueta, dia) {
  _diaN(dia);
  return sha256(LV('nexo-bq-1', _bytes(etiqueta, 32), dia, _de64(m.rid, 16), _ts(m.ts), _punto64(m.pkR), _de64(m.buzR, 32)));
}
function _pregunta(o) { _de64(o.rid, 16); _ts(o.ts); _punto64(o.pkR); _de64(o.buzR, 32); return { v: 1, rid: o.rid, ts: o.ts, pkR: o.pkR, buzR: o.buzR, cert: _cert(o.cert) }; }
/** m = { rid, ts, pkR, buzR, cert } con lo binario en base64; d = { llave, etiqueta, dia, iv }. */
export async function preguntaCierra(m, d) {
  _diaN(d.dia);
  var c = await _aes(d.llave, d.iv, LV('nexo-bq-1', _bytes(d.etiqueta, 32), d.dia), rellena(JSON.stringify(_pregunta(m))), false);
  return _b64(_junta([new Uint8Array([1]), d.iv, c]));
}
/** d = { llave (la del mes de `dia`), etiqueta, dia, ahora (ms) } → { …, reto } o null. */
export async function preguntaAbre(contenido, d) {
  try {
    var b = _de64(contenido, 1 + 12 + CLARO + 16), n = _diaN(d.dia);
    if (b[0] !== 1) return null;
    var m = _objeto(desrellena(await _aes(d.llave, b.slice(1, 13), LV('nexo-bq-1', _bytes(d.etiqueta, 32), d.dia), b.subarray(13), true)), _pregunta);
    _fresco(m.ts, d.ahora);
    if (Math.abs(Math.floor(m.ts / 86400) - n) > 1) return null;
    m.reto = preguntaReto(m, d.etiqueta, d.dia);
    return m;
  } catch (e) { return null; }
}

// ---------- 2. Respuesta: quien es buscado → buzR ----------
function _llaveSec(secreto, para, clase, dia, orden) {
  for (var n = 0; ; n++) {
    var h = hmac(sha256, _bytes(secreto, 32), LV('nexo-puerta-1', para, clase, dia, n)), x = BigInt('0x' + bytesToHex(h));
    if (x > 0n && x < orden) return h;
  }
}
/** La puerta del día en que se contesta: { skB, pb (buzón) · skP, pk (llave) }. Sale del secreto: no hay que guardarla. */
export function puerta(secreto, clase, dia) {
  _clase(clase); _diaN(dia);
  var skB = _llaveSec(secreto, 'buz', clase, dia, N_K1), skP = _llaveSec(secreto, 'llave', clase, dia, N_R1);
  return { skB: skB, pb: schnorr.getPublicKey(skB), skP: skP, pk: p256.getPublicKey(skP, false) };
}
/** Boleto para UNA solicitud: solo quien leyó la respuesta lo tiene. */
export function boleto(secreto, clase, dia, rid) {
  _clase(clase); _diaN(dia);
  return hmac(sha256, _bytes(secreto, 32), LV('nexo-boleto-1', clase, dia, _bytes(rid, 16))).slice(0, 16);
}
function _respuesta(o) {
  _de64(o.rid, 16); _texto(o.nombre, NOMBRE_MAX); _de64(o.foto, undefined, FOTO_MAX); _texto(o.cm, CM_MAX); _texto(o.nm, NM_MAX); _de64(o.pb, 32); _punto64(o.pk); _de64(o.bol, 16);
  return { v: 1, rid: o.rid, nombre: o.nombre, foto: o.foto, cm: o.cm, nm: o.nm, pb: o.pb, pk: o.pk, bol: o.bol, cert: _cert(o.cert) };
}
/** Ata los certificados a esta pregunta y a todo lo que se enseña. q = { etiqueta, pkR, buzR } de la PREGUNTA (bytes). */
export function respuestaReto(m, q) {
  var ficha = sha256(LV(m.nombre, _de64(m.foto, undefined, FOTO_MAX), m.cm, m.nm));
  return sha256(LV('nexo-br-1', _bytes(q.etiqueta, 32), _de64(m.rid, 16), _punto(q.pkR), _bytes(q.buzR, 32), _de64(m.pb, 32), _punto64(m.pk), _de64(m.bol, 16), ficha));
}
/** az = { e (llave P-256 nueva, 32 bytes), iv }: una y otro, nuevos en cada mensaje. */
export async function respuestaCierra(m, q, az) {
  return _cierra('nexo-br-1', JSON.stringify(_respuesta(m)), sha256(_de64(m.rid, 16)), _bytes(q.buzR, 32), _punto(q.pkR), az);
}
/** q = { rid, etiqueta, skR, buzR } de MI búsqueda (bytes) → { …, reto } o null. */
export async function respuestaAbre(contenido, q) {
  try {
    var m = _objeto(await _abre('nexo-br-1', contenido, sha256(_bytes(q.rid, 16)), q.buzR, q.skR), _respuesta);
    if (!_igual(_de64(m.rid, 16), q.rid)) return null;
    m.reto = respuestaReto(m, { etiqueta: q.etiqueta, pkR: p256.getPublicKey(q.skR, false), buzR: q.buzR });
    return m;
  } catch (e) { return null; }
}

// ---------- 3. Solicitud: quien busca → la puerta. Firmada por su cuenta ----------
function _cuenta(o) { _punto64(o.k); if (o.id !== idDeLlave(o.k)) _no(); }
function _firmaVale(sg, dato, k64) { return p256.verify(_de64(sg, 64), dato, _punto64(k64), { lowS: false }) === true; }
/** Lo que firma la cuenta (ECDSA P-256 / SHA-256, r‖s). Lleva la puerta: quien la recibe no puede reenviarla a otro. pu = { pb, pk } (bytes). */
export function solicitudFirma(m, pu) {
  return LV('nexo-bs-1', _de64(m.rid, 16), _de64(m.bol, 16), _ts(m.ts), _bytes(pu.pb, 32), _punto(pu.pk), m.id, _punto64(m.k), _punto64(m.pkA), _de64(m.buzA, 32),
    sha256(LV(_texto(m.nombre, NOMBRE_MAX), _de64(m.foto, undefined, FOTO_MAX))));
}
function _solicitud(o) {
  _de64(o.rid, 16); _de64(o.bol, 16); _ts(o.ts); _cuenta(o); _texto(o.nombre, NOMBRE_MAX); _de64(o.foto, undefined, FOTO_MAX); _punto64(o.pkA); _de64(o.buzA, 32); _de64(o.sg, 64);
  return { v: 1, rid: o.rid, bol: o.bol, ts: o.ts, id: o.id, k: o.k, nombre: o.nombre, foto: o.foto, pkA: o.pkA, buzA: o.buzA, sg: o.sg };
}
/** → { contenido, claro }: el claro se guarda, la aceptación va atada a él. */
export async function solicitudCierra(m, pu, az) {
  var claro = JSON.stringify(_solicitud(m));
  if (!_firmaVale(m.sg, solicitudFirma(m, pu), m.k)) _no();
  return { contenido: await _cierra('nexo-bs-1', claro, sha256(_bytes(pu.pb, 32)), pu.pb, _punto(pu.pk), az), claro: claro };
}
/** d = { secreto, clase, dia (el de la puerta a la que llegó), ahora (ms) } → { …, claro } o null. Falta que quien llama gaste el boleto. */
export async function solicitudAbre(contenido, d) {
  try {
    if (typeof contenido !== 'string' || contenido.length !== CERRADO) return null; // antes de calcular nada
    var pu = puerta(d.secreto, d.clase, d.dia), claro = await _abre('nexo-bs-1', contenido, sha256(pu.pb), pu.pb, pu.skP), m = _objeto(claro, _solicitud);
    if (!_igual(_de64(m.bol, 16), boleto(d.secreto, d.clase, d.dia, _de64(m.rid, 16)))) return null;
    _fresco(m.ts, d.ahora);
    if (!_firmaVale(m.sg, solicitudFirma(m, pu), m.k)) return null;
    m.claro = claro;
    return m;
  } catch (e) { return null; }
}

// ---------- 4. Aceptación: quien es buscado → buzA. Firmada por su cuenta ----------
/** `claroS` = el claro de la solicitud que se acepta, tal como llegó: de ahí salen la búsqueda, el boleto y a dónde se contesta. */
export function aceptacionFirma(m, claroS) {
  var s = _objeto(claroS, _solicitud);
  return LV('nexo-ba-1', _de64(s.rid, 16), _de64(s.bol, 16), _ts(m.ts), _punto64(s.pkA), _de64(s.buzA, 32), m.id, _punto64(m.k), _texto(m.nombre, NOMBRE_MAX),
    sha256(_utf8(claroS)), sha256(_utf8(m.jwt)));
}
function _aceptacion(o) {
  _ts(o.ts); _cuenta(o); _texto(o.nombre, NOMBRE_MAX); _de64(o.sg, 64);
  if (typeof o.jwt !== 'string' || o.jwt.length > JWT_MAX || !/^[A-Za-z0-9_.-]*$/.test(o.jwt)) _no();
  return { v: 1, ts: o.ts, id: o.id, k: o.k, nombre: o.nombre, jwt: o.jwt, sg: o.sg };
}
export async function aceptacionCierra(m, claroS, az) {
  var claro = JSON.stringify(_aceptacion(m)), s = _objeto(claroS, _solicitud);
  if (!_firmaVale(m.sg, aceptacionFirma(m, claroS), m.k)) _no();
  return _cierra('nexo-ba-1', claro, sha256(_de64(s.rid, 16)), _de64(s.buzA, 32), _punto64(s.pkA), az);
}
/** s = MI solicitud: { claro, skA (bytes) }; ahora en ms → { ts, id, k, nombre, jwt, … } o null. El testigo de Google lo comprueba quien llama. */
export async function aceptacionAbre(contenido, s, ahora) {
  try {
    var q = _objeto(s.claro, _solicitud), pkA = p256.getPublicKey(_bytes(s.skA, 32), false);
    if (_b64(pkA) !== q.pkA) return null;
    var m = _objeto(await _abre('nexo-ba-1', contenido, sha256(_de64(q.rid, 16)), _de64(q.buzA, 32), s.skA), _aceptacion);
    _fresco(m.ts, ahora);
    return _firmaVale(m.sg, aceptacionFirma(m, s.claro), m.k) ? m : null;
  } catch (e) { return null; }
}
