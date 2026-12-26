// PAUSA EN TODOS LOS JUEGOS (dueño 24-12 23:40 UTC: «en todos los juegos debe de haber un botón de pausa»). A y B son contactos.
//  P1  tenis: A pone pausa → se paran LOS DOS (ni un golpe ni un punto, aunque la raqueta no esté); el otro ve quién pausó y no puede reanudar;
//      salir de la app y volver no quita la pausa puesta a mano; al reanudar, 3-2-1 en los dos y se sigue;
//  P2  laberinto: igual, y un «sig» viejo que llega tarde no lo echa a andar, ni un «pau» viejo lo deja parado;
//  P3  los dos pausan a la vez: hasta que no reanudan los dos, no se sigue;  P4  el otro puede cerrar durante la pausa;
//  P5  Tetris versus: igual que el tenis; al cerrar quien pausó, el otro sigue;  P6  con una versión vieja enfrente (no entiende la pausa) no sale el botón;
//  P7  textos en los 18 idiomas;  P8  salir de la app en plena cuenta: al volver, se cuenta otra vez en los dos;
//  P9  «Nueva partida» de quien esperaba: la partida vieja no revive ni apunta una derrota.
// Uso: node pausajuegos.js <dir_build>. Imprime PAUSAJUEGOS {json} y escribe last_logs_pausajuegos.txt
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


const click2 = (p, sel) => { const e = $(p, sel); click(p.win, e); return !!e; };
const elige = async (p, cid, txt) => { p.win.__nexoOpenGamePicker(cid); await sleep(150); const b = Array.from(p.win.document.querySelectorAll('#game-picker-overlay .game-pick-item')).find((x) => (x.querySelector('.game-pick-name') || {}).textContent === txt); click(p.win, b); await sleep(150); return !!b; };
const pie = (p) => $(p, '#duelo-overlay .tetris-again');
const rank = async (p, v) => { p.win.__nexoOpenLeaderboard(); await sleep(150); click(p.win, $(p, '#game-rank-overlay .game-rank-segbtn[data-v="' + v + '"]')); await sleep(150); const l = Array.from(p.win.document.querySelectorAll('#game-rank-overlay .game-rank-row')).map((e) => e.querySelector('.game-rank-name').textContent + ' ' + e.querySelector('.game-rank-score').textContent); p.win.__nexoCloseGamePicker(); return l; };
let seqF = 0;
const inyecta = (p, de, x) => p.win.dispatchEvent(new p.win.CustomEvent('nexo:ble:messageReceived', { detail: { content: JSON.stringify(Object.assign({ type: 'nexo_act', act: 'game' }, x)), senderNexoId: de, deviceUUID: de, messageId: 'msg' + Date.now() + 'falso' + (seqF++), timestamp: Date.now() } }));

(async () => {
  const r = { prueba: 'pausajuegos', build: path.basename(buildDir) };
  const radio = new Radio(), M = ['AA:AA:AA:AA:AA:01', 'BB:BB:BB:BB:BB:02'];
  const N = M.map((m, i) => new NativePhone('AB'[i], m, Object.assign({}, base))); N.forEach((n) => { radio.add(n); n.load(); });
  const [A, B] = await Promise.all(N.map((n, i) => boot('AB'[i], n)));
  const fin = (ok) => { r.resultado = ok ? 'OK' : 'FALLO'; console.log('PAUSAJUEGOS ' + JSON.stringify(r)); fs.writeFileSync(path.join(__dirname, 'last_logs_pausajuegos.txt'), logs.join('\n')); process.exit(ok ? 0 : 1); };
  const [idA, idB] = [A, B].map((p) => p.win.bleInterface.localNexoId.toLowerCase());
  A.win.bleInterface.togglePanel(); const ok2 = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!ok2) { r.error = 'no empareja'; fin(false); }
  await openChat(A, idB); typeSend(A, 'hola B'); await waitFor(() => has(B, idA, 'hola B'), 30000);
  await openChat(B, idA); typeSend(B, 'hola A'); await waitFor(() => has(A, idB, 'hola A'), 20000);

  const de = (p, cid) => p.win.__nexoDuelo(cid), clic = (p, sel) => { const e = $(p, sel); if (!e || e.disabled) return false; click(p.win, e); return true; };
  const capa = (p, ov) => { const c = $(p, ov + ' .pausa-capa'); return c ? { texto: c.querySelector('.pausa-txt') ? c.querySelector('.pausa-txt').textContent : '', num: c.querySelector('.pausa-num') ? c.querySelector('.pausa-num').textContent : '', boton: !!c.querySelector('.pausa-sigue') && c.querySelector('.pausa-sigue').style.display !== 'none' } : null; };
  const reta = async (txt, id) => { await elige(A, idB, txt); await waitFor(() => !!pie(B) && de(B, idA) && de(B, idA).J.id === id, 20000); click2(B, '#duelo-overlay .tetris-again'); await waitFor(() => de(A, idB).fase === 'juego' && de(B, idA).fase === 'juego', 20000); return [de(A, idB), de(B, idA)]; };
  const D = '#duelo-overlay';

  // ---------- P1: tenis ----------
  {
    const [gA, gB] = await reta('Tenis versus', 'tenis'); let juega = true;
    const mano = setInterval(() => [gA, gB].forEach((g) => { const s = g.st; if (s.p && !s.p.va) s.r = juega ? s.p.z : (s.p.z > 500 ? 0 : 1000); }), 40);
    r.P1_van_s = await waitFor(() => (gB.st.toques | 0) >= 2, 15000);
    const foto = () => [gA, gB].map((g) => [g.st.yo, g.st.el, g.st.toques, g.st.golYo].join('/')).join(' ');
    r.P1_boton = clic(A, D + ' .duelo-p'); juega = false; // nadie devuelve: sin pausa de verdad habría puntos enseguida
    r.P1_otro_s = await waitFor(() => capa(B, D), 10000); await sleep(400); const f0 = foto(); await sleep(4000); r.P1_quietos = f0 === foto() || [f0, foto()];
    r.P1_capa_A = capa(A, D); r.P1_capa_B = capa(B, D); r.P1_B_no_reanuda = !clic(B, D + ' .duelo-p') && !clic(B, D + ' .pausa-sigue');
    setVisible(A, false); await sleep(800); setVisible(A, true); setVisible(B, false); await sleep(800); setVisible(B, true); await sleep(4000);
    r.P1_volver_no_quita = f0 === foto() && !!(capa(A, D) || {}).boton && /A/.test((capa(B, D) || {}).texto || '');
    juega = true; clic(A, D + ' .pausa-sigue'); await sleep(300); r.P1_cuenta_A = (capa(A, D) || {}).num; r.P1_cuenta_B_s = await waitFor(() => /[123]/.test((capa(B, D) || {}).num || ''), 2500); r.P1_aun_no = f0 === foto();
    r.P1_sigue_s = await waitFor(() => !capa(A, D) && !capa(B, D) && foto() !== f0, 12000); clearInterval(mano);
    r.P1_ok = r.P1_van_s !== null && r.P1_boton && r.P1_otro_s !== null && r.P1_quietos === true && !!(r.P1_capa_A || {}).boton && !!r.P1_capa_B && !r.P1_capa_B.boton && /A/.test(r.P1_capa_B.texto) && r.P1_B_no_reanuda && r.P1_volver_no_quita && r.P1_cuenta_A === '3' && r.P1_cuenta_B_s !== null && r.P1_aun_no && r.P1_sigue_s !== null;
    A.win.__nexoCloseDuelo(); await sleep(600); B.win.__nexoCloseDuelo();
  }

  // ---------- P2: laberinto ----------
  const quieto = async (gs, ms) => { const f = () => JSON.stringify(gs.map((g) => [g.st.G.y, g.st.G.fan, g.st.G.puntos])); await sleep(300); const a = f(); await sleep(ms); return a === f(); };
  const [lA, lB] = await reta('Laberinto versus', 'lab'); [lA, lB].forEach((g) => { g.st.G.vidas = 99; });
  r.P2_corre = !(await quieto([lA], 800)) && !(await quieto([lB], 800)); r.P2_boton = clic(B, D + ' .duelo-p'); r.P2_otro_s = await waitFor(() => capa(A, D), 10000); r.P2_quietos = await quieto([lA, lB], 1500);
  { const n = lA.nPau; inyecta(A, idB, { g: 'lab', gid: lA.gid, n: 199, e: 'nada' }); inyecta(A, idB, { g: 'lab', gid: lA.gid, n: 198, e: 'pau' }); await sleep(200); inyecta(A, idB, { g: 'lab', gid: lA.gid, n: 197, e: 'sig' }); await sleep(200); r.P2_viejo = [!!lA.pausaEl, typeof n === 'number']; lA.nPau = n; lA.pausaEl = 2; }
  clic(B, D + ' .pausa-sigue'); r.P2_sigue_s = await waitFor(async () => !capa(A, D) && !capa(B, D) && !(await quieto([lA], 300)) && !(await quieto([lB], 300)), 12000);
  r.P2_ok = r.P2_corre && r.P2_boton && r.P2_otro_s !== null && r.P2_quietos && r.P2_viejo.join() === 'true,true' && r.P2_sigue_s !== null;

  // ---------- P3: los dos a la vez ----------
  r.P3_botones = clic(A, D + ' .duelo-p') && clic(B, D + ' .duelo-p'); await waitFor(() => lA.pausaEl && lB.pausaEl, 10000); clic(A, D + ' .pausa-sigue'); await sleep(4500);
  r.P3_espera = await quieto([lA, lB], 1000); r.P3_capa_A = capa(A, D); clic(B, D + ' .pausa-sigue'); r.P3_sigue_s = await waitFor(async () => !capa(A, D) && !capa(B, D) && !(await quieto([lA], 300)), 12000);
  r.P3_ok = r.P3_botones && r.P3_espera && !!r.P3_capa_A && !r.P3_capa_A.boton && r.P3_sigue_s !== null;

  // ---------- P8: salir de la app en plena cuenta: al volver, cuenta otra vez en los dos (nadie arranca de golpe) ----------
  clic(A, D + ' .duelo-p'); await waitFor(() => capa(B, D), 10000); clic(A, D + ' .pausa-sigue'); await sleep(500); setVisible(A, false); await waitFor(() => (capa(B, D) || {}).texto, 10000); await sleep(3500); setVisible(A, true); await sleep(200);
  r.P8_A = (capa(A, D) || {}).num; r.P8_B_s = await waitFor(() => /[123]/.test((capa(B, D) || {}).num || ''), 2500); r.P8_sigue_s = await waitFor(async () => !capa(A, D) && !capa(B, D) && !(await quieto([lA], 300)), 12000);
  r.P8_ok = r.P8_A === '3' && r.P8_B_s !== null && r.P8_sigue_s !== null;

  // ---------- P4: cerrar en pausa ----------
  clic(A, D + ' .duelo-p'); await waitFor(() => capa(B, D), 10000); r.P4_cierra = clic(B, D + ' .duelo-x'); r.P4_lo_sabe_s = await waitFor(() => /dejó la partida/.test(($(A, '.duelo-aviso') || {}).textContent || '') && !capa(A, D), 15000);
  r.P4_ok = r.P4_cierra && r.P4_lo_sabe_s !== null; A.win.__nexoCloseDuelo(); B.win.__nexoCloseDuelo();

  // ---------- P5: Tetris versus ----------
  const T = '#tvs-overlay', est = (p, g) => JSON.stringify(p.win.__nexoTvsPieza(g));
  const verP = (p) => { const b = $(p, T + ' .duelo-p'); return !!b && b.style.display !== 'none'; };
  { const gid = A.win.__nexoTvsStart(idB); await waitFor(() => $(B, T), 20000); r.P5_sale_s = await waitFor(() => verP(A) && verP(B), 15000);
    if (r.P5_sale_s !== null) {
      const q = async (ms) => { await sleep(300); const a = est(A, gid) + est(B, gid); await sleep(ms); return a === est(A, gid) + est(B, gid); };
      r.P5_corre = !(await q(1200)); clic(A, T + ' .duelo-p'); r.P5_otro_s = await waitFor(() => capa(B, T), 10000); clic(B, T + ' .tetris-btn.tl'); clic(A, T + ' .tetris-btn.thd'); r.P5_quietos = await q(2500);
      r.P5_capas = [capa(A, T), capa(B, T)]; clic(A, T + ' .pausa-sigue'); await sleep(300); r.P5_cuenta = (capa(A, T) || {}).num; r.P5_sigue_s = await waitFor(async () => !capa(A, T) && !capa(B, T) && !(await q(1000)), 12000);
      clic(A, T + ' .duelo-p'); await waitFor(() => capa(B, T), 10000); clic(A, T + ' .tetris-close'); r.P5_cerrar_suelta_s = await waitFor(() => !capa(B, T), 10000);
    }
    r.P5_ok = r.P5_sale_s !== null && r.P5_corre && r.P5_otro_s !== null && r.P5_quietos && !!(r.P5_capas[0] || {}).boton && !!r.P5_capas[1] && !r.P5_capas[1].boton && /A/.test(r.P5_capas[1].texto) && r.P5_cuenta === '3' && r.P5_sigue_s !== null && r.P5_cerrar_suelta_s !== null;
    A.win.__nexoTvsTopOut(gid); await sleep(1500); A.win.__nexoCloseTvs(); B.win.__nexoCloseTvs(); }

  // ---------- P6: enfrente, una versión que no entiende la pausa ----------
  inyecta(B, idA, { g: 'tetvs', gid: 'vvieja00001', seq: 1, e: 'start', seed: 7 }); await waitFor(() => $(B, T), 5000); await sleep(1500); r.P6_abre = !!$(B, T); r.P6_sin_boton = !verP(B); r.P6_ok = r.P6_abre && r.P6_sin_boton; B.win.__nexoCloseTvs();

  await openChat(B, idA); inyecta(B, idA, { g: 'tenis', gid: 'dvieja00009', n: 1, e: 'inv', t: Date.now() }); await waitFor(() => pie(B), 5000); clic(B, D + ' .tetris-again'); await sleep(200);
  { const b = $(B, D + ' .duelo-p'); r.P6_tenis = de(B, idA).fase === 'juego' && (!b || b.style.display === 'none'); } r.P6_ok = r.P6_ok && r.P6_tenis; B.win.__nexoCloseDuelo();

  // ---------- P9: «Nueva partida» mientras el otro pausó: la vieja no revive ni cuenta como derrota ----------
  { const cu = () => JSON.stringify([A, B].map((p, i) => { const h = p.win.__nexoGameH2H(i ? idA : idB, 'tetvs'); return [h.w, h.l]; })), c0 = cu(), v = A.win.__nexoTvsStart(idB);
    await waitFor(() => $(B, T) && verP(A) && verP(B), 15000); clic(A, T + ' .duelo-p'); await waitFor(() => capa(B, T), 10000); r.P9_nueva = clic(B, T + ' .pausa-nueva');
    r.P9_llega_s = await waitFor(() => A.win.__nexoTvsGidFor(idB) !== v && !capa(A, T), 15000); await sleep(500); r.P9_vieja_acabada = A.win.__nexoTvsState(v).over; r.P9_no_cuenta = cu() === c0;
    r.P9_ok = r.P9_nueva && r.P9_llega_s !== null && r.P9_vieja_acabada && r.P9_no_cuenta; A.win.__nexoCloseTvs(); B.win.__nexoCloseTvs(); }

  // ---------- P7 ----------
  const { importSrc } = require('./srcmod'); r.P7_faltan = [];
  for (const l of ['es', 'it', 'en', 'pt', 'fr', 'de', 'id', 'hi', 'uk', 'ru', 'tr', 'vi', 'th', 'tl', 'ar', 'ja', 'ko', 'zh', 'fa', 'ur', 'my', 'sw', 'am', 'bn', 'ps', 'ne', 'ha', 'ht', 'mg']) { const X = (await importSrc('ui/i18n/' + l + '_b.js')).default; if (!/\{n\}/.test(X.duelo_pausa_el || '') || VOSEO.test(X.duelo_pausa_el)) r.P7_faltan.push(l); }
  r.P7_ok = !r.P7_faltan.length;
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|net::ERR|fetch|micrófono|getUserMedia/.test(l)).slice(0, 5);
  fin([1, 2, 3, 4, 5, 6, 7, 8, 9].every((n) => r['P' + n + '_ok']) && !r.errores.length);
})().catch((e) => { console.log('PAUSAJUEGOS ' + JSON.stringify({ prueba: 'pausajuegos', resultado: 'FALLO', error: String(e && e.stack).replace(/"/g, "'").slice(0, 400) })); fs.writeFileSync(path.join(__dirname, 'last_logs_pausajuegos.txt'), logs.join('\n')); process.exit(1); });
