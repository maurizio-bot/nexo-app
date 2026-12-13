// Cola 13-12 (GRAVE): un vídeo mandado como respuesta se iba al chat ABIERTO si se cambiaba de chat mientras se preparaba.
// _sendVideo llamaba _sendAttachment sin contacto y este releía el chat abierto (y la cita ya se había quitado al cambiar).
// Lo mismo en la foto de la cámara, las fotos y archivos de la galería y la nota de voz: el chat y la cita se fijan al empezar.
//  V1  A responde (deslizando) a un mensaje del chat con B con un vídeo de la galería; mientras se prepara la previa, A se va al
//      chat con C. El vídeo queda en el chat con B, con la cita, y a B le llega con la cita;
//  V2  en el chat con C no aparece (ni guardado ni dibujado);
//  F1  igual con una FOTO de la galería: se cambia a C mientras se reduce (compresión asíncrona) → queda en B con la cita, no en C;
//  N1  nota de voz: A empieza a grabar respondiendo en el chat con B, pasa al chat con C y la suelta → va a B con su cita, no a C.
// Contraprueba (sin el arreglo): el vídeo queda en el chat con C, sin cita. Uso: node chatfijo.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noL2: true, noTor: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DistLoader extends ResourceLoader {
  constructor(dir) { super(); this.dir = dir; }
  fetch(url) { const f = path.join(this.dir, decodeURIComponent(new URL(url).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); }
}
const logs = [];
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } };
      win.HTMLElement.prototype.scrollTo = function () {};
      let n = 0; win.URL.createObjectURL = () => 'blob:sim/' + name + (++n); win.URL.revokeObjectURL = () => {};
      // La previa del vídeo se entrega cuando la prueba quiere (= recodificar tarda)
      win.__previewGo = null;
      // Reducir la foto tarda: la imagen «carga» (aquí: falla y se usa la original) cuando la prueba quiere
      win.__imgGo = null;
      win.Image = class { set src(v) { this._s = v; win.__imgGo = () => { win.__imgGo = null; if (this.onerror) this.onerror(new win.Event('error')); }; } get src() { return this._s; } };
      win.navigator.mediaDevices = { getUserMedia: () => Promise.resolve({ getTracks: () => [{ readyState: 'live', stop() {} }] }) };
      win.MediaRecorder = class {
        constructor() { this.state = 'inactive'; }
        static isTypeSupported(t) { return t === 'audio/webm'; }
        start() { this.state = 'recording'; }
        pause() { if (this.state === 'recording') this.state = 'paused'; }
        resume() { if (this.state === 'paused') this.state = 'recording'; }
        requestData() {}
        stop() { this.state = 'inactive'; if (this.ondataavailable) this.ondataavailable({ data: new win.Blob([new Uint8Array(6000).fill(7)], { type: 'audio/webm' }) }); if (this.onstop) this.onstop(); }
      };
      win.NEXO_makeVideoPreview = () => new Promise((res) => { win.__previewGo = () => { const b = new win.Blob([new Uint8Array(6 * 1024).fill(7)], { type: 'video/webm' }); b.thumb = 'T'.repeat(500); res(b); }; });
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  const row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name);
  click(p.win, row); await sleep(600); return !!row;
}
async function closeChat(p) { p.win.dispatchEvent(new p.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(300); }
async function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function addFound(p, name) {
  let add = null;
  if (p.win.bleInterface.isScanning) { click(p.win, p.win.document.getElementById('ble-scan-btn')); await sleep(400); }
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(200); } return null; }
async function pick(p, files) {
  click(p.win, p.win.document.querySelector('.attach-menu-item[data-type="gallery"]')); await sleep(400);
  const fin = Array.from(p.win.document.querySelectorAll('input[type=file]')).pop();
  Object.defineProperty(fin, 'files', { configurable: true, value: files.map((f) => new p.win.File([f.bytes], f.name, { type: f.type })) });
  fin.dispatchEvent(new p.win.Event('change'));
  await sleep(300);
}
(async () => {
  const r = { prueba: 'chatfijo', build: path.basename(buildDir) };
  const finish = (ok) => {
    r.resultado = ok ? 'OK' : 'FALLO';
    console.log('CHATFIJO ' + JSON.stringify(r));
    fs.writeFileSync(path.join(__dirname, 'last_logs_chatfijo.txt'), logs.join('\n'));
    process.exit(ok ? 0 : 1);
  };
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts), nC = new NativePhone('C', 'CC:CC:CC:CC:CC:03', opts);
  [nA, nB, nC].forEach((n) => { radio.add(n); n.load(); });
  const [A, B, C] = await Promise.all([boot('A', nA), boot('B', nB), boot('C', nC)]);
  const id = (p) => p.win.bleInterface.localNexoId.toLowerCase();
  const idA = id(A), idB = id(B), idC = id(C);
  A.win.bleInterface.togglePanel();
  r.empareja = (await addFound(A, 'B')) && (await addFound(A, 'C'));
  A.win.bleInterface.togglePanel();
  if (!r.empareja) { r.error = 'no empareja'; finish(false); }
  await openChatWith(B, 'A').catch(() => {});
  await sleep(500);
  // B escribe; A abre el chat con B y desliza para responder a ese mensaje
  if (!(await openChatWith(B, 'A'))) { await sleep(2000); await openChatWith(B, 'A'); }
  await sendText(B, 'mira esto B'); await sleep(2500); await closeChat(B);
  await openChatWith(A, 'B');
  const bubbles = (p) => Array.from(p.win.document.querySelectorAll('#messages-container .message:not(.progress-placeholder)'));
  r.llego_texto = await waitFor(() => bubbles(A).some((m) => m.textContent.indexOf('mira esto B') >= 0), 15000);
  const s0 = bubbles(A).find((m) => m.textContent.indexOf('mira esto B') >= 0);
  const replyB = async () => {
    const m = bubbles(A).find((x) => x.textContent.indexOf('mira esto B') >= 0);
    if (m) { const pe = (type, x) => m.dispatchEvent(new A.win.MouseEvent(type, { bubbles: true, clientX: x, clientY: 300 })); pe('pointerdown', 100); pe('pointermove', 150); pe('pointermove', 190); pe('pointerup', 190); await sleep(400); }
    return !!A.win.document.getElementById('reply-bar');
  };
  r.barra = s0 ? await replyB() : false;
  // Vídeo de la galería → revisión → Enviar; mientras se prepara, A se va al chat con C
  A.win.NEXO_FILE_REVIEW = false;
  await pick(A, [{ name: 'clip.mp4', type: 'video/mp4', bytes: Buffer.alloc(10 * 1024, 3) }]);
  const rev = A.win.document.getElementById('nexo-gallery-review');
  if (rev) click(A.win, rev.querySelector('#nexo-grev-send'));
  r.preparando = await waitFor(() => typeof A.win.__previewGo === 'function', 8000);
  if (r.preparando === null) { r.error = 'el vídeo no empezó a prepararse'; finish(false); }
  await closeChat(A);
  await openChatWith(A, 'C');
  r.chat_c_abierto = true;
  A.win.__previewGo();
  const vids = async (p, chat) => (await p.win.vaultLoadMessages(chat)).filter((m) => m.attachmentType === 'video');
  await waitFor(async () => (await vids(A, idB)).length + (await vids(A, idC)).length > 0, 10000);
  await sleep(800);
  const enB = await vids(A, idB), enC = await vids(A, idC);
  r.V1_en_chat_B = enB.length === 1;
  r.V1_con_cita = !!(enB[0] && enB[0].attachmentMeta && enB[0].attachmentMeta.rp && enB[0].attachmentMeta.rp.s && String(enB[0].attachmentMeta.rp.s).indexOf('mira esto B') >= 0);
  r.V2_no_en_C = enC.length === 0 && !bubbles(A).some((m) => m.querySelector('video, .video-thumb, [data-attachment-type="video"]'));
  r.V1_B_recibe_con_cita = await waitFor(async () => (await vids(B, idA)).some((m) => m.attachmentMeta && m.attachmentMeta.rp), 20000);
  const okV = r.barra && r.V1_en_chat_B && r.V1_con_cita && r.V2_no_en_C && r.V1_B_recibe_con_cita !== null;
  const conCita = (m) => !!(m && m.attachmentMeta && m.attachmentMeta.rp && String(m.attachmentMeta.rp.s || '').indexOf('mira esto B') >= 0);
  const deTipo = async (p, chat, ty) => (await p.win.vaultLoadMessages(chat)).filter((m) => m.attachmentType === ty);
  // F1: foto de la galería; se cambia a C mientras se reduce
  await closeChat(A); await openChatWith(A, 'B');
  r.F1_barra = await replyB();
  await pick(A, [{ name: 'foto.jpg', type: 'image/jpeg', bytes: Buffer.alloc(8 * 1024, 5) }]);
  const revF = A.win.document.getElementById('nexo-gallery-review');
  if (revF) click(A.win, revF.querySelector('#nexo-grev-send'));
  r.F1_reduciendo = await waitFor(() => typeof A.win.__imgGo === 'function', 8000);
  await closeChat(A); await openChatWith(A, 'C');
  if (A.win.__imgGo) A.win.__imgGo();
  await waitFor(async () => (await deTipo(A, idB, 'image')).length + (await deTipo(A, idC, 'image')).length > 0, 10000);
  await sleep(800);
  const fB = await deTipo(A, idB, 'image'), fC = await deTipo(A, idC, 'image');
  r.F1_en_B_con_cita = fB.length === 1 && conCita(fB[0]);
  r.F1_no_en_C = fC.length === 0;
  r.F1_B_recibe_con_cita = await waitFor(async () => (await deTipo(B, idA, 'image')).some(conCita), 20000);
  const okF = r.F1_barra && r.F1_reduciendo !== null && r.F1_en_B_con_cita && r.F1_no_en_C && r.F1_B_recibe_con_cita !== null;
  // N1: nota de voz empezada en B (respondiendo), soltada ya en el chat con C
  await closeChat(A); await openChatWith(A, 'B');
  r.N1_barra = await replyB();
  const inp = A.win.document.getElementById('message-input'); inp.value = ''; inp.dispatchEvent(new A.win.Event('input', { bubbles: true }));
  click(A.win, A.win.document.getElementById('send-btn')); await sleep(700);
  r.N1_grabando = !!A.win.document.getElementById('voice-send');
  await closeChat(A); await openChatWith(A, 'C');
  click(A.win, A.win.document.getElementById('voice-send'));
  await waitFor(async () => (await deTipo(A, idB, 'audio')).length + (await deTipo(A, idC, 'audio')).length > 0, 10000);
  await sleep(800);
  const nB2 = await deTipo(A, idB, 'audio'), nC2 = await deTipo(A, idC, 'audio');
  r.N1_en_B_con_cita = nB2.length === 1 && conCita(nB2[0]);
  r.N1_no_en_C = nC2.length === 0;
  r.N1_B_recibe_con_cita = await waitFor(async () => (await deTipo(B, idA, 'audio')).some(conCita), 20000);
  const okN = r.N1_barra && r.N1_grabando && r.N1_en_B_con_cita && r.N1_no_en_C && r.N1_B_recibe_con_cita !== null;
  finish(okV && okF && okN);
})().catch((e) => { console.log('CHATFIJO ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack) })); fs.writeFileSync(path.join(__dirname, 'last_logs_chatfijo.txt'), logs.join('\n')); process.exit(1); });
