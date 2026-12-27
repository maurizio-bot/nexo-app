/**
 * NEXO — Salón de juegos (Fase A, pedido del dueño 05-11). Un pequeño selector que se abre desde el menú de adjuntar
 * del chat (🎮 Jugar) y, al elegir un juego, lo arranca con el contacto del chat actual. Cada juego vive en su módulo
 * (ttt.js, tenis.js, …) y es asíncrono/cifrado sobre el canal que ya existe. Sin servidor.
 */
import { openTetris } from './tetris.js';
import { openTetrisVersusForContact } from './tetris_versus.js';
import { _getCurrentContactId, _contactName, _myNexoId } from './chat_format.js';
import { _normId } from './ble_helpers.js';
import { _showInfoToast } from './ui_bits.js';
import { headToHead } from './game_stats.js';
import { t, getLang } from './i18n.js';
import { openTenis } from './tenis.js'; import { openLaberinto } from './laberinto.js'; // D-21
import { myTetrisBest, openReto, myDia, comparteRecords, tablaDe } from './game_records.js'; // D-14, D-21
import { personAvatar } from './person_avatar.js';

var NX_RE = /^nx[0-9a-z]{8}$/;

// Catálogo de juegos disponibles. Agregar uno es una línea más acá. (Tres en raya se escondió el 05-11; ttt.js queda por compatibilidad con
// partidas en curso. Conecta 4 se quitó de la app el 25-12, dueño: «el juego más aburrido».)
// `solo:true` = juego de 1 jugador (no necesita contacto; el picker se abre desde un chat pero se ignora el contacto).
function _catalog() {
  return [
    { id: 'tetris', emoji: '🧩', name: t('game_tetris_name', 'Bloques'), open: function() { openTetris(); }, solo: true, best: myTetrisBest },
    { id: 'tetvs', emoji: '🧱', name: t('game_tetvs_name', 'Bloques versus'), open: openTetrisVersusForContact },
    { id: 'tenis', emoji: '🎾', name: t('game_ten_t', 'Tenis versus'), open: openTenis }, // D-21
    { id: 'lab', emoji: '🐙', name: t('game_lab_t', 'Laberinto versus'), open: openLaberinto },
    { id: 'dia', emoji: '📅', name: t('game_dia_t', 'Reto de hoy'), open: function() { openReto(); }, solo: true, best: myDia }, // D-21
  ];
}

// El 📅 de los teléfonos dice siempre «17 de julio» (dueño 25-12): el reto lleva una hoja de calendario con el día de hoy
function _hojaHoy() {
  var d = new Date(), h = document.createElement('span'), m = document.createElement('span'), n = document.createElement('span'), mes = '';
  try { mes = d.toLocaleDateString(getLang(), { month: 'short' }).replace(/[.\u0970]/g, ''); } catch (e) { mes = String(d.getMonth() + 1); }
  h.className = 'game-dia'; h.setAttribute('aria-hidden', 'true'); m.className = 'game-dia-m'; m.textContent = mes.toUpperCase(); n.className = 'game-dia-n'; n.textContent = String(d.getDate());
  h.appendChild(m); h.appendChild(n); return h;
}
function _simbolo(el, g) { if (g.id === 'dia') el.appendChild(_hojaHoy()); else el.appendChild(document.createTextNode(g.emoji)); }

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
    var em = document.createElement('span'); em.className = 'game-pick-emoji'; _simbolo(em, game);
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
  // D-14: cada juego y la clasificación, con su símbolo
  var rank = document.createElement('button'); rank.type = 'button'; rank.className = 'game-pick-item game-rank-open';
  var rem = document.createElement('span'); rem.className = 'game-pick-emoji'; rem.textContent = '🏆';
  var rnm = document.createElement('span'); rnm.className = 'game-pick-name'; rnm.textContent = t('game_ranking', '🏆 Clasificación').replace(/^🏆\s*/, '');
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
// Dueño 24-12: una pestaña por juego (Tetris de uno, la primera; el versus es otro), por mejor puntaje, con mis contactos aunque no hayan
// jugado conmigo (game_records.js). Yo salgo como una fila más. En los juegos de dos, detrás, G ganadas · P perdidas (· E empates).
var _rankSel = { game: 'tetris' };
function _closeRank() { try { var ov = document.getElementById('game-rank-overlay'); if (ov && ov.parentNode) ov.parentNode.removeChild(ov); } catch (e) {} }
function _seg(cls, items, cur, onPick) {
  var bar = document.createElement('div'); bar.className = 'game-rank-seg ' + cls;
  items.forEach(function(it) {
    var b = document.createElement('button'); b.type = 'button'; b.className = 'game-rank-segbtn' + (it.v === cur ? ' on' : '');
    b.setAttribute('data-v', it.v); if (it.g) { _simbolo(b, it.g); b.appendChild(document.createTextNode(' ' + it.g.name)); } else b.textContent = it.label;
    b.addEventListener('click', function(e) { e.preventDefault(); e.stopPropagation(); onPick(it.v); });
    bar.appendChild(b);
  });
  return bar;
}
function _fillRank(listEl) {
  while (listEl.firstChild) listEl.removeChild(listEl.firstChild);
  var rows = tablaDe(_rankSel.game);
  if (!rows.length) {
    var empty = document.createElement('div'); empty.className = 'game-rank-empty'; empty.textContent = _rankSel.game === 'dia' ? t('game_dia_v', 'Nadie ha jugado el reto de hoy. ¡Estrénalo!') : t('game_rank_empty', 'Aún no hay partidas. ¡Reta a un contacto!');
    listEl.appendChild(empty);
    return;
  }
  rows.forEach(function(r, i) {
    var name = r.me ? t('game_you', 'Tú') : r.name;
    var row = document.createElement('div'); row.className = 'game-rank-row' + (r.me ? ' game-rank-me' : '');
    var pos = document.createElement('span'); pos.className = 'game-rank-pos'; pos.textContent = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : (i + 1) + '.';
    var nm = document.createElement('span'); nm.className = 'game-rank-name'; nm.textContent = name;
    var sc = document.createElement('span'); sc.className = 'game-rank-score';
    var txt = '★ ' + r.best + (r.w + r.l + r.d > 0 ? '  ·  ' + r.w + 'G · ' + r.l + 'P' + (r.d ? ' · ' + r.d + 'E' : '') : '');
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
  var title = document.createElement('div'); title.className = 'ttt-title'; title.textContent = t('game_ranking_title', '🏆 Clasificación');
  head.appendChild(title);
  var listEl = document.createElement('div'); listEl.className = 'game-rank-list';
  var games = _catalog().map(function(g) { return { v: g.id, g: g }; });
  var segs = document.createElement('div'); segs.className = 'game-rank-segs';
  function redraw() {
    while (segs.firstChild) segs.removeChild(segs.firstChild);
    segs.appendChild(_seg('game-rank-games', games, _rankSel.game, function(v) { _rankSel.game = v; redraw(); }));
    _fillRank(listEl);
  }
  redraw();
  comparteRecords(); // las mías, a quien le falten; las suyas van llegando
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
