/**
 * F-178: un adjunto de grupo que solo podía salir por internet prestado y no cupo (o el puente se fue) espera aquí y sale solo: al volver mi
 * internet, al prestar yo o al mes siguiente. PORQUÉ: dentro del sobre iría entero a cada miembro como si fuera texto, y los grupos no tienen
 * reintento propio antes de haber salido una vez. Se recuerda en el teléfono (solo el chat y el id): sigue tras cerrar la app.
 */
import { _hydrateAttachments } from './ble_helpers.js'; import { hayNet } from '../net/net_oida.js';

var KEY = 'nexo_grupo_espera', CADA_MS = 30000, MAX = 100, PLAZO_MS = 24 * 3600000; // el mismo plazo que un archivo a una persona (envio_estado.js)
var _manda = null, _iv = null, _en = false;

function _lee() { try { var l = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(l) ? l : []; } catch (e) { return []; } }
function _pon(l) { try { if (l.length) localStorage.setItem(KEY, JSON.stringify(l.slice(-MAX))); else localStorage.removeItem(KEY); } catch (e) {} }
export function grupoSale(id) { var l = _lee(), q = l.filter(function(x) { return x.id !== id; }); if (q.length !== l.length) _pon(q); }
export function grupoEspera(cid, id) {
  var l = _lee();
  if (!l.some(function(x) { return x.id === id; })) { l.push({ cid: cid, id: id, at: Date.now() }); _pon(l); console.log('[BLOB] grupo ' + id + ': espera internet propio o megas prestados'); } // i18n-ok: registro
  _late();
}
function _late() { if (!_iv && _lee().length) _iv = setInterval(_mira, CADA_MS); }
function _mira() {
  var l = _lee(), net = window.bleInterface && window.bleInterface.net;
  if (!l.length) { clearInterval(_iv); _iv = null; return; }
  if (_en || !_manda || !hayNet(net) || typeof window.vaultLoadMessages !== 'function') return;
  _en = true;
  // De uno en uno y en orden: el que no cabe no frena a los demás
  l.reduce(function(p, x) {
    return p.then(function() { return window.vaultLoadMessages(x.cid); }).then(function(ms) {
      var m = (ms || []).filter(function(y) { return y && (y.msgId || y.messageId) === x.id; })[0];
      if (!m || m.deleted || !m._own || /^(sent|delivered|read)$/.test(m.status)) { grupoSale(x.id); return; }
      if (Date.now() - x.at > PLAZO_MS) { grupoSale(x.id); return _manda(null, x, m); }
      return _hydrateAttachments([m]).then(function(h) { var y = h && h[0]; if (y && typeof y.attachmentPayload === 'string' && y.attachmentPayload) return _manda(y, x, m); });
    }).catch(function(e) { console.warn('[BLOB] grupo ' + x.id + ': ' + (e && e.message)); });
  }, Promise.resolve()).then(function() { _en = false; }, function() { _en = false; });
}
/** manda(mensaje con su contenido | null si venció, {cid, id}, mensaje) → promesa */
export function grupoEsperaInicia(manda) {
  if (typeof window === 'undefined') return; // (pruebas sin navegador)
  _manda = manda;
  ['nexo:gwcuenta', 'nexo:net:change'].forEach(function(e) { window.addEventListener(e, function() { if (_iv) setTimeout(_mira, 1500); }); });
  setTimeout(_late, 5000);
}
