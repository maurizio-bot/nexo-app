// 07-12 (verificación): en Jump la custodia («lo guardo yo») se daba ANTES de guardar en disco. El que lo manda queda en ✓ y deja de
// reintentar; si el puente se apagaba o la escritura fallaba, el mensaje se perdía. Y el rescate del que lo manda (reenviarlo directo al
// volver a ver al contacto) vivía solo en memoria: tras reiniciar la app, lo que salió por un puente sin ✓✓ ya no se rescataba.
//  K0  la cola del puente no pisa en disco lo que ya tenía guardado (una escritura espera a que termine la carga)
//  K1  texto de paso ('rk'): con la escritura fallando, SIN custodia y se olvida que se vio; al reintentarlo con el disco bien, la custodia
//      sale cuando la cola con él ya está en disco
//  K2  flujo de paso (texto largo o archivo: ack final): con la escritura fallando, SIN confirmar; al reintentarlo, la confirmación sale
//      con el .dat y la cola ya en disco
//  K3  lo que salió por un puente sin ✓✓ se recuerda en disco: tras reiniciar la app, al ver al contacto se reenvía directo; con su ✓✓
//      deja de recordarse
// Base (fd2fafa): K0, K1, K2 y K3 en rojo.
// Uso: node jumpcustodia.js [dir_build]
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
async function boot(n) {
  n.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(l + ': ' + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), { url: 'https://a.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: n.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; } });
  const win = dom.window; for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100); await sleep(800);
  return win;
}

(async () => {
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', { readsContentFallback: true, retain: ['onPayloadReceived'] });
  radio.add(nA); nA.load();
  let win = await boot(nA);
  let ble = win.bleInterface, rel = ble.relay;
  const r = { prueba: 'jumpcustodia', build: path.basename(buildDir) }, mal = [], chk = (k, v) => { r[k] = !!v; if (!v) mal.push(k); };
  const QF = 'nexo_relay_queue.json', X = 'CC:CC:CC:CC:CC:01', DST = 'nxd0000004', ORIG = 'nxe0000005', NXB = 'nxb0000002';
  const enCola = (id) => (nA.files.get(QF) || '').indexOf('"' + id + '"') >= 0;
  rel.canRelay = () => true;
  rel._scan = () => Promise.resolve();
  rel.nextHop = () => null; // nadie a quien pasarlo: se queda en la cola del puente
  rel.discover = () => {};
  const rk = []; // custodias que salen: id y si en ese momento ya estaba en la cola en disco
  ble._sendMessageNative = (dev, str) => { try { const o = JSON.parse(str); if (o.type === 'rk') rk.push({ id: o.msgId, disco: enCola(o.msgId) }); } catch (e) {} return Promise.resolve(); };
  const pkt = (id) => ({ v: 1, type: 'chat', to: DST, from: ORIG, msgId: id, hp: 0, payload: { text: 'hola' } });

  // K0: lo que el puente ya tenía en disco (con custodia dada) no se pisa con una escritura que sale antes de cargarlo
  nA.files.set(QF, JSON.stringify({ v: 1, queue: [{ id: 'viejo1', kind: 'pkt', reliable: true, dst: DST, origin: ORIG, data: '{}', prev: 'x', ts: Date.now(), tries: 0 }] }));
  rel.queue = []; rel._loaded = false; rel._loadP = null; rel._savePend = null;
  nA.opts.ioDelay = 200; // el disco tarda: la carga aún no terminó cuando llega algo nuevo
  rel._loadQueue();
  rel.intercept(pkt('k0nuevo'), '', X);
  await sleep(700);
  nA.opts.ioDelay = 0;
  chk('K0_lo_guardado_sigue_en_disco', enCola('viejo1') && enCola('k0nuevo'));

  // K1: texto de paso
  nA.failSaves = /^nexo_relay_queue/;
  rel.intercept(pkt('k1'), '', X);
  await sleep(300);
  chk('K1_sin_custodia_si_no_se_guarda', !rk.some((x) => x.id === 'k1'));
  chk('K1_olvida_que_lo_vio', ![...rel.seen.keys()].some((k) => k.indexOf('chat:k1') === 0) /* 07-12: la clave lleva destino y huella */);
  nA.failSaves = null;
  rel.intercept(pkt('k1'), '', X); // su reintento
  await sleep(300);
  const c1 = rk.find((x) => x.id === 'k1');
  chk('K1_custodia_con_el_disco_bien', !!c1);
  chk('K1_custodia_despues_de_guardar', !!c1 && c1.disco);

  // K2: flujo de paso (archivo para otro teléfono)
  const ack = ble.ackSystem, fin = [];
  ack._sendFinalAck = (dev, id) => fin.push({ id, dat: [...nA.files.keys()].some((k) => /^nexo_relay_k2(_[0-9a-f]+)?\.dat$/.test(k)) /* 07-12: el .dat lleva la huella */, cola: enCola('k2') });
  const buf = () => ({ total: 1, received: 1, chunks: new Map([[0, 'QUJD'.repeat(50)]]), pre: '', isChat: false, meta: { dst: DST, fr: ORIG, hp: 0, type: 'file', name: 'f.bin' } });
  nA.failSaves = /^nexo_relay_/;
  ack._assembleAndDispatch(buf(), X, ORIG, 'k2');
  await sleep(300);
  chk('K2_sin_confirmar_si_no_se_guarda', !fin.some((x) => x.id === 'k2'));
  chk('K2_olvida_que_lo_vio', ![...rel.seen.keys()].some((k) => k.indexOf('file:k2') === 0) && !ack.completedMessages.has('k2'));
  nA.failSaves = null;
  ack._assembleAndDispatch(buf(), X, ORIG, 'k2'); // su reintento
  await sleep(300);
  const c2 = fin.find((x) => x.id === 'k2');
  chk('K2_confirma_con_el_disco_bien', !!c2);
  chk('K2_confirma_despues_de_guardar', !!c2 && c2.dat && c2.cola);

  // K3: rescate de lo que salió por un puente, tras reiniciar la app
  const ts = Date.now();
  await win.vaultAppendMessage(NXB, { msgId: 'k3msg', messageId: 'k3msg', contactNexoId: NXB, _own: true, status: 'sent', timestamp: ts, seq: 0, content: 'por el puente' });
  ble._noteRelayedOut('k3msg', NXB);
  await sleep(500);
  win.close(); nA.destroyActivity(); await sleep(1500); nA.load();
  win = await boot(nA); ble = win.bleInterface;
  await sleep(3200); // el rescate no salta en los primeros 3 s tras mandarlo por el puente
  const directo = [];
  ble.ackSystem.sendWithRetry = (dev, txt, id) => { directo.push(id); return Promise.resolve(); };
  ble.ackSystem.sendChunkedMessage = (dev, txt, m, id) => { directo.push(id); return Promise.resolve(); };
  ble._resendRelayedDirect(NXB, 'BB:BB:BB:BB:BB:02');
  await sleep(1500);
  chk('K3_tras_reiniciar_se_rescata', directo.indexOf('k3msg') >= 0);
  ble.ackSystem._dispatchStatus('k3msg', 'delivered');
  await sleep(300);
  chk('K3_con_su_doble_check_se_olvida', !(nA.files.get('nexo_relayed_out.json') || '').includes('k3msg') && !(ble._relayedOut && ble._relayedOut.has('k3msg')));

  r.fallos = mal; r.resultado = mal.length ? 'FALLO' : 'OK';
  if (mal.length) fs.writeFileSync(path.join(__dirname, 'last_logs_jumpcustodia.txt'), logs.join('\n'));
  console.log('JUMPCUSTODIA ' + JSON.stringify(r));
  try { win.close(); } catch (e) {}
  process.exit(mal.length ? 1 : 0);
})().catch((e) => { console.log('JUMPCUSTODIA ' + JSON.stringify({ prueba: 'jumpcustodia', error: String(e && e.stack || e).slice(0, 400), resultado: 'FALLO' })); process.exit(1); });
