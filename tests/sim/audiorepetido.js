// F-230 (diag. del dueño 27-12, 3961): un audio que llegó por el puente de otro teléfono y no quedó guardado (NEXO se cerró entre abrirlo y
// guardarlo) se reenviaba horas y no entraba. Su clave ya se gastó: esa copia no se puede abrir otra vez, y quien recibe lo pide de nuevo. Pero
//  (1) el puente insistía con la copia gastada, y cada vuelta era otro «llega repetido» y otro pedido;
//  (2) el puente contestaba «ya lo tengo» al reenvío recién sellado (mismo id, mismo enlace, menos de 1 min) y lo tiraba sin mirarlo.
// A y B solo se alcanzan por C. A manda un audio, B lo abre y su app muere antes de guardarlo; al volver:
//  salto     A sigue cerca: B lo pide UNA vez, A lo manda UNA vez, entra una vez, se confirma y a C no le queda ninguna copia
//  ausente   A se va un rato: C no insiste con la copia gastada; cuando A vuelve, lo mismo
// Uso: node audiorepetido.js <dir_build> <caso>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const opts = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noL2: true, noTor: true };
let RELAYS = null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { if (RELAYS) win.NEXO_NET_RELAYS = RELAYS; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (w, el) => el && el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  let row; for (let i = 0; i < 300 && !row; i++) { row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name); if (!row) await sleep(100); }
  click(p.win, row); await sleep(600); return !!row;
}
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
const wait = async (c, s) => { const t0 = Date.now(); for (let i = 0; i < s * 5; i++) { if (await c()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(200); } return null; };


(async () => {
  const caso = process.argv[3] || 'salto', r = { prueba: 'audiorepetido', caso }, MSGF = /^nexo_vault_msgs_v2_/, ATTF = /^nexo_att_/;
  const radio = new Radio(), nat = {}, P = {}, N = ['A', 'B', 'C'];
  N.forEach((n, i) => { const h = n + n; nat[n] = new NativePhone(n, [h, h, h, h, h, '0' + (i + 1)].join(':'), opts); radio.add(nat[n]); nat[n].load(); });
  (await Promise.all(N.map((n) => boot(n, nat[n])))).forEach((p) => { P[p.name] = p; });
  const id = (n) => P[n].win.bleInterface.localNexoId.toLowerCase();
  const clave = (a, b) => !!(P[a].win.vaultLoadContacts().find((c) => c.name === b) || {}).publicKey;
  for (const [x, y] of [['A', 'C'], ['C', 'B'], ['A', 'B']]) { // x agrega a y y le saluda
    const o = N.find((n) => n !== x && n !== y); radio.block(nat[x], nat[o]);
    P[x].win.bleInterface.togglePanel(); let add = null;
    const busca = () => { const f = Array.from(P[x].win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === y); return f && f.querySelector('button'); };
    for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = busca(); if (!add && !P[x].win.bleInterface.isScanning) click(P[x].win, P[x].win.document.getElementById('ble-scan-btn')); }
    click(P[x].win, add); await sleep(2000); P[x].win.bleInterface.togglePanel();
    await openChatWith(P[x], y); sendText(P[x], 'hola ' + y); await wait(() => clave(x, y) && clave(y, x), 40);
    await wait(async () => (await P[x].win.vaultLoadMessages(id(y))).some((m) => m.content === 'hola ' + y && /delivered|read/.test(m.status)), 40);
    P[x].win.dispatchEvent(new P[x].win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(300);
    radio.unblock(nat[x], nat[o]);
  }
  const idA = id('A'), idB = id('B');
  radio.block(nat.A, nat.B); // A y B solo se alcanzan por C
  r.ruta_s = await wait(() => !!P.A.win.bleInterface.relay.relayHop(idB), 60);
  const audio = Buffer.alloc(30000); for (let i = 0, x = 7; i < audio.length; i++) { x = (x * 1103515245 + 12345) & 0x7fffffff; audio[i] = (x >> 8) & 255; }
  nat.B.failSaves = caso === 'ausente' ? /^nexo_(vault_msgs_v2|att)_/ : ATTF; // ausente: ni el mensaje ni su archivo; salto: solo falta el archivo
  P.A.win.NEXO_sendAttachment('audio', audio.toString('base64'), { format: 'webm', mime: 'audio/webm', duration: 5 }, { contactId: idB });
  const mio = async () => (await P.A.win.vaultLoadMessages(idB)).find((m) => m._own && m.attachmentType);
  await wait(async () => !!(await mio()), 20); const mid = (await mio()).msgId;
  const enDisco = () => Array.from(nat.B.files.keys()).some((f) => ATTF.test(f) && f.includes(mid));
  r.abierto_s = await wait(() => (nat.B.stats.failedSaves || 0) > 0, 90);
  logs.push('=== MUERE ' + mid);
  if (caso === 'ausente') radio.block(nat.A, nat.C); // quien lo mandó ya no está cerca: solo queda la copia de C
  nat.B.vida = (nat.B.vida || 0) + 1; P.B.win.close(); nat.B.destroyActivity(); await sleep(500);
  nat.B.failSaves = null; r.perdido = !enDisco(); nat.B.load(); P.B = await boot('B', nat.B);
  logs.push('=== VUELVE'); const n0 = logs.length, cuenta = (t) => logs.slice(n0).filter((l) => l.includes(t)).length;
  if (caso === 'ausente') { await wait(() => cuenta('le pido que reenvíe') >= 1, 120); await sleep(40000); r.pedido_sin_A = cuenta('le pido que reenvíe'); logs.push('=== A VUELVE'); radio.unblock(nat.A, nat.C); }
  r.fin_s = await wait(async () => enDisco() && /delivered|read/.test((await mio()).status), 200);
  const suyos = (await P.B.win.vaultLoadMessages(idA)).filter((m) => m.msgId === mid);
  r.estado = (await mio()).status; r.veces = suyos.length;
  await sleep(5000);
  r.pedido = cuenta('le pido que reenvíe'); r.enviado = cuenta('sendFile START fileId=' + mid); r.cola_C = P.C.win.bleInterface.relay.queue.filter((q) => q.id === mid).length;
  r.resultado = r.perdido && r.fin_s !== null && r.veces === 1 && r.pedido === 1 && r.enviado === 1 && r.cola_C === 0 ? 'OK' : 'FALLO';
  console.log('AUDIOREPETIDO ' + JSON.stringify(r)); fs.writeFileSync(path.join(__dirname, 'last_logs_audiorepetido_' + caso + '.txt'), logs.join('\n')); process.exit(0);
})();
