/**
 * Nexbeat — la CUENTA como datos (Fénix fase 3, 06-12; docs/FENIX.md §Fase 3): lo mismo que protege Fénix fase 1 (NEXO ID, identidad,
 * claves del protocolo 2 y contactos con sus claves), para la copia del teléfono y la de Google (copia_cuenta.js).
 *  - cuentaSerializar(ble): la misma forma que Fenix._account() (src/fenix/fenix.js) + el nombre fijado (dn).
 *  - cuentaEscribir(acc): escribe la cuenta recuperada como Fenix._restore() (NEXO ID, identidad, protocolo 2 con sesiones vacías,
 *    contactos), ANTES de arrancar la app (portada): los contactos van directos a su archivo (el vault aún no está abierto).
 * PORQUÉ un módulo aparte y no importar de fenix.js: la otra sesión (guardianes Fénix, fase 3 puntos 4–5) cambia fenix.js a la vez; esta
 * copia sigue el mismo formato y, cuando se junten, Fenix._account/_restore pueden llamar a estas dos funciones (anotado en FENIX.md).
 */
import { _plugin, _nid, _load, _save } from './fenix_util.js';

var IDENTITY_FILE = 'nexo_e2e_identity.json';
var RATCHET_FILE = 'nexo_ratchet.json';
var NEXO_ID_FILE = 'nexo_advertising_id.json';
var CONTACTS_FILE = 'nexo_vault_contacts.json';
var NAME_FILE = 'nexo_display_name.json';

function _contactos(ble) {
  var list = [];
  try { list = (ble && typeof ble.getBLEContacts === 'function') ? ble.getBLEContacts() : (typeof window.vaultLoadContacts === 'function' ? window.vaultLoadContacts() : []); } catch (e) { list = []; }
  return (list || []).filter(function(c) { return c && (c.nexoId || c.deviceUUID); }).map(function(c) {
    return { nexoId: _nid(c.nexoId || c.deviceUUID), name: c.name || '', publicKey: c.publicKey || '', proto: c.proto || 0,
      proto2At: c.proto2At || 0, fx: c.fx || 0, verified: c.verified || null, addedAt: c.addedAt || 0 };
  }).sort(function(a, b) { return a.nexoId < b.nexoId ? -1 : 1; });
}

/** La cuenta de este teléfono (null si aún no hay identidad o NEXO ID). Misma forma que Fenix._account() + dn (nombre fijado). */
export async function cuentaSerializar(ble) {
  var id = await _load(IDENTITY_FILE), rat = null, dn = null;
  try { var r = JSON.parse(await _load(RATCHET_FILE) || 'null'); if (r) rat = { ik: r.ik, sign: r.sign, spks: r.spks }; } catch (e) {}
  try { var d = JSON.parse(await _load(NAME_FILE) || 'null'); if (d && d.name) dn = { name: String(d.name).slice(0, 40), locked: !!d.locked }; } catch (e) {}
  var nx = _nid(ble && ble.localNexoId);
  if (!id || !/^nx[0-9a-z]{8}$/.test(nx)) return null;
  return { v: 1, nexoId: nx, name: (ble && ble.localDeviceName) || '', identity: id, ratchet: rat, contacts: _contactos(ble), dn: dn };
}

/** ¿Tiene forma de cuenta? (lo que sale de una copia descifrada; GCM ya garantiza que no se alteró) */
export function cuentaValida(acc) {
  return !!acc && acc.v === 1 && /^nx[0-9a-z]{8}$/.test(_nid(acc.nexoId)) && typeof acc.identity === 'string' && acc.identity.length > 10 && Array.isArray(acc.contacts);
}

/** Escribe la cuenta recuperada (antes de arrancar la app). Devuelve cuántos contactos. Como Fenix._restore (sin el estado de Fénix). */
export async function cuentaEscribir(acc) {
  var now = Date.now(), pl = _plugin();
  if (!pl || typeof pl.saveToFile !== 'function') throw new Error('sin almacenamiento');
  // ble_helpers._loadNexoIdFromVault solo acepta «NX» + 8 en MAYÚSCULAS (como lo guarda al crearlo)
  await pl.saveToFile({ filename: NEXO_ID_FILE, content: JSON.stringify({ nexoId: String(acc.nexoId).trim().toUpperCase(), createdAt: now, restored: true }) });
  await pl.saveToFile({ filename: IDENTITY_FILE, content: acc.identity });
  if (acc.ratchet && acc.ratchet.ik) await pl.saveToFile({ filename: RATCHET_FILE, content: JSON.stringify({ v: 1, ik: acc.ratchet.ik, sign: acc.ratchet.sign, spks: acc.ratchet.spks, peers: {}, sessions: {}, seenEk: {} }) });
  var contacts = acc.contacts.filter(function(c) { return c && /^nx[0-9a-z]{8}$/.test(_nid(c.nexoId)); }).map(function(c) {
    return { nexoId: _nid(c.nexoId), deviceUUID: _nid(c.nexoId), name: String(c.name || '').slice(0, 60), publicKey: c.publicKey || '', proto: c.proto || undefined, proto2At: c.proto2At || undefined,
      fx: c.fx || undefined, verified: c.verified || undefined, addedAt: c.addedAt || now, deviceId: null, lastSeen: 0, online: false, unreadCount: 0, lastMessage: '' };
  });
  await pl.saveToFile({ filename: CONTACTS_FILE, content: JSON.stringify({ contacts: contacts, savedAt: now, removed: [] }) });
  if (acc.dn && acc.dn.name) await _save(NAME_FILE, JSON.stringify({ name: acc.dn.name, locked: !!acc.dn.locked }));
  return contacts.length;
}
