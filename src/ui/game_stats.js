/**
 * game_stats.js — Ranking cabeza a cabeza de los juegos (Fase A, pedido del dueño 05-11: «la lista de contactos con las
 * puntuaciones para fomentar la competencia»). Guarda, por CONTACTO y por JUEGO, victorias/derrotas/empates.
 *
 * Local y persistente (plugin saveToFile/loadFromFile, cifrado en reposo como el perfil y los fondos). NO viaja por la
 * red: cada teléfono lleva su propia cuenta desde SU punto de vista. Como cada jugada lleva el tablero completo y es
 * determinista (ttt.js/connect4.js validan todo al recibir), los dos teléfonos ven el mismo final y cuentan igual: el
 * que gana suma 1 victoria, el que pierde 1 derrota. Sin servidor ni sincronización.
 * Dueño 07-12: PUNTAJE por partida y CLASIFICACIÓN con selector (por ganadas / por puntaje, por juego). Por contacto y juego se
 * guarda también mi mejor puntaje contra él (b) y el mejor suyo contra mí (ob). En la clasificación salgo yo como una fila más:
 * mis ganadas/perdidas de todos y mi mejor puntaje; cada contacto con SUS ganadas contra mí (= mis derrotas) y su mejor puntaje.
 * Conecta 4: ganar 100 + 3 por hueco vacío, empate 50, perder 2 por ficha propia (los dos teléfonos calculan igual).
 * Tetris versus: los puntos de cada tablero; el del rival llega en su evento de fin (tetris_versus.js).
 */
import { _normId } from './ble_helpers.js';
import { _contactName } from './chat_format.js';

var FILE = 'nexo_game_stats.json';
var NX_RE = /^nx[0-9a-z]{8}$/;
var _stats = {};         // { <nx>: { <gameId>: { w, l, d } } }
var _loaded = false;

function _pl() { return (typeof window !== 'undefined' && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }
function _load() {
  var pl = _pl();
  if (!pl || typeof pl.loadFromFile !== 'function') return Promise.resolve(null);
  return pl.loadFromFile({ filename: FILE }).then(function (r) { return r && r.exists && r.content ? JSON.parse(r.content) : null; }).catch(function () { return null; });
}
function _save() { var pl = _pl(); if (pl && typeof pl.saveToFile === 'function') pl.saveToFile({ filename: FILE, content: JSON.stringify(_stats) }).catch(function () {}); }

export function gameStatsInit() {
  if (_loaded) return;
  _loaded = true;
  _load().then(function (o) { if (o && typeof o === 'object' && !Array.isArray(o)) _stats = o; });
}

// Registrar el resultado de UNA partida terminada. La idempotencia (no contar dos veces la misma partida) la hace el
// llamador con un flag por gid (connect4.js: g.recorded). result: 'win' | 'loss' | 'draw'.
// myScore/oppScore (opcionales): puntos de esta partida; se guarda el máximo de cada uno.
var MAX_SCORE = 10000000;
function _sc(v) { return (typeof v === 'number' && isFinite(v) && v >= 0) ? Math.min(MAX_SCORE, Math.floor(v)) : -1; }
function _entry(nx, gameId) {
  nx = _normId(nx);
  if (!NX_RE.test(nx) || !gameId) return null;
  gameId = String(gameId).slice(0, 16);
  var c = _stats[nx] || (_stats[nx] = {});
  return c[gameId] || (c[gameId] = { w: 0, l: 0, d: 0 });
}
export function recordGameResult(nx, gameId, result, myScore, oppScore) {
  var g = _entry(nx, gameId); if (!g) return;
  if (result === 'win') g.w++;
  else if (result === 'loss') g.l++;
  else g.d++;
  var m = _sc(myScore), o = _sc(oppScore);
  if (m >= 0 && m > (g.b | 0)) g.b = m;
  if (o >= 0 && o > (g.ob | 0)) g.ob = o;
  _save();
}
// El puntaje del rival que llega después del resultado (Tetris versus: su evento de fin).
export function recordOppScore(nx, gameId, oppScore) {
  var g = _entry(nx, gameId), o = _sc(oppScore); if (!g || o < 0) return;
  if (o > (g.ob | 0)) { g.ob = o; _save(); }
}
// Conecta 4 (dueño 07-12): puntos de un color al terminar. board: 42 casillas '' | 'R' | 'Y'; winner: 'R' | 'Y' | '' (empate).
export function c4Score(board, color, winner) {
  var empty = 0, mine = 0;
  for (var i = 0; i < board.length; i++) { if (!board[i]) empty++; else if (board[i] === color) mine++; }
  if (!winner) return 50;
  return winner === color ? 100 + 3 * empty : 2 * mine;
}

// Cabeza a cabeza contra un contacto en un juego: { w, l, d }.
export function headToHead(nx, gameId) {
  nx = _normId(nx);
  var g = _stats[nx] && _stats[nx][gameId];
  return g ? { w: g.w | 0, l: g.l | 0, d: g.d | 0, b: g.b | 0, ob: g.ob | 0 } : { w: 0, l: 0, d: 0, b: 0, ob: 0 };
}

// Clasificación (dueño 07-12): una fila por persona con alguna partida (yo incluido, me:true), sumando todos los juegos o
// solo `gameId`. Cada fila: ganadas (w), perdidas (l), empates (d) y mejor puntaje (best; solo con un juego elegido: los
// puntos de juegos distintos no se comparan). mode 'score' → por mejor puntaje; si no, por ganadas.
// Las de un contacto son contra mí (sus ganadas = mis derrotas con él), porque cada teléfono solo ve sus partidas.
export function leaderboard(gameId, mode) {
  var out = [], me = { nx: 'me', me: true, w: 0, l: 0, d: 0, best: 0 };
  Object.keys(_stats).forEach(function (nx) {
    if (!NX_RE.test(nx)) return;
    var games = _stats[nx], w = 0, l = 0, d = 0, best = 0;
    Object.keys(games).forEach(function (gId) {
      if (gameId && gId !== gameId) return;
      var g = games[gId]; w += g.w | 0; l += g.l | 0; d += g.d | 0;
      if (gameId) { best = Math.max(best, g.ob | 0); me.best = Math.max(me.best, g.b | 0); }
    });
    if (w + l + d > 0) { out.push({ nx: nx, name: _contactName(nx), w: l, l: w, d: d, best: best }); me.w += w; me.l += l; me.d += d; }
  });
  if (out.length) out.push(me);
  if (mode === 'score') out.sort(function (a, b) { return (b.best - a.best) || (b.w - a.w) || (a.l - b.l); });
  else out.sort(function (a, b) { return (b.w - a.w) || (a.l - b.l) || (b.best - a.best); });
  return out;
}

// Ganchos de prueba (tests/sim).
try {
  if (typeof window !== 'undefined') {
    window.__nexoGameRecord = function (nx, gameId, result, my, opp) { recordGameResult(nx, gameId, result, my, opp); };
    window.__nexoGameH2H = function (nx, gameId) { return headToHead(nx, gameId); };
    window.__nexoGameLeaderboard = function (gameId, mode) { return leaderboard(gameId, mode); };
    window.__nexoGameStatsRaw = function () { return JSON.parse(JSON.stringify(_stats)); };
  }
} catch (e) {}
