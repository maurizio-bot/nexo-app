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
import { isBlocked } from './bloqueo.js';
import { vaultFindContactByNexoId } from '../vault/vault_manager.js';

var FILE = 'nexo_game_stats.json';
var NX_RE = /^nx[0-9a-z]{8}$/;
var _stats = {};         // { <nx>: { <gameId>: { w, l, d, b, ob } } }
var _loaded = false;     // gameStatsInit ya se llamó
// Dueño 08-12 («que no se pierdan los puntajes»): antes, si la lectura del archivo FALLABA (llave del cifrado en reposo aún no
// lista, error de E/S), se tomaba como «sin datos» y la siguiente partida GUARDABA ENCIMA solo esa partida: se borraba toda la
// clasificación. Ahora solo se escribe después de una lectura buena (o de saber que el archivo no existe); lo que se juega
// mientras tanto se apunta en _ops y se vuelve a aplicar sobre lo leído.
var _ok = false;         // el archivo se leyó bien (o no existe): ya se puede escribir
var _ops = [];           // cambios hechos antes de una lectura buena
var _loading = null;

function _pl() { return (typeof window !== 'undefined' && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }
function _tryLoad() {
  if (_ok) return Promise.resolve();
  if (_loading) return _loading;
  var pl = _pl();
  if (!pl || typeof pl.loadFromFile !== 'function') { _ok = true; return Promise.resolve(); }
  _loading = pl.loadFromFile({ filename: FILE }).then(function (r) {
    var o = null;
    if (r && r.exists && r.content) { try { o = JSON.parse(r.content); } catch (e) { return pl.saveToFile({ filename: 'nexo_game_stats.roto.' + Date.now() + '.json', content: String(r.content) }).then(function () { return null; }); } }   // no es JSON: se guarda aparte antes de seguir sin él
    return o;
  }).then(function (o) {
    _stats = (o && typeof o === 'object' && !Array.isArray(o)) ? o : {};
    var ops = _ops; _ops = []; _ok = true;
    ops.forEach(function (op) { _apply(op); });
  }, function () { /* la lectura falló: no se escribe encima; se reintenta en el próximo guardado */ }).then(function () { _loading = null; });
  return _loading;
}
function _write() { var pl = _pl(); if (pl && typeof pl.saveToFile === 'function') pl.saveToFile({ filename: FILE, content: JSON.stringify(_stats) }).catch(function () {}); }
function _save() {
  if (_ok) { _write(); return; }
  _tryLoad().then(function () { if (_ok) _write(); });
}

export function gameStatsInit() {
  if (_loaded) return;
  _loaded = true;
  _tryLoad();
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
function _apply(op) {
  var g = _entry(op.nx, op.gameId); if (!g) return false;
  if (op.r === 'win') g.w++;
  else if (op.r === 'loss') g.l++;
  else if (op.r === 'draw') g.d++;
  var ch = !!op.r;
  if (op.m >= 0 && op.m > (g.b | 0)) { g.b = op.m; ch = true; }
  if (op.o >= 0 && op.o > (g.ob | 0)) { g.ob = op.o; ch = true; }
  return ch;
}
function _do(op) {
  if (!_apply(op)) return;
  if (!_ok) _ops.push(op);
  _save();
}
export function recordGameResult(nx, gameId, result, myScore, oppScore) {
  _do({ nx: nx, gameId: gameId, r: result === 'win' ? 'win' : (result === 'loss' ? 'loss' : 'draw'), m: _sc(myScore), o: _sc(oppScore) });
}
// El puntaje del rival que llega después del resultado (Tetris versus: su evento de fin).
export function recordOppScore(nx, gameId, oppScore) { _do({ nx: nx, gameId: gameId, r: '', m: -1, o: _sc(oppScore) }); }
// Dueño 08-12: MIS puntos de una partida que aún no termina (la cerré o la app se fue a segundo plano): cuentan para mi mejor
// puntaje aunque la partida no acabe; el resultado (ganada/perdida) se apunta solo al terminar.
export function recordMyScore(nx, gameId, myScore) { _do({ nx: nx, gameId: gameId, r: '', m: _sc(myScore), o: -1 }); }
// D-14: récords del Tetris de uno (game_records.js): con quién he jugado o de quién tengo récord, y cuál le mandé ya (e)
export function gameStatsReady() { return _tryLoad().then(function () { return _ok; }); }
export function gameContacts() { return Object.keys(_stats).filter(function (nx) { return NX_RE.test(nx) && Object.keys(_stats[nx]).some(function (g) { var x = _stats[nx][g]; return (x.w | 0) + (x.l | 0) + (x.d | 0) > 0 || (g === 'tetris' && x.ob > 0); }); }); }
export function recordSentOf(nx, gameId) { var g = _stats[_normId(nx)]; return (g && g[gameId] && g[gameId].e) | 0; }
export function noteRecordSent(nx, gameId, s) { if (!_ok) return; var g = _entry(nx, gameId); if (g) { g.e = _sc(s); _save(); } }
// D-21: reto de hoy: el mejor puntaje de cada contacto en UN día (dia = AAAAMMDD) y el mío que ya le mandé; otro día empieza de cero
// Se guardan dos días (g y g.a, el de antes): con husos distintos, el «hoy» de uno es el «mañana» del otro
function _dia(nx, dia) { var g = (_stats[_normId(nx)] || {}).dia; return !g ? 0 : g.dia === dia ? g.ob | 0 : g.a && g.a.dia === dia ? g.a.ob | 0 : 0; }
export function recordDia(nx, dia, s) {
  var v = _sc(s), g = _ok ? _entry(nx, 'dia') : null; if (!g || !(v > _dia(nx, dia))) return;
  if (g.dia === dia) g.ob = v;
  else if (dia > (g.dia | 0)) { if (g.dia) g.a = { dia: g.dia, ob: g.ob | 0 }; g.dia = dia; g.ob = v; }
  else if (!g.a || dia >= g.a.dia) g.a = { dia: dia, ob: v };
  else return;
  _save();
}
export function diaSentOf(nx, dia) { var g = (_stats[_normId(nx)] || {}).dia; return g && g.ed === dia ? g.e | 0 : 0; }
export function noteDiaSent(nx, dia, s) { var g = _ok ? _entry(nx, 'dia') : null; if (g) { g.ed = dia; g.e = _sc(s); _save(); } }
export function diaBoard(dia, mio) {
  var out = Object.keys(_stats).filter(function (nx) { return NX_RE.test(nx) && _dia(nx, dia) > 0 && vaultFindContactByNexoId(nx) && !isBlocked(nx); })
    .map(function (nx) { return { nx: nx, name: _contactName(nx), best: _dia(nx, dia) }; });
  if (mio > 0) out.push({ nx: 'me', me: true, best: mio | 0 });
  return out.sort(function (a, b) { return b.best - a.best; });
}
// Un contacto reinstalado se juntó con su NEXO ID nuevo: su cuenta conmigo sigue (lo que le mandé, e, no: su teléfono empieza de cero)
function _une(de, a) {
  var v = _stats[de]; if (!v || !NX_RE.test(a) || de === a) return;
  Object.keys(v).forEach(function (k) { var x = v[k], g = k === 'dia' ? null : _entry(a, k); if (!g) return; ['w', 'l', 'd'].forEach(function (c) { g[c] = (g[c] | 0) + (x[c] | 0); }); ['b', 'ob'].forEach(function (c) { if ((x[c] | 0) > (g[c] | 0)) g[c] = x[c] | 0; }); });
  delete _stats[de]; _save();
}
try { if (typeof window !== 'undefined') window.addEventListener('nexo:contacto:unido', function (e) { var d = (e && e.detail) || {}; gameStatsReady().then(function (ok) { if (ok) _une(_normId(d.de), _normId(d.a)); }); }); } catch (e) {}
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
// miMejor (D-14): en un juego de uno (sin ganadas ni perdidas), mi récord; salen los contactos de los que tengo el suyo.
export function leaderboard(gameId, mode, miMejor) {
  var out = [], me = { nx: 'me', me: true, w: 0, l: 0, d: 0, best: miMejor | 0 };
  Object.keys(_stats).forEach(function (nx) {
    if (!NX_RE.test(nx) || (miMejor !== undefined && (!vaultFindContactByNexoId(nx) || isBlocked(nx)))) return; // récords: solo de quien sigue siendo contacto
    var games = _stats[nx], w = 0, l = 0, d = 0, best = 0;
    Object.keys(games).forEach(function (gId) {
      if (gameId && gId !== gameId) return;
      var g = games[gId]; w += g.w | 0; l += g.l | 0; d += g.d | 0;
      if (gameId) { best = Math.max(best, g.ob | 0); me.best = Math.max(me.best, g.b | 0); }
    });
    if (w + l + d > 0 || (miMejor !== undefined && best > 0)) { out.push({ nx: nx, name: _contactName(nx), w: l, l: w, d: d, best: best }); me.w += w; me.l += l; me.d += d; }
  });
  if (out.length || miMejor > 0) out.push(me);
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
