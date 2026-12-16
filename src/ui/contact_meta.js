/** S24 (P-33c, 3341): columna de hora + «no leídos» de la fila de un chat, SIN innerHTML (todo con textContent) y con el número forzado. */
export function unreadN(v) { var n = Math.floor(Number(v)); return isFinite(n) && n > 0 ? Math.min(n, 99999) : 0; }
export function metaRow(doc, timeStr, unread) {
  var meta = doc.createElement('div'); meta.className = 'ble-contact-meta';
  var tm = doc.createElement('span'); tm.className = 'ble-contact-time'; tm.textContent = String(timeStr == null ? '' : timeStr); meta.appendChild(tm);
  var n = unreadN(unread);
  if (n > 0) { var b = doc.createElement('div'); b.className = 'ble-unread-badge'; b.textContent = String(n); meta.appendChild(b); }
  return meta;
}
