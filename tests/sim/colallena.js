// F-114 (dueño 23-12): qué pasa cuando se llena lo que un puente guarda de otros (QUEUE_MAX 200 paquetes; 50 por vecino y por origen).
//  propio    lo que este teléfono manda para sí (un ✓✓ suyo por la malla) no sale de la cola para hacer sitio a lo ajeno
//  custodia  un mensaje que el puente aceptó («lo guardo yo») y luego tiró por falta de sitio: si quien lo manda lo repite, el puente
//            vuelve a guardarlo; nunca contesta «lo guardo» de algo que ya no tiene
//  textos    con la cola llena de paquetes que no son mensajes, sale antes uno de esos que un mensaje
// Uso: node colallena.js [dir_build]
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }

(async () => {
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', { readsContentFallback: true, retain: ['onPayloadReceived'] });
  radio.add(nA); nA.load(); nA.listeners = new Map();
  const vc = new VirtualConsole();
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), { url: 'https://a.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: nA.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; } });
  const win = dom.window; for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100); await sleep(800);
  const ble = win.bleInterface, rel = ble.relay;
  const r = {}, mal = [], chk = (k, v) => { if (!v) mal.push(k); };
  rel.canRelay = () => true;
  rel._scan = () => Promise.resolve();
  const sent = [];
  ble._sendMessageNative = (dev, str) => { sent.push([dev, str]); return Promise.resolve(); };
  const mac = (n) => 'CC:CC:CC:CC:CC:' + n.toString(16).padStart(2, '0').toUpperCase();
  const rnd = () => Math.random().toString(36).slice(2, 10), nx = () => 'nx' + (rnd() + '00000000').slice(0, 8);
  rel._trySend = () => {}; // nadie cerca que lo reciba: todo se queda guardado
  const esperar = async (f) => { for (let i = 0; i < 100 && !f(); i++) await sleep(50); return !!f(); };
  const custodias = (id) => sent.filter(([, s]) => { try { const p = JSON.parse(s); return p.type === 'rk' && p.msgId === id; } catch (e) { return false; } }).length;
  const chat = (id, to, from) => ({ v: 1, type: 'chat', to, from, msgId: id, hp: 0, content: 'cifrado-' + id });
  const tiene = (id) => rel.queue.some((q) => q.id === id);
  const vaciar = () => { rel.queue.forEach((q) => rel._drop(q)); rel.queue = []; };
  // llena la cola con paquetes de vecinos y orígenes distintos (40 por vecino: por debajo de su cuota)
  let k = 0; const llenar = (n, tipo) => { for (let i = 0; i < n; i++, k++) { const p = chat('r' + k, nx(), nx()); if (tipo) p.type = tipo; rel.intercept(p, '', mac(10 + Math.floor(k / 40))); } };
  // propio
  vaciar(); rel.sendRouted({ v: 1, type: 'ack', to: nx(), msgId: 'mio', from: rel.me() });
  llenar(230); r.propio_sigue = tiene('mio'); r.cola = rel.queue.length;
  chk('propio', r.propio_sigue && r.cola <= 200);
  // custodia
  vaciar(); const p1 = chat('perdido', nx(), nx()), V = mac(1);
  rel.intercept(Object.assign({}, p1), '', V);
  r.custodia_1 = await esperar(() => custodias('perdido') === 1);
  llenar(230); r.tirado = !tiene('perdido');
  rel.intercept(Object.assign({}, p1), '', V); // quien lo manda lo repite
  await esperar(() => custodias('perdido') === 2);
  r.custodias = custodias('perdido'); r.guardado_otra_vez = tiene('perdido');
  chk('custodia', r.custodia_1 && r.tirado && r.guardado_otra_vez && r.custodias === 2);
  // textos
  vaciar(); rel.intercept(chat('texto', nx(), nx()), '', V);
  llenar(230, 'ack'); r.texto_sigue = tiene('texto'); r.cola_2 = rel.queue.length;
  chk('textos', r.texto_sigue && r.cola_2 <= 200);
  // contraprueba: todo mensajes ajenos → sale el más viejo
  vaciar(); const q0 = k; llenar(230); r.sale_el_mas_viejo = !tiene('r' + q0) && tiene('r' + (k - 1)) && rel.queue.length === 200; chk('viejo', r.sale_el_mas_viejo);
  // solo cosas propias en la cola: lo ajeno no entra, y tampoco se dice que se guardó
  vaciar(); for (let i = 0; i < 200; i++) rel.sendRouted({ v: 1, type: 'ack', to: nx(), msgId: 'mio' + i, from: rel.me() });
  rel.intercept(chat('nocabe', nx(), nx()), '', V); await sleep(500);
  r.sin_sitio_sin_custodia = !tiene('nocabe') && custodias('nocabe') === 0 && tiene('mio0'); chk('sin_sitio', r.sin_sitio_sin_custodia);
  r.fallos = mal; r.resultado = mal.length ? 'FALLO' : 'OK';
  console.log('COLALLENA ' + JSON.stringify(r));
  try { win.close(); } catch (e) {}
  process.exit(mal.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
