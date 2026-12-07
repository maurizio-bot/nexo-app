/**
 * Nexbeat — la CUENTA como datos (Fénix fase 3, 06-12; docs/FENIX.md §Fase 3): lo mismo que protege Fénix fase 1 (NEXO ID, identidad,
 * claves del protocolo 2 y contactos con sus claves), para la copia del teléfono y la de Google (copia_cuenta.js).
 *  - cuentaLeer(ble, lista): la cuenta como la respalda Fénix (Fenix._account la usa); cuentaSerializar(ble): la de la copia (+ dn).
 *  - cuentaEscribirLlaves / cuentaContactosRecuperados: lo que escriben Fenix._restore (fenix_rec.js) y cuentaEscribir (la copia,
 *    ANTES de arrancar la app: los contactos van directos a su archivo porque el vault aún no está abierto).
 */
import { _plugin, _nid, _load, _save } from './fenix_util.js';

var IDENTITY_FILE = 'nexo_e2e_identity.json';
var RATCHET_FILE = 'nexo_ratchet.json';
var NEXO_ID_FILE = 'nexo_advertising_id.json', NEXO_ID_BAK = 'nexo_advertising_id.bak.json';
var CONTACTS_FILE = 'nexo_vault_contacts.json';
var NAME_FILE = 'nexo_display_name.json';

// UNA sola fuente del formato de la cuenta (06-12, al juntar la copia con los guardianes): Fenix._account (fenix.js) y _restore
// (fenix_rec.js) usan estas mismas funciones; antes este módulo repetía su código y se podían separar.

/** Los contactos de la cuenta, como van en la copia (Fénix y la copia del teléfono): ordenados por NEXO ID. */
export function cuentaContactos(list) {
  return (list || []).filter(function(c) { return c && (c.nexoId || c.deviceUUID); }).map(function(c) {
    return { nexoId: _nid(c.nexoId || c.deviceUUID), name: c.name || '', publicKey: c.publicKey || '', proto: c.proto || 0,
      proto2At: c.proto2At || 0, fx: c.fx || 0, verified: c.verified || null, addedAt: c.addedAt || 0, rid: _ridDe(c) };
  }).sort(function(a, b) { return a.nexoId < b.nexoId ? -1 : 1; });
}
// Seguridad 07-12 (código rotativo v2, ble_rid.js; revisión previa fenix3 F4): lo del código Bluetooth de cada contacto (su llave v2, si
// entiende la v2 y qué llave mía tiene) y mi propio estado v2 (sal, g) viajan con la cuenta. PORQUÉ: sin ellos, el teléfono recuperado
// estrenaba sal (su código ya no era el que sus contactos conocen) y no reconocía el de ellos: nadie se conectaba por Bluetooth y el
// historial guardado en los guardianes no volvía. Con la MISMA identidad la llave v2 sale igual; con identidad nueva (sinLlaves), no.
var RID2_STORE = 'nexo_rid2';
function _ridDe(c) {
  var o = null, add = function(k, v) { (o = o || {})[k] = v; };
  if (typeof c.rk2 === 'string' && /^[0-9a-f]{64}$/.test(c.rk2)) { add('k', c.rk2); if (typeof c.rk2g === 'number') add('g', c.rk2g); }
  if (c.r2 === 1) add('v', 1);
  if (typeof c.myg === 'number') add('m', c.myg);
  return o;
}
function _ridLeer() {
  try { var st = JSON.parse((typeof localStorage !== 'undefined' && localStorage.getItem(RID2_STORE)) || 'null'); return st && typeof st.s === 'string' && st.g >= 0 ? { s: st.s, g: st.g, t0: st.t0 || 0 } : null; } catch (e) { return null; }
}
function _contactos(ble) {
  var list = [];
  try { list = (ble && typeof ble.getBLEContacts === 'function') ? ble.getBLEContacts() : (typeof window.vaultLoadContacts === 'function' ? window.vaultLoadContacts() : []); } catch (e) { list = []; }
  return list;
}

/** La cuenta tal cual la respalda Fénix (Fenix._account): { v, nexoId, name, identity, ratchet, contacts }. El orden de las claves
 *  importa (Fénix compara el hash para saber si hay versión nueva): no cambiarlo. */
export async function cuentaLeer(ble, list) {
  var id = await _load(IDENTITY_FILE), rat = null;
  try { var r = JSON.parse(await _load(RATCHET_FILE) || 'null'); if (r) rat = { ik: r.ik, sign: r.sign, spks: r.spks }; } catch (e) {}
  return { v: 1, nexoId: String((ble && ble.localNexoId) || ''), name: (ble && ble.localDeviceName) || '', identity: id, ratchet: rat, contacts: cuentaContactos(list), rid2: _ridLeer() };
}

/** La cuenta de este teléfono para la copia (null si aún no hay identidad o NEXO ID): la de Fénix con el NEXO ID normalizado + dn. */
export async function cuentaSerializar(ble) {
  var acc = await cuentaLeer(ble, _contactos(ble)), dn = null;
  try { var d = JSON.parse(await _load(NAME_FILE) || 'null'); if (d && d.name) dn = { name: String(d.name).slice(0, 40), locked: !!d.locked }; } catch (e) {}
  acc.nexoId = _nid(acc.nexoId);
  if (!acc.identity || !/^nx[0-9a-z]{8}$/.test(acc.nexoId)) return null;
  acc.dn = dn;
  return acc;
}

/** ¿Tiene forma de cuenta? (lo que sale de una copia descifrada; GCM ya garantiza que no se alteró) */
export function cuentaValida(acc) {
  return !!acc && acc.v === 1 && /^nx[0-9a-z]{8}$/.test(_nid(acc.nexoId)) && typeof acc.identity === 'string' && acc.identity.length > 10 && Array.isArray(acc.contacts);
}

/** Los contactos de una cuenta recuperada, listos para guardar (Fénix y la copia). */
export function cuentaContactosRecuperados(acc, now, o) {
  var mismaLlave = !(o && o.sinLlaves);
  return (acc.contacts || []).filter(function(c) { return c && /^nx[0-9a-z]{8}$/.test(_nid(c.nexoId)); }).map(function(c) {
    var rid = (c.rid && typeof c.rid === 'object') ? c.rid : {}, x = {};
    if (typeof rid.k === 'string' && /^[0-9a-f]{64}$/.test(rid.k)) { x.rk2 = rid.k; if (typeof rid.g === 'number') x.rk2g = rid.g; }
    if (rid.v === 1) x.r2 = 1;
    if (mismaLlave && typeof rid.m === 'number') x.myg = rid.m; // con identidad nueva, mi llave v2 es otra: se le manda en el kx
    return Object.assign(x, { nexoId: _nid(c.nexoId), deviceUUID: _nid(c.nexoId), name: String(c.name || '').slice(0, 60), publicKey: c.publicKey || '', proto: c.proto || undefined, proto2At: c.proto2At || undefined,
      fx: c.fx || undefined, verified: c.verified || undefined, addedAt: c.addedAt || now, deviceId: null, lastSeen: 0, online: false, unreadCount: 0, lastMessage: '' });
  });
}

/** NEXO ID y llaves de una cuenta recuperada (Fénix y la copia). save(nombre, contenido) → promesa. o.sinLlaves: solo el NEXO ID
 *  (Fénix Entorno: llave nueva, o copia sin llaves privadas). ble_helpers._loadNexoIdFromVault solo acepta «NX» + 8 en MAYÚSCULAS. */
export async function cuentaEscribirLlaves(acc, save, o) {
  var nx = JSON.stringify({ nexoId: String(acc.nexoId).trim().toUpperCase(), createdAt: Date.now(), restored: true });
  await save(NEXO_ID_FILE, nx);
  await save(NEXO_ID_BAK, nx); // 07-12: su copia también (si al arrancar el archivo tarda en leerse, la copia no debe dar el NEXO ID viejo)
  if (o && o.sinLlaves) return;
  await save(IDENTITY_FILE, acc.identity);
  await save(IDENTITY_FILE.replace(/\.json$/, '.bak.json'), acc.identity); // igual su copia (e2e_crypto la usa si el archivo no se lee)
  var r2 = acc.rid2; // seguridad 07-12: mi estado del código v2 (misma identidad → misma llave v2 que ya tienen mis contactos)
  if (r2 && typeof r2.s === 'string' && /^[0-9a-f]{16,64}$/.test(r2.s) && r2.g >= 0) try { localStorage.setItem(RID2_STORE, JSON.stringify({ s: r2.s, g: Number(r2.g), t0: Number(r2.t0) || Date.now() })); } catch (e) {}
  if (acc.ratchet && acc.ratchet.ik) await save(RATCHET_FILE, JSON.stringify({ v: 1, ik: acc.ratchet.ik, sign: acc.ratchet.sign, spks: acc.ratchet.spks, peers: {}, sessions: {}, seenEk: {} }));
}

/** Escribe la cuenta recuperada de la copia (antes de arrancar la app). Devuelve cuántos contactos. */
export async function cuentaEscribir(acc) {
  var now = Date.now(), pl = _plugin();
  if (!pl || typeof pl.saveToFile !== 'function') throw new Error('sin almacenamiento');
  var save = function(f, c) { return pl.saveToFile({ filename: f, content: c }); };
  await cuentaEscribirLlaves(acc, save);
  var contacts = cuentaContactosRecuperados(acc, now);
  await save(CONTACTS_FILE, JSON.stringify({ contacts: contacts, savedAt: now, removed: [] }));
  if (acc.dn && acc.dn.name) await _save(NAME_FILE, JSON.stringify({ name: acc.dn.name, locked: !!acc.dn.locked }));
  return contacts.length;
}
