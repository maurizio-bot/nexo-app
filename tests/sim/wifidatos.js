// F-86 (dueño 23-12): con el Wi-Fi conectado pero sin internet no llegaba nada hasta que Android pasaba solo a datos (~4 min medidos). Ahora
// lo de internet va por datos móviles mientras tanto. App a la vista, por el camino real (dos apps con un relé); fuera de Bluetooth y sin
// Wi-Fi común. Lo nativo (NetDatos.kt) lo prueba NetDatosTest.kt; aquí es su modelo (native_mock androidValida / torConnect{datos}).
// D1: Android dice que el Wi-Fi no tiene internet: A recibe y manda en ≤ 10 s, por la red de datos; ni una conexión directa mientras tanto.
// D2: Android avisa de que ya hay: A vuelve al Wi-Fi, suelta los datos y sigue recibiendo.
// D3: Android dice que SÍ hay pero nada sale: con un envío sin respuesta, comprobación propia y a datos.
// D4: sigue por datos (sin ir y venir) hasta el aviso de Android.
// Uso: node wifidatos.js <build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');

const buildDir = path.resolve(process.argv[2]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('404 ' + u)); } }
const logs = [];
async function boot(name, address, radio, reles) {
  const native = new NativePhone(name, address, { readsContentFallback: true, mtu: 247, pace: [15, 15], retain: ['onPayloadReceived'], noTor: true, wifi: 'wifi-' + name, datosMoviles: true });
  radio.add(native); native.load();
  const vc = new VirtualConsole();
  ['log', 'info', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 300))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = reles; native.salidaDe(win); win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
      win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {};
    },
  });
  const win = dom.window;
  await hasta(() => win.NEXO && win.NEXO.initialized && win.bleInterface && win.bleInterface.localNexoId, 30000);
  return { name, native, win, bi: win.bleInterface };
}
// Espera al HECHO; true si ocurrió antes de `max` ms
async function hasta(cond, max) { const t = Date.now(); for (;;) { let v = false; try { v = await cond(); } catch (e) {} if (v) return true; if (Date.now() - t > max) return false; await sleep(50); } }
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));

(async () => {
  const radio = new Radio();
  const rele = new NostrRelay(); await rele.start();
  const [A, B] = await Promise.all([boot('A', 'AA:AA:AA:AA:AA:01', radio, [rele.url]), boot('B', 'BB:BB:BB:BB:BB:02', radio, [rele.url])]);
  const r = { prueba: 'wifidatos', build: path.basename(buildDir) };
  const nx = (p) => p.bi.localNexoId.toLowerCase();
  const abierto = (p) => p.bi.net && p.bi.net._realOpenCount() > 0;
  const directas = (p) => (p.native._socks ? p.native._socks.size : 0);
  const porDatos = (p) => (p.native.torWs ? p.native.torWs.size : 0);
  // Escribe en el chat abierto (camino real) y espera a que el otro lo tenga guardado
  const manda = (p, t) => { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); };
  const abre = async (p) => { if (p.win.document.getElementById('ble-panel') && p.win.document.getElementById('ble-panel').classList.contains('active')) p.bi.togglePanel(); await hasta(() => p.win.document.querySelector('#main-contacts-list .ble-contact-row'), 30000); click(p.win, p.win.document.querySelector('#main-contacts-list .ble-contact-row')); return hasta(() => p.win.document.getElementById('message-input'), 10000); };
  const visto = (p, t) => p.win.document.body.textContent.indexOf(t) >= 0;
  const llega = async (de, a, t, max) => { const t0 = Date.now(); manda(de, t); return (await hasta(() => visto(a, t), max)) ? Date.now() - t0 : -1; };

  A.bi.togglePanel();
  await hasta(() => { if (!A.bi.foundDevices.has(nx(B)) && !A.bi.isScanning) click(A.win, A.win.document.getElementById('ble-scan-btn')); return A.bi.foundDevices.has(nx(B)); }, 40000);
  A.bi._addNewDevice(nx(B));
  r.S0_contactos = await hasta(() => B.bi.getBLEContacts().length === 1 && A.bi.getBLEContacts().length === 1, 30000);
  r.S0_chats = await abre(A) && await abre(B);
  r.S0_reles = await hasta(() => abierto(A) && abierto(B), 45000);
  r.S0_llega_ms = await llega(A, B, 'hola B de A', 30000);
  radio.block(A.native, B.native);
  r.S0_por_internet_ms = await llega(B, A, 'por internet uno', 60000);

  // D1
  A.native.sinSalida(true); A.native.androidValida(false);
  r.D1_abre_por_datos = await hasta(() => abierto(A) && porDatos(A) > 0, 10000);
  r.D1_recibe_ms = await llega(B, A, 'recibido con datos', 10000);
  r.D1_manda_ms = await llega(A, B, 'mandado con datos', 10000);
  r.D1_directas = directas(A);
  // El que presta internet por Bluetooth: también tras un latido (que vuelve a ver el Wi-Fi) dice y cuenta que gasta datos
  await A.bi.net.tick(); { const g = A.bi.net.gw, tx = g._tx, o = []; g._tx = (d, m) => { o.push(m); }; g._srvAsk('nxzzzzzzzz', 'DD:DD'); g._tx = tx; r.D1_presta_sin_wifi = !!o[0] && o[0].op === 'a' && o[0].w === 0; }
  // D2
  A.native.sinSalida(false); A.native.androidValida(true);
  r.D2_vuelve = await hasta(() => abierto(A) && porDatos(A) === 0 && directas(A) > 0, 10000);
  r.D2_recibe_ms = await llega(B, A, 'recibido de vuelta', 10000);
  // D3: Android no dice nada
  A.native.sinSalida(true);
  r.D3_pasa_a_datos = await hasta(() => abierto(A) && porDatos(A) > 0, 45000);
  r.D3_avisos = (A.native.noNetPor || []).slice(-1)[0] || '';
  r.D3_recibe_ms = await llega(B, A, 'recibido sin que Android avise', 10000);
  // D4: el Wi-Fi vuelve, pero nadie lo sondea: más de un latido (15 s) por datos; y al avisar Android, vuelve
  const pedidos = A.native.stats.datosPedidos;
  A.native.sinSalida(false); await sleep(17000);
  r.D4_sigue_por_datos = porDatos(A) > 0 && directas(A) === 0 && A.native.stats.datosPedidos === pedidos;
  A.native.androidValida(true);
  r.D4_vuelve = await hasta(() => abierto(A) && porDatos(A) === 0, 10000);
  const ok = Object.keys(r).filter((k) => /^[SD]\d/.test(k)).every((k) => (/_ms$/.test(k) ? r[k] >= 0 : k === 'D1_directas' ? r[k] === 0 : !!r[k]));
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('WIFIDATOS ' + JSON.stringify(r));
  if (!ok) fs.writeFileSync(path.join(__dirname, 'last_logs_wifidatos.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); fs.writeFileSync(path.join(__dirname, 'last_logs_wifidatos.txt'), logs.join('\n')); process.exit(1); });
