/**
 * e2e_ratchet.js v1.1 — Protocolo 2 de cifrado de NEXO: el de Signal (X3DH + Double Ratchet) con WebCrypto.
 *
 * - Identidad: la de e2e_crypto.js (ECDH P-256, la del NEXO ID y las huellas ya aceptadas) + una clave de
 *   firma ECDSA P-256 que firma la "clave previa" (SPK). Paquete público (bundle): { ik, sk, spk, spkId, sig };
 *   viaja en el kx y en la tarjeta de contacto, así se puede escribir a quien nunca se ha conectado (Jump).
 * - Acuerdo inicial (X3DH sin claves de un solo uso): DH(IKa,SPKb) ‖ DH(EKa,IKb) ‖ DH(EKa,SPKb) → HKDF.
 * - Double Ratchet (especificación de Signal): cadena de envío/recepción con HMAC-SHA256, paso DH con cada
 *   respuesta, claves de mensajes saltados (orden distinto o perdidos). Cada mensaje: clave propia que se borra
 *   al usarla (secreto hacia delante) y renovación continua (si roban las claves de hoy, las de mañana no).
 * - Cada mensaje cifrado AES-GCM-256 con datos adicionales (AAD): identidades, cabecera y los datos del sobre
 *   (emisor | destino | id): no se pueden cambiar ni reenviar con otro id. Relleno de longitud antes de cifrar.
 * - Repeticiones: la clave de un mensaje se borra al usarlo; el primer mensaje (X3DH) se rechaza si su clave
 *   efímera ya se vio. Un reintento idéntico se reconoce (DUP) para poder confirmarlo sin mostrarlo dos veces.
 * - Estado en nexo_ratchet.json (fase 3: cifrado en reposo). Se guarda ANTES de entregar un texto cifrado:
 *   tras un cierre nunca se reutiliza una clave.
 * Formato: "E2:" + cabecera + ":" + datos cifrados (base64). Cabecera: dh.pn.n[.e | .ik.ek.spkId[.ct]] (base64 y números).
 * v1.1 — poscuántico (como el PQXDH de Signal): cada clave previa lleva también una clave ML-KEM-768 (estándar NIST
 *   FIPS 203) firmada; quien empieza encapsula un secreto con ella (ct en la cabecera inicial) y ese secreto entra en
 *   el acuerdo junto a los tres DH. Un ordenador cuántico futuro que rompa P-256 no puede descifrar lo grabado hoy
 *   sin romper también ML-KEM. Solo si el otro publicó su clave ML-KEM (builds anteriores: X3DH como siempre); una
 *   vez publicada no se vuelve al acuerdo clásico con esa identidad (un puente no puede quitarla para rebajarlo).
 * v1.2 — renovación poscuántica (SEG-PQ1): cada cierto tiempo entra un secreto ML-KEM-768 NUEVO en la raíz, junto al DH de un paso
 *   normal: quien robe el estado de un día y rompa después todos los DH deja de leer. Bloque «renovación poscuántica», más abajo.
 */
import { initE2E, e2eMyPublicKey, e2eIdentityDH, e2eSign } from './e2e_crypto.js';
import { ml_kem768 } from '@noble/post-quantum/ml-kem.js';

var STORE_FILE = 'nexo_ratchet.json';
var PQ_FILE = 'nexo_ratchet_pq.json'; // v1.1: claves ML-KEM de los contactos (1,6 KB cada una), aparte
// 3069 (dueño 13-11: «entender por qué fue el atasco y, si pasa, que se resuelva solo»): cada guardado lleva un número que
// sube (sv) y, DESPUÉS de guardar el estado, se apunta aparte en este archivo pequeño. Al arrancar, si el estado cargado tiene un
// número MENOR que el apuntado, el estado volvió atrás (lo del Nubia a las 12:32): se dice en el diagnóstico con cuántos
// guardados se perdieron y se abren sesiones nuevas con todos (ver _selfRollback).
var HW_FILE = 'nexo_ratchet_hw.json';
var PREFIX = 'E2:';
var MAX_SKIP = 1000;          // mensajes saltados como máximo en una cadena
var MAX_SKIPPED_KEYS = 300;   // claves de mensajes aún no recibidos guardadas por sesión
// 3029 (diagnóstico A55 12-11: «No se pudo descifrar el archivo fxs_…_27fd» ×25 y el emisor reenviando sin fin): las claves
// públicas de cadenas ANTERIORES del otro se recuerdan para reconocer una repetición (DUP → se confirma). Con solo 5, algo
// recibido hace más de 5 vueltas de conversación se tomaba como un paso nuevo del ratchet → «no se pudo descifrar» → sin
// confirmación → el otro lo reenviaba para siempre. Una clave nueva de verdad es aleatoria: nunca coincide con una vieja.
var OLD_DHR_MAX = 120;
// Se guarda solo el principio de cada clave (24 caracteres ≈ 144 bits: sin choques en la práctica) para no agrandar el
// almacén, que se reescribe en cada mensaje. Las de builds anteriores (clave entera) también se reconocen.
function _dhTag(dh) { return String(dh || '').substring(0, 24); }
function _isOldDhr(s, dh) { var o = s.oldDhr || []; return o.indexOf(dh) >= 0 || o.indexOf(_dhTag(dh)) >= 0; }
var MAX_SESSIONS_PER_KEY = 3; // por contacto y clave de identidad (inicios simultáneos)
var MAX_KEYS_PER_PEER = 2;    // claves de identidad distintas a la vez por contacto (una aceptada + una pendiente)
var SPK_ROTATE_MS = 30 * 86400000;
var SEEN_EK_MAX = 1000;
var RECENT_MAX = 200;
// 3067 (diagnóstico del S24 13-11: el Nubia se reinició en plena videollamada y 8 min de «Mensaje ya recibido»): si el
// estado guardado de un contacto vuelve ATRÁS (reinicio con una copia anterior), su teléfono reutiliza números de mensaje que
// aquí ya se recibieron: mismas claves, OTRO contenido. Antes se tiraba como repetición (DUP) para siempre y él tampoco podía
// leer lo nuevo de aquí. Ahora cada sesión recuerda los últimos números recibidos con una huella del contenido (8 letras de
// la etiqueta de autenticación): mismo número con otra huella = desfase seguro (no una repetición) → la sesión queda
// retirada para enviar y lo siguiente que se le mande abre una sesión NUEVA (X3DH con su paquete de claves); al leerla, su
// teléfono pasa a ella y todo vuelve a llegar. Si la huella ya se olvidó: de cada cadena anterior se guarda cuántos mensajes
// dijo él haber mandado en ella (pn al cambiar de cadena); un número MAYOR en esa cadena vieja es imposible para un teléfono
// al día (lo tardío o repetido siempre es menor) → también desfase. Sin falsos avisos: una repetición nunca da ninguna de las dos.
var RX_MAX = 48;                    // números recibidos que recuerda cada sesión (≈1 KB)
var OLD_N_MAX = 8;                  // largo de las últimas cadenas anteriores
var REKEY_EVERY_MS = 10 * 60000;    // como mucho una sesión nueva por desfase cada 10 min por contacto
var _rekeyAt = {};                  // nx → hora de la última sesión nueva por desfase
function _rxKey(h) { return String(h.dh || '').substring(1, 7) + '.' + h.n + '='; }
function _rxTag(ct) { return _b64(ct.subarray(Math.max(0, ct.length - 6))); }
function _rxNote(s, h, ct) {
  var k = _rxKey(h);
  s.rx = (s.rx || []).filter(function(x) { return x.indexOf(k) !== 0; });
  s.rx.push(k + _rxTag(ct));
  if (s.rx.length > RX_MAX) s.rx = s.rx.slice(-RX_MAX);
}
// 'diff': ese número ya llegó con OTRO contenido; 'same': repetición del mismo; null: no se sabe
function _rxCheck(s, h, ct) {
  var k = _rxKey(h), e = (s.rx || []).filter(function(x) { return x.indexOf(k) === 0; })[0];
  if (!e) return null;
  return e.substring(k.length) === _rxTag(ct) ? 'same' : 'diff';
}
function _oldLen(s, dh) { var t = _dhTag(dh), e = (s.oldN || []).filter(function(x) { return x[0] === t; })[0]; return e ? e[1] : -1; }
function _dupOrDesync(s, h, ct) {
  var c = _rxCheck(s, h, ct), e, len = h.dh !== s.dhr ? _oldLen(s, h.dh) : -1;
  if (c === 'diff') e = _err('Número de mensaje ya usado con otro contenido: su estado de cifrado volvió atrás', 'DESYNC');
  else if (c === null && len >= 0 && h.n >= len) e = _err('Mensaje nº ' + h.n + ' en una cadena suya que terminó en ' + len + ': su estado de cifrado volvió atrás', 'DESYNC');
  else e = _err('Mensaje ya recibido', 'DUP');
  e.sid = s.id;
  return e;
}
var RECENT_MAX_CHARS = 65536;

var _store = null;
var _initP = null;
var _hwLoaded = null;     // 3069: lo apuntado en HW_FILE al arrancar
var _rollback = null;     // 3069: { lost, since } si el estado se cargó atrasado
var _lock = Promise.resolve();
var _recent = new Map(); // texto cifrado → resultado (reintentos idénticos)

function _subtle() { return (typeof window !== 'undefined' && window.crypto && window.crypto.subtle) || null; }
function _plugin() { return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }
function _nid(id) { return (id || '').toString().toLowerCase().trim(); }
function _b64(bytes) {
  var CH = 0x8000, s = '';
  for (var i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
  return btoa(s);
}
function _unb64(b64) {
  var bin = atob(b64), out = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function _cat() {
  var len = 0, i;
  for (i = 0; i < arguments.length; i++) len += arguments[i].length;
  var out = new Uint8Array(len), o = 0;
  for (i = 0; i < arguments.length; i++) { out.set(arguments[i], o); o += arguments[i].length; }
  return out;
}
function _utf8(s) { return new TextEncoder().encode(s); }
function _err(msg, code) { var e = new Error(msg); e.code = code; return e; }
// Serializa todas las operaciones (el estado es uno solo)
function _serial(fn) {
  var run = _lock.then(fn, fn);
  _lock = run.catch(function() {});
  return run;
}

// ---------- primitivas ----------
async function _hkdf(ikm, salt, info, bytes) {
  var k = await _subtle().importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await _subtle().deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: salt, info: _utf8(info) }, k, bytes * 8));
}
async function _hmac(key, data) {
  var k = await _subtle().importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await _subtle().sign('HMAC', k, data));
}
async function _genDH() {
  var kp = await _subtle().generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  return { priv: await _subtle().exportKey('jwk', kp.privateKey), pub: _b64(new Uint8Array(await _subtle().exportKey('raw', kp.publicKey))) };
}
async function _dh(privJwk, pubB64) {
  var priv = await _subtle().importKey('jwk', privJwk, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
  var pub = await _subtle().importKey('raw', _unb64(pubB64), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  return new Uint8Array(await _subtle().deriveBits({ name: 'ECDH', public: pub }, priv, 256));
}
async function _kdfRK(rkB64, dhOut) {
  var o = await _hkdf(dhOut, _unb64(rkB64), 'NEXO-RK-v2', 64);
  return { rk: _b64(o.subarray(0, 32)), ck: _b64(o.subarray(32)) };
}
// Con el secreto ML-KEM de una época dentro (S): el mismo paso con otra etiqueta; hay que romper los dos
async function _kdfPQ(rkB64, dhOut, S) {
  var o = await _hkdf(_cat(dhOut, _unb64(S)), _unb64(rkB64), 'NEXO-RK-PQ-v1', 64);
  return { rk: _b64(o.subarray(0, 32)), ck: _b64(o.subarray(32)) };
}
async function _kdfCK(ckB64) {
  var ck = _unb64(ckB64);
  return { mk: _b64(await _hmac(ck, new Uint8Array([1]))), ck: _b64(await _hmac(ck, new Uint8Array([2]))) };
}
async function _seal(mkB64, plain, aad) {
  var o = await _hkdf(_unb64(mkB64), new Uint8Array(32), 'NEXO-MK-v2', 44);
  var key = await _subtle().importKey('raw', o.subarray(0, 32), 'AES-GCM', false, ['encrypt']);
  return new Uint8Array(await _subtle().encrypt({ name: 'AES-GCM', iv: o.subarray(32), additionalData: aad }, key, plain));
}
async function _open(mkB64, ct, aad) {
  var o = await _hkdf(_unb64(mkB64), new Uint8Array(32), 'NEXO-MK-v2', 44);
  var key = await _subtle().importKey('raw', o.subarray(0, 32), 'AES-GCM', false, ['decrypt']);
  return new Uint8Array(await _subtle().decrypt({ name: 'AES-GCM', iv: o.subarray(32), additionalData: aad }, key, ct));
}

// ---------- relleno (la longitud no delata el contenido) ----------
// Hasta 4 KB: múltiplos de 160 bytes (como Signal en textos); más: "Padmé" (≤12 % de más)
function _padLen(n) {
  if (n <= 4096) return Math.ceil(n / 160) * 160;
  var e = Math.floor(Math.log2(n)), s = Math.floor(Math.log2(e)) + 1, z = e - s, m = Math.pow(2, z) - 1;
  return (n + m) & ~m;
}
export function ratchetPad(bytes) {
  var out = new Uint8Array(_padLen(bytes.length + 1));
  out.set(bytes); out[bytes.length] = 0x80;
  return out;
}
export function ratchetUnpad(bytes) {
  var i = bytes.length - 1;
  while (i >= 0 && bytes[i] === 0) i--;
  if (i < 0 || bytes[i] !== 0x80) throw _err('Relleno no válido', 'BAD');
  return bytes.subarray(0, i);
}

// ---------- almacén ----------
var _pqDirty = false;
// El estado se guarda con cada mensaje: las claves ML-KEM de los contactos van en otro archivo que solo se escribe
// cuando cambian (si no, cada mensaje reescribiría 1,6 KB por contacto)
async function _save() {
  var pl = _plugin();
  if (!pl || typeof pl.saveToFile !== 'function') return;
  var peers = {}, pq = {};
  Object.keys(_store.peers).forEach(function(nx) {
    var p = _store.peers[nx];
    if (!p.pq) { peers[nx] = p; return; }
    pq[nx] = { spkId: p.spkId, pq: p.pq, pqSig: p.pqSig };
    var c = Object.assign({}, p); delete c.pq; delete c.pqSig;
    peers[nx] = c;
  });
  if (_pqDirty) { _pqDirty = false; await pl.saveToFile({ filename: PQ_FILE, content: JSON.stringify(pq) }); }
  _store.sv = (_store.sv || 0) + 1;
  _store.at = Date.now();
  await pl.saveToFile({ filename: STORE_FILE, content: JSON.stringify(Object.assign({}, _store, { peers: peers })) });
  await pl.saveToFile({ filename: HW_FILE, content: JSON.stringify({ sv: _store.sv, at: _store.at }) }); // 3069: después del estado
}

// F-292: varios mensajes seguidos se abren uno tras otro y se guardan con UNA escritura, que lleva el estado de todos (antes, dos archivos por mensaje,
// ~180 ms: 16 textos tardaban 3 s en aparecer). Va al final de lo que ya esperaba turno; ninguno se entrega hasta que está en el disco.
var _junto = null;
function _guardaJunto() {
  if (!_junto) { _junto = _serial(function() { _junto = null; return _save(); }); _junto.catch(function() {}); }
  return _junto;
}

async function _newSpk(id) {
  var kp = await _genDH();
  var sig = await _signSpk(id, kp.pub);
  var spk = { id: id, priv: kp.priv, pub: kp.pub, sig: sig, ts: Date.now() };
  await _addPq(spk);
  return spk;
}
// v1.1: clave ML-KEM-768 de esta clave previa, firmada con la de firma (como la SPK)
async function _addPq(spk) {
  var k = ml_kem768.keygen();
  spk.pq = _b64(k.publicKey);
  spk.pqPriv = _b64(k.secretKey);
  spk.pqSig = await _signData('NEXO-PQ|' + spk.id + '|' + spk.pq + '|' + e2eMyPublicKey());
}
async function _signData(text) {
  var priv = await _subtle().importKey('jwk', _store.sign.priv, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  return _b64(new Uint8Array(await _subtle().sign({ name: 'ECDSA', hash: 'SHA-256' }, priv, _utf8(text))));
}
async function _signSpk(id, spkPub) {
  var priv = await _subtle().importKey('jwk', _store.sign.priv, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  var data = _utf8('NEXO-SPK|' + id + '|' + spkPub + '|' + e2eMyPublicKey());
  return _b64(new Uint8Array(await _subtle().sign({ name: 'ECDSA', hash: 'SHA-256' }, priv, data)));
}


// A1 (análisis 07-12, pérdida de datos): ANTES, si fallaba la lectura de este estado (el plugin rechaza: Keystore aún no listo, error de
// E/S) o la identidad no era la de siempre (la que e2e_crypto pisaba), se rehacía TODO (clave de firma, claves previas, sesiones) y se
// guardaba encima. AHORA: lectura que falla o sin identidad = protocolo 2 EN PAUSA (nada se escribe; lo que se mande espera) y se
// reintenta en la próxima llamada; solo un estado que ya no sirve (no es JSON, de otra identidad) se rehace, y antes se copia a STORE_BAK.
var STORE_BAK = 'nexo_ratchet.bak.json';
var _rPause = null; // { since, at, tries, err }
function _rPaused(err, quiet) {
  var first = !_rPause, now = Date.now();
  _rPause = _rPause || { since: now, tries: 0 };
  _rPause.at = now; _rPause.tries++; _rPause.err = err;
  _store = null;
  console.warn('[E2E] Protocolo 2 en pausa (' + err + '): su estado no se toca; se reintenta'); // i18n-ok: registro
  if (first && !quiet) { try { window.dispatchEvent(new CustomEvent('nexo:diag:symptom', { detail: { kind: 'e2e_pausa', info: 'protocolo 2: ' + err } })); } catch (e) {} }
  return null;
}
export function ratchetInit() {
  if (_initP) return _initP;
  if (_rPause && Date.now() - _rPause.at < 2000) return Promise.resolve(null);
  var initP = _initP = (async function() {
    if (!_subtle()) return null;
    await initE2E();
    var ik = e2eMyPublicKey();
    if (!ik) return _rPaused('sin identidad', true); // e2e_crypto ya avisó
    var pl = _plugin(), raw = null;
    if (pl && typeof pl.loadFromFile === 'function') {
      var r;
      try { r = await pl.loadFromFile({ filename: STORE_FILE }); } catch (e) { return _rPaused((e && e.message) || String(e)); }
      if (r && r.exists) {
        raw = String(r.content || '');
        try { _store = JSON.parse(raw); } catch (e) { _store = null; console.warn('[E2E] El estado del protocolo 2 no es JSON: se rehace (copia en ' + STORE_BAK + ')'); } // i18n-ok: registro
      }
      if (_store) {
        try { var rh = await pl.loadFromFile({ filename: HW_FILE }); _hwLoaded = rh && rh.exists && rh.content ? JSON.parse(rh.content) : null; } catch (eh) { _hwLoaded = null; } // 3069
        var rq;
        // Las claves ML-KEM de los contactos: si no se pueden LEER, tampoco se sigue (el próximo guardado las pisaría con las de memoria)
        try { rq = await pl.loadFromFile({ filename: PQ_FILE }); } catch (e) { return _rPaused('claves ML-KEM: ' + ((e && e.message) || e)); }
        try {
          var pqs = (rq && rq.exists && rq.content) ? JSON.parse(rq.content) : {};
          Object.keys(pqs).forEach(function(nx) {
            var p = _store.peers && _store.peers[nx];
            if (p && p.spkId === pqs[nx].spkId) { p.pq = pqs[nx].pq; p.pqSig = pqs[nx].pqSig; }
          });
        } catch (e) { console.warn('[E2E] Claves ML-KEM de los contactos ilegibles (llegan otra vez con su paquete):', e && e.message); } // i18n-ok: registro
      }
    }
    if (_store && _store.v === 1 && _store.ik === ik) await _selfRollback(); // 3069
    if (!_store || _store.v !== 1 || _store.ik !== ik) {
      // Primera vez, o un estado que ya no sirve (dañado, o de otra identidad tras recuperar la cuenta): todo nuevo, con copia del de antes
      if (raw !== null) {
        try { await pl.saveToFile({ filename: STORE_BAK, content: raw }); } catch (e) { return _rPaused('no se pudo copiar el estado anterior: ' + ((e && e.message) || e)); }
      }
      var skp = await _subtle().generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
      _store = {
        v: 1, ik: e2eMyPublicKey(),
        sign: { priv: await _subtle().exportKey('jwk', skp.privateKey), pub: _b64(new Uint8Array(await _subtle().exportKey('raw', skp.publicKey))) },
        spks: [], peers: {}, sessions: {}, seenEk: {}
      };
      _store.spks.push(await _newSpk(1));
      await _save();
      console.log('[E2E] Protocolo 2 listo (claves nuevas)');
    } else if (!_store.spks[0].pq) {
      // v1.1: estado de una build anterior: la clave previa actual recibe su clave ML-KEM
      await _addPq(_store.spks[0]);
      await _save();
      console.log('[E2E] Clave poscuántica (ML-KEM-768) añadida');
    } else if (Date.now() - _store.spks[0].ts > SPK_ROTATE_MS) {
      // Clave previa nueva cada 30 días; las dos anteriores se guardan para primeros mensajes atrasados
      _store.spks.unshift(await _newSpk(_store.spks[0].id + 1));
      _store.spks = _store.spks.slice(0, 3);
      await _save();
    }
    // Decisión del dueño 23-11 (1A, auditoría punto 20): mi identidad CERTIFICA mi clave de firma. Sin esto, cualquiera que conociera
    // mi clave pública (es pública) podía fabricar un paquete «mío» con otra clave de firma y otra clave previa: dejaba mis chats sin
    // poder descifrarse y, con Fénix Entorno, servía para falsificar atestaciones. Se hace una vez (y al cambiar de identidad).
    if (_store && (!_store.sign.cert || _store.sign.certIk !== _store.ik)) {
      try {
        var cb = await e2eSign(_utf8(IKSK_TAG + _store.ik + '|' + _store.sign.pub));
        if (cb) { _store.sign.cert = _b64(cb); _store.sign.certIk = _store.ik; await _save(); }
      } catch (ec) { console.warn('[E2E] No se pudo certificar la clave de firma:', ec && ec.message); }
    }
    // Paquetes de contactos guardados SIN certificado (de antes de este cambio): no se usan para empezar sesiones nuevas (las vivas
    // siguen). Su paquete bueno, ya certificado, llega en el próximo intercambio de claves.
    if (_store && _store.peers) Object.keys(_store.peers).forEach(function(nx) { if (!_store.peers[nx].c) delete _store.peers[nx]; });
    _rPause = null;
    return _store;
  })();
  // En pausa: la próxima llamada lo vuelve a intentar
  initP.then(function(st) { if (!st && _rPause && _initP === initP) _initP = null; }, function() { if (_initP === initP) _initP = null; });
  return initP;
}

var IKSK_TAG = 'NEXO-IKSK-v1|';
// ¿La identidad ik certifica la clave de firma sk? (firma ECDSA P-256 de la identidad sobre «NEXO-IKSK-v1|ik|sk»)
async function _certOk(ik, sk, c) {
  try {
    if (typeof c !== 'string' || c.length > 200) return false;
    var pub = await _subtle().importKey('raw', _unb64(ik), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    return await _subtle().verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, _unb64(c), _utf8(IKSK_TAG + ik + '|' + sk));
  } catch (e) { return false; }
}

// withPq: incluir la clave ML-KEM (1,6 KB): no hace falta repetirla a quien ya la tiene (ratchetPeerPqId)
export async function ratchetMyBundle(withPq) {
  await ratchetInit();
  if (!_store) return null;
  var s = _store.spks[0];
  var b = { v: 2, ik: _store.ik, sk: _store.sign.pub, spk: s.pub, spkId: s.id, sig: s.sig };
  if (_store.sign.cert) b.c = _store.sign.cert; // 1A: certificado de la identidad sobre la clave de firma
  if (s.pq && withPq !== false) { b.pq = s.pq; b.pqSig = s.pqSig; }
  return b;
}
// Id de mi clave previa actual (la ML-KEM va con ella)
export function ratchetMyPqId() { return _store && _store.spks[0] && _store.spks[0].pq ? _store.spks[0].id : 0; }
// Id de la clave ML-KEM que tengo guardada de ese contacto (0: ninguna): se le dice en el kx para que no la repita
export function ratchetPeerPqId(nexoId) { var p = _store && _store.peers[_nid(nexoId)]; return p && p.pq ? p.spkId : 0; }

function _validBundle(b) {
  var k = /^[A-Za-z0-9+/=]{80,100}$/;
  return b && k.test(b.ik || '') && k.test(b.sk || '') && k.test(b.spk || '') && typeof b.sig === 'string' && b.sig.length < 200 && b.spkId > 0 &&
    typeof b.c === 'string' && b.c.length < 200; // 1A (23-11): sin certificado de la identidad, el paquete no vale
}

// Guarda el paquete público de un contacto si la firma es válida. La confianza en b.ik la decide quien llama.
export function ratchetNotePeerBundle(nexoId, b) {
  return _serial(async function() {
    await ratchetInit();
    var nx = _nid(nexoId);
    if (!_store || !nx || !_validBundle(b)) return false;
    var cur = _store.peers[nx];
    var hasPq = typeof b.pq === 'string' && b.pq.length === 1580 && typeof b.pqSig === 'string' && b.pqSig.length < 200;
    // 1A (23-11): antes que nada, la identidad tiene que certificar la clave de firma que trae el paquete (si no, cualquiera que conozca
    // la clave pública de este contacto fabricaba un paquete «suyo»). Y «el mismo paquete» exige también la misma clave de firma.
    if (!(await _certOk(b.ik, b.sk, b.c))) { console.warn('[E2E] Paquete de claves de ' + nx + ' sin certificado válido de su identidad: descartado'); return false; }
    var same = cur && cur.ik === b.ik && cur.sk === b.sk && cur.spk === b.spk && cur.spkId === b.spkId;
    if (same && (cur.pq || !hasPq)) return true;
    var pub = await _subtle().importKey('raw', _unb64(b.sk), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    var ok = same || await _subtle().verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, _unb64(b.sig), _utf8('NEXO-SPK|' + b.spkId + '|' + b.spk + '|' + b.ik));
    if (!ok) { console.warn('[E2E] Paquete de claves de ' + nx + ' con firma no válida: descartado'); return false; }
    var pq = null;
    if (hasPq && await _subtle().verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, _unb64(b.pqSig), _utf8('NEXO-PQ|' + b.spkId + '|' + b.pq + '|' + b.ik))) pq = b.pq;
    else if (hasPq) console.warn('[E2E] Clave poscuántica de ' + nx + ' con firma no válida: no se usa');
    // Sin la ML-KEM (paquete sin ella o de otra clave previa): si esa identidad ya la publicó, este paquete no sirve
    // para empezar sesiones (rebaja al acuerdo clásico) salvo que sea la misma clave previa que ya teníamos
    if (!pq && cur && cur.ik === b.ik && cur.pqSeen) {
      if (same) return true;
      console.warn('[E2E] Paquete de ' + nx + ' sin clave poscuántica (ya la había publicado): no se usa');
      return false;
    }
    if (same && !pq) return true;
    _store.peers[nx] = { ik: b.ik, sk: b.sk, spk: b.spk, spkId: b.spkId, sig: b.sig, c: b.c, ts: Date.now() };
    if (pq) { _store.peers[nx].pq = pq; _store.peers[nx].pqSig = b.pqSig; _store.peers[nx].pqSeen = 1; _pqDirty = true; }
    else if (cur && cur.pq) _pqDirty = true; // la que había se va
    else if (cur && cur.ik === b.ik && cur.pqSeen) _store.peers[nx].pqSeen = 1;
    // Sesiones iniciadas sin respuesta con otra clave previa (rotada, o el otro perdió su estado): ya no se
    // envía por ellas (podría no entenderlas); se empieza otra con el paquete nuevo. Se guardan para recibir.
    _sessionsFor(nx).forEach(function(x) { if (x.rik === b.ik && x.pending && x.dhr !== b.spk) x.stale = true; });
    await _save();
    return true;
  });
}

export function ratchetPeerBundle(nexoId) {
  var p = _store && _store.peers[_nid(nexoId)];
  if (!p) return null;
  var b = { v: 2, ik: p.ik, sk: p.sk, spk: p.spk, spkId: p.spkId, sig: p.sig, c: p.c };
  if (p.pq) { b.pq = p.pq; b.pqSig = p.pqSig; }
  return b;
}

// ¿La sesión con la que se cifra ahora para ese contacto y clave empezó con el acuerdo poscuántico?
export function ratchetSessionPq(nexoId, peerIk) {
  var list = (_store && _store.sessions[_nid(nexoId)]) || [];
  var s = list.filter(function(x) { return x.rik === peerIk && x.cks && !x.stale; })[0];
  return !!(s && s.pq);
}

export function ratchetIsE2(s) { return typeof s === 'string' && s.indexOf(PREFIX) === 0; }

// ¿Hay con qué cifrar para este contacto y clave? (sesión con envío o paquete público)
export function ratchetCanEncrypt(nexoId, peerIk) {
  if (!_store) return false;
  var nx = _nid(nexoId);
  var list = (_store.sessions[nx] || []).filter(function(s) { return s.rik === peerIk && s.cks && !s.stale && !s.retired; });
  var p = _store.peers[nx];
  return list.length > 0 || !!(p && p.ik === peerIk);
}

// ---------- sesiones ----------
function _sessionsFor(nx) { return (_store.sessions[nx] = _store.sessions[nx] || []); }

function _keepSession(nx, s) {
  var list = _sessionsFor(nx).filter(function(x) { return x !== s && x.id !== s.id; });
  list.unshift(s);
  // Límite por clave de identidad y número de claves distintas. Las claves a las que ya hemos enviado
  // (aceptadas por el usuario) tienen prioridad: un impostor con claves nuevas no echa las sesiones buenas.
  var keys = [];
  list.forEach(function(x) { if (x.sent && keys.indexOf(x.rik) < 0) keys.push(x.rik); });
  list.forEach(function(x) { if (keys.indexOf(x.rik) < 0) keys.push(x.rik); });
  keys = keys.slice(0, MAX_KEYS_PER_PEER);
  var byKey = {}, out = [];
  list.forEach(function(x) {
    byKey[x.rik] = byKey[x.rik] || 0;
    if (byKey[x.rik] < MAX_SESSIONS_PER_KEY && keys.indexOf(x.rik) >= 0) { byKey[x.rik]++; out.push(x); }
  });
  _store.sessions[nx] = out;
}

async function _initiate(nx, peer) {
  var ek = await _genDH();
  var dh1 = await e2eIdentityDH(peer.spk);
  var dh2 = await _dh(ek.priv, peer.ik);
  var dh3 = await _dh(ek.priv, peer.spk);
  // v1.1: con su clave ML-KEM, el secreto encapsulado entra también (híbrido: hay que romper los dos)
  var kem = peer.pq ? ml_kem768.encapsulate(_unb64(peer.pq)) : null;
  var sk = kem
    ? await _hkdf(_cat(new Uint8Array(32).fill(0xff), dh1, dh2, dh3, kem.sharedSecret), new Uint8Array(32), 'NEXO-PQXDH-v1', 32)
    : await _hkdf(_cat(new Uint8Array(32).fill(0xff), dh1, dh2, dh3), new Uint8Array(32), 'NEXO-X3DH-v2', 32);
  var dhs = await _genDH();
  var r = await _kdfRK(_b64(sk), await _dh(dhs.priv, peer.spk));
  return {
    id: 'i' + ek.pub.substring(0, 16), rik: peer.ik, ad: _store.ik + '|' + peer.ik,
    rk: r.rk, dhs: dhs, dhr: peer.spk, cks: r.ck, ckr: null, ns: 0, nr: 0, pn: 0,
    skipped: {}, skippedOrder: [], pending: { ik: _store.ik, ek: ek.pub, spkId: peer.spkId, ct: kem ? _b64(kem.cipherText) : undefined }, ek: ek.pub, created: Date.now(), pq: kem ? 1 : undefined
  };
}

async function _respond(nx, h) {
  var spk = _store.spks.filter(function(x) { return x.id === h.spkId; })[0];
  if (!spk) throw _err('Clave previa desconocida', 'BAD');
  var dh1 = await _dh(spk.priv, h.ik);
  var dh2 = await e2eIdentityDH(h.ek);
  var dh3 = await _dh(spk.priv, h.ek);
  var sk;
  if (h.ct) {
    if (!spk.pqPriv) throw _err('Sin clave poscuántica para esa clave previa', 'BAD');
    var ss = ml_kem768.decapsulate(_unb64(h.ct), _unb64(spk.pqPriv));
    sk = await _hkdf(_cat(new Uint8Array(32).fill(0xff), dh1, dh2, dh3, ss), new Uint8Array(32), 'NEXO-PQXDH-v1', 32);
  } else sk = await _hkdf(_cat(new Uint8Array(32).fill(0xff), dh1, dh2, dh3), new Uint8Array(32), 'NEXO-X3DH-v2', 32);
  return {
    pq: h.ct ? 1 : undefined,
    id: 'r' + h.ek.substring(0, 16), rik: h.ik, ad: h.ik + '|' + _store.ik,
    rk: _b64(sk), dhs: { priv: spk.priv, pub: spk.pub }, dhr: null, cks: null, ckr: null, ns: 0, nr: 0, pn: 0,
    skipped: {}, skippedOrder: [], pending: null, ek: h.ek, created: Date.now()
  };
}

function _headerStr(h) {
  var s = h.dh + '.' + h.pn + '.' + h.n;
  if (h.ik) s += '.' + h.ik + '.' + h.ek + '.' + h.spkId;
  if (h.ik && h.ct) s += '.' + h.ct;
  if (!h.ik && h.e) s += '.' + h.e;
  return s;
}
function _parse(packed) {
  if (!ratchetIsE2(packed)) throw _err('No es protocolo 2', 'BAD');
  var parts = packed.substring(PREFIX.length).split(':');
  if (parts.length !== 2) throw _err('Formato no válido', 'BAD');
  var f = parts[0].split('.');
  if (f.length !== 3 && f.length !== 4 && f.length !== 6 && f.length !== 7) throw _err('Cabecera no válida', 'BAD');
  var h = { dh: f[0], pn: parseInt(f[1], 10), n: parseInt(f[2], 10) };
  if (f.length === 4) { if (!/^[1-9][0-9]{0,6}$/.test(f[3])) throw _err('Cabecera no válida', 'BAD'); h.e = parseInt(f[3], 10); }
  if (f.length >= 6) { h.ik = f[3]; h.ek = f[4]; h.spkId = parseInt(f[5], 10); }
  if (f.length === 7) { h.ct = f[6]; if (h.ct.length !== 1452) throw _err('Cabecera no válida', 'BAD'); }
  if (!(h.pn >= 0) || !(h.n >= 0) || h.n > 1e7 || h.pn > 1e7) throw _err('Cabecera no válida', 'BAD');
  return { h: h, hs: parts[0], ct: _unb64(parts[1]) };
}
function _aad(s, hs, outerAd) { return _utf8('NEXO2|' + s.ad + '|' + hs + '|' + (outerAd || '')); }

async function _skip(s, until) {
  if (!s.ckr) return;
  if (until - s.nr > MAX_SKIP) throw _err('Demasiados mensajes saltados', 'BAD');
  while (s.nr < until) {
    var r = await _kdfCK(s.ckr);
    s.ckr = r.ck;
    var key = s.dhr + '|' + s.nr;
    s.skipped[key] = r.mk;
    s.skippedOrder.push(key);
    s.nr++;
  }
  while (s.skippedOrder.length > MAX_SKIPPED_KEYS) delete s.skipped[s.skippedOrder.shift()];
}

// ---------- renovación poscuántica (SEG-PQ1) ----------
// s.q = { di, e, at (oferta), f (última época hecha), n, av, sem | m, h | S }. Ofrece solo quien abrió la sesión (id «i…»); el otro («r…») contesta.
//   0 «lo entiendo» (r → i, una vez al día hasta la primera oferta: quien tiene una versión anterior nunca recibe una oferta ni una cabecera con época)
//   1 oferta { e, ek }: quien ofrece guarda solo la semilla · 2 respuesta { e, ct, ok }: quien contesta guarda S (y la moneda m, para
//   repetir la MISMA respuesta si la misma oferta llega otra vez) · 3 aviso vacío: que el otro dé el paso ya y borre S.
// Quien ofreció mezcla S en su siguiente paso de ENVÍO y pone la época en la cabecera de toda esa cadena; el otro, al recibirla. S,
// semilla y moneda se borran al usarse. Van dentro de la sesión, cifradas: la app solo las lleva (evento nexo:e2e:pqr) y no hace nada con ellas.
var PQR_MSGS = 50, PQR_MS = 24 * 3600000, PQR_REPITE_MS = 3600000, PQR_INI = '{"type":"nexo_act","act":"pqr"';
function _abrio(s) { return s.id.charAt(0) === 'i'; }
function _ekId(s) { return String(s.ek).substring(0, 16); }
function _pasado(t, ms) { var d = Date.now() - (t || 0); return d >= ms || d < -ms; } // también si el reloj volvió atrás
function _azar(n) { return window.crypto.getRandomValues(new Uint8Array(n)); }
async function _sha(b) { return _b64(new Uint8Array(await _subtle().digest('SHA-256', b))); }
function _pqrDe(bytes) {
  if (!bytes || bytes.length > 4000 || bytes.length < PQR_INI.length) return null;
  for (var i = 0; i < PQR_INI.length; i++) if (bytes[i] !== PQR_INI.charCodeAt(i)) return null;
  try { var o = JSON.parse(new TextDecoder().decode(bytes)); return typeof o.k === 'string' ? o : null; } catch (e) { return null; }
}
// El secreto de la época, atado a esta sesión, a la época y a la oferta y la respuesta exactas
async function _pqrS(s, e, ss, hEk, ct) {
  return _b64(await _hkdf(ss, new Uint8Array(32), 'NEXO-PQR-v1|' + s.ek + '|' + e + '|' + hEk + '|' + (await _sha(ct)) + '|' + s.ad, 32));
}
async function _pqrOk(S, e) { return _b64((await _hmac(_unb64(S), _utf8('NEXO-PQR-ok|' + e))).subarray(0, 16)); }
// FIPS 203, 7.2: cada coeficiente de 12 bits por debajo de 3329 (@noble 0.5.4 no lo mira: su ida y vuelta de 12 bits no reduce)
function _ekOk(ek) {
  if (ek.length !== 1184) return false;
  for (var i = 0; i < 1152; i += 3) if ((ek[i] | (ek[i + 1] & 15) << 8) >= 3329 || (ek[i + 1] >> 4 | ek[i + 2] << 4) >= 3329) return false;
  return true;
}
// Lo que llegó dentro de la sesión (ya abierto y auténtico). Cambia s.q; devuelve lo que hay que contestar o null.
async function _pqrLlega(s, o) {
  var q = s.q || (s.q = {}), e = o.e, ek, ct, h, k, S;
  if (_abrio(s)) {
    if (o.s === 0) { q.di = 1; return null; }
    if (o.s !== 2 || !q.sem || e !== q.e) return null;
    ct = _unb64(String(o.ct)); if (ct.length !== 1088) return null;
    k = ml_kem768.keygen(_unb64(q.sem));
    S = await _pqrS(s, e, ml_kem768.decapsulate(ct, k.secretKey), await _sha(k.publicKey), ct);
    if ((await _pqrOk(S, e)) !== o.ok) return null; // ML-KEM no falla con un ct cambiado: lo dice la confirmación
    q.S = S; delete q.sem;
    return null;
  }
  if (o.s !== 1 || !(e >= 1 && e < 1e7) || e !== Math.floor(e)) return null;
  ek = _unb64(String(o.ek)); if (!_ekOk(ek)) return null;
  h = await _sha(ek);
  if (e === q.e ? !(q.S && q.m && q.h === h) : e < (q.e || 0)) return null; // época terminada, vieja, o la misma con otra clave
  var m = e === q.e ? _unb64(q.m) : _azar(32);
  k = ml_kem768.encapsulate(ek, m); ct = k.cipherText;
  S = await _pqrS(s, e, k.sharedSecret, h, ct);
  q.e = e; q.m = _b64(m); q.h = h; q.S = S;
  return { s: 2, e: e, ct: _b64(ct), ok: await _pqrOk(S, e) };
}
// ¿Toca decir «lo entiendo» u ofrecer? Se mira en cada mensaje de la sesión, antes de guardarla.
function _pqrToca(s) {
  var q = s.q || (s.q = {});
  if (s.retired || s.stale || !s.cks) return null;
  if (!_abrio(s)) {
    if (q.e || !_pasado(q.av, q.di ? PQR_MS : PQR_REPITE_MS)) return null; // sin ofertas, cada día: quien abrió pudo actualizarse después de oírlo
    q.av = Date.now(); return { s: 0 };
  }
  if (!q.di || q.S) return null; // S en mano: entra en el próximo paso, no se ofrece otra
  if (q.sem ? _pasado(q.at, PQR_MS) : (q.n >= PQR_MSGS || _pasado(q.f || s.created, PQR_MS))) {
    q.e = (q.e || 0) + 1; q.sem = _b64(_azar(64)); q.at = Date.now(); // sin respuesta en 24 h: otra época, otra semilla
  } else if (!q.sem || !_pasado(q.av, PQR_REPITE_MS)) return null;
  q.av = Date.now();
  return { s: 1, e: q.e, ek: _b64(ml_kem768.keygen(_unb64(q.sem)).publicKey) };
}
// Sesión retirada: ya no se renueva; fuera semilla y moneda (el secreto de quien contestó, no: puede venir una cadena que lo lleva)
function _pqrFuera(s) { var q = s.q; if (q) { delete q.sem; delete q.m; if (_abrio(s)) delete q.S; } }
// Después de guardar: la app lo manda oculto y por ESA sesión (k)
function _pqrEvento(nx, s, l) {
  l.forEach(function(x) {
    if (!x) return;
    var d = { nexoId: nx, desde: (s.q && s.q.f) || s.created || 0, msg: Object.assign({ type: 'nexo_act', act: 'pqr', k: _ekId(s) }, x) };
    try { if (typeof window.dispatchEvent === 'function') window.dispatchEvent(new CustomEvent('nexo:e2e:pqr', { detail: d })); } catch (e) {}
  });
}
// Diagnóstico (sin claves): épocas hechas con este contacto, si el otro lo entiende y desde cuándo
export function ratchetPqrInfo(nexoId) {
  var s = ((_store && _store.sessions[_nid(nexoId)]) || []).filter(function(x) { return x.cks && !x.stale && !x.retired; })[0];
  if (!s) return null;
  var q = s.q || {};
  return { e: Math.max(0, (q.e || 0) - (q.sem || q.S ? 1 : 0)), at: q.f || 0, di: q.di || (q.e > 0) ? 1 : 0, curso: q.sem || q.S ? 1 : 0, abrio: _abrio(s) ? 1 : 0 };
}

// Descifra con una copia de la sesión; devuelve { s: sesión nueva, pt, pqr: lo que hay que mandar } o lanza
async function _tryDecrypt(s0, p, outerAd) {
  var s = JSON.parse(JSON.stringify(s0));
  var h = p.h, aad = _aad(s, p.hs, outerAd), mk, paso = false, yo = _abrio(s), q = s.q || (s.q = {});
  var key = h.dh + '|' + h.n;
  if (s.skipped[key]) {
    mk = s.skipped[key];
    delete s.skipped[key];
    s.skippedOrder = s.skippedOrder.filter(function(k) { return k !== key; });
  } else {
    if (h.dh === s.dhr && h.n < s.nr) throw _dupOrDesync(s, h, p.ct);
    // Cadena anterior sin clave guardada: ya se recibió (o caducó); no es un paso nuevo del ratchet
    if (_isOldDhr(s, h.dh)) throw _dupOrDesync(s, h, p.ct);
    if (h.dh !== s.dhr) {
      if (h.e && (yo || !q.S || q.e !== h.e)) throw _err('Época poscuántica sin su secreto', 'BAD');
      await _skip(s, h.pn);
      if (s.dhr) {
        s.oldDhr = (s.oldDhr || []).concat([_dhTag(s.dhr)]).slice(-OLD_DHR_MAX);
        s.oldN = (s.oldN || []).concat([[_dhTag(s.dhr), h.pn]]).slice(-OLD_N_MAX); // 3067: cuántos mandó en esa cadena
      }
      s.pn = s.ns; s.ns = 0; s.nr = 0; s.dhr = h.dh;
      var d1 = await _dh(s.dhs.priv, s.dhr), r1 = h.e ? await _kdfPQ(s.rk, d1, q.S) : await _kdfRK(s.rk, d1);
      if (h.e) { delete q.S; delete q.m; delete q.h; q.f = Date.now(); }
      s.rk = r1.rk; s.ckr = r1.ck;
      paso = true; // la cadena de envío, después de abrir: este mensaje puede traer el secreto que entra en ella
    }
    await _skip(s, h.n);
    var c = await _kdfCK(s.ckr);
    s.ckr = c.ck; s.nr++;
    mk = c.mk;
  }
  var pt = ratchetUnpad(await _open(mk, p.ct, aad)), o = _pqrDe(pt), sale = [];
  if (o) { try { sale.push(await _pqrLlega(s, o)); } catch (e) { console.warn('[E2E] Renovación poscuántica no válida: ' + (e && e.message)); } }
  if (paso) {
    s.dhs = await _genDH();
    var d2 = await _dh(s.dhs.priv, s.dhr), r2;
    if (yo && q.S) {
      r2 = await _kdfPQ(s.rk, d2, q.S);
      s.es = { e: q.e, dh: s.dhs.pub }; delete q.S; q.f = Date.now(); q.n = 0;
      sale.push({ s: 3 });
    } else { r2 = await _kdfRK(s.rk, d2); delete s.es; }
    s.rk = r2.rk; s.cks = r2.ck;
  }
  _rxNote(s, h, p.ct);
  s.rxAt = Date.now(); // 3069: última vez que se leyó algo suyo por esta sesión (desde ahí se le pide reenviar)
  s.pending = null; // el otro ya tiene la sesión: no hace falta repetir la cabecera inicial
  s.stale = false;
  s.used = Date.now();
  if (yo && !o) q.n = (q.n || 0) + 1;
  sale.push(_pqrToca(s));
  return { s: s, pt: pt, pqr: sale };
}

// Cifra bytes para un contacto (peerIk: su clave aceptada). outerAd: "emisor|destino|id".
export function ratchetEncrypt(nexoId, peerIk, bytes, outerAd) {
  return _serial(async function() {
    await ratchetInit();
    var nx = _nid(nexoId);
    if (!_store) throw _err('Protocolo 2 no disponible', 'NO_KEY');
    var o = _pqrDe(bytes); // la renovación va por SU sesión o no va: nunca abre otra
    var s = _sessionsFor(nx).filter(function(x) { return x.rik === peerIk && x.cks && !x.stale && !x.retired && (!o || _ekId(x) === o.k); })[0];
    if (!s && o) throw Object.assign(_err('Renovación de una sesión que ya no se usa', 'PQR_FUERA'), { imposible: true });
    if (!s) {
      var peer = _store.peers[nx];
      if (!peer || peer.ik !== peerIk) throw _err('Sin paquete de claves del contacto', 'NO_KEY');
      s = await _initiate(nx, peer);
    }
    var c = await _kdfCK(s.cks);
    s.cks = c.ck;
    var h = { dh: s.dhs.pub, pn: s.pn, n: s.ns };
    if (s.pending) { h.ik = s.pending.ik; h.ek = s.pending.ek; h.spkId = s.pending.spkId; if (s.pending.ct) h.ct = s.pending.ct; }
    else if (s.es && s.es.dh === s.dhs.pub) h.e = s.es.e;
    s.ns++;
    s.sent = true;
    s.used = Date.now();
    var hs = _headerStr(h);
    var ct = await _seal(c.mk, ratchetPad(bytes), _aad(s, hs, outerAd));
    var q = s.q || (s.q = {}), toca = null;
    if (o) { if (o.s === 0) q.di = 1; } else { if (_abrio(s)) q.n = (q.n || 0) + 1; toca = _pqrToca(s); _keepSession(nx, s); }
    await _save(); // antes de entregar el texto cifrado: nunca se reutiliza una clave
    _pqrEvento(nx, s, [toca]);
    return PREFIX + hs + ':' + _b64(ct);
  });
}

// F-233: llaves de mensaje apartadas para contestar desde un aviso con la app cerrada (RespLlaves.kt). l = [{ nx, ik, n }] → { nx: { sid, ad, es: [{ h, k }] } }.
// La cadena de envío avanza y se GUARDA antes de entregarlas: aquí ya no se pueden volver a usar. Cada una sirve para un solo mensaje, con su
// cabecera; quien lo recibe las guarda como «mensajes saltados» hasta que llegan. Solo de una sesión que ya existe: nunca abre una.
function _reservable(x, ik) { return x.rik === ik && !!x.cks && !x.stale && !x.retired; }
export function ratchetReserva(l) {
  return _serial(async function() {
    await ratchetInit();
    if (!_store) throw _err('Protocolo 2 no disponible', 'NO_KEY');
    var r = {}, hay = false;
    for (var i = 0; i < l.length; i++) {
      var nx = _nid(l[i].nx), s = (_store.sessions[nx] || []).filter(function(x) { return _reservable(x, l[i].ik); })[0];
      if (!s) continue;
      var es = [];
      for (var k = 0; k < l[i].n; k++) {
        var c = await _kdfCK(s.cks), h = { dh: s.dhs.pub, pn: s.pn, n: s.ns };
        s.cks = c.ck; s.ns++; hay = true;
        if (s.pending) { h.ik = s.pending.ik; h.ek = s.pending.ek; h.spkId = s.pending.spkId; if (s.pending.ct) h.ct = s.pending.ct; }
        else if (s.es && s.es.dh === s.dhs.pub) h.e = s.es.e;
        es.push({ h: _headerStr(h), k: c.mk });
      }
      if (es.length) { s.sent = true; r[nx] = { sid: s.id, ad: s.ad, es: es }; }
    }
    if (hay) await _save();
    return r;
  });
}
// La sesión con la que se le cifraría ahora ('' = ninguna): las apartadas de otra ya no se usan
export function ratchetSesionDe(nexoId, ik) { var s = _store && (_store.sessions[_nid(nexoId)] || []).filter(function(x) { return _reservable(x, ik); })[0]; return s ? s.id : ''; }

// Descifra. Devuelve { bytes, senderKey } (senderKey: clave de identidad del emisor; la confianza la decide
// quien llama). Errores: code 'DUP' (reintento de algo ya recibido), 'BAD' (no válido / no es para nosotros).
export function ratchetDecrypt(nexoId, packed, outerAd) {
  var cached = packed.length <= RECENT_MAX_CHARS && _recent.get(packed + '|' + outerAd);
  if (cached) return Promise.resolve(Object.assign({ dup: true }, cached));
  return _serial(async function() {
    await ratchetInit();
    var nx = _nid(nexoId);
    if (!_store) throw _err('Protocolo 2 no disponible', _rPause ? 'PAUSA' : 'BAD'); // A1: en pausa no es un «ilegible» (no pide desatasco)
    var p = _parse(packed);
    var list = _sessionsFor(nx).slice();
    if (p.h.ik) {
      // Primer mensaje (X3DH): sesión existente con esa clave efímera o una nueva
      var same = list.filter(function(x) { return x.ek === p.h.ek; });
      if (!same.length) {
        if (_store.seenEk[p.h.ek]) throw _err('Primer mensaje repetido', 'DUP');
        list = [await _respond(nx, p.h)].concat(list);
      } else list = same.concat(list.filter(function(x) { return x.ek !== p.h.ek; }));
    }
    var lastErr = null;
    for (var i = 0; i < list.length; i++) {
      try {
        var r = await _tryDecrypt(list[i], p, outerAd);
        if (p.h.ik) {
          _store.seenEk[p.h.ek] = Date.now();
          var ks = Object.keys(_store.seenEk);
          if (ks.length > SEEN_EK_MAX) ks.sort(function(a, b) { return _store.seenEk[a] - _store.seenEk[b]; }).slice(0, ks.length - SEEN_EK_MAX).forEach(function(k) { delete _store.seenEk[k]; });
        }
        _keepSession(nx, r.s);
        return { nx: nx, r: r, disco: _guardaJunto() };
      } catch (e) {
        if (!lastErr || (e && e.code === 'DESYNC') || (e && e.code === 'DUP' && lastErr.code !== 'DESYNC')) lastErr = e;
      }
    }
    if (lastErr && lastErr.code === 'DESYNC') {
      lastErr.rekeyed = _retire(nx, lastErr.sid, lastErr.message);
      if (lastErr.rekeyed) await _save();
      throw lastErr;
    }
    if (lastErr && lastErr.code === 'DUP') throw lastErr;
    throw _err('No se pudo descifrar (protocolo 2)', 'BAD');
  }).then(function(x) { // se entrega (y se confirma) cuando está en el disco
    return x.disco.catch(function() { throw _err('No se pudo descifrar (protocolo 2)', 'BAD'); }).then(function() { // sin poder guardarlo, como siempre: no entra
      _pqrEvento(x.nx, x.r.s, x.r.pqr);
      var out = { bytes: x.r.pt, senderKey: x.r.s.rik };
      // Solo textos y cabeceras (un archivo grande no se guarda en memoria; sus repeticiones las filtra el flujo)
      if (packed.length <= RECENT_MAX_CHARS) {
        _recent.set(packed + '|' + outerAd, out);
        if (_recent.size > RECENT_MAX) _recent.delete(_recent.keys().next().value);
      }
      return out;
    });
  });
}

// 3067: desfase con un contacto → sus sesiones (de esa clave) dejan de usarse para ENVIAR (siguen descifrando lo que aún
// llegue por ellas); lo próximo que se le mande abre una sesión nueva. Solo con su paquete de claves (sin él no se podría
// enviarle nada) y como mucho cada 10 min. Devuelve true si se retiraron.
function _retire(nx, sid, why) {
  var list = _sessionsFor(nx), s = list.filter(function(x) { return x.id === sid; })[0];
  if (!s) return false;
  var peer = _store.peers[nx], now = Date.now();
  if (!peer || peer.ik !== s.rik) { console.warn('[E2E] Desfase de cifrado con ' + nx + ' (' + why + '), pero sin su paquete de claves: no se puede abrir sesión nueva aún'); return false; }
  // Ya retirada: algo suyo aún va por la sesión vieja (no ha leído la nueva) → recordárselo con otro aviso, como mucho 1/min
  if (s.retired) { if (now - (_nudgeAt[nx] || 0) > 60000) { _nudgeAt[nx] = now; _resyncEvent(nx, { why: 'recordatorio' }); } return false; }
  if (now - (_rekeyAt[nx] || 0) < REKEY_EVERY_MS) return false;
  var lastOk = 0;
  list.forEach(function(x) { if (x.rik === s.rik) { lastOk = Math.max(lastOk, Number(x.rxAt) || 0); if (!x.retired) x.retired = now; _pqrFuera(x); } });
  _rekeyAt[nx] = _nudgeAt[nx] = now;
  console.warn('[E2E] Desfase de cifrado con ' + nx + ': ' + why + '. Se abre una sesión nueva con él (lo suyo vuelve a llegar cuando la lea)');
  _resyncEvent(nx, { since: lastOk, why: 'desfase' });
  return true;
}
var _nudgeAt = {};
// La app le manda enseguida un aviso cifrado pequeño (ya por la sesión nueva) para que no espere a que se le escriba algo
function _resyncEvent(nx, extra) {
  var d = Object.assign({ nexoId: nx }, extra || {});
  try { if (typeof window.dispatchEvent === 'function') window.dispatchEvent(new CustomEvent('nexo:e2e:resync', { detail: d })); } catch (e) {}
}

// 3069: ¿el estado se cargó ATRASADO? (número de guardado menor que el apuntado después del último guardado). Siempre deja en el
// diagnóstico de qué guardado arrancó y de cuándo es (si algún día vuelve a pasar, se ve el hueco). Si volvió atrás: las sesiones
// con cada contacto quedan retiradas para enviar (siguen leyendo lo que aún llegue por ellas), lo próximo abre sesiones nuevas y la
// app avisa a esos contactos de que reenvíen lo que mandaron desde el último guardado bueno (resync.js).
async function _selfRollback() {
  var sv = Number(_store.sv) || 0, hw = _hwLoaded, now = Date.now();
  var age = _store.at ? Math.round((now - _store.at) / 1000) : null;
  console.log('[E2E] Estado de cifrado: guardado nº ' + sv + (age !== null ? ', de hace ' + age + ' s' : '') + (hw ? ' (último apuntado: nº ' + hw.sv + ')' : ''));
  if (!hw || !(Number(hw.sv) > sv)) return;
  var nxs = [];
  Object.keys(_store.sessions || {}).forEach(function(nx) {
    var peer = _store.peers && _store.peers[nx], any = false;
    (_store.sessions[nx] || []).forEach(function(x) { if (peer && x.rik === peer.ik && !x.retired) { x.retired = now; _pqrFuera(x); any = true; } });
    if (any) { nxs.push(nx); _rekeyAt[nx] = _nudgeAt[nx] = now; }
  });
  _rollback = { lost: Number(hw.sv) - sv, since: Number(hw.at) || 0, at: now, nxs: nxs };
  console.warn('[E2E] El estado de cifrado se cargó ATRASADO: guardado nº ' + sv + ', pero el último fue el nº ' + hw.sv + ' (' + _rollback.lost +
    ' guardado(s) perdido(s); el último ' + (hw.at ? 'hace ' + Math.round((now - hw.at) / 1000) + ' s' : 'sin hora') + '). Sesiones nuevas con ' + nxs.length + ' contacto(s)');
  _store.sv = Number(hw.sv); // el número sigue subiendo desde el último de verdad
  await _save();
  // La app aún arranca: el aviso a cada contacto sale en unos segundos (resync.js lo manda por el camino que haya)
  setTimeout(function() { nxs.forEach(function(nx) { _resyncEvent(nx, { since: _rollback.since, why: 'rollback' }); }); }, 4000);
}
export function ratchetRollbackInfo() { return _rollback; }

// 3069: no se pudo leer algo de este contacto en una sesión que debería servir (la app lo pide: resync.js). Como el desfase
// detectado al recibir (DESYNC), pero desde el otro lado: se retiran sus sesiones para enviar y lo próximo abre una nueva (como
// mucho cada 10 min; si ya estaban retiradas, solo se le recuerda con otro aviso, 1/min). Devuelve true si se retiraron.
export function ratchetResync(nexoId, why) {
  return _serial(async function() {
    await ratchetInit();
    var nx = _nid(nexoId);
    if (!_store) return false;
    var peer = _store.peers[nx];
    var list = _sessionsFor(nx).filter(function(x) { return peer && x.rik === peer.ik; });
    var s = list.filter(function(x) { return !x.retired; })[0] || list[0];
    if (!s) return false;
    var ok = _retire(nx, s.id, why || 'no se pudo leer lo suyo');
    if (ok) await _save();
    return ok;
  });
}

// El contacto recuperó su cuenta con Fénix (misma identidad, sesiones perdidas con su teléfono): se borran las
// sesiones con él (con antesDe, solo las de antes de esa hora: las nuevas ya son con el teléfono nuevo); el próximo mensaje empieza una nueva (X3DH) con su paquete de claves
export function ratchetResetPeer(nexoId, ik, antesDe) {
  return _serial(async function() {
    await ratchetInit();
    var nx = _nid(nexoId);
    if (!_store || !_store.sessions[nx]) return;
    _store.sessions[nx] = _store.sessions[nx].filter(function(s) { return s.rik !== ik || (antesDe > 0 && s.created >= antesDe); });
    await _save();
  });
}

// Clave de identidad rechazada por el usuario: fuera sus sesiones
export function ratchetForget(nexoId, ik) {
  return _serial(async function() {
    await ratchetInit();
    var nx = _nid(nexoId);
    if (!_store || !_store.sessions[nx]) return;
    _store.sessions[nx] = _store.sessions[nx].filter(function(s) { return s.rik !== ik; });
    if (_store.peers[nx] && _store.peers[nx].ik === ik) delete _store.peers[nx];
    await _save();
  });
}

// Textos y base64
export async function ratchetEncryptText(nx, ik, text, ad) { return ratchetEncrypt(nx, ik, _utf8(String(text)), ad); }
export async function ratchetDecryptText(nx, packed, ad) {
  var r = await ratchetDecrypt(nx, packed, ad);
  return { text: new TextDecoder().decode(r.bytes), senderKey: r.senderKey, dup: !!r.dup };
}
export async function ratchetEncryptB64(nx, ik, b64, ad) { return ratchetEncrypt(nx, ik, _unb64(b64), ad); }
export async function ratchetDecryptToB64(nx, packed, ad) {
  var r = await ratchetDecrypt(nx, packed, ad);
  return { b64: _b64(r.bytes), senderKey: r.senderKey, dup: !!r.dup };
}

// ---------- número de seguridad (como Signal: 60 cifras) ----------
async function _fp30(nx, ik) {
  var data = _cat(new Uint8Array([0, 0]), _unb64(ik), _utf8(_nid(nx)));
  var h = data;
  for (var i = 0; i < 5200; i++) h = new Uint8Array(await _subtle().digest('SHA-512', _cat(h, _unb64(ik))));
  var out = '';
  for (var j = 0; j < 6; j++) {
    var v = 0;
    for (var k = 0; k < 5; k++) v = v * 256 + h[j * 5 + k];
    out += ('00000' + (v % 100000)).slice(-5);
  }
  return out;
}
// 60 cifras en 12 grupos de 5; el mismo número en los dos teléfonos (ordenado por NEXO ID). Solo de las claves
// de identidad (como Signal): la de firma no protege nada por sí sola (sin la identidad no se descifra).
export async function ratchetSafetyNumber(myNx, theirNx, theirIk) {
  await ratchetInit();
  if (!_store || !theirIk) return '';
  var a = await _fp30(myNx, _store.ik), b = await _fp30(theirNx, theirIk);
  var s = _nid(myNx) < _nid(theirNx) ? a + b : b + a;
  return s.match(/.{5}/g).join(' ');
}
export function ratchetMySigningKey() { return _store ? _store.sign.pub : null; }
// 3148 (Fénix Entorno, oculto): firma con la llave de firma de esta identidad SOLO textos con la etiqueta 'NEXO-FE-' (registro de
// sucesión, atestación de guardián, lista de guardianes, veto); no sirve para firmar una clave previa ni nada más del protocolo.
export async function ratchetSignFe(text) {
  await ratchetInit();
  if (!_store || String(text).indexOf('NEXO-FE-') !== 0) return null;
  return _signData(String(text));
}
