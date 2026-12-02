// chat_layout.js — 28-11 (dueño): SOLO pantalla en la vista de un chat (1-a-1 y grupo). No toca cómo se guarda ni cómo se envía.
//  1) Separadores de día entre los mensajes, centrados y en gris: «Hoy», «Ayer» y para los demás «28 de noviembre de 2026» (con la
//     hora que ya guarda cada mensaje, data-timestamp).
//  2) Burbujas juntas: TEXTOS seguidos del MISMO remitente mandados con ≤ 5 s entre uno y el siguiente se ven como UNA burbuja
//     (bloque). Cada mensaje sigue siendo su propio .message (tocar, mantener y deslizar actúan sobre la línea tocada); solo cambian
//     clases: la hora y las palomitas salen solo al final del bloque, y las palomitas con el estado MÁS atrasado del bloque. Un
//     separador de día corta el bloque; fotos, audios, archivos, respuestas citadas, reenviados, eliminados, stickers, emoji grande,
//     tarjetas de enlace y los que tienen reacciones no se juntan (render.js marca los textos que sí: data-nx-txt="1").
// Se recalcula sobre lo ya dibujado: al pintar un mensaje (render.js), al cambiar su estado y cuando entra o sale una burbuja
// (MutationObserver del contenedor). Recorre el chat una vez por tanda (microtarea), y los anchos en el siguiente fotograma.
'use strict';

import { t, getLang } from './i18n.js';

export var BLOCK_GAP_MS = 5000;      // hasta cuánto entre un mensaje y el siguiente para juntarlos
var _mo = null, _moEl = null, _queued = false, _busy = false, _wQueued = false;
var BLK = ['nx-blk', 'nx-blk-first', 'nx-blk-mid', 'nx-blk-last'];
var RANK = { failed: 0, pending: 1, queued: 1, sending: 1, sent: 2, delivered: 3, read: 4 };

function _mc() { return typeof document !== 'undefined' ? document.getElementById('messages-container') : null; }
function _pad(n) { return (n < 10 ? '0' : '') + n; }

// El día (local) de una hora: «2026-11-28»
export function dayKey(ts) { var d = new Date(+ts || 0); return d.getFullYear() + '-' + _pad(d.getMonth() + 1) + '-' + _pad(d.getDate()); }

// «Hoy», «Ayer» o «28 de noviembre de 2026» (en el idioma de la app)
export function dayLabel(ts, now) {
  var n = new Date(now || Date.now());
  var k = dayKey(ts);
  if (k === dayKey(n.getTime())) return t('chat_day_today', 'Hoy');
  if (k === dayKey(new Date(n.getFullYear(), n.getMonth(), n.getDate() - 1, 12).getTime())) return t('chat_day_yesterday', 'Ayer');
  var d = new Date(+ts || 0);
  try { return d.toLocaleDateString(getLang() || 'es', { day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) {}
  return d.getDate() + '/' + (d.getMonth() + 1) + '/' + d.getFullYear();
}

function _real(el) {
  return !!(el && el.classList && el.classList.contains('message') && !el.classList.contains('progress-placeholder') && el.dataset && el.dataset.timestamp && el.dataset.msgId);
}
// ¿Puede ir dentro de un bloque? Solo un texto (render.js) que sigue siendo texto (no se eliminó después) y sin reacciones
function _joinable(el) {
  if (!el || el.dataset.nxTxt !== '1') return false;
  return !el.querySelector('.msg-deleted, .msg-reactions, .msg-quote, .msg-forwarded, .emoji-jumbo, .msg-sticker, .nx-link-card');
}
// 29-11 (dueño): «si en esos 5 segundos yo mando uno, me contestan y mando otro, no se pueden unir: el mío va DESPUÉS de su respuesta».
// Si el otro (u otro miembro del grupo) escribió algo en ese rato, no se juntan, aunque su hora lo haya dejado dibujado antes o después
// (los relojes de dos teléfonos no coinciden al segundo): el bloque nunca tapa una respuesta.
function _otherBetween(kids, a, b) {
  var ta = parseInt(a.dataset.timestamp, 10) || 0, tb = parseInt(b.dataset.timestamp, 10) || 0;
  var lo = Math.min(ta, tb) - BLOCK_GAP_MS, hi = Math.max(ta, tb) + BLOCK_GAP_MS;
  for (var i = 0; i < kids.length; i++) {
    var k = kids[i];
    if (k === a || k === b || !_real(k)) continue;
    if (k.classList.contains('own') === a.classList.contains('own') && (k.dataset.nxFrom || '') === (a.dataset.nxFrom || '')) continue;
    var tk = parseInt(k.dataset.timestamp, 10) || 0;
    if (tk >= lo && tk <= hi) return true;
  }
  return false;
}
function _sameBlock(a, b) {
  if (a.classList.contains('own') !== b.classList.contains('own')) return false;
  if ((a.dataset.nxFrom || '') !== (b.dataset.nxFrom || '')) return false;
  var d = (parseInt(b.dataset.timestamp, 10) || 0) - (parseInt(a.dataset.timestamp, 10) || 0);
  return Math.abs(d) <= BLOCK_GAP_MS;
}

function _makeSep(dk) {
  var s = document.createElement('div');
  s.className = 'nx-day-sep';
  s.setAttribute('role', 'separator');
  s.dataset.day = dk;
  var sp = document.createElement('span');
  s.appendChild(sp);
  return s;
}

function _statusOf(el) {
  var s = el.querySelector('.msg-meta .msg-status[data-msg-id]');
  var m = s && String(s.className || '').match(/status-(pending|queued|sending|sent|delivered|read|failed)\b/);
  return { el: s, st: m ? m[1] : 'pending' };
}

// Las palomitas del bloque (en el último): las del mensaje MÁS atrasado. Fuera de un bloque no hay.
function _blockStatus(el, src) {
  var meta = el.querySelector('.msg-meta');
  var b = meta ? meta.querySelector('.nx-blk-status') : null;
  if (!src || !src.el) { if (b) b.remove(); return; }
  if (!b) {
    b = document.createElement('span');
    var real = meta.querySelector('.msg-status');
    if (real && real.nextSibling) meta.insertBefore(b, real.nextSibling); else meta.appendChild(b);
  }
  var cls = 'nx-blk-status status-' + src.st;
  if (b.className !== cls) b.className = cls;
  if (b.dataset.st !== src.st) b.dataset.st = src.st;
  var tx = src.el.textContent || '';
  if (b.textContent !== tx) b.textContent = tx;
}

// 01-12 (dueño, captura): con «Reintentar» en varias líneas del bloque, cada una sacaba su botón y el bloque se deformaba. Ahora el
// bloque lleva UNO solo, al final (como la hora y las palomitas), que reintenta TODAS las líneas atascadas; el de cada línea se oculta
// por CSS pero sigue ahí (es el que sabe reintentar su mensaje: render.js `_showRetry`).
function _blockRetry(el, rows) {
  var meta = el.querySelector('.msg-meta');
  var b = meta ? meta.querySelector('.nx-blk-retry') : null;
  if (!meta || !rows || !rows.length) { if (b) b.remove(); return; }
  if (!b) {
    b = document.createElement('button');
    b.className = 'msg-retry-blk nx-blk-retry';
    b.style.cssText = 'margin-left:8px;padding:1px 8px;font-size:12px;line-height:1.5;border-radius:10px;cursor:pointer;';
    b.textContent = t('chat_retry', '↻ Reintentar');
    b.addEventListener('pointerdown', function(e) { e.stopPropagation(); });
    b.onclick = function(e) {
      e.stopPropagation(); e.preventDefault();
      var blk = [], n = el;
      while (n && n.classList.contains('nx-blk')) { blk.unshift(n); if (n.classList.contains('nx-blk-first')) break; n = n.previousElementSibling; }
      blk.forEach(function(r) { var rb = r.querySelector('.msg-meta .msg-retry'); if (rb) rb.click(); });
    };
    meta.appendChild(b);
  }
}

function _unsize(el) {
  el.style.minWidth = '';
  el.style.removeProperty('background-size'); el.style.removeProperty('background-position'); el.style.removeProperty('--nx-blk-h');
  delete el.dataset.nxW;
}

function _paintBlock(list) {
  var n = list.length;
  var worst = null;
  if (n > 1 && list[0].classList.contains('own')) {
    list.forEach(function(el) { var s = _statusOf(el); if (!worst || (RANK[s.st] || 0) < (RANK[worst.st] || 0)) worst = s; });
  }
  list.forEach(function(el, i) {
    var pos = n < 2 ? '' : (i === 0 ? 'nx-blk-first' : (i === n - 1 ? 'nx-blk-last' : 'nx-blk-mid'));
    BLK.forEach(function(c) { var on = n > 1 && (c === 'nx-blk' || c === pos); if (el.classList.contains(c) !== on) el.classList.toggle(c, on); });
    _blockStatus(el, (n > 1 && i === n - 1) ? worst : null);
    _blockRetry(el, (n > 1 && i === n - 1) ? list.filter(function(r) { return !!r.querySelector('.msg-meta .msg-retry'); }) : null);
    if (n < 2 && el.dataset.nxW) _unsize(el);
  });
}

// El recorrido completo (también lo llama render.js antes de medir el scroll al cargar los anteriores)
export function chatLayoutNow() {
  var mc = _mc();
  if (!mc) return;
  _watch(mc);
  _busy = true;
  try {
    var kids = Array.prototype.slice.call(mc.children);
    var keep = [], blocks = [], cur = null, prev = null, prevDay = null, now = Date.now();
    for (var i = 0; i < kids.length; i++) {
      var el = kids[i];
      if (!_real(el)) continue;
      var ts = parseInt(el.dataset.timestamp, 10) || 0, dk = dayKey(ts);
      if (dk !== prevDay) {
        var sep = el.previousElementSibling;
        if (!(sep && sep.classList.contains('nx-day-sep') && sep.dataset.day === dk)) { sep = _makeSep(dk); mc.insertBefore(sep, el); }
        var lb = dayLabel(ts, now);
        if (sep.firstChild.textContent !== lb) sep.firstChild.textContent = lb;
        keep.push(sep);
        prevDay = dk; prev = null;          // el separador corta el bloque
      }
      if (prev && cur && _joinable(prev) && _joinable(el) && _sameBlock(prev, el) && !_otherBetween(kids, prev, el)) cur.push(el);
      else { cur = [el]; blocks.push(cur); }
      prev = el;
    }
    Array.prototype.slice.call(mc.children).forEach(function(c) {
      if (c.classList && c.classList.contains('nx-day-sep') && keep.indexOf(c) < 0) c.remove();
    });
    blocks.forEach(_paintBlock);
  } catch (e) {
    console.warn('[CHAT] chat_layout:', e && e.message);
  } finally {
    if (_mo) { try { _mo.takeRecords(); } catch (e) {} }
    _busy = false;
  }
  _widthsLater();
}

// Una tanda de cambios = un recorrido (en la microtarea siguiente)
export function chatLayoutSchedule() {
  if (_queued) return;
  _queued = true;
  Promise.resolve().then(function() { _queued = false; chatLayoutNow(); });
}

function _watch(mc) {
  if (_moEl === mc || typeof MutationObserver === 'undefined') return;
  if (_mo) { try { _mo.disconnect(); } catch (e) {} }
  _moEl = mc;
  _mo = new MutationObserver(function() { if (!_busy) chatLayoutSchedule(); });
  _mo.observe(mc, { childList: true });
}

// Que las líneas de un bloque midan lo mismo (se ven como una sola burbuja): el ancho de la más ancha. Lecturas y escrituras
// separadas (una sola maquetación). Sin maquetación (pruebas en jsdom, ancho 0) no se toca nada.
function _widthsLater() {
  if (_wQueued) return;
  _wQueued = true;
  var run = function() {
    _wQueued = false;
    var mc = _mc();
    if (!mc) return;
    var firsts = mc.querySelectorAll('.message.nx-blk-first');
    if (!firsts.length) return;
    var groups = [];
    Array.prototype.forEach.call(firsts, function(f) {
      var g = [f], n = f.nextElementSibling;
      while (n && n.classList.contains('nx-blk') && !n.classList.contains('nx-blk-first')) { g.push(n); if (n.classList.contains('nx-blk-last')) break; n = n.nextElementSibling; }
      groups.push(g);
    });
    groups.forEach(function(g) { g.forEach(function(el) { el.style.minWidth = ''; }); });
    var ws = groups.map(function(g) { return Math.max.apply(null, g.map(function(el) { return el.offsetWidth || 0; })); });
    groups.forEach(function(g, i) {
      if (!(ws[i] > 0)) return;
      g.forEach(function(el) { el.style.minWidth = ws[i] + 'px'; el.dataset.nxW = '1'; });
    });
    // El degradado de la burbuja propia, continuo de la primera línea a la última (si no, cada línea empezaría su degradado)
    var geo = groups.map(function(g, i) {
      if (!(ws[i] > 0)) return null;
      var top0 = g[0].offsetTop, last = g[g.length - 1];
      return { h: last.offsetTop + last.offsetHeight - top0, tops: g.map(function(el) { return el.offsetTop - top0; }) };
    });
    groups.forEach(function(g, i) {
      var q = geo[i];
      if (!q || !(q.h > 0)) return;
      // 02-12: alto del bloque para su ÚNICA superficie de cristal (recibidos: el ::before de la primera línea, chat_tools.css)
      g.forEach(function(el, j) { if (j) el.style.removeProperty('--nx-blk-h'); else el.style.setProperty('--nx-blk-h', q.h + 'px'); });
      g.forEach(function(el, j) {
        el.style.setProperty('background-size', ws[i] + 'px ' + q.h + 'px', 'important');
        el.style.setProperty('background-position', '0 ' + (-q.tops[j]) + 'px', 'important');
      });
    });
  };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run); else setTimeout(run, 16);
}

if (typeof window !== 'undefined') {
  window.__nexoChatLayout = chatLayoutNow; // gancho de pruebas (tests/sim/chatvista.js)
  window.addEventListener('resize', function() { _widthsLater(); });
}
