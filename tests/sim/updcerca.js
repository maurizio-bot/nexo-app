// F-109, parte 3: actualizar Nexbeat desde el teléfono de un contacto cercano, sin internet. A lleva la 4000 y B la 3900, contactos, en el mismo
// Wi-Fi y sin internet. Todo por el camino real: el botón de Ajustes de B, la hoja que sale en A y el botón «Instalar».
//  K1 B busca, ve la versión de A, la pide; A dice que sí; llega entera y queda «Instalar»; nada en los chats y A borra su copia cifrada.
//  K2 A dice que no: no sale nada. K3 A no contesta: se cancela sola y A queda libre.
//  K4 «gr» de un id de actualización sin permiso: A no manda nada. K5 A ofrece una que B no pidió: B no abre canal.
//  K6 la pregunta sin cifrar no se contesta ni saca la hoja (cifrada, sí). K7 contacto con la clave sin comprobar: ni aparece ni se le contesta.
//  K8 se corta a la mitad (B sin Wi-Fi ni Bluetooth): al volver la pide otra vez sola, sigue desde lo que tenía y llega entera.
//  K9 el nativo dice que el archivo no vale: aviso y nada que instalar. K10 versión de tienda, en un lado y en el otro: ni sección ni respuesta.
// El nativo (updCerca) va simulado aquí con las mismas reglas que UpdPedidos/UpdCaja, probadas en tests/kotlin.
// Uso: node updcerca.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const updNativo = require('./updcerca_nativo');

const buildDir = path.resolve(process.argv[2]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hasta = async (f, s) => { for (let i = 0; i < s * 10; i++) { if (f()) return true; await sleep(100); } return !!f(); };
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [], MB = 1048576;
const click = (w, el) => { if (!el) return false; el.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); return true; };

async function boot(name, address, radio, version) {
  const native = new NativePhone(name, address, { readsContentFallback: true, mtu: 512, pace: [15, 15], retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown', 'onBigDone'], asymmetric: true, wifi: 'casa', noTor: true });
  radio.add(native); native.load();
  const vc = new VirtualConsole(); ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(new Date().toISOString().slice(14, 23) + ` [${name}] ${l}: ` + a.map(String).join(' ').slice(0, 250))));
  const html = fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8').replace(/__NEXO_BUILD__/g, String(version));
  const pl = native.plugin(), upd = updNativo(native, pl, version);
  const dom = new JSDOM(html, { url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.NEXO_UPDATER = false; win.NEXO_NET_RELAYS = []; win.Capacitor = { Plugins: { NexoBLE: pl } }; win.HTMLElement.prototype.scrollTo = function () {}; } });
  const win = dom.window; await hasta(() => win.NEXO && win.NEXO.initialized, 20); await sleep(800);
  return { name, native, win, upd, id: () => win.bleInterface.localNexoId.toLowerCase() };
}

(async () => {
  const r = {}, radio = new Radio();
  const [A, B] = await Promise.all([boot('A', 'AA:AA:AA:AA:AA:01', radio, 4000), boot('B', 'BB:BB:BB:BB:BB:02', radio, 3900)]);
  A.win.bleInterface.togglePanel(); let add = null;
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = A.win.document.querySelector('#ble-new-device > div button'); if (!add && !A.win.bleInterface.isScanning) click(A.win, A.win.document.getElementById('ble-scan-btn')); }
  click(A.win, add); await sleep(1500); if (A.win.document.getElementById('ble-panel').classList.contains('active')) A.win.bleInterface.togglePanel();
  const bfA = A.win.bleInterface.bigFiles, bfB = B.win.bleInterface.bigFiles;
  const cerca = () => bfA.route(B.id()) === 'lan' && bfB.route(A.id()) === 'lan';
  r.preparado = await hasta(cerca, 60);
  const fiarse = (p, o) => { const c = p.win.vaultLoadContacts().find((x) => (x.nexoId || '').toLowerCase() === o.id()); return !!(c && c.publicKey && !c.pkHearsay && !c.pkNoSig); };
  r.claves = await hasta(() => fiarse(A, B) && fiarse(B, A), 30);

  const ajustes = async (p) => { const v = p.win.document.getElementById('nexo-settings-sheet'); if (v) v.remove(); p.win.dispatchEvent(new p.win.CustomEvent('nexo:ui:settings')); await sleep(200); };
  const lista = () => (B.win.document.getElementById('nexo-updcerca-lista') || {}).textContent || '';
  const boton = (txt) => Array.from(B.win.document.querySelectorAll('#nexo-updcerca-lista button')).find((b) => b.textContent === txt);
  const hoja = () => A.win.document.getElementById('nexo-updcerca-dar');
  const toast = (p, re) => vistos[p.name].some((x) => re.test(x));
  const vistos = { A: [], B: [] };
  [A, B].forEach((p) => new p.win.MutationObserver((l) => l.forEach((m) => m.addedNodes.forEach((n) => vistos[p.name].push(n.textContent || '')))).observe(p.win.document.body, { childList: true, subtree: true }));
  const limpia = () => { vistos.A.length = 0; vistos.B.length = 0; };
  const envios = () => A.native.calls.filter((c) => c.name === 'bigSendLan' || c.name === 'bigSendL2').length;
  const busca = async () => { await sleep(5200); await ajustes(B); click(B.win, B.win.document.getElementById('nexo-updcerca-busca')); return hasta(() => !!boton('Pedírsela'), 15); }; // 5 s: a la misma persona no se le contesta más seguido
  const pide = async () => { if (!(await busca())) return false; const l = lista(); click(B.win, boton('Pedírsela')); r.lista = r.lista || l; return hasta(() => !!hoja(), 20); };

  // K1
  A.upd.apk = updNativo.apk(4000, 12 * MB);
  await ajustes(B); r.k1_boton = !!B.win.document.getElementById('nexo-updcerca-busca');
  if (!r.k1_boton) { r.resultado = 'FALLO'; console.log('UPDCERCA ' + JSON.stringify(r)); process.exit(0); }
  r.k1_pregunta_sale = await pide(); r.k1_hoja = hoja() ? hoja().textContent : '';
  r.k1_nada_antes_del_si = envios() === 0 && !A.native.calls.some((c) => c.name === 'updCerca' && c.args.mode === 'preparar');
  click(A.win, hoja() && hoja().querySelector('.updc-si'));
  r.k1_lista_para_instalar = await hasta(() => !!boton('Instalar'), 60);
  r.k1_entera = B.upd.lista && B.upd.lista.sha === updNativo.sha(A.upd.apk) && /4000/.test(lista());
  click(B.win, boton('Instalar')); r.k1_instala = await hasta(() => B.upd.instaladas === 1, 5);
  r.k1_A_sin_copia = await hasta(() => !Array.from(A.native.big || []).some(([k]) => /^upd-/.test(k)), 10);
  const chat = async (p, o) => (await p.win.vaultLoadMessages(o.id())).filter((m) => /upd-|nexo_act|"uc"/.test(JSON.stringify(m)));
  await sleep(1500); r.k1_en_chats = (await chat(A, B)).length + (await chat(B, A)).length;
  r.k1_a_la_vista = [A, B].some((p) => /nexo_act|upd-/.test(p.win.document.body.textContent));

  // K2
  B.upd.borraLista(); limpia(); let e0 = envios();
  r.k2_pregunta = await pide(); click(A.win, hoja() && hoja().querySelector('.updc-no'));
  r.k2_no = await hasta(() => toast(B, /No la pasó esta vez/), 15) && envios() === e0 && !hoja() && !B.upd.lista;

  // K3
  limpia(); A.win.NEXO_UPDC_MS = { pregunta: 1500 };
  r.k3_pregunta = await pide(); r.k3_se_cancela = await hasta(() => !hoja(), 15) && await hasta(() => toast(B, /No la pasó esta vez/), 15) && envios() === e0;
  A.win.NEXO_UPDC_MS = null;

  // K4: A tiene preparada una para otro; B pide su archivo sin permiso
  const enc = updNativo.apk(4000, MB); A.native.big = A.native.big || new Map(); A.native.big.set('upd-ajena', { key: 'a'.repeat(64), parts: [enc], done: true });
  await B.win.bleInterface._sendMessageNative('lan:' + A.id(), JSON.stringify({ v: 1, type: 'gr', id: 'upd-ajena', from: B.id() }), null);
  r.k4_llega = await hasta(() => logs.some((l) => /\[A\].*upd-ajena.*sin permiso/.test(l)), 10); await sleep(1000);
  r.k4_no_sale = envios() === e0; A.native.big.delete('upd-ajena');

  // K5: A la ofrece sin que B la pida
  const s0 = B.native.calls.filter((c) => /^bigServe/.test(c.name)).length;
  await A.win.bleInterface._sendMessageNative('lan:' + B.id(), JSON.stringify({ v: 1, type: 'gq', id: 'upd-regalo', size: MB, via: 'lan', from: A.id() }), null);
  r.k5_llega = await hasta(() => logs.some((l) => /\[B\].*que no pedí: rechazada/.test(l)), 10); await sleep(1000);
  r.k5_sin_canal = B.native.calls.filter((c) => /^bigServe/.test(c.name)).length === s0 && !bfB.st['upd-regalo'];

  // K6: la misma pregunta, sin cifrar
  const pasos = () => A.native.calls.filter((c) => c.name === 'updCerca').length; let p0 = pasos();
  const falsa = (o, n) => JSON.stringify({ v: 1, type: 'chat', from: B.id(), msgId: 'uclaro' + n, ts: Date.now(), payload: { text: JSON.stringify(Object.assign({ type: 'nexo_act', act: 'uc' }, o)), e2e: true, senderNexoId: B.id(), senderName: 'B' } });
  await sleep(5200);
  A.win.bleInterface._onLanPayload(B.id(), falsa({ op: 'v' }, 1)); A.win.bleInterface._onLanPayload(B.id(), falsa({ op: 'p', id: 'upd-clara' }, 2));
  await sleep(2500); r.k6_sin_cifrar_nada = !hoja() && pasos() === p0;

  // K7: la clave de B, sin comprobar en A; y la de A, sin comprobar en B
  const marca = (p, o, v) => { const l = p.win.vaultLoadContacts(), c = l.find((x) => (x.nexoId || '').toLowerCase() === o.id()); if (v) c.pkNoSig = 1; else delete c.pkNoSig; p.win.vaultSaveContacts(l); };
  marca(A, B, 1); r.k7_marcada = !fiarse(A, B); p0 = pasos();
  r.k7_no_contesta = !(await busca()) && pasos() === p0; marca(A, B, 0);
  marca(B, A, 1); limpia(); await ajustes(B); click(B.win, B.win.document.getElementById('nexo-updcerca-busca')); await sleep(500);
  r.k7_ni_se_le_pregunta = pasos() === p0 && toast(B, /No hay contactos cerca/); marca(B, A, 0);

  // K8: corte a la mitad
  A.upd.apk = updNativo.apk(4000, 60 * MB); B.win.NEXO_UPDC_MS = { otra: 2000 }; limpia();
  r.k8_pregunta = await pide(); const f0 = (A.native.stats.bigFrom || []).length;
  click(A.win, hoja() && hoja().querySelector('.updc-si'));
  const idK8 = () => Object.keys(bfB.st).filter((k) => /^upd-/.test(k)).pop();
  r.k8_iba = await hasta(() => { const s = bfB.st[idK8()]; return s && s.state === 'receiving' && s.bytes > 10 * MB; }, 40);
  B.native.setWifi(null); B.native.setOffline(true);
  r.k8_se_corta = await hasta(() => (bfB.st[idK8()] || {}).state === 'failed' || (bfB.st[idK8()] || {}).state === 'waiting', 20) && !B.upd.lista;
  r.k8_se_puede_cancelar = !!boton('Cancelar');
  B.native.setOffline(false); B.native.setWifi('casa'); A.win.bleInterface.lan.start(); B.win.bleInterface.lan.start();
  r.k8_llega = await hasta(() => !!boton('Instalar'), 150) && B.upd.lista.sha === updNativo.sha(A.upd.apk);
  r.k8_siguio_desde = (A.native.stats.bigFrom || []).slice(f0).filter((x) => x > 0)[0] || 0;
  B.win.NEXO_UPDC_MS = null; B.upd.borraLista(); await hasta(cerca, 60);

  // K9: lo que llega no vale (otra firma)
  A.upd.apk = updNativo.apk(4000, 2 * MB, 'otra'); limpia();
  r.k9_pregunta = await pide(); click(A.win, hoja() && hoja().querySelector('.updc-si'));
  r.k9_no_vale = await hasta(() => toast(B, /No se pudo recibir la actualización/), 40) && !B.upd.lista && !boton('Instalar');
  A.upd.apk = updNativo.apk(4000, 2 * MB);

  // K10: de tienda
  p0 = pasos(); A.win.NEXO_STORE = '1'; r.k10_A_tienda_calla = !(await busca()) && pasos() === p0; A.win.NEXO_STORE = '0';
  B.win.NEXO_STORE = '1'; await ajustes(B); r.k10_B_tienda_sin_seccion = !!B.win.document.getElementById('nexo-settings-sheet') && !B.win.document.getElementById('nexo-updcerca'); B.win.NEXO_STORE = '0';
  r.contraprueba_final = await busca(); // con todo como al principio, vuelve a salir

  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css/.test(l)).slice(0, 5);
  const siempre = Object.keys(r).filter((k) => typeof r[k] === 'boolean');
  const mal = siempre.filter((k) => r[k] !== (k !== 'k1_a_la_vista'));
  if (r.k1_en_chats !== 0) mal.push('k1_en_chats');
  if (!(r.k8_siguio_desde > 0)) mal.push('k8_siguio_desde');
  if (!/A · versión 4000 \(12 MB\)/.test(r.lista) || !/^.*B quiere tu versión de Nexbeat \(12 MB\)/.test(r.k1_hoja)) mal.push('k1_textos');
  r.mal = mal; r.resultado = mal.length ? 'FALLO' : 'OK';
  console.log('UPDCERCA ' + JSON.stringify(r));
  if (mal.length) fs.writeFileSync(path.join(__dirname, 'last_logs_updcerca.txt'), logs.join('\n'));
  process.exit(0);
})().catch((e) => { console.log('UPDCERCA ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack) })); fs.writeFileSync(path.join(__dirname, 'last_logs_updcerca.txt'), logs.join('\n')); process.exit(1); });
