/**
 * La línea que deja una llamada en el chat (solo en este teléfono). F-283 (dueño 30-12: «sí quiero que se vean las palomitas… son datos
 * importantes»): las de una llamada que hice dicen la verdad y van en `callSt`: ✓ salió y no consta que llegó, ✓✓ le llegó al otro teléfono
 * (contestó algo), ✓✓ de leído solo si contestó. `status` no cambia: con 'sent' la sincronía y el reenvío la tomarían por un mensaje sin entregar.
 */
import { _normId, _getCurrentContactId } from './chat_format.js';
import { _renderMessage, _updateMessageStatus } from './render.js';
import { vaultAppendMessage, vaultSetMessageFields } from '../vault/vault_manager.js';

var _sinLlegar = []; // las últimas que no constaban como llegadas: { callId, msgId, nx }

function _pinta(d) {
  var id = 'cl' + Date.now() + Math.random().toString(36).substr(2, 4), bi = window.bleInterface, nx = _normId(d.nx);
  var m = { msgId: id, messageId: id, content: d.text, _own: !!d.own, status: d.own ? 'read' : 'delivered', timestamp: Date.now(), contactNexoId: d.nx, senderNexoId: d.own ? _normId(bi && bi.localNexoId) : d.nx };
  if (d.own && d.callSt) m.callSt = d.callSt;
  if (d.callSt === 'sent') { _sinLlegar.push({ callId: d.callId, msgId: id, nx: nx }); if (_sinLlegar.length > 20) _sinLlegar.shift(); }
  if (_normId(_getCurrentContactId()) === nx) _renderMessage(m);
  else vaultAppendMessage(d.nx, m).catch(function() {});
  if (bi && typeof bi.noteContactMessage === 'function') bi.noteContactMessage(d.nx, d.text, Date.now());
}

// El teléfono del otro despertó y contestó cuando yo ya había colgado: le llegó
function _llego(d) {
  var i = _sinLlegar.findIndex(function(x) { return x.callId === d.id && x.nx === _normId(d.nx); });
  if (i < 0) return;
  var x = _sinLlegar.splice(i, 1)[0];
  _updateMessageStatus(x.msgId, 'delivered');
  vaultSetMessageFields(x.nx, x.msgId, { callSt: 'delivered' }).catch(function() {});
}

export function lineaInstala() {
  window.addEventListener('nexo:callLog', function(e) { if (e && e.detail) _pinta(e.detail); });
  window.addEventListener('nexo:callLlego', function(e) { if (e && e.detail) _llego(e.detail); });
}
