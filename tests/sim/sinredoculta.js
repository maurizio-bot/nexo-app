// F-BTSINRED-c (dueño 21-12, vía coordinación): sin internet y sin nada pendiente, con la app OCULTA (página congelada) o CERRADA el
// teléfono también busca por Bluetooth a sus contactos y se conecta al encontrarlos. Dos parejas a la vez, cada una en su aire: A (oculta)
// con B; C (cerrada) con D. B y D tienen red: no buscan; quien encuentra es A o C. Calendario del nativo a escala 0,01.
// O1: oculta/cerrada, con red y el otro lejos: 0 búsquedas.
// O2: se va la red: empieza a buscar y sigue seguido (30 s × 10: 5–7 búsquedas en «3 min»).
// O3: pasados los «30 min» sigue, una cada 5 min (2–3 en «12 min»).
// O4: el otro vuelve a estar cerca: enlace abierto sin tocar el teléfono y sin nada que enviar; con enlace deja de buscar.
// O5: el otro se aleja y vuelve la red: deja de buscar.
// O6: Wi-Fi conectado sin salida = sin red también aquí (lo decide el nativo).
// O7: los bloqueados y los borrados no se buscan.
// Imprime también las búsquedas de la primera hora y de la siguiente (gasto de batería).
// Uso: node sinredoculta.js <build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const K = 0.01, MIN = 60000 * K;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('404 ' + u)); } }
const logs = [];
async function boot(name, address, radio) {
  const reles = [];
  const native = new NativePhone(name, address, { readsContentFallback: true, mtu: 247, pace: [15, 15], retain: ['onPayloadReceived'], noTor: true, wifi: 'wifi-' + name, outDialScale: K, outboxTickMs: 100, closeOnNoService: true });
  radio.add(native); native.load();
  let vis = 'visible';
  const vc = new VirtualConsole();
  ['log', 'info', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 300))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      Object.defineProperty(win.document, 'visibilityState', { configurable: true, get: () => vis });
      Object.defineProperty(win.document, 'hidden', { configurable: true, get: () => vis === 'hidden' });
      win.NEXO_NET_RELAYS = reles; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
      win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {};
    },
  });
  const win = dom.window;
  await hasta(() => win.NEXO && win.NEXO.initialized && win.bleInterface && win.bleInterface.localNexoId, 30000);
  return { name, native, win, bi: win.bleInterface, ocultar() { vis = 'hidden'; win.document.dispatchEvent(new win.Event('visibilitychange')); native.setAppActive(false); } };
}
// Espera al HECHO; true si ocurrió antes de `max` ms
async function hasta(cond, max) { const t = Date.now(); for (;;) { let v = false; try { v = await cond(); } catch (e) {} if (v) return true; if (Date.now() - t > max) return false; await sleep(20); } }
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
const vueltas = (p) => p.native.stats.outboxVueltas || 0; // búsquedas que pide el nativo con la app oculta o cerrada
const norm = (a) => String(a || '').replace(/[^0-9a-f]/gi, '').toLowerCase();
const enlace = (p, q) => p.native.clients.has(norm(q.native.address)) || p.native.serverConnected.has(norm(q.native.initAddress)); // en el nativo: la página no corre

async function pareja(A, B, radio, cerrada) {
  const nxA = A.bi.localNexoId.toLowerCase(), nxB = B.bi.localNexoId.toLowerCase(), r = {};
  // A agrega a B por la pantalla de agregar y le escribe (camino real); se espera a que no quede nada pendiente
  A.bi.togglePanel();
  await hasta(() => { if (!A.bi.foundDevices.has(nxB) && !A.bi.isScanning) click(A.win, A.win.document.getElementById('ble-scan-btn')); return A.bi.foundDevices.has(nxB); }, 40000);
  A.bi._addNewDevice(nxB);
  await hasta(() => A.win.document.querySelector('#main-contacts-list .ble-contact-row'), 30000);
  if (A.win.document.getElementById('ble-panel') && A.win.document.getElementById('ble-panel').classList.contains('active')) A.bi.togglePanel();
  click(A.win, A.win.document.querySelector('#main-contacts-list .ble-contact-row'));
  await hasta(() => A.win.document.getElementById('message-input'), 10000);
  const inp = A.win.document.getElementById('message-input'); inp.value = 'hola'; inp.dispatchEvent(new A.win.Event('input', { bubbles: true })); click(A.win, A.win.document.getElementById('send-btn'));
  r.S0_contactos = await hasta(() => B.bi.getBLEContacts().length === 1 && A.bi.getBLEContacts().length === 1, 30000);
  r.S0_entregado = await hasta(async () => (await A.win.vaultLoadMessages(nxB)).some((m) => m._own && m.content === 'hola' && (m.status === 'delivered' || m.status === 'read')) && (await A.bi._pendingAgeOf(nxB)) < 0 && (await B.bi._pendingAgeOf(nxA)) < 0, 30000);

  // O1: con red, A guarda el teléfono (o cierra la app) y B se aleja
  A.ocultar(); await sleep(1500);
  if (cerrada) { A.win.close(); A.native.destroyActivity(); } else A.native.setFrozen(true);
  radio.block(A.native, B.native);
  r.O1_enlace_perdido = await hasta(() => !enlace(A, B), 60000);
  r.O1_bandeja_vacia = !((A.native.outbox || {}).items || []).length;
  let s = vueltas(A); await sleep(10 * MIN);
  r.O1_con_red = vueltas(A) - s;

  // O2: se va la red
  s = vueltas(A); A.native.setNetwork('none');
  const t2 = Date.now();
  // F-93: el nativo mira su bandeja cada 100 ms (escala 0,01): empieza enseguida. 3 s es holgura de máquina cargada, no el hecho
  r.O2_empieza = await hasta(() => vueltas(A) > s, 3000);
  const t0 = Date.now(), ini = vueltas(A) - 1, en = async (min) => { await sleep(Math.max(0, t0 + min * MIN - Date.now())); return vueltas(A) - ini; };
  r.O2_empieza_a_los_ms = t0 - t2;
  r.O2_en_3min = await en(2.9);
  // O3
  const v35 = await en(35); r.O3_en_12min_tras_35min = (await en(47)) - v35;
  const v60 = await en(60); r.vueltas_1a_hora = v60; r.vueltas_2a_hora = (await en(120)) - v60;

  // O4: B vuelve a estar cerca
  radio.unblock(A.native, B.native);
  r.O4_conectan_solos = await hasta(() => enlace(A, B) && enlace(B, A), 30000);
  await sleep(1500); s = vueltas(A); await sleep(12 * MIN);
  r.O4_enlazados_no_buscan = vueltas(A) - s; r.O4_siguen_enlazados = enlace(A, B);

  // O5: B se aleja (vuelve a buscar) y vuelve la red (deja)
  s = vueltas(A); radio.block(A.native, B.native);
  r.O5_enlace_perdido = await hasta(() => !enlace(A, B), 60000);
  r.O5_busca_otra_vez = await hasta(() => vueltas(A) > s, 6 * MIN + 3000);
  A.native.setNetwork('wifi', 'casa'); await sleep(1500);
  s = vueltas(A); await sleep(12 * MIN);
  r.O5_con_red = vueltas(A) - s;

  // O6: el Wi-Fi se queda sin salida (el tipo de red no cambia)
  s = vueltas(A); const t6 = Date.now(); A.native.sinSalida(true);
  r.O6_sin_salida_busca = await hasta(() => vueltas(A) > s, 30000);
  r.O6_no_antes_de_12s = Date.now() - t6 >= 12000;
  r.ok = r.S0_contactos && r.S0_entregado && r.O1_enlace_perdido && r.O1_bandeja_vacia && r.O1_con_red === 0 && r.O2_empieza && r.O2_en_3min >= 5 && r.O2_en_3min <= 7 &&
    r.O3_en_12min_tras_35min >= 2 && r.O3_en_12min_tras_35min <= 3 && r.vueltas_1a_hora <= 24 && r.vueltas_2a_hora >= 9 && r.vueltas_2a_hora <= 13 && r.O4_conectan_solos && r.O4_enlazados_no_buscan === 0 && r.O4_siguen_enlazados &&
    r.O5_enlace_perdido && r.O5_busca_otra_vez && r.O5_con_red === 0 && r.O6_sin_salida_busca && r.O6_no_antes_de_12s;
  if (cerrada) return r;

  // O7: lo que B da a su teléfono al ocultarse: A; bloqueado, ya no; y sin contactos en una sesión nueva, la lista vacía (no la de antes)
  const near = () => ((B.native.outbox || {}).near || []).join(',');
  B.ocultar(); r.O7_contacto = await hasta(() => near() === nxA, 5000);
  B.win.__nexoBlock.set(nxA, true); B.ocultar(); r.O7_bloqueado_no = await hasta(() => near() === '', 5000);
  B.win.__nexoBlock.set(nxA, false); B.ocultar(); await hasta(() => near() === nxA, 5000);
  B.bi._outboxNearSig = undefined; B.bi.removeContact(nxA, 'prueba'); B.ocultar(); r.O7_borrado_no = await hasta(() => near() === '', 5000);
  r.ok = r.ok && r.O7_contacto && r.O7_bloqueado_no && r.O7_borrado_no;
  return r;
}

(async () => {
  const r1 = new Radio(), r2 = new Radio();
  const [A, B, C, D] = await Promise.all([boot('A', 'AA:AA:AA:AA:AA:01', r1), boot('B', 'BB:BB:BB:BB:BB:02', r1), boot('C', 'CC:CC:CC:CC:CC:03', r2), boot('D', 'DD:DD:DD:DD:DD:04', r2)]);
  const [oculta, cerrada] = await Promise.all([pareja(A, B, r1, false), pareja(C, D, r2, true)]);
  const ok = oculta.ok && cerrada.ok;
  const r = { prueba: 'sinredoculta', build: path.basename(buildDir), oculta, cerrada, resultado: ok ? 'OK' : 'FALLO' };
  console.log('SINREDOCULTA ' + JSON.stringify(r));
  if (!ok) fs.writeFileSync(path.join(__dirname, 'last_logs_sinredoculta.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); fs.writeFileSync(path.join(__dirname, 'last_logs_sinredoculta.txt'), logs.join('\n')); process.exit(1); });
