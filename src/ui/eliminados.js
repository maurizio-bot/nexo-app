/**
 * ELIMINADOS (F-90, dueño 23-12): a quién eliminé de mis contactos. Lo que me escriba después no entra, no abre una solicitud («te
 * escribió»), no suena y no recibe ✓✓, por ningún camino y con la app abierta, detrás o cerrada. Para volver a hablar, uno de los dos
 * agrega al otro: una solicitud de verdad sí llega, y al volver a ser contacto sale de aquí.
 * - No es bloquear: no se le oculta nada a propósito y su solicitud avisa como la de cualquiera.
 * - Lo de un GRUPO que compartimos sigue (F-84): la parte nativa recibe aparte quiénes de aquí son miembros de un grupo mío.
 * - La parte nativa (MutedChats.kt / BgInbox.classify) recibe la lista con setMutedChats, solo tras leer los contactos y los grupos.
 * Se guarda solo en un archivo cifrado del teléfono: el NEXO ID, cuándo y, hasta que su aviso sale (sin_mi.js; 7 días), su clave pública.
 */
import { storeGuard } from '../vault/carga_segura.js';
import { _getBLEContacts, _normId } from './ble_helpers.js';

export var REMOVED_FILE = 'nexo_eliminados.json', REMOVED_MAX = 500;
var NX_RE = /^nx[0-9a-z]{8}$/;
var _l = {}, _loaded = false, _res, _ready = new Promise(function(r) { _res = r; }), _guard = null, _sig = null;

function _plugin() { return (typeof window !== 'undefined' && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }
function _g() { return _guard || (_guard = storeGuard(REMOVED_FILE, _save)); }
function _save() {
  var p = _plugin();
  if (!p || typeof p.saveToFile !== 'function' || _g().hold()) return;
  try { Promise.resolve(p.saveToFile({ filename: REMOVED_FILE, content: JSON.stringify({ v: 1, l: _l }) })).catch(function() {}); } catch (e) {}
}
function _esContacto(nx) { return (_getBLEContacts() || []).some(function(c) { return _normId(c.nexoId || c.deviceUUID) === nx; }); }

export function removedReady() { return _ready; }
export function removedLoaded() { return _loaded; }
export function isRemoved(nexoId) { var nx = _normId(nexoId); return Object.prototype.hasOwnProperty.call(_l, nx) && !_esContacto(nx); }

// pk: su clave, para el aviso que aún no ha salido (vacía = no hay nada que decirle)
export function noteRemoved(nexoId, pk) {
  var nx = _normId(nexoId);
  if (!NX_RE.test(nx)) return;
  _l[nx] = pk ? { at: Date.now(), pk: pk } : { at: Date.now() };
  var ks = Object.keys(_l);
  if (ks.length > REMOVED_MAX) ks.sort(function(a, b) { return _l[a].at - _l[b].at; }).slice(0, ks.length - REMOVED_MAX).forEach(function(k) { delete _l[k]; });
  _save(); pushRemoved();
}

var AVISO_MS = 7 * 24 * 3600000;
export function removedPending() {
  var now = Date.now();
  return Object.keys(_l).filter(function(nx) { return _l[nx].pk && now - _l[nx].at < AVISO_MS && !_esContacto(nx); }).map(function(nx) { return { nx: nx, pk: _l[nx].pk }; });
}
export function removedSent(nexoId) { var e = _l[_normId(nexoId)]; if (e && e.pk) { delete e.pk; _save(); } }

// Los que ya son contacto otra vez salen; el resto, a la parte nativa si cambió algo
export function pushRemoved() {
  var bi = typeof window !== 'undefined' ? window.bleInterface : null, gs = bi && bi.groups, p = _plugin();
  if (!_loaded) return;
  var fuera = Object.keys(_l).filter(_esContacto);
  if (fuera.length) { fuera.forEach(function(nx) { delete _l[nx]; }); _save(); }
  if (!gs || !gs.loaded || typeof gs._comparte !== 'function' || !p || typeof p.setMutedChats !== 'function') return; // sin los grupos callaría a un miembro
  var ids = Object.keys(_l).sort(), grp = ids.filter(function(nx) { return gs._comparte(nx); }), sig = ids.join() + '|' + grp.join();
  if (sig === _sig) return;
  _sig = sig;
  try { Promise.resolve(p.setMutedChats({ removed: ids, removedGrp: grp })).catch(function() { _sig = null; }); } catch (e) { _sig = null; }
}

// Al arrancar, con los contactos ya leídos. La primera vez, los que ya se habían eliminado antes de esta versión (los que se recuerdan)
export function loadRemoved() {
  if (typeof window !== 'undefined' && window.addEventListener) ['nexo:ble:contactsSaved', 'nexo:groups'].forEach(function(ev) { window.addEventListener(ev, pushRemoved); });
  return _g().load(_plugin(), function(o) {
    var l = o && o.l;
    if (l && typeof l === 'object') Object.keys(l).forEach(function(k) { var nx = _normId(k); var e = l[k]; if (NX_RE.test(nx) && !_l[nx] && e && typeof e === 'object') _l[nx] = typeof e.pk === 'string' ? { at: Number(e.at) || 1, pk: e.pk } : { at: Number(e.at) || 1 }; });
    else if (!o && typeof window.vaultRemovedLog === 'function') {
      (window.vaultRemovedLog().removed || []).forEach(function(x) { if (NX_RE.test(x.nx) && /^el usuario lo borró/.test(x.why || '') && !_esContacto(x.nx)) _l[x.nx] = { at: x.at || 1 }; });
      if (Object.keys(_l).length) _save();
    }
    _loaded = true; _res(); pushRemoved();
  });
}
