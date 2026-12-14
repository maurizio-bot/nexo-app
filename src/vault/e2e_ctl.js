/**
 * e2e_ctl.js v1.0 — S2 (seguridad 3341: E-2, E-3, P-17): UNA sola forma de sellar los paquetes de CONTROL entre dos teléfonos
 * (credenciales de Wi-Fi Direct 'wa' y de los caminos nuevos 'ya', trozos de Fénix 'rec', llave rid v2 'k2').
 * Antes iban con el protocolo 1 (llave FIJA de pareja, la misma en los dos sentidos; la pública del emisor en claro sin atar): cualquiera
 * que supiera la pública de la víctima le cifraba credenciales falsas, un paquete propio volvía «del otro» y nada frenaba la repetición.
 * Ahora: patrón de una vía Noise K/X sobre las P-256 de identidad que ya existen (`e, es, ss`):
 *   llave = HKDF(es ‖ ss, sal «NEXO-CTL-v1», info = tipo|from|to|e|s|S_destino) · AES-GCM con AAD = info|id|ts.
 *   - es (efímera × identidad del destino) ata el DESTINO: un paquete devuelto a quien lo mandó no se abre (reflexión).
 *   - ss (identidad del emisor × identidad del destino) prueba al EMISOR: con otra clave no se abre (clave ajena).
 *   - Noise §7.7: lo de una vía no protege de la repetición → va aquí: id + hora (±10 min) atados, y huella (la efímera, en base64
 *     CANÓNICO) marcada SÍNCRONA antes de abrir y liberada si no abre. Las huellas caducan solo con la ventana de hora; tope por
 *     emisor alto (4000 en la ventana): lleno, se rechaza lo nuevo (con línea), nunca se olvida lo viejo.
 *   - Sin guardar huellas en el teléfono: tras abrir la app solo vale lo sellado DESPUÉS de abrirla (piso de arranque), así una
 *     repetición de antes del reinicio no entra (quien lo mandó vuelve a pedir / sigue por otro camino).
 * Formato: "C1:<e>:<s>:<id>:<ts>:<iv>:<datos>" (e, s, iv y datos en base64 estándar estricto; id 24 hex; ts en ms).
 * Residuos aceptados (APROBACIONES 13-12 14:35): sin protección KCI ni secreto hacia adelante ante la privada del destino (propio de
 * K/X); la misma P-256 sirve para ECDH y ECDSA (a S13).
 */
import { initE2E, e2eMyPublicKey, e2eIdentityDH } from './e2e_crypto.js';

var PREFIX = 'C1:', SALT = 'NEXO-CTL-v1';
export var CTL_WINDOW_MS = 10 * 60000;
var PER_SENDER_MAX = 4000;
var _seen = new Map();      // efímera (base64 canónico) → { ts, s }
var _perSender = new Map(); // s → cuántas huellas vivas
var _floor = Date.now();    // piso de arranque (ver arriba)
var FLOOR_SLACK_MS = 60000; // relojes de dos teléfonos que no coinciden del todo
export var ctlStats = { hora: 0, dup: 0, tope: 0, mal: 0 };

function _subtle() { return (typeof window !== 'undefined' && window.crypto && window.crypto.subtle) || (typeof crypto !== 'undefined' && crypto.subtle) || null; }
function _rand(n) { return (typeof window !== 'undefined' && window.crypto ? window.crypto : crypto).getRandomValues(new Uint8Array(n)); }
function _nid(x) { return String(x || '').toLowerCase().trim(); }
function _b64(u) { var s = ''; for (var i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); }
// RFC 4648 §3.3: nada fuera del alfabeto (un espacio que atob perdona cambiaba la huella) y codificación ÚNICA (se recodifica igual)
export function ctlB64Strict(s) {
  if (typeof s !== 'string' || !s.length || s.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(s)) return null;
  var bin; try { bin = atob(s); } catch (e) { return null; }
  var u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return _b64(u) === s ? u : null;
}
export function ctlIs(s) { return typeof s === 'string' && s.indexOf(PREFIX) === 0; }
function _err(m, code) { var e = new Error(m); e.code = code; return e; }

async function _key(es, ss, info) {
  var subtle = _subtle(), ikm = new Uint8Array(es.length + ss.length);
  ikm.set(es, 0); ikm.set(ss, es.length);
  var hk = await subtle.importKey('raw', ikm, 'HKDF', false, ['deriveKey']);
  return subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new TextEncoder().encode(SALT), info: new TextEncoder().encode(info) },
    hk, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function _dh(priv, pubB64) {
  var subtle = _subtle();
  var pub = await subtle.importKey('raw', ctlB64Strict(pubB64), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  return new Uint8Array(await subtle.deriveBits({ name: 'ECDH', public: pub }, priv, 256));
}
function _info(tipo, from, to, e, s, d) { return SALT + '|' + tipo + '|' + _nid(from) + '|' + _nid(to) + '|' + e + '|' + s + '|' + d; }

// Núcleo: sella `obj` (JSON) de `from` (dueño de kp = { pub, priv } o, sin priv, la identidad de este teléfono) para `to` (su pública toPub)
export async function ctlSealWith(kp, tipo, from, to, toPub, obj, opts) {
  if (!ctlB64Strict(toPub)) throw _err('pública del destino no válida', 'BAD');
  var subtle = _subtle(), o = opts || {};
  var eph = await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  var e = _b64(new Uint8Array(await subtle.exportKey('raw', eph.publicKey)));
  var es = await _dh(eph.privateKey, toPub);
  var ss = kp && kp.priv ? await _dh(kp.priv, toPub) : await e2eIdentityDH(toPub);
  var s = kp && kp.pub ? kp.pub : e2eMyPublicKey();
  var id = /^[0-9a-z_.-]{1,80}$/i.test(String(o.id || '')) ? String(o.id) : Array.from(_rand(12)).map(function(b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  var ts = Date.now();
  var info = _info(tipo, from, to, e, s, toPub);
  var key = await _key(es, ss, info);
  var iv = _rand(12);
  var ct = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv: iv, additionalData: new TextEncoder().encode(info + '|' + id + '|' + ts) }, key, new TextEncoder().encode(JSON.stringify(obj))));
  return PREFIX + e + ':' + s + ':' + id + ':' + ts + ':' + _b64(iv) + ':' + _b64(ct);
}
// Con la identidad de este teléfono
export async function ctlSeal(tipo, from, to, toPub, obj, opts) { await initE2E(); return ctlSealWith(null, tipo, from, to, toPub, obj, opts); }

function _prune(now) {
  _seen.forEach(function(v, k) { if (now - v.ts > CTL_WINDOW_MS + 60000) { _seen.delete(k); _perSender.set(v.s, Math.max(0, (_perSender.get(v.s) || 1) - 1)); } });
}
function _release(e, s) { if (_seen.delete(e)) _perSender.set(s, Math.max(0, (_perSender.get(s) || 1) - 1)); }

// Abre un paquete de control de `from` para mí (`to`). opts: { fromPub: la pública que DEBE tener el emisor (contacto); sin ella, patrón X:
// vale cualquier emisor y se devuelve su pública para que quien llama la compruebe), id: el que debe llevar (p. ej. la transferencia) }.
// Resuelve { obj, s, id, ts }. Errores con code: BAD (mal formado / no abre / otro emisor), DUP (repetido), HORA (fuera de la ventana), TOPE.
export async function ctlOpen(tipo, from, to, packed, opts) {
  var o = opts || {}, parts = String(packed || '').split(':');
  if (parts.length !== 7 || parts[0] + ':' !== PREFIX) { ctlStats.mal++; throw _err('sobre de control no válido', 'BAD'); }
  var e = parts[1], s = parts[2], id = parts[3], ts = Number(parts[4]), iv = ctlB64Strict(parts[5]), ct = ctlB64Strict(parts[6]);
  if (!ctlB64Strict(e) || !ctlB64Strict(s) || !iv || iv.length !== 12 || !ct || !/^[0-9a-z_.-]{1,80}$/i.test(id) || !/^\d{1,15}$/.test(parts[4])) { ctlStats.mal++; throw _err('sobre de control mal formado', 'BAD'); }
  if (o.fromPub && s !== o.fromPub) { ctlStats.mal++; throw _err('sobre de control de otra clave', 'BAD'); }
  if (o.id != null && String(o.id) !== id) { ctlStats.mal++; throw _err('sobre de control de otra transferencia', 'BAD'); }
  var now = Date.now();
  if (Math.abs(now - ts) > CTL_WINDOW_MS || ts < _floor - FLOOR_SLACK_MS) {
    ctlStats.hora++;
    console.warn('[CTL] ' + tipo + ' de ' + _nid(from) + ' fuera de la hora válida (' + Math.round((now - ts) / 1000) + ' s; ±' + CTL_WINDOW_MS / 60000 + ' min o anterior a abrir la app): descartado (' + ctlStats.hora + ')'); // i18n-ok: registro
    throw _err('sobre de control fuera de hora', 'HORA');
  }
  // Huella marcada ANTES de abrir (síncrona: dos copias juntas no pasan las dos)
  _prune(now);
  if (_seen.has(e)) { ctlStats.dup++; throw _err('sobre de control repetido', 'DUP'); }
  if ((_perSender.get(s) || 0) >= PER_SENDER_MAX) {
    ctlStats.tope++;
    console.warn('[CTL] ' + tipo + ' de ' + _nid(from) + ': tope de ' + PER_SENDER_MAX + ' sobres en la ventana de hora: descartado (' + ctlStats.tope + ')'); // i18n-ok: registro
    throw _err('tope de sobres de control', 'TOPE');
  }
  _seen.set(e, { ts: ts, s: s }); _perSender.set(s, (_perSender.get(s) || 0) + 1);
  try {
    await initE2E();
    var me = e2eMyPublicKey();
    if (!me) throw _err('sin identidad', 'BAD');
    var es = await e2eIdentityDH(e), ss = await e2eIdentityDH(s);
    var info = _info(tipo, from, to, e, s, me);
    var key = await _key(es, ss, info);
    var pt = await _subtle().decrypt({ name: 'AES-GCM', iv: iv, additionalData: new TextEncoder().encode(info + '|' + id + '|' + ts) }, key, ct);
    return { obj: JSON.parse(new TextDecoder().decode(new Uint8Array(pt))), s: s, id: id, ts: ts };
  } catch (err) {
    _release(e, s); ctlStats.mal++;
    throw (err && err.code) ? err : _err('sobre de control que no abre', 'BAD');
  }
}

// --- Protocolo 1 de control, SOLO mientras dure (S2 p. 5): de un par que no anunció 'c1' en un kx firmado, con SU clave guardada, antes
// del corte de recibir el 1 y con huella. Quien llama comprueba la clave del emisor y la bandera; aquí, la huella (bytes canónicos).
var _e1Seen = new Map(), _e1Pend = new Set();
var E1_SEEN_MS = 8 * 86400000, E1_SEEN_MAX = 4000;
export async function ctlE1Mark(packed) {
  var parts = String(packed || '').split(':');
  if (parts.length !== 4) throw _err('E1 de control mal formado', 'BAD');
  var a = ctlB64Strict(parts[1]), b = ctlB64Strict(parts[2]), c = ctlB64Strict(parts[3]);
  if (!a || !b || !c) throw _err('E1 de control mal formado', 'BAD');
  var all = new Uint8Array(b.length + c.length); all.set(b, 0); all.set(c, b.length);
  var h = new Uint8Array(await _subtle().digest('SHA-256', all)), fp = _b64(h.subarray(0, 16));
  var now = Date.now();
  _e1Seen.forEach(function(t, k) { if (now - t > E1_SEEN_MS) _e1Seen.delete(k); });
  if (_e1Seen.has(fp) || _e1Pend.has(fp)) { ctlStats.dup++; throw _err('E1 de control repetido', 'DUP'); }
  if (_e1Seen.size + _e1Pend.size >= E1_SEEN_MAX) { ctlStats.tope++; throw _err('tope de E1 de control', 'TOPE'); }
  _e1Pend.add(fp); // marcada ANTES de abrir (dos a la vez: el segundo, DUP); ctlE1Done la fija o la libera
  return fp;
}
// Tras intentar abrir: abrió → huella vista (repetido = DUP); no abrió → se libera (un E1 con la pública de parts[1] cambiada tiene la
// MISMA huella iv + datos: si la quemara, el bueno que llega después ya no abriría; CAMBIOS de la revisora 13-12 16:23 p. 3)
export function ctlE1Done(fp, abrio) {
  if (!_e1Pend.delete(fp)) return;
  if (abrio) _e1Seen.set(fp, Date.now());
}
