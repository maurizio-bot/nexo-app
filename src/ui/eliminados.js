/**
 * ELIMINADOS (F-90, dueño 23-12): a quién eliminé de mis contactos. Lo que me escriba después no entra, no abre una solicitud («te
 * escribió»), no suena y no recibe ✓✓, por ningún camino y con la app abierta, detrás o cerrada. Para volver a hablar, uno de los dos
 * agrega al otro: una solicitud de verdad sí llega, y al volver a ser contacto sale de aquí.
 * - No es bloquear: no se le oculta nada a propósito y su solicitud avisa como la de cualquiera.
 * - Lo de un GRUPO que compartimos sigue (F-84): la parte nativa recibe aparte quiénes de aquí son miembros de un grupo mío.
 * - La parte nativa (MutedChats.kt / BgInbox.classify) recibe la lista con setMutedChats, solo tras leer los contactos y los grupos.
 * Se guarda solo en un archivo cifrado del teléfono, por NEXO ID: at (cuándo), pk (su clave pública), d (su aviso ya salió, sin_mi.js), nb (se
 * bloqueó antes o después: no se le avisa nunca, tampoco al desbloquearlo) y b (falta terminar de borrar su conversación).
 */
import { storeGuard } from '../vault/carga_segura.js';
import { _getBLEContacts, _normId } from './ble_helpers.js';
import { blockedIds } from './bloqueo.js';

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

export function noteRemoved(nexoId, pk, bloqueado) {
  var nx = _normId(nexoId);
  if (!NX_RE.test(nx)) return;
  _l[nx] = { at: Date.now(), b: 1 };
  if (pk) _l[nx].pk = pk;
  if (bloqueado) _l[nx].nb = 1;
  var ks = Object.keys(_l);
  if (ks.length > REMOVED_MAX) ks.sort(function(a, b) { return _l[a].at - _l[b].at; }).slice(0, ks.length - REMOVED_MAX).forEach(function(k) { delete _l[k]; });
  _save(); pushRemoved();
}

var AVISO_MS = 7 * 24 * 3600000;
export function removedPending() {
  var now = Date.now();
  return Object.keys(_l).filter(function(nx) { return _l[nx].pk && !_l[nx].d && !_l[nx].nb && (_l[nx].es || now - Math.max(_l[nx].at, _l[nx].h || 0) < AVISO_MS) && !_esContacto(nx); }).map(function(nx) { return { nx: nx, pk: _l[nx].pk }; });
}
// El aviso aún no debe salir (sin_mi.js): espera sin caducar, y los 7 días cuentan desde que se ve que ya puede (h)
export function removedEspera(nexoId, si) { var e = _l[_normId(nexoId)]; if (!e || !!e.es === si) return; if (si) e.es = 1; else { delete e.es; e.h = Date.now(); } _save(); }
export function removedSent(nexoId) { var e = _l[_normId(nexoId)]; if (e && !e.d) { e.d = 1; _save(); } }
export function removedMudo(nexoId) { var e = _l[_normId(nexoId)]; return !!(e && e.nb); }
export function removedKey(nexoId) { var e = _l[_normId(nexoId)]; return (e && e.pk) || ''; }
// Borra su conversación (vault_olvida.js) y lo apunta; si la app muere antes, se retoma al abrirla. La marca vive aunque se le vuelva a agregar
export function borraLoSuyo(nexoId) {
  var nx = _normId(nexoId), e = _l[nx], gs = typeof window !== 'undefined' && window.bleInterface && window.bleInterface.groups;
  if (!e || !e.b || typeof window.vaultOlvidaChat !== 'function') return Promise.resolve();
  if (gs && gs.loaded === false && gs.ready) return gs.ready.then(function() { return borraLoSuyo(nx); }); // sin los grupos no se sabe si hay algo que guardar
  return Promise.resolve(window.vaultOlvidaChat(nx, e.at, !!(gs && typeof gs._comparte === 'function' && gs._comparte(nx)))).then(function(ok) {
    if (ok && _l[nx] === e) { delete e.b; _save(); pushRemoved(); }
  }).catch(function(x) { console.warn('[ADD] Al borrar su conversación: ' + ((x && x.message) || x)); }); // i18n-ok: registro
}

// Los que ya son contacto otra vez salen; el resto, a la parte nativa si cambió algo
export function pushRemoved() {
  var bi = typeof window !== 'undefined' ? window.bleInterface : null, gs = bi && bi.groups, p = _plugin();
  if (!_loaded) return;
  var fuera = Object.keys(_l).filter(function(nx) { return !_l[nx].b && _esContacto(nx); });
  if (fuera.length) { fuera.forEach(function(nx) { delete _l[nx]; }); _save(); }
  if (!gs || !gs.loaded || typeof gs._comparte !== 'function' || !p || typeof p.setMutedChats !== 'function') return; // sin los grupos callaría a un miembro
  var ids = Object.keys(_l).filter(function(nx) { return !_esContacto(nx); }).sort(), grp = ids.filter(function(nx) { return gs._comparte(nx); });
  // SEG-R 10: de cada uno y de cada bloqueado, en qué grupos míos está
  var comun = ids.concat(blockedIds().filter(function(nx) { return ids.indexOf(nx) < 0; })).map(function(nx) { return { id: nx, g: gs._enComun(nx) }; }), sig = ids.join() + '|' + grp.join() + '|' + JSON.stringify(comun);
  if (sig === _sig) return;
  _sig = sig;
  try { Promise.resolve(p.setMutedChats({ removed: ids, removedGrp: grp, comun: comun })).catch(function() { _sig = null; }); } catch (e) { _sig = null; }
}

// Al arrancar, con los contactos ya leídos. La primera vez, los que ya se habían eliminado antes de esta versión (los que se recuerdan)
export function loadRemoved() {
  if (typeof window !== 'undefined' && window.addEventListener) ['nexo:ble:contactsSaved', 'nexo:groups'].forEach(function(ev) { window.addEventListener(ev, pushRemoved); });
  if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('nexo:block', function(ev) { var d = (ev && ev.detail) || {}, e = _l[_normId(d.id)]; if (e && d.blocked && !e.nb) { e.nb = 1; _save(); } pushRemoved(); });
  return _g().load(_plugin(), function(o) {
    var l = o && o.l;
    if (l && typeof l === 'object') Object.keys(l).forEach(function(k) { var nx = _normId(k); var e = l[k]; if (NX_RE.test(nx) && !_l[nx] && e && typeof e === 'object') { _l[nx] = { at: Number(e.at) || 1 }; if (typeof e.pk === 'string') _l[nx].pk = e.pk; if (Number(e.h) > 0) _l[nx].h = Number(e.h); ['d', 'nb', 'b', 'es'].forEach(function(m) { if (e[m]) _l[nx][m] = 1; }); } });
    else if (!o && typeof window.vaultRemovedLog === 'function') {
      (window.vaultRemovedLog().removed || []).forEach(function(x) { if (NX_RE.test(x.nx) && /^el usuario lo borró/.test(x.why || '') && !_esContacto(x.nx)) _l[x.nx] = { at: x.at || 1 }; });
      if (Object.keys(_l).length) _save();
    }
    _loaded = true; _res(); pushRemoved();
    Object.keys(_l).forEach(borraLoSuyo); // lo que quedó a medias
  });
}
