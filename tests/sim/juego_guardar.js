// Dueño 08-12: «no había forma de pausar ni de guardar avance y retomar después; que al salir de una partida se pueda retomar
// o seguir del puntaje». Prueba, con reinicio real de la app (misma memoria del teléfono, ventana nueva):
//  Tetris solo: botón ⏸ pausa (la pieza no baja y no se juega), «Guardar y salir» guarda, al volver a abrir ofrece CONTINUAR con
//  el mismo puntaje, tablero y pieza; «Continuar» sigue; una partida sin avance no pisa la guardada; «Nueva partida» la borra.
//  Conecta 4, Tres en raya y Tetris versus: la partida a medias con un contacto sigue ahí (tablero / puntaje) tras reiniciar la app.
// Uso: node juego_guardar.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
async function boot(name, native) {
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`[${name}] ${l}: ` + a.map(String).join(' ').substring(0, 200))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (win, el) => { if (el) el.dispatchEvent(new win.MouseEvent('click', { bubbles: true })); return !!el; };
const pausedBtns = (w) => Array.from(w.document.querySelectorAll('#tetris-paused button'));
const sameBoard = (a, b) => !!a && !!b && JSON.stringify(a.grid) === JSON.stringify(b.grid) && a.score === b.score && a.lines === b.lines && JSON.stringify(a.piece) === JSON.stringify(b.piece) && a.next === b.next;
const OPP = 'nx1a2b3c4d';

(async () => {
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', { wifi: 'casa', ioDelay: 5 }); radio.add(nA); nA.load();
  let A = await boot('A', nA), w = A.win;
  const r = { build: path.basename(buildDir) };

  // (1) Tetris solo: jugar, pausar con ⏸
  w.__nexoOpenTetris(); await sleep(400);
  for (let i = 0; i < 3; i++) w.__nexoTetrisPlay && w.__nexoTetrisPlay('H');
  if (!w.__nexoTetrisPlay) { for (let i = 0; i < 3; i++) w.dispatchEvent(new w.KeyboardEvent('keydown', { key: ' ' })); }
  await sleep(100);
  r.boton_pausa = click(w, w.document.querySelector('#tetris-overlay .tetris-pause-btn'));
  await sleep(100);
  const s1 = w.__nexoTetrisOpenState ? w.__nexoTetrisOpenState() : null;
  r.jugo = !!s1 && s1.score > 0;
  r.pausada = !!s1 && s1.paused === true && !!w.document.getElementById('tetris-paused');
  await sleep(1800);   // en pausa la pieza NO baja
  r.pausa_congela = sameBoard(s1, w.__nexoTetrisOpenState && w.__nexoTetrisOpenState());
  r.pausa_no_juega = !!w.__nexoTetrisPlay && w.__nexoTetrisPlay('L') === false;

  // (2) «Guardar y salir»
  const bs = pausedBtns(w);
  r.guardar_y_salir = bs.length === 2 && click(w, bs[1]);
  await sleep(300);
  r.cierra = !w.document.getElementById('tetris-overlay');
  let f = nA.files.get('nexo_tetris_save.json');
  r.archivo = !!f && (function () { try { return JSON.parse(f).score === s1.score; } catch (e) { return false; } })();

  // (3) Reiniciar la app → abrir el Tetris ofrece CONTINUAR con el mismo puntaje, tablero y pieza
  w.close(); await sleep(300);
  A = await boot('A', nA); w = A.win;
  w.__nexoOpenTetris(); await sleep(700);
  const s2 = w.__nexoTetrisOpenState ? w.__nexoTetrisOpenState() : null;
  r.ofrece_continuar = !!s2 && s2.paused === true && /\d/.test((w.document.getElementById('tetris-paused') || {}).textContent || '') && ((w.document.getElementById('tetris-paused') || {}).textContent || '').indexOf(String(s1.score)) >= 0;
  r.retoma_igual = sameBoard(s1, s2);
  r.continuar = click(w, pausedBtns(w)[0]); await sleep(100);
  r.sigue_jugando = w.__nexoTetrisOpenState().paused === false && w.__nexoTetrisPlay('H') === true && w.__nexoTetrisOpenState().score >= s1.score;
  const s3 = w.__nexoTetrisOpenState();
  // (4) Cerrar (botón Cerrar) también guarda; «Nueva partida» la borra
  click(w, w.document.querySelector('#tetris-overlay .tetris-close')); await sleep(300);
  f = nA.files.get('nexo_tetris_save.json');
  r.cerrar_guarda = !!f && (function () { try { return JSON.parse(f).score === s3.score; } catch (e) { return false; } })();
  // abrir y cerrar al instante (antes de leer la guardada) NO la pisa
  w.__nexoOpenTetris(); click(w, w.document.querySelector('#tetris-overlay .tetris-close')); await sleep(400);
  f = nA.files.get('nexo_tetris_save.json');
  r.cerrar_rapido_no_pisa = !!f && (function () { try { return JSON.parse(f).score === s3.score; } catch (e) { return false; } })();
  w.__nexoOpenTetris(); await sleep(700);
  r.nueva_partida = click(w, pausedBtns(w)[1]); await sleep(200);
  const s4 = w.__nexoTetrisOpenState();
  r.nueva_desde_cero = !!s4 && s4.score === 0 && s4.paused === false && !(nA.files.get('nexo_tetris_save.json') || '').trim();
  click(w, w.document.querySelector('#tetris-overlay .tetris-close')); await sleep(200);

  // (4b) juego secreto de la nave: ⏸ pausa, tocar la pantalla sigue
  const ovg = w.__nexoOpenGame(); await sleep(100);
  const cv = ovg && ovg.querySelector('canvas');
  if (cv) cv.dispatchEvent(new w.MouseEvent('mousedown', { bubbles: true, clientX: 50, clientY: 50 })); w.dispatchEvent(new w.MouseEvent('mouseup', {}));
  r.nave_pausa = click(w, ovg && ovg.querySelector('.nexo-game-pause')) && ovg.__nexoState().paused === true;
  if (cv) cv.dispatchEvent(new w.MouseEvent('mousedown', { bubbles: true, clientX: 50, clientY: 50 })); w.dispatchEvent(new w.MouseEvent('mouseup', {}));
  r.nave_sigue = !!ovg && ovg.__nexoState().paused === false && ovg.__nexoState().started === true;
  if (ovg && ovg.__nexoClose) ovg.__nexoClose();

  // (5) Conecta 4 y Tetris versus: la partida a medias sigue tras reiniciar la app
  const gid4 = w.__nexoC4Start(OPP); await sleep(200);
  w.__nexoC4Drop(gid4, 3); await sleep(200);
  w.__nexoCloseC4 && w.__nexoCloseC4();
  const c4a = w.__nexoC4State(gid4);
  const gidv = w.__nexoTvsStart(OPP); await sleep(200);
  w.__nexoTvsClearLines(gidv, 2); await sleep(200);
  w.__nexoCloseTvs && w.__nexoCloseTvs();
  const tva = w.__nexoTvsState(gidv);
  const gidt = w.__nexoTttStart(OPP); await sleep(200);
  w.__nexoTttMove(gidt, 4); await sleep(200);
  w.__nexoCloseTtt && w.__nexoCloseTtt();
  const ttta = w.__nexoTttState(gidt);
  w.close(); await sleep(300);
  A = await boot('A', nA); w = A.win; await sleep(500);
  const c4b = w.__nexoC4State(gid4);
  r.c4_retoma = !!c4a && !!c4b && c4a.board.join('') === c4b.board.join('') && c4b.board.join('').replace(/[^A-Z]/g, '').length === 1 && c4b.over === false && w.__nexoC4GidFor(OPP) === gid4;
  const tvb = w.__nexoTvsState(gidv);
  r.tvs_retoma = !!tva && !!tvb && tva.lines === 2 && tvb.lines === 2 && tvb.score === tva.score && tvb.seed === tva.seed && tvb.over === false && w.__nexoTvsGidFor(OPP) === gidv;

  const tttb = w.__nexoTttState(gidt);
  r.ttt_retoma = !!ttta && !!tttb && ttta.board.join(',') === tttb.board.join(',') && tttb.board[4] === 'X' && tttb.over === false && tttb.turn === 'O' && w.__nexoTttGidFor(OPP) === gidt;
  r.errores = logs.filter((l) => /TypeError|undefined is not|is not a function/.test(l) && /error/.test(l)).slice(0, 4);
  const ok = Object.keys(r).filter((k) => k !== 'build' && k !== 'errores').every((k) => r[k] === true) && r.errores.length === 0;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('GUARDAR ' + JSON.stringify(r));
  try { fs.writeFileSync(path.join(__dirname, 'last_logs_guardar.txt'), logs.join('\n')); } catch (e) {}
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error('FALLO:', e.stack); process.exit(1); });
