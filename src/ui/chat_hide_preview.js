// Dueño 16-11: opción por chat «Ocultar el texto en los avisos». Con ella puesta, el aviso de ESE chat sale como el genérico
// («Mensaje nuevo», sin vista previa); los demás chats no cambian. Se guarda por NEXO ID en el mismo almacén que los fijados
// (archivo del vault vía plugin). El interruptor global (bloqueo de la app) sigue mandando: ver main.js → hidePreview.
import { storeGuard } from '../vault/carga_segura.js';
import { invitacionesVigentes } from './invite.js';
import { lockEnabled } from './app_lock.js';
import { _getBLEContacts, _normId } from './ble_helpers.js';
export var HIDE_PREVIEW_FILE = 'nexo_hide_preview.json';
var _set = null;
function _n(id) { return (id || '').toString().toLowerCase().trim(); }
function _plugin() { return (typeof window !== 'undefined' && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }
function _all() { if (!_set) _set = new Set(); return _set; }

// F-72: los avisos que pone la parte nativa (app congelada o cerrada) cumplen lo mismo (AvisoTexto.kt). Se le da al cambiar y al arrancar,
// cuando ya se leyeron las dos cosas (esta lista y el bloqueo de la app): antes vale lo que ella tiene guardado.
var _bloqueoLeido = false, _dado = '';
// D-8: la clave en uso de cada contacto (el nativo solo abre el texto de un mensaje cifrado con ella) y mi NEXO ID. Con una clave nueva
// por aceptar, retenida o en conflicto no va: su aviso sale genérico.
function _claves() {
  var k = {};
  (_getBLEContacts() || []).forEach(function(c) { var nx = _normId(c && (c.nexoId || c.deviceUUID)); if (/^nx[0-9a-z]{8}$/.test(nx) && c.publicKey && !c.pendingKey && !c.netHold && !c.pkConflict) k[nx] = c.publicKey; });
  return k;
}
// F-196: los grupos donde no puedo escribir: su aviso no lleva «Responder»
function _sinEscribir(gs) {
  if (!gs || typeof gs.all !== 'function' || typeof gs.canWrite !== 'function') return [];
  return gs.all().filter(function(g) { return g.left || g.kicked || (g.s && !gs.canWrite(g.id)); }).map(function(g) { return _n(g.id); }).sort();
}
/** Se llama también al cambiar los contactos (ble_startup._pushAckKeysIfChanged): solo va al nativo si cambió algo. */
export function pushAvisosSiCambio() { _pushNative(true); }
function _pushNative(siCambio) {
  var p = _plugin();
  if (!p || typeof p.setMutedChats !== 'function' || !_bloqueoLeido || !_guard || !_guard.ok) return;
  try {
    var bi = window.bleInterface, a = { all: lockEnabled(), hid: Array.from(_all()), yo: _n(bi && bi.localNexoId), k: _claves(), nr: _sinEscribir(bi && bi.groups), inv: invitacionesVigentes() }, sig = JSON.stringify(a);
    if (siCambio === true && sig === _dado) return;
    _dado = sig;
    Promise.resolve(p.setMutedChats({ avisos: a })).then(function(r) { if (r && r.avisos === false && _dado === sig) _dado = ''; }, function() { if (_dado === sig) _dado = ''; }); // sin guardar: otra vez en el próximo repaso
  } catch (e) {}
}
if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('nexo:lock:prefs', function() { _bloqueoLeido = true; _pushNative(); });
if (typeof window !== 'undefined' && window.addEventListener) { window.addEventListener('nexo:groups', pushAvisosSiCambio); window.addEventListener('nexo:invitaciones', pushAvisosSiCambio); } // F-269: con la app cerrada, el aviso sabe cuáles son mis enlaces

export function isPreviewHidden(chatId) { var id = _n(chatId); return !!id && _all().has(id); }

export function setPreviewHidden(chatId, on) {
  var id = _n(chatId); if (!id) return false;
  if (on) _all().add(id); else _all().delete(id);
  _save(); _pushNative();
  return !!on;
}
var _guard = null; // S-28: sin poder leerlo no se escribe encima (vault/carga_segura.js)
function _g() { return _guard || (_guard = storeGuard(HIDE_PREVIEW_FILE, _save)); }
function _save() {
  var p = _plugin();
  if (p && typeof p.saveToFile === 'function' && !_g().hold()) {
    try { Promise.resolve(p.saveToFile({ filename: HIDE_PREVIEW_FILE, content: JSON.stringify({ hidden: Array.from(_all()), savedAt: Date.now() }) })).catch(function() {}); } catch (e) {}
  }
}

export function toggleHidePreview(chatId) { var on = !isPreviewHidden(chatId); setPreviewHidden(chatId, on); return on; }

export function loadHidePreview() {
  var p = _plugin();
  if (!p || typeof p.loadFromFile !== 'function') return Promise.resolve();
  try {
    return _g().load(p, function(d) { if (d && Array.isArray(d.hidden)) d.hidden.forEach(function(x) { _all().add(_n(x)); }); _pushNative(); });
  } catch (e) { return Promise.resolve(); }
}
export function _resetForTest() { _set = null; _guard = null; }
