/**
 * D-6 (dueño 22-12): CARPETAS de chats. Una fila de pestañas encima de la lista (Todos · Familia · Trabajo…) con lo no leído de cada una.
 * Solo sale cuando hay alguna carpeta: se crea desde el menú de un chat («Carpetas»). Un chat puede estar en varias; estar en una no lo
 * quita de «Todos», ni cambia sus avisos. Es solo de este teléfono; los datos están en contacts_listview.js (nexo_listview.json).
 */
import { t } from './i18n.js';
import { sheetRow } from './chat_sheet.js';
import { _showInfoToast } from './ui_bits.js';
import { carpetas, carpetaSel, eligeCarpeta, creaCarpeta, cambiaCarpeta, borraCarpeta, FOLD_MAX, FOLD_NOMBRE } from './contacts_listview.js';

function _el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; }
function _hoja(id, titulo) {
  var old = document.getElementById(id); if (old) old.remove();
  var box = _el('div', 'nx-chat-sheet'), b = _el('div', 'nx-chat-sheet-body'); box.id = id;
  b.appendChild(_el('div', 'nx-sheet-title', titulo)); box.appendChild(b);
  box.addEventListener('click', function(e) { if (e.target === box) box.remove(); });
  document.body.appendChild(box);
  return { box: box, b: b };
}
function _nombre(valor, titulo, pon) {
  var h = _hoja('nexo-carp-nombre', titulo), i = _el('input', 'nx-input carp-nombre'), ok = _el('button', 'mm-item carp-ok', t('grp_save', 'Guardar'));
  i.value = valor; i.maxLength = FOLD_NOMBRE; i.placeholder = t('carp_ph', 'Nombre de la carpeta'); i.setAttribute('aria-label', i.placeholder); ok.type = 'button';
  var ya = function() { var v = i.value.trim(); if (!v) { i.focus(); return; } h.box.remove(); pon(v); };
  ok.addEventListener('click', function(e) { e.stopPropagation(); ya(); });
  i.addEventListener('keydown', function(e) { if (e.key === 'Enter') { e.preventDefault(); ya(); } });
  h.b.appendChild(i); h.b.appendChild(ok); i.focus();
}

/** Desde el menú de un chat: en qué carpetas está. */
export function openCarpetasDe(id) {
  if (!carpetas().length) { _nueva(id); return; }
  var h = _hoja('nexo-carp-hoja', t('carp_t', 'Carpetas'));
  carpetas().forEach(function(f) {
    var l = _el('label', 'nx-check-row carp-fila'), c = _el('input', 'carp-check'); c.type = 'checkbox'; c.checked = f.c.indexOf(id) >= 0;
    c.addEventListener('change', function() { cambiaCarpeta(f.id, { con: c.checked ? id : null, sin: c.checked ? null : id }); });
    l.appendChild(c); l.appendChild(_el('span', '', f.n)); h.b.appendChild(l);
  });
  if (carpetas().length < FOLD_MAX) { var n = sheetRow(t('carp_nueva', 'Nueva carpeta'), 'nx-folder', 'carp-nueva'); n.addEventListener('click', function(e) { e.stopPropagation(); h.box.remove(); _nueva(id); }); h.b.appendChild(n); }
}
function _nueva(id) {
  _nombre('', t('carp_nueva', 'Nueva carpeta'), function(v) { if (creaCarpeta(v, id ? [id] : [])) _showInfoToast(t('carp_hecha', 'Carpeta «{n}» creada').replace('{n}', function() { return v; }), 2000); });
}
function _opciones(f) {
  var h = _hoja('nexo-carp-op', f.n);
  var r = sheetRow(t('carp_nombre', 'Cambiar el nombre'), 'nx-edit', 'carp-renombra'), d = sheetRow(t('carp_borra', 'Borrar la carpeta'), 'nx-trash', 'carp-borra', true);
  r.addEventListener('click', function(e) { e.stopPropagation(); h.box.remove(); _nombre(f.n, t('carp_nombre', 'Cambiar el nombre'), function(v) { cambiaCarpeta(f.id, { n: v }); }); });
  d.addEventListener('click', function(e) { e.stopPropagation(); h.box.remove(); borraCarpeta(f.id); });
  h.b.appendChild(r); h.b.appendChild(_el('div', 'nx-sheet-note', t('carp_nota', 'Los chats no se borran: siguen en «Todos».'))); h.b.appendChild(d);
}

/** La fila de pestañas, dentro de la lista y antes de los chats. noLeidos(ids) = cuántos sin leer suman. */
export function pintaCarpetas(list, noLeidos) {
  if (!carpetas().length) return;
  var fila = _el('div'), sel = carpetaSel(); fila.id = 'nx-carpetas'; fila.setAttribute('role', 'tablist');
  var pone = function(f) {
    var id = f ? f.id : '', b = _el('button', 'nx-carp' + (id === sel ? ' on' : '')), n = f ? noLeidos(f.c) : 0;
    b.type = 'button'; b.dataset.id = id; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', id === sel ? 'true' : 'false');
    b.appendChild(_el('span', 'nx-carp-n', f ? f.n : t('carp_todos', 'Todos')));
    if (n > 0) b.appendChild(_el('span', 'nx-carp-num', n > 99 ? '99+' : String(n)));
    b.addEventListener('click', function(e) { e.stopPropagation(); if (id && id === sel) { _opciones(f); return; } eligeCarpeta(id); });
    if (f) b.addEventListener('contextmenu', function(e) { e.preventDefault(); e.stopPropagation(); _opciones(f); });
    fila.appendChild(b);
  };
  pone(null); carpetas().forEach(pone);
  list.appendChild(fila);
}
