/**
 * e2e_crypto.js v1.1 — Cifrado de extremo a extremo de NEXO (WebCrypto). Protocolo 1 (clave fija por
 * pareja); el protocolo 2 (Double Ratchet) está en e2e_ratchet.js y usa e2eIdentityDH.
 * - Identidad: par ECDH P-256 por teléfono, guardado en el almacenamiento interno de la app
 *   (archivo nexo_e2e_identity.json). La clave pública se comparte; la privada no sale del teléfono.
 * - Clave por pareja: ECDH(mi privada, su pública) → HKDF-SHA256 (info con ambas públicas ordenadas)
 *   → AES-GCM 256. Cada mensaje lleva un IV aleatorio de 12 bytes.
 * - Formato: "E1:<pública del emisor>:<iv>:<datos cifrados>" (base64). Incluir la pública del emisor
 *   permite descifrar siempre (también el primer mensaje, antes de intercambiar claves).
 * Se cifra el contenido (texto, adjuntos); la información de entrega (quién, a quién, ids, acks) va
 * en claro porque la necesitan los puentes (jump) para encaminar.
 */
var IDENTITY_FILE = 'nexo_e2e_identity.json';
var PREFIX = 'E1:';

var _identity = null;      // { priv: CryptoKey, pubB64: string, sig: CryptoKey ECDSA (22-11, firmas del estado de los grupos) }
var _initPromise = null;
var _keyCache = new Map(); // pública del otro → CryptoKey AES-GCM

function _plugin() { return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }
function _subtle() { return (window.crypto && window.crypto.subtle) || null; }

function _bytesToB64(bytes) {
  var CH = 0x8000, s = '';
  for (var i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
  return btoa(s);
}
function _b64ToBytes(b64) {
  var bin = atob(b64), out = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function e2eAvailable() { return !!_subtle(); }

// A1 (análisis 07-12, pérdida de datos): ANTES cualquier error al leer la identidad (el plugin rechaza porque la clave del Keystore aún
// no está lista o hay un error de E/S, JSON roto, importKey) creaba un par NUEVO y lo guardaba ENCIMA, sin copia: todos los contactos
// tienen la pública vieja → todos los chats rotos (y el protocolo 2 se rehacía detrás). AHORA el par nuevo SOLO si el archivo NO existe;
// si existe y no se puede leer, se usa su copia (IDENTITY_BAK, la última que se leyó bien); si tampoco, el cifrado queda EN PAUSA (sin
// identidad: lo que se mande espera, nada sale en claro), se avisa al diagnóstico y se reintenta. Nunca se escribe encima.
var IDENTITY_BAK = 'nexo_e2e_identity.bak.json';
var RETRY_MS = [2000, 5000, 10000, 30000, 60000];
var _pause = null;    // { since, at, tries, err } mientras la identidad existe pero no se puede leer
var _retryT = null;

// { st: 'ok', id, content } | { st: 'none' } (no existe) | { st: 'fail', err } (existe y no se pudo leer o no sirve)
async function _readIdentity(pl, subtle, file) {
  var r;
  try { r = await pl.loadFromFile({ filename: file }); } catch (e) { return { st: 'fail', err: (e && e.message) || String(e) }; }
  if (!r || !r.exists) return { st: 'none' };
  try {
    var data = JSON.parse(r.content);
    if (!(data && data.priv && data.pub)) throw new Error('sin clave privada o pública');
    var priv = await subtle.importKey('jwk', data.priv, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
    return { st: 'ok', content: r.content, id: { priv: priv, pubB64: data.pub, sig: await _sigKey(data.priv), at: Number(data.createdAt) || 0 } };
  } catch (e) { return { st: 'fail', err: (e && e.message) || String(e) }; }
}
function _paused(err) {
  var first = !_pause, now = Date.now();
  _pause = _pause || { since: now, tries: 0 };
  _pause.at = now; _pause.tries++; _pause.err = err;
  console.warn('[E2E] Identidad en pausa (existe y no se pudo leer: ' + err + '); intento ' + _pause.tries + ', no se crea otra'); // i18n-ok: registro
  if (first) { try { window.dispatchEvent(new CustomEvent('nexo:diag:symptom', { detail: { kind: 'e2e_pausa', info: 'identidad: ' + err } })); } catch (e) {} }
  if (_retryT) clearTimeout(_retryT);
  _retryT = setTimeout(function() { _retryT = null; if (!_identity && !_initPromise) _attempt(); }, RETRY_MS[Math.min(_pause.tries - 1, RETRY_MS.length - 1)]);
  return null;
}
// ¿Cifrado en pausa? (la identidad existe pero aún no se pudo leer) → { since, tries, err } o null
export function e2eIdentityPaused() { return _pause && !_identity ? Object.assign({}, _pause) : null; }

// Cuándo se creó mi identidad (va con ella en la copia de la cuenta); 0 = no se sabe
export function e2eIdentidadDesde() { return (_identity && _identity.at) || 0; }

// Carga o crea la identidad. Idempotente; en pausa, cada llamada (como mucho una cada 2 s) vuelve a intentar leerla.
export function initE2E() {
  if (_initPromise) return _initPromise;
  if (_pause && !_identity && Date.now() - _pause.at < RETRY_MS[0]) return Promise.resolve(null);
  return _attempt();
}
function _attempt() {
  var p = _initPromise = (async function() {
    var subtle = _subtle();
    if (!subtle) { console.warn('[E2E] WebCrypto no disponible: sin cifrado'); return null; }
    var pl = _plugin();
    var canRead = pl && typeof pl.loadFromFile === 'function', canSave = pl && typeof pl.saveToFile === 'function';
    var a = canRead ? await _readIdentity(pl, subtle, IDENTITY_FILE) : { st: 'none' };
    var use = a.st === 'ok' ? a : null;
    if (!use && canRead) {
      var b = await _readIdentity(pl, subtle, IDENTITY_BAK);
      if (b.st === 'ok') {
        use = b;
        console.warn('[E2E] Identidad leída de su copia (' + (a.st === 'none' ? 'faltaba el archivo' : a.err) + ')'); // i18n-ok: registro
        // Solo se repone el archivo si NO existe; uno que existe y no se lee se deja como está
        if (a.st === 'none' && canSave) { try { await pl.saveToFile({ filename: IDENTITY_FILE, content: b.content }); } catch (e) {} }
      } else if (a.st === 'fail' || b.st === 'fail') return _paused(a.st === 'fail' ? a.err : 'falta el archivo y su copia no se pudo leer: ' + b.err); // i18n-ok: registro
    }
    if (use) {
      _identity = use.id; _pause = null;
      if (_retryT) { clearTimeout(_retryT); _retryT = null; }
      // La copia sigue a la última identidad que se leyó bien (también tras una recuperación con Fénix)
      if (use === a && canSave) {
        try { var bk = await pl.loadFromFile({ filename: IDENTITY_BAK }); if (!(bk && bk.exists && bk.content === a.content)) await pl.saveToFile({ filename: IDENTITY_BAK, content: a.content }); } catch (e) {}
      }
      console.log('[E2E] Identidad cargada, huella ' + (await e2eFingerprint(_identity.pubB64)));
      return _identity;
    }
    // No existe (ni su copia): primera vez en este teléfono
    var kp = await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    var pubRaw = new Uint8Array(await subtle.exportKey('raw', kp.publicKey));
    var privJwk = await subtle.exportKey('jwk', kp.privateKey);
    var pubB64 = _bytesToB64(pubRaw);
    _identity = { priv: kp.privateKey, pubB64: pubB64, sig: await _sigKey(privJwk), at: Date.now() };
    if (canSave) {
      var content = JSON.stringify({ v: 1, priv: privJwk, pub: pubB64, createdAt: Date.now() });
      try { await pl.saveToFile({ filename: IDENTITY_FILE, content: content }); await pl.saveToFile({ filename: IDENTITY_BAK, content: content }); }
      catch (e) { console.warn('[E2E] No se pudo guardar la identidad:', e && e.message); }
    }
    console.log('[E2E] Identidad nueva, huella ' + (await e2eFingerprint(pubB64)));
    return _identity;
  })();
  // En pausa: la próxima llamada vuelve a intentar (no se queda con el «sin identidad» para siempre)
  p.then(function(id) { if (!id && _pause && _initPromise === p) _initPromise = null; }, function() { if (_initPromise === p) _initPromise = null; });
  return p;
}

// 22-11 (grupos, G2): la MISMA clave de identidad, importada para FIRMAR (ECDSA P-256 + SHA-256) los cambios del estado de un grupo:
// sus contactos ya conocen esa pública (tarjetas), así que cualquier miembro comprueba quién hizo el cambio (group_state.gsVerify).
async function _sigKey(jwk) {
  try {
    var j = Object.assign({}, jwk); delete j.key_ops; delete j.alg;
    return await _subtle().importKey('jwk', j, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  } catch (e) { console.warn('[E2E] Sin clave de firma:', e && e.message); return null; } // i18n-ok: registro
}
// Firma (64 bytes r||s) de unos bytes con la identidad; null si no se puede
export async function e2eSign(bytes) {
  await initE2E();
  if (!_identity || !_identity.sig) return null;
  return new Uint8Array(await _subtle().sign({ name: 'ECDSA', hash: 'SHA-256' }, _identity.sig, bytes));
}

// F-104: firmas con la clave de una pareja (mi clave + un número, core/senal/pareja.js). La privada se lee del archivo solo aquí y no se queda
// en memoria (es raro: al señalar a alguien). null si no se puede.
export async function e2eFirmaPareja(numero, textos) {
  await initE2E();
  var pl = _plugin(), subtle = _subtle(), r = null; if (!_identity || !pl) return null;
  for (var f of [IDENTITY_FILE, IDENTITY_BAK]) { r = await _readIdentity(pl, subtle, f); if (r.st === 'ok' && r.id.pubB64 === _identity.pubB64) break; r = null; }
  if (!r) return null;
  var { parejaPrivada } = await import(/* webpackMode: "eager" */ '../core/senal/pareja.js'); // va dentro del mismo archivo de la app; se carga al firmar
  var key = await subtle.importKey('jwk', parejaPrivada(JSON.parse(r.content).priv.d, numero), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  return Promise.all(textos.map(async function(t) { return new Uint8Array(await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(t))); }));
}

export function e2eMyPublicKey() { return _identity ? _identity.pubB64 : null; }

// v1.1: ECDH con la clave de identidad (para el acuerdo inicial del protocolo 2, e2e_ratchet.js). La
// privada no sale de este módulo: solo se devuelve el secreto compartido (32 bytes).
export async function e2eIdentityDH(peerPubB64) {
  await initE2E();
  if (!_identity) throw new Error('E2E sin identidad');
  var subtle = _subtle();
  var peer = await subtle.importKey('raw', _b64ToBytes(peerPubB64), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  return new Uint8Array(await subtle.deriveBits({ name: 'ECDH', public: peer }, _identity.priv, 256));
}

// Auditoría C1 (ronda 2777): clave para FIRMAR las confirmaciones (✓✓/leído) con un contacto. Se deriva del secreto de
// la pareja (ECDH de las dos identidades, igual en los dos teléfonos) con una etiqueta propia, así que no se mezcla con
// otras derivaciones y se le puede dar a la parte nativa (modo cerrado) sin exponer el ECDH crudo.
async function _ackSubkey(peerPubB64) {
  var subtle = _subtle();
  var secret = await e2eIdentityDH(peerPubB64);
  var k = await subtle.importKey('raw', secret, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await subtle.sign('HMAC', k, new TextEncoder().encode('NEXO-ACK-v1')));
}
// La clave de firma del ack (base64) para dársela a la parte nativa (firma el ack del modo cerrado).
export async function e2eAckKey(peerPubB64) {
  if (!_subtle() || !peerPubB64) return '';
  try { return _bytesToB64(await _ackSubkey(peerPubB64)); } catch (e) { return ''; }
}
// Firma corta (MAC, base64 de 12 bytes) de una confirmación, ligada al tipo+msgId+los dos NEXO ID para que no se pueda
// reusar. El que recibe la confirmación la comprueba con esto; una falsa (sin firma o con firma que no cuadra) se ignora.
export async function e2eAckTag(peerPubB64, fields) {
  var subtle = _subtle();
  if (!subtle || !peerPubB64) return '';
  try {
    var sub = await _ackSubkey(peerPubB64);
    var k = await subtle.importKey('raw', sub, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    var mac = new Uint8Array(await subtle.sign('HMAC', k, new TextEncoder().encode('nexo-ack|' + fields)));
    return _bytesToB64(mac.subarray(0, 12));
  } catch (e) { return ''; }
}

// Huella legible de una clave pública (para comparar en persona): 5 grupos de 4 cifras hex
export async function e2eFingerprint(pubB64) {
  var subtle = _subtle();
  if (!subtle || !pubB64) return '';
  var h = new Uint8Array(await subtle.digest('SHA-256', _b64ToBytes(pubB64)));
  var hex = Array.prototype.map.call(h.subarray(0, 10), function(b) { return ('0' + b.toString(16)).slice(-2); }).join('').toUpperCase();
  return hex.match(/.{4}/g).join(' ');
}

export function e2eIsEncrypted(s) { return typeof s === 'string' && s.indexOf(PREFIX) === 0; }
export function e2eSenderKey(s) { return e2eIsEncrypted(s) ? s.split(':')[1] : null; }

async function _pairKey(peerPubB64) {
  var cached = _keyCache.get(peerPubB64);
  if (cached) return cached;
  var subtle = _subtle();
  await initE2E();
  if (!_identity) throw new Error('E2E sin identidad');
  var peer = await subtle.importKey('raw', _b64ToBytes(peerPubB64), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  var secret = await subtle.deriveBits({ name: 'ECDH', public: peer }, _identity.priv, 256);
  var hk = await subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey']);
  var pair = [_identity.pubB64, peerPubB64].sort().join('|');
  var key = await subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: new TextEncoder().encode('NEXO-E2E-v1|' + pair) },
    hk, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  _keyCache.set(peerPubB64, key);
  return key;
}

async function _encryptBytes(peerPubB64, bytes) {
  await initE2E();
  var key = await _pairKey(peerPubB64);
  var iv = window.crypto.getRandomValues(new Uint8Array(12));
  var ct = new Uint8Array(await _subtle().encrypt({ name: 'AES-GCM', iv: iv }, key, bytes));
  return PREFIX + _identity.pubB64 + ':' + _bytesToB64(iv) + ':' + _bytesToB64(ct);
}
async function _decryptBytes(packed) {
  var parts = packed.split(':');
  if (parts.length !== 4 || parts[0] + ':' !== PREFIX) throw new Error('Formato E2E no válido');
  var key = await _pairKey(parts[1]);
  var pt = await _subtle().decrypt({ name: 'AES-GCM', iv: _b64ToBytes(parts[2]) }, key, _b64ToBytes(parts[3]));
  return { bytes: new Uint8Array(pt), senderKey: parts[1] };
}

// v2729 (remitente sellado, Jump): sobre anónimo para un destinatario. Clave efímera nueva en cada sobre + la clave
// de identidad del destinatario (ECDH P-256 → HKDF → AES-256-GCM). A diferencia de E1, no lleva la clave del
// remitente: quien lo ve pasar (un puente) no sabe quién lo manda. Formato "S1:<efímera>:<iv>:<cifrado>"; datos
// adicionales: el destinatario (no se puede reenviar a otro).
var SEAL_PREFIX = 'S1:';
export async function e2eSealAnon(peerPubB64, text) {
  var subtle = _subtle();
  await initE2E();
  var eph = await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  var ephPub = new Uint8Array(await subtle.exportKey('raw', eph.publicKey));
  var peer = await subtle.importKey('raw', _b64ToBytes(peerPubB64), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  var key = await _sealKey(await subtle.deriveBits({ name: 'ECDH', public: peer }, eph.privateKey, 256), _bytesToB64(ephPub), peerPubB64);
  var iv = window.crypto.getRandomValues(new Uint8Array(12));
  var ct = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv: iv, additionalData: new TextEncoder().encode(peerPubB64) }, key, new TextEncoder().encode(String(text))));
  return SEAL_PREFIX + _bytesToB64(ephPub) + ':' + _bytesToB64(iv) + ':' + _bytesToB64(ct);
}
export async function e2eOpenAnon(packed) {
  var parts = String(packed || '').split(':');
  if (parts.length !== 4 || parts[0] + ':' !== SEAL_PREFIX) throw new Error('Sobre no válido');
  var subtle = _subtle();
  await initE2E();
  if (!_identity) throw new Error('E2E sin identidad');
  var eph = await subtle.importKey('raw', _b64ToBytes(parts[1]), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  var key = await _sealKey(await subtle.deriveBits({ name: 'ECDH', public: eph }, _identity.priv, 256), parts[1], _identity.pubB64);
  var pt = await subtle.decrypt({ name: 'AES-GCM', iv: _b64ToBytes(parts[2]), additionalData: new TextEncoder().encode(_identity.pubB64) }, key, _b64ToBytes(parts[3]));
  return new TextDecoder().decode(pt);
}
async function _sealKey(secret, ephPubB64, recipientPubB64) {
  var subtle = _subtle();
  var hk = await subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey']);
  return subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: new TextEncoder().encode('NEXO-SEAL-v1|' + ephPubB64 + '|' + recipientPubB64) },
    hk, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

// Texto (UTF-8) ↔ paquete cifrado
export function e2eEncryptText(peerPubB64, text) { return _encryptBytes(peerPubB64, new TextEncoder().encode(String(text))); }
export async function e2eDecryptText(packed) {
  var r = await _decryptBytes(packed);
  return { text: new TextDecoder().decode(r.bytes), senderKey: r.senderKey };
}
// Adjunto en base64 ↔ paquete cifrado (se cifran los bytes, no el texto base64)
export function e2eEncryptB64(peerPubB64, b64) { return _encryptBytes(peerPubB64, _b64ToBytes(b64)); }
export async function e2eDecryptToB64(packed) {
  var r = await _decryptBytes(packed);
  return { b64: _bytesToB64(r.bytes), senderKey: r.senderKey };
}
