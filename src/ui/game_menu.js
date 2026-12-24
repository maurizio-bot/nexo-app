/**
 * NEXO — Salón de juegos (Fase A, pedido del dueño 05-11). Un pequeño selector que se abre desde el menú de adjuntar
 * del chat (🎮 Jugar) y, al elegir un juego, lo arranca con el contacto del chat actual. Cada juego vive en su módulo
 * (ttt.js, connect4.js, …) y es asíncrono/cifrado sobre el canal que ya existe. Sin servidor.
 */
import { openConnect4ForContact } from './connect4.js';
import { openTetris } from './tetris.js';
import { openTetrisVersusForContact } from './tetris_versus.js';
import { _getCurrentContactId, _contactName, _myNexoId } from './chat_format.js';
import { _normId } from './ble_helpers.js';
import { _showInfoToast } from './ui_bits.js';
import { headToHead, leaderboard } from './game_stats.js';
import { t } from './i18n.js';
import { openTenis } from './tenis.js'; import { openLaberinto } from './laberinto.js'; // D-21
import { myTetrisBest, comparteRecord, openReto, myDia, retoBoard, comparteDia } from './game_records.js'; // D-14, D-21
import { personAvatar } from './person_avatar.js';

var NX_RE = /^nx[0-9a-z]{8}$/;

// Catálogo de juegos disponibles. Agregar uno es una línea más acá. (Tres en raya se escondió: era redundante con
// Conecta 4 —ambos «alinear en grilla» y C4 es más juego—, pedido del dueño 05-11. ttt.js queda por compatibilidad
// con partidas en curso y por si se quiere volver a ofrecer.)
// `solo:true` = juego de 1 jugador (no necesita contacto; el picker se abre desde un chat pero se ignora el contacto).
function _catalog() {
  return [
    { id: 'c4', emoji: '🔴', name: t('game_c4_name', 'Conecta 4'), open: openConnect4ForContact },
    { id: 'tetvs', emoji: '🧱', name: t('game_tetvs_name', 'Tetris versus'), open: openTetrisVersusForContact },
    { id: 'tenis', emoji: '🎾', name: t('game_ten_t', 'Tenis'), open: openTenis }, // D-21
    { id: 'lab', emoji: '👻', name: t('game_lab_t', 'Laberinto versus'), open: openLaberinto },
    { id: 'tetris', emoji: '🧩', name: t('game_tetris_name', 'Tetris'), open: function() { openTetris(); }, solo: true, best: myTetrisBest },
    { id: 'dia', emoji: '📅', name: t('game_dia_t', 'Reto de hoy'), open: function() { openReto(); }, solo: true, best: myDia }, // D-21
  ];
}

function _close() { try { var ov = document.getElementById('game-picker-overlay'); if (ov && ov.parentNode) ov.parentNode.removeChild(ov); } catch (e) {} }

export function openGamePicker(cid) {
  cid = _normId(cid);
  if (!NX_RE.test(cid)) { _showInfoToast(t('chat_ttt_two_people', 'Los juegos son entre dos personas (abre el chat de un contacto)'), 2500); return; }
  _close();
  var ov = document.createElement('div');
  ov.id = 'game-picker-overlay'; ov.className = 'ttt-overlay game-picker-overlay';
  var panel = document.createElement('div'); panel.className = 'ttt-panel game-picker-panel';
  var head = document.createElement('div'); head.className = 'ttt-head';
  var title = document.createElement('div'); title.className = 'ttt-title'; title.textContent = t('game_pick_title', '🎮 Elige un juego');
  head.appendChild(title);
  var oppName = _contactName(cid);
  var list = document.createElement('div'); list.className = 'game-pick-list';
  _catalog().forEach(function(game) {
    var btn = document.createElement('button'); btn.type = 'button'; btn.className = 'game-pick-item';
    var em = document.createElement('span'); em.className = 'game-pick-emoji'; em.textContent = game.emoji;
    var nm = document.createElement('span'); nm.className = 'game-pick-name'; nm.textContent = game.name;
    btn.appendChild(em); btn.appendChild(nm);
    // #dueño 05-11: en los juegos de 2 (no solo), el cabeza a cabeza contra este contacto («Vos 5–3 Ana»).
    if (!game.solo) {
      var h = headToHead(cid, game.id);
      var sc = document.createElement('span'); sc.className = 'game-pick-score';
      sc.textContent = (h.w + h.l + h.d) ? (t('game_you', 'Tú') + ' ' + h.w + '–' + h.l + ' ' + oppName + (h.d ? (' (' + h.d + ' ' + t('game_draws', 'empates') + ')') : '')) : t('game_no_games', 'sin partidas aún');
      if (h.b || h.ob) sc.textContent += ' · ★ ' + h.b + '–' + h.ob;   // dueño 07-12: mejor puntaje tuyo–suyo
      btn.appendChild(sc);
    } else if (game.best() > 0 || game.id === 'dia') {
      var sb = document.createElement('span'); sb.className = 'game-pick-score'; sb.textContent = game.best() > 0 ? '★ ' + game.best() : t('game_dia_s', 'mismas piezas para todos'); btn.appendChild(sb);
    }
    btn.addEventListener('click', function(e) { e.preventDefault(); e.stopPropagation(); _close(); try { game.open(cid); } catch (err) {} });
    list.appendChild(btn);
  });
  var foot = document.createElement('div'); foot.className = 'ttt-foot';
  // D-14: cuatro botones con su símbolo (los tres juegos y la clasificación)
  var rank = document.createElement('button'); rank.type = 'button'; rank.className = 'game-pick-item game-rank-open';
  var rem = document.createElement('span'); rem.className = 'game-pick-emoji'; rem.textContent = '🏆';
  var rnm = document.createElement('span'); rnm.className = 'game-pick-name'; rnm.textContent = t('game_ranking', '🏆 Ranking').replace(/^🏆\s*/, '');
  rank.appendChild(rem); rank.appendChild(rnm);
  rank.addEventListener('click', function(e) { e.preventDefault(); e.stopPropagation(); _close(); _openLeaderboard(); });
  list.appendChild(rank);
  var close = document.createElement('button'); close.type = 'button'; close.className = 'ttt-close'; close.textContent = t('chat_close', 'Cerrar');
  close.addEventListener('click', function(e) { e.preventDefault(); e.stopPropagation(); _close(); });
  foot.appendChild(close);
  panel.appendChild(head); panel.appendChild(list); panel.appendChild(foot);
  ov.appendChild(panel);
  ov.addEventListener('click', function(e) { if (e.target === ov) _close(); });
  document.body.appendChild(ov);
}

// #dueño 05-11: ranking «lista de contactos con las puntuaciones para fomentar la competencia».
// Dueño 07-12: CLASIFICACIÓN con dos selectores: el juego (Todos / Conecta 4 / Tetris versus) y el orden (por ganadas / por
// puntaje). Yo salgo como una fila más. «Por puntaje» necesita un juego (los puntos de juegos distintos no se comparan): si estaba
// en «Todos», pasa al primero. Cada fila: G ganadas · P perdidas (· E empates) y ★ mejor puntaje cuando hay un juego elegido.
var _rankSel = { game: '', mode: 'wins' };
function _closeRank() { try { var ov = document.getElementById('game-rank-overlay'); if (ov && ov.parentNode) ov.parentNode.removeChild(ov); } catch (e) {} }
function _seg(cls, items, cur, onPick) {
  var bar = document.createElement('div'); bar.className = 'game-rank-seg ' + cls;
  items.forEach(function(it) {
    var b = document.createElement('button'); b.type = 'button'; b.className = 'game-rank-segbtn' + (it.v === cur ? ' on' : '');
    b.setAttribute('data-v', it.v); b.textContent = it.label;
    b.addEventListener('click', function(e) { e.preventDefault(); e.stopPropagation(); onPick(it.v); });
    bar.appendChild(b);
  });
  return bar;
}
function _soloSel() { return _rankSel.game === 'tetris' || _rankSel.game === 'dia'; }
function _fillRank(listEl) {
  while (listEl.firstChild) listEl.removeChild(listEl.firstChild);
  var solo = _soloSel(), rows = _rankSel.game === 'dia' ? retoBoard() : solo ? leaderboard('tetris', 'score', myTetrisBest()) : leaderboard(_rankSel.game || undefined, _rankSel.mode);
  if (!rows.length) {
    var empty = document.createElement('div'); empty.className = 'game-rank-empty'; empty.textContent = _rankSel.game === 'dia' ? t('game_dia_v', 'Nadie ha jugado el reto de hoy. ¡Estrénalo!') : t('game_rank_empty', 'Aún no jugaste ninguna partida. ¡Retá a un contacto!');
    listEl.appendChild(empty);
    return;
  }
  rows.forEach(function(r, i) {
    var name = r.me ? t('game_you', 'Tú') : r.name;
    var row = document.createElement('div'); row.className = 'game-rank-row' + (r.me ? ' game-rank-me' : '');
    var pos = document.createElement('span'); pos.className = 'game-rank-pos'; pos.textContent = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : (i + 1) + '.';
    var nm = document.createElement('span'); nm.className = 'game-rank-name'; nm.textContent = name;
    var sc = document.createElement('span'); sc.className = 'game-rank-score';
    var txt = r.w + 'G · ' + r.l + 'P' + (r.d ? (' · ' + r.d + 'E') : '');
    if (_rankSel.game) txt = (_rankSel.mode === 'score' ? ('★ ' + r.best + '  ·  ' + txt) : (txt + '  ·  ★ ' + r.best));
    if (solo) txt = '★ ' + r.best;
    sc.textContent = txt;
    row.appendChild(pos); row.appendChild(personAvatar(r.me ? (function() { try { return _myNexoId(); } catch (e) { return ''; } })() : r.nx, name, 36)); row.appendChild(nm); row.appendChild(sc);   // 3140: su círculo de color, como en Contactos
    listEl.appendChild(row);
  });
}
function _openLeaderboard() {
  _closeRank();
  var ov = document.createElement('div'); ov.id = 'game-rank-overlay'; ov.className = 'ttt-overlay game-rank-overlay';
  var panel = document.createElement('div'); panel.className = 'ttt-panel game-rank-panel';
  var head = document.createElement('div'); head.className = 'ttt-head';
  var title = document.createElement('div'); title.className = 'ttt-title'; title.textContent = t('game_ranking_title', '🏆 Ranking');
  head.appendChild(title);
  var listEl = document.createElement('div'); listEl.className = 'game-rank-list';
  var games = [{ v: '', label: t('game_rank_all', 'Todos') }].concat(_catalog().map(function(g) { return { v: g.id, label: g.emoji + ' ' + g.name }; }));
  var segs = document.createElement('div'); segs.className = 'game-rank-segs';
  function redraw() {
    while (segs.firstChild) segs.removeChild(segs.firstChild);
    segs.appendChild(_seg('game-rank-games', games, _rankSel.game, function(v) {
      _rankSel.game = v; if (!v && _rankSel.mode === 'score') _rankSel.mode = 'wins'; redraw();
    }));
    if (!_soloSel()) segs.appendChild(_seg('game-rank-modes', [{ v: 'wins', label: t('game_rank_by_wins', 'Por ganadas') }, { v: 'score', label: t('game_rank_by_score', 'Por puntaje') }], _rankSel.mode, function(v) {
      _rankSel.mode = v; if (v === 'score' && !_rankSel.game) _rankSel.game = games[1] ? games[1].v : ''; redraw();
    }));
    _fillRank(listEl);
  }
  redraw();
  comparteRecord(); comparteDia(); // D-14: el mío, a quien ya jugó conmigo; los suyos van llegando
  var alLlegar = function() { if (!ov.isConnected) { window.removeEventListener('nexo:records', alLlegar); return; } _fillRank(listEl); };
  window.addEventListener('nexo:records', alLlegar);
  var foot = document.createElement('div'); foot.className = 'ttt-foot';
  var close = document.createElement('button'); close.type = 'button'; close.className = 'ttt-close'; close.textContent = t('chat_close', 'Cerrar');
  close.addEventListener('click', function(e) { e.preventDefault(); e.stopPropagation(); _closeRank(); });
  foot.appendChild(close);
  panel.appendChild(head); panel.appendChild(segs); panel.appendChild(listEl); panel.appendChild(foot);
  ov.appendChild(panel);
  ov.addEventListener('click', function(e) { if (e.target === ov) _closeRank(); });
  document.body.appendChild(ov);
}

try { if (typeof window !== 'undefined') {
  window.__nexoCloseGamePicker = function() { _close(); _closeRank(); };
  window.__nexoOpenGamePicker = function(cid) { openGamePicker(cid || _getCurrentContactId()); };
  window.__nexoOpenLeaderboard = function() { _openLeaderboard(); };
} } catch (e) {}
