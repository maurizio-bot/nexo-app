// msg_select.js — 3206 (dueño 17-11: «al reenviar hay que agregar la multiselección»): elegir VARIOS mensajes de un chat y
// reenviarlos juntos. Tocar otros los marca o los desmarca (sin abrir fotos, enlaces ni el menú, y sin reaccionar con el doble toque).
// Los marcados se reenvían en el ORDEN DEL CHAT con la hoja de siempre («Reenviar a…», uno o más chats). No toca el almacenamiento
// ni el envío: reenvía con lo mismo que el reenvío de un solo mensaje.
// 28-11 (dueño: «mantener presionado un mensaje = queda seleccionado directo, con la barra de opciones abajo»): la pulsación larga
// ya NO abre una hoja: marca el mensaje y abre la selección con UNA barra abajo (✕ y cuántos van, y debajo las acciones). Con 1 solo
// marcado, las acciones de ese mensaje (#nexo-msg-menu: responder, editar, reenviar, copiar, destacar, fijar, eliminar…, solo las que
// apliquen, chat_actions._msgActions) y, arriba del mensaje, las reacciones rápidas; con varios, las de varios (copiar, reenviar,
// destacar, eliminar para mí: solo las que valen para todos los marcados). La cierran: ✕, el gesto atrás, quitar el último, una
// acción, abrir o cerrar un chat, y que alguien quite su barra o el menú de un mensaje (es lo mismo que cerrarla).
'use strict';

import { t } from './i18n.js';
import { _findMessage, _plainText, _chatKind, _getCurrentContactId } from './chat_format.js';
import { _showInfoToast, alTocar } from './ui_bits.js';
import { _openForwardSheet, _copyText, _msgActions, _deleteForMe, _reactTo, REACTION_SET, _MM_ICONS } from './chat_actions.js';
import { canStar, toggleStar } from './chat_star.js';
import { haptic } from './haptics.js';
import { capturasBloqueadas } from './app_lock.js'; // D-18

var MAX_SEL = 50;                 // como mucho, mensajes en una selección
var LONG_TAP_MS = 800;            // tras marcar con una pulsación larga, el «click» que la sigue no vuelve a desmarcar
var _sel = null;                  // { cid, ids: [msgId…] en el orden en que se marcaron }
var _bar = null, _menuEl = null, _strip = null, _mo = null, _last = { id: '', at: 0 }, _tok = 0;

function _container() { return document.getElementById('messages-container'); }
function _bubbles() { var mc = _container(); return mc ? Array.prototype.slice.call(mc.querySelectorAll('.message[data-msg-id]')) : []; }
function _bubble(id) { var r = null; _bubbles().some(function(b) { if (b.dataset.msgId === id) { r = b; return true; } return false; }); return r; }
function _isOnce(m) { return !!(m && (m.onceSeen || (m.attachmentMeta && m.attachmentMeta.once))); }
function _canPick(m) { return !!m && !m.deleted && !_isOnce(m); } // se puede reenviar
function _label(key, fb) { return String(t(key, fb) || '').replace(/^[^\p{L}\p{N}]+/u, ''); }

// El texto que «Copiar» copia de un mensaje ('' = nada: foto, audio, archivo, sticker, ubicación, eliminado…)
export function _copyable(m) {
  if (!m || m.deleted || m.attachmentType || _isOnce(m)) return '';
  var raw = m.content || m.text || '';
  var k = _chatKind(raw);
  if (k) return k.type === 'nexo_txt' ? String(k.t || '') : '';
  if (typeof raw === 'string' && raw.charAt(0) === '{' && raw.indexOf('"type":"attachment"') > 0) return '';
  return String(_plainText(raw) || '');
}

// Si alguien quitó la barra o el menú de un mensaje (p. ej. el gesto atrás de una versión anterior), la selección ya no se ve: se cierra
function _alive() {
  if (!_sel) return;
  if (!_bar || !_bar.isConnected || (_menuEl && !_menuEl.isConnected)) endSelect();
}
export function isSelecting() { _alive(); return !!_sel; }

// Pulsación larga (chat_actions._openMsgMenu) o «Seleccionar»: abre la selección con ese mensaje marcado
export function startSelect(cid, id) {
  if (!cid || !id) return;
  endSelect();
  _sel = { cid: cid, ids: [] };
  _last = { id: id, at: Date.now() };   // el «click» que sigue a la pulsación larga no lo desmarca
  _buildBar();
  document.addEventListener('click', _onClick, true);
  var mc = _container();
  if (mc && typeof MutationObserver !== 'undefined') { _mo = new MutationObserver(_paint); _mo.observe(mc, { childList: true }); }
  if (mc) mc.addEventListener('scroll', _placeStrip, { passive: true });
  _toggle(id);
}

// Una pulsación larga con la selección abierta marca o desmarca (en vez del menú)
export function selectFromBubble(div) {
  var id = div && div.dataset && div.dataset.msgId;
  if (!isSelecting() || !id) return;
  _last = { id: id, at: Date.now() };
  _toggle(id);
}

// true si había una selección abierta (el gesto atrás la cierra)
export function endSelect() {
  if (!_sel) return false;
  _sel = null; _tok++;
  document.removeEventListener('click', _onClick, true);
  if (_mo) { try { _mo.disconnect(); } catch (e) {} _mo = null; }
  var mc = _container();
  if (mc) mc.removeEventListener('scroll', _placeStrip);
  _bubbles().forEach(function(b) { b.classList.remove('msg-selected'); });
  _dropStrip();
  var bar = _bar; _bar = null; _menuEl = null;
  if (bar && bar.parentNode) bar.remove();
  try { document.body.classList.remove('nx-selecting'); } catch (e) {}
  return true;
}

function _onClick(e) {
  if (!_sel) return;
  if (!isSelecting()) return;
  var m = e.target && e.target.closest ? e.target.closest('.message') : null;
  var mc = _container();
  if (!m || !mc || !mc.contains(m) || !m.dataset.msgId || m.classList.contains('progress-placeholder')) return;
  e.stopPropagation(); e.preventDefault();
  if (_last.id === m.dataset.msgId && Date.now() - _last.at < LONG_TAP_MS) return;
  _toggle(m.dataset.msgId);
}

function _toggle(id) {
  var s = _sel;
  if (!s) return;
  var i = s.ids.indexOf(id);
  if (i >= 0) {
    s.ids.splice(i, 1);
    if (!s.ids.length) { endSelect(); return; }
    _paint(); _render();
    return;
  }
  if (s.ids.length >= MAX_SEL) { _showInfoToast(t('chat_sel_max', 'Puedes elegir hasta 50 mensajes'), 2000); return; }
  _findMessage(s.cid, id).then(function(m) {
    if (_sel !== s) return;
    if (!m || m.hidden) {
      _showInfoToast(t('chat_sel_cant', 'Este mensaje no se puede reenviar'), 2000);
      if (!s.ids.length) endSelect();
      return;
    }
    if (s.ids.indexOf(id) < 0) s.ids.push(id);
    try { haptic('tick'); } catch (e) {}
    _paint(); _render();
  });
}

function _paint() {
  if (!_sel) return;
  var ids = _sel.ids;
  _bubbles().forEach(function(b) { b.classList.toggle('msg-selected', ids.indexOf(b.dataset.msgId) >= 0); });
}

function _count() {
  var c = document.getElementById('nexo-select-count');
  if (!c || !_sel) return;
  var n = _sel.ids.length;
  c.textContent = n === 1 ? t('chat_sel_one', '1 seleccionado') : n + t('chat_sel_many', ' seleccionados');
}

function _ico(cls) {
  var p = _MM_ICONS[cls];
  if (!p) return null;
  var ic = document.createElement('span');
  ic.className = 'mm-ico';
  ic.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' + p + '</svg>'; // SVG fijo (sin datos)
  return ic;
}
// Un botón de la barra: icono arriba y el texto debajo (sin el glifo/emoji que trae el texto traducido)
function _btn(label, cls, fn, danger, id) {
  var b = document.createElement('button');
  b.type = 'button';
  b.className = 'mm-item nx-sel-act ' + cls + (danger ? ' nx-danger' : '');
  if (id) b.id = id;
  var ic = _ico(cls);
  if (ic) b.appendChild(ic);
  var lb = document.createElement('span');
  lb.className = 'nx-sel-lbl';
  lb.textContent = String(label || '').replace(/^[^\p{L}\p{N}]+/u, '');
  b.appendChild(lb);
  b.addEventListener('click', function(e) { e.stopPropagation(); e.preventDefault(); fn(); });
  return b;
}

function _buildBar() {
  if (_bar) _bar.remove();
  _bar = document.createElement('div');
  _bar.id = 'nexo-select-bar';
  _bar.className = 'nx-sel-bar';
  _bar.setAttribute('role', 'toolbar');
  var head = document.createElement('div');
  head.className = 'nx-sel-head';
  var close = document.createElement('button');
  close.id = 'nexo-select-close';
  close.type = 'button';
  close.className = 'nx-sel-close';
  close.setAttribute('aria-label', _label('chat_cancel', 'Cancelar')); close.title = close.getAttribute('aria-label');
  close.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6L6 18"/><path d="M6 6l12 12"/></svg>'; // SVG fijo
  close.addEventListener('click', function(e) { e.stopPropagation(); endSelect(); });
  var count = document.createElement('span');
  count.id = 'nexo-select-count';
  count.className = 'nx-sel-count';
  head.appendChild(close); head.appendChild(count);
  var acts = document.createElement('div');
  acts.className = 'nx-sel-acts';
  _bar.appendChild(head); _bar.appendChild(acts);
  document.body.appendChild(_bar);
  try { document.body.classList.add('nx-selecting'); } catch (e) {}
}

// Las acciones según cuántos van marcados (se rehace al marcar o desmarcar)
function _render() {
  var s = _sel;
  if (!s || !_bar) return;
  _count();
  var tok = ++_tok;
  Promise.all(s.ids.map(function(id) { return _findMessage(s.cid, id).catch(function() { return null; }); })).then(function(list) {
    if (_sel !== s || tok !== _tok || !_bar) return;
    list = list.filter(Boolean);
    var acts = _bar.querySelector('.nx-sel-acts');
    if (!acts) return;
    var box = document.createElement('div');
    _dropStrip();
    if (list.length === 1) _single(box, s, list[0]); else _multi(box, s, list);
    while (acts.firstChild) acts.removeChild(acts.firstChild);
    acts.appendChild(box);
    _menuEl = list.length === 1 ? box : null;
    _placeStrip();
    _keepVisible();
  });
}

// 1 marcado: las acciones de ESE mensaje (las mismas que salían al mantener presionado) y las reacciones arriba de él
function _single(box, s, msg) {
  box.id = 'nexo-msg-menu';
  box.className = 'nx-sel-grid';
  var id = msg.msgId || msg.messageId;
  _msgActions(s.cid, msg).forEach(function(a) {
    box.appendChild(_btn(a.label, a.cls, function() { endSelect(); a.fn(); }, a.danger));
  });
  if (!msg.deleted) {
    var strip = document.createElement('div');
    strip.id = 'nexo-react-strip';
    strip.className = 'nx-react-strip';
    strip.dataset.msgId = id;
    REACTION_SET.forEach(function(e) {
      var rb = document.createElement('button');
      rb.type = 'button';
      rb.className = 'mm-react';
      rb.textContent = e;
      rb.addEventListener('click', function(ev) { ev.stopPropagation(); ev.preventDefault(); var cid = s.cid; endSelect(); _reactTo(cid, id, e); });
      strip.appendChild(rb);
    });
    // 3555 (dueño 20-12): la fila es hija DIRECTA de #nexo-msg-menu (se va con el menú y las pruebas la hallan ahí), fuera del div
    // animado: el transform de la animación nxUp (nexo_theme.css) es de «#nexo-msg-menu > div», no del menú; su posición la fija _placeStrip
    box.appendChild(strip);
    _strip = strip;
  } else _strip = null;
}

// Varios: copiar (si alguno tiene texto), reenviar (si todos se pueden reenviar), destacar (si todos se pueden) y eliminar para mí
function _multi(box, s, list) {
  box.id = 'nexo-select-actions';
  box.className = 'nx-sel-grid';
  if (list.some(function(m) { return _copyable(m).trim() !== ''; })) box.appendChild(_btn(t('chat_copy', '⧉  Copiar'), 'mm-copy', _copy, false, 'nexo-select-copy'));
  if (list.every(_canPick)) box.appendChild(_btn(t('chat_forward', '↪  Reenviar'), 'mm-forward', _forward, false, 'nexo-select-forward'));
  if (list.every(canStar)) {
    var allOn = list.every(function(m) { return !!m.starred; });
    box.appendChild(_btn(allOn ? t('chat_unstar', '⭐  Quitar destacado') : t('chat_star', '⭐  Destacar'), 'mm-star', function() { _star(!allOn); }, false, 'nexo-select-star'));
  }
  if (!capturasBloqueadas()) box.appendChild(_btn(t('capl_title', 'Captura larga'), 'mm-capl', _capta, false, 'nexo-select-capl')); // D-18
  box.appendChild(_btn(t('chat_delete_me', '🗑  Eliminar para mí'), 'mm-del-me', _delete, true, 'nexo-select-delete'));
}

// D-18: del primero al último de los marcados, con todo lo que hay entre ellos, en una sola imagen
function _capta() {
  var s = _sel;
  if (!s) return;
  var ids = s.ids.slice(), n = document.getElementById('chat-contact-name');
  endSelect();
  var nombre = (n && n.value) || '', cid = _getCurrentContactId();
  alTocar('captura_larga', function() { return import('./captura_larga.js'); }, function(m) { if (_getCurrentContactId() === cid) m.capturaLarga(ids, nombre); });
}
// Desde «Información»: abre la selección con el último mensaje marcado y dice cómo elegir el tramo
export function startCaptura(cid) {
  var b = _bubbles().filter(function(x) { return !x.classList.contains('progress-placeholder') && x.offsetParent; }).pop();
  if (!b) { _showInfoToast(t('capl_empty', 'Aún no hay mensajes en este chat')); return; }
  startSelect(cid, b.dataset.msgId);
  if (!_bar) return;
  // dentro de la barra, bajo la cuenta: no tapa ni el nombre del chat ni los mensajes, y sigue ahí mientras se elige
  var av = document.createElement('div'); av.className = 'nx-sel-hint'; av.setAttribute('role', 'status');
  av.textContent = t('capl_hint', 'Marca el primer y el último mensaje. Sale todo lo que hay entre los dos.');
  _bar.insertBefore(av, _bar.querySelector('.nx-sel-acts'));
}

function _dropStrip() {
  var st = _strip; _strip = null;
  if (st && st.parentNode) st.remove();
}

// Las reacciones rápidas, justo arriba del mensaje marcado (o debajo si no cabe arriba); nunca encima de la barra de abajo
function _placeStrip() {
  var st = _strip;
  if (!st || !st.isConnected || !_sel) return;
  var b = _bubble(st.dataset.msgId);
  if (!b) { st.style.display = 'none'; return; }
  var r; try { r = b.getBoundingClientRect(); } catch (e) { r = { top: 0, bottom: 0, left: 0, right: 0 }; }
  var vw = (window.innerWidth || 360), w = 6 * 44 + 16;
  var hd = document.getElementById('chat-header'), minTop = 8;
  try { if (hd) minTop = Math.max(8, hd.getBoundingClientRect().bottom + 6); } catch (e) {}
  var h = 50, maxTop = (window.innerHeight || 640) - h - 6;
  try { var sr = st.getBoundingClientRect(); if (sr.height > 0) h = sr.height; if (_bar) maxTop = _bar.getBoundingClientRect().top - h - 6; } catch (e) {}
  var top = r.top - h - 6;
  if (top < minTop) top = r.bottom + 6;
  // 3555 (dueño 20-12): debajo del mensaje caía sobre las acciones de la barra; ahora se queda siempre por encima de ella
  if (top > maxTop) top = Math.max(minTop, Math.min(maxTop, r.top - h - 6));
  if (top > maxTop) top = maxTop;
  var own = b.classList.contains('own');
  var left = own ? r.right - w : r.left;
  left = Math.max(8, Math.min(vw - w - 8, left));
  st.style.display = '';
  st.style.top = Math.round(top) + 'px';
  st.style.left = Math.round(left) + 'px';
}

// Que la barra de abajo no tape el mensaje recién marcado
function _keepVisible() {
  var s = _sel, mc = _container();
  if (!s || !_bar || !mc || !s.ids.length) return;
  var b = _bubble(s.ids[s.ids.length - 1]);
  if (!b) return;
  try {
    var br = _bar.getBoundingClientRect(), r = b.getBoundingClientRect();
    if (br.top > 0 && r.bottom > br.top - 8) { mc.scrollTop += (r.bottom - br.top + 12); _placeStrip(); }
  } catch (e) {}
}

function _picked(s) {
  return Promise.all(s.ids.map(function(id) { return _findMessage(s.cid, id).catch(function() { return null; }); })).then(function(list) {
    return list.filter(Boolean).sort(function(a, b) { return (a.timestamp || 0) - (b.timestamp || 0); });
  });
}

// Los marcados, en el orden del chat (por la hora de cada uno), a la hoja «Reenviar a…»; la selección se cierra al mandarlos
function _forward() {
  var s = _sel;
  if (!s || !s.ids.length) return;
  _picked(s).then(function(list) {
    if (_sel !== s) return;
    list = list.filter(_canPick);
    if (!list.length) { _showInfoToast(t('chat_sel_cant', 'Este mensaje no se puede reenviar'), 2000); return; }
    _openForwardSheet(list, function() { if (_sel === s) endSelect(); });
  });
}

// Dueño 23-11: copia el texto de los marcados (en el orden del chat, uno por línea); las fotos, audios y archivos no tienen texto que
// copiar y se saltan (como «Copiar» de un solo mensaje). La selección se cierra al copiar.
function _copy() {
  var s = _sel;
  if (!s || !s.ids.length) return;
  _picked(s).then(function(list) {
    if (_sel !== s) return;
    var txt = list.map(_copyable).filter(function(x) { return x.trim() !== ''; });
    if (!txt.length) { _showInfoToast(t('chat_sel_nocopy', 'No hay texto que copiar'), 2000); return; }
    _copyText(txt.join('\n'));
    endSelect();
  });
}

// 28-11: destacar (o quitar el destacado de) todos los marcados, de a uno (cada uno se guarda en el vault)
function _star(on) {
  var s = _sel;
  if (!s) return;
  _picked(s).then(async function(list) {
    if (_sel !== s) return;
    endSelect();
    for (var i = 0; i < list.length; i++) { if (canStar(list[i]) && !!list[i].starred !== on) await toggleStar(s.cid, list[i]); }
  });
}

// 28-11: eliminar para mí todos los marcados (lo mismo que «Eliminar para mí» de un mensaje, uno tras otro)
function _delete() {
  var s = _sel;
  if (!s) return;
  var ids = s.ids.slice(), cid = s.cid;
  endSelect();
  ids.forEach(function(id) { _deleteForMe(cid, id); });
}

// 07-12 (CI 3237): se importa también fuera de la app (pruebas de caminos con window sin eventos): sin addEventListener no se engancha
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.__nexoEndSelect = endSelect; // el gesto atrás (chat_nav.js)
  window.addEventListener('nexo:ble:closeChat', endSelect);
  window.addEventListener('nexo:ble:openChat', endSelect);
}
