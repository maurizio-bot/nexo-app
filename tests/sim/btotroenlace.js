// CAMINOS §6 (apuntado 4, 07-12): _markBleDead (el Bluetooth soltó un mensaje) movía lo que iba por ese enlace SOLO a internet o al
// Wi-Fi; si el mismo contacto tenía OTRO enlace Bluetooth recién listo (Android usa varias direcciones; diag. S24 3232: un enlace de
// MTU 23 soltaba y 5 s antes había quedado listo uno de 517), lo suyo seguía colgado del enlace muerto hasta su reintento.
// PURA (un teléfono, estados de enlace puestos a mano; se espía ackSystem.relink):
//  D1  con otro enlace BT del contacto listo (no marcado), lo del enlace que soltó pasa a ESE enlace (relink viejo → nuevo);
//  D2  sin otro camino, no se mueve nada (sigue el reintento normal del Bluetooth);
//  D3  con internet/Wi-Fi y sin otro BT, sigue yendo a ese camino (lo de antes, sin cambio).
// Uso: node btotroenlace.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');

const buildDir = path.resolve(process.argv[2]);
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noL2: true, noTor: true };
let RELAYS = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DistLoader extends ResourceLoader {
  constructor(dir) { super(); this.dir = dir; }
  fetch(url) { const f = path.join(this.dir, decodeURIComponent(new URL(url).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); }
}
const logs = [];
async function boot(name, native) {
  native.listeners = new Map();
  native.btCalls = native.btCalls || [];
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 300))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = RELAYS; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
      const pl = native.plugin();
      // espía: toda llamada Bluetooth hacia un dispositivo (escritura de texto, trozo binario o conexión)
      ['sendMessage', 'sendBinary', 'connectToDevice'].forEach((k) => {
        const o = pl[k]; if (typeof o !== 'function') return;
        pl[k] = (a) => { try { native.btCalls.push({ t: Date.now(), k, id: String((a && (a.deviceId || a.address)) || ''), off: !!native.btOff }); } catch (e) {} return o(a); };
      });
      win.Capacitor = { Plugins: { NexoBLE: pl } }; win.HTMLElement.prototype.scrollTo = function () {};
    },
  });
  const win = dom.window;
  for (let i = 0; i < 1000 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(10);
  await sleep(800);
  return { name, native, win };
}

(async () => {
  const nat = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base));
  const radio = new Radio(); radio.add(nat); nat.load();
  const A = await boot('A', nat);
  const bi = A.win.bleInterface; const S = 'ready_to_chat';
  const nx = 'nxpruebab01';
  const calls = []; const ack = bi.ackSystem; const orig = ack.relink.bind(ack);
  ack.relink = (from, to, o) => { calls.push({ from: String(from), to: String(to) }); try { return orig(from, to, o); } catch (e) { return null; } };
  const r = { prueba: 'btotroenlace' };
  const put = (mac, fresh) => { bi._deviceStates.set(mac, { state: S, since: Date.now() }); bi._macToNexoId.set(mac, nx); if (fresh) { bi._bleReadyAt = bi._bleReadyAt || new Map(); bi._bleReadyAt.set(mac, Date.now()); } };
  const clear = () => { ['b1', 'b2', 'c1'].forEach((p) => { const m = (p + '0000000001'); bi._deviceStates.delete(m); bi._macToNexoId.delete(m); }); bi._bleDeadUntil.clear(); if (bi._bleDeadStrikes) bi._bleDeadStrikes.clear(); calls.length = 0; };
  const OLD = 'b10000000001', NEW = 'b20000000001';
  // D1: el viejo listo hace rato; el nuevo, recién listo (MTU mejor)
  put(OLD, false); if (bi._bleReadyAt) bi._bleReadyAt.set(OLD, Date.now() - 60000);
  await sleep(50); put(NEW, true);
  bi._markBleDead(OLD, {});
  await sleep(200);
  r.D1_relink = calls.slice();
  r.D1_ok = calls.some((c) => c.from.replace(/[^0-9a-z]/g, '') === OLD && c.to.replace(/[^0-9a-z]/g, '') === NEW);
  // D2: solo el viejo: no se mueve nada
  clear(); put(OLD, false); if (bi._bleReadyAt) bi._bleReadyAt.set(OLD, Date.now() - 60000);
  bi._markBleDead(OLD, {}); await sleep(200);
  r.D2_relink = calls.slice(); r.D2_ok = calls.length === 0;
  // D3: el viejo + Wi-Fi listo con el contacto: va al Wi-Fi
  clear(); put(OLD, false); if (bi._bleReadyAt) bi._bleReadyAt.set(OLD, Date.now() - 60000);
  // 14 E6a1: el Wi-Fi listo es un HECHO del enlace (lan.llego = routable, como lan.js:363 antes de _lanUp), no un canReach falso:
  // canReach ya es envoltorio de _caminoListo y elegir() lee los hechos
  if (bi.lan) bi.lan.links.set(nx, Object.assign(bi.lan.links.get(nx) || {}, { up: true, verified: true, routable: true, graceUntil: 0 }));
  bi._lanUp(nx); calls.length = 0;
  bi._markBleDead(OLD, {}); await sleep(200);
  r.D3_relink = calls.slice(); r.D3_ok = calls.some((c) => /^lan/i.test(c.to));
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css/.test(l)).slice(0, 5);
  const ok = r.D1_ok && r.D2_ok && r.D3_ok && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('BTOTROENLACE ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_btotroenlace.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); fs.writeFileSync(path.join(__dirname, 'last_logs_btotroenlace.txt'), logs.join('\n')); process.exit(1); });
