/**
 * D-14 (dueño 22-12): el Tetris de uno también cuenta en la clasificación, con los RÉCORDS de los contactos. Mi mejor puntaje se le manda
 * (acción oculta cifrada, sin aviso ni «no leído») solo a quien ya jugó conmigo a algo o me mandó el suyo: a nadie más se le cuenta que juego.
 * Sale al superarlo y al abrir la clasificación, una vez por puntaje y contacto. Lo que dice el otro es suyo y se enseña como tal; una
 * versión vieja ignora la acción.
 */
import { loadScores } from './tetris.js';
import { _sendTextTo } from './send.js';
import { _normId } from './ble_helpers.js';
import { isBlocked } from './bloqueo.js';
import { vaultFindContactByNexoId } from '../vault/vault_manager.js';
import { recordOppScore, gameContacts, recordSentOf, noteRecordSent, gameStatsReady } from './game_stats.js';

export function myTetrisBest() { var l = loadScores(); return Math.min(10000000, l.reduce(function(m, e) { return Math.max(m, e.score | 0); }, 0)); } // el mismo tope que se apunta (game_stats)

function _manda(nx, s) {
  if (!(s > 0) || recordSentOf(nx, 'tetris') >= s || isBlocked(nx) || !vaultFindContactByNexoId(nx)) return;
  if (_sendTextTo(nx, JSON.stringify({ type: 'nexo_act', act: 'rec', g: 'tetris', s: s }), '', true)) noteRecordSent(nx, 'tetris', s);
}
export function comparteRecord() { return gameStatsReady().then(function(ok) { if (!ok) return; var s = myTetrisBest(); gameContacts().forEach(function(nx) { _manda(nx, s); }); }); }

/** Llegó el récord de un contacto (chat_actions._applyChatAction). */
export function recordOnAction(sender, act) {
  var nx = _normId(sender), s = Number(act && act.s);
  if (!act || act.g !== 'tetris' || !(s > 0) || !isFinite(s) || !vaultFindContactByNexoId(nx) || isBlocked(nx)) return;
  gameStatsReady().then(function(ok) { recordOppScore(nx, 'tetris', s); if (ok) _manda(nx, myTetrisBest()); try { window.dispatchEvent(new CustomEvent('nexo:records')); } catch (e) {} });
}
try { if (typeof window !== 'undefined') window.addEventListener('nexo:tetris:fin', function() { comparteRecord(); }); } catch (e) {}
