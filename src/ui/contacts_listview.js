/**
 * NEXO — Qué sale en la lista de chats (dueño 01-12, con forma propia y no la de WhatsApp):
 *  · QUITAR DE LA LISTA: deslizar una fila de izquierda a derecha la esconde HASTA que haya un mensaje nuevo con ese contacto (recibido
 *    o mandado: su lastMessageAt pasa la hora en que se quitó). No borra nada ni toca los avisos. Un aviso breve «Quitado · Deshacer».
 *    (El sentido contrario, de derecha a izquierda, es el gesto de los Estados: estados_screen.js; por eso este es solo hacia la derecha.)
 *  · ARCHIVAR: desde el ⋮ de la fila (no por gesto: archivar por accidente callaría a alguien sin que se note). Un archivado no sale en
 *    la lista normal, sigue funcionando y NO avisa: se silencia «siempre» con chat_mute.js (que también calla la parte nativa con la app
 *    cerrada). Al desarchivar se quita el silencio solo si lo puso el archivado. Se ven tocando la cajita de la barra de búsqueda, que
 *    lleva un numerito con lo no leído de los archivados (para que nada se pierda sin verse).
 * Es solo de este teléfono. Se guarda en el vault (nexo_listview.json), como los silenciados.
 */
import { t } from './i18n.js';
import { storeGuard } from '../vault/carga_segura.js';
import { isMuted, setMuted } from './chat_mute.js';
import { pistaQuitar, pistaVista } from './pistas.js'; // dueño 01-12: pista de primer uso del gesto de quitar

export var LISTVIEW_FILE = 'nexo_listview.json';
var ID_RE = /^(nx|gr)[0-9a-z]{8}$/;
var SWIPE_MIN = 0.35, SWIPE_EDGE = 24, SWIPE_SLOP = 10, UNDO_MS = 4500;
var _arch = {};     // id → { at, m } (m: el silencio lo puso el archivado)
var _hid = {};      // id → hora en que se quitó de la lista
var _fold = [];     // D-6: carpetas [{ id, n: nombre, c: [ids de chat] }], en su orden
var _fsel = '';     // la carpeta que se está viendo (vacía = todos)
var _view = false;  // true = la lista muestra solo los archivados

function _n(id) { return (id || '').toString().toLowerCase().trim(); }
function _plugin() { return (typeof window !== 'undefined' && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }
function _bi() { return typeof window !== 'undefined' ? window.bleInterface : null; }
function _redraw() { var bi = _bi(); if (bi && typeof bi.renderContactsList === 'function') { try { bi.renderContactsList(); } catch (e) {} } }
var _guard = storeGuard(LISTVIEW_FILE, function() { _save(); }); // S-28: sin poder leerlo no se escribe encima
function _save() {
  var p = _plugin();
  if (p && typeof p.saveToFile === 'function' && !_guard.hold()) {
    try { Promise.resolve(p.saveToFile({ filename: LISTVIEW_FILE, content: JSON.stringify({ archived: _arch, hidden: _hid, folders: _fold, savedAt: Date.now() }) })).catch(function() {}); } catch (e) {}
  }
}
function _changed() { try { window.dispatchEvent(new CustomEvent('nexo:listview')); } catch (e) {} _redraw(); }

// ---------- D-6: carpetas (lo que se ve: carpetas_ui.js) ----------
export var FOLD_MAX = 12, FOLD_NOMBRE = 24;
var _foldTocado = false; // lo hecho antes de leer lo guardado se une, no se pisa
export function carpetas() { return _fold.slice(); }
export function carpetaSel() { return _fold.some(function(f) { return f.id === _fsel; }) ? _fsel : ''; }
export function eligeCarpeta(id) { _fsel = String(id || ''); _changed(); }
export function creaCarpeta(n, ids) {
  n = String(n || '').trim().slice(0, FOLD_NOMBRE);
  if (!n || _fold.length >= FOLD_MAX) return null;
  var f = { id: 'c' + Date.now().toString(36) + _fold.length, n: n, c: (ids || []).map(_n).filter(function(x) { return ID_RE.test(x); }) };
  _fold.push(f); _foldTocado = true; _save(); _changed();
  return f;
}
/** ch: { n: nombre } o { con: id } / { sin: id } */
export function cambiaCarpeta(id, ch) {
  var f = _fold.filter(function(x) { return x.id === id; })[0]; if (!f) return;
  if (ch.n) f.n = String(ch.n).trim().slice(0, FOLD_NOMBRE) || f.n;
  if (ch.con && ID_RE.test(_n(ch.con)) && f.c.indexOf(_n(ch.con)) < 0) f.c.push(_n(ch.con));
  if (ch.sin) f.c = f.c.filter(function(x) { return x !== _n(ch.sin); });
  _foldTocado = true; _save(); _changed();
}
export function borraCarpeta(id) { _fold = _fold.filter(function(x) { return x.id !== id; }); _foldTocado = true; _save(); _changed(); }
function _leeCarpetas(a) {
  if (!Array.isArray(a)) return;
  var l = a.filter(function(f) { return f && typeof f.id === 'string' && /^c[0-9a-z]{4,20}$/.test(f.id) && typeof f.n === 'string' && f.n.trim() && Array.isArray(f.c); })
    .map(function(f) { return { id: f.id, n: f.n.trim().slice(0, FOLD_NOMBRE), c: f.c.map(_n).filter(function(x, i, t) { return ID_RE.test(x) && t.indexOf(x) === i; }) }; }).slice(0, FOLD_MAX);
  _fold = l.concat(_foldTocado ? _fold.filter(function(f) { return !l.some(function(x) { return x.id === f.id; }); }) : []); // una creada antes de poder leer no se pierde
}
// Un contacto reinstalado se juntó con su NEXO ID nuevo: sigue en sus carpetas
function _uneCarpetas(de, a) {
  var hubo = false;
  _fold.forEach(function(f) { var i = f.c.indexOf(de); if (i < 0) return; hubo = true; if (f.c.indexOf(a) >= 0) f.c.splice(i, 1); else f.c[i] = a; });
  if (hubo) { _save(); _changed(); }
}
/** Los de la carpeta que se está viendo (buscando o en los archivados, todos). */
export function filtraCarpeta(rows, idOf, searching) {
  var s = carpetaSel(), f = s && !searching && !_view ? _fold.filter(function(x) { return x.id === s; })[0] : null;
  return f ? rows.filter(function(c) { return f.c.indexOf(_n(idOf(c))) >= 0; }) : rows;
}

export function isArchived(id) { return !!_arch[_n(id)]; }
export function archivedView() { return _view; }
export function setArchivedView(on) { _view = !!on; _changed(); }

export function setArchived(id, on) {
  var k = _n(id);
  if (!ID_RE.test(k)) return false;
  if (on && !_arch[k]) {
    var m = !isMuted(k);
    _arch[k] = { at: Date.now(), m: m };
    delete _hid[k];
    if (m) setMuted(k, 0);
  } else if (!on && _arch[k]) {
    var was = _arch[k];
    delete _arch[k];
    if (was.m && isMuted(k)) setMuted(k, null);
  } else return isArchived(k);
  console.log('[LISTA] ' + k + (on ? ' archivado' : ' desarchivado'));
  _save(); _changed();
  if (!Object.keys(_arch).length && _view) setArchivedView(false);
  return isArchived(k);
}

export function hideRow(id) {
  var k = _n(id);
  if (!ID_RE.test(k)) return false;
  _hid[k] = Date.now();
  console.log('[LISTA] ' + k + ' quitado de la lista hasta el próximo mensaje');
  _save(); _changed();
  return true;
}
export function unhideRow(id) { var k = _n(id); if (!(k in _hid)) return; delete _hid[k]; _save(); _changed(); }

// ¿Se ve esta fila en la lista? (pura: la prueba la llama sin pantalla) c = { id, lastMessageAt }
export function _lvShow(c, view, arch, hid) {
  var k = _n(c && c.id), a = !!arch[k];
  if (view) return a;
  if (a) return false;
  var h = hid[k];
  return !(h && !((c.lastMessageAt || 0) > h));
}
// F-105: ¿se busca en los mensajes de este chat? Los que se ven en la lista (con la vista de archivados, solo ellos)
export function seVeEnLista(id, lastMessageAt) { return _lvShow({ id: id, lastMessageAt: lastMessageAt || 0 }, _view, _arch, _hid); }
// Lo que dibuja la lista (ble_ui._renderContactsListNow): idOf(c) da el id de la fila. Los quitados con un mensaje nuevo se olvidan.
export function listViewFilter(rows, idOf, searching) {
  var drop = false;
  var out = rows.filter(function(c) {
    var id = _n(idOf(c)), lm = c.lastMessageAt || 0;
    if (_hid[id] && lm > _hid[id]) { delete _hid[id]; drop = true; }
    if (searching && !_view) return !_arch[id]; // buscando, también salen los quitados
    return _lvShow({ id: id, lastMessageAt: lm }, _view, _arch, _hid);
  });
  if (drop) _save();
  return out;
}
// El numerito de la cajita: lo no leído de los archivados (contactos y grupos)
export function archivedUnread(rows, idOf) {
  var n = 0, any = false;
  rows.forEach(function(c) { if (_arch[_n(idOf(c))]) { any = true; n += c.unreadCount || 0; } });
  return { any: any || Object.keys(_arch).length > 0, unread: n };
}

export function loadListView() {
  var p = _plugin();
  if (!p || typeof p.loadFromFile !== 'function') return Promise.resolve();
  try {
    return _guard.load(p, function(d) {
      if (d) {
        try {
          if (d && d.archived && typeof d.archived === 'object') Object.keys(d.archived).forEach(function(k) { var v = d.archived[k]; if (ID_RE.test(_n(k)) && v && typeof v === 'object') _arch[_n(k)] = { at: Number(v.at) || 0, m: !!v.m || !!(_arch[_n(k)] && _arch[_n(k)].m) }; });
          if (d && d.hidden && typeof d.hidden === 'object') Object.keys(d.hidden).forEach(function(k) { var v = Number(d.hidden[k]); if (ID_RE.test(_n(k)) && !_hid[_n(k)] && isFinite(v) && v > 0) _hid[_n(k)] = v; });
          if (d) _leeCarpetas(d.folders);
        } catch (e) {}
      }
      _changed();
    });
  } catch (e) { return Promise.resolve(); }
}

// ---------- «Quitado · Deshacer» ----------
function _undoBar(text, undo) {
  var old = document.getElementById('nx-lv-undo'); if (old) old.remove();
  var bar = document.createElement('div');
  bar.id = 'nx-lv-undo'; bar.setAttribute('role', 'status');
  var tx = document.createElement('span'); tx.textContent = text;
  var b = document.createElement('button'); b.type = 'button'; b.textContent = t('lv_undo', 'Deshacer');
  var tm = setTimeout(function() { bar.remove(); }, UNDO_MS);
  b.addEventListener('click', function(e) { e.stopPropagation(); clearTimeout(tm); bar.remove(); undo(); });
  bar.appendChild(tx); bar.appendChild(b);
  document.body.appendChild(bar);
  return bar;
}
export function archiveWithUndo(id) {
  var on = !isArchived(id);
  setArchived(id, on);
  _undoBar(on ? t('lv_archived', 'Archivado: ya no avisa') : t('lv_unarchived', 'Desarchivado'), function() { setArchived(id, !on); });
}

// ---------- Deslizar la fila de izquierda a derecha = quitar de la lista ----------
// Lo que queda al descubierto detrás de la fila: ojo tachado + «Quitar de la lista» («Suelta para quitar» al pasar el punto). No dice
// «Eliminar»: no se borra nada (vuelve con el próximo mensaje)
function _reveal(row) {
  var p = row.parentNode; if (!p) return null;
  if (getComputedStyle(p).position === 'static') p.style.position = 'relative';
  var rv = document.createElement('div');
  rv.className = 'nx-lv-reveal'; rv.setAttribute('aria-hidden', 'true');
  rv.style.top = row.offsetTop + 'px'; rv.style.left = row.offsetLeft + 'px'; rv.style.width = row.offsetWidth + 'px'; rv.style.height = row.offsetHeight + 'px';
  rv.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.4 5.2A9.8 9.8 0 0 1 12 5c6 0 9.5 7 9.5 7a17 17 0 0 1-3.1 3.9M6.6 6.6A17 17 0 0 0 2.5 12S6 19 12 19a9.6 9.6 0 0 0 4.2-.9"/></svg><span></span>';
  rv.lastChild.textContent = t('lv_swipe', 'Quitar de la lista');
  p.insertBefore(rv, row);
  return rv;
}
export function attachRowSwipe(row, id) {
  if (!row || _view) return; // en la vista de archivados no se quita nada
  // dueño 01-12 (pistas, opción A): con 3 chats o más, una vez, «desliza un chat a la derecha para quitarlo» (pistas.js)
  if (!pistaVista('quitar')) setTimeout(function() { var p = row.parentNode; if (p) pistaQuitar(p.querySelectorAll('.ble-contact-row').length); }, 0);
  var g = null;
  row.addEventListener('touchstart', function(e) {
    var p = e.touches && e.touches[0];
    g = null;
    if (!p || e.touches.length !== 1 || p.clientX < SWIPE_EDGE) return; // el borde izquierdo es el «atrás» de Android
    if (e.target.closest && e.target.closest('.ble-contact-avatar')) return; // dueño 08-12: la foto abre las opciones
    g = { x0: p.clientX, y0: p.clientY, dx: 0, on: false, W: row.offsetWidth || window.innerWidth || 360 };
  }, { passive: true });
  row.addEventListener('touchmove', function(e) {
    if (!g) return;
    var p = e.touches && e.touches[0]; if (!p) return;
    var dx = p.clientX - g.x0, dy = p.clientY - g.y0;
    if (!g.on) {
      if (Math.abs(dx) < SWIPE_SLOP && Math.abs(dy) < SWIPE_SLOP) return;
      if (Math.abs(dy) >= Math.abs(dx) || dx < 0) { g = null; return; } // lo vertical es la lista; hacia la izquierda, los Estados
      g.on = true; row.classList.add('nx-lv-drag');
      g.rv = _reveal(row); // dueño 01-12: lo que se descubre detrás dice qué va a pasar
    }
    g.dx = Math.max(0, dx);
    row.style.transform = 'translateX(' + g.dx + 'px)';
    var pass = g.dx >= g.W * SWIPE_MIN;
    row.classList.toggle('nx-lv-pass', pass);
    if (g.rv && g.rv._pass !== pass) { g.rv._pass = pass; g.rv.classList.toggle('nx-lv-pass', pass); g.rv.lastChild.textContent = pass ? t('lv_swipe_go', 'Suelta para quitar') : t('lv_swipe', 'Quitar de la lista'); }
    if (e.cancelable) e.preventDefault();
  }, { passive: false });
  var end = function() {
    var st = g; g = null;
    if (!st || !st.on) return;
    row.classList.remove('nx-lv-drag', 'nx-lv-pass');
    if (st.rv) { var rv = st.rv; setTimeout(function() { try { rv.remove(); } catch (e) {} }, 200); }
    if (st.dx >= st.W * SWIPE_MIN) {
      row.style.transition = 'transform .18s ease-out, opacity .18s'; row.style.transform = 'translateX(' + st.W + 'px)'; row.style.opacity = '0';
      setTimeout(function() { hideRow(id); _undoBar(t('lv_hidden', 'Quitado hasta el próximo mensaje'), function() { unhideRow(id); }); }, 180);
    } else { row.style.transition = 'transform .18s ease-out'; row.style.transform = ''; setTimeout(function() { row.style.transition = ''; }, 200); }
    // el toque que sigue al soltar no abre el chat
    row._lvSwiped = Date.now();
  };
  row.addEventListener('touchend', end, { passive: true });
  row.addEventListener('touchcancel', end, { passive: true });
  row.addEventListener('click', function(e) { if (row._lvSwiped && Date.now() - row._lvSwiped < 400) { e.stopPropagation(); e.preventDefault(); } }, true);
}

if (typeof window !== 'undefined') window.addEventListener('nexo:contacto:unido', function(e) { var d = (e && e.detail) || {}, a = _n(d.a); if (d.de && ID_RE.test(a)) _uneCarpetas(_n(d.de), a); });
if (typeof window !== 'undefined') window.NEXO_listView = { setArchived: setArchived, isArchived: isArchived, hideRow: hideRow, unhideRow: unhideRow, setView: setArchivedView, view: archivedView, show: _lvShow }; // pruebas
