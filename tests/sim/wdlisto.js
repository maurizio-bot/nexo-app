// F-30 (dueño 25-11, 22-12: «Wi-Fi Direct listo al abrir el chat cuando no hay otro camino»). App entera, dos teléfonos sin Wi-Fi local ni internet:
//  L1  A abre el chat → B deja montado su grupo (antes: nada hasta la oferta) y el archivo de A sale sin esperar el montaje;
//  L2  llega idéntico, por Wi-Fi Direct, y el grupo preparado se gasta con esa transferencia (no queda ninguno montado);
//  L3  volver a abrir el chat lo monta otra vez; cerrarlo lo baja enseguida;
//  L4  sin usarlo, se baja solo al vencer su tiempo, y A deja de darlo por listo antes;
//  L5  B con batería baja, B con el Wi-Fi normal conectado, o una build anterior: no se monta nada y el archivo va como hoy;
//  L6  con Wi-Fi local entre los dos (otro camino): no se prepara nada;
//  L8  los dos abren el chat a la vez: monta uno solo; L9 pedir y arrepentirse en bucle no monta sin límite;
//  L10 si la transferencia no llega a usar el grupo, se baja al acabar y no a los 45 s;
//  L7  el diagnóstico de B dice cuántas veces se preparó, cuántas se usó y cuánto tiempo estuvo montado.
// Uso: node wdlisto.js <build>
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
async function boot(name, address, radio, extra) {
  const o = { readsContentFallback: true, mtu: 512, pace: [15, 15], retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown', 'onBigDone'], asymmetric: true };
  Object.assign(o, { wifiDirect: true, noL2: true }, extra || {});
  const native = new NativePhone(name, address, o);
  radio.add(native); native.load();
  const vc = new VirtualConsole(); ['log', 'info', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`[${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), { url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; require('./native_mock').installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; } });
  const win = dom.window; for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100); await sleep(800);
  return { name, native, win };
}
const click = (w, el) => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
async function openChat(p) { let row; for (let i = 0; i < 300 && !row; i++) { row = p.win.document.querySelector('#main-contacts-list .ble-contact-row'); if (!row) await sleep(100); } click(p.win, row); await sleep(300); }
async function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function sendFile(p, name, type, bytes) {
  click(p.win, p.win.document.querySelector('.attach-menu-item[data-type="file"]')); await sleep(100);
  const fin = Array.from(p.win.document.querySelectorAll('input[type=file]')).pop();
  Object.defineProperty(fin, 'files', { value: [new p.win.File([bytes], name, { type })] }); fin.dispatchEvent(new p.win.Event('change'));
}
const rnd = (n, s) => { const b = Buffer.alloc(n); for (let i = 0; i < n; i++) b[i] = (i * 7919 + s) & 255; return b; };
const wait = async (c, s) => { for (let i = 0; i < s * 5 && !c(); i++) await sleep(200); return !!c(); };

process.on('SIGTERM', () => { fs.writeFileSync(path.join(__dirname, 'last_logs_wdlisto.txt'), logs.join('\n')); process.exit(2); });
const paso = (t) => fs.appendFileSync(path.join(__dirname, 'last_logs_wdlisto_paso.txt'), Math.round(process.uptime()) + ' s ' + t + '\n');
let vivos = [];
const cerrarChat = (p) => p.win.dispatchEvent(new p.win.CustomEvent('nexo:ble:closeChat', { detail: {} }));
async function pareja(pA, pB) {
  vivos.forEach((p) => { try { p.native.offline = true; p.win.close(); } catch (e) {} });
  const radio = new Radio(); logs.length = 0;
  const [A, B] = await Promise.all([boot('A', 'AA:AA:AA:AA:AA:01', radio, pA), boot('B', 'BB:BB:BB:BB:BB:02', radio, pB)]);
  A.win.bleInterface.togglePanel(); let add = null;
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = A.win.document.querySelector('#ble-new-device > div button'); if (!add && !A.win.bleInterface.isScanning) click(A.win, A.win.document.getElementById('ble-scan-btn')); }
  paso('empareja ' + !!add); click(A.win, add); await sleep(1500);
  if (A.win.document.getElementById('ble-panel').classList.contains('active')) A.win.bleInterface.togglePanel();
  const nxA = A.win.bleInterface.localNexoId.toLowerCase(), nxB = B.win.bleInterface.localNexoId.toLowerCase();
  // los dos se conocen (contacto con clave) y B sabe que A tiene Wi-Fi Direct
  await openChat(A); await sendText(A, 'hola'); await wait(() => B.win.document.querySelector('#main-contacts-list .ble-contact-row'), 20); cerrarChat(A);
  await wait(() => A.win.bleInterface.wifiDirect.peers.has(nxB) && B.win.bleInterface.wifiDirect.peers.has(nxA) && !!B.win.bleInterface._contactKey(nxA) && !!A.win.bleInterface._bleReadyFor(nxB), 60);
  paso('pareja lista: wdA ' + A.win.bleInterface.wifiDirect.peers.has(nxB) + ' wdB ' + B.win.bleInterface.wifiDirect.peers.has(nxA) + ' clave ' + !!B.win.bleInterface._contactKey(nxA) + ' bt ' + !!A.win.bleInterface._bleReadyFor(nxB));
  vivos = [A, B]; await sleep(3000);
  return { radio, A, B, nxA, nxB };
}
const montados = (x) => (x.radio.wdGroups ? Array.from(x.radio.wdGroups.values()).filter((g) => g.host === x.B.native).length : 0);
const espera = () => { const l = logs.filter((q) => /fases: grupo del otro/.test(q)).pop(); const m = l && /grupo del otro ([\d.]+) s/.exec(l); return m ? Number(m[1]) : null; };
const fotoWd = async (x, name, k) => {
  const antes = x.A.native.stats.wdBytes || 0; logs.length = 0;
  const dato = rnd(400000, k), b64 = dato.toString('base64');
  await sendFile(x.A, name, 'application/octet-stream', dato);
  const esta = async () => (await x.B.win.vaultLoadMessages(x.nxA)).some((m) => m.attachmentPayload === b64 || (m.attachmentRef && x.B.native.files.get(m.attachmentRef) === b64));
  let llego = false; for (let i = 0; i < 120 && !llego; i++) { llego = await esta(); if (!llego) await sleep(500); }
  await wait(() => (x.A.native.stats.wdBytes || 0) > antes, 5);
  return { llego, porWd: (x.A.native.stats.wdBytes || 0) > antes, grupo_s: espera() };
};
(async () => {
  const r = { prueba: 'wdlisto' }, mal = [];
  const ok = (k, v, info) => { r[k] = v === true ? true : (info === undefined ? v : info); if (v !== true) mal.push(k); paso(k + ' ' + (v === true)); };
  let x = await pareja({}, {});
  const wdA = () => x.A.win.bleInterface.wifiDirect;
  await openChat(x.A);
  ok('L1_B_monta_al_abrir_el_chat', await wait(() => montados(x) === 1, 8));
  ok('L1_A_lo_sabe', await wait(() => wdA()._isWdReady(x.nxB), 4));
  const f1 = await fotoWd(x, 'uno.bin', 13); r.f1 = f1;
  ok('L1_sin_esperar_el_montaje', f1.grupo_s !== null && f1.grupo_s < 1);
  ok('L2_llega_por_wifi_direct', f1.llego && f1.porWd);
  await sleep(1500);
  ok('L2_se_gasta_con_uno', montados(x) === 0 && !wdA()._isWdReady(x.nxB));
  cerrarChat(x.A); await sleep(500); await openChat(x.A);
  ok('L3_otra_vez_al_reabrir', await wait(() => montados(x) === 1 && wdA()._isWdReady(x.nxB), 14));
  cerrarChat(x.A);
  ok('L3_cerrar_lo_baja', await wait(() => montados(x) === 0, 5));
  ok('L3_A_ya_no_lo_da_por_listo', !wdA()._isWdReady(x.nxB));
  x.B.win.NEXO_WD_LISTO_MS = 6000; await openChat(x.A);
  ok('L4_montado_antes_de_vencer', await wait(() => montados(x) === 1 && wdA()._isWdReady(x.nxB), 14));
  let listoSinGrupo = false; const t4 = Date.now();
  while (Date.now() - t4 < 9000) { if (montados(x) === 0 && wdA()._isWdReady(x.nxB)) listoSinGrupo = true; await sleep(50); }
  ok('L4_se_baja_solo', montados(x) === 0);
  ok('L4_A_nunca_lo_cree_listo_sin_grupo', !listoSinGrupo);
  const f4 = await fotoWd(x, 'cuatro.bin', 17); r.f4 = f4;
  ok('L4_despues_va_como_hoy', f4.llego && f4.porWd);
  r.medidas_B = (x.B.win.NEXO_speedLines ? x.B.win.NEXO_speedLines() : []).filter((l) => /preparado al abrir/.test(l)).join(' ');
  ok('L7_medidas_en_B', /preparado al abrir el chat: 3 veces, usado 1, /.test(r.medidas_B));
  cerrarChat(x.A);
  for (const [k, pB] of [['bateria_baja', { battery: { level: 12, charging: false, powerSave: false } }], ['wifi_normal', { wdAp: 5180 }], ['build_anterior', { sinPreparar: true }]]) {
    x = await pareja({}, pB); await openChat(x.A); await sleep(4000);
    ok('L5_' + k + '_no_monta', montados(x) === 0 && !wdA()._isWdReady(x.nxB));
    const f = await fotoWd(x, k + '.bin', 19); r['f_' + k] = f;
    ok('L5_' + k + '_como_hoy', f.llego && f.porWd);
  }
  x = await pareja({}, {});
  await Promise.all([openChat(x.A), openChat(x.B)]);
  await wait(() => (x.radio.wdGroups || new Map()).size > 0, 8); await sleep(3000);
  ok('L8_a_la_vez_monta_uno', x.radio.wdGroups.size === 1, x.radio.wdGroups.size);
  cerrarChat(x.A); cerrarChat(x.B); await wait(() => x.radio.wdGroups.size === 0, 5); await sleep(6000);
  const pides = () => x.B.native.calls.filter((c) => c.name === 'wifiDirectPrepare' && !c.args.off).length, p0 = pides(), devB = x.A.win.bleInterface._bleReadyFor(x.nxB);
  for (let i = 0; i < 14; i++) { await wdA()._ctl(devB, { type: 'ws', on: 1, pr: 1 }); await sleep(150); await wdA()._ctl(devB, { type: 'ws', on: 1, pr: 0 }); await sleep(1700); }
  r.L9_pedidos = pides() - p0; ok('L9_con_tope', r.L9_pedidos > 0 && r.L9_pedidos <= 8, r.L9_pedidos);
  x = await pareja({}, {}); await openChat(x.A);
  ok('L10_montado', await wait(() => montados(x) === 1 && wdA()._isWdReady(x.nxB), 8));
  // F-38 (dueño 27-12): en una llamada la radio de Wi-Fi Direct se apaga y no se vuelve a montar con el chat abierto; al colgar, como siempre
  const cA = x.A.win.bleInterface.calls; await cA.start(x.nxB);
  ok('L11_suena', await wait(() => !!x.B.win.bleInterface.calls.call, 10));
  ok('L11_en_llamada_se_apaga', await wait(() => montados(x) === 0 && !wdA()._isWdReady(x.nxB), 3));
  await sleep(8500); x.A.win.bleInterface.wifiDirect.listo.pedir(x.nxB); await wdA()._ctl(x.A.win.bleInterface._bleReadyFor(x.nxB), { type: 'ws', on: 1, pr: 1 }); await sleep(1500);
  ok('L11_no_se_monta_hablando', montados(x) === 0);
  cA.hangup(); await wait(() => !x.B.win.bleInterface.calls.call, 10); cerrarChat(x.A); await sleep(8500); await openChat(x.A);
  ok('L11_tras_colgar_vuelve', await wait(() => montados(x) === 1 && wdA()._isWdReady(x.nxB), 14));
  x.B.native.opts.wdBusy = true;
  await sendFile(x.A, 'diez.bin', 'application/octet-stream', rnd(150000, 23));
  ok('L10_sin_usarse_se_baja', await wait(() => montados(x) === 0, 8));
  x = await pareja({ wifi: 'casa' }, { wifi: 'casa' });
  await wait(() => x.A.win.bleInterface.lan && x.A.win.bleInterface.lan.canReach(x.nxB), 40);
  r.lan = !!x.A.win.bleInterface.lan.canReach(x.nxB); await openChat(x.A); await sleep(4000);
  ok('L6_con_wifi_local_no_prepara', r.lan && montados(x) === 0);
  r.fallos = mal; r.resultado = mal.length ? 'FALLO' : 'OK';
  console.log('WDLISTO ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_wdlisto.txt'), logs.join('\n'));
  process.exit(mal.length ? 1 : 0);
})().catch((e) => { console.error(e); fs.writeFileSync(path.join(__dirname, 'last_logs_wdlisto.txt'), logs.join('\n')); process.exit(1); });
