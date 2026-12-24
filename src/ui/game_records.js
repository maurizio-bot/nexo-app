/**
 * D-14 (dueño 22-12 y 24-12 20:29 UTC): la clasificación es del PUNTAJE MÁS ALTO, mío y de TODOS mis contactos aceptados (aunque nunca hayan
 * jugado conmigo), cada juego con su tabla: no se suman ni se mezclan. Cada teléfono manda los suyos en UNA acción oculta cifrada, sin aviso ni
 * «no leído»: { r: { juego: puntaje, … }, d: [AAAAMMDD, puntaje del reto de ese día] }. Nunca a bloqueados ni a quien no es contacto.
 * Freno: sale solo si algo subió, de uno en uno (uno cada 4 s, primero con quien hablé hace menos) y como mucho una vez cada 10 min por
 * contacto (cada minuto con quien ya jugué: compite conmigo), con lo último; el que aún no se entregó se cambia por el nuevo. Lo que dice el otro es suyo; una versión vieja ignora la acción.
 */
import { loadScores, loadDia, ultimoDia, openTetrisDia } from './tetris.js';
import { _sendTextTo } from './send.js';
import { _normId } from './ble_helpers.js';
import { isBlocked } from './bloqueo.js';
import { vaultFindContactByNexoId, vaultLoadContacts, vaultDeleteMessage } from '../vault/vault_manager.js';
import { gameStatsReady, misMejores, recordPeer, recordDia, recSentOf, noteRecSent, jugamos, tabla, diaBoard } from './game_stats.js';

var NX_RE = /^nx[0-9a-z]{8}$/, TOPE = 10000000, ENTRE_MS = 4000, CADA_MS = 10 * 60000, CADA_RIVAL_MS = 60000, DIA_MS = 86400000;
var JUEGOS = ['tetris', 'tetvs', 'c4', 'tenis', 'lab'];
var _cola = [], _reloj = null, _ult = {}, _ids = {};

export function myTetrisBest() { return Math.min(TOPE, loadScores().reduce(function(m, e) { return Math.max(m, e.score | 0); }, 0)); }
/** Mis mejores marcas: { r: { juego: puntaje }, d: [dia, puntaje] | undefined }. */
function _mias() {
  var b = misMejores(), r = {}, u = ultimoDia(), n = Date.now();
  JUEGOS.forEach(function(g) { var v = g === 'tetris' ? myTetrisBest() : b[g] | 0; if (v > 0) r[g] = v; });
  var o = { r: r }; if (u && (u.d === hoyDia(n) || u.d === hoyDia(n - DIA_MS))) o.d = [u.d, Math.min(TOPE, u.s)];
  return o;
}
function _falta(nx, o) { // ¿hay algo que ese contacto aún no tenga?
  var e = recSentOf(nx) || {}, r = e.r || {}, d = e.d || [];
  return Object.keys(o.r).some(function(g) { return o.r[g] > (r[g] | 0); }) || !!(o.d && (d[0] !== o.d[0] || o.d[1] > (d[1] | 0)));
}
function _vale(nx) { return NX_RE.test(nx) && !isBlocked(nx) && !!vaultFindContactByNexoId(nx); }
function _anota(l) {
  var o = _mias(); l.forEach(function(nx) { if (_cola.indexOf(nx) < 0 && _vale(nx) && _falta(nx, o)) _cola.push(nx); });
  _anda(500);
}
function _anda(ms) { if (!_reloj && _cola.length) _reloj = setTimeout(_paso, ms); }
function _paso() {
  _reloj = null;
  var n = Date.now(), espera = function(nx) { var c = jugamos(nx) ? CADA_RIVAL_MS : CADA_MS; return Math.max(0, Math.min(c, c - (n - (_ult[nx] || 0)))); };
  var i = _cola.findIndex(function(nx) { return !_ult[nx] || espera(nx) === 0; });
  if (i < 0) { _anda(Math.min.apply(null, _cola.map(espera))); return; }
  var nx = _cola.splice(i, 1)[0], o = _mias();
  if (_vale(nx) && _falta(nx, o)) {
    if (_ids[nx]) { vaultDeleteMessage(nx, _ids[nx]).catch(function() {}); delete _ids[nx]; }
    var id = _sendTextTo(nx, JSON.stringify({ type: 'nexo_act', act: 'rec', r: o.r, d: o.d }), '', true);
    if (id) { _ids[nx] = id; _ult[nx] = n; noteRecSent(nx, o); }
  }
  _anda(ENTRE_MS);
}
/** Mis marcas, a los contactos que no las tengan (con el freno de arriba). */
export function comparteRecords() {
  return gameStatsReady().then(function(ok) {
    if (!ok) return;
    _anota((vaultLoadContacts() || []).slice().sort(function(a, b) { return (b.lastMessageAt || 0) - (a.lastMessageAt || 0); }).map(function(c) { return _normId(c.nexoId || c.deviceUUID); }));
  });
}
export function tablaDe(juego) { return juego === 'dia' ? diaBoard(hoyDia(), myDia()) : tabla(juego, juego === 'tetris' ? myTetrisBest() : 0); }

// D-21: RETO DE HOY. Las piezas salen de la fecha del teléfono: todos juegan la misma cola sin que nadie la mande.
export function hoyDia(ms) { var d = new Date(ms || Date.now()); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); }
export function diaSemilla(dia) { var x = Math.imul((dia | 0) ^ 0x4e455842, 2654435761); x ^= x >>> 15; return (Math.imul(x, 0x85ebca6b) ^ x >>> 13) >>> 0; }
export function openReto() { var d = hoyDia(); return openTetrisDia(d, diaSemilla(d)); }
export function myDia() { return loadDia(hoyDia()); }

/** Llegaron las marcas de un contacto (chat_actions._applyChatAction). */
export function recordOnAction(sender, act) {
  var nx = _normId(sender), num = function(v) { return typeof v === 'number' && isFinite(v) && v > 0 ? v : 0; };
  if (!act || !_vale(nx)) return;
  var r = {}, d = Array.isArray(act.d) ? act.d : [], n = Date.now();
  if (act.r && typeof act.r === 'object') JUEGOS.forEach(function(g) { var v = Object.prototype.hasOwnProperty.call(act.r, g) ? num(act.r[g]) : 0; if (v) r[g] = v; });
  gameStatsReady().then(function(ok) {
    if (!ok) return;
    recordPeer(nx, r);
    if (num(d[1]) && [hoyDia(n), hoyDia(n - DIA_MS), hoyDia(n + DIA_MS)].indexOf(d[0]) >= 0) recordDia(nx, d[0], d[1]); // ayer, hoy o mañana (husos horarios)
    _anota([nx]);
    try { window.dispatchEvent(new CustomEvent('nexo:records')); } catch (e) {}
  });
}
try { if (typeof window !== 'undefined') {
  ['nexo:tetris:fin', 'nexo:dia:fin', 'nexo:juego:marca'].forEach(function(e) { window.addEventListener(e, function() { comparteRecords(); }); });
  window.addEventListener('nexo:ble:contactAdded', function() { setTimeout(comparteRecords, 30000); });
  window.addEventListener('nexo:ble:ackStatus', function(e) {
    var d = e && e.detail; if (!d || (d.status !== 'delivered' && d.status !== 'read')) return;
    Object.keys(_ids).forEach(function(nx) { if (_ids[nx] === d.msgId) { delete _ids[nx]; vaultDeleteMessage(nx, d.msgId).catch(function() {}); } });
  });
} } catch (e) {}
