/**
 * NEXO — Tetris VERSUS (Fase A entretenimiento, pedido del dueño 05-11: «Tetris, primero solo y después basura»).
 *
 * Cada jugador tiene SU tablero; la SEMILLA es COMPARTIDA (el que invita la fija) → los dos reciben la MISMA cola de
 * piezas (justo). Al hacer líneas, le manda «basura» al rival (filas grises con un hueco). Se sincroniza por EVENTOS
 * (no posición a posición): una jugada/efecto es una acción oculta cifrada como cualquier mensaje → aguanta el lag y va
 * por el canal de NEXO (Bluetooth/Wi-Fi/Jump/internet). No hay servidor.
 *
 * Eventos ({type:'nexo_act', act:'game', g:'tetvs', gid, seq, e, ...}):
 *   {e:'start', seed}     el que invita; PRIMER evento de un gid nuevo; fija la semilla compartida.
 *   {e:'garbage', n, h}   «te mando n filas de basura con huecos h[]» (n 1..4, h[k] en 0..9, h.length==n).
 *   {e:'over'}            «perdí (se me llenó el tablero)».
 *   {e:'hola'}, {e:'pau'}, {e:'sig', c}   pausa a mano (abajo); «start» lleva pz:1 si quien invita la entiende.
 *
 * ROBUSTEZ / anti-trampa (se VALIDA SIEMPRE al recibir, nunca se confía en el otro):
 *   - seq por emisor: cada número se acepta UNA vez (deduplica reenvíos de relé). 3223 (dueño 17-11, partida por internet: «envié
 *     29 líneas de basura y solo llegaron 4»): antes se exigía seq ESTRICTAMENTE creciente y se tiraba todo lo que llegaba
 *     desordenado; por el buzón de internet (varios relés, reintentos) los eventos llegan desordenados → se perdía casi toda la
 *     basura. Ahora cuenta aunque llegue tarde; tope de eventos por partida (MAX_EVENTS_IN) como antispam.
 *   - garbage: n en 1..4, h array de n enteros 0..9; techo acumulado de basura por partida (MAX_GARBAGE_ROWS).
 *   - start: solo válido como PRIMER evento de un gid desconocido; seed entero.
 *   - tras el 'over' propio o del rival, se ignora todo lo demás.
 *   - el tablero del rival NUNCA se pinta como HTML; solo se muestra su ESTADO (jugando / perdió) y la basura.
 */
import { ocultoMudo } from './chats_ocultos.js'; // D-11
import { _normId } from './ble_helpers.js';
import { _sendTextTo } from './send.js';
import { _contactName, _getCurrentContactId } from './chat_format.js';
import { _showInfoToast, _altoLibre } from './ui_bits.js';
import { recordGameResult, recordOppScore, recordMyScore } from './game_stats.js';
import { t } from './i18n.js';
// Núcleo PURO reutilizado del modo solo (exportado desde tetris.js sin tocar el solo):
import { COLS, ROWS, COLORS, newGame, tryMove, tryRotate, step, hardDrop, softDrop, addGarbage, serializeGame, restoreGame } from './tetris.js';
import { makeGameSaver, loadGameSaves } from './game_saves.js';
import { botonPausa, botonCerrar, pieAlFinal, capaPausa, cuentaAtras, paraCuenta } from './pausa_juego.js';

var NX_RE = /^nx[0-9a-z]{8}$/;
var GARBAGE_FOR = [0, 1, 2, 3, 4];      // líneas que hago → filas de basura que mando (1→1, 2→2, 3→3, 4→4). #dueño 06-11:
                                        // antes 1 línea mandaba 0 (regla del Tetris competitivo) y parecía roto; en NEXO
                                        // (casual) CADA línea manda basura, para que se vea reflejada en el rival.
var MAX_GARBAGE_ROWS = 60;              // techo acumulado de basura recibida por partida (anti-spam)
var MAX_EVENTS_IN = 400;                // techo de eventos aceptados del rival por partida (anti-spam; seq vistos)
var games = {};                          // gid → estado
var openGid = null;
var loopTimer = null;
// Dueño 08-12: la partida (mi tablero, la basura, los contadores) se guarda y sobrevive a cerrar la app; al volver, «Jugar» con ese
// contacto la retoma donde iba. El rival sigue jugando en tiempo real: lo que mandó mientras tanto llega y se aplica al volver.
var _saver = makeGameSaver('nexo_game_tetvs.json', games, function(g) {
  return { opp: g.opp, seed: g.seed, me: g.me, over: !!g.over, winner: g.winner || '', oppOver: !!g.oppOver, recorded: !!g.recorded, seqOut: g.seqOut | 0,
    seenIn: Object.keys(g.seenIn || {}).slice(-MAX_EVENTS_IN).map(Number), sent: g.sent | 0, recv: g.recv | 0, puede: !!g.puede, pausaYo: !!g.pausaYo, pausaEl: !!g.pausaEl, nPau: g.nPau | 0, G: serializeGame(g.G) };
});

function _newGid() { return 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
function _seed() { return (Math.floor(Math.random() * 0x7fffffff)) >>> 0; }
function _randHoles(n) { var h = []; for (var k = 0; k < n; k++) h.push(Math.floor(Math.random() * COLS)); return h; }

// ---- Envío de un evento (yo contra g.opp) ----
function _send(g, ev) {
  ev.type = 'nexo_act'; ev.act = 'game'; ev.g = 'tetvs'; ev.gid = g.gid; ev.seq = (g.seqOut = (g.seqOut || 0) + 1);
  try { _sendTextTo(g.opp, JSON.stringify(ev), '', true); } catch (e) {}
}
// ---- Pausa a mano (dueño 24-12): se paran los dos tableros y solo reanuda quien pausó. Eventos: pau | sig {c}. Una versión vieja no los
// entiende y seguiría jugando: por eso el que invita dice pz en «start», el invitado contesta «hola», y sin eso el botón no sale (g.puede).
function _parado(g) { return !!(g.pausaYo || g.pausaEl || g.cuenta); }
function _pausa(g) {
  if (g.over || !g.puede || (g.pausaEl && !g.pausaYo)) return;
  g.pausaYo = !g.pausaYo; _send(g, g.pausaYo ? { e: 'pau' } : { e: 'sig', c: 1 });
  if (g.pausaYo) paraCuenta(g); else if (!g.pausaEl) _cuenta(g);
  _saver.now(); _render(g);
}
function _cuenta(g) { if (openGid === g.gid) cuentaAtras(g, function() { _render(g); }); }
function _capa(ov, g) {
  var o = g.over ? null : g.pausaYo ? { texto: t('game_paused', '⏸ En pausa'), sigue: function() { _pausa(g); } }
    : g.pausaEl ? { texto: t('duelo_pausa_el', '{n} puso pausa').replace('{n}', function() { return g.oppName; }), nueva: function() { g.over = true; g.recorded = true; _closeOverlay(); _startFresh(g.opp); } }
    : g.cuenta ? { num: g.cuenta } : null;
  capaPausa(ov.querySelector('.tetris-board-wrap'), o);
  ov.querySelector('.tetris-pad').classList.toggle('pausa-quieto', !!o);
  var b = ov.querySelector('.duelo-p'); b.style.display = g.puede && !g.over ? '' : 'none';
  b.textContent = g.pausaYo ? '▶' : '⏸'; b.disabled = !!g.pausaEl && !g.pausaYo; b.setAttribute('aria-label', g.pausaYo ? t('game_resume', '▶ Reanudar') : t('game_pause', 'Pausa'));
}
function _dropInterval(level) { return Math.max(140, 800 - level * 70); }

// ---- Loop de caída de MI tablero ----
function _startLoop() {
  if (loopTimer) { clearInterval(loopTimer); loopTimer = null; }
  var tick = function () {
    var g = games[openGid]; if (!g || g.over) { if (loopTimer) { clearInterval(loopTimer); loopTimer = null; } return; }
    if (!_parado(g)) _afterPlay(g, function () { step(g.G); });
    clearInterval(loopTimer); loopTimer = setInterval(tick, _dropInterval(g.G.level));
  };
  var g0 = games[openGid]; if (g0 && !g0.over) loopTimer = setInterval(tick, _dropInterval(g0.G.level));
}

// Hace una jugada en MI tablero y, DESPUÉS, mira si hice líneas (→ mando basura) o si perdí (→ mando 'over').
function _afterPlay(g, fn) {
  if (g.over || !g.G || g.G.over) return;
  var linesBefore = g.G.lines;
  fn();
  var delta = g.G.lines - linesBefore;
  if (delta > 0) {
    var n = GARBAGE_FOR[Math.min(delta, 4)] || 0;
    if (n > 0) { var h = _randHoles(n); g.sent = (g.sent || 0) + n; _send(g, { e: 'garbage', n: n, h: h }); }
  }
  if (g.G.over && !g.over) _lose(g);          // me llené → pierdo
  if (delta > 0 || g.over) _saver.now(); else _saver.soon(3000);
  if (openGid === g.gid) _render(g);
}

function _lose(g) {
  if (g.over) return;
  g.over = true; g.winner = g.oppOver ? 'me' : 'opp';   // si el rival ya había perdido, gano yo; si no, pierdo
  _send(g, { e: 'over', s: _myScore(g) });   // dueño 07-12: con mis puntos, para su clasificación
  _finishRecord(g);
}
function _myScore(g) { return (g.G && g.G.score) | 0; }
function _oppScoreOf(act) { var v = act && act.s; return (typeof v === 'number' && isFinite(v) && v >= 0 && v <= 10000000) ? Math.floor(v) : null; }
function _finishRecord(g, oppScore) {
  if (g.recorded) return; g.recorded = true;
  try { recordGameResult(g.opp, 'tetvs', g.winner === 'me' ? 'win' : (g.winner === 'draw' ? 'draw' : 'loss'), _myScore(g), oppScore); } catch (e) {}
}

// ---- Recepción + validación ----
export function tetrisVersusOnAction(senderNx, act) {
  if (!act || act.g !== 'tetvs' || !act.gid) return;
  var S = _normId(senderNx); if (!NX_RE.test(S)) return;
  var gid = String(act.gid).slice(0, 48);
  var seq = (typeof act.seq === 'number' && isFinite(act.seq)) ? act.seq : -1;
  var g = games[gid];

  if (act.e === 'start') {
    if (g) return;                                   // start solo crea una partida NUEVA
    var seed = (typeof act.seed === 'number' && isFinite(act.seed)) ? (act.seed >>> 0) : null;
    if (seed === null) return;
    Object.keys(games).forEach(function (k) { var x = games[k]; if (x.opp === S && x.pausaYo && !x.over) { x.over = true; x.recorded = true; } }); // se cansó de mi pausa y empezó otra: aquella no cuenta
    g = games[gid] = _mkGame(gid, S, seed, 'Y');     // yo soy el invitado; la semilla la fijó el que invita
    if (seq >= 1) _seen(g, seq);
    if (act.pz === 1) { g.puede = true; _send(g, { e: 'hola' }); }
    _notify(g, true);
    return;
  }
  if (!g) return;                                    // garbage/over de una partida que no tengo → ignoro
  if (_normId(g.opp) !== S) return;                  // solo el rival de ESA partida
  if (!(seq >= 1) || Math.floor(seq) !== seq) return;
  if ((g.seenIn && g.seenIn[seq]) || g.seenCount >= MAX_EVENTS_IN * (act.e === 'pau' || act.e === 'sig' ? 2 : 1)) return; // repetido (reenvío de relé) o antispam; desordenado SÍ entra (3223)
  if (g.over && act.e !== 'over' && act.e !== 'fin') return;   // ya terminó para mí (el «fin» con sus puntos llega después)
  // Importante: el seq se marca como visto SOLO con un evento VÁLIDO; así un evento mal formado no «quema» ese número.

  if (act.e === 'hola') { _seen(g, seq); g.puede = true; _saver.soon(3000); _render(g); return; }
  if (act.e === 'pau' || act.e === 'sig') {
    _seen(g, seq); if (seq <= (g.nPau | 0)) return;   // llegó tarde: manda el último
    g.nPau = seq; g.pausaEl = act.e === 'pau';
    if (g.pausaEl) paraCuenta(g); else if (act.c === 1 && !g.pausaYo) _cuenta(g);
    _saver.now(); _render(g); return;
  }
  if (act.e === 'garbage') {
    var n = act.n;
    if (typeof n !== 'number' || n < 1 || n > 4) return;
    var h = act.h;
    if (!Array.isArray(h) || h.length !== n) return;
    for (var k = 0; k < n; k++) { if (typeof h[k] !== 'number' || h[k] < 0 || h[k] >= COLS) return; }
    _seen(g, seq);
    if ((g.recv || 0) + n > MAX_GARBAGE_ROWS) return;   // techo anti-spam (seq consumido, basura ignorada)
    g.recv = (g.recv || 0) + n;
    if (!g.over && g.G) {
      _afterPlay(g, function () { addGarbage(g.G, n, h); });  // la basura puede llenarme → _afterPlay detecta el over
    }
    if (openGid === g.gid) _render(g);
    return;
  }
  if (act.e === 'over') {
    _seen(g, seq);
    g.oppOver = true;
    var os = _oppScoreOf(act);
    if (!g.over) {                                   // el rival perdió y yo seguía vivo → gano; le mando mis puntos (dueño 07-12)
      g.over = true; g.winner = 'me'; _finishRecord(g, os);
      _send(g, { e: 'fin', s: _myScore(g) });
    } else if (os !== null) { try { recordOppScore(g.opp, 'tetvs', os); } catch (e) {} }
    if (openGid === g.gid) _render(g);
    _notify(g, false);
    return;
  }
  if (act.e === 'fin') {                             // los puntos del que ganó, al terminar (dueño 07-12)
    var fs = _oppScoreOf(act); if (fs === null) return;
    _seen(g, seq);
    try { recordOppScore(g.opp, 'tetvs', fs); } catch (e) {}
    return;
  }
}

function _seen(g, seq) { var m = g.seenIn || (g.seenIn = {}); if (!m[seq]) { m[seq] = 1; g.seenCount = (g.seenCount || 0) + 1; } }

function _mkGame(gid, opp, seed, me) {
  return { gid: gid, opp: _normId(opp), oppName: _contactName(opp), seed: seed, G: newGame(seed), me: me,
    over: false, winner: '', oppOver: false, recorded: false, seqOut: 0, seenIn: {}, seenCount: 0, sent: 0, recv: 0, autoOpenPending: false };
}

// ---- Avisos (igual criterio que connect4) ----
function _notify(g, isNew) {
  // #dueño 07-11: señal COMÚN de invitación entrante (igual que connect4) → pausa un juego en solitario en curso.
  if (isNew) { try { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('nexo:game:invite', { detail: { g: 'tetvs', from: g.opp } })); } catch (e) {} }
  if (openGid === g.gid) { _render(g); return; }
  var cur = _normId(_getCurrentContactId());
  var visible = (typeof document === 'undefined' || document.visibilityState !== 'hidden');
  if (cur === _normId(g.opp) && visible && isNew) { _openOverlay(g.gid); return; }
  if (!g.over) g.autoOpenPending = true;
  var msg = isNew ? ('🧱 ' + g.oppName + t('chat_tvs_invited', ' te retó a Bloques versus'))
    : (g.over ? (t('chat_tvs_with', '🧱 Bloques versus con ') + g.oppName + ': ' + _endText(g)) : '🧱 ' + g.oppName);
  if (ocultoMudo(g.opp)) return; // D-11
  if (!visible) _fireGameNotif(g, msg);
  else { try { _showInfoToast(msg, 3200); } catch (e) {} }
}
function _fireGameNotif(g, text) {
  try {
    var pl = (typeof window !== 'undefined' && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null;
    if (pl && typeof pl.notifyMessage === 'function') pl.notifyMessage({ chatId: _normId(g.opp), name: g.oppName, msgId: 'game_tvs_' + g.gid, text: text, count: 1 }).catch(function () {});
  } catch (e) {}
}
function _endText(g) { return g.over ? (g.winner === 'me' ? t('chat_ttt_won', 'ganaste 🎉') : t('chat_ttt_lost', 'perdiste')) : ''; }

// ---- Overlay: MI tablero (canvas) + estado del rival. NO se pinta el tablero del rival. ----
function _openOverlay(gid) {
  var g = games[gid]; if (!g) return;
  g.autoOpenPending = false;
  _closeOverlay();
  openGid = gid;
  var ov = document.createElement('div'); ov.id = 'tvs-overlay'; ov.className = 'tetris-overlay';
  var panel = document.createElement('div'); panel.className = 'tetris-panel';
  var head = document.createElement('div'); head.className = 'tetris-head';
  var title = document.createElement('div'); title.className = 'tetris-title'; title.textContent = t('chat_tvs_title', 'Bloques versus');
  var stat = document.createElement('div'); stat.className = 'tetris-stat tvs-stat';
  head.appendChild(title); head.appendChild(stat); head.appendChild(botonPausa(function() { _pausa(g); })); head.appendChild(botonCerrar(_closeOverlay));
  var boardWrap = document.createElement('div'); boardWrap.className = 'tetris-board-wrap';
  var canvas = document.createElement('canvas'); canvas.className = 'tetris-canvas'; boardWrap.appendChild(canvas);
  var pad = document.createElement('div'); pad.className = 'tetris-pad';
  function mkBtn(label, cls, voz, fn) {
    var b = document.createElement('button'); b.type = 'button'; b.className = 'tetris-btn ' + cls; b.textContent = label; b.setAttribute('aria-label', voz);
    b.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); var gg = games[openGid]; if (!gg || gg.over || _parado(gg)) return; _afterPlay(gg, fn.bind(null, gg)); });
    return b;
  }
  pad.appendChild(mkBtn('◀', 'tl', t('game_k_izq', 'Izquierda'), function (gg) { tryMove(gg.G, -1, 0); }));
  pad.appendChild(mkBtn('⟳', 'tr', t('game_k_gir', 'Girar'), function (gg) { tryRotate(gg.G); }));
  pad.appendChild(mkBtn('▶', 'tl', t('game_k_der', 'Derecha'), function (gg) { tryMove(gg.G, 1, 0); }));
  pad.appendChild(mkBtn('⬇', 'td', t('game_k_baj', 'Bajar'), function (gg) { softDrop(gg.G); }));
  pad.appendChild(mkBtn('⤓', 'thd', t('game_k_sol', 'Soltar'), function (gg) { hardDrop(gg.G); }));
  var foot = document.createElement('div'); foot.className = 'tetris-foot';
  var again = document.createElement('button'); again.type = 'button'; again.className = 'tetris-again'; again.style.display = 'none'; again.textContent = t('chat_ttt_new_game', 'Nueva partida');
  again.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); var opp = g.opp; _closeOverlay(); _startFresh(opp); });
  var close = document.createElement('button'); close.type = 'button'; close.className = 'tetris-close'; close.textContent = t('chat_close', 'Cerrar');
  close.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); _closeOverlay(); });
  foot.appendChild(again); foot.appendChild(close);
  panel.appendChild(head); panel.appendChild(boardWrap); panel.appendChild(pad); panel.appendChild(foot);
  ov.appendChild(panel);
  ov.addEventListener('click', function (e) { if (e.target === ov) _closeOverlay(); });
  document.body.appendChild(ov);
  ov._key = function (e) {
    var gg = games[openGid]; if (!gg || gg.over || _parado(gg)) return;
    if (e.key === 'ArrowLeft') _afterPlay(gg, function () { tryMove(gg.G, -1, 0); });
    else if (e.key === 'ArrowRight') _afterPlay(gg, function () { tryMove(gg.G, 1, 0); });
    else if (e.key === 'ArrowUp') _afterPlay(gg, function () { tryRotate(gg.G); });
    else if (e.key === 'ArrowDown') _afterPlay(gg, function () { softDrop(gg.G); });
    else if (e.key === ' ') { e.preventDefault(); _afterPlay(gg, function () { hardDrop(gg.G); }); }
  };
  window.addEventListener('keydown', ov._key);
  _sizeCanvas(canvas);
  window.addEventListener('resize', ov._resize = function () { _sizeCanvas(canvas); _render(g); });
  _render(g);
  _startLoop();
}
function _sizeCanvas(canvas) {
  var wrap = canvas.parentNode; if (!wrap) return;
  var vw = (typeof window !== 'undefined' && window.innerWidth) || 360;
  var vh = _altoLibre();
  var wrapW = wrap.clientWidth || 0;
  var availW = wrapW > 40 ? wrapW : Math.min(vw - 28, 460);
  var ov = document.getElementById('tvs-overlay'), availH = Math.max(260, vh - (ov && ov.classList.contains('juego-fin') ? 256 : 206));
  var cell = Math.max(14, Math.floor(Math.min(availW / COLS, availH / ROWS)));
  var dpr = Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, 2);
  canvas.width = cell * COLS * dpr; canvas.height = cell * ROWS * dpr;
  canvas.style.width = (cell * COLS) + 'px'; canvas.style.height = (cell * ROWS) + 'px';
  canvas._cell = cell; canvas._dpr = dpr;
}
function _render(g) {
  var ov = document.getElementById('tvs-overlay'); if (!ov || openGid !== g.gid) return;
  if (pieAlFinal(ov, g.over)) _sizeCanvas(ov.querySelector('.tetris-canvas'));
  _capa(ov, g);
  var stat = ov.querySelector('.tvs-stat');
  if (stat) {
    var rival = g.oppOver ? (t('chat_tvs_rival', 'Rival: ') + '💀') : (t('chat_tvs_rival', 'Rival: ') + '🎮');
    stat.textContent = (g.over ? _endText(g) : (t('game_tetris_lines', 'Líneas ') + g.G.lines)) + ' · ' + rival + ' · ' + t('chat_tvs_sent', 'enviada ') + (g.sent || 0) + ' / ' + t('chat_tvs_recv', 'recibida ') + (g.recv || 0);
  }
  var canvas = ov.querySelector('.tetris-canvas');
  var ctx = canvas && canvas.getContext && canvas.getContext('2d'); if (!ctx) { _renderAgain(ov, g); return; }  // jsdom: sin canvas
  var cell = canvas._cell || 14, dpr = canvas._dpr || 1; ctx.save(); ctx.scale(dpr, dpr);
  ctx.fillStyle = '#0a1020'; ctx.fillRect(0, 0, COLS * cell, ROWS * cell);
  ctx.strokeStyle = 'rgba(255,255,255,0.05)';
  var G = g.G, r, c;
  for (r = 0; r < ROWS; r++) for (c = 0; c < COLS; c++) { if (G.grid[r][c]) _cell(ctx, c, r, cell, COLORS[G.grid[r][c]] || '#6b7280'); else ctx.strokeRect(c * cell + 0.5, r * cell + 0.5, cell - 1, cell - 1); }
  if (G.piece && !G.over) { var p = G.piece; for (var pr = 0; pr < p.m.length; pr++) for (var pc = 0; pc < p.m[pr].length; pc++) if (p.m[pr][pc]) _cell(ctx, p.x + pc, p.y + pr, cell, COLORS[p.type]); }
  if (g.over) {
    ctx.fillStyle = 'rgba(0,0,0,0.72)'; ctx.fillRect(0, 0, COLS * cell, ROWS * cell);
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = 'bold ' + Math.floor(cell * 1.2) + 'px sans-serif';
    ctx.fillText(g.winner === 'me' ? t('chat_ttt_won', 'ganaste 🎉') : t('chat_ttt_lost', 'perdiste'), COLS * cell / 2, ROWS * cell / 2);
  }
  ctx.restore();
  _renderAgain(ov, g);
}
function _renderAgain(ov, g) { var again = ov.querySelector('.tetris-foot .tetris-again'); if (again) again.style.display = g.over ? '' : 'none'; }
function _cell(ctx, c, r, cell, color) {
  if (r < 0) return;
  ctx.fillStyle = color; ctx.fillRect(c * cell + 1, r * cell + 1, cell - 2, cell - 2);
  ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fillRect(c * cell + 1, r * cell + 1, cell - 2, Math.max(2, (cell - 2) * 0.28));
}
// Dueño 08-12: los puntos de una partida a medias (la cierro o la app se va a segundo plano, donde Android puede matarla)
// cuentan para MI mejor puntaje contra ese rival; ganada/perdida se apunta solo al terminar.
function _keepMyScore(g) { if (g && !g.over && _myScore(g) > 0) { try { recordMyScore(g.opp, 'tetvs', _myScore(g)); } catch (e) {} } }
function _closeOverlay() {
  var gc = openGid && games[openGid];
  if (gc) { _keepMyScore(gc); paraCuenta(gc); if (gc.pausaYo && !gc.over) { gc.pausaYo = false; _send(gc, { e: 'sig' }); } } // cerrar no deja al otro parado
  if (loopTimer) { clearInterval(loopTimer); loopTimer = null; }
  if (openGid) _saver.now();
  var ov = document.getElementById('tvs-overlay');
  if (ov) { try { window.removeEventListener('keydown', ov._key); window.removeEventListener('resize', ov._resize); } catch (e) {} if (ov.parentNode) ov.parentNode.removeChild(ov); }
  openGid = null;
}

// ---- Entradas ----
function _startFresh(cid) {
  cid = _normId(cid);
  if (!NX_RE.test(cid)) { _showInfoToast(t('chat_ttt_two_people', 'Los juegos son entre dos personas (abre el chat de un contacto)'), 2500); return; }
  var gid = _newGid(), seed = _seed();
  var g = games[gid] = _mkGame(gid, cid, seed, 'R');
  _send(g, { e: 'start', seed: seed, pz: 1 });     // invito: le mando la semilla compartida
  _openOverlay(gid);
}
export function openTetrisVersusForContact(cid) {
  cid = _normId(cid);
  if (!NX_RE.test(cid)) { _showInfoToast(t('chat_ttt_two_people', 'Los juegos son entre dos personas (abre el chat de un contacto)'), 2500); return; }
  var live = null;
  Object.keys(games).forEach(function (k) { var gg = games[k]; if (_normId(gg.opp) === cid && !gg.over) live = gg; });
  if (live) _openOverlay(live.gid); else _startFresh(cid);
}

function _fromPlain(gid, o) {
  if (!o || typeof o !== 'object' || typeof o.seed !== 'number') return null;
  var opp = _normId(o.opp); if (!NX_RE.test(opp) || (o.me !== 'R' && o.me !== 'Y')) return null;
  var G = restoreGame(o.G); if (!G || (G.seed >>> 0) !== (o.seed >>> 0)) return null;
  var g = _mkGame(gid, opp, o.seed >>> 0, o.me);
  g.G = G; g.over = !!o.over; g.winner = typeof o.winner === 'string' ? o.winner : ''; g.oppOver = !!o.oppOver; g.recorded = !!o.recorded;
  g.seqOut = Math.max(0, o.seqOut | 0); g.sent = Math.max(0, o.sent | 0); g.recv = Math.max(0, Math.min(MAX_GARBAGE_ROWS, o.recv | 0));
  g.puede = o.puede === true; g.pausaYo = o.pausaYo === true; g.pausaEl = o.pausaEl === true; g.nPau = Math.max(0, o.nPau | 0);
  (Array.isArray(o.seenIn) ? o.seenIn : []).slice(-MAX_EVENTS_IN).forEach(function(q) { if (typeof q === 'number' && q >= 1) _seen(g, q); });
  return g;
}
var _loadP = null;
export function tetrisVersusLoadSaved() { if (!_loadP) _loadP = loadGameSaves('nexo_game_tetvs.json', games, _fromPlain); return _loadP; }
try { if (typeof window !== 'undefined') setTimeout(function() { tetrisVersusLoadSaved(); }, 0); } catch (e) {}

function _autoOpenForContact(cid) {
  cid = _normId(cid);
  if (!NX_RE.test(cid) || openGid) return;
  var pend = null;
  Object.keys(games).forEach(function (k) { var g = games[k]; if (_normId(g.opp) === cid && !g.over && g.autoOpenPending) pend = g; });
  if (pend) setTimeout(function () { if (!openGid && games[pend.gid] && games[pend.gid].autoOpenPending) _openOverlay(pend.gid); }, 350);
}
try {
  if (typeof window !== 'undefined') {
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') Object.keys(games).forEach(function (k) { _keepMyScore(games[k]); }); });
    window.addEventListener('nexo:ble:openChat', function (e) { var d = (e && e.detail) || {}; _autoOpenForContact(d.contactId || (d.contact && (d.contact.nexoId || d.contact.deviceUUID || d.contact.id)) || ''); });
  }
} catch (e) {}

// ---- Ganchos de prueba (tests/sim/tetvs.js): jugar por eventos sin depender del canvas ----
try {
  if (typeof window !== 'undefined') {
    window.__nexoTvsStart = function (cid) { _startFresh(cid); return Object.keys(games).filter(function (k) { return _normId(games[k].opp) === _normId(cid); }).pop(); };
    window.__nexoTvsGidFor = function (cid) { var r = null; Object.keys(games).forEach(function (k) { if (_normId(games[k].opp) === _normId(cid)) r = k; }); return r; };
    window.__nexoTvsAddScore = function (gid, n) { var g = games[gid]; if (g && g.G && !g.over) g.G.score += n | 0; };
    window.__nexoTvsState = function (gid) { var g = games[gid]; return g ? { seed: g.seed, score: g.G.score | 0, lines: g.G.lines, over: g.over, winner: g.winner, oppOver: g.oppOver, sent: g.sent, recv: g.recv, next: g.G.nextType, filled: g.G.grid.reduce(function (a, row) { return a + row.filter(function (c) { return !!c; }).length; }, 0) } : null; };
    // Simula que hice k líneas (sin depender del canvas): sube G.lines → _afterPlay manda la basura correspondiente.
    window.__nexoTvsClearLines = function (gid, k) { var g = games[gid]; if (!g) return; _afterPlay(g, function () { g.G.lines += k; }); };
    window.__nexoTvsTopOut = function (gid) { var g = games[gid]; if (!g) return; _afterPlay(g, function () { g.G.over = true; }); };
    window.__nexoTvsPendingFor = function (cid) { var r = false; Object.keys(games).forEach(function (k) { var g = games[k]; if (_normId(g.opp) === _normId(cid) && !g.over && g.autoOpenPending) r = true; }); return r; };
    window.__nexoTvsPieza = function (gid) { var g = games[gid]; return g ? [g.G.piece, g.G.grid] : null; };
    window.__nexoTvsOnAction = tetrisVersusOnAction;  // inyectar un evento crudo (prueba de la validación anti-trampa)
    window.__nexoCloseTvs = function () { _closeOverlay(); };
  }
} catch (e) {}
