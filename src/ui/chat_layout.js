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
import { blockEnvio } from './envio_estado.js';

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
// F-191: `hs` son los mensajes a la vista ordenados por hora (_porHora): solo se miran los de ese rato, no todos por cada pareja.
function _porHora(kids) {
  return kids.filter(_real).map(function(k) { return { k: k, t: parseInt(k.dataset.timestamp, 10) || 0, own: k.classList.contains('own'), de: k.dataset.nxFrom || '' }; }).sort(function(x, y) { return x.t - y.t; });
}
function _otherBetween(hs, a, b) {
  var ta = parseInt(a.dataset.timestamp, 10) || 0, tb = parseInt(b.dataset.timestamp, 10) || 0;
  var lo = Math.min(ta, tb) - BLOCK_GAP_MS, hi = Math.max(ta, tb) + BLOCK_GAP_MS;
  var own = a.classList.contains('own'), de = a.dataset.nxFrom || '', x = 0, y = hs.length;
  while (x < y) { var m = (x + y) >> 1; if (hs[m].t < lo) x = m + 1; else y = m; }
  for (; x < hs.length && hs[x].t <= hi; x++) {
    var h = hs[x];
    if (h.k !== a && h.k !== b && (h.own !== own || h.de !== de)) return true;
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

// SEG-F (dueño 22-12): lo del historial de un grupo que no se pudo comprobar va entre dos avisos centrados, uno por serie (no uno por mensaje):
// delante del primero sin verificar y delante del primero verificado que le sigue. Se decide aquí, sobre lo dibujado, para que ningún
// mensaje quede fuera de su serie al cargar los anteriores, llegar uno tarde o borrarse otro.
function _makeVer(unv) {
  var s = document.createElement('div');
  s.className = 'nx-ver-sep';
  s.setAttribute('role', 'separator');
  s.dataset.unv = unv ? '1' : '0';
  var sp = document.createElement('span');
  sp.textContent = unv ? t('grp_hist_unv', 'Estos mensajes están sin verificar') : t('grp_hist_ver', 'Desde aquí, mensajes verificados');
  s.appendChild(sp);
  return s;
}
/** Buscando en el chat: solo el aviso que hace falta para los resultados a la vista (ninguno suelto; ningún resultado sin el suyo). */
export function chatVerBusca() {
  var mc = _mc(); if (!mc) return;
  var pend = null, visto = '0';
  Array.prototype.forEach.call(mc.children, function(c) {
    if (_isVer(c)) { c.classList.add('nx-ver-off'); pend = c; return; }
    if (!_real(c) || c.classList.contains('msg-search-hidden') || !pend) return;
    if (pend.dataset.unv !== visto) { pend.classList.remove('nx-ver-off'); visto = pend.dataset.unv; }
    pend = null;
  });
}
function _isVer(e) { return !!(e && e.classList && e.classList.contains('nx-ver-sep')); }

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

// 01-12 (dueño, captura) → 07-12: en un bloque, UN solo envio al final (como la hora y las palomitas) en vez del de cada línea
// atascada; tocarlo explica y su «Intentar ya» reintenta TODAS las líneas atascadas (envio_estado.js).
function _blockEnvio(el, rows) { blockEnvio(el, rows); }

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
    _blockEnvio(el, (n > 1 && i === n - 1) ? list.filter(function(r) { return r.classList.contains('nx-stuck'); }) : null);
    if (n < 2 && el.dataset.nxW) _unsize(el);
  });
}

// El recorrido completo (también lo llama render.js antes de medir el scroll al cargar los anteriores)
export function chatLayoutNow() {
  try { window.__nxLayoutRuns = (window.__nxLayoutRuns || 0) + 1; } catch (e) {} // contador solo para pruebas (cuántos recorridos hizo un salto)
  var mc = _mc();
  if (!mc) return;
  _watch(mc);
  _busy = true;
  try {
    var kids = Array.prototype.slice.call(mc.children), hs = _porHora(kids);
    var keep = [], blocks = [], cur = null, prev = null, prevDay = null, prevUnv = false, now = Date.now();
    for (var i = 0; i < kids.length; i++) {
      var el = kids[i];
      if (!_real(el)) continue;
      var ts = parseInt(el.dataset.timestamp, 10) || 0, dk = dayKey(ts);
      var unv = el.dataset.nxUnv === '?' ? prevUnv : el.dataset.nxUnv === '1', ver = null; // «?»: no se sabe; sigue como iba, sin aviso propio
      if (unv !== prevUnv) {
        ver = el.previousElementSibling;
        if (!(_isVer(ver) && ver.dataset.unv === (unv ? '1' : '0'))) { ver = _makeVer(unv); mc.insertBefore(ver, el); }
        keep.push(ver);
        prevUnv = unv; prev = null;         // y corta el bloque
      }
      if (dk !== prevDay) {
        var antes = ver || el, sep = antes.previousElementSibling;   // el día, encima del aviso
        if (!(sep && sep.classList.contains('nx-day-sep') && sep.dataset.day === dk)) { sep = _makeSep(dk); mc.insertBefore(sep, antes); }
        var lb = dayLabel(ts, now);
        if (sep.firstChild.textContent !== lb) sep.firstChild.textContent = lb;
        keep.push(sep);
        prevDay = dk; prev = null;          // el separador corta el bloque
      }
      if (prev && cur && _joinable(prev) && _joinable(el) && _sameBlock(prev, el) && !_otherBetween(hs, prev, el)) cur.push(el);
      else { cur = [el]; blocks.push(cur); }
      prev = el;
    }
    Array.prototype.slice.call(mc.children).forEach(function(c) {
      if (c.classList && (c.classList.contains('nx-day-sep') || _isVer(c)) && keep.indexOf(c) < 0) c.remove();
    });
    blocks.forEach(_paintBlock);
    chatVerBusca();
  } catch (e) {
    console.warn('[CHAT] chat_layout:', e && e.message);
  } finally {
    if (_mo) { try { _mo.takeRecords(); } catch (e) {} }
    _busy = false;
  }
  _widthsLater();
}

// Una tanda de cambios = un recorrido (en la microtarea siguiente)
// L6 F30 (16-12): un salto a un mensaje viejo pinta por tandas cediendo el hilo; entre tandas NO se recorre el chat (era el motivo de que
// tanda a tanda tardara minutos): se retiene el recorrido y se hace UNO al soltar.
var _hold = false;
export function chatLayoutHold(on) { _hold = !!on; if (!on) chatLayoutNow(); }
export function chatLayoutSchedule() {
  if (_hold || _queued) return;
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
    // F-191: solo los bloques que cambiaron (sus líneas, su contenido, la letra o el ancho del chat); con cada mensaje se quitaba y ponía el ancho a todos
    var cw = mc.clientWidth, letra = ''; try { letra = getComputedStyle(firsts[0].querySelector('.msg-content, .message-content, .msg-text') || firsts[0]).fontSize; } catch (e) {}
    var como = function(g) { return cw + '|' + letra + g.map(function(el) { return '|' + el.className.replace(/ ?(is-pressed|nx-pressable)/g, '') + '|' + el.innerHTML; }).join(''); };
    groups = groups.filter(function(g) { return g[0]._nxComo !== como(g) || !g.every(function(el) { return el.dataset.nxW; }); });
    if (!groups.length) return;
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
      g[0]._nxComo = como(g);
    });
  };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run); else setTimeout(run, 16);
}

if (typeof window !== 'undefined') {
  window.__nexoChatLayout = chatLayoutNow; // gancho de pruebas (tests/sim/chatvista.js)
  window.addEventListener('resize', function() { _widthsLater(); });
}
