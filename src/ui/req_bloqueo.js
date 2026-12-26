/**
 * req_bloqueo.js — F-104: al bloquear a alguien, desde donde sea, se van su solicitud, la que yo le hubiera mandado y lo que escribió y
 * esperaba a que lo aceptara, y el aviso del teléfono de esa solicitud. A él no se le manda nada.
 */
import { isBlocked } from './bloqueo.js';

/** Fuera el aviso del teléfono de la solicitud de `nx` (y el de su chat, si lo hubiera). */
export function quitaAviso(nx) {
  var p = typeof window !== 'undefined' && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE;
  if (p && typeof p.clearChatNotification === 'function') { try { Promise.resolve(p.clearChatNotification({ chatId: nx })).catch(function() {}); } catch (e) {} }
}

function _fuera(bi, id) {
  // sin id: la lista entera llegó de la copia guardada o de la cuenta recuperada
  var suyo = function(nx) { return id ? nx === id : isBlocked(nx); }, idos = {};
  ['nexo_req_in', 'nexo_req_out'].forEach(function(k) {
    var l = bi._reqStore(k), q = l.filter(function(x) { return !suyo(x.id); });
    if (q.length === l.length) return;
    l.forEach(function(x) { if (suyo(x.id)) idos[x.id] = 1; });
    bi._reqSave(k, q);
  });
  bi._held = (bi._held || []).filter(function(h) { return !(h.req && suyo(h.nx)); });
  if (id) quitaAviso(id); else Object.keys(idos).forEach(quitaAviso); // con id, siempre: su aviso puede seguir puesto sin solicitud en la bandeja
  if (!Object.keys(idos).length) return;
  if (typeof bi._pushAddKeysIfChanged === 'function') bi._pushAddKeysIfChanged();
  window.dispatchEvent(new CustomEvent('nexo:ble:reqIncoming', { detail: { count: bi._reqStore('nexo_req_in').length } }));
  if (typeof bi.renderRequests === 'function') bi.renderRequests();
}

if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('nexo:block', function(e) {
  var d = (e && e.detail) || {}, bi = window.bleInterface, id = String(d.id || '').toLowerCase();
  if (bi && typeof bi._reqStore === 'function' && (!id || isBlocked(id))) { try { _fuera(bi, id); } catch (x) { console.warn('[BLOQUEO] ' + ((x && x.message) || x)); } } // i18n-ok: registro
});
