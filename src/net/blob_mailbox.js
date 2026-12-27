/**
 * NEXO — BUZÓN DE ARCHIVOS en relés (Fase B de la entrega offline; docs/CONTRATOS_ENTREGA_OFFLINE_FASE_AB.md, build 2969).
 *
 * Problema: un archivo a un contacto DORMIDO (apagado, solo por internet) no llegaba nunca si los dos no coincidían en
 * línea: el flujo por trozos con ventanas de ACK necesita al otro despierto. Los textos sí tienen buzón (relés); los
 * archivos no. Esto es el buzón de archivos, sin servidor propio: los relés Nostr guardan el archivo cifrado y el
 * contacto lo baja cuando despierte, aunque el que lo mandó ya no esté.
 *
 * Orden FIJO (regla dura §4): leer → cifrar TODO el archivo UNA vez con (k, nonce) aleatorios (AES-256-GCM) → huella del
 * cifrado → partir el CIFRADO en trozos de 40 KB → publicar cada trozo como un evento del relé (sin etiqueta del
 * destinatario: se baja por su id, el relé no correlaciona quién baja qué) en TODOS los relés abiertos (réplica) → mandar
 * al contacto, por el buzón normal E2E, un PUNTERO chiquito (k, nonce, huella, tamaño, ids de los trozos, relés, caducidad).
 * NUNCA al revés (partir y cifrar trozo por trozo llevaría a reusar nonce = romper GCM).
 *
 * El que recibe, OBLIGATORIO y en orden: (1) RECHAZA el puntero si pasa los techos anti-DoS (trozos, tamaño, miniatura)
 * ANTES de reservar o iterar nada (clase #2804/#2941); (2) por trozo, comprueba que el id del evento (= SHA-256 de todo
 * el evento, trozo incluido) coincide con el del puntero y el largo con el declarado: un relé malicioso no puede cambiar
 * un byte sin que se note → se pide a OTRO relé; (3) al armar, SHA-256(blob) == huella; (4) descifra con (k, nonce): GCM
 * confirma la integridad. Si algo no cuadra, no se muestra basura: se reintenta o se descarta.
 *
 * Lo que esta Fase NO hace (va en C/D/E): reenvío/fan-out por referencia, miniatura en el puntero, stream directo al
 * coincidir, blob-store de terceros. Los textos y el toque FCM (Fase A) siguen igual.
 */
import { pesaAlPasar } from './gw_megas.js'; // F-178
import { usoNota } from '../core/diag/uso_datos.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js'; import { abreNet } from './net_oida.js';

// 3151: el mismo con el relé propio (no se agranda): un puntero tiene UN tamaño de trozo, y si el propio cae a mitad de la subida los
// trozos que faltan van a los públicos (tope ~64 KB); el que recibe sigue con los mismos techos (MAX_CHUNK_BYTES, MAX_RELAY_FRAME)
export var CHUNK_RAW_BYTES = 40 * 1024;          // 40 KB → base64 ≈ 54,6 KB + evento < ~60 KB del relé (lección 2964: el tope es sobre lo YA codificado)
import { MAILBOX_MAX_BYTES } from './blob_tope.js';   // el número vive en un módulo sin dependencias (grandes_reles.js lo usa)
export { MAILBOX_MAX_BYTES };
export var MAX_POINTER_CHUNKS = 10000;            // techo anti-DoS: rechazo inmediato, ANTES de reservar nada
export var MAX_POINTER_BYTES = 64 * 1024 * 1024;  // ídem, tamaño
export var MAX_CHUNK_BYTES = 64 * 1024;           // un trozo declarado más grande que esto es basura
export var MAX_POINTER_RELAYS = 10;
export var BLOB_TTL_SEC = 7 * 86400;              // caducidad en los relés (NIP-40): la garantía real de limpieza
export var MAX_CONCURRENT = 3;                    // bajadas pesadas a la vez; el resto en cola
export var THUMB_MAX_BYTES = 16 * 1024;
export var FETCH_BATCH = 16;                      // ids por REQ
export var PUBLISH_ENOUGH = 2, PUBLISH_GRACE_MS = 1500; // 3042: réplica suficiente para seguir con el siguiente trozo
var YIELD_MAX_MS = 60000;                          // 30-11: lo grande cede a lo chico como mucho 1 min seguido
// ¿Hay otra subida en marcha a la que le falta menos de la mitad que a esta? (en trozos que faltan)
function _smallerUp(ups, me) { var mine = ups.get(me) || 0; var found = false; ups.forEach(function(n, k) { if (k !== me && n > 0 && n * 2 < mine) found = true; }); return found; }
export var PUBLISH_PARALLEL = 3;                  // trozos publicándose a la vez (ritmo acotado por relé)
export var BLOB_KIND = 1064;                      // kind de los eventos-trozo: NO 1059 (los relés con NIP-42 solo dejan leer 1059 al etiquetado)

var _cryptoObj = (typeof crypto !== 'undefined') ? crypto : null;
// [pegamento] pruebas (jsdom/node): inyectar el webcrypto a usar
export function blobCryptoUse(c) { _cryptoObj = c || ((typeof crypto !== 'undefined') ? crypto : null); }

// ---------- codificación ----------
export function _b64ToBytes(b64) {
  var s = atob(b64), o = new Uint8Array(s.length);
  for (var i = 0; i < s.length; i++) o[i] = s.charCodeAt(i);
  return o;
}
export function _bytesToB64(bytes) {
  var s = '';
  for (var i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export function _b64Bytes(b64) { var l = (b64 || '').length; if (!l) return 0; var pad = b64.charAt(l - 1) === '=' ? (b64.charAt(l - 2) === '=' ? 2 : 1) : 0; return Math.floor(l * 3 / 4) - pad; }
function _rand(n) { var a = new Uint8Array(n); _cryptoObj.getRandomValues(a); return a; }
function _utf8(s) { return new TextEncoder().encode(s); }
export async function _sha256Hex(bytes) {
  try { if (_cryptoObj && _cryptoObj.subtle) return bytesToHex(new Uint8Array(await _cryptoObj.subtle.digest('SHA-256', bytes))); } catch (e) {}
  return bytesToHex(sha256(bytes));
}
// Id de un evento Nostr (NIP-01): SHA-256 de [0, pubkey, created_at, kind, tags, content]. Es la huella del TROZO: cambiar
// un byte del contenido cambia el id → el receptor lo detecta sin una huella aparte (pura, síncrona: noble).
export function _eventId(ev) {
  return bytesToHex(sha256(_utf8(JSON.stringify([0, ev.pubkey, ev.created_at, ev.kind, ev.tags, ev.content]))));
}

// ---------- cripto del blob: UN (k, nonce) por blob, NUNCA reusado ----------
export async function encryptBlob(bytes) {
  var k = _rand(32), nonce = _rand(12);
  var key = await _cryptoObj.subtle.importKey('raw', k, 'AES-GCM', false, ['encrypt']);
  var ct = new Uint8Array(await _cryptoObj.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, bytes));
  return { k: k, nonce: nonce, ct: ct };
}
export async function decryptBlob(ct, k, nonce) {
  var key = await _cryptoObj.subtle.importKey('raw', k, 'AES-GCM', false, ['decrypt']);
  return new Uint8Array(await _cryptoObj.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, key, ct)); // lanza si algo cambió
}
// Partir el CIFRADO (después de cifrar entero, nunca antes)
export function splitChunks(ct, size) {
  var s = size || CHUNK_RAW_BYTES, out = [];
  for (var i = 0; i < ct.length; i += s) out.push(ct.subarray(i, Math.min(i + s, ct.length)));
  return out;
}

// ---------- puntero v1 ----------
var HEX64 = /^[0-9a-f]{64}$/, B64_32 = /^[A-Za-z0-9+/]{43}=$/, B64_12 = /^[A-Za-z0-9+/]{16}$/;
// ¿Es un puntero válido y dentro de los techos? Devuelve null (ok) o el motivo. TODO se decide con números del puntero,
// sin reservar ni un byte del archivo ni recorrer más allá de los techos (anti-DoS).
export function validatePointer(ptr, nowSec) {
  if (!ptr || typeof ptr !== 'object') return 'no es un puntero';
  if (ptr.v !== 1 || ptr.kind !== 'file-pointer' || ptr.alg !== 'AES-256-GCM') return 'versión/algoritmo';
  if (typeof ptr.k !== 'string' || !B64_32.test(ptr.k)) return 'llave';
  if (typeof ptr.nonce !== 'string' || !B64_12.test(ptr.nonce)) return 'nonce';
  if (typeof ptr.hash !== 'string' || !HEX64.test(ptr.hash)) return 'huella';
  if (!Number.isInteger(ptr.size) || ptr.size < 17 || ptr.size > MAX_POINTER_BYTES) return 'tamaño (' + ptr.size + ')';
  if (!Number.isInteger(ptr.raw) || ptr.raw < 1 || ptr.raw > ptr.size) return 'tamaño original';
  if (!Number.isInteger(ptr.chunk) || ptr.chunk < 1024 || ptr.chunk > MAX_CHUNK_BYTES) return 'tamaño de trozo';
  if (!Array.isArray(ptr.chunks) || ptr.chunks.length < 1 || ptr.chunks.length > MAX_POINTER_CHUNKS) return 'cantidad de trozos (' + (ptr.chunks && ptr.chunks.length) + ')';
  if (ptr.chunks.length !== Math.ceil(ptr.size / ptr.chunk)) return 'trozos no cuadran con el tamaño';
  if (!Array.isArray(ptr.relays) || ptr.relays.length < 1 || ptr.relays.length > MAX_POINTER_RELAYS || !ptr.relays.every(function(u) { return typeof u === 'string' && /^wss?:\/\//.test(u) && u.length < 200; })) return 'relés';
  if (!Number.isInteger(ptr.expires) || ptr.expires <= (nowSec || Math.floor(Date.now() / 1000))) return 'caducado';
  if (ptr.thumb != null && (typeof ptr.thumb !== 'string' || _b64Bytes(ptr.thumb) > THUMB_MAX_BYTES)) return 'miniatura';
  var sum = 0, seen = Object.create(null);
  for (var i = 0; i < ptr.chunks.length; i++) {
    var c = ptr.chunks[i];
    if (!c || c.i !== i || !Number.isInteger(c.n) || c.n < 1 || c.n > ptr.chunk || typeof c.id !== 'string' || !HEX64.test(c.id)) return 'trozo ' + i;
    if (i < ptr.chunks.length - 1 && c.n !== ptr.chunk) return 'trozo ' + i + ' corto';
    if (seen[c.id]) return 'trozo ' + i + ' repetido';
    seen[c.id] = 1;
    if (c.r != null && (!Array.isArray(c.r) || !c.r.every(function(x) { return Number.isInteger(x) && x >= 0 && x < ptr.relays.length; }))) return 'relés del trozo ' + i;
    sum += c.n;
  }
  if (sum !== ptr.size) return 'suma de trozos';
  return null;
}
// Reserva (una sola vez, ya validado) y arma el cifrado a partir de los trozos verificados
export function assembleChunks(parts, ptr) {
  var out = new Uint8Array(ptr.size), off = 0;
  for (var i = 0; i < ptr.chunks.length; i++) {
    var p = parts[i];
    if (!p || p.length !== ptr.chunks[i].n) throw Object.assign(new Error('Falta el trozo ' + i), { code: 'BLOB_INCOMPLETE' });
    out.set(p, off); off += p.length;
  }
  usoNota('archivos', off); return out; // F-82
}
// ¿Puede ir por el buzón de archivos? (tope de Fase B; interruptor NEXO_BLOB_MAILBOX=false para apagarlo)
export function blobMailboxEligible(dataB64, meta) {
  if (typeof window !== 'undefined' && window.NEXO_BLOB_MAILBOX === false) return false;
  if (meta && (meta.dst || meta.fwd)) return false; // Jump y reenvíos: Fase C
  return typeof dataB64 === 'string' && dataB64.length > 0 && _b64Bytes(dataB64) <= MAILBOX_MAX_BYTES;
}
export { blobPointerIn } from './blob_tope.js'; // sin dependencias: gw_texto.js lo usa y lo carga ble_sync.js

// ---------- emisor: cifrar una vez, partir, publicar con réplica, armar el puntero ----------
// net: NetLink (randomKey, blobEvent, publishEach). Devuelve { pointer, outRecord: { sk, ids, relays, expires }, replication }.
// 3356 (dueño 27-11: «no cortar un envío mientras avance… y seguir desde donde iba»): antes un trozo que ningún relé guardaba tiraba TODA
// la subida y el reintento empezaba de cero (cifrado nuevo, todos los trozos otra vez). Ahora: (a) un trozo que no se guarda se reintenta
// cada STAGE_RETRY_MS mientras la subida haya avanzado en el último STAGE_STALL_MS (otro trozo guardado); solo sin avance se corta; (b) con
// opts.resumeKey (el id del archivo) lo ya subido se recuerda y el siguiente intento con los mismos datos SIGUE desde ahí (mismo cifrado
// y mismos trozos; solo sube lo que falta), mientras los trozos sigan vigentes en los relés.
var STAGE_STALL_MS = 60000, STAGE_RETRY_MS = 5000, STAGE_KEEP_MS = 6 * 3600000, STAGE_MIN_LEFT_SEC = 86400;
var _stageCache = new Map();
function _stageSig(b64) { var s = String(b64 || ''); return s.length + ':' + s.substring(0, 48) + ':' + s.substring(s.length - 48); }
export function _stageResumeInfo(key) { var c = key && _stageCache.get(key); return c ? { done: c.chunks.filter(Boolean).length, total: c.pieces.length } : null; }
function _stagePurge() { var t = Date.now(); _stageCache.forEach(function(v, k) { if (t - v.at > STAGE_KEEP_MS) _stageCache.delete(k); }); }
async function _stageNew(net, bytes, sig, ttlSec) {
  var nowMs = Date.now(), enc = await encryptBlob(bytes);  // 1) cifrar TODO, una vez
  var pieces = splitChunks(enc.ct, CHUNK_RAW_BYTES);        // 3) partir el cifrado
  return { sig: sig, enc: enc, hash: await _sha256Hex(enc.ct) /* 2) huella del cifrado */, size: enc.ct.length, pieces: pieces, ca: Math.floor(nowMs / 1000),
    sk: net.randomKey() /* una clave por blob (permite un solo evento de borrado al confirmar) */, exp: Math.floor(nowMs / 1000) + (ttlSec || BLOB_TTL_SEC),
    relays: [], chunks: new Array(pieces.length), ids: new Array(pieces.length), minRep: Infinity, at: nowMs };
}
// El evento de un trozo: con la hora fija del archivo es siempre el mismo id. st.read: el archivo está en el teléfono (stageFromPtr)
function _stageEv(net, st, i) {
  if (st.read) return Promise.resolve(st.read(i)).then(function(ev) {
    if (!ev || ev.id !== st.want[i] || _eventId(ev) !== st.want[i]) throw Object.assign(new Error('El teléfono ya no tiene el trozo ' + i), { code: 'STAGE_LOST' });
    return ev;
  });
  return Promise.resolve(net.blobEvent(st.sk, _bytesToB64(st.pieces[i]), st.exp, st.ca));
}
// F-36: la subida de un archivo que se deja también al teléfono (bandeja de salida), compartida con stageBlob por su resumeKey: mismos trozos
export async function stagePrepare(net, dataB64, key) {
  _stagePurge();
  var sig = _stageSig(dataB64), k = String(key), st = _stageCache.get(k), nowS = Math.floor(Date.now() / 1000);
  if (!st || st.sig !== sig || st.exp - nowS < STAGE_MIN_LEFT_SEC) {
    st = await _stageNew(net, _b64ToBytes(dataB64), sig);
    var otro = _stageCache.get(k); if (otro && otro.sig === sig && otro.exp - nowS >= STAGE_MIN_LEFT_SEC) st = otro; else _stageCache.set(k, st);
  }
  return { st: st, n: st.pieces.length, event: function(i) { return _stageEv(net, st, i); } };
}
// F-75: ¿alguno de estos relés está entre los del puntero? El otro busca los trozos ahí: uno que solo quedó en un relé de reserva no cuenta
export function enPuntero(urls, relays) { return !Array.isArray(urls) || !Array.isArray(relays) || urls.some(function(u) { return relays.indexOf(u) >= 0; }); }
// Los puestos de los trozos de ESE cifrado (ids) que ya están en los relés (con relays: en alguno de esos, los del puntero)
export function stageDone(key, ids, relays) {
  var st = _stageCache.get(String(key)), out = [];
  if (st) ids.forEach(function(id, i) { var c = st.chunks[i]; if (c && c.id === id && enPuntero(c.r && c.r.map(function(x) { return st.relays[x]; }), relays)) out.push(i); });
  return out;
}
// F-36: NEXO se cerró con el archivo a medias en el teléfono: se sigue con SUS trozos (ptr = el puntero ya hecho; read(i) = el evento guardado)
export function stageFromPtr(key, dataB64, ptr, sk, read) {
  if (_stageCache.has(String(key))) return;
  _stageCache.set(String(key), { sig: _stageSig(dataB64), enc: { k: _b64ToBytes(ptr.k), nonce: _b64ToBytes(ptr.nonce) }, hash: ptr.hash, size: ptr.size, pieces: ptr.chunks.map(function(c) { return { length: c.n }; }),
    sk: sk, exp: ptr.expires, relays: [], chunks: new Array(ptr.chunks.length), ids: new Array(ptr.chunks.length), minRep: Infinity, at: Date.now(), read: read, want: ptr.chunks.map(function(c) { return c.id; }) });
}
// F-36: trozos que subió el teléfono con la app dormida (done = sus puestos): la app no los repite. relays = donde publica el teléfono
export function stageAbsorb(key, ptr, done) {
  var st = _stageCache.get(String(key)); if (!st || !ptr || st.hash !== ptr.hash) return 0;
  var n = 0;
  (done || []).forEach(function(i) { var c = ptr.chunks[i]; if (!c || st.chunks[i]) return; st.chunks[i] = { i: i, n: c.n, id: c.id }; st.ids[i] = c.id; n++; });
  if (n) ptr.relays.forEach(function(u) { if (st.relays.indexOf(u) < 0 && st.relays.length < MAX_POINTER_RELAYS) st.relays.push(u); });
  return n;
}
// Dueño 27-12: LA SEGUNDA COPIA, DETRÁS DE LA PRIMERA. Con datos, las dos copias de cada trozo salían a la vez y, con la línea lenta, la foto
// tardaba el doble en verse. Ahora sube una copia de todo, sale el aviso (que ya nombra el segundo relé) y detrás, de uno en uno, la segunda.
// Cede a la primera copia de cualquier otro archivo y se para si el otro ya lo tiene (✓✓).
// o.disco (segunda_disco.js): lo pendiente se apunta en el teléfono; si se cierra NEXO a medias o ningún otro relé la guarda, sale en otro momento.
var DETRAS_MS = 1500, _detras = new Map(); // archivo → { para }
export function stageDetrasPara(key) { var d = _detras.get(String(key)); if (d) d.para = true; return !!d; }
// Al terminar la primera: qué trozos tienen una sola copia y a qué relé va la otra (se apunta ya en el puntero, para que el otro lo busque ahí)
function _detrasPlan(net, st) {
  return st.chunks.filter(function(c) { return c.r && c.r.length === 1 && st.una && st.una[c.i]; }).map(function(c) {
    var tiene = st.relays[c.r[0]], malos = st.malos || [], libre = function(u) { return u !== tiene && malos.indexOf(u) < 0; };
    var u = st.relays.filter(libre)[0] || net.blobCellUrls(1, [tiene].concat(malos))[0];
    if (u && st.relays.indexOf(u) < 0) { if (st.relays.length >= MAX_POINTER_RELAYS) u = ''; else st.relays.push(u); }
    if (u) c.r.push(st.relays.indexOf(u));
    return { i: c.i, u: u || '', tiene: tiene };
  });
}
// Los trozos de la segunda copia, ya firmados (lo mismo que está en el primer relé: cifrado, sin la clave), al disco; de 20 en 20
async function _detrasGuarda(net, st, plan, key, d, disco) {
  try {
    if (!(await disco.empieza(key, st.hash.slice(0, 16), st.exp, plan.map(function(x) { return [x.i, x.u, x.tiene]; })))) return;
    for (var a = 0, n = 0; a < plan.length && !d.para; a += DETRAS_TANDA, n++) {
      var l = [];
      for (var x of plan.slice(a, a + DETRAS_TANDA)) l.push([x.i, st.una[x.i] === true ? (st.una[x.i] = await _stageEv(net, st, x.i)) : st.una[x.i]]);
      if (!(await disco.tanda(key, n, l))) break;
      if (a + DETRAS_TANDA >= plan.length) d.disco = true; // entera: lo que no salga ahora sale en otra apertura
    }
  } catch (e) { console.warn('[BLOB] segunda copia sin apuntar: ' + ((e && e.message) || e)); } // i18n-ok: registro
}
export var DETRAS_TANDA = 20;
export function stageDetrasViva(key) { return _detras.has(String(key)); }
/** Otra apertura de la app: lo que quedó en disco. ev(i) = el trozo guardado, o null (roto). false: ya está en marcha. */
export function stageDetrasSigue(net, key, plan, ids, ev, opts) {
  if (_detras.has(key) || !net || !net.blobCellUrls) return false;
  var o = opts || {}, st = { una: {} }, d = { para: false, disco: true }; _detras.set(key, d);
  plan.forEach(function(x) { st.una[x.i] = function() { return Promise.resolve(ev(x.i)).then(function(e) { return e && _eventId(e) === e.id && ids[x.i] === e.id ? e : null; }); }; });
  var tmo = function() { return net.blobPublishMs ? net.blobPublishMs(10000) : 10000; };
  return (net._blobDetras = Promise.resolve(net._blobDetras).then(function() { return _detrasSube(net, st, plan, key, o, tmo, d); }));
}
async function _detrasSube(net, st, plan, key, o, tmo, d) {
  var malos = [], hechos = 0, quedan = 0;
  var pausa = function(ms) { return new Promise(function(res) { setTimeout(res, ms); }); };
  try {
    if (!d.para) await pausa(o.detrasMs || DETRAS_MS); // el aviso, primero
    for (var j = 0; j < plan.length; j++) {
      var x = plan[j], ok = false, roto = false;
      for (var t0 = Date.now(); !ok && !d.para && Date.now() - t0 < (o.stallMs || STAGE_STALL_MS); ) {
        if (net._blobUps && net._blobUps.size) { t0 = Date.now(); await pausa(o.detrasMs ? 10 : 250); continue; }
        var u = x.u && malos.indexOf(x.u) < 0 ? x.u : net.blobCellUrls(1, [x.tiene].concat(malos))[0];
        if (!u) { malos = []; await pausa(o.retryMs || STAGE_RETRY_MS); continue; } // sin otro relé abierto ahora: se espera un poco
        var ev = st.una[x.i] === true ? await _stageEv(net, st, x.i) : typeof st.una[x.i] === 'function' ? await st.una[x.i]() : st.una[x.i];
        if ((roto = !ev)) break; // el del disco no vale: queda su primera copia
        ok = !d.para && (await net.publishEach(ev, tmo(), { only: [u], enough: 1, graceMs: PUBLISH_GRACE_MS, graceX: 1 })).length > 0;
        if (!ok) malos.push(u);
      }
      if (d.para) break;
      if (ok) hechos++; else if (!roto) quedan++;
      if (o.disco && (ok || roto)) o.disco.hecho(key, x.i);
      if (!ok && !roto && d.disco) break; // ningún otro relé la guarda ahora: no se insiste, sale cuando vuelva internet o al abrir NEXO
      st.una[x.i] = null;
    }
    console.log('[BLOB] ' + (key || 'archivo') + ': segunda copia, ' + hechos + ' de ' + plan.length + ' trozos' + (d.para ? ' (ya le llegó: no hace falta más)' : '')); // i18n-ok: registro
  } catch (e) { if (d.disco) quedan++; console.warn('[BLOB] segunda copia sin terminar: ' + ((e && e.message) || e)); } // i18n-ok: registro
  finally { if (key && _detras.get(key) === d) _detras.delete(key); if (o.disco && (d.para || !quedan)) await o.disco.quita(key); }
}
export function stageForget(key) { _stageCache.delete(String(key)); }
export async function stageBlob(net, dataB64, opts) {
  var o = opts || {}, ab = abreNet(net); if (ab) await ab; // F-212
  var bytes = _b64ToBytes(dataB64);
  if (bytes.length > MAILBOX_MAX_BYTES) throw Object.assign(new Error('Archivo demasiado grande para el buzón de archivos'), { code: 'BLOB_TOO_BIG' });
  var nowMs = Date.now();
  _stagePurge();
  var rk = o.resumeKey ? String(o.resumeKey) : '', sig = rk ? _stageSig(dataB64) : '', st = rk ? _stageCache.get(rk) : null;
  if (st && (st.sig !== sig || st.exp - Math.floor(nowMs / 1000) < STAGE_MIN_LEFT_SEC)) { _stageCache.delete(rk); st = null; }
  if (!st) {
    st = await _stageNew(net, bytes, sig, o.ttlSec);
    // F-36: la bandeja de salida pudo prepararlo mientras tanto: se sigue con el suyo (un archivo se cifra UNA vez)
    if (rk) { var otro = _stageCache.get(rk); if (otro && otro.sig === sig) st = otro; else _stageCache.set(rk, st); }
  } else {
    console.log('[BLOB] ' + rk + ': sigo la subida desde donde iba (' + st.chunks.filter(Boolean).length + ' de ' + st.pieces.length + ' trozos ya en los relés)'); // i18n-ok: registro
  }
  st.at = nowMs;
  var enc = st.enc, hash = st.hash, pieces = st.pieces, sk = st.sk, exp = st.exp;
  var timeout = o.publishTimeoutMs || 10000;
  var relays = st.relays, chunks = st.chunks, ids = st.ids;
  var lastProgress = Date.now(), mbId = hash.slice(0, 16);
  var stallMs = o.stallMs || STAGE_STALL_MS, retryMs = o.retryMs || STAGE_RETRY_MS;
  // Puente a internet, parte 4: sin internet propio, el puente fija trozos a la vez y esperas (Wi-Fi Direct: tandas grandes en
  // un paquete; Bluetooth: un trozo son segundos de radio). Se vuelve a mirar en cada tanda: si Wi-Fi Direct falla, lo que
  // sigue va al ritmo de Bluetooth.
  var tmo = function() { return net.blobPublishMs ? net.blobPublishMs(timeout) : timeout; };
  var publishOne = async function(i) {
    if (chunks[i]) { if (o.onProgress) o.onProgress(i + 1, pieces.length); return; } // 3356: ya subido en un intento anterior
    for (;;) {
      try { await publishTry(i); usoNota('archivos', pieces[i].length); lastProgress = Date.now(); return; }
      catch (e) {
        if (!e || e.code !== 'NET_DOWN' || e.sinMegas || Date.now() - lastProgress >= stallMs) throw e;
        console.log('[BLOB] Trozo ' + i + ' sin guardar; la subida avanzó hace ' + Math.round((Date.now() - lastProgress) / 1000) + ' s: lo reintento en ' + Math.round(retryMs / 1000) + ' s'); // i18n-ok: registro
        await new Promise(function(res) { setTimeout(res, retryMs); });
      }
    }
  };
  var publishTry = async function(i) {
    var tms = tmo();
    // F-178: por el internet de otro, el archivo entero se aparta de mis megas antes de su primer trozo; sin sitio, espera (⏳)
    var mb = net.gwOnly && net.gwOnly() && net.gw && net.gw.mb;
    if (mb && !(await mb.abre(mbId, pesaAlPasar(Math.ceil(pieces.reduce(function(a, x, k) { return a + (chunks[k] ? 0 : x.length); }, 0) * 4 / 3))))) throw Object.assign(new Error('sin megas de internet prestado'), { code: 'NET_DOWN', sinMegas: true }); // i18n-ok: error interno
    var ev = await _stageEv(net, st, i);
    // 3151: con el relé propio sano, el trozo va SOLO a él (una copia: en datos móviles no se paga el archivo 3 veces, y sin los
    // límites de ritmo de los públicos); si no lo guarda, a los públicos como siempre
    var only = net.blobTargets ? net.blobTargets() : null, ok = [];
    if (only) { ok = await net.publishEach(ev, tms, { enough: 1, only: only }); if (!ok.length && net.ownMarkBad) net.ownMarkBad('no guardó un trozo del buzón de archivos'); }
    // 3193 (dueño 17-11: «Ok» a 2 copias con datos móviles; una nota de voz de 97 KB tardó 14,3 s en subir: cada trozo iba a todos los
    // relés abiertos): con datos, el trozo va a 2 relés (los primeros abiertos de la lista). Dueño 27-12: primero a UNO y la otra copia detrás
    // (_detrasSube); si ese no lo guarda, ya, a los 2 siguientes (o hasta no quedar más), y los demás trozos no vuelven a esperar por él. Si ninguno, lo de siempre (a todos). Con Wi-Fi, como antes.
    var copies = (!ok.length && net.blobCopies) ? net.blobCopies() : 0, tried = [];
    for (var round = 0; copies && ok.length < copies && round < 4; round++) {
      var malos = st.malos || (st.malos = []), cuantos = round ? copies - ok.length : 1, urls = net.blobCellUrls(cuantos, tried.concat(malos));
      if (!urls.length) urls = net.blobCellUrls(cuantos, tried);
      if (!urls.length) break;
      tried = tried.concat(urls);
      (await net.publishEach(ev, tms, { only: urls, enough: 1, graceMs: PUBLISH_GRACE_MS, graceX: 1 })).forEach(function(u) { if (ok.indexOf(u) < 0) ok.push(u); });
      urls.forEach(function(u) { if (ok.indexOf(u) < 0 && malos.indexOf(u) < 0) malos.push(u); });
      if (ok.length) break;
    }
    if (copies > 1 && ok.length === 1) (st.una || (st.una = {}))[i] = st.read ? ev : true; // el del teléfono se guarda: al dar el aviso, él lo olvida
    // 3042: con 2 relés que lo guardaron se sigue (1,5 s de margen para los demás): un relé muerto ya no frena cada tanda 10 s
    if (!ok.length) ok = await net.publishEach(ev, tms, { enough: PUBLISH_ENOUGH, graceMs: PUBLISH_GRACE_MS });
    if (!ok.length) ok = await net.publishEach(ev, tms, { enough: PUBLISH_ENOUGH, graceMs: PUBLISH_GRACE_MS }); // un reintento (el mismo evento: mismo id)
    // F-182: y si es que a ningún puente le cabe, no se insiste: espera (⏳) como sin megas
    if (!ok.length) throw Object.assign(new Error('Ningún relé guardó el trozo ' + i), { code: 'NET_DOWN', sinMegas: !!mb && net.gw.fileMaxB64() === 0 });
    if (net.gw && net.gw.mb) net.gw.mb.paso();
    if (mb) mb.paga(mbId, JSON.stringify(['EVENT', ev]).length);
    ok.forEach(function(u) { if (relays.indexOf(u) < 0) relays.push(u); });
    chunks[i] = { i: i, n: pieces[i].length, id: ev.id, r: ok.map(function(u) { return relays.indexOf(u); }) };
    ids[i] = ev.id;
    if (ok.length < st.minRep) st.minRep = ok.length;
    if (o.onProgress) o.onProgress(i + 1, pieces.length);
    if (o.onChunk) o.onChunk(i, ev.id, ok);
  };
  // 30-11 (diag. S23 29-11 noche: una foto de 291 KB tardó 59 s detrás del HD de un vídeo de 2,7 MB, con el cupo de los relés «uno cada
  // 2 s»): las subidas se turnaban a la par y lo chico esperaba a lo grande. Ahora una subida cede su turno mientras haya otra en marcha
  // de menos de la mitad de su tamaño (lo chico adelanta a lo grande); como mucho YIELD_MAX_MS seguidos, para que lo grande no se quede parado.
  var ups = net._blobUps || (net._blobUps = new Map()), upKey = {}; ups.set(upKey, pieces.length);
  try {
  for (var b = 0; b < pieces.length;) {                             // 4) publicar, ritmo acotado
    for (var y0 = Date.now(); Date.now() - y0 < YIELD_MAX_MS && _smallerUp(ups, upKey); ) await new Promise(function(r) { setTimeout(r, 250); });
    var par = (net.blobPar && net.blobPar()) || PUBLISH_PARALLEL, batch = [];
    for (var j = b; j < Math.min(b + par, pieces.length); j++) batch.push(publishOne(j));
    b += par;
    await Promise.all(batch);
    ups.set(upKey, pieces.length - b);
  }
  } finally { ups.delete(upKey); if (net.gw && net.gw.mb) net.gw.mb.cierra(mbId); }
  var plan = net.blobCellUrls ? _detrasPlan(net, st) : [];
  if (plan.length) {
    var d = { para: false }, ya = rk && o.disco ? _detrasGuarda(net, st, plan, rk, d, o.disco) : null; if (rk) _detras.set(rk, d); // desde ya: el ✓✓ la para aunque espere su turno
    net._blobDetras = Promise.resolve(net._blobDetras).then(function() { return ya; }).then(function() { return _detrasSube(net, st, plan, rk, o, tmo, d); });
  }
  // 3151: el relé propio, primero en el puntero (el que recibe lo intenta antes que a los públicos)
  var own = net.ownRelayUrls ? net.ownRelayUrls() : [];
  if (own.length && relays.length > 1) {
    var order = relays.filter(function(u) { return own.indexOf(u) >= 0; }).concat(relays.filter(function(u) { return own.indexOf(u) < 0; }));
    chunks.forEach(function(c) { if (c.r) c.r = c.r.map(function(x) { return order.indexOf(relays[x]); }); });
    relays = order;
  }
  var pointer = { v: 1, kind: 'file-pointer', alg: 'AES-256-GCM', k: _bytesToB64(enc.k), nonce: _bytesToB64(enc.nonce), hash: hash,
    size: st.size, raw: bytes.length, chunk: CHUNK_RAW_BYTES, chunks: chunks, relays: relays, expires: exp };
  if (typeof o.thumb === 'string' && _b64Bytes(o.thumb) <= THUMB_MAX_BYTES) pointer.thumb = o.thumb;
  if (rk) _stageCache.delete(rk); // 3356: subido entero: ya no hace falta recordarlo
  return { pointer: pointer, outRecord: { sk: _bytesToB64(sk), ids: ids, relays: relays, expires: exp }, replication: st.minRep === Infinity ? 0 : st.minRep };
}

// ---------- receptor: bajar por id, verificar cada trozo, armar, verificar el todo, descifrar ----------
// net: NetLink (openRelayUrls, ensureRelay, fetchEvents). Lanza con code BLOB_PTR / NET_DOWN / BLOB_INCOMPLETE / BLOB_HASH / BLOB_GCM.
export async function fetchBlob(net, ptr, opts) {
  var o = opts || {}, log = o.log || function() {};
  var why = validatePointer(ptr);
  if (why) throw Object.assign(new Error('Puntero rechazado: ' + why), { code: 'BLOB_PTR' }); var ab = abreNet(net); if (ab) await ab; // F-212
  // relés: primero los del puntero (se abren a demanda si hace falta), después cualquier otro abierto
  // Auditoría 23-11 (T-R1): un relé del puntero que NO es de los míos se abre «solo para bajar por id» (sin mi suscripción, sin AUTH,
  // sin publicar) y se cierra al terminar; uno de los míos, como siempre (3073: aunque esté apartado)
  // 07-12 (diag. 3236: recibidos del buzón a 2,7 KB/s contra 54 KB/s al enviar): los relés del puntero se abrían DE UNO EN UNO (hasta
  // 6 s cada uno) antes del primer trozo. Ahora se abren A LA VEZ y se baja de cada uno en cuanto abre, en el orden del puntero entre
  // los abiertos; los otros relés abiertos (no del puntero) solo cuando ya se resolvieron todos los del puntero (blobabrir.js).
  var temp = [], done = false, opened = [], pend = ptr.relays.length, wake = null;
  var poke = function() { var w = wake; wake = null; if (w) w(); };
  ptr.relays.forEach(function(u) {
    var foreign = typeof net.isMyRelay === 'function' && typeof net.fetchOnlyOpen === 'function' && !net.isMyRelay(u);
    var p;
    try { p = foreign ? net.fetchOnlyOpen(u, o.connectMs || 6000) : net.ensureRelay(u, o.connectMs || 6000, true); } catch (e) { p = false; }
    Promise.resolve(p).then(function(ok) {
      if (!ok) return;
      if (foreign) { if (done) { try { net.fetchOnlyClose(u); } catch (e) {} return; } temp.push(u); }
      opened.push(u);
    }, function() {}).then(function() { pend--; poke(); });
  });
  // F-208: lo ya bajado y comprobado en un intento que falló no se baja otra vez (o.partes = { hash, l }, lo guarda quien llama)
  var g = o.partes || {}; if (g.hash !== ptr.hash || !g.l) { g.hash = ptr.hash; g.l = new Array(ptr.chunks.length); }
  var st = { parts: g.l, byId: new Map(), bad: 0, fetched: 0, nuevos: 0, oyo: false }, tried = new Set();
  ptr.chunks.forEach(function(c) { st.byId.set(c.id, c); });
  var missing = function() { var m = []; for (var i = 0; i < ptr.chunks.length; i++) if (!st.parts[i]) m.push(i); return m; };
  try {
    for (;;) {
      var next = ptr.relays.filter(function(u) { return opened.indexOf(u) >= 0 && !tried.has(u); }); // orden del puntero
      if (!next.length && pend === 0) next = (net.openRelayUrls ? net.openRelayUrls() : []).filter(function(u) { return !tried.has(u); });
      if (!next.length) {
        if (pend === 0) break;
        await new Promise(function(res) { wake = res; });
        continue;
      }
      for (var k = 0; k < next.length && missing().length; k++) { tried.add(next[k]); await _fetchRelay(net, ptr, o, log, st, next[k], missing); }
      if (!missing().length) break;
    }
  } finally { done = true; temp.forEach(function(x) { try { net.fetchOnlyClose(x); } catch (e) {} }); }
  if (!tried.size) throw Object.assign(new Error('Sin relés para bajar el archivo'), { code: 'NET_DOWN' });
  return _assemble(ptr, st, missing, tried.size);
}

async function _fetchRelay(net, ptr, o, log, st, url, missing) {
  var parts = st.parts, byId = st.byId;
  {
    var ri = ptr.relays.indexOf(url), left = missing();
    if (!left.length) return;
    // lo que este relé debería tener según el puntero; si no sabemos (otro relé), se le pide todo lo que falta
    var want = left.filter(function(i) { var c = ptr.chunks[i]; return ri < 0 || !c.r || !c.r.length || c.r.indexOf(ri) >= 0; });
    if (!want.length) return;
    for (var b = 0; b < want.length;) {
      // parte 4 del puente: por Wi-Fi Direct al puente se piden más de una vez (un paquete) y se espera más
      var fb = (net.blobFetchBatch && net.blobFetchBatch(url)) || FETCH_BATCH, fms = o.timeoutMs || 15000;
      if (net.blobFetchMs) fms = net.blobFetchMs(url, fms);
      var ids = want.slice(b, b + fb).filter(function(i) { return !parts[i]; }).map(function(i) { return ptr.chunks[i].id; });
      b += fb;
      if (!ids.length) continue;
      var evs = [], vencio = false, tv = setTimeout(function() { vencio = true; }, fms); // F-208: puesto antes que el de fetchEvents, vence antes
      try { evs = await net.fetchEvents(url, ids, fms); } catch (e) { evs = []; vencio = true; }
      clearTimeout(tv);
      // ¿contestó, aunque fuera «no lo tengo»? Si calló o se cortó no se sabe nada del archivo: ese intento no cuenta (ble_blobs._blobCuando)
      var rr = typeof net._relayFor === 'function' ? net._relayFor(url) : null;
      if (evs.length || (!vencio && (!rr || rr.open))) st.oyo = true;
      for (var e2 = 0; e2 < evs.length; e2++) {
        var ev = evs[e2], c = ev && byId.get(ev.id);
        if (!c || parts[c.i]) continue;
        st.fetched++;
        var bytes = null;
        try { if (typeof ev.content === 'string' && ev.content.length <= MAX_CHUNK_BYTES * 2) bytes = _b64ToBytes(ev.content); } catch (e3) { bytes = null; }
        // el id del evento ES la huella del trozo: si el relé tocó un byte, el id recalculado no coincide
        if (!bytes || bytes.length !== c.n || ev.kind !== BLOB_KIND || _eventId(ev) !== c.id) { st.bad++; log('[BLOB] trozo ' + c.i + ' de ' + url + ' NO coincide con su huella: se pide a otro relé'); continue; }
        parts[c.i] = bytes; st.nuevos += bytes.length;
        if (typeof o.progress === 'function') { try { o.progress(ptr.chunks.length - missing().length, ptr.chunks.length); } catch (e5) {} }
      }
    }
  }
}

async function _assemble(ptr, st, missing, nRelays) {
  var still = missing(), bad = st.bad;
  if (still.length) throw Object.assign(new Error('Faltan ' + still.length + ' de ' + ptr.chunks.length + ' trozos'), { code: 'BLOB_INCOMPLETE', missing: still.length, bad: bad, contesto: st.oyo, nuevos: st.nuevos });
  var ct = assembleChunks(st.parts, ptr);
  var hash = await _sha256Hex(ct);
  if (hash !== ptr.hash) throw Object.assign(new Error('La huella del archivo no coincide'), { code: 'BLOB_HASH' });
  var plain;
  try { plain = await decryptBlob(ct, _b64ToBytes(ptr.k), _b64ToBytes(ptr.nonce)); } catch (e4) { throw Object.assign(new Error('No se pudo descifrar (GCM)'), { code: 'BLOB_GCM' }); }
  if (plain.length !== ptr.raw) throw Object.assign(new Error('Tamaño descifrado inesperado'), { code: 'BLOB_HASH' });
  return { bytes: plain, b64: _bytesToB64(plain), bad: bad, fetched: st.fetched, nuevos: st.nuevos, relays: nRelays };
}

// ---------- registro del emisor (para borrar del relé al confirmar; la caducidad es la garantía) ----------
var OUT_KEY = 'nexo_blob_out';
export function loadBlobOut(store) {
  var m = new Map(), st = store || ((typeof localStorage !== 'undefined') ? localStorage : null);
  try {
    var raw = st && st.getItem(OUT_KEY), now = Date.now();
    if (raw) Object.entries(JSON.parse(raw)).forEach(function(kv) { if (kv[1] && kv[1].expires > now) m.set(kv[0], kv[1]); });
  } catch (e) {}
  return m;
}
export function saveBlobOut(map, store) {
  var st = store || ((typeof localStorage !== 'undefined') ? localStorage : null);
  try {
    var o = {}, now = Date.now();
    map.forEach(function(v, k) { if (v && v.expires > now) o[k] = v; });
    if (st) st.setItem(OUT_KEY, JSON.stringify(o));
  } catch (e) {}
}
// Reintentos de una bajada que falló (relé caído, sin internet): 30 s → 2 m → 8 m → 30 m → 30 m… hasta que el puntero caduque
export var FETCH_RETRY_MS = [30000, 120000, 480000, 1800000];
export function _fetchRetryDelay(tries) { return FETCH_RETRY_MS[Math.min(Math.max(0, tries - 1), FETCH_RETRY_MS.length - 1)]; }

// ---------- Fase C (2971): dedup local por huella — el que recibe recuerda qué blobs ya tiene (hash → dónde está) ----------
var SEEN_KEY = 'nexo_blob_seen', SEEN_MAX = 300;
export function loadBlobSeen(store) {
  var m = new Map(), st = store || ((typeof localStorage !== 'undefined') ? localStorage : null);
  try { var raw = st && st.getItem(SEEN_KEY); if (raw) Object.entries(JSON.parse(raw)).forEach(function(kv) { m.set(kv[0], kv[1]); }); } catch (e) {}
  return m;
}
export function saveBlobSeen(map, store) {
  var st = store || ((typeof localStorage !== 'undefined') ? localStorage : null);
  try {
    while (map.size > SEEN_MAX) map.delete(map.keys().next().value);
    var o = {}; map.forEach(function(v, k) { o[k] = v; });
    if (st) st.setItem(SEEN_KEY, JSON.stringify(o));
  } catch (e) {}
}
// ¿Puntero vigente y bien formado para REENVIAR POR REFERENCIA (el mismo blob ya vive en los relés: no se vuelve a subir)?
export function pointerReusable(ptr) { return !!ptr && typeof ptr === 'object' && validatePointer(ptr) === null; }

// ---------- Fase D (2972): la «CITA» para archivos > 5 MB (no caben en el buzón de archivos) a un contacto AUSENTE ----------
// El que tiene el archivo deja en el buzón del otro un AVISO chiquito (nombre, tamaño, id del mensaje); el otro, al despertar,
// pone un marcador en el chat, contesta «ya estoy» (+ toque FCM) y entra al toque mutuo; el archivo va por el flujo directo al coincidir.
export var CITA_MAX_BYTES = 1024 * 1024 * 1024;
export function validateCita(c) {
  if (!c || typeof c !== 'object' || c.v !== 1) return 'versión';
  if (typeof c.id !== 'string' || !/^[A-Za-z0-9_-]{4,64}$/.test(c.id)) return 'id';
  if (!Number.isInteger(c.bytes) || c.bytes < 1 || c.bytes > CITA_MAX_BYTES) return 'tamaño';
  if (c.name != null && (typeof c.name !== 'string' || c.name.length > 200)) return 'nombre';
  if (c.mime != null && (typeof c.mime !== 'string' || c.mime.length > 100)) return 'mime';
  return null;
}
export function citaIn(content, ctrl) {
  try {
    var a = (ctrl && ctrl.payload && ctrl.payload.attachment) ? ctrl.payload.attachment : null;
    if (!a && typeof content === 'string' && content.indexOf('"cita"') >= 0 && content.charAt(0) === '{') a = JSON.parse(content);
    if (a && a.type === 'attachment' && a.payload === 'cita' && a.cita && typeof a.cita === 'object') return a;
  } catch (e) {}
  return null;
}
var CITA_IN_KEY = 'nexo_cita_in', CITA_OUT_KEY = 'nexo_cita_out', CITA_TTL_MS = 7 * 86400000;
function _citaLoad(key) {
  var m = new Map(), st = (typeof localStorage !== 'undefined') ? localStorage : null;
  try { var raw = st && st.getItem(key), now = Date.now(); if (raw) Object.entries(JSON.parse(raw)).forEach(function(kv) { if (kv[1] && (kv[1].at || 0) + CITA_TTL_MS > now) m.set(kv[0], kv[1]); }); } catch (e) {}
  return m;
}
function _citaSave(key, map) { var st = (typeof localStorage !== 'undefined') ? localStorage : null; try { var o = {}; map.forEach(function(v, k) { o[k] = v; }); if (st) st.setItem(key, JSON.stringify(o)); } catch (e) {} }
export function loadCitaIn() { return _citaLoad(CITA_IN_KEY); }
export function saveCitaIn(m) { _citaSave(CITA_IN_KEY, m); }
export function loadCitaOut() { return _citaLoad(CITA_OUT_KEY); }
export function saveCitaOut(m) { _citaSave(CITA_OUT_KEY, m); }
