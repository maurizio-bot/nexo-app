/**
 * fenix_entorno.js v1.0 (3148) — Fénix Entorno, fase 1. OCULTO: solo actúa con el interruptor de desarrollo encendido
 * (feEnabled; en las APK con número de build está siempre apagado). Apagado, lo que llega se ignora y se apunta en el registro.
 *
 * Principio A: la cuenta que vuelve NO es la llave vieja. El teléfono nuevo conserva su identidad nueva y anuncia un «registro de
 * sucesión» (k 'fs'): NEXO ID + llave vieja (ik, sk) → llave nueva (ik, sk), con época (ep), hora (ts), número único (n), la lista de
 * guardianes firmada por la llave vieja (ros, hecha por el teléfono viejo al respaldar) y las «atestaciones» de los guardianes
 * (cada una firmada con la llave de firma ECDSA de ese guardián). Todo firmado con la llave de firma nueva.
 * Los contactos lo aceptan solo si: firma buena; la llave vieja es la que ELLOS tienen; la época es justo la siguiente; el número no
 * se vio; la hora es razonable; y hay al menos t atestaciones válidas de guardianes distintos que ellos pueden comprobar (los suyos
 * propios o los de la lista firmada por la llave vieja). Aceptado: la llave nueva pasa a ser la del contacto con marca visible
 * (recoveredAt, en rojo hasta verificar el número de seguridad). Nunca se cambia una llave sin este registro (sigue el «clave cambiada»).
 * Principio B (veto, k 'fv'): el teléfono viejo firma «no soy yo» con su llave; exige el desbloqueo de NEXO o, si no lo hay, el bloqueo
 * de pantalla del teléfono (3150, dueño 16-11); sin ninguno no hay veto y los contactos rechazan los vetos «sin desbloqueo».
 * Gana la prueba más fuerte (rango 1 = más fuerte): 1 teléfono viejo con desbloqueo; 2 guardianes con retrato y firma vivos (fases
 * siguientes); 3 teléfono viejo sin desbloqueo; 4 solo atestaciones (fase 1). Un veto que gana: antes de aceptar, el registro de esa
 * época y anterior al veto se rechaza; después, se vuelve a la llave vieja con aviso. Si la llave vieja sigue hablando tras una
 * sucesión aceptada: aviso rojo de conflicto (no se confía en ninguna de las dos sin verificar) y se le reenvía el registro a ese
 * teléfono para que pueda vetar.
 * Formato de los textos firmados: etiquetas 'NEXO-FE-*' (no se pueden confundir con otras firmas del protocolo 2).
 *
 * FASE 2 (07-12, «terminar Fénix», FENIX_ENTORNO.md §8–§10 del privado):
 *  1. Llave del veto en el Keystore (FenixVeto.kt, Android 11+): EC P-256 que solo firma tras huella/cara/PIN del sistema (por uso).
 *     Se anuncia a los contactos firmada con la llave de la app ('fw'); el contacto fija la primera para esa llave de cuenta (otra
 *     distinta solo la sustituye si se sigue anunciando 48 h después). Con una llave fijada, un veto o un «sí» exige su firma: quien
 *     tenga las privadas viejas de la app (copia antigua, teléfono extraído) ya no puede declarar «con desbloqueo». Sin llave fijada
 *     (Android < 11 o contacto que aún no la recibió) sigue lo de la fase 1.
 *  2. Pregunta activa: el guardián, al dar fe, manda el reclamo ('fc') al teléfono de siempre por Bluetooth e internet; ahí se pregunta
 *     «¿eres tú?»: Aceptar → «sí» firmado con desbloqueo ('fy': los contactos aceptan la llave nueva con 1 atestación, rango 1);
 *     Cancelar → «si NO eres tú…» → veto. Un veto posterior al «sí» lo anula.
 *  3. Un reclamo ('fc' o 'fs' reenviado) solo hace aparecer la pregunta con ≥ 1 atestación válida de un guardián propio.
 *  4. Con la llave vieja hablando tras la sucesión (conflicto sin resolver) lo sensible no sale (feHoldSends → send.js).
 */
import { e2eMyPublicKey } from '../vault/e2e_crypto.js';
import { ratchetForget, ratchetMySigningKey, ratchetPeerBundle, ratchetSignFe } from '../vault/e2e_ratchet.js';
import { _recWindowOk } from './fenix_pure.js';
import { fxMinT, fxRule } from './fenix_regla.js';
import { t } from '../ui/i18n.js';
import { CIERRE } from './fenix_cierre.js';
import { storeGuard } from '../vault/carga_segura.js'; import { hayNet } from '../net/net_oida.js';

// P2·S3 (P-19; decisión del dueño 13-12 17:40, APROBADO 08:56): Entorno fase 1 ENCENDIDO para todos (antes apagado: en una APK
// numérica feEnabled() era siempre false y el registro de sucesión, la fe de los guardianes y el veto no corrían)
export var FE_ON_DEFAULT = true;
// P2·S3 (E-9): el veto caduca a los 7 días (antes era para siempre: un guardián bloqueaba la cuenta sin fin). Un veto nuevo firmado lo
// renueva; una hora de veto en el futuro cuenta como «ahora» (no se alarga solo)
export var FE_VETO_TTL = 7 * 24 * 3600 * 1000;
export function feVetoVivo(vt, now) { return !!vt && (now || Date.now()) - vt.ts < FE_VETO_TTL; }
var FE_FILE = 'nexo_fenix_entorno.json';
var DEV_KEY = 'nexo_dev_fenix_entorno';
var MIN = 60000, DAY = 86400000;
var FUTURE_MS = 5 * MIN, STALE_MS = 30 * DAY, ATT_BEFORE_MS = 2 * DAY, ATT_AFTER_MS = 10 * MIN, VK_SWAP_MS = 48 * 3600000, FS_NET_MS = DAY;
export var FE_RANK = { lock: 1, live: 2, nolock: 3, att: 4 };

var _B64K = /^[A-Za-z0-9+/=]{80,100}$/, _SIG = /^[A-Za-z0-9+/=]{40,200}$/, _HEX = /^[0-9a-f]{32}$/;
function _nid(id) { return (id || '').toString().toLowerCase().trim(); }
function _isNx(nx) { return /^nx[0-9a-z]{8}$/.test(nx || ''); }
function _subtle() { return (typeof window !== 'undefined' && window.crypto && window.crypto.subtle) || (globalThis.crypto && globalThis.crypto.subtle); }
function _utf8(s) { return new TextEncoder().encode(s); }
function _unb64(b) { var s = atob(b), o = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) o[i] = s.charCodeAt(i); return o; }
function _hexRand(n) { var b = (window.crypto || globalThis.crypto).getRandomValues(new Uint8Array(n)); return Array.prototype.map.call(b, function(x) { return ('0' + x.toString(16)).slice(-2); }).join(''); }
function _int(x) { return typeof x === 'number' && isFinite(x) && Math.floor(x) === x; }
function _plugin() { return (typeof window !== 'undefined' && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }
function _ev(name, detail) { try { window.dispatchEvent(new CustomEvent(name, { detail: detail })); } catch (e) {} }

// ---------- el interruptor ----------
function _devBuild() { var b = typeof window !== 'undefined' ? window.NEXO_BUILD : ''; return !/^\d+$/.test(String(b || '')); }
export function feEnabled() {
  // contraprueba en desarrollo: NEXO_FENIX_ENTORNO = false lo apaga (en una APK numérica no se puede apagar)
  if (_devBuild() && typeof window !== 'undefined' && window.NEXO_FENIX_ENTORNO === false) return false;
  if (FE_ON_DEFAULT) return true;
  if (!_devBuild()) return false;
  if (typeof window !== 'undefined' && window.NEXO_FENIX_ENTORNO === true) return true;
  try { return typeof localStorage !== 'undefined' && localStorage.getItem(DEV_KEY) === '1'; } catch (e) { return false; }
}
// Solo en compilaciones de desarrollo (sin número de build): en una APK publicada no hace nada
export function feSetDev(on) {
  if (!_devBuild()) return false;
  try { if (on) localStorage.setItem(DEV_KEY, '1'); else localStorage.removeItem(DEV_KEY); } catch (e) {}
  return feEnabled();
}

// ---------- textos firmados ----------
function _attBody(nx, ep, n, oldIk, nwIk, nwSk, g, ts, ev) { return ['NEXO-FE-ATT', 1, nx, ep, n, oldIk, nwIk, nwSk, g, ts, (ev || []).join(',')].join('|'); }
function _rosBody(ros) { return ['NEXO-FE-ROS', 1, ros.nx, ros.old, ros.ts, (ros.g || []).map(function(x) { return x[0] + ':' + x[1]; }).join(',')].join('|'); }
function _recBody(r) {
  return ['NEXO-FE-REC', 1, r.nx, r.ep, r.ts, r.n, r.old.ik, r.old.sk, r.nw.ik, r.nw.sk, r.t,
    (r.att || []).map(function(a) { return a.g + ':' + a.ts + ':' + a.sig; }).join(','), (r.ros && r.ros.sig) || ''].join('|');
}
function _vetoBody(v) { var b = ['NEXO-FE-VETO', 1, v.nx, v.ep, v.old, v.ts, v.vn, v.au]; if (v.vk) b.push(v.vk); return b.join('|'); }
// SEG-M2: a QUÉ petición dice que no (firma aparte: las versiones anteriores no la conocen y siguen aceptando el veto)
function _vetoNBody(v) { return ['NEXO-FE-VETO-N', 1, v.nx, v.ep, v.vn, v.n, v.nik, v.nsk].join('|'); }
// La hora del último «no» que vale contra ESTA petición y llaves: los que van a otra (firmado: _vetoNBody) no cuentan; los que no lo dicen, sí
function _noDe(vt, n, ik, sk) { return !vt ? 0 : !vt.p ? vt.ts : Math.max(vt.g || 0, vt.p[n + '|' + ik + '|' + sk] || 0); }
function _vkBody(w) { return ['NEXO-FE-VK', 1, w.nx, w.ik, w.vk, w.ts].join('|'); }
function _yesBody(y) { return ['NEXO-FE-YES', 1, y.nx, y.ep, y.n, y.old, y.nik, y.nsk, y.ts, y.vk || ''].join('|'); }

export async function feVerify(skB64, sigB64, text) {
  try {
    if (!_B64K.test(skB64 || '') || !_SIG.test(sigB64 || '')) return false;
    var k = await _subtle().importKey('raw', _unb64(skB64), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    return await _subtle().verify({ name: 'ECDSA', hash: 'SHA-256' }, k, _unb64(sigB64), _utf8(text));
  } catch (e) { return false; }
}

// sign: async (texto) → firma base64 (la llave de firma de quien firma)
export async function feAttest(sign, f) {
  var ev = (f.ev || []).filter(function(x) { return /^[a-z]{1,8}$/.test(x); }).slice(0, 8);
  var sig = await sign(_attBody(f.nx, f.ep, f.n, f.oldIk, f.nwIk, f.nwSk, f.g, f.ts, ev));
  return sig ? { g: f.g, ep: f.ep, old: f.oldIk, n: f.n, ts: f.ts, ev: ev, sig: sig } : null;
}
export async function feRoster(sign, nx, oldIk, list, ts) {
  var ros = { nx: nx, old: oldIk, ts: ts, g: (list || []).filter(function(x) { return _isNx(x[0]) && (!x[1] || _B64K.test(x[1])); }).slice(0, 30) };
  ros.sig = await sign(_rosBody(ros));
  return ros.sig ? ros : null;
}
export async function feBuildRecord(sign, f) {
  var r = { v: 1, k: 'fs', nx: f.nx, ep: f.ep, ts: f.ts, n: f.n, old: { ik: f.old.ik, sk: f.old.sk }, nw: { ik: f.nw.ik, sk: f.nw.sk }, t: f.t,
    att: (f.att || []).slice(0, 20).map(function(a) { return { g: a.g, ts: a.ts, ev: a.ev || [], sig: a.sig }; }) };
  if (f.ros) r.ros = f.ros;
  r.sig = await sign(_recBody(r));
  return r.sig ? r : null;
}
// hw (fase 2): async (texto) → firma con la llave del veto del Keystore (el sistema pide el desbloqueo) o null; va solo si f.vk
export async function feBuildVeto(sign, f, hw) {
  var v = { v: 1, k: 'fv', nx: f.nx, ep: f.ep, old: f.old, ts: f.ts, vn: f.vn || _hexRand(16), au: f.au === 'lock' ? 'lock' : 'none' };
  if (f.vk) { v.vk = f.vk; v.vks = hw ? await hw(_vetoBody(v)) : null; if (!v.vks) return null; }
  v.sig = await sign(_vetoBody(v));
  if (v.sig && _HEX.test(f.n || '') && f.nik && f.nsk) { v.n = f.n; v.nik = f.nik; v.nsk = f.nsk; v.ns = await sign(_vetoNBody(v)); }
  return v.sig ? v : null;
}
// Fase 2: «sí, soy yo» del teléfono de siempre para ESTA petición (n) y ESTAS llaves nuevas (nik, nsk)
export async function feBuildYes(sign, f, hw) {
  var y = { v: 1, k: 'fy', nx: f.nx, ep: f.ep, n: f.n, old: f.old, nik: f.nik, nsk: f.nsk, ts: f.ts };
  if (f.vk) { y.vk = f.vk; y.vks = hw ? await hw(_yesBody(y)) : null; if (!y.vks) return null; }
  y.sig = await sign(_yesBody(y));
  return y.sig ? y : null;
}
// Fase 2: anuncio de la llave del veto (pública del Keystore), firmado con la llave de la app
export async function feBuildVkAnn(sign, f) {
  var w = { v: 1, k: 'fw', nx: f.nx, ik: f.ik, vk: f.vk, ts: f.ts };
  w.sig = await sign(_vkBody(w));
  return w.sig ? w : null;
}

function _recShape(r) {
  return !!(r && r.v === 1 && r.k === 'fs' && _isNx(r.nx) && _int(r.ep) && r.ep >= 1 && r.ep < 1e6 && _int(r.ts) && _HEX.test(r.n || '') &&
    r.old && _B64K.test(r.old.ik || '') && _B64K.test(r.old.sk || '') && r.nw && _B64K.test(r.nw.ik || '') && _B64K.test(r.nw.sk || '') &&
    _int(r.t) && r.t >= 1 && r.t <= 20 && Array.isArray(r.att) && r.att.length <= 20 && _SIG.test(r.sig || ''));
}
function _vetoShape(v) {
  return !!(v && v.v === 1 && v.k === 'fv' && _isNx(v.nx) && _int(v.ep) && v.ep >= 1 && _int(v.ts) && _B64K.test(v.old || '') &&
    _HEX.test(v.vn || '') && (v.au === 'lock' || v.au === 'none') && _SIG.test(v.sig || '') && _hwShape(v));
}
function _hwShape(o) { return o.vk == null || (_B64K.test(o.vk) && _SIG.test(o.vks || '')); }
function _yesShape(y) {
  return !!(y && y.v === 1 && y.k === 'fy' && _isNx(y.nx) && _int(y.ep) && y.ep >= 1 && _HEX.test(y.n || '') && _B64K.test(y.old || '') &&
    _B64K.test(y.nik || '') && _B64K.test(y.nsk || '') && _int(y.ts) && _SIG.test(y.sig || '') && _hwShape(y));
}
function _vkShape(w) { return !!(w && w.v === 1 && w.k === 'fw' && _isNx(w.nx) && _B64K.test(w.ik || '') && _B64K.test(w.vk || '') && _int(w.ts) && _SIG.test(w.sig || '')); }

// ---------- fase 2: la llave del veto que este contacto tiene fijada (por llave de cuenta ik) ----------
export function feVkPinned(c, ik) { var p = c && c.feVk && c.feVk[ik]; return (p && p.vk) || null; }
// → 'pinned' (la primera) | 'same' | 'pending' (otra distinta: espera 48 h) | 'swapped' (la otra, tras 48 h anunciándose)
export function feNoteVk(c, ik, vk, now) {
  var m = c.feVk = c.feVk || {}, p = m[ik];
  if (!p) {
    m[ik] = { vk: vk, at: now };
    var ks = Object.keys(m); if (ks.length > 3) delete m[ks[0]]; // la de la llave actual y las dos anteriores
    return 'pinned';
  }
  if (p.vk === vk) { delete p.nx; return 'same'; } // la de siempre sigue viva: se cancela un cambio pendiente
  if (!p.nx || p.nx.vk !== vk) { p.nx = { vk: vk, since: now }; return 'pending'; }
  if (now - p.nx.since >= VK_SWAP_MS) { m[ik] = { vk: vk, at: now }; return 'swapped'; }
  return 'pending';
}
// Con llave fijada: la firma del Keystore es obligatoria y debe ser con ESA llave. Sin llave fijada: si trae una, debe ser buena.
async function _hwOk(c, ik, o, body) {
  var pin = feVkPinned(c, ik);
  if (pin && o.vk !== pin) return 'no_hw';
  if (o.vk && !(await feVerify(o.vk, o.vks, body))) return 'bad_sig';
  return '';
}
// Conflicto llave vieja/nueva sin resolver (feNoteOldKey): lo sensible no sale hacia ese contacto (send.js)
export function feHoldSends(c) { return !!(feEnabled() && c && c.feConflict && c.verified !== c.publicKey); }
// ¿Este «sí» es el de este reclamo? (los guardados con una versión anterior no llevan todo: basta la petición)
function _deEsta(c, k, y) { return (c.n || k) === y.n && (!c.nw || !y.nik || (c.nw.ik === y.nik && c.nw.sk === y.nsk && c.ep === y.ep)); }
export function feVetoRank(v) { return v.au === 'lock' ? FE_RANK.lock : FE_RANK.nolock; }

// ¿Aceptar este registro? c = el contacto (su llave actual y su estado Fénix Entorno, c.fe); view = lo que este teléfono sabe:
// { now, minT, oldSk (llave de firma que YO tengo para la llave actual del contacto), keyOf(g) (la de firma de un guardián que
// yo conozco, o null) }. → { ok, why, valid, unknown, bad, need, rank }
export async function feCheckRecord(r, c, view) {
  var out = { ok: false, why: '', valid: 0, unknown: 0, bad: 0, need: 0, rank: FE_RANK.att };
  if (!_recShape(r)) { out.why = 'shape'; return out; }
  var nx = _nid(c && (c.nexoId || c.deviceUUID)), fe = (c && c.fe) || {}, cur = fe.ep || 0, now = view.now;
  if (!c || nx !== r.nx) { out.why = 'not_contact'; return out; }
  if (!c.publicKey) { out.why = 'no_key'; return out; }
  // El «sí, soy yo» (rango 1) para esta misma petición y llaves, si es posterior al último «no»: también vuelve a abrir la que se deshizo
  var vt = fe.vt && fe.vt[r.ep], ap = fe.ap && fe.ap.ep === r.ep && fe.ap.n === r.n && fe.ap.nik === r.nw.ik && fe.ap.nsk === r.nw.sk && _noDe(vt, r.n, r.nw.ik, r.nw.sk) < fe.ap.ts ? fe.ap : null;
  if ((fe.seen || []).indexOf(r.n) >= 0 && !(ap && fe.st === 'vetoed')) { out.why = fe.st === 'ok' && fe.n === r.n ? 'dup' : 'replay'; return out; }
  if (r.ep <= cur) { out.why = 'old_epoch'; return out; }
  if (r.ep > cur + 1) { out.why = 'epoch_gap'; return out; }
  if (r.ts > now + FUTURE_MS) { out.why = 'future'; return out; }
  if (now - r.ts > STALE_MS) { out.why = 'stale'; return out; }
  if (r.old.ik !== c.publicKey) { out.why = 'old_key_mismatch'; return out; }
  if (!view.oldSk) { out.why = 'old_unknown'; return out; }
  if (r.old.sk !== view.oldSk) { out.why = 'old_key_mismatch'; return out; }
  if (r.nw.ik === r.old.ik || r.nw.sk === r.old.sk) { out.why = 'same_key'; return out; }
  if (!(await feVerify(r.nw.sk, r.sig, _recBody(r)))) { out.why = 'bad_sig'; return out; }
  // Guardianes que puedo comprobar: los míos y los de la lista firmada por la llave vieja (anterior al registro)
  var ros = {}, rosOk = false; // S2 r1 (validador 09:55): r.n es el NONCE del registro, no un conteo; los guardianes reales salen solo de la lista firmada por la llave vieja
  if (r.ros && r.ros.nx === r.nx && r.ros.old === r.old.ik && _int(r.ros.ts) && r.ros.ts <= r.ts + FUTURE_MS && Array.isArray(r.ros.g) &&
      await feVerify(view.oldSk, r.ros.sig, _rosBody(r.ros))) { rosOk = true; r.ros.g.forEach(function(x) { if (_isNx(x[0]) && x[0] !== r.nx) ros[x[0]] = x[1]; }); }
  var nReal = Object.keys(ros).length;
  // 3149 (revisión): el veto se mide contra la hora de cada ATESTACIÓN (la firma el guardián), no contra la del registro (la pone el
  // teléfono nuevo: rehaciendo el mismo registro con una hora posterior se saltaba el veto, incluso uno con desbloqueo). Una atestación
  // anterior o igual a un veto que gana a su prueba no cuenta: tras un veto hacen falta atestaciones nuevas.
  var vtVivo = vt && feVetoVivo(vt, now) ? vt : null; // P2·S3: pasados 7 días el veto ya no frena un registro nuevo, pero SIGUE anulando las atestaciones de antes de él
  // Fase 2: un veto posterior al «sí» lo anula (arriba; aunque ya caducó, no revive); un «sí» posterior a un veto lo deja sin efecto
  if (ap) { vt = null; vtVivo = null; }
  var seenG = {}, strong = 0, voided = 0, pinned = false, cerca = {}, dan = [];
  for (var i = 0; i < r.att.length; i++) {
    var a = r.att[i] || {}, g = _nid(a.g);
    if (!_isNx(g) || g === r.nx || seenG[g] || !_int(a.ts) || !Array.isArray(a.ev)) { out.bad++; continue; }
    seenG[g] = 1;
    if (a.ts < r.ts - ATT_BEFORE_MS || a.ts > r.ts + ATT_AFTER_MS || a.ts > now + FUTURE_MS) { out.bad++; continue; } // P1 S1 e3: hora futura no gana a un veto
    var sk = view.keyOf(g) || ros[g];
    if (!sk) { out.unknown++; continue; }
    if (!(await feVerify(sk, a.sig, _attBody(r.nx, r.ep, r.n, r.old.ik, r.nw.ik, r.nw.sk, g, a.ts, a.ev)))) { out.bad++; continue; }
    var live = a.ev.indexOf('rv') >= 0 && a.ev.indexOf('fv') >= 0; // retrato y firma vivos (fases siguientes)
    if (vt && a.ts <= vt.ts && vt.rk <= (live ? FE_RANK.live : FE_RANK.att)) { voided++; continue; }
    out.valid++;
    // Dueño 23-12: solo confirman los guardianes de su lista firmada; otro contacto mío no es guardián suyo. (Con el «sí, soy yo» confirma el teléfono de siempre)
    var listado = Object.prototype.hasOwnProperty.call(ros, g);
    if (!ap && !listado) continue;
    dan.push(a.ts);
    if (live) strong++;
    if (listado && a.ev.indexOf('cp') >= 0) cerca[g] = a.ts; // SEG-M2: dio fe con el teléfono nuevo delante
    if (listado && a.ev.indexOf('pin') >= 0) pinned = true; // S2 r2 p1 (validador 16-12 18:20): solo un guardián de la lista firmada por la llave vieja; el guardián solo lo pone tras pasar su comprobación del PIN (firmado en _attBody)
  }
  // S2 r1: need nunca sale de r.n ni de lo que diga el registro (lo firma la llave NUEVA, o sea el que pide); r.t solo sube, nunca baja.
  // Sin lista firmada válida por la llave vieja (o vacía) nadie cuenta (dueño 23-12): el teléfono de siempre reparte otra copia con su lista (fenix.js, `gs`);
  // un solo guardián real → 1 solo con 'pin' en su atestación, si no 2; con ≥ 2 → fxMinT(nReal, r.t)
  var tMax = fxRule(10).t;
  out.need = ap ? 1 : !rosOk || nReal < 1 ? Math.max(tMax, r.t) : nReal === 1 ? Math.max(pinned ? 1 : 2, r.t) : fxMinT(nReal, r.t);
  if (dan.length < out.need) { out.why = voided ? 'vetoed' : 'too_few'; return out; }
  out.rank = ap ? FE_RANK.lock : strong >= out.need ? FE_RANK.live : FE_RANK.att;
  if (vtVivo && vtVivo.ts >= r.ts && vtVivo.rk <= out.rank) { out.why = 'vetoed'; return out; }
  out.ok = true; out.why = 'ok'; out.cerca = cerca; out.ros = rosOk ? r.ros : null;
  dan.sort(function(x, y) { return y - x; }); out.primera = dan[dan.length - 1] || 0; out.desde = Math.max(dan[out.need - 1] || 0, ap ? ap.ts : 0); // desde entonces hay fe bastante
  return out;
}

// Aplica un registro aceptado al contacto. info: { prevIk, prevSk, now, rank, cerca, desde, primera, ros }
export function feApplyRecord(c, r, info) {
  var fe = c.fe || { ep: 0 };
  fe.seen = (fe.seen || []).concat(r.n).slice(-20);
  fe.ep = r.ep; fe.n = r.n; fe.st = 'ok'; fe.at = info.now; fe.rts = r.ts; fe.rk = info.rank || FE_RANK.att;
  fe.prevIk = info.prevIk; fe.prevSk = info.prevSk; fe.rec = r; fe.cerca = info.cerca || {}; fe.desde = info.desde || 0; fe.primera = info.primera || 0; fe.ros = info.ros || null; // ros: la lista del registro, solo si la firmó su llave de antes
  c.fe = fe;
  c.publicKey = r.nw.ik;
  if (c.pendingKey === r.nw.ik) delete c.pendingKey;
  delete c.verified; delete c.pkHearsay; delete c.netHold; delete c.feConflict; delete c.feWarn; delete c.kv; delete c.pendingKv; // D1: la de Fénix manda
  c.recoveredAt = info.now;
  return c;
}

// ¿Vale este veto? → { ok, why, mode: 'rollback' (deshacer la sucesión aceptada) | 'store' (guardar: rechaza el registro de esa
// época que llegue) | 'warn' (bueno pero más débil que la prueba del registro aceptado: solo aviso) }
export async function feCheckVeto(v, c, view) {
  var out = { ok: false, why: '', mode: '' };
  if (!_vetoShape(v)) { out.why = 'shape'; return out; }
  var nx = _nid(c && (c.nexoId || c.deviceUUID)), fe = (c && c.fe) || {};
  if (!c || nx !== v.nx) { out.why = 'not_contact'; return out; }
  if (v.au !== 'lock') { out.why = 'no_lock'; return out; } // 3150 (dueño 16-11): sin desbloqueo no hay veto
  if (v.ts > view.now + FUTURE_MS) { out.why = 'future'; return out; }
  if (view.now - v.ts > STALE_MS) { out.why = 'stale'; return out; }
  var sk = null;
  if (fe.st === 'ok' && v.ep === fe.ep) {
    if (v.old !== fe.prevIk) { out.why = 'old_key_mismatch'; return out; }
    sk = fe.prevSk;
    if (fe.primera && v.ts < Math.min(fe.primera, fe.rts || 0) - FUTURE_MS) { out.why = 'anterior'; return out; } // de antes de que nadie diera fe de esta: era para otra; ni deshace ni avisa
    if (fe.rk === FE_RANK.lock && fe.ap && fe.ap.n === fe.n && fe.ap.nik === c.publicKey && fe.ap.ts > v.ts) { out.why = 'anterior_al_si'; return out; } // después de ese «no» dijo «sí, soy yo» a ESTA
    // desde que hubo fe bastante, no desde la hora que puso el teléfono nuevo: igual que si el «no» llega antes que el registro
    out.mode = (feVetoRank(v) <= (fe.rk || FE_RANK.att) && v.ts >= Math.min(fe.desde || fe.rts || 0, fe.rts || 0)) ? 'rollback' : 'warn';
  } else if (v.ep === (fe.ep || 0) + 1 && v.old === c.publicKey) {
    sk = view.oldSk; out.mode = 'store';
  } else { out.why = 'no_match'; return out; }
  if (!sk || !(await feVerify(sk, v.sig, _vetoBody(v)))) { out.why = 'bad_sig'; out.mode = ''; return out; }
  var hw = await _hwOk(c, v.old, v, _vetoBody(v));
  if (hw) { out.why = hw; out.mode = ''; return out; }
  if (_HEX.test(v.n || '') && _B64K.test(v.nik || '') && _B64K.test(v.nsk || '') && (await feVerify(sk, v.ns, _vetoNBody(v)))) out.de = v.n + '|' + v.nik + '|' + v.nsk; // a cuál dice que no
  // el «no» era para otra petición y a ESTA el teléfono de siempre le dijo «sí»
  if (out.mode !== 'store' && fe.rk === FE_RANK.lock && fe.ap && fe.ap.n === fe.n && fe.ap.nik === c.publicKey && out.de && out.de !== fe.n + '|' + c.publicKey + '|' + fe.ap.nsk) { out.why = 'otra'; out.mode = ''; return out; }
  out.ok = true; out.why = 'ok';
  return out;
}

// Fase 2: ¿vale este «sí, soy yo»? → { ok, why, mode: 'stored' (antes del registro) | 'upgraded' (registro de esa petición ya aceptado) }
export async function feCheckYes(y, c, view) {
  var out = { ok: false, why: '', mode: '' };
  if (!_yesShape(y)) { out.why = 'shape'; return out; }
  var nx = _nid(c && (c.nexoId || c.deviceUUID)), fe = (c && c.fe) || {};
  if (!c || nx !== y.nx) { out.why = 'not_contact'; return out; }
  if (y.ts > view.now + FUTURE_MS) { out.why = 'future'; return out; }
  if (view.now - y.ts > STALE_MS) { out.why = 'stale'; return out; }
  var sk = null;
  if (fe.st === 'ok' && y.ep === fe.ep && y.n === fe.n && y.old === fe.prevIk && fe.rec && fe.rec.nw.ik === y.nik && fe.rec.nw.sk === y.nsk) { sk = fe.prevSk; out.mode = 'upgraded'; }
  else if (y.ep === (fe.ep || 0) + 1 && y.old === c.publicKey) { sk = view.oldSk; out.mode = 'stored'; }
  else { out.why = 'no_match'; return out; }
  if (!sk || !(await feVerify(sk, y.sig, _yesBody(y)))) { out.why = 'bad_sig'; out.mode = ''; return out; }
  var hw = await _hwOk(c, y.old, y, _yesBody(y));
  if (hw) { out.why = hw; out.mode = ''; return out; }
  out.ok = true; out.why = 'ok';
  return out;
}
export function feApplyYes(c, y, mode, now) {
  var fe = c.fe = c.fe || { ep: 0 };
  fe.ap = { ep: y.ep, n: y.n, nik: y.nik, nsk: y.nsk, ts: Math.min(y.ts, now || Date.now()) }; // P1 S1 e3: como el veto, hora futura = ahora
  if (mode === 'upgraded') fe.rk = FE_RANK.lock;
  return c;
}

// Vuelve a la llave de antes de la sucesión aceptada (veto del teléfono de siempre o «No fue él»)
export function feRechazar(c, now) {
  var fe = c.fe, nw = c.publicKey;
  c.publicKey = fe.prevIk;
  if (c.pendingKey === fe.prevIk) delete c.pendingKey;
  c.rejectedKey = nw;
  delete c.verified; delete c.recoveredAt; delete c.feConflict;
  fe.st = 'vetoed'; fe.ep = fe.ep - 1; fe.vetoedAt = now;
  c.feWarn = now;
}
export function feApplyVeto(c, v, mode, now, de) {
  var fe = c.fe = c.fe || { ep: 0 };
  fe.vt = fe.vt || {};
  var old = fe.vt[v.ep], rk = feVetoRank(v), vts = Math.min(v.ts, now || Date.now()); // P2·S3: hora futura = ahora
  if (!old || vts > old.ts || rk < old.rk) fe.vt[v.ep] = { ts: Math.max(vts, (old && old.ts) || 0), rk: Math.min(rk, (old && old.rk) || 9), g: old ? (old.p ? old.g || 0 : old.ts) : 0, p: Object.assign({}, old && old.p) };
  var nv = fe.vt[v.ep]; // g: la hora del último que no dice a cuál; p: la de los que sí (con demasiados, valen contra todas)
  if (!nv.p) { nv.g = nv.ts; nv.p = {}; }
  if (de && (nv.p[de] || Object.keys(nv.p).length < 10)) nv.p[de] = Math.max(vts, nv.p[de] || 0); else nv.g = Math.max(vts, nv.g || 0);
  if (mode === 'rollback') { fe.ep = v.ep; feRechazar(c, now); } else if (mode === 'warn') c.feWarn = now;
  return c;
}

// La llave VIEJA vuelve a hablar después de una sucesión aceptada → conflicto visible (true si se marcó ahora)
export function feNoteOldKey(c, pk, now) {
  if (!c || !c.fe || c.fe.st !== 'ok' || !pk || pk !== c.fe.prevIk || pk === c.publicKey || c.feConflict) return false;
  c.feConflict = now;
  return true;
}

// ---------- en la app ----------
export class FenixEntorno {
  constructor(ble, fx) {
    this.ble = ble; this.fx = fx;
    this.mine = null;      // teléfono nuevo: mi registro de sucesión (se manda a cada contacto)
    this.out = [];         // teléfono viejo: mis vetos (se mandan a cada contacto)
    this.claims = {};      // teléfono viejo: registros que reclaman mi cuenta (n → registro)
    this.to = {};          // teléfono nuevo: nexoId → cuándo le mandé el registro por el buzón de internet
    this.sent = {};        // (sesión) nexoId → qué se le mandó ya
    this.gate = null;      // async (título) → { need, ok }: el desbloqueo de NEXO (app_lock.js)
    this.signer = null;    // pruebas: { ik, sk, sign }
    this.keys = null;      // pruebas: nexoId → paquete público { ik, sk }
    this.yes = [];         // teléfono viejo (fase 2): mis «sí, soy yo» (se mandan a cada contacto)
    this.vkPub = null;     // fase 2: pública de mi llave del veto del Keystore (null: este teléfono no la tiene)
    this.vkApi = null;     // pruebas: sustituye al nativo { key(), sign(texto, título) }
    this._win = [];
    this.ready = null; this._reglas = { mira: feCheckRecord, veto: feApplyVeto };
    var self = this;
    this._g = storeGuard(FE_FILE, function() { self._save(); }); // S-28: sin poder leerlo no se escribe encima
    if (_devBuild() && typeof window !== 'undefined') window.nexoDevFenixEntorno = feSetDev;
  }
  on() { return feEnabled(); }
  me() { return _nid(this.ble && this.ble.localNexoId); }
  _myIk() { return this.signer ? this.signer.ik : e2eMyPublicKey(); }
  _mySk() { return this.signer ? this.signer.sk : ratchetMySigningKey(); }
  _sign(text) { return this.signer ? this.signer.sign(text) : ratchetSignFe(text); }
  _bundle(nx) { return this.keys ? this.keys(nx) : ratchetPeerBundle(nx); }
  _contacts() { return (this.ble && typeof this.ble.getBLEContacts === 'function') ? (this.ble.getBLEContacts() || []) : []; }
  _find(list, nx) { return list.find(function(x) { return _nid(x.nexoId || x.deviceUUID) === nx; }); }
  _saveContacts(list) { if (typeof window !== 'undefined' && typeof window.vaultSaveContacts === 'function') window.vaultSaveContacts(list); }
  init() {
    var self = this;
    if (self.ready) return self.ready;
    self._leyendo = true;
    self.ready = self._g.load(_plugin(), function(d) { // (leído tarde: se une con lo apuntado entretanto)
      if (!d || typeof d !== 'object') return;
      if (!self.mine) self.mine = d.mine || null;
      self.out = (d.out || []).concat(self.out); self.yes = (d.yes || []).concat(self.yes);
      var dc = d.claims || {}; Object.keys(self.claims).forEach(function(n) { if (dc[n] && dc[n].dec && !self.claims[n].dec) { self.claims[n].dec = dc[n].dec; self.claims[n].vn = dc[n].vn; } }); // lo decidido no se olvida
      self.claims = Object.assign({}, dc, self.claims);
      self.to = Object.assign({}, d.to, self.to);
    }).then(function() {
      self._leyendo = false;
      if (self.on()) self.ensureVk();
      self._cierreDi();
    });
    return self.ready;
  }
  _save() {
    var pl = _plugin();
    if (!pl || typeof pl.saveToFile !== 'function' || this._g.hold()) return Promise.resolve();
    return pl.saveToFile({ filename: FE_FILE, content: JSON.stringify({ v: 1, mine: this.mine, out: this.out, claims: this.claims, yes: this.yes, to: this.to }) }).catch(function() {});
  }
  // ---------- fase 2: la llave del veto en el Keystore (FenixVeto.kt) ----------
  _vk() {
    if (this.vkApi) return this.vkApi;
    var pl = _plugin();
    if (!pl || typeof pl.feVetoLlave !== 'function' || typeof pl.feVetoFirmar !== 'function') return null;
    return { key: function() { return pl.feVetoLlave(); }, sign: function(text, title, solo) { return pl.feVetoFirmar(solo ? { text: text, title: title, soloHuella: true, cerrar: t('close', 'Cerrar') } : { text: text, title: title }); } };
  }
  // Crea (si no existe) y lee la pública. Android < 11, sin bloqueo de pantalla o nativo viejo → sin llave (sigue lo de la fase 1)
  ensureVk() {
    var self = this, api = self._vk();
    if (!api) return Promise.resolve(null);
    return Promise.resolve(api.key()).then(function(r) {
      if (r && _B64K.test(r.pub || '')) { if (self.vkPub !== r.pub) { self.vkPub = r.pub; self._fw = null; } }
      else if (r && r.none) console.warn('[FENIX-E] Sin bloqueo de pantalla: no hay llave del veto en el Keystore');
      return self.vkPub;
    }).catch(function(e) { console.log('[FENIX-E] Sin llave del veto en el Keystore: ' + (e && e.message)); return null; });
  }
  _vkAnn() {
    if (!this.vkPub) return Promise.resolve(null);
    if (!this._fw || this._fwFor !== this.vkPub) { this._fwFor = this.vkPub; this._fw = feBuildVkAnn(this._sign.bind(this), { nx: this.me(), ik: this._myIk(), vk: this.vkPub, ts: Date.now() }).catch(function() { return null; }); }
    return this._fw;
  }
  // Firma «con desbloqueo». Con la llave del Keystore el propio sistema pide huella/cara/PIN (prueba real); sin ella, el desbloqueo de
  // NEXO o el del teléfono (lo declara la app). build(vk, hw) → objeto firmado. → el objeto o 'no_lock' | 'auth_failed' | 'no_key'
  // solo (el «sí»): vale únicamente la huella, y la pide el sistema; sin la llave del Keystore no hay con qué comprobarla → 'no_huella'
  async _unlockSign(title, build, solo) {
    var self = this, api = self._vk();
    if (api && !self.vkPub) await self.ensureVk();
    if (api && self.vkPub) {
      var st = {};
      var o = await build(self.vkPub, async function(text) {
        try { st = (await api.sign(text, title, solo)) || {}; } catch (e) { st = { ok: false, reason: e && e.message }; }
        return st.ok && _SIG.test(st.sig || '') ? st.sig : null;
      });
      if (o) return o;
      if (st.renew) { console.warn('[FENIX-E] La llave del veto se invalidó (cambió el bloqueo de pantalla): nueva, se anuncia otra vez'); self.vkPub = null; self.ensureVk(); }
      self._huella = st.huella || '';
      if (st.huella || (solo && st.none)) return 'no_huella';
      if (st.none) return 'no_lock';
      console.warn('[FENIX-E] Desbloqueo del sistema no confirmado: ' + (st.reason || '?'));
      return st.ok === false ? 'auth_failed' : 'no_key';
    }
    if (solo) return 'no_huella';
    var g = self.gate ? await self.gate(title) : null;
    if (!g || g.none) return 'no_lock';
    if (!g.ok) return 'auth_failed';
    return (await build(null, null)) || 'no_key';
  }
  // Lo del teléfono viejo (veto, «sí») a todos: por Bluetooth a los contactos con enlace listo y por internet a mis guardianes y al
  // guardián que preguntó (los demás, al conectar: onPeer)
  _broadcast(type, obj, key, extra) {
    var self = this, me = self.me();
    self._contacts().forEach(function(c) {
      var nx = _nid(c.nexoId || c.deviceUUID), dev = self.fx && typeof self.fx._readyDevice === 'function' ? self.fx._readyDevice(nx) : null;
      if (dev) { (self.sent[nx] = self.sent[nx] || {})[key] = 1; self._send(dev, { type: type, r: obj }); }
    });
    var net = self.ble && self.ble.net, to = {};
    Object.keys((self.fx && self.fx.state && self.fx.state.nodes) || {}).concat(extra || []).forEach(function(g) { g = _nid(g); if (_isNx(g) && g !== me) to[g] = 1; });
    if (!net || typeof net.sendFenix !== 'function') return;
    Object.keys(to).forEach(function(g) { net.sendFenix(g, { k: type, p: obj }).catch(function() {}); });
  }
  _view(c, list) {
    var self = this, me = self.me(), nx = _nid(c.nexoId || c.deviceUUID), b = self._bundle(nx);
    var oldSk = (b && b.ik === c.publicKey) ? b.sk : (c.fe && c.fe.prevIk === c.publicKey ? c.fe.prevSk : null);
    return { now: Date.now(), minT: Math.max(1, (self.fx && self.fx.cfg && self.fx.cfg.t) || 6), oldSk: oldSk || null,
      keyOf: function(g) {
        if (g === me) return self._mySk();
        var gc = self._find(list, g), gb = gc && gc.publicKey && !gc.pendingKey && !gc.pkHearsay ? self._bundle(g) : null;
        return gb && gb.ik === gc.publicKey ? gb.sk : null;
      } };
  }
  _send(dev, obj) {
    if (!dev || !this.ble || typeof this.ble._sendMessageNative !== 'function') return Promise.resolve();
    return Promise.resolve(this.ble._sendMessageNative(dev, JSON.stringify(Object.assign({ v: 1, from: this.me() }, obj)), null)).catch(function() {});
  }

  // --- teléfono nuevo: lo que va en la petición de recuperación ('fq') ---
  askExtra(rec) {
    if (!this.on() || !rec) return null;
    var sk = this._mySk();
    if (!sk) { console.warn('[FENIX-E] Sin llave de firma todavía: la petición sale sin Fénix Entorno'); return null; }
    rec.fe = rec.fe || { n: _hexRand(16) };
    return { fe: { n: rec.fe.n, nk: sk } };
  }
  // --- guardián: lo que trae la petición ---
  reqExtra(p) {
    if (!this.on() || !p || !p.fe || !_HEX.test(p.fe.n || '') || !_B64K.test(p.fe.nk || '')) return null;
    return { n: p.fe.n, nk: p.fe.nk };
  }
  // --- guardián: atestación para el teléfono nuevo (va con su fragmento) ---
  async attest(owner, req, evExtra) {
    if (!this.on() || !req || !req.fe || !_B64K.test(req.pk || '')) return null;
    var c = this._find(this._contacts(), _nid(owner));
    if (!c || !c.publicKey || c.publicKey === req.pk) return null;
    var ep = ((c.fe && c.fe.ep) || 0) + 1;
    // 3149 (revisión): si el teléfono de siempre ya dijo «no soy yo» para esta época, este guardián no da fe (con la prueba de hoy,
    // solo atestación, cualquier veto gana)
    // P2·S3: pasado el TTL (7 d) el guardián vuelve a dar fe ante un registro nuevo
    if (c.fe && c.fe.vt && feVetoVivo(c.fe.vt[ep])) { console.warn('[FENIX-E] No doy fe para ' + _nid(owner) + ': su teléfono vetó esta recuperación'); return null; }
    var a = await feAttest(this._sign.bind(this), { nx: _nid(owner), ep: ep, n: req.fe.n, oldIk: c.publicKey, nwIk: req.pk, nwSk: req.fe.nk, g: this.me(), ts: Date.now(), ev: ['sh'].concat(evExtra && evExtra.indexOf('pin') >= 0 ? 'pin' : [], req.direct && !req.net ? 'cp' : []) }); // cp (SEG-M2): en persona, por Bluetooth directo
    if (a) console.log('[FENIX-E] Atestación para la cuenta ' + _nid(owner) + ' (época ' + ep + ')');
    return a;
  }
  // --- teléfono viejo, al respaldar: la copia no lleva las llaves privadas y sí la lista de guardianes firmada ---
  async decorateAccount(acc) {
    if (!this.on() || !acc) return;
    var ik = null;
    try { var id = JSON.parse(acc.identity || 'null'); ik = id && id.pub; if (ik) acc.identity = JSON.stringify({ v: 1, pub: ik }); } catch (e) {}
    if (acc.ratchet) acc.ratchet = { ik: acc.ratchet.ik, sign: { pub: acc.ratchet.sign && acc.ratchet.sign.pub } };
    acc.feOnly = 1; // 3149: marca de copia sin llaves privadas (fenix.js no la escribe si Fénix Entorno está apagado al recuperar)
    if (ik) acc.ros = await feRoster(this._sign.bind(this), this.me(), ik, this.guardianes(acc.nodes), Date.now());
  }
  // ¿Puedo firmar la lista? (mi llave de firma ya se leyó)
  listo() { return !!(this._myIk() && this._mySk()); }
  // Mis guardianes para la lista firmada: [[nexoId, su llave de firma]]. Sin llave conocida va '' (es guardián igual: cuenta para quien sí se la conoce)
  guardianes(nodes) {
    var self = this, list = self._contacts();
    return Object.keys(nodes || {}).sort().map(function(g) {
      var gc = self._find(list, g), b = gc && gc.publicKey ? self._bundle(g) : null;
      return [g, b && b.ik === gc.publicKey ? b.sk : ''];
    });
  }
  // --- teléfono nuevo, al recuperar: me quedo con MI llave y preparo el registro. true = no escribir la identidad vieja ---
  async onRestore(acc, pieces, rec) {
    if (!this.on() || !acc) return false;
    var oldIk = null, oldSk = acc.ratchet && acc.ratchet.sign && acc.ratchet.sign.pub;
    try { oldIk = JSON.parse(acc.identity || 'null').pub; } catch (e) {}
    var nwIk = this._myIk(), nwSk = this._mySk(), n = rec && rec.fe && rec.fe.n;
    if (!oldIk || !oldSk || !nwIk || !nwSk || !n) { console.warn('[FENIX-E] Recuperación sin datos para la sucesión: se usa la llave de la copia'); return false; }
    // Las atestaciones de la misma época y llave vieja (la mayoría)
    var groups = {};
    // S2 r2: si la cuenta abrió con el PIN del guardián, espero (≤ 8 s) su atestación con 'pin' (llega tras la prueba de éxito 'fk');
    // sin ella sigue el registro normal (need = 2 con un solo guardián: el contacto lo rechaza, falla cerrado)
    var pw = rec && rec.pinWait;
    if (pw) { var tm; await Promise.race([pw.p, new Promise(function(r) { tm = setTimeout(r, 8000); })]); clearTimeout(tm); }
    var pf = rec && rec.pinFa;
    (pieces || []).forEach(function(p) {
      var a = p && p.fa;
      if (a && pf && pf.g === a.g && pf.n === a.n && pf.old === a.old && pf.ep === a.ep) a = pf; // una atestación por guardián (seenG)
      if (!a || a.n !== n || a.old !== oldIk || !_int(a.ep) || !_isNx(_nid(a.g))) return;
      (groups[a.ep] = groups[a.ep] || []).push(a);
    });
    var best = Object.keys(groups).sort(function(x, y) { return groups[y].length - groups[x].length; })[0];
    var ep = best ? Number(best) : 1, att = best ? groups[best] : [];
    await this.init(); // S-28: leído antes de escribir
    this.mine = await feBuildRecord(this._sign.bind(this), { nx: _nid(acc.nexoId), ep: ep, ts: Date.now(), n: n, old: { ik: oldIk, sk: oldSk },
      nw: { ik: nwIk, sk: nwSk }, t: acc.t || 1, att: att, ros: acc.ros || null });
    this.to = {};
    await this._save();
    console.log('[FENIX-E] Cuenta recuperada con llave NUEVA; registro de sucesión listo (época ' + ep + ', ' + att.length + ' atestaciones)');
    return !!this.mine;
  }
  // --- un contacto conectado: le mando lo pendiente (registro y vetos), una vez por sesión ---
  onPeer(nx, dev) {
    if (!this.on() || !dev) return;
    // SEG-0: tras reiniciar nadie leía lo guardado hasta que llegaba un paquete de estos: ni el registro ni los vetos salían
    if (!this.ready || this._leyendo) { var yo = this; this.init().then(function() { yo.onPeer(nx, dev); }); return; }
    var s = this.sent[nx] = this.sent[nx] || {}, self = this;
    if (self.mine && !s.fs && !self._meRechazaron()) { s.fs = 1; self._send(dev, { type: 'fs', r: self.mine }); }
    var now = Date.now();
    self.out = self.out.filter(function(v) { return now - v.ts < STALE_MS; });
    self.yes = self.yes.filter(function(y) { return now - y.ts < STALE_MS; });
    self._dichos(now).forEach(function(d) { if (!s[d.id]) { s[d.id] = 1; self._send(dev, { type: d.k, r: d.p }); } });
    if (self.vkPub && !s.fw) self._vkAnn().then(function(w) { if (w && !s.fw) { s.fw = 1; self._send(dev, { type: 'fw', r: w }); } });
  }
  // SEG-0 (22-12): el registro, también al buzón de internet de cada contacto (sellado con su clave): sin esto el que nunca vuelve a estar
  // cerca no se enteraba. El buzón solo se mira con la etiqueta de hoy y la de ayer: se repite a diario mientras el registro vale (y no si me
  // rechazaron con «No fue él»). Una versión vieja lo ignora (le
  // llega al conectar). La llama la vuelta de avisos (fenix_aviso.js), antes del aviso
  async pumpNet() {
    var net = this.ble && this.ble.net, now = Date.now(), n = 0;
    if (!this.on() || !net || typeof net.sendFenix !== 'function') return 0;
    await this.init(); await this.cuentaConfiables(now);
    await this._pumpNo(net, now);
    if (!this.mine || now - this.mine.ts > STALE_MS || this._meRechazaron()) return 0;
    n += await this._avisaViejo(net, now);
    var to = this._contacts().filter(function(c) { return c && c.publicKey; }).map(function(c) { return _nid(c.nexoId || c.deviceUUID); }).filter(_isNx);
    for (var i = 0; i < to.length; i++) {
      if (now - (this.to[to[i]] || 0) < FS_NET_MS) continue;
      if (typeof net.online === 'function' && !hayNet(net)) break; // sin red: la próxima vuelta
      try { await net.sendFenix(to[i], { k: 'fs', p: this.mine }); this.to[to[i]] = now; n++; } catch (e) { this.to[to[i]] = now - FS_NET_MS + 5 * MIN; /* no en cada vuelta */ console.warn('[FENIX-E] Registro por internet a ' + to[i] + ': ' + (e && e.message)); }
    }
    if (n) { await this._save(); console.log('[FENIX-E] Registro de sucesión por internet a ' + n + ' contacto(s)'); }
    return n;
  }
  // Lo que mi teléfono de siempre dijo y aún vale, el «sí» primero (con él puesto, un «no» anterior no deshace) y sin el «no» del que se desdijo
  _dichos(now) {
    var yes = this.yes, cl = this.claims;
    return yes.filter(function(y) { return now - y.ts < STALE_MS; }).map(function(y) { return { k: 'fy', id: 'fy' + y.n + '.' + y.ts, p: y }; })
      .concat(this.out.filter(function(v) { return now - v.ts < STALE_MS && !yes.some(function(y) { return y.ts > v.ts && Object.keys(cl).some(function(k) { return cl[k].vn === v.vn && _deEsta(cl[k], k, y); }); }); }).map(function(v) { return { k: 'fv', id: 'fv' + v.vn, p: v }; }));
  }
  // SEG-M2: dónde se guarda este reclamo. La petición (n) sola no basta: con la misma n y otra época u otras llaves es OTRO, y lo decidido de uno no cierra el otro
  _clave(n, ep, ik, sk) {
    var cl = this.claims, k = n, i = 1;
    while (cl[k] && !(cl[k].ep === ep && cl[k].nw && cl[k].nw.ik === ik && cl[k].nw.sk === sk)) k = n + '-' + (i++);
    return k;
  }
  // SEG-M2: el «no fui yo» (y el «sí, soy yo») del teléfono de siempre, por el buzón de internet a TODOS sus contactos y guardianes, a diario mientras vale (antes, una
  // vez y solo a los guardianes: sin red en ese momento no salía)
  async _pumpNo(net, now) {
    var vs = this._dichos(now).map(function(d) { return { k: d.k, id: d.id + '|', p: d.p }; }), me = this.me(), n = 0, self = this;
    Object.keys(this.to).forEach(function(k) { if (/^f[vy]/.test(k) && !vs.some(function(v) { return k.indexOf(v.id) === 0; })) delete self.to[k]; });
    var ids = this._contacts().map(function(c) { return _nid(c.nexoId || c.deviceUUID); }).concat(Object.keys((this.fx && this.fx.state && this.fx.state.nodes) || {}).map(_nid));
    ids = ids.filter(function(x, i) { return _isNx(x) && x !== me && ids.indexOf(x) === i; });
    for (var i = 0; i < vs.length; i++) for (var j = 0; j < ids.length; j++) {
      var k = vs[i].id + ids[j];
      if (now - (this.to[k] || 0) < FS_NET_MS) continue;
      if (typeof net.online === 'function' && !hayNet(net)) { i = vs.length; break; }
      try { await net.sendFenix(ids[j], { k: vs[i].k, p: vs[i].p }); this.to[k] = now; n++; } catch (e) { this.to[k] = now - FS_NET_MS + 5 * MIN; }
    }
    if (n) { await this._save(); console.log('[FENIX-E] «No fui yo» / «sí, soy yo» por internet: ' + n + ' envío(s)'); }
  }
  // --- guardián, tras dar fe (fase 2, punto 2): le pregunto al teléfono de siempre por Bluetooth E internet. → cuántos salieron ---
  async ask(owner, req, fa) {
    if (!this.on() || !fa || !req || !req.fe || !_B64K.test(req.pk || '')) return 0;
    var o = _nid(owner), q = { nx: o, ep: fa.ep, n: req.fe.n, pk: req.pk, nk: req.fe.nk, a: fa }, sent = 0;
    var dev = this.fx && typeof this.fx._readyDevice === 'function' ? this.fx._readyDevice(o) : null;
    if (dev) { await this._send(dev, { type: 'fc', r: q }); sent++; }
    var net = this.ble && this.ble.net;
    if (net && typeof net.sendFenix === 'function') { try { await net.sendFenix(o, { k: 'fc', p: q }); sent++; } catch (e) { console.warn('[FENIX-E] Pregunta al teléfono de ' + o + ' por internet: ' + (e && e.message)); } }
    console.log('[FENIX-E] Pregunta «¿eres tú?» al teléfono de ' + o + ': ' + (sent ? (dev ? 'Bluetooth' : '') + (dev && sent > 1 ? ' + ' : '') + (sent > (dev ? 1 : 0) ? 'internet' : '') : 'sin camino ahora'));
    return sent;
  }
  // Fase 2, punto 3: ¿alguna de estas atestaciones es válida y de un guardián MÍO (contacto con su llave conocida)?
  async _guardianSays(ep, n, nwIk, nwSk, atts) {
    var me = this.me(), myIk = this._myIk(), list = this._contacts(), now = Date.now();
    for (var i = 0; i < (atts || []).length && i < 20; i++) {
      var a = atts[i] || {}, g = _nid(a.g);
      if (!_isNx(g) || g === me || !_int(a.ts) || !Array.isArray(a.ev) || a.ts > now + FUTURE_MS || now - a.ts > STALE_MS) continue;
      var gc = this._find(list, g), b = gc && gc.publicKey ? this._bundle(g) : null;
      if (!b || b.ik !== gc.publicKey) continue;
      if (await feVerify(b.sk, a.sig, _attBody(me, ep, n, myIk, nwIk, nwSk, g, a.ts, a.ev))) return true;
    }
    return false;
  }
  // --- teléfono viejo: un guardián me pregunta ('fc') ---
  async onClaim(q) {
    if (!this.on() || !q || typeof q !== 'object') return 'off';
    if (_nid(q.nx) !== this.me() || !_int(q.ep) || q.ep < 1 || !_HEX.test(q.n || '') || !_B64K.test(q.pk || '') || !_B64K.test(q.nk || '') || !q.a) return 'shape';
    var k = this._clave(q.n, q.ep, q.pk, q.nk);
    if (this.claims[k]) return 'dup';
    if (!(await this._guardianSays(q.ep, q.n, q.pk, q.nk, [q.a]))) { console.warn('[FENIX-E] Reclamo de mi cuenta sin la atestación válida de un guardián mío: ignorado'); return 'no_guardian'; }
    k = this._clave(q.n, q.ep, q.pk, q.nk); // (pudo entrar otro mientras se comprobaba)
    this.claims[k] = { v: 1, k: 'fc', nx: this.me(), ep: q.ep, n: q.n, ts: q.a.ts, nw: { ik: q.pk, sk: q.nk }, g: _nid(q.a.g) };
    await this._save();
    console.warn('[FENIX-E] Mi guardián ' + _nid(q.a.g) + ' pregunta: otro teléfono recupera mi cuenta (época ' + q.ep + ')');
    _ev('nexo:fenix:claim', { n: k, ep: q.ep, ts: q.a.ts });
    this._askClaim(k);
    return 'claim';
  }

  // --- lo que llega ('fs' / 'fv') ---
  handle(p, dev) {
    var self = this;
    if (!self.on()) { console.log('[FENIX-E] ' + (p && p.type) + ' ignorado: Fénix Entorno desactivado'); return true; }
    if (!self._cupo(p.type, p.r, dev)) { console.warn('[FENIX-E] Demasiados «' + p.type + '»: ignoro'); return true; }
    self.init().then(function() {
      if (p.type === 'fs') return self.onRecord(p.r, dev);
      if (p.type === 'fv') return self.onVeto(p.r, dev);
      if (p.type === 'fc') return self.onClaim(p.r);
      if (p.type === 'fy') return self.onYes(p.r);
      if (p.type === 'fw') return self.onVkAnn(p.r);
      if (p.type === 'ft') return import(/* webpackChunkName: "pasar" */ '../ui/pasar_ui.js').then(function(m) { return m.pasarEntra(self, p.r); }); // F-224: pasar la cuenta con un contacto
    })
      .catch(function(e) { console.warn('[FENIX-E] ' + (e && e.message)); });
    return true;
  }
  // SEG-0: el tope era uno solo (30/h) para todo: con los 'fw' de cada contacto (o con basura de alguien cerca) se tiraban registros y
  // vetos. Ahora por tipo, cuenta y enlace; lo de quien no es contacto ni es mi cuenta no gasta nada
  _cupo(tipo, r, dev) {
    var nx = _nid(r && r.nx), now = Date.now(), w = this._wins = this._wins || new Map();
    if (!nx || (nx !== this.me() && !this._find(this._contacts(), nx))) return false;
    var k = tipo + '|' + nx + '|' + String(dev || '').slice(0, 40), l = w.get(k);
    if (!l) { if (w.size >= 400) w.delete(w.keys().next().value); w.set(k, l = []); }
    return _recWindowOk(l, now, 10, 3600000) && _recWindowOk(this._win, now, 600, 3600000);
  }
  // La lista de guardianes del registro aceptado, si la firmó la llave de antes (lo aceptado con una versión anterior no lo dejó apuntado)
  async rosDe(fe) {
    var q = fe && fe.rec && fe.rec.ros;
    if (fe && fe.ros === undefined && fe.prevSk) fe.ros = q && _nid(q.nx) === _nid(fe.rec.nx) && q.old === fe.prevIk && Array.isArray(q.g) && (await feVerify(fe.prevSk, q.sig, _rosBody(q))) ? q : null;
    return (fe && fe.ros) || null;
  }
  // El registro que viene dentro de un aviso o de un «No fue él» (fenix_aviso.js): las mismas comprobaciones que uno suelto
  async conRegistro(r, dev) {
    if (!this.on() || !_recShape(r) || !this._cupo('fs', r, dev)) return '';
    await this.init();
    return this.onRecord(r, dev);
  }
  // Uno detrás de otro: el mismo registro llega varias veces a la vez (suelto, dentro del aviso y del «No fue él») y, mirándolos a la vez, el
  // segundo apuntaba como «llave de antes» la nueva: ya no valían ni el veto del teléfono de siempre ni el «No fue él»
  _enCola(fn) { var p = (this._cola || Promise.resolve()).then(fn, fn); this._cola = p.catch(function() {}); return p; }
  onRecord(r, dev) { var self = this; return this._enCola(function() { return self._onRecord(r, dev); }); }
  onVeto(v, dev) { var self = this; return this._enCola(function() { return self._onVeto(v, dev); }); }
  onYes(y) { var self = this; return this._enCola(function() { return self._onYes(y); }); }
  _meRechazaron() { var a = this.fx && this.fx.aviso, m = a && a.d && a.d.mine; return !!(m && m.vetoed && !m.sigue); }
  // «No fue él» con el registro dentro (fenix_aviso.js): ¿es bueno? Se mira sin aplicarlo (el rechazo no puede ser lo que ponga la llave
  // del teléfono rechazado). → su llave nueva o ''
  async llaveDe(r) {
    if (!this.on() || !_recShape(r)) return '';
    await this.init();
    var list = this._contacts(), c = this._find(list, _nid(r.nx));
    if (!c) return '';
    if (c.fe && c.fe.st === 'ok' && c.fe.n === r.n && c.publicKey === r.nw.ik) return r.nw.ik;
    return (await feCheckRecord(r, c, this._view(c, list))).ok ? r.nw.ik : '';
  }
  // El teléfono de esa llave quedó rechazado con «No fue él»: se vuelve a la de antes (salvo que el de siempre dijera «sí, soy yo»)
  rechazar(nx, ik) {
    var self = this;
    return this._enCola(function() {
      var list = self._contacts(), c = self._find(list, nx), fe = c && c.fe;
      if (!fe || fe.st !== 'ok' || c.publicKey !== ik || !fe.rec || fe.rec.nw.ik !== ik || !fe.prevIk || fe.prevIk === ik || fe.rk === FE_RANK.lock) return false;
      feRechazar(c, Date.now());
      self._saveContacts(list);
      ratchetForget(nx, ik).catch(function() {});
      if (self.ble && self.ble._held) self.ble._held = self.ble._held.filter(function(h) { return h.nx !== nx; });
      console.warn('[FENIX-E] «No fue él»: vuelvo a la llave de antes de ' + nx);
      _ev('nexo:e2e:key', { nexoId: nx, changed: false, rejected: true, vetoed: true });
      return true;
    });
  }
  async _onRecord(r, dev) {
    if (!this.on() || !r || typeof r !== 'object') return 'off';
    var nx = _nid(r.nx), me = this.me();
    if (nx && nx === me) {
      // Alguien reclama MI cuenta (yo soy el teléfono viejo): se le pregunta al usuario si quiere vetarlo
      if (!_recShape(r)) return 'ignored';
      var kr = this._clave(r.n, r.ep, r.nw.ik, r.nw.sk), ya = this.claims[kr];
      if (!r.old || r.old.ik !== this._myIk()) return 'ignored';
      if (ya && (ya.k !== 'fc' || ya.dec)) return (await this.cerrarSi(kr, r)) ? 'closed' : 'ignored'; // ya se sabía de ella: quizá esta copia trae más fe
      if (!(await this._guardianSays(r.ep, r.n, r.nw.ik, r.nw.sk, r.att))) { console.warn('[FENIX-E] Registro que reclama mi cuenta sin la atestación válida de un guardián mío: ignorado'); return 'no_guardian'; }
      // solo lo que firma: `dec` y `at` son de aquí (quien pide no puede dar por decidido el «No fui yo»)
      this.claims[kr] = { v: 1, k: 'fs', nx: me, ep: r.ep, ts: r.ts, n: r.n, old: r.old, nw: r.nw, t: r.t, att: r.att, ros: r.ros, at: Date.now(), g: ya ? ya.g : undefined, vn: ya ? ya.vn : undefined };
      await this._save();
      if (await this.cerrarSi(kr, r)) return 'closed';
      // SEG-M2: ya se le preguntó mientras la pedían y no decidió: ahora la recuperación terminó → el aviso con «No fui yo»
      if (ya) { var ul = this.reclamos().find(function(x) { return x.n === kr; }); if (ul) _ev('nexo:fenix:aviso', { self: true, nx: me, rd: 'fe:' + kr, rs: ul.rs, until: ul.until, canVeto: true }); return 'claim'; }
      console.warn('[FENIX-E] Otro teléfono reclama mi cuenta (época ' + r.ep + ')');
      _ev('nexo:fenix:claim', { n: kr, ep: r.ep, ts: r.ts });
      this._askClaim(kr);
      return 'claim';
    }
    var list = this._contacts(), c = this._find(list, nx);
    if (!c) return 'not_contact';
    var av = this.fx && this.fx.aviso;
    if (av && typeof av.llaveFuera === 'function' && _recShape(r) && av.llaveFuera(nx, r.nw.ik)) { console.warn('[FENIX-E] Registro de sucesión de ' + nx + ' de un teléfono rechazado con «No fue él»: ignorado'); return 'rechazado'; }
    var fe0 = c.fe;
    if (_recShape(r) && fe0 && fe0.st === 'ok' && fe0.n === r.n && c.publicKey === r.nw.ik && fe0.prevIk && fe0.prevSk) { // otra copia del mismo: puede traer fe que a la primera le quitaron
      var c1 = { nexoId: c.nexoId, deviceUUID: c.deviceUUID, publicKey: fe0.prevIk, fe: { ep: fe0.ep - 1, vt: fe0.vt, ap: fe0.ap } }, v1 = Object.assign({}, this._view(c, list), { oldSk: fe0.prevSk }), r1 = await feCheckRecord(r, c1, v1);
      if (r1.ok) { if (r1.ros) { fe0.rec = r; fe0.ros = r1.ros; } fe0.cerca = Object.assign({}, r1.cerca, fe0.cerca); if (r1.desde > (fe0.desde || 0)) fe0.desde = r1.desde; this._saveContacts(list); if (av && typeof av._finRev === 'function') await av._finRev(nx); }
    }
    var view = this._view(c, list), res = await feCheckRecord(r, c, view);
    console.log('[FENIX-E] Registro de sucesión de ' + nx + ' (época ' + r.ep + '): ' + res.why + (res.why === 'too_few' ? ' (' + res.valid + ' de ' + res.need + ', ' + res.unknown + ' desconocidos, ' + res.bad + ' malos)' : ''));
    if (!res.ok) return res.why;
    if (av && typeof av.frenaEnEspera === 'function' && av.frenaEnEspera(nx, { ik: r.nw.ik, rank: res.rank, cerca: res.cerca, ros: res.ros })) { console.warn('[FENIX-E] Registro de sucesión de ' + nx + ': su guardián ya había dicho que no a este teléfono'); return 'rechazado'; }
    var pb = c.pendingBundle;
    delete c.pendingBundle;
    feApplyRecord(c, r, { prevIk: c.publicKey, prevSk: view.oldSk, now: view.now, rank: res.rank, cerca: res.cerca, desde: res.desde, primera: res.primera, ros: res.ros });
    this._saveContacts(list);
    var ble = this.ble;
    if (pb && pb.ik === r.nw.ik && typeof ble._notePeerBundle === 'function') ble._notePeerBundle(nx, pb);
    var held = (ble._held || []).filter(function(h) { return h.nx === nx; });
    if (held.length) { ble._held = ble._held.filter(function(h) { return h.nx !== nx; }); held.forEach(function(h) { try { h.release(); } catch (e) {} }); }
    _ev('nexo:e2e:key', { nexoId: nx, changed: false, accepted: true, recovered: true });
    try { if (ble.net && typeof ble.net.tick === 'function') Promise.resolve(ble.net.tick()).catch(function() {}); } catch (e) {} // SEG-0: con la llave nueva cambia su etiqueta de internet: se escucha ya
    if (typeof ble._resendPendingMessages === 'function') { try { (typeof ble._avisar === 'function' ? ble._avisar(nx, 'fenix_registro') : ble._resendPendingMessages(nx)); } catch (e) {} }
    if (av && typeof av.trasRegistro === 'function') setTimeout(function() { av.trasRegistro(nx).catch(function() {}); }, 0); // un «No fue él» que esperaba este registro
    return 'accepted';
  }
  async _onVeto(v, dev) {
    if (!this.on() || !v || typeof v !== 'object') return 'off';
    var nx = _nid(v.nx);
    if (nx === this.me()) return 'ignored';
    var list = this._contacts(), c = this._find(list, nx);
    if (!c) return 'not_contact';
    var res = await feCheckVeto(v, c, this._view(c, list));
    console.log('[FENIX-E] Veto de ' + nx + ' (época ' + (v.ep | 0) + ', ' + (v.au === 'lock' ? 'con desbloqueo' : 'sin desbloqueo') + '): ' + res.why + (res.ok ? ' → ' + res.mode : ''));
    if (!res.ok) return res.why;
    var nw = c.publicKey;
    if (v.vk) feNoteVk(c, v.old, v.vk, Date.now());
    feApplyVeto(c, v, res.mode, Date.now(), res.de);
    this._saveContacts(list);
    if (res.mode === 'rollback') {
      ratchetForget(nx, nw).catch(function() {});
      if (this.ble && this.ble._held) this.ble._held = this.ble._held.filter(function(h) { return h.nx !== nx; });
      _ev('nexo:e2e:key', { nexoId: nx, changed: false, rejected: true, vetoed: true });
      var av = this.fx && this.fx.aviso; if (av && typeof av._finRev === 'function') await av._finRev(nx); // si la pausa se había quitado por esa llave, vuelve
    } else if (res.mode === 'warn') _ev('nexo:e2e:key', { nexoId: nx, changed: false, warn: true });
    return res.mode;
  }
  // --- fase 2: «sí, soy yo» del teléfono de siempre ---
  async _onYes(y) {
    if (!this.on() || !y || typeof y !== 'object') return 'off';
    var nx = _nid(y.nx);
    if (nx === this.me()) return 'ignored';
    var list = this._contacts(), c = this._find(list, nx);
    if (!c) return 'not_contact';
    var res = await feCheckYes(y, c, this._view(c, list));
    console.log('[FENIX-E] «Sí, soy yo» de ' + nx + ' (época ' + (y.ep | 0) + (y.vk ? ', llave del Keystore' : '') + '): ' + res.why + (res.ok ? ' → ' + res.mode : ''));
    if (!res.ok) return res.why;
    if (y.vk) feNoteVk(c, y.old, y.vk, Date.now());
    feApplyYes(c, y, res.mode);
    this._saveContacts(list);
    // SEG-M2: el «sí» posterior rescata lo que un «no» había frenado, y su registro (guardado aquí) vuelve a entrar sin esperar a que lo repita
    var av = this.fx && this.fx.aviso, fe = c.fe, re = fe.rec;
    if (_noDe(fe.vt && fe.vt[y.ep], y.n, y.nik, y.nsk) < fe.ap.ts) {
      if (av && typeof av.siManda === 'function') await av.siManda(nx, y.nik, fe.ap.ts);
      if (fe.st === 'vetoed' && re && re.n === y.n && re.nw.ik === y.nik && re.nw.sk === y.nsk) await this._onRecord(re, '');
    }
    if (av && typeof av._finRev === 'function') await av._finRev(nx);
    return res.mode;
  }
  // --- fase 2: un contacto anuncia su llave del veto del Keystore ---
  async onVkAnn(w) {
    if (!this.on() || !_vkShape(w)) return 'shape';
    var nx = _nid(w.nx);
    if (nx === this.me()) return 'ignored';
    var list = this._contacts(), c = this._find(list, nx), now = Date.now();
    if (!c) return 'not_contact';
    if (w.ik !== c.publicKey) return 'other_key';
    if (w.ts > now + FUTURE_MS || now - w.ts > 365 * DAY) return 'stale';
    var view = this._view(c, list);
    if (!view.oldSk || !(await feVerify(view.oldSk, w.sig, _vkBody(w)))) return 'bad_sig';
    var st = feNoteVk(c, w.ik, w.vk, now);
    if (st !== 'same') { this._saveContacts(list); console.log('[FENIX-E] Llave del veto de ' + nx + ': ' + st); }
    return st;
  }
  // --- un kx directo: si es la llave VIEJA tras una sucesión aceptada → conflicto, y le reenvío el registro (para que pueda vetar) ---
  onKx(nexoId, pk, dev) {
    if (!this.on()) return false;
    var nx = _nid(nexoId), list = this._contacts(), c = this._find(list, nx);
    if (!c || !c.fe || c.fe.st !== 'ok' || pk !== c.fe.prevIk) return false;
    if (feNoteOldKey(c, pk, Date.now())) {
      this._saveContacts(list);
      console.warn('[FENIX-E] La llave anterior de ' + nx + ' sigue hablando tras la sucesión: conflicto');
      _ev('nexo:e2e:key', { nexoId: nx, changed: false, conflict: true });
    }
    var s = this.sent[nx] = this.sent[nx] || {};
    if (c.fe.rec && dev && s.back !== dev) { s.back = dev; this._send(dev, { type: 'fs', r: c.fe.rec }); }
    return true;
  }
  // --- teléfono viejo: «¿eres tú?» (fase 2: Aceptar = «sí, soy yo»; Cancelar → «si NO eres tú…» → veto; Cancelar los dos = nada) ---
  _askClaim(n) {
    var self = this;
    if (typeof window === 'undefined' || typeof window.confirm !== 'function' || self._asking) return;
    if (self.cerrada()) return;
    self._asking = true;
    setTimeout(function() {
      var me = false, notMe = false;
      try { me = window.confirm(t('fe_claim_me', 'Otro teléfono está recuperando tu cuenta de Nexbeat. ¿Eres tú? Toca Aceptar si eres tú (se te pedirá el desbloqueo).')); } catch (e) {}
      if (!me) { try { notMe = window.confirm(t('fe_claim_q', 'Otro teléfono está recuperando tu cuenta de Nexbeat. Si NO eres tú, toca Aceptar para impedirlo (se te pedirá el desbloqueo de Nexbeat o el de tu teléfono).')); } catch (e) {} }
      self._asking = false;
      var nolock = function(key, txt) { return function(res) { if (res === 'no_lock' || res === 'no_huella') { try { window.alert(t(key, txt)); } catch (e) {} } }; };
      if (me) self.approve(n).then(nolock('fe_yes_huella', 'Para confirmarlo hace falta una huella que Nexbeat conozca desde hace 3 días. Tu cuenta se puede recuperar sin ella, desde el otro teléfono.'));
      else if (notMe) self.veto(n).then(nolock('fe_veto_nolock', 'Para impedirlo, tu teléfono necesita un bloqueo de pantalla (huella, cara, patrón o PIN). Ponlo en los ajustes del teléfono.'));
    }, 0);
  }
  // SEG-M2 (dueño 23-12): «No fui yo» sigue vivo después de entrar: las recuperaciones de mi cuenta sin decidir, 30 días
  reclamos() {
    var c = this.claims, now = Date.now(), out = this.out, yes = this.yes; // (con una versión anterior lo decidido solo quedaba en lo que se mandó)
    if (!this.on()) return [];
    return Object.keys(c).map(function(n) { return { n: n, k: c[n].k, dec: c[n].dec, rs: Math.min(Number(c[n].ts) || now, now), until: (c[n].at || Number(c[n].ts) || 0) + STALE_MS }; })
      .filter(function(x) { return x.k === 'fs' && !x.dec && x.until > now && !yes.some(function(y) { return _deEsta(c[x.n], x.n, y); }) && !(!c[x.n].at && out.some(function(v) { return v.ep === c[x.n].ep && v.ts >= x.rs; })); });
  }
  async veto(n, solo) {
    if (!this.on()) return 'off';
    var r = this.claims[n];
    if (!r) return 'no_claim';
    if (r.cer && !this._abre) return this.reabrir(n); // ya cerrada: solo se abre con lo que pide la pantalla cerrada
    // 3150 (dueño 16-11, opción 1): vetar exige el desbloqueo de NEXO o, si no lo hay, el bloqueo de pantalla del teléfono. Sin
    // ninguno no hay veto (antes: veto «sin desbloqueo», rango 3, con el que un ladrón con el teléfono abierto frenaba al dueño).
    // Fase 2: con la llave del Keystore, el desbloqueo lo pide el propio sistema al firmar (prueba real, no declarada por la app)
    var self = this;
    var v = await self._unlockSign(t('fe_veto_auth', 'Confirma que no eres tú'), function(vk, hw) {
      return feBuildVeto(self._sign.bind(self), { nx: self.me(), ep: r.ep, n: r.n, nik: r.nw && r.nw.ik, nsk: r.nw && r.nw.sk, old: self._myIk(), ts: Date.now(), au: 'lock', vk: vk }, hw);
    }, solo === true);
    if (typeof v === 'string') {
      if (v === 'no_lock') { console.warn('[FENIX-E] Veto imposible: el teléfono no tiene bloqueo de pantalla'); _ev('nexo:fenix:veto_nolock', { n: n }); }
      else console.warn('[FENIX-E] Veto cancelado: no se confirmó el desbloqueo');
      return v;
    }
    self.out = self.out.concat(v).slice(-5); (self.claims[n] || r).dec = 'no'; (self.claims[n] || r).vn = v.vn; // (pudo entrar el registro mientras se desbloqueaba)
    await self._save();
    self._broadcast('fv', v, 'fv' + v.vn, [r.g]);
    console.warn('[FENIX-E] Veto enviado (con desbloqueo' + (v.vk ? ', llave del Keystore' : '') + ')');
    return 'sent:' + v.au;
  }
  // --- teléfono viejo (fase 2): «sí, soy yo» → los contactos aceptan la llave nueva de ESTA petición con 1 atestación ---
  async approve(n) {
    if (!this.on()) return 'off';
    var r = this.claims[n];
    if (!r || !r.nw) return 'no_claim';
    var self = this;
    var y = await self._unlockSign(t('fe_yes_auth', 'Confirma que eres tú'), function(vk, hw) {
      return feBuildYes(self._sign.bind(self), { nx: self.me(), ep: r.ep, n: r.n, old: self._myIk(), nik: r.nw.ik, nsk: r.nw.sk, ts: Date.now(), vk: vk }, hw);
    }, true);
    if (typeof y === 'string') { console.warn('[FENIX-E] «Sí, soy yo» sin confirmar: ' + y); return y; }
    self.yes = self.yes.concat(y).slice(-5); (self.claims[n] || r).dec = 'si';
    await self._save();
    self._broadcast('fy', y, 'fy' + y.n + '.' + y.ts, [r.g]);
    console.log('[FENIX-E] «Sí, soy yo» enviado (época ' + r.ep + (y.vk ? ', llave del Keystore' : '') + ')');
    return 'sent';
  }
}

Object.assign(FenixEntorno.prototype, CIERRE);
export function createFenixEntorno(ble, fx) { return new FenixEntorno(ble, fx); }
