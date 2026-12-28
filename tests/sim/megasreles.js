// F-226 (dueño 27-12: 161 MB de datos móviles en un día y el 70 % «resto»): el resumen dice los MEGAS por causa con datos móviles.
//  M1  NetLink de verdad con 2 relés que piden identificarse: lo que baja de ellos se reparte en identificaciones, la copia del otro relé y lo
//      atrasado que se vuelve a bajar al reconectar (y nada de eso si no lo hay);
//  M2  junto a lo del teléfono, los archivos y la actualización (una vez, y aparte lo de las descargas que se cortaron: F-239), y el resto hasta el total de Android; por Wi-Fi no sale;
//  M3  lo que se manda solo lleva los megas de lo técnico, y lo que hace la persona (archivos y llamadas) en una sola parte.
// Uso: node megasreles.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod'); const { NostrRelay } = require('./nostr_relay');
const sleep = (ms) => new Promise((z) => setTimeout(z, ms)), hasta = async (f, ms) => { const t = performance.now(); while (performance.now() - t < ms) { if (f()) return true; await sleep(30); } return false; };
(async () => {
  const r = { prueba: 'megasreles' }, olog = console.log, ls = new Map(), MB = 1048576; console.log = console.warn = () => {};
  global.localStorage = { getItem: (k) => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => ls.set(k, String(v)), removeItem: (k) => ls.delete(k) };
  const relays = [0, 1].map(() => new NostrRelay({ authRequired: true })), U = []; for (const x of relays) U.push(await x.start());
  let power = { level: 80, charging: false, rx: 0, tx: 0, prx: 0, ptx: 0, net: 'datos móviles' }, red = {}, real = 1e6;
  global.window = { localStorage: global.localStorage, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; }, NEXO_NET_RELAYS: U, NEXO_SPARE_RELAYS: [], bleInterface: { net: { wifi: false, _metered: true } },
    Capacitor: { Plugins: { NexoBLE: { getPowerStatus: async () => Object.assign({}, power, { med: { ini: 0, real: (real += 60000), cpu: 0, hilos: {}, red } }) } } } };
  const { NetLink } = await importSrc('net/net_link.js'), D = await importSrc('core/diag/uso_datos.js'), { sinUso } = await importSrc('core/diag/sin_uso.js'); await importSrc('ui/usage_power.js');
  const P = global.window.__nexoPower, linea = () => P.lines().find((x) => /^datos móviles por causa/.test(x)) || '';
  const A = 'nxa0000001', B = 'nxb0000002', kraw = crypto.getRandomValues(new Uint8Array(32)), par = { pub: 'clave', kraw, aes: await crypto.subtle.importKey('raw', kraw, 'AES-GCM', false, ['encrypt', 'decrypt']) }, llegan = [];
  const app = (yo, otro) => { const n = new NetLink({ localNexoId: yo, getBLEContacts: () => [{ nexoId: otro, nt: 1, publicKey: 'clave', lastSeen: Date.now() }], _onNetPayload: (nx, p) => llegan.push(yo + p) }); n._saveState = () => {}; n._hello = n._helloAll = () => {}; n._presPublish = () => Promise.resolve(false); n.pairs.set(otro, par); return n; };
  await P.sample(); const a = app(A, B); await a.tick(); const vivo = () => a.openRelayUrls().length === 2 && U.every((u) => { const x = a.relays.get(u); return x.sub && x.liveSub === x.sub; });
  // Quieto: los dos en vivo y sin peticiones nuevas en 1,5 s (al acabar de identificarse vuelve a pedir)
  const quieto = () => { let k = '', t = performance.now(); return hasta(() => { const s = U.map((u) => (a.relays.get(u) || {}).sub).join(); if (!vivo() || s !== k) { k = s; t = performance.now(); } return performance.now() - t > 1500; }, 20000); };
  r.abre = await quieto(); power = Object.assign({}, power, { rx: MB }); await P.sample(); r.solo_abrir = linea();
  // Quien escribe, sin escuchar: lo suyo, solo en la cuenta de A al llegar (la de él se quita)
  const { redToma } = await importSrc('core/diag/uso_red.js'), b = app(B, A); b._refreshTags = async () => false; b.inTags = new Map(); b.reqTags = new Map(); U.forEach((u) => b._connect(u)); await hasta(() => b.openRelayUrls().length === 2, 5000);
  const mandaTodo = async (n) => { for (let i = 0; i < n; i++) await b.send(A, 'x'.repeat(20000) + i + '-' + llegan.length, { solo: true, noWake: true }).catch(() => {}); };
  await mandaTodo(1); await hasta(() => llegan.length >= 1, 10000); await quieto(); // el primero trae dónde publica: cambia lo que se pide a cada relé
  redToma(); const d0 = a._rx.all.dup; await mandaTodo(3); r.llegan = await hasta(() => llegan.length >= 4, 10000); await hasta(() => a._rx.all.dup >= d0 + 3, 10000); const c1 = redToma();
  a.relays.forEach((x) => { const w = x.ws; if (w) w.close(); }); await hasta(() => a.openRelayUrls().length === 0, 3000); a.relays.forEach((x) => { x.retryAt = 0; x._sidelined = false; }); await a.tick(); await quieto(); await hasta(() => a._rx.all.dup >= d0 + 9, 8000); const c2 = redToma();
  r.cuentas = { c1, c2 };
  r.M1 = r.abre && r.llegan && /relés de la app \d+ KB \(identificaciones \d+ KB\)/.test(r.solo_abrir) && !!c1.rele_app_cop && c1.rele_app_cop[1] >= 60000 && !c1.rele_app_rep && !!c2.rele_app_rep && c2.rele_app_rep[1] >= 100000 && !c2.rele_app_cop && llegan.length === 4;
  // M2: lo del teléfono (CuentaRed.kt), un archivo por el buzón y una actualización
  red = { rele: [100, 2 * MB, 9000, 38 * MB], rele_id: [900, MB, 0, 0], rele_cop: [0, 0, 3000, 12 * MB], rele_rep: [0, 0, 4000, 20 * MB], rele_buz: [50, MB, 0, 0], app: [0, 0, 45000, 60 * MB], tor_red: [0, MB, 2000, 2 * MB] };
  const { redRele } = await importSrc('core/diag/uso_red.js'); for (let i = 0; i < 100; i++) redRele({}, JSON.stringify(['EVENT', { kind: 1064, content: 'y'.repeat(52400) }]), true);
  D.usoBajaEmpieza(9999); D.usoBajaAcaba(9999, 41 * MB); power = Object.assign({}, power, { rx: 121 * MB, prx: 80000, ptx: 20000 }); await P.sample(); const l = r.linea = linea();
  r.M2 = /^datos móviles por causa: actualizaciones 60 MB \(descargas cortadas o repetidas 19 MB\) · relés del nativo 40 MB \(identificaciones 1 MB, copias de otro relé 12 MB, atrasado repetido 20 MB, archivos 1 MB\) · buzón de archivos 5 MB · relés de la app \d+ KB \([^·]*\) · resto 1[56]([,.]\d)? MB \(cabeceras de red, al menos 5 MB; Tor en total 3 MB, parte ya contada arriba\)$/.test(l);
  power = Object.assign({}, power, { net: 'Wi-Fi' }); await P.sample(); red = Object.assign({}, red, { rele: [100, 3 * MB, 9000, 60 * MB] }); power = Object.assign({}, power, { rx: 170 * MB }); await P.sample(); r.M2w = linea() === l;
  const s = r.manda = sinUso(l); r.M3 = /actualizaciones 60 MB \(descargas cortadas o repetidas 19 MB\) · relés del nativo 40 MB \(identificaciones 1 MB, copias de otro relé 12 MB, atrasado repetido 20 MB\)/.test(s) && / · archivos y llamadas 5 MB · resto /.test(s) && !/buzón/.test(s);
  const ok = r.M1 && r.M2 && r.M2w && r.M3; r.resultado = ok ? 'OK' : 'FALLO'; olog('MEGASRELES ' + JSON.stringify(r)); process.exit(ok ? 0 : 1);
})().catch((e) => { process.stdout.write('MEGASRELES ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack).slice(0, 600) }) + '\n'); process.exit(1); });
