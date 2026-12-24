// MULTITUD / EDC (docs/EDC_LIMITES.md cambio 9 y «Límites propuestos», 07-12): el trabajo de la app POR AVISO del escaneo y la memoria
// que crece con la gente que pasa. A (app real en jsdom) con C contactos con clave en medio de N Nexbeat desconocidos (código rotativo
// que no es de un contacto, como la gente de un EDC) que el nativo entrega en tanda cada segundo (onDevicesFound, como ScanBook.kt);
// la gente va y viene: cada segundo se van unos y llegan otros con dirección nueva (en una hora de evento, miles de direcciones).
// ANTES, por CADA aviso de un desconocido: `RidBook.refresh(contactos)` armaba la firma de TODA la libreta (filtrar + unir la clave
// pública de cada contacto: ~60 KB de texto con 600 contactos) para ver si había cambiado, y `relay.noteAnon` recorría todos los
// anónimos para limpiar los viejos. Y los mapas de la app por dirección crecían con cada dirección vista.
//  U1  trabajo por aviso: elementos unidos (Array.join de listas ≥ 50) por aviso de un desconocido ≤ 5 (antes ≈ C);
//  U2  memoria acotada: ningún mapa/conjunto de bleInterface ni de Jump (relay) pasa de 600 entradas tras ver miles de direcciones,
//      y de los desconocidos se siguen ~100 (los de mejor señal: relay.anon ≤ 150; «Límites propuestos»);
//  U3  un CONTACTO que aparece entre la multitud se reconoce igual (su código → su NEXO ID: relay lo ve cerca).
//  Dato: ms de CPU por aviso (process.cpuUsage; ruidoso con otra batería en la máquina).
// Uso: node multitudjs.js <dir_build> [--c=600] [--n=300] [--s=25] [--churn=0.15]
'use strict';
const fs = require('fs');
const path = require('path');
const nodeCrypto = require('crypto');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone } = require('./native_mock');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith('--' + k + '=')); return a ? Number(a.split('=')[1]) : d; };
const C = arg('c', 600), N = arg('n', 300), S = arg('s', 25), CHURN = arg('churn', 0.15);
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, ioDelay: 2, noTor: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
let _rnd = 777; const rnd = () => { _rnd = (_rnd * 1664525 + 1013904223) >>> 0; return _rnd / 4294967296; };
const B36 = '0123456789abcdefghijklmnopqrstuvwxyz', B32 = 'abcdefghijklmnopqrstuvwxyz234567';
const nxId = () => 'nx' + Array.from({ length: 8 }, () => B36[Math.floor(rnd() * 36)]).join('');
const tok = () => 'R' + Array.from({ length: 9 }, () => B32[Math.floor(rnd() * 32)]).join('');
let macN = 0;
const newMac = () => { macN++; return ['5E', (macN >> 16 & 255), (macN >> 8 & 255), (macN & 255), 0x33, 0x44].map((x) => (typeof x === 'number' ? x.toString(16).padStart(2, '0') : x).toUpperCase()).join(':'); };

(async () => {
  const r = { prueba: 'multitudjs', build: path.basename(buildDir), contactos: C, gente: N, segundos: S };
  const native = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts);
  const radio = new Radio(); radio.add(native);
  native.files.set('nexo_advertising_id.json', JSON.stringify({ nexoId: 'NXAAAA0001', createdAt: Date.now() - 86400000 * 30 }));
  const contacts = [];
  for (let i = 0; i < C; i++) {
    const e = nodeCrypto.createECDH('prime256v1'); e.generateKeys();
    const id = nxId();
    contacts.push({ nexoId: id, deviceUUID: id, name: 'Persona ' + i, publicKey: e.getPublicKey().toString('base64'), addedAt: Date.now() - 86400000, lastSeen: Date.now() - 3600000, lastMessageAt: Date.now() - 7200000, lastMessage: 'hola' });
  }
  native.files.set('nexo_vault_contacts.json', JSON.stringify({ contacts, savedAt: Date.now() }));
  native.load();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [A] ${l}: ` + a.map(String).join(' ').substring(0, 260))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://a.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; require('./native_mock').installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; win.NEXO_NET_RELAYS = []; win.NEXO_SPARE_RELAYS = []; win.NEXO_OWN_RELAYS = []; },
  });
  const win = dom.window;
  for (let i = 0; i < 150 && !(win.NEXO && win.NEXO.initialized && win.bleInterface); i++) await sleep(100);
  await sleep(process.env.MULTI_ANTES ? Number(process.env.MULTI_ANTES) : 4000); // F-123: MULTI_ANTES=0 = la app aún sin preparar (máquina cargada)
  const bi = win.bleInterface;
  // el código de ahora de un contacto (para U3), con la misma función de la app
  const K = contacts[17];
  let kTok = null;
  // F-123: se pedía una sola vez a los 4 s: sin la libreta creada (o a medio llenar) no había código, no se mandaba al contacto y U3 caía. Se espera a tenerlo
  for (let i = 0; i < 300 && !kTok; i++) {
    if (i) await sleep(200);
    try { await bi._ridBook.refresh(contacts, true); bi._ridBook.map.forEach((nx, t) => { if (!kTok && nx === K.nexoId) kTok = t; }); } catch (e) {}
  }
  r.U3_hay_codigo = !!kTok;
  // Array.join de la página: cuántos elementos se unen (listas ≥ 50: la firma de la libreta)
  let unidos = 0, contar = false;
  const ojoin = win.Array.prototype.join;
  win.Array.prototype.join = function () { if (contar && this.length >= 50) unidos += this.length; return ojoin.apply(this, arguments); };
  // la gente: N presentes; cada segundo se van CHURN (15 %) y llegan otros tantos con dirección y código nuevos
  let gente = Array.from({ length: N }, () => ({ mac: newMac(), tok: tok(), rssi: -50 - Math.floor(rnd() * 45) }));
  let avisos = 0, cpu = 0;
  contar = true;
  for (let s = 0; s < S; s++) {
    gente = gente.map((g) => (rnd() < CHURN ? { mac: newMac(), tok: tok(), rssi: -50 - Math.floor(rnd() * 45) } : g));
    const list = gente.map((g) => ({ deviceId: g.mac, name: '', rssi: g.rssi + Math.floor(rnd() * 6) - 3, nexoId: g.tok }));
    if (s === Math.floor(S / 2) && kTok) list.push({ deviceId: '5E:FF:FF:00:00:17', name: '', rssi: -60, nexoId: kTok });
    list.sort((a, b) => b.rssi - a.rssi);
    const c0 = process.cpuUsage();
    native.emit('onDevicesFound', { list });
    avisos += list.length;
    await sleep(1000);
    const c1 = process.cpuUsage(c0); cpu += (c1.user + c1.system) / 1000;
  }
  contar = false;
  win.Array.prototype.join = ojoin;
  r.direcciones_vistas = macN;
  r.avisos = avisos;
  r.U1_unidos_por_aviso = Math.round(unidos / Math.max(1, avisos) * 10) / 10;
  r.dato_cpu_ms_por_aviso = Math.round(cpu / Math.max(1, avisos) * 1000) / 1000;
  // U2: los mapas/conjuntos de la app que más crecen
  const tam = {};
  const mira = (o, pre) => { if (!o) return; Object.keys(o).forEach((k) => { const v = o[k]; if (v && (v instanceof win.Map || v instanceof win.Set || v instanceof Map || v instanceof Set)) tam[pre + k] = v.size; else if (Array.isArray(v) || v instanceof win.Array) tam[pre + k] = v.length; }); };
  mira(bi, 'ble.'); mira(bi.relay, 'relay.');
  r.dato_mapas_mayores = Object.fromEntries(Object.entries(tam).sort((a, b) => b[1] - a[1]).slice(0, 8));
  r.U2_mayor = Math.max(0, ...Object.values(tam));
  // U3: el contacto entre la gente, reconocido (relay lo tiene cerca con su NEXO ID)
  r.U3_contacto_reconocido = !!kTok && !!(bi.relay && bi.relay.nearby && bi.relay.nearby.has(K.nexoId));
  r.U1_ok = r.U1_unidos_por_aviso <= 5;
  r.U2_anon = bi.relay && bi.relay.anon ? bi.relay.anon.size : -1;
  r.U2_ok = r.U2_mayor <= 600 && r.U2_anon >= 0 && r.U2_anon <= 150;
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented/.test(l)).slice(0, 5);
  const fails = ['U1_ok', 'U2_ok', 'U3_contacto_reconocido'].filter((k) => r[k] !== true);
  if (r.errores.length) fails.push('errores');
  r.resultado = fails.length ? 'FALLO' : 'OK';
  if (fails.length) r.fallan = fails;
  console.log('MULTITUDJS ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_multitudjs.txt'), logs.join('\n'));
  try { win.close(); } catch (e) {}
  process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error(e); fs.writeFileSync(path.join(__dirname, 'last_logs_multitudjs.txt'), logs.join('\n')); process.exit(1); });
