/**
 * D-21 (dueño 22-12): lo común de los juegos de dos EN VIVO (tenis.js, laberinto.js): invitar, aceptar, eventos en orden, la pantalla y la
 * clasificación. Cada cosa que pasa es una acción oculta cifrada ({type:'nexo_act', act:'game', g, gid, n, e, …}), como el Tetris versus: va por
 * el camino que haya y sin servidor. El juego no manda posiciones, solo lo que cambia algo para el otro: el retraso se nota como una espera,
 * nunca como una trampa ni un salto.
 *   inv {t}   invito (t = cuándo: una invitación de hace más de 15 min no se enseña);  si | no   la respuesta;  lo demás, de cada juego.
 * n cuenta desde 1 por persona y partida: se aplican EN ORDEN (lo adelantado espera; lo repetido se tira). Nada de esto se guarda: una partida
 * en vivo dura minutos; si la app se cierra, se empieza otra. Mis eventos ya entregados se borran del historial.
 */
import { _normId } from './ble_helpers.js';
import { _sendTextTo } from './send.js';
import { _contactName, _getCurrentContactId } from './chat_format.js';
import { _showInfoToast } from './ui_bits.js';
import { recordGameResult } from './game_stats.js';
import { vaultDeleteMessage, vaultFindContactByNexoId } from '../vault/vault_manager.js';
import { t } from './i18n.js';

var NX_RE = /^nx[0-9a-z]{8}$/, VIGE_MS = 15 * 60000, MAX_N = 4000, MAX_COLA = 60, MAX_PARTIDAS = 40;
var _part = {};            // gid → partida
var _abierta = null;       // la que está en pantalla
var _mios = new Map();     // msgId → contacto: mis eventos por borrar al entregarse
var _con = function(k, d, n, j) { return t(k, d).replace('{n}', n).replace('{j}', j || ''); };
var _el = function(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };
var _visible = function() { return document.visibilityState !== 'hidden'; };

export function manda(g, ev) {
  var o = { type: 'nexo_act', act: 'game', g: g.J.id, gid: g.gid, n: ++g.sale };
  Object.keys(ev).forEach(function(k) { o[k] = ev[k]; });
  var id = null; try { id = _sendTextTo(g.opp, JSON.stringify(o), '', true); } catch (e) {}
  if (id) _mios.set(id, g.opp);
}
/** Terminó: gana true | false | null (empate). La cuenta en la clasificación va una vez por partida. */
export function acaba(g, gana, mios, suyos) {
  if (g.fase === 'fin') return;
  g.fase = 'fin'; g.gana = gana;
  if (!g.contada) { g.contada = true; try { recordGameResult(g.opp, g.J.id, gana === null ? 'draw' : gana ? 'win' : 'loss', mios, suyos); } catch (e) {} }
  if (_abierta === g) _pinta(g); else _avisa(g, g.J.emoji + ' ' + g.oppName + ': ' + _final(g));
}
export function enPantalla(g) { return _abierta === g && _visible(); }
export function pintaMarcador(g) { var s = document.querySelector('#duelo-overlay .duelo-marca'); if (s && _abierta === g) s.textContent = g.J.marcador(g); }
function _final(g) { return g.gana === null ? t('chat_ttt_draw', 'empate') : g.gana ? t('chat_ttt_won', 'ganaste 🎉') : t('chat_ttt_lost', 'perdiste'); }

function _nueva(J, gid, opp, invito) {
  var ks = Object.keys(_part); // la memoria no crece con invitaciones: fuera las más viejas que no están en pantalla
  if (ks.length >= MAX_PARTIDAS) ks.slice(0, ks.length - MAX_PARTIDAS + 1).forEach(function(k) { if (_part[k] !== _abierta) delete _part[k]; });
  return (_part[gid] = { J: J, gid: gid, opp: opp, oppName: _contactName(opp), invito: invito, fase: invito ? 'espera' : 'invitado', sale: 0, entra: 0, cola: {}, gana: undefined, st: {} });
}
export function abreDuelo(J, cid) {
  cid = _normId(cid);
  if (!NX_RE.test(cid)) { _showInfoToast(t('chat_ttt_two_people', 'Los juegos son entre dos personas (abre el chat de un contacto)'), 2500); return null; }
  var viva = null; Object.keys(_part).forEach(function(k) { var g = _part[k]; if (g.J === J && g.opp === cid && g.fase !== 'fin') viva = g; });
  return viva || _reta(J, cid);
}
function _reta(J, cid) {
  var g = _nueva(J, 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), cid, true);
  manda(g, { e: 'inv', t: Date.now() });
  return g;
}
export function muestra(g) { if (g) _abre(g); return g; }

/** Llegó un evento (chat_actions._applyChatAction). */
export function dueloLlega(J, sender, act) {
  var de = _normId(sender), gid = String(act && act.gid || ''), n = act && act.n;
  if (!NX_RE.test(de) || !/^d[0-9a-z]{6,30}$/.test(gid) || typeof n !== 'number' || n < 1 || n > MAX_N || Math.floor(n) !== n || !vaultFindContactByNexoId(de)) return;
  var g = Object.prototype.hasOwnProperty.call(_part, gid) ? _part[gid] : null;
  if (!g) {
    if (n !== 1 || act.e !== 'inv' || !(Math.abs(Date.now() - Number(act.t)) < VIGE_MS)) return;
    g = _nueva(J, gid, de, false); g.entra = 1; _invitado(g); return;
  }
  if (g.J !== J || g.opp !== de || n <= g.entra) return;
  if (n > g.entra + MAX_COLA) return;
  g.cola[n] = act;
  while (g.cola[g.entra + 1]) { var ev = g.cola[++g.entra]; delete g.cola[g.entra]; try { _aplica(g, ev); } catch (e) { console.warn('[DUELO] evento ' + ev.e + ': ' + (e && e.message)); } }
}
function _aplica(g, ev) {
  if (ev.e === 'si') { if (g.fase === 'espera') { _empieza(g); if (_abierta !== g) _avisa(g, _con('duelo_acepta', '{n} aceptó: {j}', g.oppName, g.J.emoji + ' ' + g.J.nombre())); } return; }
  if (ev.e === 'no') { if (g.fase === 'espera' || g.fase === 'invitado') { g.fase = 'fin'; g.rechazada = true; if (_abierta === g) _pinta(g); } return; }
  if (g.fase === 'juego' || g.fase === 'fin') g.J.llega(g, ev);
}
function _empieza(g) { g.fase = 'juego'; g.J.arranca(g); if (_abierta === g) _pinta(g); }
function _invitado(g) {
  try { window.dispatchEvent(new CustomEvent('nexo:game:invite', { detail: { g: g.J.id, from: g.opp } })); } catch (e) {} // pausa el Tetris de uno
  if (!_abierta && _visible() && _normId(_getCurrentContactId()) === g.opp) { _abre(g); return; }
  _avisa(g, _con('duelo_inv', '{n} te reta: {j}', g.oppName, g.J.emoji + ' ' + g.J.nombre()));
}
function _avisa(g, txt) {
  g.pendiente = g.fase !== 'fin';
  if (_visible()) { try { _showInfoToast(txt, 3200); } catch (e) {} return; }
  var pl = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE;
  if (pl && typeof pl.notifyMessage === 'function') try { pl.notifyMessage({ chatId: g.opp, name: g.oppName, msgId: 'game_' + g.gid, text: txt, count: 1 }).catch(function() {}); } catch (e) {}
}

// ---------- La pantalla ----------
function _boton(cls, txt, fn) { var b = _el('button', cls, txt); b.type = 'button'; b.addEventListener('click', function(e) { e.preventDefault(); e.stopPropagation(); fn(); }); return b; }
function _abre(g) {
  cierraDuelo(); _abierta = g; g.pendiente = false;
  var ov = _el('div', 'tetris-overlay'), panel = _el('div', 'tetris-panel'), head = _el('div', 'tetris-head');
  ov.id = 'duelo-overlay';
  head.appendChild(_el('div', 'tetris-title', g.J.nombre())); head.appendChild(_el('div', 'tetris-stat duelo-marca'));
  panel.appendChild(head); panel.appendChild(_el('div', 'duelo-campo')); panel.appendChild(_el('div', 'tetris-foot'));
  ov.appendChild(panel); document.body.appendChild(ov);
  _pinta(g);
}
function _pinta(g) {
  var ov = document.getElementById('duelo-overlay'); if (!ov || _abierta !== g) return;
  var campo = ov.querySelector('.duelo-campo'), pie = ov.querySelector('.tetris-foot'), aviso = null;
  pie.textContent = '';
  if (g.fase === 'juego') { campo.textContent = ''; g.J.monta(g, campo); if (g.J.vuelve) g.J.vuelve(g); }
  else if (g.fase === 'espera') aviso = _con('duelo_espera', 'Esperando a {n}…', g.oppName);
  else if (g.fase === 'invitado') {
    aviso = _con('duelo_inv', '{n} te reta: {j}', g.oppName, g.J.emoji + ' ' + g.J.nombre());
    pie.appendChild(_boton('tetris-again', t('duelo_jugar', 'Jugar'), function() { if (g.fase !== 'invitado') return; manda(g, { e: 'si' }); _empieza(g); }));
  } else {
    g.J.desmonta(g); aviso = g.rechazada ? _con('duelo_no', '{n} no puede jugar ahora', g.oppName) : _final(g);
    pie.appendChild(_boton('tetris-again', t('chat_ttt_new_game', 'Nueva partida'), function() { _abre(_reta(g.J, g.opp)); }));
  }
  if (aviso !== null) { var v = campo.querySelector('.duelo-aviso') || campo.appendChild(_el('div', 'duelo-aviso')); v.textContent = aviso; }
  pie.appendChild(_boton('tetris-close', g.fase === 'invitado' ? t('duelo_ahora_no', 'Ahora no') : t('chat_close', 'Cerrar'), function() {
    if (g.fase === 'invitado' || g.fase === 'espera') { manda(g, { e: 'no' }); g.fase = 'fin'; g.rechazada = true; }
    cierraDuelo();
  }));
  pintaMarcador(g);
}
/** Cerrar la pantalla (también con «atrás»): la partida sigue ahí y se retoma con «Jugar» mientras la app viva. */
export function cierraDuelo() {
  var g = _abierta, ov = document.getElementById('duelo-overlay');
  if (g) { try { g.J.desmonta(g); } catch (e) {} }
  _abierta = null; if (ov) ov.remove();
}
/** Un lienzo que llena el ancho del panel. fn(ctx, w, h) dibuja; devuelve { lienzo, pinta }. */
export function lienzo(campo, prop, fn) {
  var c = _el('canvas', 'tetris-canvas'), vw = window.innerWidth || 360, vh = window.innerHeight || 720, dpr = Math.min(window.devicePixelRatio || 1, 2);
  var w = Math.min(campo.clientWidth > 40 ? campo.clientWidth : vw - 28, 460), h = Math.min(w * prop, Math.max(240, vh - 210)); w = Math.floor(h / prop); h = Math.floor(h);
  c.width = w * dpr; c.height = h * dpr; c.style.width = w + 'px'; c.style.height = h + 'px'; c.style.touchAction = 'none';
  campo.appendChild(c);
  return { lienzo: c, w: w, h: h, pinta: function() { var x = null; try { x = c.getContext('2d'); } catch (e) {} if (!x) return; x.save(); x.scale(dpr, dpr); fn(x, w, h); x.restore(); } };
}

try { if (typeof window !== 'undefined') {
  window.__nexoCloseDuelo = cierraDuelo;
  window.__nexoDuelo = function(cid) { var r = null; Object.keys(_part).forEach(function(k) { if (_part[k].opp === _normId(cid)) r = _part[k]; }); return r; }; // pruebas
  window.addEventListener('nexo:ble:ackStatus', function(e) {
    var d = e && e.detail, nx = d && _mios.get(d.msgId);
    if (nx && (d.status === 'delivered' || d.status === 'read')) { _mios.delete(d.msgId); vaultDeleteMessage(nx, d.msgId).catch(function() {}); }
  });
  document.addEventListener('visibilitychange', function() { var g = _abierta; if (g && g.fase === 'juego' && g.J.vuelve && _visible()) g.J.vuelve(g); });
  window.addEventListener('nexo:ble:openChat', function(e) { // al entrar en su chat, la invitación o la partida que espera
    var cid = _normId((e && e.detail && e.detail.contactId) || ''), p = null;
    Object.keys(_part).forEach(function(k) { if (_part[k].opp === cid && _part[k].pendiente && _part[k].fase !== 'fin') p = _part[k]; });
    if (p) setTimeout(function() { if (!_abierta && p.pendiente && _normId(_getCurrentContactId()) === cid) _abre(p); }, 350);
  });
} } catch (e) {}
