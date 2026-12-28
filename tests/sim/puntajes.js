// Dueño 08-12: «jugué un partido, lo tuve que cerrar sin terminarlo y no se guardó el puntaje… déjala bien para que no se
// pierdan los puntajes». Antes los puntos solo se guardaban al GAME OVER (cerrar a medias o que Android matara la app en segundo
// plano los perdía), y si la lectura de la clasificación fallaba al arrancar, la siguiente partida la GUARDABA ENCIMA (se borraba).
//  P1 Tetris solo: cerrar a medias guarda los puntos.
//  P2 Tetris solo: al irse a segundo plano se guardan; seguir jugando y cerrar ACTUALIZA la misma partida (sin duplicar).
//  P3 Defensor: cerrar a medias guarda los puntos (y una sola vez).
//  P4 Tetris versus: cerrar a medias deja mis puntos como mi mejor puntaje contra ese rival (y en segundo plano también).
//  P5 Clasificación: si leerla falla al arrancar, una partida nueva NO borra lo guardado; se suma cuando la lectura funciona.
// Uso: node puntajes.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('404 ' + f)); } }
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
  await sleep(600);
  return { name, native, win };
}
function setVis(w, state) {
  Object.defineProperty(w.document, 'visibilityState', { configurable: true, get: () => state });
  w.document.dispatchEvent(new w.Event('visibilitychange'));
}
const lb = (w, key) => { try { return JSON.parse(w.localStorage.getItem(key) || '[]'); } catch (e) { return []; } };
const RIVAL = 'nx7a7a7a7a';
const OTRO = 'nx5b5b5b5b';

(async () => {
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', { wifi: 'casa', ioDelay: 5 }); radio.add(nA); nA.load();
  // P5: clasificación ya guardada de antes + la lectura FALLA al arrancar (llave del cifrado en reposo aún no lista)
  nA.files.set('nexo_game_stats.json', JSON.stringify({ [OTRO]: { c4: { w: 5, l: 2, d: 1, b: 300, ob: 120 } } }));
  nA.failLoads = /nexo_game_stats/;
  const A = await boot('A', nA);
  const w = A.win;
  const r = { build: path.basename(buildDir) };

  // P1 Tetris solo: cerrar a medias
  const TK = 'nexo_tetris_scores_v1';
  w.localStorage.removeItem(TK);
  w.__nexoOpenTetris();
  w.dispatchEvent(new w.KeyboardEvent('keydown', { key: ' ' }));   // caída rápida: suma puntos
  const pts1 = (function () { const t = w.document.querySelector('.tetris-stat'); const m = t && /(\d+)/.exec(t.textContent); return m ? +m[1] : 0; })();
  w.__nexoCloseTetris();
  const l1 = lb(w, TK);
  r.P1_tetris_cerrar_guarda = pts1 > 0 && l1.length === 1 && l1[0].score === pts1;

  // P2 Tetris solo: segundo plano guarda; seguir y cerrar actualiza la misma (sin duplicar)
  w.localStorage.removeItem(TK);
  w.__nexoOpenTetris();
  if (w.__nexoTetrisOpenAdd) w.__nexoTetrisOpenAdd(40); else w.dispatchEvent(new w.KeyboardEvent('keydown', { key: ' ' }));
  setVis(w, 'hidden');
  const l2a = lb(w, TK);
  setVis(w, 'visible');
  if (w.__nexoTetrisOpenAdd) w.__nexoTetrisOpenAdd(60); else w.dispatchEvent(new w.KeyboardEvent('keydown', { key: ' ' }));
  w.__nexoCloseTetris();
  const l2b = lb(w, TK);
  r.P2_tetris_segundo_plano = l2a.length === 1 && l2a[0].score >= 40;
  r.P2_tetris_sin_duplicar = l2b.length === 1 && l2b[0].score >= 100;

  // P3 Defensor: cerrar a medias (una sola vez)
  const DK = 'nexo_game_scores_v1';
  w.localStorage.removeItem(DK);
  await w.__nexoOpenGame(); // F-237: se lee la primera vez
  const ov = w.document.getElementById('nexo-game-overlay');
  const G = ov && ov.__nexoG;
  if (G) { G.started = true; G.running = true; G.score = 250; }
  setVis(w, 'hidden'); setVis(w, 'visible');
  if (G) G.score = 270;
  if (ov && ov.__nexoClose) ov.__nexoClose();
  const l3 = lb(w, DK);
  r.P3_defensor_cerrar_guarda = l3.length === 1 && l3[0].score === 270;

  // P4 Tetris versus: cerrar a medias → mi mejor puntaje contra ese rival; segundo plano también
  const gid = w.__nexoTvsStart(RIVAL);
  w.__nexoTvsAddScore(gid, 500);
  w.__nexoCloseTvs();
  r.P4_versus_cerrar_guarda = w.__nexoGameH2H(RIVAL, 'tetvs').b === 500;
  w.__nexoTvsAddScore(gid, 200);
  setVis(w, 'hidden'); setVis(w, 'visible');
  r.P4_versus_segundo_plano = w.__nexoGameH2H(RIVAL, 'tetvs').b === 700;
  const h4 = w.__nexoGameH2H(RIVAL, 'tetvs');
  r.P4_versus_sin_resultado = h4.w === 0 && h4.l === 0 && h4.d === 0;   // a medias no cuenta como ganada/perdida

  // P5: la lectura falló al arrancar; una partida nueva no debe pisar el archivo
  w.__nexoGameRecord(RIVAL, 'c4', 'win', 150, 20);
  await sleep(300);
  let f5 = {}; try { f5 = JSON.parse(nA.files.get('nexo_game_stats.json') || '{}'); } catch (e) { f5 = {}; }
  r.P5_no_pisa_si_falla_lectura = !!(f5[OTRO] && f5[OTRO].c4 && f5[OTRO].c4.w === 5);
  nA.failLoads = null;   // la llave ya está lista: el siguiente guardado lee, junta y escribe
  w.__nexoGameRecord(RIVAL, 'c4', 'loss', 40, 160);
  await sleep(300);
  try { f5 = JSON.parse(nA.files.get('nexo_game_stats.json') || '{}'); } catch (e) { f5 = {}; }
  const o5 = f5[OTRO] && f5[OTRO].c4, n5 = f5[RIVAL] && f5[RIVAL].c4, t5 = f5[RIVAL] && f5[RIVAL].tetvs;
  r.P5_junta_lo_viejo_y_lo_nuevo = !!(o5 && o5.w === 5 && o5.l === 2 && n5 && n5.w === 1 && n5.l === 1 && n5.b === 150 && t5 && t5.b === 700);

  const keys = Object.keys(r).filter((k) => k !== 'build');
  const ok = keys.every((k) => r[k] === true);
  r.resultado = ok ? 'OK' : 'FALLO';
  try { fs.writeFileSync(path.join(__dirname, 'last_logs_puntajes.txt'), logs.join('\n')); } catch (e) { /* sin registro */ }
  console.log('PUNTAJES ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
