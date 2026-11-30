/*
 * Fase 2 de Bluetooth, paso 3 (P3 = A del plan): una LÍNEA DISCRETA en el chat de un contacto cuyo Bluetooth está «congelado» (su
 * radio acepta la conexión y su proceso no contesta, repetido: el nativo deja de llamarlo un rato). Una vez por racha, sin marca en
 * la lista de chats ni ajuste nuevo. PORQUÉ decirlo: el usuario ve que el otro «está al lado» y sus mensajes no salen por Bluetooth;
 * la línea le dice que no es su teléfono y que no hay nada que tocar (lo suyo sigue por otro camino o espera).
 * La pone la vista del enlace (ble_link_view.js `_linkFrozen` → evento «nexo:ble:frozen») y se quita sola cuando el contacto vuelve a
 * estar enlazado, al acabar la congelación o al salir del chat.
 */
var _chatNx = '';
var _rachas = new Map(); // contacto → { until, text, shown }

function _nid(x) { return String(x || '').trim().toLowerCase(); }

function _paint() {
  try {
    var mc = document.getElementById('messages-container'); if (!mc || !mc.parentNode) return;
    var el = document.getElementById('nexo-bt-frozen');
    var r = _chatNx ? _rachas.get(_chatNx) : null;
    var show = !!r && r.until > Date.now() && !r.closed;
    if (!show) { if (el) el.remove(); return; }
    if (!el) {
      el = document.createElement('div'); el.id = 'nexo-bt-frozen'; el.className = 'system-msg';
      el.style.cssText = 'margin:4px 12px 0;padding:2px 8px;color:var(--nx-text-dim,#8a8fa3);font-size:11.5px;line-height:1.35;text-align:center;';
      mc.parentNode.insertBefore(el, mc);
    }
    el.textContent = r.text;
    r.shown = true;
  } catch (e) {}
}

export function btFrozenNoteInstall() {
  if (typeof window === 'undefined' || window.__nexoBtFrozenNote) return; window.__nexoBtFrozenNote = true;
  window.addEventListener('nexo:ble:frozen', function(e) {
    var d = e && e.detail; if (!d || !d.nexoId) return;
    if (!(Number(d.until) > 0)) { if (_rachas.delete(_nid(d.nexoId))) _paint(); return; } // salió del congelado
    _rachas.set(_nid(d.nexoId), { until: Number(d.until) || 0, text: String(d.text || ''), shown: false, closed: false });
    if (_rachas.size > 100) _rachas.delete(_rachas.keys().next().value);
    _paint();
  });
  window.addEventListener('nexo:ble:openChat', function(e) {
    var d = e && e.detail, c = d && d.contact;
    _chatNx = _nid(d && (d.contactId || (c && (c.nexoId || c.deviceUUID || c.id)) || ''));
    setTimeout(_paint, 60);
  });
  // una vez por racha: al salir del chat donde ya se vio, esa racha no la vuelve a enseñar
  window.addEventListener('nexo:ble:closeChat', function() { var r = _chatNx && _rachas.get(_chatNx); if (r && r.shown) r.closed = true; _chatNx = ''; _paint(); });
  // el contacto vuelve a estar enlazado por Bluetooth: fuera la línea
  window.addEventListener('nexo:ble:linkChange', function(e) {
    var d = e && e.detail; if (!d || d.via !== 'bluetooth') return;
    if (_rachas.delete(_nid(d.nexoId))) _paint();
  });
}
