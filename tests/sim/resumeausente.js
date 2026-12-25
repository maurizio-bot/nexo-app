// F-171 (diagnóstico S23 24-12 21:11, build 3828): 3 textos de 38 trozos del 14-12 para un contacto que no se ve arrancaban en cada vuelta a la
// app («Resume: 3 outgoing para …b010» → «[ChatStream] START … totalChunks=38»), sin camino con él: batería y radio que compiten con lo nuevo.
// Un teléfono y contactos AUSENTES (sin Bluetooth, Wi-Fi ni internet con ellos), cada uno con un texto largo guardado a medias por un camino que
// ya no existe. La app se va y vuelve 3 veces:
//  A1  ninguno arranca; A2 ninguno se borra ni se da por fallido; A3 con el camino de vuelta, el suyo sí arranca.
//  A4  uno de hace 11 días cuyo mensaje ya no está en el chat (S24 25-12 01:07, tope de 3 días del dueño): no sale ni con camino, y se quita.
//  A5  un mensaje mío que se borra antes de salir se lleva su envío a medias: no sale aunque vuelva el camino (dueño 25-12).
//  A6  un aviso oculto (el fondo compartido, una foto de estado) de hace 4 días no sale y su envío a medias se quita: tope de 3 días para todo.
// Uso: node resumeausente.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const base = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noL2: true, noTor: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); } }
const logs = [];
const errDe = (l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|net::ERR|fetch/.test(l);
async function espera(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await sleep(50); } return false; }

(async () => {
  const r = { prueba: 'resumeausente', build: path.basename(buildDir) };
  const radio = new Radio(), nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base));
  radio.add(nA); nA.load();
  let vis = 'visible';
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [A] ${l}: ` + a.map(String).join(' ').substring(0, 300))));
  const win = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://a.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      w.NEXO_NET_RELAYS = []; w.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(w); w.HTMLElement.prototype.scrollTo = function () {};
      Object.defineProperty(w.document, 'visibilityState', { configurable: true, get: () => vis });
      Object.defineProperty(w.document, 'hidden', { configurable: true, get: () => vis === 'hidden' });
      w.Capacitor = { Plugins: { NexoBLE: nA.plugin() } };
    },
  }).window;
  await espera(() => win.NEXO && win.NEXO.initialized, 20000);
  await sleep(800);
  const bi = win.bleInterface, AS = bi.ackSystem;
  const activa = (a) => { vis = a ? 'visible' : 'hidden'; win.document.dispatchEvent(new win.Event('visibilitychange')); nA.setAppActive(a); };

  // cada caso: por dónde iba (deviceId guardado), a quién (meta) y qué dirección guarda el contacto
  const hop = 'nx1e00aaaa', X = (i) => 'nx1e00b0' + String(10 + i);
  const casos = [
    { k: 'internet', dev: (n) => 'net:' + n, meta: (n) => ({ to: n }) },
    { k: 'wifi', dev: (n) => 'lan:' + n, meta: (n) => ({ to: n }) },
    { k: 'bt', dev: () => 'dd:dd:dd:dd:dd:01', mac: 'DD:DD:DD:DD:DD:01', meta: (n) => ({ to: n }) },
    { k: 'wifi_guardado', dev: (n) => 'lan:' + n, mac: (n) => 'lan:' + n, meta: (n) => ({ to: n }) },
    { k: 'puente_bt', dev: () => 'ee:ee:ee:ee:ee:02', meta: (n) => ({ dst: n }) },
    { k: 'puente_bt_mac', dev: () => 'ee:ee:ee:ee:ee:02', mac: 'DD:DD:DD:DD:DD:05', meta: (n) => ({ dst: n }) },
    { k: 'puente_internet', dev: () => 'net:' + hop, meta: (n) => ({ dst: n }) },
    { k: 'puente_wifi', dev: () => 'lan:' + hop, mac: 'DD:DD:DD:DD:DD:07', meta: (n) => ({ dst: n }) },
  ];
  const vieja = { k: 'huerfana', dev: (n) => 'lan:' + n, mac: (n) => 'lan:' + n, meta: (n) => ({ to: n }) }; casos.push(vieja);
  casos.forEach((c, i) => { c.nx = X(i); c.id = 'msg' + (Date.now() - (c === vieja ? 11 * 86400000 : 3600000) + i) + 'f171ausen'; });
  // la lista del vault es la de verdad; solo se añaden los contactos ausentes
  const real = bi.getBLEContacts.bind(bi);
  bi.getBLEContacts = () => real().concat(casos.map((c) => ({ nexoId: c.nx, deviceUUID: c.nx, name: c.k, deviceId: typeof c.mac === 'function' ? c.mac(c.nx) : (c.mac || null) })));
  // sellado de mentira largo (no se llega a mandar: solo se mira si arranca)
  const sello = 'E2:' + 'A'.repeat(8000 * 6);
  for (const c of casos) {
    const ch = []; for (let i = 0; i < sello.length; i += 8000) ch.push(sello.slice(i, i + 8000));
    await win.vaultCreateOutgoingTransfer(c.nx, c.id, 'chat', ch.length, ch, c.meta(c.nx), c.dev(c.nx));
  }
  const arranques = (c, desde) => logs.slice(desde || 0).filter((l) => /\[ChatStream\] START /.test(l) && l.indexOf(c.id) >= 0).length;
  const repasos = () => logs.filter((l) => /Resume: \d+ outgoing para/.test(l)).length;
  const k0 = logs.length;
  for (let v = 0; v < 3; v++) {
    activa(false); await sleep(300); activa(true);
    const antes = repasos(); AS._resumeScanAt = 0; // el hueco entre repasos no es lo que se prueba
    bi._netOnline(); // lo que hace volver el internet al volver a la app
    // (la huérfana vieja se borra en la primera vuelta: ya no se repasa)
    if (!await espera(() => repasos() >= antes + casos.length - 1, 10000)) r.sin_repaso = (r.sin_repaso || 0) + 1;
    await espera(() => AS._resumeActive === 0 && AS._resumeQueue.length === 0, 3000);
  }
  r.A1_arranques = {}; casos.forEach((c) => { r.A1_arranques[c.k] = arranques(c, k0); });
  const quedan = await Promise.all(casos.map((c) => win.vaultGetPendingOutgoingTransfers(c.nx)));
  r.A2_guardados = quedan.filter((l, i) => casos[i] !== vieja && l.some((t) => t.transferId === casos[i].id)).length;
  // vuelve el camino: el Wi-Fi con uno y el enlace Bluetooth con el puente del otro
  const de = (k) => casos.find((c) => c.k === k), k1 = logs.length;
  const lanOk = bi.lan.canReach.bind(bi.lan), btOk = bi._bleReadyFor.bind(bi);
  bi.lan.canReach = (nx) => nx === de('wifi_guardado').nx || nx === vieja.nx || lanOk(nx);
  bi._macToNexoId.set('eeeeeeeeee02', hop); bi._bleReadyFor = (nx) => (nx === hop ? 'eeeeeeeeee02' : btOk(nx));
  AS._resumeScanAt = 0; AS.resumeOutgoingTransfers();
  r.A3_con_camino = await espera(() => arranques(de('wifi_guardado'), k1) >= 1 && arranques(de('puente_bt'), k1) >= 1, 10000);
  await sleep(1500);
  r.A4_vieja = [arranques(vieja, 0), (await win.vaultGetPendingOutgoingTransfers(vieja.nx)).length];
  const suelto = async (nx, id, extra) => {
    await win.vaultAppendMessage(nx, Object.assign({ msgId: id, content: 'x'.repeat(48000), _own: true, status: 'pending', timestamp: Date.now(), senderNexoId: bi.localNexoId }, extra));
    const ch = []; for (let i = 0; i < sello.length; i += 8000) ch.push(sello.slice(i, i + 8000));
    await win.vaultCreateOutgoingTransfer(nx, id, 'chat', ch.length, ch, { to: nx }, 'lan:' + nx); return { id };
  };
  const nxS = de('wifi_guardado').nx, borrado = await suelto(nxS, 'msg' + (Date.now() - 60000) + 'f171borra', {}), aviso = await suelto(nxS, 'msg' + (Date.now() - 4 * 86400000) + 'f171avisa', { hidden: true });
  await win.vaultDeleteMessage(nxS, borrado.id); await sleep(300); AS._resumeScanAt = 0; AS.resumeOutgoingTransfers(); await sleep(2500);
  const sigue = (await win.vaultGetPendingOutgoingTransfers(nxS)).map((t) => t.transferId);
  r.A5_borrado = [arranques(borrado, 0), sigue.includes(borrado.id) ? 1 : 0]; r.A6_aviso = [arranques(aviso, 0), sigue.includes(aviso.id) ? 1 : 0];
  fs.writeFileSync(path.join(__dirname, 'last_logs_resumeausente.txt'), logs.join('\n'));
  r.errores = logs.filter(errDe).slice(0, 5);
  const ok = !r.sin_repaso && Object.values(r.A1_arranques).every((n) => n === 0) && r.A2_guardados === casos.length - 1 && r.A3_con_camino && r.A4_vieja.join() === '0,0' && r.A5_borrado.join() === '0,0' && r.A6_aviso.join() === '0,0' && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('RESUMEAUSENTE ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('RESUMEAUSENTE ' + JSON.stringify({ prueba: 'resumeausente', resultado: 'FALLO', error: String(e && e.message) })); console.error(e); fs.writeFileSync(path.join(__dirname, 'last_logs_resumeausente.txt'), logs.join('\n')); process.exit(1); });
