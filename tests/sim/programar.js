// D-5 (dueño 22-12): PROGRAMAR un mensaje. «Con la app cerrada a esa hora sale igual o avisa claro; nunca se pierde.»
//  P1  mantener pulsado el botón de enviar (o el clip → «Programar mensaje») abre la hoja; sin texto lo dice; una hora pasada no vale;
//  P2  la caja se vacía, sale la barra, NO se manda antes; a su hora le llega al otro, una vez; el nativo sabe para quién y cuándo, no qué;
//  P3  la hoja con todos: borrar uno, cambiar la hora de otro, enviar otro ahora;
//  P4  app CERRADA a esa hora: el nativo tenía la lista (el aviso y el despertador: ProgramadosTest.kt) y al abrirla sale sola, una vez;
//  P5  más de 12 h tarde: no sale sin preguntar; la barra dice «No salió a su hora» y «Enviar ahora» lo manda;
//  P6  la app murió entre mandarlo y quitarlo de la lista: no se manda dos veces;  P7  en un grupo;  P8  textos en los 18 idiomas;
//  P9  a su hora el contacto estaba bloqueado: no sale ni avisa «toca para mandar», la barra lo dice; si el contacto se une a su ID nuevo, pasa al
//      nuevo; borrado el contacto, fuera.
// Uso: node programar.js <dir_build>. Imprime PROGRAMAR {json} y escribe last_logs_programar.txt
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

const escribe = (p, t) => { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); };
const toque = (p, el, tipo) => { const e = new p.win.Event(tipo, { bubbles: true, cancelable: true }); e.touches = [{ clientX: 300 }]; el.dispatchEvent(e); };
async function pulsa(p) { const b = p.win.document.getElementById('send-btn'); toque(p, b, 'touchstart'); await waitFor(() => !!$(p, '#nexo-prog-sheet'), 3000); toque(p, b, 'touchend'); click(p.win, b); await sleep(50); return $(p, '#nexo-prog-sheet'); }
const dos = (n) => String(n).padStart(2, '0');
const local = (ms) => { const d = new Date(ms); return d.getFullYear() + '-' + dos(d.getMonth() + 1) + '-' + dos(d.getDate()) + 'T' + dos(d.getHours()) + ':' + dos(d.getMinutes()) + ':' + dos(d.getSeconds()); };
async function aLas(p, ms) { click(p.win, $(p, '#nexo-prog-sheet .prog-otra')); await waitFor(() => !!$(p, '.prog-fecha'), 2000); const i = $(p, '.prog-fecha'); i.type = 'text'; i.value = local(ms); click(p.win, $(p, '.prog-ok')); await sleep(200); }
const cuantos = async (p, cid, txt) => (await msgsOf(p, cid)).filter((m) => !m.hidden && String(m.content).indexOf(txt) >= 0).length;
const barra = (p) => { const b = $(p, '#nx-prog-bar'); return b ? b.textContent : null; };
const aviso = (p) => (($(p, '#perm-error-toast') || {}).textContent) || '';

(async () => {
  const r = { prueba: 'programar', build: path.basename(buildDir) };
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base)), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  let [A, B] = await Promise.all([boot('A', nA), boot('B', nB)]);
  const fin = (ok) => { r.resultado = ok ? 'OK' : 'FALLO'; console.log('PROGRAMAR ' + JSON.stringify(r)); fs.writeFileSync(path.join(__dirname, 'last_logs_programar.txt'), logs.join('\n')); process.exit(ok ? 0 : 1); };
  B.win.addEventListener('nexo:groups:invite', (e) => setTimeout(() => { try { B.win.bleInterface.groups.acceptInvite(e.detail.id); } catch (x) {} }, 50));
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); const okB = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!okB) { r.error = 'no empareja'; fin(false); }
  await openChat(A, idB); typeSend(A, 'hola B'); r.par_s = await waitFor(() => has(B, idA, 'hola B'), 30000);

  // ---------- P1 y P2 ----------
  click(A.win, $(A, '.attach-menu-item[data-type="programar"]')); await sleep(150); r.P1_vacio = aviso(A);
  escribe(A, 'feliz cumple [P2]'); r.P1_hoja = !!(await pulsa(A));
  r.P1_opciones = Array.from(A.win.document.querySelectorAll('#nexo-prog-sheet .mm-item')).map((b) => (b.className.match(/prog-\w+|mm-cancel/) || [])[0]);
  await aLas(A, Date.now() - 60000); r.P1_pasada = aviso(A); r.P1_sin_programar = barra(A) === null;
  const f = $(A, '.prog-fecha'), at = Math.ceil(Date.now() / 1000) * 1000 + 4000; if (f) { f.value = local(at); click(A.win, $(A, '.prog-ok')); } await sleep(300);
  r.P2_caja = A.win.document.getElementById('message-input').value; r.P2_barra = barra(A);
  r.P2_nativo = (nA.programados || []).map((x) => [x.chat === idB, x.at === at, Object.keys(x).sort().join()]); r.P2_antes = await cuantos(B, idA, '[P2]');
  r.P1_ok = /Escribe primero/.test(r.P1_vacio) && r.P1_hoja && ['prog-1h', 'prog-man', 'prog-otra', 'mm-cancel'].every((x) => r.P1_opciones.indexOf(x) >= 0) && /aún no haya pasado/.test(r.P1_pasada) && r.P1_sin_programar;
  r.P2_llega_s = await waitFor(() => has(B, idA, '[P2]'), 20000); r.P2_no_antes = Date.now() >= at;
  await waitFor(() => barra(A) === null && !(nA.programados || []).length, 5000);
  r.P2_ok = r.P2_caja === '' && /Programado/.test(r.P2_barra || '') && JSON.stringify(r.P2_nativo) === '[[true,true,"at,chat,id,name"]]' && r.P2_antes === 0 && r.P2_llega_s !== null && r.P2_no_antes && barra(A) === null && !(nA.programados || []).length;

  // ---------- P3: la hoja con todos ----------
  for (const x of ['uno', 'dos', 'tres']) { escribe(A, x + ' [P3]'); await pulsa(A); click(A.win, $(A, '#nexo-prog-sheet .prog-1h')); await sleep(150); }
  r.P3_barra = barra(A);
  const fila = async (txt, acc) => { click(A.win, $(A, '#nx-prog-bar')); await sleep(150); const u = Array.from(A.win.document.querySelectorAll('.nx-prog-uno')).find((e) => e.textContent.indexOf(txt) >= 0); click(A.win, u && u.querySelector(acc)); await sleep(200); };
  await fila('uno [P3]', '.prog-borra'); await fila('dos [P3]', '.prog-ya'); await fila('tres [P3]', '.prog-hora');
  await aLas(A, Date.now() + 4000);
  r.P3_ahora_s = await waitFor(() => has(B, idA, 'dos [P3]'), 15000); r.P3_movido_s = await waitFor(() => has(B, idA, 'tres [P3]'), 20000);
  r.P3_borrado = await cuantos(B, idA, 'uno [P3]');
  await waitFor(() => barra(A) === null, 5000); // la barra se quita DESPUÉS de mandar (await en _saca, programados.js): B puede tenerlo ya y A aún no haberla quitado (roja 24-12 con 3 a la vez)
  r.P3_ok = /^⏰3 mensajes/.test(r.P3_barra || '') && r.P3_ahora_s !== null && r.P3_movido_s !== null && r.P3_borrado === 0 && barra(A) === null;

  // ---------- P7: en un grupo ----------
  await closeChat(A); A.win.NEXO_newGroupWith(); await sleep(400);
  const sheet = A.win.document.getElementById('nexo-group-sheet');
  sheet.querySelectorAll('.nexo-pick-row input').forEach((cb) => { cb.checked = true; cb.dispatchEvent(new A.win.Event('change')); });
  const gnm = sheet.querySelector('#nexo-group-name'); gnm.value = 'Fiesta'; gnm.dispatchEvent(new A.win.Event('input')); click(A.win, sheet.querySelector('#nexo-group-create')); await sleep(800);
  const gid = Object.keys(A.win.bleInterface.groups.list)[0]; await waitFor(() => { const g = B.win.bleInterface.groups.get(gid); return g && !g.inv; }, 30000);
  A.win.NEXO_openGroupChat(gid); await sleep(500); escribe(A, '@' + A.win.bleInterface.groups.memberName(idB) + ' a todos [P7]'); await pulsa(A); await aLas(A, Date.now() + 3000);
  r.P7_llega_s = await waitFor(() => has(B, gid, '[P7]'), 25000); const m7 = (await msgsOf(B, gid)).find((m) => /\[P7\]/.test(m.content)); // D-1: lo programado también menciona
  try { r.P7_mn = JSON.parse(m7.content).mn; } catch (e) { r.P7_mn = null; } r.P7_ok = r.P7_llega_s !== null && !!r.P7_mn && r.P7_mn[0][0] === idB;
  await closeChat(A); await openChat(A, idB);

  // ---------- P4: cerrada a su hora; P5: muy tarde; P6: a medias ----------
  escribe(A, 'con la app cerrada [P4]'); await pulsa(A); const at4 = Date.now() + 3000; await aLas(A, at4); await sleep(600);
  await openChat(A, idB); const pl = nA.plugin(), lee = async () => JSON.parse((await pl.loadFromFile({ filename: 'nexo_programados.json' })).content);
  const ya = (await msgsOf(A, idB)).find((m) => /hola B/.test(m.content)); // ya mandado: hace de «murió antes de quitarlo de la lista»
  A.win.close(); nA.destroyActivity(); await sleep(300);
  r.P4_nativo = (nA.programados || []).length; const g4 = await lee(); r.P4_en_disco = g4.l.length;
  g4.l.push({ id: 'p' + 'tardeabcdefghi', cid: idB, t: 'tarde [P5]', p: 'tarde [P5]', at: Date.now() - 13 * 3600000 }, { id: 'pamediasabcdefg', sid: ya.msgId, cid: idB, t: 'hola B', p: 'hola B', at: Date.now() - 5000 });
  await pl.saveToFile({ filename: 'nexo_programados.json', content: JSON.stringify(g4) });
  await sleep(Math.max(0, at4 + 1500 - Date.now())); r.P4_cerrada = await cuantos(B, idA, '[P4]');
  nA.load(); A = await boot('A', nA);
  // el id de lo que sale lleva la hora en que sale, no la programada (si no, el otro lo coloca arriba como «llegó tarde»)
  r.P4_sale_s = await waitFor(() => has(B, idA, '[P4]'), 30000); await openChat(A, idB);
  await waitFor(() => /No salió/.test(barra(A) || ''), 5000); await sleep(1500);
  r.P5_barra = barra(A); r.P5_solo = await cuantos(B, idA, '[P5]');
  r.P6_repetidos = await cuantos(B, idA, 'hola B'); r.P6_quedan = (await lee()).l.length;
  click(A.win, $(A, '#nx-prog-bar')); await sleep(150); click(A.win, $(A, '.nx-prog-uno .prog-ya')); r.P5_ya_s = await waitFor(() => has(B, idA, '[P5]'), 15000);
  r.P4_veces = await cuantos(B, idA, '[P4]');
  const m4 = (await msgsOf(B, idA)).find((m) => /\[P4\]/.test(m.content)); r.P4_hora = Number(String(m4 && m4.msgId).slice(3, 16)) - at4;
  r.P4_ok = r.P4_hora > 0 && r.P4_nativo === 1 && r.P4_en_disco === 1 && r.P4_cerrada === 0 && r.P4_sale_s !== null && r.P4_veces === 1;
  r.P5_ok = /No salió a su hora/.test(r.P5_barra || '') && r.P5_solo === 0 && r.P5_ya_s !== null;
  r.P6_ok = r.P6_repetidos === 1 && r.P6_quedan === 1;

  // ---------- P9: bloqueado a su hora, contacto unido a su ID nuevo, archivo que no se lee al arrancar ----------
  escribe(A, 'bloqueado [P9a]'); await pulsa(A); await aLas(A, Date.now() + 3000); await sleep(300);
  click(A.win, $(A, '#chat-contact-info')); await sleep(300); click(A.win, $(A, '.nx-panel .chat-block')); await sleep(300); click(A.win, $(A, '#nexo-block-menu .chat-block')); await sleep(400);
  await sleep(3200); r.P9_barra = barra(A); r.P9_nativo = (nA.programados || []).length; r.P9_no_sale = await cuantos(B, idA, '[P9a]');
  A.win.dispatchEvent(new A.win.CustomEvent('nexo:contacto:unido', { detail: { de: idB, a: 'nxzzzzzzzz' } })); await sleep(300); r.P9_unido = (await lee()).l.map((x) => x.cid).join();
  A.win.dispatchEvent(new A.win.CustomEvent('nexo:ble:contactRemoved', { detail: { nexoId: idB } })); await sleep(200); r.P9_sigue = (await lee()).l.length;
  A.win.dispatchEvent(new A.win.CustomEvent('nexo:ble:contactRemoved', { detail: { nexoId: 'nxzzzzzzzz' } })); await sleep(200); r.P9_fuera = (await lee()).l.length;
  r.P9_ok = /No salió a su hora/.test(r.P9_barra || '') && r.P9_nativo === 0 && r.P9_no_sale === 0 && r.P9_unido === 'nxzzzzzzzz' && r.P9_sigue === 1 && r.P9_fuera === 0;

  const { importSrc } = require('./srcmod'); r.P8_faltan = [];
  const K = ['prog_t', 'prog_1h', 'prog_hoy', 'prog_man', 'prog_otra', 'prog_nota', 'prog_ok', 'prog_hecho', 'prog_vacio', 'prog_pasada', 'prog_uno', 'prog_n', 'prog_varios', 'prog_tarde', 'prog_ya', 'prog_hora', 'prog_borra', 'prog_no', 'prog_fallo'];
  for (const l of ['es', 'it', 'en', 'pt', 'fr', 'de', 'id', 'hi', 'uk', 'ru', 'tr', 'vi', 'th', 'tl', 'ar', 'ja', 'ko', 'zh', 'fa', 'ur', 'my', 'sw', 'am', 'bn', 'ps', 'ne', 'ha', 'ht', 'mg']) {
    const T = (await importSrc('ui/i18n/' + l + '_b.js')).default;
    K.forEach((k) => { if (!T[k] || VOSEO.test(T[k]) || (/hoy|man$/.test(k) && !/\{h\}/.test(T[k])) || (/hecho|uno/.test(k) && !/\{c\}/.test(T[k])) || (k === 'prog_n' && !/\{n\}/.test(T[k]))) r.P8_faltan.push(l + '.' + k); });
  }
  r.P8_ok = !r.P8_faltan.length;
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|net::ERR|fetch|micrófono|getUserMedia/.test(l)).slice(0, 5);
  fin([1, 2, 3, 4, 5, 6, 7, 8, 9].every((n) => r['P' + n + '_ok']) && !r.errores.length);
})().catch((e) => { console.log('PROGRAMAR ' + JSON.stringify({ prueba: 'programar', resultado: 'FALLO', error: String(e && e.stack).replace(/"/g, "'").slice(0, 400) })); fs.writeFileSync(path.join(__dirname, 'last_logs_programar.txt'), logs.join('\n')); process.exit(1); });
