// vault_pend_idx.js — MULTITUD / EDC (docs/EDC_LIMITES.md cambio 3, 07-12): ÍNDICE DE PENDIENTES por contacto.
// PORQUÉ: para saber a quién le debo algo, el reenvío global (`ble_messages._flushAllPendingMessages`: al abrir, al volver a primer
// plano, al volver la red o el Bluetooth, al deslizar) y el repaso de Jump (`_lostPeersWithPending`, cada 30 s) leían del disco el
// historial ENTERO de cada contacto. Con la libreta de un EDC (cientos de contactos agregados en el evento) eso es leerlo todo una y otra
// vez (estudio 17-11: 120 MB en 65 s, lag de ~10 s; prueba tests/sim/pendidx.js: 1758 lecturas al abrir con 300 contactos).
// AHORA: por chat, cuántos mensajes MÍOS quedan sin entregar (pendiente / falló / enviándose: un poco más que lo que se reenvía, nunca
// menos). Se apunta cada vez que vault_messages tiene la lista ENTERA de un chat (al leerla, al guardarla). En disco
// (`nexo_pend_idx.json`) solo van los que tienen algo, con la hora de la última vuelta completa (`at`).
// A prueba de fallos (que el mensaje llegue manda sobre el ahorro):
//  · sin índice, roto, ilegible o de hace más de 24 h → «no sé» de todos: se lee todo como antes (una vez) y se rehace;
//  · un chat que PASA a tener algo pendiente se guarda en el índice AL MOMENTO, antes que su historial (si la app muere entre los dos,
//    el índice dice «tiene» de más: una lectura de más, nunca un mensaje olvidado); bajar se guarda agrupado;
//  · aunque el índice mintiera, lo pendiente sale igual al enlazar con el contacto (`_resendPendingMessages` lee su historial) y por la
//    bandeja nativa: el índice solo decide a quién se busca o se despierta sin tenerlo enlazado.
import { _nativePlugin, _safeNativeCall, _normId } from './vault_shared.js';
import { vaultLoadContacts } from './vault_contacts.js';

var FILE = 'nexo_pend_idx.json', VIGENTE_MS = 24 * 3600000, BAJA_MS = 2000;
// Lo de hace más de un día solo con ✓ (sin ✓✓) ya no reabre búsquedas (ble_connections PENDING_MAX_AGE_MS): no hace falta recordarlo
export var ENVIADO_MAX_MS = 24 * 3600000;
var _seen = new Map();   // cid → { p, s } que se SABE en esta sesión (se vio su lista entera)
var _base = null;        // lo del disco si es fiable: { cid: [p, s] } (ausente = nada); null = no se sabe nada fuera de _seen
var _at = 0;             // hora de la última vuelta completa (la que hizo fiable el índice)
var _loadP = null, _loaded = false, _saveT = null, _dirty = false;

// Lo que cuenta, por chat: p = míos sin entregar (pendiente / falló / enviándose: como _isResendable sin sus excepciones; contar de
// más solo cuesta una lectura) · s = hora del más nuevo mío que solo tiene el ✓ (el calendario de búsqueda también lo espera, 1 día)
var CUENTA = { pending: 1, failed: 1, sending: 1, queued: 1 };
export function pendIdxCount(list) {
  var p = 0, s = 0;
  for (var i = 0; i < (list || []).length; i++) {
    var m = list[i];
    if (!m || m._own !== true) continue;
    if (CUENTA[m.status]) p++;
    else if (m.status === 'sent' && m.hidden !== true) { var t = Number(m.timestamp) || 0; if (t > s) s = t; }
  }
  return { p: p, s: s };
}
function _of(cid) {
  if (_seen.has(cid)) return _seen.get(cid);
  if (!_base) return null;
  var b = _base[cid];
  return Array.isArray(b) ? { p: Number(b[0]) || 0, s: Number(b[1]) || 0 } : { p: 0, s: 0 };
}
function _algo(e, now) { return !!e && (e.p > 0 || (e.s > 0 && now - e.s <= ENVIADO_MAX_MS)); }

function _load() {
  if (_loadP) return _loadP;
  var plugin = _nativePlugin();
  _loadP = (plugin ? _safeNativeCall(plugin, 'loadFromFile', { filename: FILE }) : Promise.resolve(null)).then(function(r) {
    var o = null;
    try { o = (r && r.exists && r.content) ? JSON.parse(r.content) : null; } catch (e) { o = 'roto'; }
    if (o && o.v === 2 && o.c && typeof o.c === 'object' && typeof o.at === 'number' && Date.now() - o.at < VIGENTE_MS && o.at <= Date.now() + 60000) {
      _base = o.c; _at = o.at;
    } else console.log('[VaultManager] índice de pendientes ' + (o === 'roto' ? 'roto' : o ? 'viejo' : 'sin hacer') + ': se leen todos los chats una vez'); // i18n-ok: registro
  }, function(e) {
    console.warn('[VaultManager] índice de pendientes ilegible (' + ((e && e.message) || e) + '): se leen todos los chats'); // i18n-ok: registro
  }).then(function() { _loaded = true; });
  return _loadP;
}

// ¿Puede tener algo mío pendiente? false SOLO si se sabe que no (sin índice fiable ni haber visto su chat: true = hay que leerlo).
// conEnviados: cuenta también lo que solo tiene el ✓ de hace menos de un día (lo que mira el calendario de búsqueda).
export async function vaultPendMaybe(contactNexoId, conEnviados) {
  var cid = _normId(contactNexoId);
  if (!cid) return false;
  if (!_seen.has(cid)) await _load();
  var e = _of(cid);
  if (!e) return true;
  return conEnviados ? _algo(e, Date.now()) : e.p > 0;
}

// vault_messages: la lista ENTERA de un chat (recién leída o guardada)
export function pendIdxNote(cid, list) {
  if (!cid) return;
  var now = Date.now(), e = pendIdxCount(list), antes = _of(cid);
  _seen.set(cid, e);
  if (antes && antes.p === e.p && antes.s === e.s) return;
  _dirty = true;
  // sube (algo nuevo sin entregar): ya, antes que el historial (su guardado va después en la fila del nativo); bajar, agrupado
  if ((e.p > 0 && !(antes && antes.p > 0)) || (_algo(e, now) && !_algo(antes, now)) || (antes && e.s > antes.s)) _save();
  else if (!_saveT) _saveT = setTimeout(_save, BAJA_MS);
}

// Se guarda solo si es fiable: con base vigente, o cuando ya se vio el chat de TODOS los contactos (la vuelta completa → at = ahora).
// Con el archivo ya leído, la escritura sale en el mismo paso (va a la fila del nativo antes que la del historial que la provocó).
function _save() {
  if (_saveT) { clearTimeout(_saveT); _saveT = null; }
  if (!_dirty) return;
  if (!_loaded) { _load().then(_save); return; }
  var plugin = _nativePlugin();
  if (!plugin) return;
  var at = _at, now = Date.now();
  if (!_base) {
    var todos = (vaultLoadContacts() || []).every(function(c) { var id = _normId(c && (c.nexoId || c.deviceUUID)); return !id || _seen.has(id); });
    if (!todos) return; // aún sin la vuelta completa: un contacto sin leer saldría «sin pendientes»
    at = now;
  }
  var c = {}, put = function(k, e) { if (_algo(e, now)) c[k] = [e.p, e.s]; };
  if (_base) Object.keys(_base).forEach(function(k) { if (!_seen.has(k)) put(k, _of(k)); });
  _seen.forEach(function(e, k) { put(k, e); });
  _dirty = false; _base = c; _at = at;
  _safeNativeCall(plugin, 'saveToFile', { filename: FILE, content: JSON.stringify({ v: 2, at: at, c: c, savedAt: now }) })
    .catch(function(e) { _dirty = true; if (!_saveT) _saveT = setTimeout(_save, BAJA_MS); console.warn('[VaultManager] índice de pendientes sin guardar: ' + ((e && e.message) || e)); }); // i18n-ok: registro
}
// Para el diagnóstico y las pruebas
export function vaultPendIdxInfo() { return { fiable: !!_base, at: _at, vistos: _seen.size, con: Object.keys(_base || {}).length }; }
