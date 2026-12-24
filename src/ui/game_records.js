/**
 * D-14 (dueño 22-12): el Tetris de uno también cuenta en la clasificación, con los RÉCORDS de los contactos. Mi mejor puntaje se le manda
 * (acción oculta cifrada, sin aviso ni «no leído») solo a quien ya jugó conmigo a algo o me mandó el suyo: a nadie más se le cuenta que juego.
 * Sale al superarlo y al abrir la clasificación, una vez por puntaje y contacto. Lo que dice el otro es suyo y se enseña como tal; una
 * versión vieja ignora la acción.
 */
import { loadScores, loadDia, openTetrisDia } from './tetris.js';
import { _sendTextTo } from './send.js';
import { _normId } from './ble_helpers.js';
import { isBlocked } from './bloqueo.js';
import { vaultFindContactByNexoId } from '../vault/vault_manager.js';
import { recordOppScore, gameContacts, recordSentOf, noteRecordSent, gameStatsReady, recordDia, diaSentOf, noteDiaSent, diaBoard } from './game_stats.js';

export function myTetrisBest() { var l = loadScores(); return Math.min(10000000, l.reduce(function(m, e) { return Math.max(m, e.score | 0); }, 0)); } // el mismo tope que se apunta (game_stats)

function _manda(nx, s) {
  if (!(s > 0) || recordSentOf(nx, 'tetris') >= s || isBlocked(nx) || !vaultFindContactByNexoId(nx)) return;
  if (_sendTextTo(nx, JSON.stringify({ type: 'nexo_act', act: 'rec', g: 'tetris', s: s }), '', true)) noteRecordSent(nx, 'tetris', s);
}
export function comparteRecord() { return gameStatsReady().then(function(ok) { if (!ok) return; var s = myTetrisBest(); gameContacts().forEach(function(nx) { _manda(nx, s); }); }); }

// D-21: RETO DE HOY. Las piezas salen de la fecha del teléfono: todos juegan la misma cola sin que nadie la mande. El mejor puntaje del día va
// por la misma acción oculta (g:'dia', d:AAAAMMDD) y a los mismos (con quien ya jugué); una versión vieja la ignora.
export function hoyDia(ms) { var d = new Date(ms || Date.now()); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); }
export function diaSemilla(dia) { var x = Math.imul((dia | 0) ^ 0x4e455842, 2654435761); x ^= x >>> 15; return (Math.imul(x, 0x85ebca6b) ^ x >>> 13) >>> 0; }
export function openReto() { var d = hoyDia(); return openTetrisDia(d, diaSemilla(d)); }
export function myDia() { return loadDia(hoyDia()); }
export function retoBoard() { return diaBoard(hoyDia(), myDia()); }
function _mandaDia(nx, d, s) {
  if (!(s > 0) || diaSentOf(nx, d) >= s || isBlocked(nx) || !vaultFindContactByNexoId(nx)) return;
  if (_sendTextTo(nx, JSON.stringify({ type: 'nexo_act', act: 'rec', g: 'dia', d: d, s: s }), '', true)) noteDiaSent(nx, d, s);
}
export function comparteDia(dia) { return gameStatsReady().then(function(ok) { if (!ok) return; var d = dia || hoyDia(), s = Math.min(10000000, loadDia(d)); gameContacts().forEach(function(nx) { _mandaDia(nx, d, s); }); }); }
var DIA_MS = 86400000;
function _diaLlega(nx, d, s) { // ayer, hoy o mañana (husos horarios): otra fecha no se guarda
  var n = Date.now(); if ([hoyDia(n), hoyDia(n - DIA_MS), hoyDia(n + DIA_MS)].indexOf(d) < 0) return;
  gameStatsReady().then(function(ok) { if (!ok) return; recordDia(nx, d, s); var h = hoyDia(); _mandaDia(nx, h, Math.min(10000000, loadDia(h))); _pinta(); });
}
function _pinta() { try { window.dispatchEvent(new CustomEvent('nexo:records')); } catch (e) {} }

/** Llegó el récord de un contacto (chat_actions._applyChatAction). */
export function recordOnAction(sender, act) {
  var nx = _normId(sender), s = Number(act && act.s);
  if (!act || (act.g !== 'tetris' && act.g !== 'dia') || !(s > 0) || !isFinite(s) || !vaultFindContactByNexoId(nx) || isBlocked(nx)) return;
  if (act.g === 'dia') { _diaLlega(nx, act.d, s); return; }
  gameStatsReady().then(function(ok) { recordOppScore(nx, 'tetris', s); if (ok) _manda(nx, myTetrisBest()); _pinta(); });
}
try { if (typeof window !== 'undefined') { window.addEventListener('nexo:tetris:fin', function() { comparteRecord(); }); window.addEventListener('nexo:dia:fin', function(e) { comparteDia(e && e.detail && e.detail.dia); }); /* empezado ayer y acabado hoy: cuenta para ayer */ } } catch (e) {}
