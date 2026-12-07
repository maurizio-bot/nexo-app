// pulpito_envio.js — dueño 07-12: sin botón «↻ Reintentar». Un mensaje/archivo propio que no sale:
//  1) ENVÍO AUTOMÁTICO: la app lo reintenta sola con esperas crecientes (30 s, 1 min, 2, 5, 15 y luego cada 15 min hasta 24 h), además
//     de lo que ya hace al volver un camino (net_link → _netOnline, reconexión del contacto). Cada intento hace lo que hacía el botón
//     (quita los frenos attMiss/_resumeFail, calForzar, reenvío de pendientes y reanudación de transferencias) SALVO el freno de bucle de
//     arranque de archivos grandes (3004, vaultBigSendEnd): ese protege a la app y solo lo quita «Intentar ya» (lo decide el usuario).
//  2) PULPITO: mientras está atascado (pendiente/en cola/enviando pasados ~30 s, o fallido recuperable) en el sitio de las palomitas se ve
//     un pulpito girando del mismo alto que ✓✓ (solo se anima en pantalla y queda quieto con «reducir movimiento»). Sale → ✓, llega → ✓✓.
//  3) Tocarlo: una línea que explica y «Intentar ya» (lo mismo que el botón de antes, con el freno 3004 incluido).
//  4) IMPOSIBLE (el archivo ya no se puede leer tras los reintentos, o 24 h sin salir): el mismo pulpito, QUIETO y con los ojos como dos
//     ✕ blancos (dueño 07-12); tocarlo explica («No se pudo: el archivo ya no está…») y deja «Intentar ya».
// En grupos solo se ve (no cambia cómo se envía a un grupo): ni reintento automático ni «Intentar ya».
// El tiempo se puede acortar en pruebas con window.NEXO_RETRY_MS (lo que serían 30 s; todo lo demás, a escala) y NEXO_RETRY_MAX_MS.
'use strict';

import { t } from './i18n.js';
import { isGroupId } from './groups.js';
import { vaultLoadMessages, vaultPatchMessage } from '../vault/vault_manager.js';

var STEPS = [30000, 60000, 120000, 300000, 900000];   // la última se repite (cada 15 min)
var DAY = 86400000, MISS_DEAD = 3;
var OK = { sent: 1, delivered: 1, read: 1 };
var _jobs = new Map();          // msgId → { cid, t0, step, timer, miss, dead }
var _layout = function() {};
var _io = null, _gid = 0;

export function setPulpitoLayout(fn) { if (typeof fn === 'function') _layout = fn; }

function _scale() { var v = (typeof window !== 'undefined' && window.NEXO_RETRY_MS) | 0; return v > 0 ? v / 30000 : 1; }
export function stuckMs() { return Math.round(30000 * _scale()); }
function _maxMs() { var m = (typeof window !== 'undefined' && window.NEXO_RETRY_MAX_MS) | 0; return m > 0 ? m : Math.round(DAY * _scale()); }
function _divOf(msgId) { try { return document.querySelector('.message[data-msg-id="' + String(msgId).replace(/"/g, '') + '"]'); } catch (e) { return null; } }
function _domStatus(div) {
  var s = div && div.querySelector('.msg-status[data-msg-id]');
  var m = s && String(s.className || '').match(/status-(pending|queued|sending|sent|delivered|read|failed)\b/);
  return m ? m[1] : null;
}

// ---------- el dibujo: el pulpo del logo / pull_pulpo.js simplificado para ~8 px, en su POSICIÓN NORMAL (cabeza grande con su copete y
// cinco tentáculos en reposo, rizados abajo; nunca estirados). Solo dos estados (dueño 07-12): da vueltas entero (enviando, aún no puede)
// o queda quieto con los ojos como dos ✕ blancos (no se pudo). Los ✕ ocupan casi toda la cara para que se lean a ese tamaño.
var HR = 8.6, HY = -2.8, EX = 4, EY = -2.2, XK = 2.9;
function _tents() {
  var d = '';
  [-5.6, -2.8, 0, 2.8, 5.6].forEach(function(x) {
    var dx = 2.2 * (x < 0 ? -1 : 1);
    d += 'M' + x + ' 2 Q' + (x + dx * 0.2).toFixed(2) + ' 7.5 ' + (x + dx).toFixed(2) + ' 9.2 Q' + (x + dx * 1.9).toFixed(2) + ' 10.4 ' + (x + dx * 1.6).toFixed(2) + ' 7.6 ';
  });
  return d;
}
function _x(cx) { return 'M' + (cx - XK) + ' ' + (EY - XK) + ' L' + (cx + XK) + ' ' + (EY + XK) + ' M' + (cx + XK) + ' ' + (EY - XK) + ' L' + (cx - XK) + ' ' + (EY + XK); }
export function pulpitoSvg(dead) {
  var g = 'nxpu' + (++_gid), d = _tents(), xx = _x(-EX) + ' ' + _x(EX);
  var eyes = dead ? '<path d="' + xx + '" stroke="#0b0f24" stroke-width="2.9" stroke-linecap="round" fill="none"/><path class="nx-pulp-xx" d="' + xx + '" stroke="#fff" stroke-width="2" stroke-linecap="round" fill="none"/>'
    : '<circle cx="' + (-EX + 0.6) + '" cy="' + EY + '" r="2.1" fill="#0b0f24"/><circle cx="' + (EX - 0.6) + '" cy="' + EY + '" r="2.1" fill="#0b0f24"/>';
  return '<svg class="nx-pulp-svg' + (dead ? ' nx-pulp-svg-dead' : '') + '" viewBox="-12 -12 24 24" aria-hidden="true">' +
    '<defs><linearGradient id="' + g + '" gradientUnits="userSpaceOnUse" x1="-4" y1="-11" x2="4" y2="11"><stop offset="0" stop-color="#4cc6ff"/><stop offset="1" stop-color="#6a4cff"/></linearGradient></defs>' +
    '<g fill="none" stroke-linecap="round"><path d="' + d + '" stroke="#fff" stroke-opacity="0.9" stroke-width="4.2"/><path d="' + d + '" stroke="url(#' + g + ')" stroke-width="2.8"/></g>' +
    '<path d="M0 ' + (HY - HR) + ' A' + HR + ' ' + HR + ' 0 1 1 ' + (-HR) + ' ' + HY + ' Q' + (-HR) + ' ' + (HY - HR * 0.7).toFixed(2) + ' ' + (-HR * 0.62).toFixed(2) + ' ' + (HY - HR * 1.2).toFixed(2) +
      ' Q' + (-HR * 0.3).toFixed(2) + ' ' + (HY - HR * 1.08).toFixed(2) + ' 0 ' + (HY - HR) + 'Z" fill="url(#' + g + ')" stroke="#fff" stroke-opacity="0.9" stroke-width="1"/>' +
    eyes + '</svg>';
}

function _observe(el) {
  if (typeof IntersectionObserver === 'undefined') { el.classList.add('nx-pulp-on'); return; }
  if (!_io) _io = new IntersectionObserver(function(es) { es.forEach(function(e) { e.target.classList.toggle('nx-pulp-on', e.isIntersecting); }); });
  _io.observe(el);
}
function _unobserve(el) { try { if (_io && el) _io.unobserve(el); } catch (e) {} }

// El pulpito (span tocable) que va donde las palomitas
export function makePulpito(cls, onTap, dead) {
  var b = document.createElement('span');
  b.className = cls;
  b.setAttribute('role', 'button');
  b.setAttribute('tabindex', '0');
  b.setAttribute('aria-label', dead ? t('pulp_dead_aria', 'No se pudo enviar; toca para ver') : t('pulp_aria', 'Enviando; toca para ver'));
  b.innerHTML = pulpitoSvg(dead);
  b.addEventListener('pointerdown', function(e) { e.stopPropagation(); });
  b.addEventListener('click', function(e) { e.stopPropagation(); e.preventDefault(); onTap(); });
  _observe(b);
  return b;
}

function _name(cid) {
  if (isGroupId(cid)) return '';
  try { var n = document.getElementById('chat-contact-name'); if (n && n.value) return n.value; } catch (e) {}
  return t('the_contact', 'el contacto');
}
export function waitText(cid) {
  return isGroupId(cid) ? t('pulp_wait_grp', 'Esperando a que los del grupo estén cerca o tengan internet; se intenta solo')
    : t('pulp_wait', 'Esperando a que {name} esté cerca o tenga internet; se intenta solo').replace('{name}', _name(cid));
}

// La línea que explica, bajo la burbuja (tocar otra vez la quita). retry = null: sin «Intentar ya» (grupos)
export function toggleInfo(div, text, retry, cls) {
  var old = div.querySelector(':scope > .nx-pulp-info');
  if (old) { old.remove(); return; }
  var box = document.createElement('div');
  box.className = 'nx-pulp-info' + (cls ? ' ' + cls : '');
  var sp = document.createElement('span'); sp.textContent = text; box.appendChild(sp);
  if (retry) box.appendChild(_nowBtn(function() { box.remove(); retry(); }));
  box.addEventListener('pointerdown', function(e) { e.stopPropagation(); });
  box.addEventListener('click', function(e) { e.stopPropagation(); });
  div.appendChild(box);
}
function _nowBtn(fn) {
  var b = document.createElement('button');
  b.className = 'nx-pulp-now';
  b.textContent = t('pulp_now', 'Intentar ya');
  b.addEventListener('pointerdown', function(e) { e.stopPropagation(); });
  b.onclick = function(e) { e.stopPropagation(); e.preventDefault(); fn(); };
  return b;
}

// ---------- pantalla ----------
function _clearVisual(div) {
  if (!div) return;
  if (div._nxVisT) { clearTimeout(div._nxVisT); div._nxVisT = null; }
  var had = div.classList.contains('nx-stuck');
  div._nxStuck = false;
  div.classList.remove('nx-stuck', 'nx-pulp-dead');
  Array.prototype.forEach.call(div.querySelectorAll('.nx-pulpito, :scope > .nx-pulp-info'), function(n) { _unobserve(n); n.remove(); });
  if (had) _layout();
}

// why = '' (atascado: pulpito girando) | 'file' | '24h' (no se pudo: el mismo pulpito, quieto, con los ojos ✕)
function _paintStuck(div, cid, msgId, why) {
  var dead = !!why;
  div._nxWhy = why || '';
  div._nxStuck = true;
  div._nxCid = cid;
  div.classList.add('nx-stuck');
  div.classList.toggle('nx-pulp-dead', dead);
  var meta = div.querySelector('.msg-meta');
  var b = meta && meta.querySelector('.nx-pulpito');
  if (b && b.classList.contains('nx-pulpito-dead') !== dead) {   // de girando a quieto con ✕ (o al revés): se rehace
    _unobserve(b); b.remove(); b = null;
    var oi = div.querySelector(':scope > .nx-pulp-info'); if (oi) oi.remove();
  }
  if (meta && !b) {
    var retry = isGroupId(cid) ? null : function() { retryNow(cid, msgId); };
    b = makePulpito('nx-pulpito' + (dead ? ' nx-pulpito-dead' : ''), function() {
      if (dead) toggleInfo(div, why === 'file' ? t('pulp_fail_file', 'No se pudo: el archivo ya no está en el teléfono') : t('pulp_fail_24h', 'No se pudo enviar en 24 horas'), retry, 'nx-pulp-fail');
      else toggleInfo(div, waitText(cid), retry);
    }, dead);
    var st = meta.querySelector('.msg-status');
    if (st && st.nextSibling) meta.insertBefore(b, st.nextSibling); else meta.appendChild(b);
  }
  div._nxRetryNow = isGroupId(cid) ? null : function() { retryNow(cid, msgId); };
  _layout();
}

function _paintDead(div, cid, msgId, why) { _paintStuck(div, cid, msgId, why); }

// Lo llama render.js al dibujar un mensaje propio y en cada cambio de su estado (lo que antes armaba «Reintentar»)
export function armPulpito(div, cid, msgId, status) {
  if (!div || !cid || !msgId) return;
  if (div.classList.contains('nx-rej')) { _clearVisual(div); _stop(msgId); return; }   // «No se entregó» (grupo de administradores): no saldría
  if (OK[status]) { _clearVisual(div); _stop(msgId); return; }
  var job = _jobs.get(msgId);
  if (job && job.dead) { _paintDead(div, cid, msgId, job.dead); return; }
  var moving = div._nxProgAt && Date.now() - div._nxProgAt < stuckMs();
  if (div._nxStuck || (job && !moving)) { _paintStuck(div, cid, msgId); return; }
  if (status === 'failed') { _stick(div, cid, msgId); return; }
  if (!div._nxVisT) {
    div._nxVisT = setTimeout(function() {
      div._nxVisT = null;
      var now = _domStatus(div);
      if (now && !OK[now] && !div.classList.contains('nx-rej')) {
        if (div._nxProgAt && Date.now() - div._nxProgAt < stuckMs()) armPulpito(div, cid, msgId, now);
        else _stick(div, cid, msgId);
      }
    }, stuckMs());
  }
}

// Un archivo que avanza (porcentaje) no está atascado: se ve su porcentaje; si deja de avanzar ~30 s, vuelve el pulpito
export function pulpitoProgress(msgId) {
  var div = _divOf(msgId);
  if (!div || !div.classList.contains('own')) return;
  div._nxProgAt = Date.now();
  if (div._nxStuck && !div.classList.contains('nx-pulp-dead')) {
    _clearVisual(div);
    var cid = (_jobs.get(msgId) || {}).cid;
    if (cid) armPulpito(div, cid, msgId, _domStatus(div) || 'sending');
  }
}

function _stick(div, cid, msgId) {
  _paintStuck(div, cid, msgId);
  if (!isGroupId(cid) && !_jobs.has(msgId)) _start(cid, msgId);
}

// ---------- el reintento automático (no depende de la pantalla: sigue aunque se salga del chat) ----------
function _start(cid, msgId) {
  var job = { cid: cid, t0: Date.now(), step: 0, timer: null, miss: 0, gone: 0, dead: null };
  _jobs.set(msgId, job);
  _next(msgId, job);
}
function _stop(msgId) {
  var job = _jobs.get(msgId);
  if (job && job.timer) clearTimeout(job.timer);
  _jobs.delete(msgId);
}
function _next(msgId, job) {
  if (job.timer) clearTimeout(job.timer);
  var wait = Math.round(STEPS[Math.min(job.step, STEPS.length - 1)] * _scale()), left = job.t0 + _maxMs() - Date.now();
  if (left <= wait) { job.timer = setTimeout(function() { _check(msgId, job, true); }, Math.max(0, left)); return; }
  job.timer = setTimeout(function() { _check(msgId, job, false); }, wait);
}
function _check(msgId, job, last) {
  job.timer = null;
  if (_jobs.get(msgId) !== job) return;
  Promise.resolve(vaultLoadMessages(job.cid)).catch(function() { return []; }).then(function(list) {
    if (_jobs.get(msgId) !== job) return;
    var m = (list || []).find(function(x) { return x && (x.msgId || x.messageId || x.id) === msgId; });
    if (m && OK[m.status]) { _stop(msgId); return; }            // ya salió (la pantalla lo pinta con su estado)
    if (!m && ++job.gone >= 3) { _stop(msgId); return; }       // se borró (tres veces sin encontrarlo: no es que aún no se guardara)
    if (m) job.gone = 0;
    if (m && m.attMissing === true && ++job.miss >= MISS_DEAD) { _die(msgId, job, 'file'); return; }
    if (last) { _die(msgId, job, '24h'); return; }
    console.log('[PULPITO] ' + msgId + ': reintento automático ' + (job.step + 1)); // i18n-ok: registro
    _send(job.cid, msgId, false);
    job.step++;
    _next(msgId, job);
  });
}
function _die(msgId, job, why) {
  job.dead = why;
  if (job.timer) { clearTimeout(job.timer); job.timer = null; }
  console.log('[PULPITO] ' + msgId + ': no salió (' + why + '); pulpito quieto con ojos ✕ («Intentar ya» al tocarlo)'); // i18n-ok: registro
  var div = _divOf(msgId);
  if (div) _paintDead(div, job.cid, msgId, why);
}

// Lo que hacía «Reintentar». manual = el usuario tocó «Intentar ya»: también quita el freno 3004 y empieza de nuevo la cuenta
function _send(cid, msgId, manual) {
  var bi = window.bleInterface;
  var cleared = Promise.resolve();
  if (manual) {
    // 3004: «Intentar ya» borra la cuenta del freno de bucle de arranque de este mensaje (el usuario decide volver a probar)
    if (typeof window.vaultBigSendEnd === 'function') cleared = window.vaultBigSendEnd(msgId).catch(function() {});
    if (bi && bi._bigBlockedNoted) bi._bigBlockedNoted.delete(msgId);
  }
  try { if (bi && bi.net && typeof bi.net.calForzar === 'function') bi.net.calForzar(cid, msgId); } catch (e) {} // fase 1b: manda sobre el calendario de internet
  if (bi && bi._attMiss) delete bi._attMiss[msgId];   // 3038: un adjunto marcado «no se pudo leer» vuelve a probarse
  if (bi && bi.ackSystem && bi.ackSystem._resumeFail) bi.ackSystem._resumeFail.delete(msgId);
  // Automático: la cuenta de lecturas fallidas (attMissN/T0) se queda, así un archivo que ya no está se reconoce al primer intento y no
  // se relee del disco una y otra vez (3038); a mano se borra todo (el usuario decide)
  var patch = manual ? { attMissing: false, attMissN: 0, attMissT0: 0 } : { attMissing: false };
  cleared = cleared.then(function() { return vaultPatchMessage(cid, msgId, patch); }).catch(function() {});
  cleared.then(function() {
    try { if (bi && typeof bi._resendPendingMessages === 'function') bi._resendPendingMessages(cid); } catch (e) {}
    try { if (bi && bi.ackSystem && typeof bi.ackSystem.resumeOutgoingTransfers === 'function') bi.ackSystem.resumeOutgoingTransfers(); } catch (e) {}
  });
}

export function retryNow(cid, msgId) {
  if (!cid || !msgId || isGroupId(cid)) return;
  _stop(msgId);
  var div = _divOf(msgId);
  if (div) { _clearVisual(div); div._nxProgAt = 0; }
  try { if (typeof window.NEXO_updateMessageStatus === 'function') window.NEXO_updateMessageStatus(msgId, 'sending'); } catch (e) {}
  _send(cid, msgId, true);
  if (div) _stick(div, cid, msgId);   // sigue el pulpito (y la cuenta automática desde cero) hasta que salga
  else _start(cid, msgId);
}

// ---------- bloque de burbujas juntas (chat_layout.js): un solo pulpito al final ----------
export function blockPulpito(el, rows) {
  var meta = el.querySelector('.msg-meta');
  var b = meta ? meta.querySelector('.nx-blk-pulp') : null;
  var on = !!(meta && rows && rows.length);
  if (el.classList.contains('nx-blk-stuck') !== on) el.classList.toggle('nx-blk-stuck', on);
  if (!on) {
    if (b) { _unobserve(b); b.remove(); }
    var inf = el.querySelector(':scope > .nx-pulp-info.nx-blk-info'); if (inf) inf.remove();
    return;
  }
  el._nxBlkRows = rows;
  // Quieto con ojos ✕ solo si TODAS las líneas atascadas ya no se pudieron; si alguna sigue intentándose, gira
  var dead = rows.every(function(r) { return r.classList.contains('nx-pulp-dead'); });
  if (b && b.classList.contains('nx-pulpito-dead') !== dead) { _unobserve(b); b.remove(); b = null; var oi = el.querySelector(':scope > .nx-pulp-info'); if (oi) oi.remove(); }
  if (!b) {
    b = makePulpito('nx-blk-pulp' + (dead ? ' nx-pulpito-dead' : ''), function() {
      var all = el._nxBlkRows || [];
      var rs = all.filter(function(r) { return typeof r._nxRetryNow === 'function'; });
      var r0 = all[0] || {}, cid = r0._nxCid || '';
      var tx = !dead ? waitText(cid) : r0._nxWhy === 'file' ? t('pulp_fail_file', 'No se pudo: el archivo ya no está en el teléfono') : t('pulp_fail_24h', 'No se pudo enviar en 24 horas');
      toggleInfo(el, tx, rs.length ? function() { rs.forEach(function(r) { r._nxRetryNow(); }); } : null, dead ? 'nx-pulp-fail nx-blk-info' : 'nx-blk-info');
    }, dead);
    var st = meta.querySelector('.nx-blk-status');
    if (st && st.nextSibling) meta.insertBefore(b, st.nextSibling); else meta.appendChild(b);
  }
}

if (typeof window !== 'undefined') window.__nexoPulpito = { jobs: _jobs, retryNow: retryNow }; // gancho de pruebas
