// F-119: un texto que Bluetooth no confirma sale por el buzón de internet aunque la app se haya reiniciado entre medias.
// Dos teléfonos con la app entera y relés de verdad: B recibe por Bluetooth pero ese texto no le entra (no hay ✓✓) y no está en internet;
// A se reinicia antes de que venza la red de seguridad. Al arrancar, A tiene que dejar el texto en el buzón, y B lo recibe al volver a internet.
// B0 control: sin reiniciar, el texto sale al buzón. B1 tras reiniciar también, y le llega una sola vez con A ya apagado.
// B2 lo mismo con uno escrito justo antes de cerrarse la app (la red de seguridad aún no lo había guardado en el disco).
// B3 entre dos vueltas de reenvío, la red de seguridad encuentra el texto en el almacén de verdad de la app.
// Uso: node buzonreinicio.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true };
let RELAYS = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 260))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = RELAYS; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
      const pl = native.plugin();
      win.Capacitor = { Plugins: { NexoBLE: pl } }; win.HTMLElement.prototype.scrollTo = function () {};
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  let row; for (let i = 0; i < 200 && !row; i++) { row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name); if (!row) await sleep(100); }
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
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(250); } return null; }
function shutdown(p) { try { p.win.bleInterface.net._closeAll(); p.win.bleInterface.net.relays.forEach((rl) => { rl.retryAt = Date.now() + 9e6; }); } catch (e) {} }

(async () => {
  const ok = {}, info = {};
  const fin = (error) => { const mal = Object.keys(ok).filter((k) => ok[k] !== true); if (error) mal.push('error'); console.log('BUZONREINICIO ' + JSON.stringify({ prueba: 'buzonreinicio', mal, info, ok, error, resultado: mal.length ? 'FALLO' : 'OK' })); fs.writeFileSync(path.join(__dirname, 'last_logs_buzonreinicio.txt'), logs.join('\n')); process.exit(mal.length ? 1 : 0); };
  const r1 = new NostrRelay(), r2 = new NostrRelay(); RELAYS = [await r1.start(), await r2.start()];
  const radio = new Radio(), nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base, { wifi: 'casa' })), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, { wifi: 'oficina' }));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  let A = await boot('A', nA); const B = await boot('B', nB);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); if (!(await addFound(A, 'B'))) return fin('no empareja'); A.win.bleInterface.togglePanel();
  const enB = async (t) => (await B.win.vaultLoadMessages(idA)).filter((m) => !m._own && String(m.content).trim() === t).length;
  await openChatWith(A, 'B'); sendText(A, 'hola B'); if ((await waitFor(() => enB('hola B'), 30000)) === null) return fin('no llega el primero');
  await openChatWith(B, 'A'); sendText(B, 'hola A'); await waitFor(async () => (await A.win.vaultLoadMessages(idB)).some((m) => m.content === 'hola A'), 30000);
  if ((await waitFor(() => A.win.bleInterface.net.mailboxOk(idB), 60000)) === null) return fin('A no sabe el buzón de B');

  info.previo_s = Math.round((Date.now() - T0) / 1000);
  // B sale de internet (solo queda el buzón) y los textos marcados no le entran por Bluetooth: el enlace sigue listo y no hay ✓✓
  const netB = B.win.bleInterface.net, conecta = netB._connect, fuera = new Set(), emite = nB.emit.bind(nB); let tirados = 0;
  shutdown(B); netB._connect = function () {};
  nB.emit = (n, d) => { if (n === 'onPayloadReceived' && fuera.size) { const s = JSON.stringify(d || {}); for (const id of fuera) if (s.indexOf(id) >= 0) { tirados++; return undefined; } } return emite(n, d); };
  const texto = async (t) => { // lo escribe en el chat; su id se marca antes de que llegue por Bluetooth
    sendText(A, t); const t0 = Date.now(); let m = null;
    while (!m && Date.now() - t0 < 8000) { m = (await A.win.vaultLoadMessages(idB)).find((x) => x.content === t); if (!m) await sleep(5); }
    const id = String((m && (m.msgId || m.messageId)) || ''); if (id) fuera.add(id); return id;
  };
  const apuntado = (id) => (A.win.bleInterface.net.state.calResp || []).some((x) => String(x.msgId).indexOf(id) >= 0);
  let desde = logs.length; const id0 = await texto('control sin reiniciar');
  info.control_apuntado = (await waitFor(() => apuntado(id0), 4000)) !== null;
  info.control_s = await waitFor(() => logs.slice(desde).some((l) => l.indexOf('red de seguridad de entrega: ' + id0) >= 0), 20000);
  ok.B0_sin_reiniciar = info.control_s !== null;

  const id1 = await texto('sale tras reiniciar');
  if ((await waitFor(() => apuntado(id1), 8000)) === null) return fin('la red de seguridad no lo apuntó');
  await sleep(2600); // ese apunte ya está en el disco (se guarda a los 2 s); el del siguiente, no: la app se cierra antes
  const id2 = await texto('recién escrito al cerrarse'); await sleep(900); await A.win.vaultFlushAll();
  shutdown(A); A.win.close(); await sleep(300); desde = logs.length; fuera.add(id2);
  [r1, r2].forEach((r) => { r.events.length = 0; }); // los saludos de B ya son viejos: al volver, A no lo da por conectado a internet
  A = await boot('A', nA);
  const salio = (id) => logs.slice(desde).some((l) => l.indexOf('red de seguridad de entrega: ' + id) >= 0);
  info.vence_s = await waitFor(() => salio(id1) && salio(id2), 18000); await sleep(1500);
  // entre dos vueltas de reenvío (nada en vuelo por Bluetooth) la red de seguridad lee el texto del almacén y lo deja en el buzón
  const biA = A.win.bleInterface, libre = await waitFor(() => !biA.ackSystem.pendingAcks.has(id1), 15000), d3 = logs.length;
  if (libre !== null) biA._respaldoSale(idB, id1).catch(() => {}); await waitFor(() => logs.slice(d3).some((l) => l.indexOf('[NET] ' + id1 + ' al buzón') >= 0), 3000);
  ok.B3_lo_lee_del_almacen = logs.slice(d3).some((l) => l.indexOf('[NET] ' + id1 + ' al buzón') >= 0);
  // B4 un control interno de grupo (sin texto que leer) que se reenvía no lleva red de seguridad (despertaría al otro para nada);
  // B5 un texto largo que no se prueba por un Bluetooth muerto sí: es justo el que necesita el buzón
  const guarda = (id, content, hidden) => A.win.vaultAppendMessage(idB, A.win.JSON.parse(JSON.stringify({ msgId: id, messageId: id, contactNexoId: idB, content, hidden, _own: true, status: 'pending', timestamp: Date.now(), seq: 90 })));
  const id4 = 'gm' + Date.now() + 'abcd_' + idB.slice(2), id5 = 'msg' + (Date.now() + 1) + 'largo0001';
  await guarda(id4, JSON.stringify({ type: 'nexo_grp', g: 'graaaaaaaa', i: id4.split('_')[0], c: JSON.stringify({ gs: 1 }) }), true); await guarda(id5, 'texto largo '.repeat(40), false);
  fuera.add(id4); // B no lo confirma: si llevara red de seguridad, su apunte seguiría ahí
  biA._bleCongested = () => true; biA._resendBackoff.clear(); biA._resendPendingMessages(idB);
  ok.B5_largo_con_bt_muerto = (await waitFor(() => apuntado(id5), 25000)) !== null; ok.B4_control_de_grupo_no = logs.some((l) => l.indexOf('[A]') >= 0 && l.indexOf('msgId=' + id4) >= 0) && !apuntado(id4) && !logs.some((l) => l.indexOf('red de seguridad de entrega: ' + id4) >= 0);
  info.enlace = A.win.bleInterface.linkOf(idB); info.tirados = tirados; info.vence = [salio(id1), salio(id2)];
  // A se apaga: lo único que le puede llegar a B es lo que quedó en el buzón
  shutdown(A); A.win.close(); radio.block(nA, nB); await sleep(500);
  netB._connect = conecta; netB.relays.forEach((rl) => { rl.retryAt = 0; }); netB.tick();
  info.llegan_s = await waitFor(async () => (await enB('sale tras reiniciar')) && (await enB('recién escrito al cerrarse')), 15000); await sleep(1000);
  info.enB = [await enB('sale tras reiniciar'), await enB('recién escrito al cerrarse')];
  ok.B1_tras_reiniciar = info.enB[0] === 1; ok.B2_recien_escrito = info.enB[1] === 1;
  fin();
})().catch((e) => { console.log('BUZONREINICIO ' + JSON.stringify({ prueba: 'buzonreinicio', resultado: 'FALLO', error: String(e && e.stack).slice(0, 600) })); fs.writeFileSync(path.join(__dirname, 'last_logs_buzonreinicio.txt'), logs.join('\n')); process.exit(1); });
