// D-14 (dueño 22-12 y 24-12): JUEGOS. A conoce a B (jugaron una partida) y a C (nunca jugaron).
//  J1  el salón son botones con su símbolo: los juegos (Tetris el primero) y la clasificación; el Tetris enseña mi récord;
//  J2  (dueño 24-12) mi marca le llega a TODOS mis contactos, también a C, que nunca jugó conmigo, y la suya vuelve; sin aviso ni «no leído»;
//  J3  una tabla por juego, por mejor puntaje: Tetris de uno la primera, el versus aparte, sin «Todos»;
//  J4  uno más bajo no se manda; el freno: otra marca enseguida espera; lo falso (negativo, texto, de quien no es contacto, otro juego) no
//      entra; sigue tras reiniciar y al juntarse un contacto reinstalado.
// Uso: node records.js <dir_build>. Imprime RECORDS {json} y escribe last_logs_records.txt
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noL2: true, noTor: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
const vis = {};
const VOSEO = /(^|[^a-záéíóúüñ])(mirá|tocá|podés|tenés|querés|activá|silenciá|elegí|vos)(?![a-záéíóúüñ])/i;
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 300))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
      win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; win.HTMLElement.prototype.scrollIntoView = function () {};
      Object.defineProperty(win.document, 'visibilityState', { configurable: true, get: () => vis[name] || 'visible' });
      Object.defineProperty(win.document, 'hidden', { configurable: true, get: () => (vis[name] || 'visible') === 'hidden' });
      win.navigator.mediaDevices = { getUserMedia: () => Promise.reject(new Error('sin micrófono en el simulador')) };
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
function setVisible(p, on) { vis[p.name] = on ? 'visible' : 'hidden'; p.native.setAppActive(on); p.win.document.dispatchEvent(new p.win.Event('visibilitychange')); }
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
const $ = (p, sel) => p.win.document.querySelector(sel);
async function openChat(p, cid) { try { await p.win.bleInterface.openChat(cid); } catch (e) {} await sleep(600); }
async function closeChat(p) { p.win.dispatchEvent(new p.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(300); }
function typeSend(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(250); } return null; }
async function msgsOf(p, cid) { try { return (await p.win.vaultLoadMessages(cid)) || []; } catch (e) { return []; } }
const has = async (p, cid, txt) => (await msgsOf(p, cid)).some((m) => !m.hidden && String(m.content).indexOf(txt) >= 0);
const unreadOf = (p, cid) => { try { const u = (p.win.bleInterface.unreadSummary() || []).find((x) => String(x.chatId).toLowerCase() === cid); return u ? u.count : 0; } catch (e) { return -1; } };
// avisos de mensaje (no de llamada) de un chat desde la marca n0
const msgNotifs = (n, chat, n0) => n.notifLog.slice(n0).filter((x) => x.chatId === chat && !x.call && !x.callEnd && !x.update);

const juega = (p, s) => { const l = JSON.parse(p.win.localStorage.getItem('nexo_tetris_scores_v1') || '[]'); l.push({ id: 'x' + s, score: s, lines: 1, ts: Date.now() }); l.sort((a, b) => b.score - a.score); p.win.localStorage.setItem('nexo_tetris_scores_v1', JSON.stringify(l)); p.win.dispatchEvent(new p.win.CustomEvent('nexo:tetris:fin')); };
const suyo = (p, nx, g) => (((p.win.__nexoGameStatsRaw()[nx] || {})[g || 'tetris'] || {}).r) | 0;
const recs = async (p, cid) => (await msgsOf(p, cid)).filter((m) => /"act":"rec"/.test(String(m.content)));

(async () => {
  const r = { prueba: 'records', build: path.basename(buildDir) };
  const radio = new Radio(), M = ['AA:AA:AA:AA:AA:01', 'BB:BB:BB:BB:BB:02', 'CC:CC:CC:CC:CC:03'];
  const N = M.map((m, i) => new NativePhone('ABC'[i], m, Object.assign({}, base))); N.forEach((n) => { radio.add(n); n.load(); });
  let [A, B, C] = await Promise.all(N.map((n, i) => boot('ABC'[i], n)));
  const fin = (ok) => { r.resultado = ok ? 'OK' : 'FALLO'; console.log('RECORDS ' + JSON.stringify(r)); fs.writeFileSync(path.join(__dirname, 'last_logs_records.txt'), logs.join('\n')); process.exit(ok ? 0 : 1); };
  const [idA, idB, idC] = [A, B, C].map((p) => p.win.bleInterface.localNexoId.toLowerCase());
  A.win.bleInterface.togglePanel(); const ok2 = (await addFound(A, 'B')) && (await addFound(A, 'C')); A.win.bleInterface.togglePanel();
  if (!ok2) { r.error = 'no empareja'; fin(false); }
  for (const x of [idB, idC]) { await openChat(A, x); typeSend(A, 'hola ' + x); await closeChat(A); }
  await waitFor(async () => (await has(B, idA, 'hola')) && (await has(C, idA, 'hola')), 30000);
  await openChat(B, idA); typeSend(B, 'hola A'); await waitFor(() => has(A, idB, 'hola A'), 20000); await closeChat(B);
  A.win.__nexoGameRecord(idB, 'tenis', 'win', 120, 10); B.win.__nexoGameRecord(idA, 'tenis', 'loss', 10, 120);
  B.win.localStorage.setItem('nexo_tetris_scores_v1', JSON.stringify([{ id: 'b', score: 900, lines: 3, ts: 1 }]));
  C.win.localStorage.setItem('nexo_tetris_scores_v1', JSON.stringify([{ id: 'c', score: 700, lines: 3, ts: 1 }]));

  const n0 = N[1].notifLog.length, sinLeer = unreadOf(B, idA); juega(A, 1500);
  r.J2_a_B_s = await waitFor(() => suyo(B, idA) === 1500, 30000); r.J2_vuelve_s = await waitFor(() => suyo(A, idB) === 900, 30000);
  r.J2_a_C_s = await waitFor(() => suyo(C, idA) === 1500, 30000); r.J2_C_vuelve_s = await waitFor(() => suyo(A, idC) === 700, 30000); await sleep(1000);
  r.J2_callado = [msgNotifs(N[1], idA, n0).length, unreadOf(B, idA) - sinLeer, (await recs(B, idA)).filter((m) => !m.hidden).length];
  r.J2_tenis = [suyo(B, idA, 'tenis'), suyo(C, idA, 'tenis')];
  r.J2_ok = [r.J2_a_B_s, r.J2_vuelve_s, r.J2_a_C_s, r.J2_C_vuelve_s].every((x) => x !== null) && r.J2_callado.join() === '0,0,0' && r.J2_tenis.join() === '120,120';

  A.win.__nexoOpenGamePicker(idB); await sleep(200);
  const b4 = Array.from(A.win.document.querySelectorAll('#game-picker-overlay .game-pick-item')); r.J1 = b4.map((b) => [(b.querySelector('.game-pick-emoji') || {}).textContent, (b.querySelector('.game-pick-name') || {}).textContent, ((b.querySelector('.game-pick-score') || {}).textContent) || ''].join('|'));
  r.J1_ok = b4.length === 6 && r.J1.every((x) => /^\S+\|[^|]+\|/.test(x)) && r.J1.some((x) => /\|Bloques\|★ 1500$/.test(x)) && /^🏆\|Clasificación\|/.test(r.J1[5]) && r.J1.some((x) => /\|Tenis versus\|/.test(x)) && !/Conecta|📅/.test(r.J1.join()) && r.J1.some((x) => new RegExp('^\\D+' + new Date().getDate() + '\\|Reto de hoy\\|').test(x));

  click(A.win, A.win.document.querySelector('.game-rank-open')); await sleep(200);
  const txt = () => Array.from(A.win.document.querySelectorAll('#game-rank-overlay .game-rank-row')).map((e) => e.querySelector('.game-rank-name').textContent + ' ' + e.querySelector('.game-rank-score').textContent);
  const tab = async (v) => { click(A.win, A.win.document.querySelector('#game-rank-overlay .game-rank-segbtn[data-v="' + v + '"]')); await sleep(150); return txt(); };
  r.J3_pestanas = Array.from(A.win.document.querySelectorAll('#game-rank-overlay .game-rank-segbtn')).map((b) => b.dataset.v); r.J3_tetris = txt(); r.J3_vs = await tab('tetvs'); r.J3_tenis = await tab('tenis'); A.win.__nexoCloseGamePicker();
  r.J3_ok = r.J3_pestanas[0] === 'tetris' && r.J3_pestanas.indexOf('tetvs') > 0 && r.J3_pestanas.indexOf('') < 0 && r.J3_tetris.join() === 'Tú ★ 1500,B ★ 900,C ★ 700' && !r.J3_vs.length && r.J3_tenis.join() === 'Tú ★ 120  ·  1G · 0P,B ★ 10  ·  0G · 1P';

  juega(A, 700); juega(A, 2000); await sleep(7000); r.J4_freno = [suyo(B, idA), suyo(C, idA)];
  const falso = (de, x) => A.win.dispatchEvent(new A.win.CustomEvent('nexo:ble:messageReceived', { detail: { content: JSON.stringify(Object.assign({ type: 'nexo_act', act: 'rec' }, x)), senderNexoId: de, deviceUUID: de, messageId: 'msg' + Date.now() + Math.random().toString(36).slice(2, 7), timestamp: Date.now(), e2e: true } }));
  falso(idB, { r: { tetris: -5 } }); falso(idB, { r: { tetris: '<b>9' } }); falso(idB, { r: 'tetris' }); falso('nx99999999', { r: { tetris: 99999 } }); falso(idB, { r: { otro: 99999, __proto__: 5 } }); falso(idB, { d: [20200101, 5] }); await sleep(500);
  r.J4_falso = [suyo(A, idB), Object.keys(A.win.__nexoGameStatsRaw()).sort().join() === [idB, idC].sort().join(), !!(A.win.__nexoGameStatsRaw()[idB].otro || A.win.__nexoGameStatsRaw()[idB].dia)];
  await sleep(500); A.win.close(); N[0].destroyActivity(); await sleep(600); N[0].load(); A = await boot('A', N[0]); await sleep(800); r.J4_reinicio = suyo(A, idB);
  A.win.dispatchEvent(new A.win.CustomEvent('nexo:contacto:unido', { detail: { de: idB, a: idC } })); await sleep(300); r.J4_unido = [suyo(A, idB), suyo(A, idC), A.win.__nexoGameH2H(idC, 'tenis').w];
  r.J4_ok = r.J4_unido.join() === '0,900,1' && r.J4_freno.join() === '1500,1500' && r.J4_falso.join() === '900,true,false' && r.J4_reinicio === 900;
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|net::ERR|fetch|micrófono|getUserMedia/.test(l)).slice(0, 5);
  fin(r.J1_ok && r.J2_ok && r.J3_ok && r.J4_ok && !r.errores.length);
})().catch((e) => { console.log('RECORDS ' + JSON.stringify({ prueba: 'records', resultado: 'FALLO', error: String(e && e.stack).replace(/"/g, "'").slice(0, 400) })); fs.writeFileSync(path.join(__dirname, 'last_logs_records.txt'), logs.join('\n')); process.exit(1); });
