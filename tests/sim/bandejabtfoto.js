// F-70 (bloque «TRES ESTADOS»): SIN internet, una FOTO (y una nota de voz o un archivo de hasta 1 MB) o un texto de más de 12 000 letras que se
// quedó ⏳ con la app de A dormida o cerrada sale por BLUETOOTH cuando B aparece: lo parte y lo manda el NATIVO de A (TrozosSalida.kt), con
// los trozos y las confirmaciones de siempre. Antes solo salía al volver a abrir NEXO.
//  1) A dormida, B a la vista: foto de 60 KB idéntica y texto de 20 000 letras, ✓✓ en el nativo, una sola copia al abrir A.
//  2) A CERRADA y B dormida: la foto llega y B avisa; al mirar B el teléfono está en el chat.
//  3) Se corta a la mitad y vuelve: sigue y llega entera.
// Cada parte va en su proceso (--parte=t dormida, --parte=c cerrada, --parte=m cortada, --parte=p se pierde la ✓✓). Sin relés (nadie tiene internet).
// Uso: node bandejabtfoto.js <dir_build> --parte=t|c|m|p
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true, noOutboxBle: process.argv.includes('--sin-bandeja'), noOutboxDial: process.argv.includes('--sin-llamar') };
let RELAYS = [];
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
  let vis = 'visible';
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = RELAYS; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {};
      Object.defineProperty(win.document, 'visibilityState', { configurable: true, get: () => vis });
      Object.defineProperty(win.document, 'hidden', { configurable: true, get: () => vis === 'hidden' });
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  const p = { name, native, win };
  p.setActive = (active) => { vis = active ? 'visible' : 'hidden'; win.document.dispatchEvent(new win.Event('visibilitychange')); native.setAppActive(active); };
  return p;
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  const row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name);
  click(p.win, row); await sleep(500); return !!row;
}
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(200); } return null; }
const save = () => fs.writeFileSync(path.join(__dirname, 'last_logs_bandejabtfoto_' + (process.argv.find((a) => a.startsWith('--parte=')) || '--parte=t').slice(8) + '.txt'), logs.join('\n'));

async function sendFile(p, name, bytes, seed) {
  const b = Buffer.alloc(bytes); for (let i = 0; i < b.length; i++) b[i] = (i * 31 + (i >> 8) * seed + seed) & 255;
  click(p.win, p.win.document.querySelector('.attach-menu-item[data-type="file"]')); await sleep(100);
  const fin = Array.from(p.win.document.querySelectorAll('input[type=file]')).pop();
  Object.defineProperty(fin, 'files', { configurable: true, value: [new p.win.File([b], name, { type: 'application/octet-stream' })] });
  fin.dispatchEvent(new p.win.Event('change'));
  return b.toString('base64');
}

(async () => {
  const parte = (process.argv.find((a) => a.startsWith('--parte=')) || '--parte=t').slice(8);
  const r = { prueba: 'bandejabtfoto', parte, build: path.basename(buildDir) };
  const fin = () => {
    r.errores = logs.filter((l) => /ilegible|Error procesando|No se pudo descifrar/.test(l)).slice(0, 3);
    r.fallan = Object.keys(r).filter((k) => /^[tcmp]_/.test(k) && (r[k] === null || r[k] === false));
    if (r.errores.length) r.fallan.push('errores');
    if (r.error) r.fallan.push('error');
    r.resultado = r.fallan.length ? 'FALLO' : 'OK';
    console.log('BANDEJABTFOTO ' + JSON.stringify(r)); save(); process.exit(r.resultado === 'OK' ? 0 : 1);
  };
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base)), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  let A = await boot('A', nA); const B = await boot('B', nB);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); const paired = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!paired) { r.error = 'no empareja'; return fin(); }
  await openChatWith(A, 'B'); sendText(A, 'hola B'); await sleep(3000);
  await openChatWith(B, 'A'); sendText(B, 'hola A'); await sleep(3000);
  const msgs = (p, id) => p.win.vaultLoadMessages(id), idOf = (m) => m.msgId || m.messageId || m.id;
  const got = async (b64) => (await msgs(B, idA)).filter((m) => m.attachmentType && !m._own && (m.attachmentPayload || nB.files.get(m.attachmentRef)) === b64).length;
  const own = async (f) => (await msgs(A, idB)).find((m) => m._own && f(m));
  const esFile = (name) => (m) => m.attachmentType && ((m.attachmentMeta || {}).name === name || String(m.content || '').indexOf(name) >= 0);
  const linked = (p, nx) => { const l = p.win.bleInterface.linkOf(nx); return !!l && l !== 'none'; };
  const sinSalir = (m) => !!m && (m.status === 'pending' || m.status === 'sending'), dado = (m) => !!m && (m.status === 'delivered' || m.status === 'read');
  const enBandeja = (id) => !!nA.outbox && nA.outbox.items.some((x) => x.id === id);
  await waitFor(() => !!(nA.ackKeys && nA.ackKeys.get(idB)) && !!(nB.ackKeys && nB.ackKeys.get(idA)), 30000);

  if (parte === 't') {
    // ===== 1) A dormida =====
    radio.block(nA, nB); await waitFor(() => !linked(A, idB), 90000);
    const largo = 'Largo ' + 'palabra ñ '.repeat(2000);
    const f1 = await sendFile(A, 'uno.jpg', 60000, 5); await waitFor(() => own(esFile('uno.jpg')), 10000); await sleep(1500);
    sendText(A, largo); await sleep(3000);
    const m1 = await own(esFile('uno.jpg')), mL = await own((m) => m.content === largo.trim() || m.content === largo);
    r.t_foto_sin_salir = sinSalir(m1); r.t_texto_sin_salir = sinSalir(mL);
    if (!m1 || !mL) return fin();
    A.setActive(false);
    r.t_bandeja_s = await waitFor(() => enBandeja(idOf(m1)) && enBandeja(idOf(mL)), 15000);
    await sleep(1500);
    const vistos = JSON.stringify(nA.outbox ? nA.outbox.items : []);
    r.t_todo_cifrado = vistos.indexOf(f1.substring(300, 360)) < 0 && vistos.indexOf('palabra') < 0;
    nA.setFrozen(true); await sleep(500);
    radio.unblock(nA, nB);
    r.t_foto_llega_s = await waitFor(async () => (await got(f1)) > 0, 150000);
    r.t_texto_llega_s = await waitFor(async () => (await msgs(B, idA)).some((m) => !m._own && String(m.content || '').trim() === largo.trim()), 60000);
    r.t_confirmado_en_el_nativo_s = await waitFor(() => nA.outbox && nA.outbox.items.length === 0, 40000);
    r.t_A_seguia_dormida = nA.jsFrozen === true && sinSalir(await own(esFile('uno.jpg')));
    nA.setFrozen(false); A.setActive(true);
    r.t_doble_palomita_s = await waitFor(async () => dado(await own(esFile('uno.jpg'))) && dado(await own((m) => idOf(m) === idOf(mL))), 90000);
    await sleep(5000);
    r.t_una_copia = (await got(f1)) === 1 && (await msgs(B, idA)).filter((m) => !m._own && String(m.content || '').trim() === largo.trim()).length === 1;
    if (r.t_foto_llega_s === null) return fin();
  }
  if (parte === 'm') {
    // ===== 3) se corta a la mitad y vuelve =====
    await waitFor(() => linked(A, idB), 60000);
    radio.block(nA, nB); await waitFor(() => !linked(A, idB), 90000);
    const f3 = await sendFile(A, 'tres.jpg', 150000, 11); await waitFor(() => own(esFile('tres.jpg')), 10000); await sleep(2500);
    const m3 = await own(esFile('tres.jpg'));
    A.setActive(false); r.m_bandeja_s = await waitFor(() => enBandeja(idOf(m3)), 15000); await sleep(1500);
    nA.setFrozen(true); await sleep(300);
    const t0 = nA.stats.outboxTrozos || 0; radio.unblock(nA, nB);
    r.m_empieza_s = await waitFor(() => (nA.stats.outboxTrozos || 0) - t0 >= 60, 150000);
    radio.block(nA, nB); await sleep(15000);
    r.m_a_medias = (await got(f3)) === 0 && enBandeja(idOf(m3));
    const t1 = nA.stats.outboxTrozos || 0; radio.unblock(nA, nB);
    r.m_llega_entera_s = await waitFor(async () => (await got(f3)) === 1, 200000);
    r.m_no_empieza_de_cero = (nA.stats.outboxTrozos || 0) - t1 < Math.ceil(nA.stats.outboxTotal || 0);
    r.m_suelta_s = await waitFor(() => !enBandeja(idOf(m3)), 40000);
    nA.setFrozen(false); A.setActive(true);
    await waitFor(async () => dado(await own(esFile('tres.jpg'))), 90000);
  }
  if (parte === 'p') {
    // ===== 4) B lo tiene pero su ✓✓ se pierde: el primer trozo repetido la vuelve a sacar =====
    radio.block(nA, nB); await waitFor(() => !linked(A, idB), 90000);
    const f4 = await sendFile(A, 'cuatro.jpg', 30000, 3); await waitFor(() => own(esFile('cuatro.jpg')), 10000); await sleep(2500);
    const id4 = idOf(await own(esFile('cuatro.jpg')));
    A.setActive(false); r.p_bandeja_s = await waitFor(() => enBandeja(id4), 15000); await sleep(1500);
    nA.setFrozen(true);
    const oye = nA._outboxHeard.bind(nA); let desde = 0, perdidas = 0; // las que llegan en los 6 s desde la primera se pierden
    nA._outboxHeard = (mac, json) => { if (json.indexOf(id4) >= 0 && /"type":"(ack|acks|read_receipt)"/.test(json)) { desde = desde || Date.now(); if (Date.now() - desde < 6000) { perdidas++; return undefined; } } return oye(mac, json); };
    radio.unblock(nA, nB);
    r.p_llega_s = await waitFor(async () => (await got(f4)) === 1, 150000);
    r.p_se_perdio = (await waitFor(() => perdidas > 0, 20000)) !== null && enBandeja(id4);
    r.p_la_repite_s = await waitFor(() => !enBandeja(id4), 45000);
    r.p_una_copia = (await got(f4)) === 1;
  }
  if (parte === 'c') {
    // ===== 2) A cerrada, B dormida =====
    await waitFor(() => linked(A, idB), 60000);
    radio.block(nA, nB); await waitFor(() => !linked(A, idB) && !linked(B, idA), 90000);
    const f2 = await sendFile(A, 'dos.jpg', 60000, 7); await waitFor(() => own(esFile('dos.jpg')), 10000); await sleep(2500);
    const m2 = await own(esFile('dos.jpg'));
    A.setActive(false); r.c_bandeja_s = await waitFor(() => enBandeja(idOf(m2)), 15000); await sleep(1500);
    A.win.close(); nA.destroyActivity();
    B.setActive(false); await sleep(500); nB.setFrozen(true);
    const avisos0 = nB.notifLog.length;
    radio.unblock(nA, nB);
    r.c_confirmado_en_el_nativo_s = await waitFor(() => !enBandeja(idOf(m2)), 240000);
    r.c_B_avisa_dormida = nB.notifLog.length > avisos0 && nB.jsFrozen === true;
    nB.setFrozen(false); B.setActive(true);
    r.c_en_el_chat_de_B_s = await waitFor(async () => (await got(f2)) === 1, 60000);
    nA.load(); A = await boot('A', nA); await openChatWith(A, 'B');
    r.c_doble_palomita_s = await waitFor(async () => dado(await own(esFile('dos.jpg'))), 90000);
    await sleep(4000);
    r.c_una_copia = (await got(f2)) === 1;
  }
  fin();
})().catch((e) => { console.error('FALLO:', e.stack); save(); console.log('BANDEJABTFOTO ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.message) })); process.exit(1); });
