/**
 * NEXO — Enlace de invitación (3129, PLAN etapa 2; dueño 15-11: «WhatsApp y TikTok… tu ajuste me parece bien»; la página va en su
 * GitHub). En «Agregar contactos», «Invitar a NEXO» comparte un texto corto con un enlace:
 *   https://maurizio-bot.github.io/nexo-app/i#NX12345678-ABCDEFGH
 * con mi NEXO ID y un código de UN uso que caduca a los 7 días (después de «#»: el navegador no lo manda a ningún servidor).
 * Quien lo toca con NEXO instalado abre la app con ese ID ya puesto en «Agregar por NEXO ID» (nativo: InviteLink.kt); sin la app
 * (o mientras no haya página), basta pegar el enlace o el texto entero en ese campo. La solicitud lleva el código y en mi bandeja
 * sale «aceptó tu invitación»; se sigue aceptando A MANO (SEC-2, 07-11: nada entra solo, por los impostores).
 * Perillas de prueba: window.NEXO_INVITE_BASE (otra dirección https), window.NEXO_INVITE_NOW (reloj).
 */
import { guiaAviso } from './guia_chat.js';
import { conNombre } from './display_name.js'; // 05-12 (dueño): no se habla con nadie sin nombre
import { t } from './i18n.js';
import { avisosAntesDeInvitar } from './permisos_fila.js'; // F-269
import { e2eMyPublicKey } from '../vault/e2e_crypto.js'; // seguridad 07-12: mi clave va en el enlace
import { sha256 } from '@noble/hashes/sha2.js'; // S19 (P-30): el secreto no se guarda en claro

export var INVITE_BASE = 'https://maurizio-bot.github.io/nexo-app/i';
var KEY = 'nexo_invites', TTL_MS = 7 * 24 * 3600 * 1000, MAX = 30;
var ALPHA = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'; // sin 0/O, 1/I/L: se puede dictar
var CODE_RE = /^[2-9A-HJ-NP-Z]{8}$/;
// Apps para compartir (la primera instalada; si ninguna, el menú del teléfono)
export var SHARE_TARGETS = { whatsapp: ['com.whatsapp', 'com.whatsapp.w4b'], tiktok: ['com.zhiliaoapp.musically', 'com.ss.android.ugc.trill'], more: [] };

function _now() { return (typeof window !== 'undefined' && typeof window.NEXO_INVITE_NOW === 'function') ? window.NEXO_INVITE_NOW() : Date.now(); }
function _base() { var b = typeof window !== 'undefined' && window.NEXO_INVITE_BASE; return (typeof b === 'string' && /^https:\/\/[^\s#]+$/.test(b)) ? b : INVITE_BASE; }
// S19 (P-30, auditoría 3464): de la invitación solo se guarda el HASH del secreto (sh); el secreto va en el enlace que se comparte, no en el
// almacenamiento. Las guardadas antes con el secreto en claro (s) se migran al cargar (sh y se borra s): siguen valiendo tras actualizar.
export function inviteSecretHash(code, sec) { var b = new TextEncoder().encode('nexo-inv-1|' + code + '|' + sec), h = sha256(b), o = ''; for (var i = 0; i < h.length; i++) o += (h[i] < 16 ? '0' : '') + h[i].toString(16); return o; }
function _load() {
  try {
    var v = JSON.parse(localStorage.getItem(KEY) || '{}'); if (!v || typeof v !== 'object') return {};
    var mig = false;
    Object.keys(v).forEach(function(c) { var e = v[c]; if (e && typeof e.s === 'string' && e.s) { if (!e.sh) e.sh = inviteSecretHash(c, e.s); delete e.s; mig = true; } });
    if (mig) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e2) {} }
    return v;
  } catch (e) { return {}; }
}
function _save(m) { try { localStorage.setItem(KEY, JSON.stringify(m)); } catch (e) {} try { window.dispatchEvent(new CustomEvent('nexo:invitaciones')); } catch (e) {} }
/** F-269: mis enlaces que aún valen (huella del secreto → hasta cuándo), para el aviso del teléfono con la app cerrada. */
export function invitacionesVigentes() { var m = _prune(_load()), o = {}; Object.keys(m).sort().forEach(function(c) { if (m[c].sh && !m[c].used) o[m[c].sh] = m[c].at + TTL_MS; }); return o; }
function _prune(m) {
  var now = _now(), keys = Object.keys(m).filter(function(c) { return m[c] && now - (m[c].at || 0) < TTL_MS; });
  keys.sort(function(a, b) { return (m[b].at || 0) - (m[a].at || 0); });
  var out = {}; keys.slice(0, MAX).forEach(function(c) { out[c] = m[c]; });
  return out;
}
function _code() {
  var r = new Uint8Array(8), s = '';
  crypto.getRandomValues(r);
  for (var i = 0; i < 8; i++) s += ALPHA.charAt(r[i] % ALPHA.length);
  return s;
}

// Seguridad 07-12 (punto 2, aprobado por el dueño): el enlace lleva además, tras «&2.», MI CLAVE PÚBLICA (comprimida, 33 bytes) y un
// SECRETO de 128 bits (crypto.getRandomValues), los dos en CIFRAS (80 y 39). Así: (a) quien lo usa solo acepta la respuesta de quien
// tenga esa clave; (b) su solicitud va SELLADA con ella (el relé no la lee); (c) el secreto, no el código de 8 (~40 bits), es lo que
// agrega solo. En cifras porque las builds anteriores (InviteLink.kt, parseInvite, la página) quitan del nombre todo lo que no es letra:
// el enlace nuevo les sigue abriendo la app con el ID, el código y el nombre limpios (sin «&2.» se comporta como antes).
var X_RE = /&?2\.(\d{80})\.(\d{39})(?!\d)/;
var LINK_MAX = 295; // InviteLink.kt (también el de las builds anteriores) no abre enlaces de más de 300
/** Enlace con mi NEXO ID y un código (y, con x = «cifras de la clave.cifras del secreto», lo de la seguridad 07-12). */
export function inviteLink(myId, code, name, x) {
  var nm = _cleanName(name), head = _base() + '#' + String(myId || '').toUpperCase() + (code ? '-' + code : '');
  var tail = x ? '&2.' + x : '';
  if (!code) return head;
  var enc = nm ? encodeURIComponent(nm) : '';
  while (enc && (head + '~' + enc + tail).length > LINK_MAX) { nm = nm.slice(0, -1).trim(); enc = nm ? encodeURIComponent(nm) : ''; }
  return head + (enc || tail ? '~' + enc : '') + tail;
}
// DOC2 #1 (29-11): el enlace lleva también mi nombre (tras «~», solo letras y espacios, 30 como mucho) para que la página y la app
// digan «Ana te invita» antes de conectar. Va después de «#»: tampoco llega a ningún servidor.
function _cleanName(n) { return String(n || '').replace(/[^\p{L}\s'\-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 30); }
/** Texto de la invitación (el del idioma de la app) con el enlace. */
export function inviteText(link) { return t('invite_text', 'Te invito a Nexbeat: mensajes y llamadas por internet y, sin señal, con quien esté cerca; sin número de teléfono y cifrado de punta a punta. Toca aquí para mandarme tu solicitud: {link}').replace('{link}', link); }

/** Invitación nueva: guarda el código (7 días, un uso) y devuelve { code, link, text }; null sin NEXO ID. Con myPk (mi clave pública,
 *  base64) el enlace lleva la clave y un secreto de 128 bits (seguridad 07-12); el secreto queda guardado con el código. */
export function createInvite(myId, myName, myPk, cerca) {
  if (!/^nx[0-9a-z]{8}$/i.test(String(myId || ''))) return null;
  var m = _prune(_load()), code = _code();
  while (m[code]) code = _code();
  if (myPk === undefined) myPk = e2eMyPublicKey(); // sin decir nada: con mi clave (''/null = enlace como los de antes, para las pruebas)
  var kd = myPk ? pkToDigits(myPk) : '', sec = kd ? _secret() : '';
  m[code] = sec ? { at: _now(), used: 0, sh: inviteSecretHash(code, sec) } : { at: _now(), used: 0 }; // S19: solo el hash
  _save(_prune(m));
  var link = inviteLink(myId, code, myName, sec ? kd + '.' + sec : '');
  return { code: code, link: link, text: cerca ? t('invite_cerca', 'Baja Nexbeat y mándame un mensaje sin internet, estamos a dos pasos: {link}').replace('{link}', function() { return link; }) : inviteText(link) };
}
function _secret() {
  var r = new Uint8Array(16);
  crypto.getRandomValues(r);
  return _toDigits(r, 39);
}
function _toDigits(bytes, len) { var v = 0n; for (var i = 0; i < bytes.length; i++) v = (v << 8n) | BigInt(bytes[i]); return v.toString().padStart(len, '0'); }
function _fromDigits(d, n) { var v = BigInt(d), out = new Uint8Array(n); for (var i = n - 1; i >= 0; i--) { out[i] = Number(v & 255n); v >>= 8n; } return v === 0n ? out : null; }
// P-256: clave pública en bruto (65 bytes, 04|x|y) ↔ comprimida (33 bytes, 02/03|x) ↔ cifras (80)
var P256_P = BigInt('0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff');
var P256_B = BigInt('0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604b');
function _modpow(b, e, m) { var r = 1n; b %= m; while (e > 0n) { if (e & 1n) r = r * b % m; b = b * b % m; e >>= 1n; } return r; }
function _b64u8(b) { var s = atob(b), u = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
function _u8b64(u) { var bs = ''; for (var i = 0; i < u.length; i++) bs += String.fromCharCode(u[i]); return btoa(bs); }
export function pkToDigits(pkB64) {
  try {
    var u = _b64u8(pkB64);
    if (u.length !== 65 || u[0] !== 4) return '';
    var c = new Uint8Array(33); c[0] = 2 + (u[64] & 1); c.set(u.subarray(1, 33), 1);
    return _toDigits(c, 80);
  } catch (e) { return ''; }
}
export function pkFromDigits(d) {
  try {
    if (!/^\d{80}$/.test(String(d || ''))) return '';
    var c = _fromDigits(d, 33);
    if (!c || (c[0] !== 2 && c[0] !== 3)) return '';
    var x = 0n; for (var i = 1; i < 33; i++) x = (x << 8n) | BigInt(c[i]);
    if (x >= P256_P) return '';
    var y2 = ((x * x % P256_P) * x - 3n * x + P256_B) % P256_P; if (y2 < 0n) y2 += P256_P;
    var y = _modpow(y2, (P256_P + 1n) / 4n, P256_P);
    if (y * y % P256_P !== y2) return '';
    if (Number(y & 1n) !== (c[0] & 1)) y = P256_P - y;
    var out = new Uint8Array(65); out[0] = 4; out.set(c.subarray(1), 1);
    for (var k = 64; k >= 33; k--) { out[k] = Number(y & 255n); y >>= 8n; }
    return _u8b64(out);
  } catch (e) { return ''; }
}
/** Lo de la seguridad 07-12 de un enlace («cifras.cifras»): { pk: clave pública base64, s: secreto en cifras } o null. */
export function inviteExtra(x) {
  var m = /^(\d{80})\.(\d{39})$/.exec(String(x || ''));
  if (!m) return null;
  var pk = pkFromDigits(m[1]);
  return pk ? { pk: pk, s: m[2] } : null;
}
/** La invitación MÍA vigente de ese código ({ at, used, sh? }: sh = hash del secreto) o null. */
export function inviteEntry(code) {
  if (!CODE_RE.test(String(code || ''))) return null;
  var e = _prune(_load())[code];
  return e || null;
}

/** De un enlace, el texto entero de la invitación o un ID suelto: { id: 'nx…', code: 'ABCDEFGH' | '' }; null si no hay ID. */
export function parseInvite(text) {
  var s = String(text || '').slice(0, 600).toUpperCase();
  var m = s.match(/NX[0-9A-Z]{8}(?:-([2-9A-HJ-NP-Z]{8}))?(?![0-9A-Z])/) || s.match(/NX[0-9A-Z]{8}/);
  if (!m) return null;
  var nm = '', x = '';
  var raw = String(text || '').slice(0, 600), k = raw.toUpperCase().indexOf(m[0]); var tl = k >= 0 ? raw.slice(k + m[0].length) : '';
  if (m[1]) { if (tl.charAt(0) === '~') { try { nm = _cleanName(decodeURIComponent((tl.slice(1).match(/^[^\s#?&]*/) || [''])[0])); } catch (e) { nm = ''; } } }
  var xm = m[1] ? X_RE.exec(tl.split(/\s/)[0]) : null; // seguridad 07-12: clave y secreto del que invita
  if (xm && inviteExtra(xm[1] + '.' + xm[2])) x = xm[1] + '.' + xm[2];
  return { id: m[0].slice(0, 10).toLowerCase(), code: m[1] || '', name: nm, x: x };
}

/** ¿Este código es una invitación MÍA vigente y sin usar? Si `use`, queda usada (un uso). */
export function takeInviteCode(code, use) {
  if (!CODE_RE.test(String(code || ''))) return false;
  var m = _prune(_load()), e = m[code];
  if (!e || e.used) return false;
  if (use) { e.used = _now(); _save(m); }
  return true;
}
export function inviteCodeOk(code) { return CODE_RE.test(String(code || '')); }

/** Compartir una invitación nueva por WhatsApp / TikTok / el menú del teléfono. Devuelve una promesa con el camino ('copiado' si solo se pudo copiar). */
export function shareInvite(target, myId, myName, cerca) { // cerca (F-227): a quien está al lado, el texto corto
  // 05-12 (dueño): seguro del nombre: sin nombre no sale ninguna invitación («Ahora no» → no se comparte nada, resuelve null)
  return conNombre(null, t('name_gate_invitar', 'Antes de invitar, pon tu nombre: así sabe quién le escribe.')).then(function(ok) {
    if (!ok) return null;
    var bi = (typeof window !== 'undefined') && window.bleInterface;
    return avisosAntesDeInvitar().then(function() { return _shareInvite(target, myId, (bi && bi.localDeviceName) || myName, cerca); });
  });
}
function _shareInvite(target, myId, myName, cerca) {
  var inv = createInvite(myId, myName, e2eMyPublicKey(), cerca);
  if (!inv) return Promise.reject(new Error(t('invite_share_fail', 'No se pudo compartir la invitación')));
  var pl = (typeof window !== 'undefined') && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE;
  var pkgs = SHARE_TARGETS[target] || [];
  console.log('[INVITE] invitación nueva (' + target + '), caduca en 7 días');
  var ok = function(via) { guiaAviso('invitar'); return via; }; // ya sabe invitar: la guía se salta ese paso
  if (pl && typeof pl.shareText === 'function') return Promise.resolve(pl.shareText({ text: inv.text, pkgs: pkgs })).then(function(r) { return ok((r && r.via) || target); });
  if (typeof navigator !== 'undefined' && navigator.share) return navigator.share({ text: inv.text }).then(function() { return ok('menu'); });
  if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(inv.text).then(function() { return ok('copiado'); });
  return Promise.reject(new Error(t('invite_share_fail', 'No se pudo compartir la invitación')));
}

// Gancho de pruebas
try { if (typeof window !== 'undefined') window.__nexoInvite = { create: createInvite, parse: parseInvite, take: takeInviteCode, link: inviteLink, share: shareInvite, extra: inviteExtra, entry: inviteEntry, pkDigits: pkToDigits }; } catch (e) {}
