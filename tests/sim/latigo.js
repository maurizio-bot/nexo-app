// D-9 (dueño 22-12): LÁTIGO. El botón del tentáculo sacude la conversación del otro, con sonido y vibración; cifrado, sin tope y
// se puede silenciar.
//  L1  el botón (clip) lo manda: en A sale «🐙 ¡Sacudida!»; en B, con el chat abierto, se sacude, suena y vibra; viaja cifrado como un texto
//      ({type:'nexo_txt', t, lat:1}: una versión vieja lee el texto);
//  L2  uno cada 0,3 s: siete seguidos salen y se sienten los siete; en 8 s, diez: el undécimo dice cuánto falta y al pasar la pausa sale;
//  L3  tres que llegan a la vez se sienten uno tras otro;
//  L4  silenciado en Información: se lee, no se sacude ni suena; con el teléfono en silencio se sacude sin sonar; en un grupo, nada;
//  L8  por internet los de una ráfaga salen juntos cada 1,5 s;
//  L5  con el chat cerrado avisa como un mensaje y, al abrirlo, se sacude una vez; uno viejo, no;  L6  textos en los 18 idiomas.
// Uso: node latigo.js <dir_build>. Imprime LATIGO {json} y escribe last_logs_latigo.txt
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
      win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; win.__sones = 0; win.AudioContext = class { constructor() { win.__sones++; this.sampleRate = 8000; this.currentTime = 0; } createBuffer(c, n) { return { getChannelData: () => new Float32Array(n) }; } _n() { const p = { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} }; return { connect() {}, start() {}, stop() {}, gain: p, frequency: p }; } createBufferSource() { return this._n(); } createBiquadFilter() { return this._n(); } createGain() { return this._n(); } createOscillator() { return this._n(); } decodeAudioData(b) { win.__wav = b.byteLength; return Promise.resolve({}); } close() {} };
      win.fetch = (u) => { const f = path.join(buildDir, 'dist', String(u)); return /^assets\//.test(String(u)) && fs.existsSync(f) ? Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new Uint8Array(fs.readFileSync(f)).buffer) }) : Promise.reject(new Error('sin red')); };
       win.HTMLElement.prototype.scrollIntoView = function () {};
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

const LAT = (n) => JSON.stringify({ type: 'nexo_txt', t: '🐙 ¡Sacudida!' + (n || ''), lat: 1 });
const sacudidas = (n) => logs.filter((l) => l.indexOf('[' + n + '] log: [LATIGO]') >= 0).length;
const boton = (p) => { const b = $(p, '#latigo-btn'); if (b && !b.hidden) click(p.win, b); };
const aviso = (p) => (($(p, '#perm-error-toast') || {}).textContent) || '';
const cuantos = async (p, cid) => (await msgsOf(p, cid)).filter((m) => /"lat":1/.test(String(m.content))).length;

(async () => {
  const r = { prueba: 'latigo', build: path.basename(buildDir) };
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base)), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const [A, B] = await Promise.all([boot('A', nA), boot('B', nB)]);
  const fin = (ok) => { r.resultado = ok ? 'OK' : 'FALLO'; console.log('LATIGO ' + JSON.stringify(r)); fs.writeFileSync(path.join(__dirname, 'last_logs_latigo.txt'), logs.join('\n')); process.exit(ok ? 0 : 1); };
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); const okB = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!okB) { r.error = 'no empareja'; fin(false); }
  await openChat(A, idB); typeSend(A, 'hola B'); r.par_s = await waitFor(() => has(B, idA, 'hola B'), 30000);
  await openChat(B, idA); typeSend(B, 'hola A'); await waitFor(() => has(A, idB, 'hola A'), 20000);
  let modo = 'normal', dnd = false; const pl = B.win.Capacitor.Plugins.NexoBLE; pl.ringerMode = () => Promise.resolve({ mode: modo, dnd });
  let vibra = 0; const h0 = pl.haptic; pl.haptic = (a) => { if (a && a.kind === 'reject') vibra++; return h0 ? h0.call(pl, a) : Promise.resolve(); };
  // adelantar el reloj de la app de los dos teléfonos sin esperar de verdad
  const reloj = (ms) => [A, B].forEach((p) => { const D = p.win.Date; const n = D.now.bind(D); D.now = () => n() + ms; });

  // ---------- L1 ----------
  boton(A); // el tentáculo sale en los dos; en quien lo recibe el sonido arranca con él (la palmada del archivo cae en 0,40 s), vibra en el golpe, no antes, y se quita solo
  { let v = null; for (let k = 0; k < 1000 && v === null; k++) { if ($(B, '#nx-tentaculo')) v = vibra; else await sleep(20); } r.L7_vibra_antes = v; r.L7_en_quien_lo_da = !!$(A, '#nx-tentaculo'); }
  r.L1_llega_s = await waitFor(async () => (await cuantos(B, idA)) === 1, 20000);
  await waitFor(() => vibra >= 2, 3000); const m1 = (await msgsOf(B, idA)).find((m) => /"lat":1/.test(m.content));
  r.L7_archivo = B.win.__wav === fs.statSync(path.join(buildDir, 'dist/assets/latigo.wav')).size; await sleep(2000); r.L7_se_quita = !$(B, '#nx-tentaculo') && !$(A, '#nx-tentaculo');
  r.L1_viaja = m1 && JSON.parse(m1.content); r.L1 = [sacudidas('B'), B.win.__sones, vibra, sacudidas('A')];
  r.L1_clase = r.L1[0] === 1;
  r.L1_burbuja = Array.from(B.win.document.querySelectorAll('.message .msg-content')).some((e) => e.textContent === '🐙 ¡Sacudida!');
  r.L1_ok = r.L1_llega_s !== null && !!r.L1_viaja && r.L1_viaja.type === 'nexo_txt' && r.L1.join() === '1,1,2,0' && r.L1_clase && r.L1_burbuja;

  // ---------- L2 ----------
  // dueño 24-12 19:25 (MX): «en ningún momento yo te he dicho que pusieras un tope a los latigazos»: uno cada 0,3 s hasta 3 s y pausa de 5: siete seguidos salen los siete, sin aviso, y se sienten todos
  const s2 = sacudidas('B'), t2 = aviso(A); for (let i = 0; i < 7; i++) { boton(A); boton(A); await sleep(330); } // el segundo toque, antes de 0,3 s, no cuenta
  r.L2_salen = (await waitFor(async () => (await cuantos(A, idB)) === 8, 5000)) !== null; r.L2_aviso = aviso(A) === t2 ? '' : aviso(A);
  r.L2_llegan_s = await waitFor(async () => (await cuantos(B, idA)) === 8, 20000);
  r.L2_se_sienten_s = await waitFor(() => sacudidas('B') - s2 === 7, 15000);
  r.L2_ok = r.L2_salen && !/Espera|prueba en/.test(r.L2_aviso) && r.L2_llegan_s !== null && r.L2_se_sienten_s !== null; await sleep(2000);
  // doce toques cada 0,33 s por el reloj de la app, parado y movido a mano: con la máquina cargada, los toques tardaban más y la cuenta atrás bajaba de 3 s
  reloj(9000); { const D = A.win.Date, sigue = D.now.bind(D); let f = sigue(); D.now = () => f; for (let i = 0; i < 12; i++) { boton(A); f += 330; await sleep(100); } const f0 = f, v0 = sigue(); D.now = () => f0 + sigue() - v0; }
  r.L2_pausa = aviso(A); r.L2_diez = await waitFor(async () => (await cuantos(A, idB)) === 18, 5000) !== null; await sleep(1800); r.L2_no_mas = await cuantos(A, idB);
  reloj(5500); boton(A); r.L2_tras_pausa = await waitFor(async () => (await cuantos(A, idB)) === 19, 4000) !== null; await waitFor(async () => (await cuantos(B, idA)) === 19, 20000); await sleep(2500);
  r.L2_ok = r.L2_ok && /Espera 5 s/.test(r.L2_pausa) && r.L2_diez && r.L2_no_mas === 18 && r.L2_tras_pausa;

  // ---------- L3 ----------
  reloj(31000); let s0 = sacudidas('B');
  for (let i = 0; i < 3; i++) A.win.bleInterface.sendChatMessage(idB, LAT(i), 'msg' + Date.now() + 'truca' + i).catch(() => {});
  r.L3_llegan_s = await waitFor(async () => (await cuantos(B, idA)) === 22, 20000); await waitFor(() => sacudidas('B') - s0 >= 3, 8000); await sleep(2000);
  r.L3_sacude = sacudidas('B') - s0; r.L3_ok = r.L3_llegan_s !== null && r.L3_sacude === 3;

  // ---------- L4 ----------
  const manda = async (n) => { const c = await cuantos(B, idA); A.win.bleInterface.sendChatMessage(idB, LAT(n), 'msg' + Date.now() + 'l' + n).catch(() => {}); await waitFor(async () => (await cuantos(B, idA)) > c, 20000); await sleep(1500); };
  const opcion = async () => { click(B.win, $(B, '#chat-contact-info')); await sleep(300); const o = $(B, '.nx-panel .chat-latigo'), t = o ? o.textContent : null; click(B.win, o); await sleep(200); return t; };
  reloj(31000); r.L4_opcion = await opcion(); s0 = sacudidas('B'); let v0 = vibra, n0 = B.win.__sones; await manda('c'); r.L4_callado = [sacudidas('B') - s0, B.win.__sones - n0, vibra - v0].join();
  r.L4_vuelve = await opcion(); modo = 'silent'; reloj(31000); await manda('s'); r.L4_silencio = [sacudidas('B') - s0, B.win.__sones - n0, vibra - v0].join();
  // dueño 24-12: con sonido, suena y vibra; en vibración, solo vibra; en silencio o No molestar, solo se ve
  const como = async (m, d, n) => { modo = m; dnd = d; reloj(31000); s0 = sacudidas('B'); v0 = vibra; n0 = B.win.__sones; await manda(n); return [sacudidas('B') - s0, B.win.__sones - n0, vibra - v0].join(); };
  r.L4_modos = [await como('vibrate', false, 'v'), await como('normal', true, 'd'), await como('normal', false, 'n')];
  r.L4_ok = /sin movimiento ni sonido/.test(r.L4_opcion || '') && r.L4_callado === '0,0,0' && /volver a sentirla/.test(r.L4_vuelve || '') && r.L4_silencio === '1,0,0' && r.L4_modos.join(' ') === '1,0,2 1,0,0 1,1,2';

  // ---------- L5 ----------
  await closeChat(B); reloj(31000); setVisible(B, false); await sleep(200); s0 = sacudidas('B'); const a0 = nB.notifLog.length; await manda('x');
  r.L5_avisa_s = await waitFor(() => msgNotifs(nB, idA, a0).some((x) => /Sacudida/.test(x.text || '')), 10000); r.L5_cerrado = sacudidas('B') - s0;
  setVisible(B, true); await openChat(B, idA); await sleep(300); r.L5_al_abrir = sacudidas('B') - s0;
  await closeChat(B); await openChat(B, idA); await sleep(300); r.L5_otra_vez = sacudidas('B') - s0;
  r.L5_ok = r.L5_avisa_s !== null && r.L5_cerrado === 0 && r.L5_al_abrir === 1 && r.L5_otra_vez === 1;

  // ---------- L7: el botón en la barra y el tentáculo ----------
  await closeChat(A); await openChat(A, idB); const visto = () => { const b = $(A, '#latigo-btn'); return !!b && !b.hidden; };
  r.L7_en_barra = visto() && !!$(A, '.input-wrapper > #latigo-btn') && !$(A, '.attach-menu-item[data-type="latigo"]');
  const css = fs.readFileSync(path.join(buildDir, 'src/styles/chat_tools.css'), 'utf8'); r.L7_se_va_al_escribir = /#message-input:not\(:placeholder-shown\) ~ #latigo-btn \{ display: none; \}/.test(css);
  const bar = A.win.document.createElement('div'); bar.id = 'reply-bar'; A.win.document.body.appendChild(bar); A.win.dispatchEvent(new A.win.CustomEvent('nexo:barra')); await sleep(50); r.L7_respondiendo = visto(); bar.remove(); A.win.dispatchEvent(new A.win.CustomEvent('nexo:barra')); await sleep(50); r.L7_vuelve = visto();
  await closeChat(A); await openChat(A, idA); r.L7_notas = visto(); await closeChat(A); const gid = A.win.bleInterface.groups.create('G', [idB]).id; A.win.NEXO_openGroupChat(gid); await sleep(500); r.L7_grupo = visto(); await closeChat(A); await openChat(A, idB);
  // Dueño 30-12 (tres capturas): un espacio o un salto suelto en la caja no se ve, y escondía «Mensaje...» y el tentáculo en TODOS los chats
  { const i = $(A, '#message-input'), pon = (v) => { i.value = v; i.dispatchEvent(new A.win.Event('input', { bubbles: true })); }; pon(' \n'); r.L7_solo_espacios = await waitFor(async () => i.value === '', 3000) !== null; pon('  hola'); await sleep(1500); r.L7_lo_escrito_queda = i.value === '  hola'; pon(''); }
  r.L7_ok = r.L7_solo_espacios && r.L7_lo_escrito_queda && r.L7_en_barra && r.L7_se_va_al_escribir && !r.L7_respondiendo && r.L7_vuelve && !r.L7_notas && !r.L7_grupo && r.L7_vibra_antes === 0 && r.L7_en_quien_lo_da && r.L7_archivo && r.L7_se_quita;

  // ---------- L8: por internet, la ráfaga sale en pocos envíos: el primero ya y el resto junto cada 1,5 s ----------
  // Los avisos de 1,5 s de la app se guardan y se sueltan a mano: con la máquina cargada, los cuatro toques tardaban más de 1,5 s y no quedaba nada que mirar
  reloj(9000); { const bi = A.win.bleInterface, l0 = bi.linkOf, st = A.win.setTimeout, D = A.win.Date, sigue = D.now.bind(D), junta = []; bi.linkOf = () => 'internet'; const c0 = await cuantos(A, idB);
    A.win.setTimeout = (f, ms, ...x) => { if (ms === 1500) { junta.push(() => f(...x)); return 0; } return st.call(A.win, f, ms, ...x); };
    let f = sigue(); D.now = () => f; for (let i = 0; i < 4; i++) { boton(A); f += 330; await sleep(50); } const f0 = f, v0 = sigue(); D.now = () => f0 + sigue() - v0;
    r.L8_primero_ya = await waitFor(async () => (await cuantos(A, idB)) - c0 >= 1, 10000) !== null; await sleep(1000); r.L8_solo_uno = (await cuantos(A, idB)) - c0 === 1;
    A.win.setTimeout = st; junta.splice(0).forEach((x) => x());
    r.L8_todos = await waitFor(async () => (await cuantos(A, idB)) - c0 === 4, 10000) !== null; bi.linkOf = l0; }
  r.L8_ok = r.L8_primero_ya && r.L8_solo_uno && r.L8_todos;

  const { importSrc } = require('./srcmod'); r.L6_faltan = [];
  for (const l of ['es', 'it', 'en', 'pt', 'fr', 'de', 'id', 'hi', 'uk', 'ru', 'tr', 'vi', 'th', 'tl', 'ar', 'ja', 'ko', 'zh', 'fa', 'ur', 'my', 'sw', 'am', 'bn', 'ps', 'ne', 'ha', 'ht', 'mg']) {
    const T = (await importSrc('ui/i18n/' + l + '_b.js')).default;
    ['lat_t', 'lat_txt', 'lat_uno', 'lat_seg', 'lat_off', 'lat_on'].forEach((k) => { if (!T[k] || VOSEO.test(T[k]) || (/min|seg/.test(k) && !/\{n\}/.test(T[k]))) r.L6_faltan.push(l + '.' + k); });
  }
  // F-203: lo dio alguien con la app en inglés; aquí se lee en español, en el chat, la lista y el aviso
  const ing = JSON.stringify({ type: 'nexo_txt', t: '🐙 Whip crack!', lat: 1 }); r.L6_mi_idioma = true;
  for (const m of ['ui/chat_format.js', 'ui/ble_helpers.js']) if ((await importSrc(m))._chatKind(ing).t !== '🐙 ¡Sacudida!') r.L6_mi_idioma = false;
  const vs = await importSrc('vault/vault_shared.js'), ca = await importSrc('ui/chat_actions.js');
  r.L6_no_se_edita = vs._editableText(ing) === null && !/lat/.test(vs._editedContent(ing, 'hola')) && vs._editableText(JSON.stringify({ type: 'nexo_txt', t: 'hola' })) === 'hola';
  { const d0 = global.document, w0 = global.window; global.document = B.win.document; global.window = B.win; try { r.L6_cita = /¡Sacudida!/.test(ca._replyQuoteEl({ id: 'x', a: idA, s: '🐙 Whip crack!', k: 'lat' }).textContent); } finally { global.document = d0; global.window = w0; } }
  r.L6_ok = !r.L6_faltan.length && r.L6_mi_idioma && r.L6_no_se_edita && r.L6_cita;
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|net::ERR|fetch|micrófono|getUserMedia/.test(l)).slice(0, 5);
  fin([1, 2, 3, 4, 5, 6, 7, 8].every((n) => r['L' + n + '_ok']) && !r.errores.length);
})().catch((e) => { console.log('LATIGO ' + JSON.stringify({ prueba: 'latigo', resultado: 'FALLO', error: String(e && e.stack).replace(/"/g, "'").slice(0, 400) })); fs.writeFileSync(path.join(__dirname, 'last_logs_latigo.txt'), logs.join('\n')); process.exit(1); });
