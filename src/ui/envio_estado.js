// envio_estado.js — dueño 07-12: sin botón «↻ Reintentar». Un mensaje/archivo propio que no sale:
//  1) ENVÍO AUTOMÁTICO: la app lo reintenta sola con esperas crecientes (30 s, 1 min, 2, 5, 15 y luego cada 15 min hasta 3 días, un archivo 24 h), además
//     de lo que ya hace al volver un camino (net_link → _netOnline, reconexión del contacto). Cada intento hace lo que hacía el botón
//     (quita los frenos attMiss/_resumeFail, calForzar, reenvío de pendientes y reanudación de transferencias) SALVO el freno de bucle de
//     arranque de archivos grandes (3004, vaultBigSendEnd): ese protege a la app y solo lo quita «Intentar ya» (lo decide el usuario).
//  2) CÍRCULO: mientras se manda (pendiente/en cola/enviando) en el sitio de las palomitas da vueltas un círculo del alto de ✓✓ (solo se
//     anima en pantalla y queda quieto con «reducir movimiento»); pasados ~30 s se puede tocar. Sale → ✓, llega → ✓✓.
//  3) Tocarlo: una línea que explica y «Intentar ya» (lo mismo que el botón de antes, con el freno 3004 incluido).
//  4) IMPOSIBLE (el archivo ya no se puede leer tras los reintentos, o su plazo sin salir): una ✕ quieta (dueño 07-12); tocarla explica
//     («No se pudo: el archivo ya no está…») y deja «Intentar ya».
// En grupos solo se ve (no cambia cómo se envía a un grupo): ni reintento automático ni «Intentar ya».
// El tiempo se puede acortar en pruebas con window.NEXO_RETRY_MS (lo que serían 30 s; todo lo demás, a escala) y NEXO_RETRY_MAX_MS.
'use strict';

import { porSat } from '../net/satelite.js'; import { t } from './i18n.js';
import { idTs, plazoDe, sinAcuseVencido, VENCE_MS, VENCE_ARCHIVO_MS } from '../core/late_ts.js'; // F-11c, F-80b
import { isGroupId } from './groups.js';
import { vaultLoadMessages, vaultPatchMessage } from '../vault/vault_manager.js';

var STEPS = [30000, 60000, 120000, 300000, 900000];   // la última se repite (cada 15 min)
var MISS_DEAD = 3;
var OK = { sent: 1, delivered: 1, read: 1 };
var _jobs = new Map();          // msgId → { cid, t0, step, timer, miss, dead }
var _layout = function() {};
var _io = null, _gid = 0;

export function setEnvioLayout(fn) { if (typeof fn === 'function') _layout = fn; }

function _scale() { var v = (typeof window !== 'undefined' && window.NEXO_RETRY_MS) | 0; return v > 0 ? v / 30000 : 1; }
export function stuckMs() { return Math.round(30000 * _scale()); }
// F-80b (regla 6): 3 días un texto, 24 h un archivo (el plazo de m; sin m, el más corto de los dos: al mirarlo se sabe cuál es)
function _maxMs(m) { var x = (typeof window !== 'undefined' && window.NEXO_RETRY_MAX_MS) | 0; return x > 0 ? x : Math.round((m ? plazoDe(m) : VENCE_ARCHIVO_MS) * _scale()); }
function _divOf(msgId) { try { return document.querySelector('.message[data-msg-id="' + String(msgId).replace(/"/g, '') + '"]'); } catch (e) { return null; } }
function _domStatus(div) {
  var s = div && div.querySelector('.msg-status[data-msg-id]');
  var m = s && String(s.className || '').match(/status-(pending|queued|sending|sent|delivered|read|failed)\b/);
  return m ? m[1] : null;
}

// ---------- el dibujo (dueño 07-12, decisión final: «deja las palomitas y el círculo dando vueltas en cargar y si no carga una ✕»): las
// ✓ / ✓✓ no cambian; mientras se está mandando, un CÍRCULO que da vueltas (el mismo que pone styles/envio_estado.css en las palomitas de lo
// pendiente); si no se pudo, una ✕ quieta. (Nada de pulpo: descartado por el dueño.)
export function envioSvg(dead) {
  if (dead) return '<svg class="nx-env-svg nx-env-svg-dead" viewBox="-12 -12 24 24" aria-hidden="true">' +
    '<path class="nx-env-xx" d="M-7 -7 L7 7 M7 -7 L-7 7" stroke="#ff6b6b" stroke-width="4" stroke-linecap="round" fill="none"/></svg>';
  return '<svg class="nx-env-svg" viewBox="-12 -12 24 24" aria-hidden="true">' +
    '<circle r="8.5" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-dasharray="40 14"/></svg>';
}

function _observe(el) {
  if (typeof IntersectionObserver === 'undefined') { el.classList.add('nx-env-on'); return; }
  if (!_io) _io = new IntersectionObserver(function(es) { es.forEach(function(e) { e.target.classList.toggle('nx-env-on', e.isIntersecting); }); });
  _io.observe(el);
}
// F-191: todos los círculos a la vez en el mismo paso; si cada uno lleva el suyo, los pasos se suman y la pantalla vuelve a componerse sin parar
if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('animationstart', function(e) {
  if (e.animationName !== 'nxEnvGira' || !e.target || !e.target.getAnimations) return;
  try { e.target.getAnimations().forEach(function(a) { if (a.animationName === 'nxEnvGira') a.startTime = 0; }); } catch (x) {}
});
function _unobserve(el) { try { if (_io && el) _io.unobserve(el); } catch (e) {} }

// El envio (span tocable) que va donde las palomitas
export function makeEnvio(cls, onTap, dead) {
  var b = document.createElement('span');
  b.className = cls;
  b.setAttribute('role', 'button');
  b.setAttribute('tabindex', '0');
  b.setAttribute('aria-label', dead ? t('envio_dead_aria', 'No se pudo enviar; toca para ver') : t('envio_aria', 'Enviando; toca para ver'));
  b.innerHTML = envioSvg(dead);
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
// 13-12 (archivos grandes por relés; APROBACIONES 10:43 «la fila dice por qué espera, no ⏳ mudo»): el motivo propio de ESE envío, si lo
// hay (ble_ack_files.js lo apunta en window.NEXO_esperaPor: fileId → { motivo })
// F-39: un adjunto mío por satélite. (El chico sale en segundos: si sigue girando, espera)
function _pesaSat(msgId) { if (!porSat()) return false; var d = _divOf(msgId); return !!d && Array.prototype.some.call(d.querySelectorAll('.file-attachment, video, audio, img'), function(x) { return !x.closest('.nx-link-card, .nx-loc-map'); }); }
function _motivo(msgId) {
  try { var m = msgId && typeof window !== 'undefined' && window.NEXO_esperaPor; var x = m && m.get(String(msgId)); return (x && x.motivo) || (_pesaSat(msgId) ? 'satelite' : ''); } catch (e) { return ''; }
}
function _motivoText(motivo, cid) {
  var n = _name(cid);
  if (motivo === 'satelite') return t('envio_sat', 'Por satélite solo salen textos y audios cortos. Esto saldrá solo con Wi-Fi o datos.');
  if (motivo === 'grande_sin_tor') return t('envio_wait_big', 'Archivo grande: espera a conectar con {name} por Tor directo o por el mismo Wi-Fi (por los relés no cabe); sale solo').replace('{name}', n);
  if (motivo === 'grande_sin_tor_apagado') return t('envio_wait_big_tor_off', 'Archivo grande: sale cuando estés en el mismo Wi-Fi que {name} (Tor está apagado en Ajustes y por los relés no cabe)').replace('{name}', n);
  return '';
}
export function waitText(cid, msgId) {
  var mt = _motivoText(_motivo(msgId), cid);
  if (mt) return mt;
  return isGroupId(cid) ? t('envio_wait_grp', 'Esperando a que los del grupo estén cerca o tengan internet; se intenta solo')
    : t('envio_wait', 'Esperando a que {name} esté cerca o tenga internet; se intenta solo').replace('{name}', _name(cid));
}

// ---------- F-99: un texto que sale SIN NINGÚN camino lo dice, sin tocarlo ----------
// Una sola frase corta para todos los casos (dueño 24-12: ni nombre ni motivo), bajo el ÚLTIMO mensaje propio que espera (no en todos), a los POR_MS; se quita en cuanto sale o hay camino.
var POR_MS = 4000, _porT = null;
/** La frase, o '' = hay algún camino (o no se sabe: mejor callar que decir algo falso). Solo chats de dos. */
export function fraseEspera(cid) {
  var bi = typeof window !== 'undefined' && window.bleInterface;
  if (!bi || !cid || isGroupId(cid)) return '';
  try {
    if (typeof bi._resendCamino !== 'function' || bi._resendCamino(cid) !== 'sin') return '';
    if (bi.relay && typeof bi.relay.relayHop === 'function' && bi.relay.relayHop(cid)) return '';
    var net = bi.net, red = !!(net && typeof net.online === 'function' && net.online());
    if (red && typeof net.mailboxOk === 'function' && net.mailboxOk(cid)) return '';
    var v = bi.relay && bi.relay.nearby && bi.relay.nearby.get(cid), va = v && v.ts; if (va && Date.now() - va < 30000) return ''; // se le ve por Bluetooth: está conectando
    return t('envio_por', 'Sin conexión. Se enviará solo.');
  } catch (e) { return ''; }
}
function _porQuita(div) { var o = div && div.querySelector(':scope > .nx-env-por'); if (o) { o.remove(); _layout(); } }
function _porMira() {
  _porT = null;
  var mc = document.getElementById('messages-container'), l = mc ? mc.querySelectorAll('.message.own[data-msg-id]') : [], ult = null, espera = false;
  for (var i = l.length - 1; i >= 0; i--) {
    var st = _domStatus(l[i]);
    if (!st || OK[st] || l[i].classList.contains('nx-env-dead') || l[i].classList.contains('nx-rej')) { _porQuita(l[i]); continue; }
    espera = true;
    if (!ult && Date.now() - (l[i]._nxPorAt || Date.now()) >= Math.round(POR_MS * _scale())) ult = l[i]; else if (ult || l[i].querySelector(':scope > .nx-env-por')) _porQuita(l[i]);
  }
  // con la explicación larga abierta (tocada) o un motivo propio ya a la vista, sobra
  var tx = ult && !ult.querySelector(':scope > .nx-env-info') ? fraseEspera(ult._nxPorCid) : '';
  if (ult && !tx) _porQuita(ult);
  if (tx) {
    var d = ult.querySelector(':scope > .nx-env-por');
    if (!d) { d = document.createElement('div'); d.className = 'nx-env-por'; d.setAttribute('role', 'status'); ult.appendChild(d); _layout(); }
    tx = tx.replace(/ (\S+)$/, '\u00a0$1'); // la última palabra no se queda sola en otra línea
    if (d.textContent !== tx) d.textContent = tx;
  }
  if (espera) _porArma();
}
function _porArma() { if (!_porT) _porT = setTimeout(_porMira, Math.max(300, Math.round(2000 * _scale()))); }

// La línea que explica, bajo la burbuja (tocar otra vez la quita). retry = null: sin «Intentar ya» (grupos)
export function toggleInfo(div, text, retry, cls) {
  var old = div.querySelector(':scope > .nx-env-info');
  if (old) { old.remove(); return; }
  var box = document.createElement('div');
  box.className = 'nx-env-info' + (cls ? ' ' + cls : '');
  var sp = document.createElement('span'); sp.textContent = text; box.appendChild(sp);
  if (retry) box.appendChild(_nowBtn(function() { box.remove(); retry(); }));
  box.addEventListener('pointerdown', function(e) { e.stopPropagation(); });
  box.addEventListener('click', function(e) { e.stopPropagation(); });
  div.appendChild(box);
}
function _nowBtn(fn) {
  var b = document.createElement('button');
  b.className = 'nx-env-now';
  b.textContent = t('envio_now', 'Intentar ya');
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
  div.classList.remove('nx-stuck', 'nx-env-dead');
  Array.prototype.forEach.call(div.querySelectorAll('.nx-envio, :scope > .nx-env-info'), function(n) { _unobserve(n); n.remove(); });
  if (had) _layout();
}

// why = '' (atascado: círculo girando) | 'file' | '24h' | '3d' (no se pudo: ✕ quieta)
function _paintStuck(div, cid, msgId, why) {
  var dead = !!why;
  div._nxWhy = why || '';
  div._nxMsgId = msgId;
  div._nxStuck = true;
  div._nxCid = cid;
  div.classList.add('nx-stuck');
  div.classList.toggle('nx-env-dead', dead);
  var meta = div.querySelector('.msg-meta');
  var b = meta && meta.querySelector('.nx-envio');
  if (b && b.classList.contains('nx-envio-dead') !== dead) {   // de girando a quieto con ✕ (o al revés): se rehace
    _unobserve(b); b.remove(); b = null;
    var oi = div.querySelector(':scope > .nx-env-info'); if (oi) oi.remove();
  }
  if (meta && !b) {
    var retry = function() { retryNow(cid, msgId); }; // F10: también en grupos
    b = makeEnvio('nx-envio' + (dead ? ' nx-envio-dead' : ''), function() {
      if (dead) toggleInfo(div, why === 'file' ? t('envio_fail_file', 'No se pudo: el archivo ya no está en el teléfono') : _txtPlazo(why), retry, 'nx-env-fail');
      else toggleInfo(div, (_domStatus(div) === 'failed' ? t('envio_retrying', 'No se envió · reintentando…') : t('envio_esperando', 'Esperando a que lo reciba')) + ' · ' + waitText(cid, msgId), retry); // F10: texto del dueño 16-12
    }, dead);
    var st = meta.querySelector('.msg-status');
    if (st && st.nextSibling) meta.insertBefore(b, st.nextSibling); else meta.appendChild(b);
    // con un motivo propio (archivo grande que espera Tor o Wi-Fi), la línea se ve sin tocar: no es la espera de siempre
    if (!dead && _motivo(msgId) && !div.querySelector(':scope > .nx-env-info')) toggleInfo(div, waitText(cid, msgId), retry);
  }
  div._nxRetryNow = function() { retryNow(cid, msgId); };
  _layout();
}

// F-11c (dueño 21-12 ~12:39 UTC): 24 h sin salir → la ✕ quieta de 07-12; al tocarla «No entregado · …» con «Intentar ya» (ya no sale solo)
function _txtPlazo(why) { return t('envio_no_entregado', 'No entregado') + ' · ' + (why === '3d' ? t('envio_fail_3d', 'No se pudo enviar en 3 días') : t('envio_fail_24h', 'No se pudo enviar en 24 horas')); }
function _paintDead(div, cid, msgId, why) { _paintStuck(div, cid, msgId, why); }

// Lo llama render.js al dibujar un mensaje propio y en cada cambio de su estado (lo que antes armaba «Reintentar»)
export function armEnvio(div, cid, msgId, status) {
  if (!div || !cid || !msgId) return;
  if (div.classList.contains('nx-rej')) { _clearVisual(div); _stop(msgId); return; }   // «No se entregó» (grupo de administradores): no saldría
  if (status === 'sent' && !isGroupId(cid) && Date.now() - idTs(msgId) > VENCE_MS && idTs(msgId) > 0) { _sinAcuse(div, cid, msgId); return; }
  if (!OK[status] && !isGroupId(cid)) { if (!div._nxPorAt) div._nxPorAt = Date.now(); div._nxPorCid = cid; _porArma(); }
  if (OK[status]) { _porQuita(div); _clearVisual(div); _stop(msgId); try { if (window.NEXO_esperaPor) window.NEXO_esperaPor.delete(String(msgId)); } catch (e) {} return; }
  var job = _jobs.get(msgId);
  if (job && job.dead) { _paintDead(div, cid, msgId, job.dead); return; }
  // F-11c: escrito hace más de su plazo (hora del msgId) y sin cuenta en marcha (p. ej. tras reiniciar): se mira ya, sin esperar los ~30 s
  var w = idTs(msgId);
  if (!job && w > 0 && Date.now() - w >= _maxMs()) { _stick(div, cid, msgId); return; }
  var moving = div._nxProgAt && Date.now() - div._nxProgAt < stuckMs();
  if (div._nxStuck || (job && !moving)) { _paintStuck(div, cid, msgId); return; }
  if (status === 'failed') { _stick(div, cid, msgId); return; }
  if (!div._nxVisT) {
    div._nxVisT = setTimeout(function() {
      div._nxVisT = null;
      var now = _domStatus(div);
      if (now && !OK[now] && !div.classList.contains('nx-rej')) {
        if (div._nxProgAt && Date.now() - div._nxProgAt < stuckMs()) armEnvio(div, cid, msgId, now);
        else _stick(div, cid, msgId);
      }
    }, stuckMs());
  }
}

// F-80b (regla 6): salió (✓) hace más de 3 días y nunca tuvo ✓✓ → se VE como no enviado (✕ con «Intentar ya»). Solo en pantalla: lo guardado sigue
// en ✓, así que si llega su ✓✓ pasa a entregado, y no hay aviso por ninguno
function _sinAcuse(div, cid, msgId) {
  _stop(msgId);
  _load(cid).then(function(list) {
    var m = (list || []).find(function(x) { return x && (x.msgId || x.messageId || x.id) === msgId; });
    if (_domStatus(div) !== 'sent' || _jobs.has(msgId)) return;
    if (sinAcuseVencido(m)) _paintDead(div, cid, msgId, '3d'); else _clearVisual(div);
  });
}

// Un archivo que avanza (porcentaje) no está atascado: se ve su porcentaje; si deja de avanzar ~30 s, vuelve el círculo
export function envioProgress(msgId) {
  var div = _divOf(msgId);
  if (!div || !div.classList.contains('own')) return;
  div._nxProgAt = Date.now();
  try { if (window.NEXO_esperaPor) window.NEXO_esperaPor.delete(String(msgId)); } catch (e) {} // avanza: ya salió por Tor o Wi-Fi
  if (div._nxStuck && !div.classList.contains('nx-env-dead')) {
    _clearVisual(div);
    var cid = (_jobs.get(msgId) || {}).cid;
    if (cid) armEnvio(div, cid, msgId, _domStatus(div) || 'sending');
  }
}

// F-11c: el plazo cuenta desde que se escribió (hora del msgId), también al abrir el chat tras reiniciar; fresh = «Intentar ya» (otro plazo)
function _stick(div, cid, msgId, fresh) {
  _paintStuck(div, cid, msgId);
  if (!_jobs.has(msgId)) _start(cid, msgId, fresh ? 0 : idTs(msgId));
}

// ---------- el reintento automático (no depende de la pantalla: sigue aunque se salga del chat) ----------
function _start(cid, msgId, t0) {
  var job = { cid: cid, t0: t0 > 0 && t0 <= Date.now() ? t0 : Date.now(), step: 0, timer: null, miss: 0, gone: 0, dead: null };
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
  var wait = Math.round(STEPS[Math.min(job.step, STEPS.length - 1)] * _scale()), left = job.t0 + (job.max || _maxMs()) - Date.now();
  job.timer = setTimeout(function() { _check(msgId, job); }, Math.max(0, Math.min(wait, left)));
}
// varias filas del mismo chat revisan en el mismo tic: una sola lectura del historial por ~1,5 s
var _ld = new Map();
function _load(cid) {
  var c = _ld.get(cid);
  if (c && Date.now() - c.t < 1500) return c.p;
  var p = Promise.resolve(vaultLoadMessages(cid)).catch(function() { return []; });
  _ld.set(cid, { t: Date.now(), p: p });
  return p;
}
// F10 (16-12): el reintento NACE al enviar (o al reencontrar un pendiente al arrancar), no al pintar el mensaje: sin chat abierto también corre.
// t0 = la hora del mensaje, así reiniciar la app no da otras 24 h
export function envioNace(cid, msgId, ts) {
  if (!cid || !msgId || _jobs.has(msgId)) return;
  _start(cid, msgId, Number(ts));
}
function _check(msgId, job) {
  job.timer = null;
  if (_jobs.get(msgId) !== job) return;
  _load(job.cid).catch(function() { return []; }).then(function(list) {
    if (_jobs.get(msgId) !== job) return;
    var m = (list || []).find(function(x) { return x && (x.msgId || x.messageId || x.id) === msgId; });
    if (m && OK[m.status]) { _stop(msgId); return; }            // ya salió (la pantalla lo pinta con su estado)
    if (!m && ++job.gone >= 3) { _stop(msgId); return; }       // se borró (tres veces sin encontrarlo: no es que aún no se guardara)
    if (m) job.gone = 0;
    if (m && m.attMissing === true && ++job.miss >= MISS_DEAD) { _die(msgId, job, 'file'); return; }
    if (m) job.max = _maxMs(m);
    var last = Date.now() - job.t0 >= (job.max || _maxMs());
    if (last && m && Number(m.manualAt) > job.t0) { job.t0 = Number(m.manualAt); _next(msgId, job); return; } // F-11c: «Intentar ya» dio otro plazo
    if (last) { _die(msgId, job, m && plazoDe(m) !== VENCE_ARCHIVO_MS ? '3d' : '24h'); return; }
    console.log('[ENVIO] ' + msgId + ': reintento automático ' + (job.step + 1)); // i18n-ok: registro
    _send(job.cid, msgId, false);
    job.step++;
    _next(msgId, job);
  });
}
function _die(msgId, job, why) {
  job.dead = why;
  if (job.timer) { clearTimeout(job.timer); job.timer = null; }
  console.log('[ENVIO] ' + msgId + ': no salió (' + why + '); ✕ quieta («Intentar ya» al tocarlo)'); // i18n-ok: registro
  var div = _divOf(msgId);
  if (div) _paintDead(div, job.cid, msgId, why);
}

// Lo que hacía «Reintentar». manual = el usuario tocó «Intentar ya»: también quita el freno 3004 y empieza de nuevo la cuenta
function _sendGroup(cid, msgId, manual) {
  var bi = window.bleInterface, gs = bi && bi.groups, st = gs && gs.st && gs.st[msgId], g = gs && typeof gs.get === 'function' && gs.get(cid);
  if (!st || !g) return;
  // c1: solo a miembros SIN acuse y que SIGUEN en el grupo (quien salió no recibe), con la misma copia (mismo id: el otro lado deduplica)
  Object.keys(st.m || {}).forEach(function(nx) {
    var s = st.m[nx];
    if (s === 'delivered' || s === 'read' || (g.members || []).indexOf(nx) < 0) return;
    var wid = msgId + '_' + nx.substring(2);
    try { if (bi.net && typeof bi.net.calForzar === 'function') bi.net.calForzar(nx, wid); } catch (e) {}
    try { if (typeof bi._avisar === 'function') bi._avisar(nx, 'reintento_manual_grupo'); else if (typeof bi._resendPendingMessages === 'function') bi._resendPendingMessages(nx); } catch (e) {}
  });
}
function _send(cid, msgId, manual) {
  if (isGroupId(cid)) { _sendGroup(cid, msgId, manual); return; }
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
  // F-11c: a mano también manualAt: lo que pasó su plazo vuelve a entrar en el reenvío (otro plazo igual)
  var patch = manual ? { attMissing: false, attMissN: 0, attMissT0: 0, manualAt: Date.now() } : { attMissing: false };
  // F-80b: a mano, lo que salió (✓) y en 3 días no tuvo ✓✓ vuelve a pendiente: si no, ninguna vuelta lo tomaría
  // (se decide con el mensaje ya tomado: un ✓✓ que entra a la vez no se pisa)
  cleared = cleared.then(function() { return vaultPatchMessage(cid, msgId, function(m) { return manual && sinAcuseVencido(m) ? Object.assign({ status: 'pending' }, patch) : patch; }); }).catch(function() {});
  cleared.then(function() {
    try { if (bi && typeof bi._resendPendingMessages === 'function') (typeof bi._avisar === 'function' ? bi._avisar(cid, 'reintento_manual') : bi._resendPendingMessages(cid)); } catch (e) {}
    try { if (bi && bi.ackSystem && typeof bi.ackSystem.resumeOutgoingTransfers === 'function') bi.ackSystem.resumeOutgoingTransfers(); } catch (e) {}
  });
}

export function retryNow(cid, msgId) {
  if (!cid || !msgId) return;
  _stop(msgId);
  var div = _divOf(msgId);
  if (div) { _clearVisual(div); div._nxProgAt = 0; }
  try { if (typeof window.NEXO_updateMessageStatus === 'function') window.NEXO_updateMessageStatus(msgId, 'sending', true); } catch (e) {} // true = intento nuevo: un ✕ vuelve a «enviando» (F31c c1)
  _send(cid, msgId, true);
  if (div) _stick(div, cid, msgId, true);   // sigue el envio (y la cuenta automática desde cero) hasta que salga
  else _start(cid, msgId);
}

// ---------- bloque de burbujas juntas (chat_layout.js): un solo envio al final ----------
export function blockEnvio(el, rows) {
  var meta = el.querySelector('.msg-meta');
  var b = meta ? meta.querySelector('.nx-blk-env') : null;
  var on = !!(meta && rows && rows.length);
  if (el.classList.contains('nx-blk-stuck') !== on) el.classList.toggle('nx-blk-stuck', on);
  if (!on) {
    if (b) { _unobserve(b); b.remove(); }
    var inf = el.querySelector(':scope > .nx-env-info.nx-blk-info'); if (inf) inf.remove();
    return;
  }
  el._nxBlkRows = rows;
  // ✕ solo si TODAS las líneas atascadas ya no se pudieron; si alguna sigue intentándose, gira
  var dead = rows.every(function(r) { return r.classList.contains('nx-env-dead'); });
  if (b && b.classList.contains('nx-envio-dead') !== dead) { _unobserve(b); b.remove(); b = null; var oi = el.querySelector(':scope > .nx-env-info'); if (oi) oi.remove(); }
  if (!b) {
    b = makeEnvio('nx-blk-env' + (dead ? ' nx-envio-dead' : ''), function() {
      var all = el._nxBlkRows || [];
      var rs = all.filter(function(r) { return typeof r._nxRetryNow === 'function'; });
      var r0 = all[0] || {}, cid = r0._nxCid || '';
      var tx = !dead ? waitText(cid, r0._nxMsgId) : r0._nxWhy === 'file' ? t('envio_fail_file', 'No se pudo: el archivo ya no está en el teléfono') : _txtPlazo(r0._nxWhy);
      toggleInfo(el, tx, rs.length ? function() { rs.forEach(function(r) { r._nxRetryNow(); }); } : null, dead ? 'nx-env-fail nx-blk-info' : 'nx-blk-info');
    }, dead);
    var st = meta.querySelector('.nx-blk-status');
    if (st && st.nextSibling) meta.insertBefore(b, st.nextSibling); else meta.appendChild(b);
  }
}

if (typeof window !== 'undefined') window.NEXO_envioNace = envioNace;
if (typeof window !== 'undefined') window.__nexoEnvio = { jobs: _jobs, retryNow: retryNow }; // gancho de pruebas
