/**
 * D-21 (dueño 22-12): lo común de los juegos de dos EN VIVO (tenis.js, laberinto.js): invitar, aceptar, eventos en orden, la pantalla y la
 * clasificación. Cada cosa que pasa es una acción oculta cifrada ({type:'nexo_act', act:'game', g, gid, n, e, …}), como el Tetris versus: va por
 * el camino que haya y sin servidor. El juego no manda posiciones, solo lo que cambia algo para el otro: el retraso se nota como una espera,
 * nunca como una trampa ni un salto.
 *   inv {t}   invito (t = cuándo: una invitación de hace más de 15 min no se enseña);  si   acepto;  no   no puedo, me voy o esa partida ya no
 *   existe;  pau {m} | sig   salí un momento (app oculta o en llamada) o, con m, puse pausa a mano / volví. El juego se para para los dos, solo
 *   reanuda quien pausó y siempre se sigue tras un 3-2-1;  lo demás, de cada juego. pz:1 en inv y si = entiendo la pausa a mano (g.puede).
 * n cuenta desde 1 por persona y partida: se aplican EN ORDEN (lo adelantado espera; lo repetido se tira), salvo «no», que vale en cuanto llega,
 * y los juegos con `suelto` (cada evento vale solo). La partida vive mientras está en pantalla: cerrarla es irse, y al otro se le dice; no se
 * guarda. Si la app murió a mitad, lo siguiente que mande el otro recibe un «no». Mis eventos ya entregados se borran del historial.
 */
import { ocultoMudo } from './chats_ocultos.js'; // D-11
import { _normId } from './ble_helpers.js';
import { _sendTextTo } from './send.js';
import { _contactName, _getCurrentContactId } from './chat_format.js';
import { _showInfoToast, _altoLibre } from './ui_bits.js';
import { recordGameResult } from './game_stats.js';
import { isMuted } from './chat_mute.js';
import { vaultDeleteMessage, vaultFindContactByNexoId } from '../vault/vault_manager.js';
import { botonPausa, botonCerrar, capaPausa, cuentaAtras, paraCuenta } from './pausa_juego.js';
import { t } from './i18n.js';

var NX_RE = /^nx[0-9a-z]{8}$/, VIGE_MS = 15 * 60000, MAX_N = 4000, MAX_COLA = 200, MAX_PARTIDAS = 40, AVISO_MS = 20000, NO_MS = 5000;
var _fuera = [];           // «contacto gid» ya cancelados: su invitación, si llega después, no se enseña
var _ultAviso = {}, _ultNo = {};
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
  g.fase = 'fin'; g.gana = gana; paraCuenta(g);
  if (!g.contada) { g.contada = true; try { recordGameResult(g.opp, g.J.id, gana === null ? 'draw' : gana ? 'win' : 'loss', mios, suyos); } catch (e) {} }
  if (_abierta === g) _pinta(g);
}
export function enPantalla(g) { return _abierta === g && _visible() && !_enLlamada(); }
function _enLlamada() { try { var b = window.bleInterface, c = b && b.calls && typeof b.calls.state === 'function' ? b.calls.state() : null; return !!(c && c.nx) || !!(b && b.gcall && b.gcall.gc); } catch (e) { return false; } }
/** ¿Corre el juego? Lo tengo a la vista, nadie lo pausó y no está el 3-2-1. */
export function corre(g) { return g.fase === 'juego' && enPantalla(g) && !g.pausaYo && !g.pausaEl && !g.cuenta; }
// La app se ocultó, entró una llamada, puse pausa o ya volví: el otro lo sabe y el juego espera. g.mio: 0 estoy, 1 salí, 2 pausa a mano
function _cambio() {
  var g = _abierta; if (!g || g.fase !== 'juego') return;
  var mio = g.pausaYo ? 2 : enPantalla(g) ? 0 : 1, antes = g.mio | 0;
  if (mio !== antes) { g.mio = mio; manda(g, mio === 2 ? { e: 'pau', m: 1 } : mio ? { e: 'pau' } : { e: 'sig' }); }
  _revisa(g);
}
// Cada juego se para (J.para) y sigue (J.sigue) una sola vez por cambio
function _revisa(g) {
  if (g.pausaYo || g.pausaEl || !enPantalla(g)) { paraCuenta(g); g.falta = true; }
  else if (g.falta) { g.falta = false; cuentaAtras(g, function() { _revisa(g); }); } // los dos libres: 3-2-1
  _capa(g); pintaMarcador(g);
  var c = corre(g); if (c === g.corria) return;
  g.corria = c; var f = c ? g.J.sigue : g.J.para; if (f) f(g);
}
function _pausa(g) {
  if (g.fase !== 'juego' || !g.puede || (g.pausaEl && !g.pausaYo)) return;
  g.pausaYo = !g.pausaYo;
  _cambio();
}
function _capa(g) {
  var ov = document.getElementById('duelo-overlay'); if (!ov || _abierta !== g) return;
  var o = g.fase !== 'juego' ? null : g.pausaYo ? { texto: t('game_paused', '⏸ En pausa'), sigue: function() { _pausa(g); } }
    : g.pausaEl === 2 ? { texto: _con('duelo_pausa_el', '{n} puso pausa', g.oppName) } : g.pausaEl ? { texto: _con('duelo_pausa', 'En pausa: {n} salió un momento', g.oppName) }
    : g.cuenta ? { num: g.cuenta } : null;
  capaPausa(ov.querySelector('.duelo-campo'), o);
  var b = ov.querySelector('.duelo-p'); if (b) { b.style.display = g.puede ? '' : 'none'; b.textContent = g.pausaYo ? '▶' : '⏸'; b.disabled = !!g.pausaEl && !g.pausaYo; b.setAttribute('aria-label', g.pausaYo ? t('game_resume', '▶ Reanudar') : t('game_pause', 'Pausa')); }
}
export function pintaMarcador(g) { var s = document.querySelector('#duelo-overlay .duelo-marca'); if (s && _abierta === g) s.textContent = g.fase === 'juego' && g.pausaEl === 1 ? _con('duelo_pausa', 'En pausa: {n} salió un momento', g.oppName) : g.J.marcador(g); }
function _final(g) { return g.gana === null ? t('chat_ttt_draw', 'empate') : g.gana ? t('chat_ttt_won', 'ganaste 🎉') : t('chat_ttt_lost', 'perdiste'); }

function _nueva(J, gid, opp, invito) {
  var ks = Object.keys(_part).filter(function(k) { return _part[k] !== _abierta && _part[k].fase !== 'juego'; }); // la memoria no crece con invitaciones
  if (ks.length >= MAX_PARTIDAS) ks.slice(0, ks.length - MAX_PARTIDAS + 1).forEach(function(k) { delete _part[k]; });
  return (_part[gid] = { J: J, gid: gid, opp: opp, oppName: _contactName(opp), invito: invito, fase: invito ? 'espera' : 'invitado', sale: 0, entra: 0, cola: {}, vistos: {}, gana: undefined, st: {} });
}
function _viva(J, cid) { var v = null; Object.keys(_part).forEach(function(k) { var g = _part[k]; if (g.J === J && g.opp === cid && g.fase !== 'fin') v = g; }); return v; }
/** Jugar con un contacto: la partida que haya; si me retó él, aceptarla; si no, retarlo. Abre la pantalla. */
export function abreDuelo(J, cid) {
  cid = _normId(cid);
  if (!NX_RE.test(cid)) { _showInfoToast(t('chat_ttt_two_people', 'Los juegos son entre dos personas (abre el chat de un contacto)'), 2500); return null; }
  var v = _viva(J, cid);
  if (v && v.fase === 'invitado') _acepta(v);
  if (v && v === _abierta) { _pinta(v); return v; }
  return _abre(v || _reta(J, cid));
}
function _reta(J, cid) {
  var g = _nueva(J, 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), cid, true);
  manda(g, { e: 'inv', t: Date.now(), pz: 1 });
  setTimeout(function() { if (g.fase === 'espera') { manda(g, { e: 'no' }); _corta(g); } }, VIGE_MS); // nadie contestó
  return g;
}
function _acepta(g) { if (g.fase !== 'invitado') return; manda(g, { e: 'si', pz: 1 }); _empieza(g); }
// Se acabó sin resultado: no quiso, se fue o la partida ya no existe
function _corta(g) { if (g.fase === 'fin') return; paraCuenta(g); g.ido = g.fase === 'juego'; g.fase = 'fin'; g.rechazada = true; if (_abierta === g) _pinta(g); }
function _apuntaFuera(de, gid) { _fuera.push(de + ' ' + gid); if (_fuera.length > 80) _fuera.shift(); }
function _noA(J, de, gid) { // «esa partida aquí no existe»: como mucho uno cada 5 s por contacto
  var ya = Date.now(); if (Math.abs(ya - (_ultNo[de] || 0)) < NO_MS) return; _ultNo[de] = ya;
  manda({ J: J, gid: gid, opp: de, sale: 0 }, { e: 'no' });
}

/** Llegó un evento (chat_actions._applyChatAction). */
export function dueloLlega(J, sender, act) {
  var de = _normId(sender), gid = String(act && act.gid || ''), n = act && act.n;
  if (!NX_RE.test(de) || !/^d[0-9a-z]{6,30}$/.test(gid) || typeof n !== 'number' || n < 1 || n > MAX_N || Math.floor(n) !== n || !vaultFindContactByNexoId(de)) return;
  var g = Object.prototype.hasOwnProperty.call(_part, gid) ? _part[gid] : null;
  if (g && (g.J !== J || g.opp !== de)) return;
  if (act.e === 'no') { if (g) _corta(g); else _apuntaFuera(de, gid); return; }
  if (!g) {
    if (n !== 1 || act.e !== 'inv') { if (act.e !== 'inv' && _fuera.indexOf(de + ' ' + gid) < 0) _noA(J, de, gid); return; }
    if (_fuera.indexOf(de + ' ' + gid) >= 0) return;
    if (!(Math.abs(Date.now() - Number(act.t)) < VIGE_MS)) { _noA(J, de, gid); return; }
    var mia = _viva(J, de);
    if (mia && mia.fase === 'espera') { // nos retamos a la vez: vale la de gid menor, en los dos teléfonos
      if (gid > mia.gid) return;
      g = _nueva(J, gid, de, false); g.entra = 1; g.puede = act.pz === 1; mia.fase = 'fin'; delete _part[mia.gid];
      if (_abierta === mia) _abierta = g;
      _acepta(g); return;
    }
    if (mia) { if (mia.fase === 'juego') _corta(mia); else delete _part[mia.gid]; } // empezó de nuevo: la de antes ya no vale
    var enEsa = _abierta && _abierta === mia;
    g = _nueva(J, gid, de, false); g.entra = 1; g.puede = act.pz === 1; if (enEsa) { _abre(g, true); return; }
    _invitado(g); return;
  }
  if (n <= g.entra || g.vistos[n] || n > g.entra + MAX_COLA) return;
  g.cola[n] = act; _vacia(g);
}
function _vacia(g) {
  while (g.cola[g.entra + 1] || g.vistos[g.entra + 1]) { var n = ++g.entra, ev = g.cola[n]; delete g.cola[n]; delete g.vistos[n]; if (ev) _aplica(g, ev); }
  if (g.J.suelto && g.fase === 'juego') Object.keys(g.cola).forEach(function(k) { var x = g.cola[k]; delete g.cola[k]; g.vistos[k] = 1; _aplica(g, x); });
}
function _aplica(g, ev) {
  try {
    if (ev.e === 'si') { if (g.fase === 'espera') g.puede = ev.pz === 1; if (g.fase === 'espera') _empieza(g); }
    else if (ev.e === 'pau' || ev.e === 'sig') { // con los juegos sueltos pueden llegar cambiados: manda el último que mandó
      if (g.fase !== 'juego' || !(ev.n > (g.nPau | 0))) return;
      g.nPau = ev.n; g.pausaEl = ev.e === 'sig' ? 0 : ev.m === 1 ? 2 : 1;
      _revisa(g);
    }
    else if (g.fase === 'juego') g.J.llega(g, ev);
  } catch (e) { console.warn('[DUELO] evento ' + ev.e + ': ' + (e && e.message)); }
}
function _empieza(g) { g.fase = 'juego'; g.corria = true; g.J.arranca(g); if (_abierta === g) _pinta(g); }
function _otroJuego() { return ['tetris-overlay', 'tvs-overlay', 'c4-overlay', 'ttt-overlay', 'duelo-overlay'].some(function(id) { return !!document.getElementById(id); }); }
function _invitado(g) {
  try { window.dispatchEvent(new CustomEvent('nexo:game:invite', { detail: { g: g.J.id, from: g.opp } })); } catch (e) {} // pausa el Tetris de uno
  if (!_otroJuego() && _visible() && !_enLlamada() && _normId(_getCurrentContactId()) === g.opp) { _abre(g); return; }
  g.pendiente = true;
  var ya = Date.now(); if (Math.abs(ya - (_ultAviso[g.opp] || 0)) < AVISO_MS) return; _ultAviso[g.opp] = ya;
  _avisa(g, _con('duelo_inv', '{n} te reta: {j}', g.oppName, g.J.emoji + ' ' + g.J.nombre()));
}
function _avisa(g, txt) {
  if (ocultoMudo(g.opp)) return; // D-11
  if (_visible()) { try { _showInfoToast(txt, 3200); } catch (e) {} return; }
  if (isMuted(g.opp)) return;
  var pl = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE;
  if (pl && typeof pl.notifyMessage === 'function') try { pl.notifyMessage({ chatId: g.opp, name: g.oppName, msgId: 'game_' + g.gid, text: txt, count: 1 }).catch(function() {}); } catch (e) {}
}

// ---------- La pantalla ----------
function _boton(cls, txt, fn) { var b = _el('button', cls, txt); b.type = 'button'; b.addEventListener('click', function(e) { e.preventDefault(); e.stopPropagation(); fn(); }); return b; }
function _abre(g, sinIrme) {
  if (!sinIrme) cierraDuelo(); else { var viejo = document.getElementById('duelo-overlay'); if (viejo) viejo.remove(); }
  _abierta = g; g.pendiente = false;
  var ov = _el('div', 'tetris-overlay'), panel = _el('div', 'tetris-panel'), head = _el('div', 'tetris-head');
  ov.id = 'duelo-overlay';
  head.appendChild(_el('div', 'tetris-title', g.J.nombre())); head.appendChild(_el('div', 'tetris-stat duelo-marca'));
  panel.appendChild(head); panel.appendChild(_el('div', 'duelo-campo')); panel.appendChild(_el('div', 'tetris-foot'));
  ov.appendChild(panel); document.body.appendChild(ov);
  _pinta(g); return g;
}
function _pinta(g) {
  var ov = document.getElementById('duelo-overlay'); if (!ov || _abierta !== g) return;
  var campo = ov.querySelector('.duelo-campo'), pie = ov.querySelector('.tetris-foot'), aviso = null;
  pie.textContent = '';
  var x = ov.querySelector('.duelo-x'), pa = ov.querySelector('.duelo-p'); if (x) x.remove(); if (pa) pa.remove(); capaPausa(campo, null);
  if (g.fase === 'juego') { campo.textContent = ''; g.J.desmonta(g); g.J.monta(g, campo); }
  else if (g.fase === 'espera') aviso = _con('duelo_espera', 'Esperando a {n}…', g.oppName);
  else if (g.fase === 'invitado') {
    aviso = _con('duelo_inv', '{n} te reta: {j}', g.oppName, g.J.emoji + ' ' + g.J.nombre());
    pie.appendChild(_boton('tetris-again', t('duelo_jugar', 'Jugar'), function() { _acepta(g); }));
  } else {
    g.J.desmonta(g); aviso = g.ido ? _con('duelo_ido', '{n} dejó la partida', g.oppName) : g.rechazada ? t('duelo_no', '{n} no puede jugar ahora').replace('{n}', function() { return g.oppName; }) : _final(g);
    pie.appendChild(_boton('tetris-again', t('chat_ttt_new_game', 'Nueva partida'), function() { abreDuelo(g.J, g.opp); }));
  }
  if (aviso !== null) { if (g.rechazada || !campo.querySelector('canvas')) campo.textContent = ''; var v = campo.querySelector('.duelo-aviso') || campo.appendChild(_el('div', 'duelo-aviso')); v.textContent = aviso; }
  // Jugando, cerrar va ARRIBA (dueño 24-12): abajo está el pulgar, y un toque sin querer era perder la partida
  if (g.fase === 'juego') { x = botonCerrar(function() { cierraDuelo(); }); ov.querySelector('.tetris-head').appendChild(x); ov.querySelector('.tetris-head').appendChild(botonPausa(function() { _pausa(g); })); _cambio(); }
  else pie.appendChild(_boton('tetris-close', g.fase === 'invitado' ? t('duelo_ahora_no', 'Ahora no') : t('chat_close', 'Cerrar'), function() { cierraDuelo(); }));
  pintaMarcador(g);
}
/** Cerrar la pantalla (también con «atrás»): si no había acabado, es irse, y al otro se le dice. */
export function cierraDuelo() {
  var g = _abierta, ov = document.getElementById('duelo-overlay');
  _abierta = null; if (ov) ov.remove();
  if (!g) return;
  try { g.J.desmonta(g); } catch (e) {}
  if (g.fase !== 'fin') { manda(g, { e: 'no' }); _corta(g); }
}
/** Un lienzo que llena el ancho del panel. fn(ctx, w, h) dibuja; resto = alto que ocupa lo demás; devuelve { lienzo, pinta }. */
export function lienzo(campo, prop, fn, resto) {
  var c = _el('canvas', 'tetris-canvas'), vw = window.innerWidth || 360, vh = _altoLibre(), dpr = Math.min(window.devicePixelRatio || 1, 2);
  var w = Math.min(campo.clientWidth > 40 ? campo.clientWidth : vw - 28, 460), h = Math.min(w * prop, Math.max(240, vh - (resto || 210))); w = Math.floor(h / prop); h = Math.floor(h);
  c.width = w * dpr; c.height = h * dpr; c.style.width = w + 'px'; c.style.height = h + 'px'; c.style.touchAction = 'none';
  campo.appendChild(c);
  return { lienzo: c, w: w, h: h, pinta: function() { var x = null; try { x = c.getContext('2d'); } catch (e) {} if (!x) return; x.save(); x.scale(dpr, dpr); fn(x, w, h); x.restore(); } };
}

try { if (typeof window !== 'undefined') {
  window.__nexoCloseDuelo = cierraDuelo; window.__nexoDueloPartidas = _part; // pruebas
  window.__nexoDuelo = function(cid) { var r = null; Object.keys(_part).forEach(function(k) { if (_part[k].opp === _normId(cid)) r = _part[k]; }); return r; }; // pruebas
  window.__nexoDueloPinta = function(cid) { var g = window.__nexoDuelo(cid); if (g) _pinta(g); }; // pruebas
  window.addEventListener('nexo:ble:ackStatus', function(e) {
    var d = e && e.detail, nx = d && _mios.get(d.msgId);
    if (nx && (d.status === 'delivered' || d.status === 'read')) { _mios.delete(d.msgId); vaultDeleteMessage(nx, d.msgId).catch(function() {}); }
  });
  document.addEventListener('visibilitychange', _cambio);
  ['nexo:call', 'nexo:call2', 'nexo:gcall', 'nexo:gcallEnded'].forEach(function(n) { window.addEventListener(n, function() { setTimeout(_cambio, 0); }); });
  window.addEventListener('nexo:ble:openChat', function(e) { // al entrar en su chat, la invitación o la partida que espera
    var cid = _normId((e && e.detail && e.detail.contactId) || ''), p = null;
    Object.keys(_part).forEach(function(k) { if (_part[k].opp === cid && _part[k].pendiente && _part[k].fase === 'invitado') p = _part[k]; });
    if (p) setTimeout(function() { if (!_otroJuego() && p.pendiente && p.fase === 'invitado' && _normId(_getCurrentContactId()) === cid) _abre(p); }, 350);
  });
} } catch (e) {}
