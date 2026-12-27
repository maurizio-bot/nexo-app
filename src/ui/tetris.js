/**
 * NEXO — Tetris (Fase A entretenimiento, pedido del dueño 05-11: «Tetris, primero solo y después basura»).
 *
 * MODO SOLO (este archivo): juego de bloques que caen, 10×20, con puntaje/líneas/nivel y CLASIFICACIÓN local (mejores
 * puntajes en el teléfono). Canvas tipo arcade (mismo enfoque que nexo_game.js). Más adelante: modo VERSUS (cada uno su
 * tablero; al hacer líneas se le manda «basura» al otro) — eso se sincroniza por EVENTOS (mensajes), no posición a
 * posición, así que encaja con el canal de NEXO y aguanta el lag; por eso el estado del juego vive separado del dibujo.
 *
 * La LÓGICA (rejilla, piezas, rotación, líneas, game over) está desacoplada del CANVAS y de los temporizadores, para
 * poder probarla en el simulador (jsdom no dibuja canvas) con los ganchos __nexoTetris* de forma determinista (semilla).
 */
import { _showInfoToast, _altoLibre } from './ui_bits.js';
import { t } from './i18n.js';
import { botonPausa, botonCerrar, pieAlFinal } from './pausa_juego.js';

var COLS = 10, ROWS = 20;
var LB_KEY = 'nexo_tetris_scores_v1';
// Colores clásicos de Tetris (reconocibles) sobre tablero oscuro.
var COLORS = { I: '#22d3ee', O: '#facc15', T: '#a855f7', S: '#22c55e', Z: '#ef4444', J: '#3b82f6', L: '#f97316', G: '#6b7280' }; // G = basura (gris) del modo versus
var SHAPES = {
  I: [[0, 0, 0, 0], [1, 1, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0]],
  J: [[1, 0, 0], [1, 1, 1], [0, 0, 0]],
  L: [[0, 0, 1], [1, 1, 1], [0, 0, 0]],
  O: [[1, 1], [1, 1]],
  S: [[0, 1, 1], [1, 1, 0], [0, 0, 0]],
  T: [[0, 1, 0], [1, 1, 1], [0, 0, 0]],
  Z: [[1, 1, 0], [0, 1, 1], [0, 0, 0]],
};
var TYPES = ['I', 'J', 'L', 'O', 'S', 'T', 'Z'];
var LINE_SCORE = [0, 100, 300, 500, 800];

// ---------- Clasificación local ----------
export function loadScores() {
  try { var a = JSON.parse(localStorage.getItem(LB_KEY) || '[]'); return Array.isArray(a) ? a.filter(function(e) { return e && typeof e.score === 'number'; }) : []; } catch (e) { return []; }
}
// Dueño 08-12 («cerré la partida sin terminarla y no se guardó el puntaje»): antes solo se guardaba al GAME OVER. Ahora cada
// partida tiene su id y se guarda (se ACTUALIZA, sin duplicar) también al cerrarla a medias y al irse la app a segundo plano
// (de ahí la puede matar Android sin otro aviso). force: guardar aunque sean 0 puntos (fin de partida, como antes).
// D-21: RETO DE HOY: una partida con las piezas del día (G.dia = AAAAMMDD, la misma semilla para todos). No toca la partida guardada ni la
// clasificación del Tetris: cuenta el mejor puntaje de hoy (game_records.js lo comparte).
var DIA_KEY = 'nexo_tetris_dia';
export function loadDia(dia) { try { var o = JSON.parse(localStorage.getItem(DIA_KEY) || 'null'); return o && o.d === dia && o.s > 0 ? o.s | 0 : 0; } catch (e) { return 0; } }
export function ultimoDia() { try { var o = JSON.parse(localStorage.getItem(DIA_KEY) || 'null'); return o && o.d > 0 && o.s > 0 ? o : null; } catch (e) { return null; } } // el último reto jugado
function _saveDia(G) {
  var s = Math.max(0, Math.floor(G.score) || 0), ya = loadDia(G.dia), hoy = 0;
  try { hoy = (JSON.parse(localStorage.getItem(DIA_KEY) || 'null') || {}).d | 0; } catch (e) {}
  if (s > ya && G.dia >= hoy) { ya = s; try { localStorage.setItem(DIA_KEY, JSON.stringify({ d: G.dia, s: s })); } catch (e) {} } // acabar el de ayer no borra el de hoy
  if (ya > 0) try { window.dispatchEvent(new CustomEvent('nexo:dia:fin', { detail: { dia: G.dia } })); } catch (e) {}
  return ya > 0 ? [{ score: ya }] : [];
}
function saveRun(G, force) {
  if (G && G.dia) return _saveDia(G);
  if (!G || (!force && !(G.score > 0))) return loadScores();
  if (!G.runId) G.runId = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  var id = G.runId;
  var list = loadScores().filter(function(e) { return e.id !== id; });
  list.push({ id: id, score: Math.max(0, Math.floor(G.score) || 0), lines: Math.max(0, Math.floor(G.lines) || 0), ts: Date.now() });
  list.sort(function(a, b) { return b.score - a.score; });
  list = list.slice(0, 10);
  try { localStorage.setItem(LB_KEY, JSON.stringify(list)); } catch (e) {}
  return list;
}

// ---------- RNG con semilla (para pruebas deterministas) ----------
function mulberry32(a) { return function() { a |= 0; a = a + 0x6D2B79F5 | 0; var tt = Math.imul(a ^ a >>> 15, 1 | a); tt = tt + Math.imul(tt ^ tt >>> 7, 61 | tt) ^ tt; return ((tt ^ tt >>> 14) >>> 0) / 4294967296; }; }

// ---------- Lógica pura (sin canvas, sin timers) ----------
function emptyGrid() { var g = []; for (var r = 0; r < ROWS; r++) { var row = []; for (var c = 0; c < COLS; c++) row.push(''); g.push(row); } return g; }
function matCopy(m) { return m.map(function(row) { return row.slice(); }); }
function rotCW(m) { var n = m.length, o = []; for (var r = 0; r < n; r++) { o.push([]); for (var c = 0; c < n; c++) o[r].push(m[n - 1 - c][r]); } return o; }

function collide(G, m, px, py) {
  for (var r = 0; r < m.length; r++) for (var c = 0; c < m[r].length; c++) {
    if (!m[r][c]) continue;
    var x = px + c, y = py + r;
    if (x < 0 || x >= COLS || y >= ROWS) return true;
    if (y >= 0 && G.grid[y][x]) return true;
  }
  return false;
}
function nextFromBag(G) {
  if (!G.bag || !G.bag.length) {
    G.bag = TYPES.slice();
    for (var i = G.bag.length - 1; i > 0; i--) { var j = Math.floor(G.rng() * (i + 1)); var tmp = G.bag[i]; G.bag[i] = G.bag[j]; G.bag[j] = tmp; }
  }
  return G.bag.pop();
}
function spawn(G) {
  var type = G.nextType || nextFromBag(G);
  G.nextType = nextFromBag(G);
  var m = matCopy(SHAPES[type]);
  var px = Math.floor((COLS - m[0].length) / 2), py = 0;
  G.piece = { type: type, m: m, x: px, y: py };
  if (collide(G, m, px, py)) G.over = true;   // no entra → game over
}
// Dueño 08-12 («no había forma de pausar ni de guardar avance y retomar después»): el generador lleva la cuenta de lo usado (rngN) para
// poder GUARDAR la partida y retomarla con la MISMA cola de piezas (en versus la semilla es compartida: tiene que seguir igual).
function _countedRng(seed, skip) {
  var base = mulberry32(seed >>> 0), n = 0;
  for (; n < (skip || 0); n++) base();
  var f = function() { n++; f.n = n; return base(); }; f.n = n;
  return f;
}
function newGame(seed) {
  if (seed === undefined || seed === null) seed = Math.floor(Math.random() * 0x7fffffff);
  var G = { seed: seed >>> 0, grid: emptyGrid(), rng: _countedRng(seed, 0), bag: null, nextType: null, piece: null, score: 0, lines: 0, level: 0, over: false };
  G.nextType = nextFromBag(G);
  spawn(G);
  return G;
}
// Partida → objeto plano (para guardar) y de vuelta. Se valida TODO al restaurar (lo guardado podría estar dañado).
function serializeGame(G) {
  if (!G) return null;
  return { v: 1, seed: G.seed >>> 0, n: (G.rng && G.rng.n) | 0, grid: G.grid.map(function(r) { return r.map(function(c) { return c || '.'; }).join(''); }),
    bag: (G.bag || []).slice(), next: G.nextType, piece: G.piece ? { type: G.piece.type, m: G.piece.m, x: G.piece.x, y: G.piece.y } : null,
    score: G.score | 0, lines: G.lines | 0, level: G.level | 0, over: !!G.over, rid: G.runId || null };
}
function restoreGame(o) {
  if (!o || o.v !== 1 || typeof o.seed !== 'number' || !Array.isArray(o.grid) || o.grid.length !== ROWS) return null;
  var ok = function(t) { return typeof t === 'string' && (TYPES.indexOf(t) >= 0 || t === 'G'); };
  var grid = [];
  for (var r = 0; r < ROWS; r++) {
    var row = String(o.grid[r] || ''); if (row.length !== COLS) return null;
    var out = []; for (var c = 0; c < COLS; c++) { var ch = row[c]; if (ch === '.') out.push(''); else if (ok(ch)) out.push(ch); else return null; }
    grid.push(out);
  }
  var n = Math.max(0, Math.min(1e7, o.n | 0));
  var G = { seed: o.seed >>> 0, grid: grid, rng: _countedRng(o.seed, n), bag: Array.isArray(o.bag) ? o.bag.filter(function(t) { return TYPES.indexOf(t) >= 0; }) : [],
    nextType: TYPES.indexOf(o.next) >= 0 ? o.next : null, piece: null, score: Math.max(0, o.score | 0), lines: Math.max(0, o.lines | 0), level: Math.max(0, o.level | 0), over: !!o.over };
  var p = o.piece;
  if (p && TYPES.indexOf(p.type) >= 0 && Array.isArray(p.m) && p.m.length >= 2 && p.m.length <= 4 && p.m.every(function(row) { return Array.isArray(row) && row.length === p.m.length; })) {
    G.piece = { type: p.type, m: p.m.map(function(row) { return row.map(function(v) { return v ? 1 : 0; }); }), x: p.x | 0, y: p.y | 0 };
    if (collide(G, G.piece.m, G.piece.x, G.piece.y)) G.piece = null;
  }
  if (typeof o.rid === 'string' && /^[a-z0-9]{4,24}$/.test(o.rid)) G.runId = o.rid;   // la clasificación sigue en la misma entrada al continuar
  if (!G.nextType) G.nextType = nextFromBag(G);
  if (!G.piece && !G.over) spawn(G);
  return G;
}
function tryMove(G, dx, dy) {
  if (G.over || !G.piece) return false;
  var p = G.piece;
  if (collide(G, p.m, p.x + dx, p.y + dy)) return false;
  p.x += dx; p.y += dy; return true;
}
function tryRotate(G) {
  if (G.over || !G.piece) return false;
  var p = G.piece, rm = rotCW(p.m);
  var kicks = [0, -1, 1, -2, 2];
  for (var i = 0; i < kicks.length; i++) { if (!collide(G, rm, p.x + kicks[i], p.y)) { p.m = rm; p.x += kicks[i]; return true; } }
  return false;
}
function clearLines(G) {
  var kept = [], cleared = 0;
  for (var r = 0; r < ROWS; r++) { var full = G.grid[r].every(function(c) { return !!c; }); if (full) cleared++; else kept.push(G.grid[r]); }
  while (kept.length < ROWS) { var row = []; for (var c = 0; c < COLS; c++) row.push(''); kept.unshift(row); }
  G.grid = kept;
  if (cleared) { G.score += LINE_SCORE[cleared] * (G.level + 1); G.lines += cleared; G.level = Math.floor(G.lines / 10); }
  return cleared;
}
function lockPiece(G) {
  var p = G.piece;
  for (var r = 0; r < p.m.length; r++) for (var c = 0; c < p.m[r].length; c++) { if (p.m[r][c]) { var y = p.y + r, x = p.x + c; if (y >= 0 && y < ROWS && x >= 0 && x < COLS) G.grid[y][x] = p.type; } }
  clearLines(G);
  spawn(G);
}
function step(G) {                   // una «caída» de gravedad: baja o aterriza
  if (G.over || !G.piece) return;
  if (!tryMove(G, 0, 1)) lockPiece(G);
}
function hardDrop(G) {
  if (G.over || !G.piece) return;
  var n = 0; while (tryMove(G, 0, 1)) n++;
  G.score += n * 2;
  lockPiece(G);
}
function softDrop(G) { if (tryMove(G, 0, 1)) G.score += 1; else lockPiece(G); }

// ---------- Overlay (canvas + controles); solo en la app real ----------
var openG = null, raf = null, dropTimer = null;
// Dueño 08-12: la partida en solitario se GUARDA (al pausar, al cerrar, al salir de la app) y al volver a abrir el Tetris se ofrece
// CONTINUAR con su puntaje o empezar una nueva. Se guarda con el plugin (cifrado en reposo, como las estadísticas de juegos).
var SAVE_FILE = 'nexo_tetris_save.json';
var _saved = null, _savedLoaded = false;
function _pl() { return (typeof window !== 'undefined' && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }
function _loadSaved() {
  if (_savedLoaded) return Promise.resolve(_saved);
  var pl = _pl();
  if (!pl || typeof pl.loadFromFile !== 'function') { _savedLoaded = true; return Promise.resolve(null); }
  return pl.loadFromFile({ filename: SAVE_FILE }).then(function(r) {
    _savedLoaded = true;
    try { var o = r && r.exists && r.content ? JSON.parse(r.content) : null; _saved = o && !o.over && restoreGame(o) ? o : null; } catch (e) { _saved = null; }
    return _saved;
  }).catch(function() { _savedLoaded = true; return null; });
}
function _writeSaved(o) {
  _saved = o; _savedLoaded = true;
  var pl = _pl(); if (pl && typeof pl.saveToFile === 'function') { try { pl.saveToFile({ filename: SAVE_FILE, content: o ? JSON.stringify(o) : '' }).catch(function() {}); } catch (e) {} }
}
// Una partida recién abierta sin avance (0 puntos, tablero vacío) no se guarda ni pisa la guardada (p. ej. cerrar antes de que termine de leerse)
function _hasProgress(G) { return !!(G.score || G.lines || G.grid.some(function(row) { return row.some(function(c) { return !!c; }); })); }
function _saveSolo() { var G = openG; if (!G || G.dia) return false; if (G.over) { _writeSaved(null); return false; } if (!_hasProgress(G)) return false; _writeSaved(serializeGame(G)); return true; }
// #dueño 07-11: PAUSA del Tetris en solitario. Antes no existía: si llegaba una invitación a otro juego mientras jugabas,
// la pieza seguía cayendo y perdías. Ahora, al llegar una invitación (evento global 'nexo:game:invite' que emiten todos
// los juegos), el Tetris solo se pausa (muestra «Reanudar») y no se baja la pieza. Mismo criterio que las notas de voz,
// que se paran con el evento 'nexo:call' (render.js). El versus tiene su propia pausa, para los dos (tetris_versus.js).
var _paused = false, _pauseCount = 0;
function dropInterval(level) { return Math.max(90, 800 - level * 70); }

export function openTetrisDia(dia, semilla) { _close(); var G = newGame(semilla); G.dia = dia; return _openTetrisWith(G, false); } // D-21
export function openTetris() {
  _close();
  // Primero se mira si hay una partida guardada (lectura asíncrona): si la hay, se abre esa EN PAUSA con «Continuar» / «Nueva partida»
  var opened = _openTetrisWith(newGame(), false);
  _loadSaved().then(function(o) {
    if (!o || openG !== opened || opened.score || opened.lines) return;   // ya empezó a jugar otra: no se le cambia
    var G = restoreGame(o); if (!G || G.over) return;
    openG = G; var ov = document.getElementById('tetris-overlay'); if (ov && ov._setGame) ov._setGame(G);
    _pauseTetris('saved');
  });
  return opened;
}
function _openTetrisWith(G0, paused) {
  var G = openG = G0;
  var ov = document.createElement('div'); ov.id = 'tetris-overlay'; ov.className = 'tetris-overlay';
  var panel = document.createElement('div'); panel.className = 'tetris-panel';
  var head = document.createElement('div'); head.className = 'tetris-head';
  var title = document.createElement('div'); title.className = 'tetris-title'; title.textContent = G0.dia ? t('game_dia_t', 'Reto de hoy') : t('game_tetris_name', 'Bloques');
  var stat = document.createElement('div'); stat.className = 'tetris-stat';
  var pauseBtn = botonPausa(function() { if (_paused) _resumeTetris(); else _pauseTetris('user'); }); pauseBtn.classList.add('tetris-pause-btn');
  head.appendChild(title); head.appendChild(stat); head.appendChild(pauseBtn); head.appendChild(botonCerrar(_closeSaving));
  var boardWrap = document.createElement('div'); boardWrap.className = 'tetris-board-wrap';
  var canvas = document.createElement('canvas'); canvas.className = 'tetris-canvas'; boardWrap.appendChild(canvas);
  // Controles
  var pad = document.createElement('div'); pad.className = 'tetris-pad';
  function mkBtn(label, cls, voz, fn) {
    var b = document.createElement('button'); b.type = 'button'; b.className = 'tetris-btn ' + cls; b.textContent = label; b.setAttribute('aria-label', voz);
    var act = function(e) { e.preventDefault(); e.stopPropagation(); G = openG || G; if (G.over || _paused) return; fn(); _render(G, canvas, stat); };
    b.addEventListener('click', act);
    return b;
  }
  pad.appendChild(mkBtn('◀', 'tl', t('game_k_izq', 'Izquierda'), function() { tryMove(G, -1, 0); }));
  pad.appendChild(mkBtn('⟳', 'tr', t('game_k_gir', 'Girar'), function() { tryRotate(G); }));
  pad.appendChild(mkBtn('▶', 'tl', t('game_k_der', 'Derecha'), function() { tryMove(G, 1, 0); }));
  pad.appendChild(mkBtn('⬇', 'td', t('game_k_baj', 'Bajar'), function() { softDrop(G); }));
  pad.appendChild(mkBtn('⤓', 'thd', t('game_k_sol', 'Soltar'), function() { hardDrop(G); }));
  var foot = document.createElement('div'); foot.className = 'tetris-foot';
  var again = document.createElement('button'); again.type = 'button'; again.className = 'tetris-again'; again.style.display = 'none'; again.textContent = t('chat_ttt_new_game', 'Nueva partida');
  again.addEventListener('click', function(e) { e.preventDefault(); e.stopPropagation(); _restart(canvas, stat, again); });
  var close = document.createElement('button'); close.type = 'button'; close.className = 'tetris-close'; close.textContent = t('chat_close', 'Cerrar');
  close.addEventListener('click', function(e) { e.preventDefault(); e.stopPropagation(); _closeSaving(); });
  foot.appendChild(again); foot.appendChild(close);
  panel.appendChild(head); panel.appendChild(boardWrap); panel.appendChild(pad); panel.appendChild(foot);
  ov.appendChild(panel); document.body.appendChild(ov);
  ov._setGame = function(nG) { G = nG; _render(G, canvas, stat); };
  ov._again = again; ov._canvas = canvas; ov._stat = stat;

  // Teclado (escritorio / pruebas en Chromium)
  ov._key = function(e) {
    G = openG || G;
    if (G.over || _paused) return;
    if (e.key === 'ArrowLeft') { tryMove(G, -1, 0); } else if (e.key === 'ArrowRight') { tryMove(G, 1, 0); }
    else if (e.key === 'ArrowUp') { tryRotate(G); } else if (e.key === 'ArrowDown') { softDrop(G); }
    else if (e.key === ' ') { e.preventDefault(); hardDrop(G); } else return;
    _render(G, canvas, stat);
  };
  window.addEventListener('keydown', ov._key);

  _sizeCanvas(canvas);
  window.addEventListener('resize', ov._resize = function() { _sizeCanvas(canvas); _render(G, canvas, stat); });
  _render(G, canvas, stat);
  _startLoop(canvas, stat, again);
  if (paused) _pauseTetris('saved');
  return G;
}
function _restart(canvas, stat, again) {
  var dia = openG && openG.dia, sem = openG && openG.seed; openG = newGame(dia ? sem : undefined); if (dia) openG.dia = dia; else _writeSaved(null); _resumeTetris(); again.style.display = 'none';
  var ov = document.getElementById('tetris-overlay'); if (ov && ov._setGame) ov._setGame(openG);
  _render(openG, canvas, stat); _startLoop(canvas, stat, again);
}
// Cerrar guardando (botón Cerrar, atrás de Android): la partida a medias queda para «Continuar» la próxima vez
function _closeSaving() {
  var saved = _saveSolo();
  _close();
  if (saved) { try { _showInfoToast(t('game_saved', '💾 Partida guardada: la retomas al volver a abrir el juego'), 2600); } catch (e) {} }
}
function _startLoop(canvas, stat, again) {
  if (dropTimer) clearInterval(dropTimer);
  var tick = function() {
    var G = openG; if (!G) return;
    if (_paused) return;   // #dueño 07-11: pausado por una invitación entrante → la pieza no baja (el setInterval sigue, inofensivo)
    if (G.over) { clearInterval(dropTimer); dropTimer = null; _onOver(G, canvas, stat, again); return; }
    step(G); _render(G, canvas, stat);
    if (G.over) { clearInterval(dropTimer); dropTimer = null; _onOver(G, canvas, stat, again); return; }
    // reprogramar con la velocidad del nivel actual
    clearInterval(dropTimer); dropTimer = setInterval(tick, dropInterval(G.level));
  };
  dropTimer = setInterval(tick, dropInterval(openG.level));
}
function _onOver(G, canvas, stat, again) {
  if (!G.dia) _writeSaved(null);   // terminada: ya no hay nada que continuar
  var list = saveRun(G, true);   // misma entrada (runId) que la de la partida guardada/cerrada a medias: no duplica
  try { window.dispatchEvent(new CustomEvent('nexo:tetris:fin')); } catch (e) {} // D-14: el récord, a quien juega conmigo
  again.style.display = '';
  _render(G, canvas, stat, list);
  try { _showInfoToast(t('game_tetris_over', 'Fin — ') + G.score + t('game_tetris_pts', ' pts'), 2600); } catch (e) {}
}
function _sizeCanvas(canvas) {
  var wrap = canvas.parentNode; if (!wrap) return;
  // #dueño 05-11: el tablero salía MINÚSCULO. Causa: se medía wrap.clientHeight, pero el wrap es flex:1 dentro de un
  // panel de alto automático → su alto depende del canvas, que depende de su alto (círculo); a veces daba un valor chico
  // y la celda colapsaba al mínimo. Ahora el ALTO se saca de la VENTANA menos el «cromo» (cabecera y controles; al terminar, también el pie)
  // y el ANCHO del contenedor (ese sí es fiable). Así el tablero usa casi toda la pantalla.
  var vw = (typeof window !== 'undefined' && window.innerWidth) || 360;
  var vh = _altoLibre();
  var wrapW = wrap.clientWidth || 0;
  var availW = wrapW > 40 ? wrapW : Math.min(vw - 28, 460);
  var ov = document.getElementById('tetris-overlay'), availH = Math.max(260, vh - (ov && ov.classList.contains('juego-fin') ? 256 : 206));
  var cell = Math.max(14, Math.floor(Math.min(availW / COLS, availH / ROWS)));
  var dpr = Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, 2);
  canvas.width = cell * COLS * dpr; canvas.height = cell * ROWS * dpr;
  canvas.style.width = (cell * COLS) + 'px'; canvas.style.height = (cell * ROWS) + 'px';
  canvas._cell = cell; canvas._dpr = dpr;
}
function _render(G, canvas, stat, list) {
  if (stat) stat.textContent = t('game_tetris_score', 'Puntos ') + G.score + ' · ' + t('game_tetris_lines', 'Líneas ') + G.lines + ' · ' + t('game_tetris_level', 'Nivel ') + (G.level + 1);
  var ov = document.getElementById('tetris-overlay'); if (ov && pieAlFinal(ov, G.over)) _sizeCanvas(canvas);
  var ctx = canvas.getContext && canvas.getContext('2d'); if (!ctx) return;      // jsdom: sin canvas, solo lógica
  var cell = canvas._cell || 16, dpr = canvas._dpr || 1; ctx.save(); ctx.scale(dpr, dpr);
  ctx.fillStyle = '#0a1020'; ctx.fillRect(0, 0, COLS * cell, ROWS * cell);
  ctx.strokeStyle = 'rgba(255,255,255,0.05)';
  for (var r = 0; r < ROWS; r++) for (var c = 0; c < COLS; c++) { if (G.grid[r][c]) _cell(ctx, c, r, cell, COLORS[G.grid[r][c]]); else { ctx.strokeRect(c * cell + 0.5, r * cell + 0.5, cell - 1, cell - 1); } }
  if (G.piece && !G.over) { var p = G.piece; for (var pr = 0; pr < p.m.length; pr++) for (var pc = 0; pc < p.m[pr].length; pc++) if (p.m[pr][pc]) _cell(ctx, p.x + pc, p.y + pr, cell, COLORS[p.type]); }
  if (G.over) {
    ctx.fillStyle = 'rgba(0,0,0,0.72)'; ctx.fillRect(0, 0, COLS * cell, ROWS * cell);
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = 'bold ' + Math.floor(cell * 1.3) + 'px sans-serif'; ctx.fillText(t('game_tetris_over_title', 'GAME OVER'), COLS * cell / 2, ROWS * cell / 2 - cell * 2.6);
    ctx.font = Math.floor(cell * 0.9) + 'px sans-serif'; ctx.fillText(G.score + t('game_tetris_pts', ' pts'), COLS * cell / 2, ROWS * cell / 2 - cell * 1.1);
    var scores = list || (G.dia ? [{ score: Math.max(loadDia(G.dia), G.score) }] : loadScores());
    ctx.font = Math.floor(cell * 0.72) + 'px sans-serif'; ctx.fillText(t('game_tetris_best', '— Mejores —'), COLS * cell / 2, ROWS * cell / 2 + cell * 0.2);
    scores.slice(0, 5).forEach(function(s, i) { ctx.fillText((i + 1) + '.  ' + s.score, COLS * cell / 2, ROWS * cell / 2 + cell * (1.2 + i)); });
  }
  ctx.restore();
}
function _cell(ctx, c, r, cell, color) {
  if (r < 0) return;
  ctx.fillStyle = color; ctx.fillRect(c * cell + 1, r * cell + 1, cell - 2, cell - 2);
  ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fillRect(c * cell + 1, r * cell + 1, cell - 2, Math.max(2, (cell - 2) * 0.28)); // brillo arriba
}
function _close() {
  if (openG && !openG.over) { try { saveRun(openG); } catch (e) {} }   // dueño 08-12: cerrada a medias, sus puntos cuentan
  if (dropTimer) { clearInterval(dropTimer); dropTimer = null; }
  if (raf && window.cancelAnimationFrame) { window.cancelAnimationFrame(raf); raf = null; }
  _paused = false;
  var pbq = document.getElementById('tetris-paused'); if (pbq && pbq.parentNode) pbq.parentNode.removeChild(pbq);
  var ov = document.getElementById('tetris-overlay');
  if (ov) { try { window.removeEventListener('keydown', ov._key); window.removeEventListener('resize', ov._resize); } catch (e) {} if (ov.parentNode) ov.parentNode.removeChild(ov); }
  openG = null;
}

// #dueño 07-11: pausar la partida en solitario (al llegar una invitación a otro juego) y reanudarla a pedido. Solo aplica
// si hay un Tetris solo abierto y no terminado. Muestra una capa «En pausa — Reanudar» sobre el tablero.
function _pauseTetris(why) {
  if (!openG || openG.over) return false;
  if (_paused) { var old = document.getElementById('tetris-paused'); if (!old || why !== 'saved') return false; old.parentNode.removeChild(old); }
  else { _paused = true; _pauseCount++; }
  try { if (typeof window !== 'undefined') window.__nexoTetrisPauses = _pauseCount; } catch (e) {}
  _saveSolo();   // dueño 08-12: en pausa ya queda guardada (si la app se cierra, se retoma)
  var ov = document.getElementById('tetris-overlay');
  if (ov && !document.getElementById('tetris-paused')) {
    var pb = document.createElement('div'); pb.id = 'tetris-paused';
    pb.style.cssText = 'position:absolute;inset:0;z-index:6;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;background:rgba(5,8,20,0.85);color:#fff;text-align:center;padding:20px;box-sizing:border-box;';
    var txt = document.createElement('div'); txt.style.cssText = 'font-size:18px;font-weight:800;line-height:1.4;max-width:300px;';
    txt.textContent = why === 'saved' ? (t('game_saved_found', '💾 Partida guardada: ') + openG.score + t('game_tetris_pts', ' pts') + ' · ' + t('game_tetris_level', 'Nivel ') + (openG.level + 1))
      : why === 'user' ? t('game_paused', '⏸ En pausa') : t('game_paused_invite', '⏸ En pausa: te invitaron a otro juego');
    var btn = document.createElement('button'); btn.type = 'button'; btn.className = 'tetris-btn';
    btn.style.cssText = 'padding:13px 26px;border:none;border-radius:13px;font-size:16px;font-weight:700;color:#fff;background:linear-gradient(135deg,#00c8ff,#a855f7);cursor:pointer;';
    btn.textContent = why === 'saved' ? t('game_continue', '▶ Continuar') : t('game_resume', '▶ Reanudar');
    btn.addEventListener('click', function(e) { e.preventDefault(); e.stopPropagation(); _resumeTetris(); });
    var b2 = document.createElement('button'); b2.type = 'button'; b2.className = 'tetris-btn';
    b2.style.cssText = 'padding:11px 22px;border:1px solid rgba(255,255,255,0.35);border-radius:13px;font-size:15px;font-weight:600;color:#fff;background:transparent;cursor:pointer;';
    if (why === 'saved') {
      b2.textContent = t('chat_ttt_new_game', 'Nueva partida');
      b2.addEventListener('click', function(e) { e.preventDefault(); e.stopPropagation(); if (ov._again) _restart(ov._canvas, ov._stat, ov._again); });
    } else {
      b2.textContent = openG.dia ? t('chat_close', 'Cerrar') : t('game_save_exit', '💾 Guardar y salir');
      b2.addEventListener('click', function(e) { e.preventDefault(); e.stopPropagation(); _closeSaving(); });
    }
    pb.appendChild(txt); pb.appendChild(btn); pb.appendChild(b2);
    ov.appendChild(pb);
  }
  return true;
}
function _resumeTetris() {
  if (!_paused) return;
  _paused = false;
  var pb = document.getElementById('tetris-paused'); if (pb && pb.parentNode) pb.parentNode.removeChild(pb);
}


// ---------- Núcleo PURO reutilizado por el modo VERSUS (tetris_versus.js), sin tocar el modo solo ----------
export { COLS, ROWS, COLORS, newGame, tryMove, tryRotate, step, hardDrop, softDrop, serializeGame, restoreGame };
// #dueño 05-11: en VERSUS, al hacer líneas le mando «basura» al rival; esta función la APLICA a mi tablero: n filas
// grises ('G') suben desde abajo, cada una con un hueco (holes[k] en 0..COLS-1). Si eso empuja bloques por encima del
// techo, o la pieza viva queda atrapada, pierdo (G.over). Determinista: el hueco viaja en el evento y se valida al llegar.
export function addGarbage(G, n, holes) {
  if (!G || G.over) return;
  for (var k = 0; k < n; k++) {
    var topHadBlocks = G.grid[0].some(function (c) { return !!c; });
    G.grid.shift();
    var hole = holes[k], row = [];
    for (var c = 0; c < COLS; c++) row.push(c === hole ? '' : 'G');
    G.grid.push(row);
    if (topHadBlocks) G.over = true;
  }
  if (G.piece && collide(G, G.piece.m, G.piece.x, G.piece.y)) G.over = true;
}

// ---------- Ganchos de prueba (tests/sim/tetris.js): lógica determinista, sin canvas ni timers ----------
try {
  if (typeof window !== 'undefined') {
    var TG = null;
    window.__nexoTetrisStart = function(seed) { TG = newGame(seed); return true; };
    window.__nexoTetrisState = function() { if (!TG) return null; return { grid: TG.grid.map(function(row) { return row.map(function(c) { return c || '.'; }).join(''); }), score: TG.score, lines: TG.lines, level: TG.level, over: TG.over, piece: TG.piece ? { type: TG.piece.type, x: TG.piece.x, y: TG.piece.y } : null, next: TG.nextType }; };
    window.__nexoTetrisMove = function(dx) { return TG ? tryMove(TG, dx, 0) : false; };
    window.__nexoTetrisRotate = function() { return TG ? tryRotate(TG) : false; };
    window.__nexoTetrisStep = function() { if (TG) step(TG); };
    window.__nexoTetrisSoft = function() { if (TG) softDrop(TG); };
    window.__nexoTetrisHardDrop = function() { if (TG) hardDrop(TG); };
    // Para armar un tablero concreto en las pruebas: filas de 10 chars ('.'=vacío, letra=lleno). No toca la pieza viva.
    window.__nexoTetrisSetGrid = function(rows) { if (!TG || !Array.isArray(rows)) return; for (var r = 0; r < ROWS; r++) { var s = rows[r] || ''; for (var c = 0; c < COLS; c++) { var ch = s[c] || '.'; TG.grid[r][c] = (ch === '.' || ch === ' ') ? '' : ch; } } };
    window.__nexoCloseTetris = function() { _closeSaving(); };   // botón atrás de Android (chat_nav.js): cierra guardando la partida
    window.__nexoOpenTetris = function() { openTetris(); };  // abrir el overlay (prueba visual en Chromium / acceso directo)
    // #dueño 07-11: pausar el Tetris solo al llegar una invitación a otro juego (evento común que emiten c4/tetvs/ttt).
    window.__nexoTetrisPauses = 0;   // observable para las pruebas
    window.__nexoPauseTetris = function() { return _pauseTetris(); };
    window.__nexoResumeTetris = function() { _resumeTetris(); };
    ['nexo:call', 'nexo:call2', 'nexo:gcall', 'nexo:gcallRing'].forEach(function(n) { window.addEventListener(n, function(e) { var d = e && e.detail; if (d && d.state !== 'ended') { try { _pauseTetris('user'); } catch (x) {} } }); }); // una llamada tapa el juego
    window.addEventListener('nexo:game:invite', function() { try { _pauseTetris('invite'); } catch (e) {} });
    // Dueño 08-12: al salir de la app (otra app, pantalla apagada) la partida se pausa y se guarda, y sus puntos van a la clasificación (Android puede cerrarla ahí)
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', function() { try { if (document.visibilityState === 'hidden' && openG && !openG.over) { _pauseTetris('user'); saveRun(openG); } } catch (e) {} });
    window.__nexoTetrisOpenState = function() { var G = openG; return G ? { score: G.score, lines: G.lines, level: G.level, over: G.over, paused: _paused, grid: G.grid.map(function(row) { return row.map(function(c) { return c || '.'; }).join(''); }), piece: G.piece ? { type: G.piece.type, x: G.piece.x, y: G.piece.y } : null, next: G.nextType } : null; };
    window.__nexoTetrisSaved = function() { return _saved; };
    window.__nexoTetrisAcaba = function() { if (openG) openG.over = true; };
    window.__nexoTetrisPlay = function(k) { var G = openG; if (!G || G.over || _paused) return false; if (k === 'L') tryMove(G, -1, 0); else if (k === 'R') tryMove(G, 1, 0); else if (k === 'U') tryRotate(G); else if (k === 'D') softDrop(G); else if (k === 'H') hardDrop(G); return true; };
    window.__nexoTetrisOpenAdd = function(n) { if (openG && !openG.over) openG.score += n | 0; };   // pruebas (puntajes.js)
  }
} catch (e) {}
