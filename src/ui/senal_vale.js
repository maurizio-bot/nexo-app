/**
 * F-104 — EL VALE QUE LLEGA AL ACEPTAR. Pedida por ID a secas, mi solicitud salió sin vale (aún no sabía la clave de quien la recibe). En cuanto
 * esa persona queda en mis contactos ya la sé: se le manda solo, dentro de una aceptación ('acc') cerrada con su clave. A ella no le sale nada:
 * como ya me tiene, lo guarda y nada más. Va como aceptación y no como otra solicitud porque una solicitud de quien ya es contacto quiere decir
 * «lo había borrado» y empieza de nuevo el cifrado entre los dos.
 * En mi solicitud saliente: cv = 1 si ya salió con vale. En la bandeja: sv = 1 si es el «sí» a una que salió sin él. En el contacto: vp = desde
 * cuándo se le debe; se quita al salir. Sin internet sale cuando lo haya.
 */
import { _getBLEContacts, _netHeld, _normId, _saveBLEContacts } from './ble_helpers.js';
import { isBlocked } from './bloqueo.js';

var ESPERA_MS = 60000; // la aceptación de siempre, que ya lo lleva, sale en este rato: no se mandan dos
var MAX_MS = 6 * 3600000, _van = new Set(), _luego = new Map(); // nx → { n, t }: si no sale, se espera cada vez más

function _c(all, nx) { return (all || []).find(function(c) { return _normId(c.nexoId || c.deviceUUID) === nx; }) || null; }
function _sal(ble, nx) { return ((ble && typeof ble._reqStore === 'function') ? ble._reqStore('nexo_req_out') : []).find(function(x) { return x.id === nx; }) || null; }

/** ¿Le debo el vale? (mi solicitud salió sin él) */
export function valeFalta(ble, id) {
  var nx = _normId(id), c = _c(_getBLEContacts(), nx), o = _sal(ble, nx);
  return !!((c && c.vp) || (o && !o.cv));
}
/** Sale algo con mi vale para él: ya = true cuando un relé o el enlace directo lo tiene. */
export function valeSale(ble, id, ya) {
  var nx = _normId(id), l = ble._reqStore('nexo_req_out'), o = l.find(function(x) { return x.id === nx; });
  if (o && !o.cv) { o.cv = 1; ble._reqSave('nexo_req_out', l); }
  var all = ya ? _getBLEContacts() : null, c = _c(all, nx);
  if (c && c.vp) { delete c.vp; _saveBLEContacts(all); }
}
/** No salió: se le sigue debiendo. */
export function valeNoSalio(ble, id) {
  var nx = _normId(id), l = ble._reqStore('nexo_req_out'), o = l.find(function(x) { return x.id === nx; });
  if (o && o.cv) { delete o.cv; ble._reqSave('nexo_req_out', l); }
}
/** Quedó en mis contactos y no tiene mi vale. */
export function valePende(ble, id, ahora) {
  var nx = _normId(id), all = _getBLEContacts(), c = _c(all, nx); if (!c) return;
  if (!c.vp) { c.vp = Date.now(); _saveBLEContacts(all); }
  if (ahora) _manda(ble, nx, c);
}
function _manda(ble, nx, c) {
  if (!ble.net || typeof ble.net.sendRequest !== 'function' || !c.publicKey || _netHeld(c) || c.sinMi || isBlocked(nx) || _van.has(nx)) return;
  var ya = Date.now(), p = _luego.get(nx) || { n: 0, t: 0 }; if (p.t && ya < p.t && p.t - ya <= MAX_MS) return;
  _van.add(nx);
  ble.net.sendRequest(nx, 'acc', ble.localDeviceName || '', { sealTo: c.publicKey, vale: 1 }).then(function() { _luego.delete(nx); }, function(e) { if (!e || e.code !== 'NET_DOWN') _luego.set(nx, { n: p.n + 1, t: ya + Math.min(MAX_MS, ESPERA_MS * Math.pow(4, p.n)) }); }).then(function() { _van.delete(nx); });
}
/** Los que no pudieron salir (lo llama el repaso de internet). */
export function valesPendientes(ble) {
  var ya = Date.now();
  if (ble) (_getBLEContacts() || []).forEach(function(c) { if (c.vp && !(ya >= c.vp && ya - c.vp < ESPERA_MS)) _manda(ble, _normId(c.nexoId || c.deviceUUID), c); });
}
