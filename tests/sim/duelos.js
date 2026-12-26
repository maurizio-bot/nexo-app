// D-21 (dueño 22-12): RETO DE HOY, TENIS y LABERINTO. A y B son contactos y ya jugaron una partida.
//  R1  el reto da a los dos las mismas piezas; mi mejor puntaje de hoy le llega al otro y sale en la clasificación; no toca la partida guardada
//      ni el récord del Tetris; una fecha que no es de estos días no entra;
//  R2  tenis: A invita desde el salón, a B le sale en el chat y acepta; la pelota va y viene; quien no llega da el punto; a 7 se acaba y cuenta
//      igual en los dos teléfonos;
//  R3  laberinto: un fantasma comido le aparece al otro; al perder las 3 vidas, gana el otro; cuenta igual en los dos;
//  R4  lo falso no entra (invitación vieja, de otro, evento repetido o de otro contacto, números raros) y lo adelantado espera su turno;
//  R5  «Ahora no» se lo dice al que invita;  R6  textos en los 18 idiomas y los eventos entregados no se quedan en el historial;
//  R8  retos cruzados: una sola partida en los dos; irse a mitad se le dice al otro y no cuenta; app muerta a mitad: el otro no se queda atascado;
//      app oculta: los dos se paran; el «no» que se adelanta a su invitación la anula;
//  R7  el laberinto solo: 30 partidas al azar sin salirse de los pasillos y siempre se puede acabar.
// Uso: node duelos.js <dir_build>. Imprime DUELOS {json} y escribe last_logs_duelos.txt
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
  const r = { prueba: 'duelos', build: path.basename(buildDir) };
  const radio = new Radio(), M = ['AA:AA:AA:AA:AA:01', 'BB:BB:BB:BB:BB:02'];
  const N = M.map((m, i) => new NativePhone('AB'[i], m, Object.assign({}, base))); N.forEach((n) => { radio.add(n); n.load(); });
  const [A, B] = await Promise.all(N.map((n, i) => boot('AB'[i], n)));
  const fin = (ok) => { r.resultado = ok ? 'OK' : 'FALLO'; console.log('DUELOS ' + JSON.stringify(r)); fs.writeFileSync(path.join(__dirname, 'last_logs_duelos.txt'), logs.join('\n')); process.exit(ok ? 0 : 1); };
  const [idA, idB] = [A, B].map((p) => p.win.bleInterface.localNexoId.toLowerCase());
  A.win.bleInterface.togglePanel(); const ok2 = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!ok2) { r.error = 'no empareja'; fin(false); }
  await openChat(A, idB); typeSend(A, 'hola B'); await waitFor(() => has(B, idA, 'hola B'), 30000);
  await openChat(B, idA); typeSend(B, 'hola A'); await waitFor(() => has(A, idB, 'hola A'), 20000);
  A.win.__nexoGameRecord(idB, 'tetvs', 'win', 120, 10); B.win.__nexoGameRecord(idA, 'tetvs', 'loss', 10, 120);

  // ---------- R1 ----------
  const piezas = (p) => { const l = []; for (let i = 0; i < 6; i++) { p.win.__nexoTetrisPlay('H'); p.win.__nexoTetrisPlay('D'); } l.push(p.win.__nexoTetrisOpenState().grid.map((x) => (Array.isArray(x) ? x.map((c) => c || '.').join('') : x)).join('|')); return l.join(); };
  r.R1_abre = (await elige(A, idB, 'Reto de hoy')) && (await elige(B, idA, 'Reto de hoy')); r.R1_titulo = ($(A, '#tetris-overlay .tetris-title') || {}).textContent;
  r.R1_iguales = piezas(A) === piezas(B); A.win.__nexoTetrisOpenAdd(5000); const pts = A.win.__nexoTetrisOpenState().score; A.win.__nexoCloseTetris(); B.win.__nexoCloseTetris();
  r.R1_llega_s = await waitFor(() => ((B.win.__nexoGameStatsRaw()[idA] || {}).dia || {}).ob === pts, 90000); /* un rival recibe como mucho una vez por minuto */ r.R1_rank = await rank(B, 'dia');
  r.R1_aparte = !A.win.__nexoTetrisSaved() && !(JSON.parse(A.win.localStorage.getItem('nexo_tetris_scores_v1') || '[]')).length;
  A.win.dispatchEvent(new A.win.CustomEvent('nexo:ble:messageReceived', { detail: { content: JSON.stringify({ type: 'nexo_act', act: 'rec', r: {}, d: [20200101, 99999] }), senderNexoId: idB, deviceUUID: idB, messageId: 'msg' + Date.now() + 'dia', timestamp: Date.now() } })); await sleep(400);
  r.R1_vieja = (await rank(A, 'dia')).filter((x) => /99999/.test(x)).length;
  r.R1_ok = r.R1_abre && r.R1_titulo === 'Reto de hoy' && r.R1_iguales && pts >= 5000 && r.R1_llega_s !== null && r.R1_rank.some((x) => x.indexOf('★ ' + pts) > 0) && r.R1_aparte && r.R1_vieja === 0;

  // ---------- R2 ----------
  await elige(A, idB, 'Tenis versus'); r.R2_espera = ($(A, '.duelo-aviso') || {}).textContent;
  r.R2_invita_s = await waitFor(() => !!pie(B), 20000); r.R2_texto = ($(B, '.duelo-aviso') || {}).textContent; click2(B, '#duelo-overlay .tetris-again');
  r.R2_empieza_s = await waitFor(() => { const g = A.win.__nexoDuelo(idB); return g && g.fase === 'juego'; }, 20000);
  const gA = A.win.__nexoDuelo(idB), gB = B.win.__nexoDuelo(idA); let toques = 0, juegaA = true;
  const mano = setInterval(() => { [gA, gB].forEach((g) => { const s = g.st; toques = Math.max(toques, s.toques | 0); if (s.p && !s.p.va) s.r = g === gB || juegaA ? s.p.z : (s.p.z > 500 ? 0 : 1000); }); if (toques >= 6) juegaA = false; }, 50);
  r.R2_fin_s = await waitFor(() => gA.fase === 'fin' && gB.fase === 'fin', 90000); clearInterval(mano);
  r.R2_toques = toques; r.R2_marca = [gA.st.yo, gA.st.el, gB.st.yo, gB.st.el]; r.R2_gana = [gA.gana, gB.gana];
  r.R2_cuenta = [A.win.__nexoGameH2H(idB, 'tenis'), B.win.__nexoGameH2H(idA, 'tenis')].map((x) => [x.w, x.l, x.b, x.ob].join('-'));
  { const a = A.win.__nexoGameH2H(idB, 'tenis'), b = B.win.__nexoGameH2H(idA, 'tenis'); r.R2_puntos = a.b === b.ob && a.ob === b.b && b.b >= 700 && a.b > 0; } // el mismo puntaje en los dos
  r.R2_ok = /Esperando a B/.test(r.R2_espera || '') && r.R2_invita_s !== null && /te reta/.test(r.R2_texto || '') && r.R2_empieza_s !== null && r.R2_toques >= 6 && r.R2_marca.join() === '0,7,7,0' && r.R2_gana.join() === 'false,true' && r.R2_cuenta[0].split('-').slice(0, 2).join() === '0,1' && r.R2_cuenta[1].split('-').slice(0, 2).join() === '1,0' && r.R2_puntos;
  A.win.__nexoCloseDuelo(); B.win.__nexoCloseDuelo();

  // ---------- R3 ----------
  await elige(A, idB, 'Laberinto versus'); await waitFor(() => !!pie(B) && !!B.win.__nexoDuelo(idA) && B.win.__nexoDuelo(idA).J.id === 'lab', 20000); click2(B, '#duelo-overlay .tetris-again');
  await waitFor(() => A.win.__nexoDuelo(idB).fase === 'juego', 20000);
  const lA = A.win.__nexoDuelo(idB), lB = B.win.__nexoDuelo(idA), GA = lA.st.G, GB = lB.st.G; GA.vidas = 99; GB.vidas = 99;
  const encima = (G, asusta) => { const f = G.fan[0]; Object.assign(f, { x: G.y.x, y: G.y.y, px: G.y.x, py: G.y.y, k: 0, sale: 0, asusta: asusta }); G.y.k = 0; G.susto = asusta ? 5000 : 0; };
  encima(GA, true); A.win.__nexoLab.pasa(lA, 20); r.R3_mandados = lA.st.mandados;
  r.R3_llega_s = await waitFor(() => lB.st.recibidos >= 1 && GB.fan.some((f) => f.hasta), 15000);
  GA.vidas = 1; encima(GA, false); A.win.__nexoLab.pasa(lA, 20); r.R3_muere = GA.muerto; const pA = GA.puntos;
  r.R3_fin_s = await waitFor(() => lA.fase === 'fin' && lB.fase === 'fin', 20000); r.R3_gana = [lA.gana, lB.gana];
  r.R3_cuenta = [A.win.__nexoGameH2H(idB, 'lab'), B.win.__nexoGameH2H(idA, 'lab')].map((x) => [x.w, x.l].join('-')); r.R3_sus_puntos = B.win.__nexoGameH2H(idA, 'lab').ob === pA;
  r.R3_ok = r.R3_mandados >= 1 && r.R3_llega_s !== null && r.R3_muere && r.R3_fin_s !== null && r.R3_gana.join() === 'false,true' && r.R3_cuenta.join() === '0-1,1-0' && r.R3_sus_puntos;
  A.win.__nexoCloseDuelo(); B.win.__nexoCloseDuelo();

  // ---------- R5: ahora no ----------
  await elige(A, idB, 'Tenis versus'); await waitFor(() => !!pie(B) && B.win.__nexoDuelo(idA).fase === 'invitado', 20000); click2(B, '#duelo-overlay .tetris-close');
  r.R5_dice_s = await waitFor(() => /no puede jugar/.test(($(A, '.duelo-aviso') || {}).textContent || ''), 15000); r.R5_ok = r.R5_dice_s !== null && !$(B, '#duelo-overlay'); A.win.__nexoCloseDuelo();

  // ---------- R4: lo falso (B recibe) ----------
  const X = 'nx99999999', g0 = B.win.__nexoDuelo(idA).gid, ult = () => B.win.__nexoDuelo(idA);
  inyecta(B, idA, { g: 'tenis', gid: 'dvieja0001', n: 1, e: 'inv', t: Date.now() - 3600000 }); inyecta(B, idA, { g: 'tenis', gid: '__proto__', n: 1, e: 'inv', t: Date.now() });
  inyecta(B, idA, { g: 'tenis', gid: 'dsininvita1', n: 1, e: 'gol', x: 1, z: 1, d: 900 }); inyecta(B, X, { g: 'tenis', gid: 'ddeotro0001', n: 1, e: 'inv', t: Date.now() }); await sleep(500);
  r.R4_nada = ult().gid === g0 && !B.win.__nexoDuelo(X) && !$(B, '#duelo-overlay');
  A.win.__nexoDueloPartidas.dbuena00001 = { opp: idB, J: null, fase: 'fin', cola: {}, vistos: {} }; // A de verdad no sabe de esta partida y contestaría «no»: que calle
  inyecta(B, idA, { g: 'tenis', gid: 'dbuena00001', n: 1, e: 'inv', t: Date.now() }); await sleep(400); click2(B, '#duelo-overlay .tetris-again'); const gx = ult(); r.R4_entra = gx.gid === 'dbuena00001' && gx.fase === 'juego';
  inyecta(B, X, { g: 'tenis', gid: 'dbuena00001', n: 2, e: 'gol', x: 500, z: 500, d: 900 }); inyecta(B, idA, { g: 'tenis', gid: 'dbuena00001', n: 1.5, e: 'gol', x: 500, z: 500, d: 900 }); await sleep(200); r.R4_ajeno = gx.entra === 1 && !gx.st.p;
  inyecta(B, idA, { g: 'tenis', gid: 'dbuena00001', n: 2, e: 'gol', x: '<b>', z: 1e9, d: 1 }); await sleep(200); r.R4_raro = !gx.st.p;
  inyecta(B, idA, { g: 'tenis', gid: 'dbuena00001', n: 4, e: 'gol', x: 100, z: 900, d: 1700 }); await sleep(200); r.R4_adelantado = gx.entra === 2 && !gx.st.p;
  inyecta(B, idA, { g: 'tenis', gid: 'dbuena00001', n: 3, e: 'nada' }); await sleep(200); r.R4_en_orden = gx.entra === 4 && !!gx.st.p && gx.st.p.z === 100;
  r.R4_ok = r.R4_nada && r.R4_entra && r.R4_ajeno && r.R4_raro && r.R4_adelantado && r.R4_en_orden; B.win.__nexoCloseDuelo();

  // ---------- R8 ----------
  A.win.__nexoCloseDuelo(); await sleep(300); const de = (p, cid) => p.win.__nexoDuelo(cid), av = (p) => ($(p, '.duelo-aviso') || {}).textContent || '', cuentas = () => JSON.stringify([A.win.__nexoGameStatsRaw(), B.win.__nexoGameStatsRaw()]), c0 = cuentas();
  await Promise.all([elige(A, idB, 'Laberinto versus'), elige(B, idA, 'Laberinto versus')]);
  r.R8_cruzados_s = await waitFor(() => de(A, idB).fase === 'juego' && de(B, idA).fase === 'juego' && de(A, idB).gid === de(B, idA).gid, 25000);
  if (r.R8_cruzados_s !== null) { [de(A, idB), de(B, idA)].forEach((g) => { g.st.G.vidas = 99; }); }
  setVisible(B, false); r.R8_pausa_s = await waitFor(() => de(A, idB).pausaEl && /En pausa/.test($(A, '.duelo-marca').textContent), 15000); setVisible(B, true); r.R8_sigue_s = await waitFor(() => !de(A, idB).pausaEl, 15000);
  B.win.__nexoCloseDuelo(); r.R8_se_fue_s = await waitFor(() => /dejó la partida/.test(av(A)), 15000);
  await elige(A, idB, 'Laberinto versus'); await waitFor(() => !!pie(B), 20000); click2(B, '#duelo-overlay .tetris-again'); await waitFor(() => de(A, idB).fase === 'juego', 20000);
  const mu = de(A, idB).gid; delete B.win.__nexoDueloPartidas[mu]; $(B, '#duelo-overlay').remove(); await sleep(5200); // la app de B murió a mitad
  const gm = de(A, idB); gm.st.G.vidas = 1; encima(gm.st.G, false); A.win.__nexoLab.pasa(gm, 20); r.R8_muerta_s = await waitFor(() => /dejó la partida/.test(av(A)), 20000); r.R8_no_cuenta = cuentas() === c0;
  inyecta(B, idA, { g: 'tenis', gid: 'dcancelada1', n: 2, e: 'no' }); inyecta(B, idA, { g: 'tenis', gid: 'dcancelada1', n: 1, e: 'inv', t: Date.now() }); await sleep(400); r.R8_cancelada = !B.win.__nexoDueloPartidas.dcancelada1;
  r.R8_ok = [r.R8_cruzados_s, r.R8_pausa_s, r.R8_sigue_s, r.R8_se_fue_s, r.R8_muerta_s].every((x) => x !== null) && r.R8_no_cuenta && r.R8_cancelada; A.win.__nexoCloseDuelo();

  // ---------- R6 ----------
  const { importSrc } = require('./srcmod'); r.R6_faltan = [];
  const K = ['game_dia_t', 'game_dia_s', 'game_dia_v', 'game_ten_t', 'game_ten_a', 'game_lab_t', 'game_lab_a', 'duelo_inv', 'duelo_espera', 'duelo_no', 'duelo_jugar', 'duelo_ahora_no', 'duelo_ido', 'duelo_pausa'];
  for (const l of ['es', 'it', 'en', 'pt', 'fr', 'de', 'id', 'hi', 'uk', 'ru', 'tr', 'vi', 'th', 'tl', 'ar', 'ja', 'ko', 'zh', 'fa', 'ur', 'my', 'sw', 'am', 'bn', 'ps', 'ne', 'ha', 'ht', 'mg']) {
    const T = (await importSrc('ui/i18n/' + l + '_b.js')).default;
    K.forEach((k) => { if (!T[k] || VOSEO.test(T[k]) || (/^(game_lab_a|duelo_(inv|espera|no|ido|pausa))$/.test(k) && !/\{n\}/.test(T[k])) || (/^duelo_inv$/.test(k) && !/\{j\}/.test(T[k]))) r.R6_faltan.push(l + '.' + k); });
  }
  r.R6_quedan = null; const quedan = async () => (await msgsOf(A, idB)).filter((m) => m._own && /"act":"game"/.test(String(m.content))).length;
  await waitFor(async () => (r.R6_quedan = await quedan()) === 0, 15000); r.R6_ok = !r.R6_faltan.length && r.R6_quedan === 0;

  // ---------- R7 ----------
  const Lb = await importSrc('ui/laberinto.js'); let sem = 7; const azar = () => { sem = (sem * 16807) % 2147483647; return sem / 2147483647; }; r.R7_mal = 0; r.R7_sin_acabar = 0; r.R7_comidos = 0;
  for (let k = 0; k < 30; k++) {
    const G = Lb.nuevoLab(azar); let i = 0;
    for (; i < 60000 && !G.muerto; i++) { if (azar() < 0.2) G.y.q = Math.floor(azar() * 4); r.R7_comidos += Lb.avanzaLab(G, 33).comidos; if (i % 200 === 0) Lb.extraLab(G); if ([G.y].concat(G.fan).some((o) => Lb.PLANO[o.y][o.x] === '#') || Lb.PLANO[G.y.y][G.y.x] === '=') r.R7_mal++; }
    if (!G.muerto) r.R7_sin_acabar++;
  }
  r.R7_ok = r.R7_mal === 0 && r.R7_sin_acabar === 0 && r.R7_comidos > 0;
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|net::ERR|fetch|micrófono|getUserMedia/.test(l)).slice(0, 5);
  fin([1, 2, 3, 4, 5, 6, 7, 8].every((n) => r['R' + n + '_ok']) && !r.errores.length);
})().catch((e) => { console.log('DUELOS ' + JSON.stringify({ prueba: 'duelos', resultado: 'FALLO', error: String(e && e.stack).replace(/"/g, "'").slice(0, 400) })); fs.writeFileSync(path.join(__dirname, 'last_logs_duelos.txt'), logs.join('\n')); process.exit(1); });
