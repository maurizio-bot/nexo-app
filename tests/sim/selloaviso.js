// Lo que el teléfono hace con la app cerrada (avisar, guardar, confirmar) sale del mensaje tal como lo mandó el contacto. Dos teléfonos con la app entera por Bluetooth, B con la
// app cerrada: S1 un texto normal avisa y se guarda; S2 a S5 si llega con las marcas o el contenido cambiados, esa copia no avisa ni se guarda ni se confirma, y el mensaje
// de verdad llega después; S6 una foto, igual; S7 un texto largo en trozos avisa; S8 una llamada de verdad suena; S9 y S10 un contacto con una versión anterior, o un mensaje
// preparado antes de actualizar, como siempre; S11 al abrir la app no falta ninguno;
// S12 si entre los trozos de un texto largo o una foto llega uno que no es suyo, lo de verdad llega entero igual.
// Uso: node selloaviso.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { importSrc } = require('./srcmod');
const { suma } = require('./trozos_salida');

const buildDir = path.resolve(process.argv[2]);
const opts = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noL2: true, noTor: true, wifi: null };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.NEXO_NET_RELAYS = []; win.NEXO_AUTODIAG_SCAN_MS = 3600000; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (w, el) => el && el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  let row; for (let i = 0; i < 300 && !row; i++) { row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name); if (!row) await sleep(100); }
  click(p.win, row); await sleep(400); return !!row;
}
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(100); } return null; }

(async () => {
  const ok = {}, info = {}, radio = new Radio();
  const fin = (error) => {
    const mal = Object.keys(ok).filter((k) => ok[k] !== true); if (error) mal.push('error');
    console.log('SELLOAVISO ' + JSON.stringify({ prueba: 'selloaviso', mal, info, ok, error, resultado: mal.length ? 'FALLO' : 'OK' }));
    try { fs.writeFileSync(path.join(__dirname, 'last_logs_selloaviso.txt'), logs.join('\n')); } catch (e) {}
    process.exit(mal.length ? 1 : 0);
  };
  // los mismos campos en la app y en la parte nativa (vectores comunes con SinAppCoreTest.kt)
  const sm = await importSrc('ui/sello_marcas.js').catch(() => null), v = JSON.parse(fs.readFileSync(path.join(__dirname, '../vectores/sello_marcas.json'), 'utf8'));
  ok.S0_vectores = !!sm; for (const c of v.casos) if (sm && sm.smCampos(c.o, v.from, v.me, await sm.smHuella(c.o)) !== c.campos) ok.S0_vectores = c.n;
  for (const c of v.enteros) if (sm && await sm.smEntero(c.o, v.from, v.me, c.texto) !== c.campos) ok.S0_vectores = c.n;
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts); [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA); let B = await boot('B', nB);
  const biA = A.win.bleInterface, idA = biA.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  biA.togglePanel(); let add = null;
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = A.win.document.querySelector('#ble-new-device > div button'); if (!add && !biA.isScanning) click(A.win, A.win.document.getElementById('ble-scan-btn')); }
  if (!add) return fin('no empareja'); click(A.win, add); await sleep(1500); if (A.win.document.getElementById('ble-panel').classList.contains('active')) biA.togglePanel();
  const deA = async () => (await B.win.vaultLoadMessages(idA)).filter((m) => !m._own && !m.hidden);
  await openChatWith(A, 'B'); sendText(A, 'hola B'); ok.S0_enlace = (await waitFor(async () => (await deA()).some((m) => m.content === 'hola B'), 30000)) !== null; if (!ok.S0_enlace) return fin();
  await openChatWith(B, 'A'); sendText(B, 'hola A'); await waitFor(async () => (await A.win.vaultLoadMessages(idB)).some((m) => m.content === 'hola A'), 30000);
  // el saludo cifrado entre los dos ya pasó (con él cada uno sabe qué versión tiene el otro) y el teléfono de B tiene la clave de A
  await waitFor(() => { const c = B.win.vaultLoadContacts().find((x) => String(x.nexoId || x.deviceUUID).toLowerCase() === idA); return c && c.rk2ts > 0 && nB.ackKeys && nB.ackKeys.has(idA); }, 30000); await sleep(1500);

  B.win.close(); nB.destroyActivity(); await sleep(1500);
  // «cambia» toca el paquete tal como llega al teléfono de B, antes de que lo mire
  const recibe = nB._closedReceive.bind(nB); let cambia = null, tocados = 0; const vistos = [];
  nB._closedReceive = (de, json) => {
    let o = null; try { o = JSON.parse(json); } catch (e) {}
    const mio = o && (o.type === 'chat' || ((o.t === 'c' || o.t === 'f') && o.i === 0));
    if (mio) vistos.push(o.msgId || o.m);
    if (mio && cambia) { const c = cambia(o); if (c !== false) { tocados++; if (o.kc) o.kc = require('./trozos_salida').sumaCab(o); json = JSON.stringify(o); } }
    return recibe(de, json);
  };
  const avisos = (id) => nB.notifLog.filter((n) => n.msgId === id && !n.update), llamadas = (id) => nB.notifLog.filter((n) => n.call && n.offer === id);
  const enBuzon = (id) => (nB.bgInbox || []).filter((x) => { try { const o = JSON.parse(x.c); return (o.msgId || o.m) === id; } catch (e) { return false; } }).length;
  const entregado = new Set();
  let n = 0; const nuevoId = (t) => 'msg' + (t || Date.now()) + 'wxyz' + (n++), todos = [];
  const manda = (id, txt) => { todos.push(id); return biA.sendChatMessage(idB, txt, id).then(() => entregado.add(id), () => {}); };
  // Un texto que llega cambiado: esa copia no cuenta (ni aviso, ni buzón); en cuanto llega como se mandó, sí
  const cambiado = async (f, txt) => {
    const id = nuevoId(), t = tocados; cambia = (o) => ((o.msgId || o.m) === id ? f(o) : false); manda(id, txt || 'texto de prueba');
    const paso = await waitFor(() => tocados > t, 20000); await sleep(1200);
    const r = { paso: paso !== null, avisos: avisos(id).length, llamada: llamadas(id).length, buzon: enBuzon(id) };
    cambia = null; r.despues = (await waitFor(() => enBuzon(id) > 0 && avisos(id).length > 0, 25000)) !== null;
    info[id.slice(-5)] = r; return r.paso && !r.avisos && !r.llamada && !r.buzon && r.despues;
  };

  let id = nuevoId(); manda(id, 'texto normal'); ok.S1_normal = (await waitFor(() => avisos(id).length === 1 && enBuzon(id) === 1, 20000)) !== null;
  ok.S2_no_es_llamada = await cambiado((o) => { o.cl = 1; });
  ok.S3_no_callado = await cambiado((o) => { o.q = 1; });
  ok.S4_contenido = await cambiado((o) => { o.payload.text = o.payload.text.slice(0, -8) + 'AAAAAAA='; });
  ok.S5_sin_marca_nueva = await cambiado((o) => { delete o.s2; o.g = 'grabcdefgh'; });

  const PNG = Buffer.concat([Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'), Buffer.alloc(3000, 9)]).toString('base64');
  const foto = async (f) => {
    const fid = nuevoId(), t = tocados; cambia = f ? (o) => (o.m === fid ? f(o) : false) : null;
    biA.sendFile(idB, fid, PNG, { type: 'image', name: 'f.png', mime: 'image/png', format: 'png', width: 120, height: 90 }).catch(() => {});
    if (!f) return (await waitFor(() => avisos(fid).length === 1, 30000)) !== null;
    const paso = await waitFor(() => tocados > t, 30000); await sleep(1200); const r = { paso: paso !== null, avisos: avisos(fid).length }; cambia = null;
    r.despues = (await waitFor(() => avisos(fid).length > 0, 40000)) !== null; info['f' + fid.slice(-5)] = r; return r.paso && !r.avisos && r.despues;
  };
  ok.S6_foto = await foto(null); ok.S6b_foto_cambiada = await foto((o) => { o.tp = 'file'; o.cv = 1; });
  id = nuevoId(); manda(id, 'largo '.repeat(120)); ok.S7_largo = (await waitFor(() => avisos(id).length === 1, 40000)) !== null;

  // S12: trozos que no son los del envío, por otra conexión
  const otra = 'CC:CC:CC:CC:CC:03', k = (o) => { delete o.k; o.k = suma(o); return JSON.stringify(o); }; let mete = null, pierde = null; const crudo = nB._closedReceive;
  nB._closedReceive = (de, json) => { let o = null; try { o = JSON.parse(json); } catch (e) {} if (mete && o && (o.t === 'c' || o.t === 'f')) mete(o); if (pierde && o && pierde(o)) { pierde = null; return undefined; } return crudo(de, json); };
  const conCopia = async (i, envia, copia) => {
    let hecho = 0; mete = (o) => { if (o.m === i && !hecho && copia(o)) hecho = 1; };
    envia(); const paso = await waitFor(() => hecho, 30000); await waitFor(() => entregado.has(i), 40000); mete = null; info['c' + i.slice(-5)] = { paso, entregado: entregado.has(i) }; return paso !== null;
  };
  const TXT = 'mensaje largo de verdad '.repeat(60), una = (o) => o.i === 0 && (recibe(otra, k(Object.assign({}, o, { n: 1, d: 'E2:' + 'A'.repeat(80) }))), true);
  const largo = nuevoId(), largo2 = nuevoId(), largo3 = nuevoId(), fotoId = nuevoId();
  ok.S12_llega_la_copia = await conCopia(largo, () => manda(largo, TXT), una);
  const q0 = nB.stats.trozosQuitados || 0; pierde = (o) => o.m === largo2 && o.i === 2 && (nB.stats.trozosQuitados || 0) > q0; // y al repetirlo se pierde uno
  ok.S12b_llega_la_copia = await conCopia(largo2, () => manda(largo2, TXT), (o) => { if (o.i !== 0 || o.n < 5) return false; recibe(otra, JSON.stringify(o)); [1, 2, 3].forEach((i) => recibe(otra, k({ v: o.v, t: o.t, m: o.m, i, n: o.n, d: 'A'.repeat(String(o.d).length), a: o.a }))); return true; });
  ok.S12b_se_quito = pierde === null; pierde = null;
  ok.S12d_llega_la_copia = await conCopia(largo3, () => manda(largo3, TXT), (o) => { if (o.i !== 0) return false; recibe(otra, k(Object.assign({}, o, { ro: 0 }))); return true; });
  ok.S12c_llega_la_copia = await conCopia(fotoId, () => biA.sendFile(idB, fotoId, PNG, { type: 'image', name: 'f.png', mime: 'image/png', format: 'png', width: 120, height: 90 }).then(() => entregado.add(fotoId), () => {}), una);

  // S8: la señal de una llamada, como la manda la app (calls.js _signal)
  id = 'cs' + require('crypto').randomBytes(6).toString('hex'); biA._callOut = biA._callOut || new A.win.Set(); biA._callOut.add(id);
  biA.sendChatMessage(idB, JSON.stringify({ type: 'nexo_call', op: 'offer', id: 'cl1', ts: Date.now() }), id).catch(() => {});
  ok.S8_llamada = (await waitFor(() => llamadas(id).length === 1, 20000)) !== null;
  id = 'cs' + require('crypto').randomBytes(6).toString('hex'); { const t = tocados; const cid = id; cambia = (o) => (o.msgId === cid || o.m === cid ? (delete o.s2, delete o.q, (o.cl = 1)) : false); biA._quietOut = biA._quietOut || new A.win.Set(); biA._quietOut.add(cid);
    biA.sendChatMessage(idB, JSON.stringify({ type: 'nexo_call', op: 'ice', id: 'cl1', ts: Date.now() }), cid).catch(() => {}); const paso = await waitFor(() => tocados > t, 20000); await sleep(1000); ok.S8b_no_suena = paso !== null && !llamadas(cid).length; cambia = null; }

  // S10: preparado antes de actualizar (su hora es anterior): vale como antes, sin la marca nueva
  id = nuevoId(1700000000000); { const i0 = id; cambia = (o) => ((o.msgId || o.m) === i0 ? delete o.s2 : false); } manda(id, 'de antes'); ok.S10_en_camino = (await waitFor(() => avisos(id).length === 1 && enBuzon(id) === 1, 30000)) !== null; cambia = null;

  // S10b: una copia guardada de un mensaje de antes no sirve para llamar
  id = nuevoId(1700000000001); { const i0 = id; let una = true; cambia = (o) => { if ((o.msgId || o.m) !== i0) return false; delete o.s2; if (una) { una = false; o.cl = 1; } }; } const t10 = tocados; manda(id, 'de antes, otro'); const p10 = await waitFor(() => tocados > t10, 20000); await sleep(800);
  ok.S10b_no_llama = p10 !== null && !llamadas(id).length && (await waitFor(() => enBuzon(id) === 1, 25000)) !== null; cambia = null;

  // S11: al abrir la app están todos, una vez
  nB.load(); B = await boot('B', nB);
  ok.S11_todos = (await waitFor(async () => { const l = (await deA()).map((m) => String(m.messageId || m.msgId || m.id)); return todos.every((x) => l.filter((y) => y === x).length === 1); }, 25000)) !== null;
  const visto = async (i) => (await deA()).find((m) => String(m.messageId || m.msgId || m.id) === i), texto = async (i) => ((await visto(i)) || {}).content;
  const esta = async (i) => { const c = await texto(i); return typeof c === 'string' && c.trim() === TXT.trim(); }, llego = (f) => waitFor(f, 25000).then((x) => x !== null);
  [ok.S12_texto, ok.S12b_texto, ok.S12d_texto, ok.S12c_foto] = await Promise.all([llego(() => esta(largo)), llego(() => esta(largo2)), llego(() => esta(largo3)), llego(async () => !!(await visto(fotoId)))]);
  ok.S11_entregados = (await waitFor(() => todos.every((x) => entregado.has(x)), 15000)) !== null; if (!ok.S11_entregados) info.sin_entregar = todos.filter((x) => !entregado.has(x));

  // S9: un contacto con una versión anterior no pone ni anuncia la marca nueva
  // al reabrirse B, el saludo de A puede volver a decírselo: se quita hasta que su teléfono no lo sabe, y se cierra en ese momento
  ok.S9_no_lo_sabe = (await waitFor(async () => {
    const l = B.win.vaultLoadContacts(), c = l.find((x) => String(x.nexoId || x.deviceUUID).toLowerCase() === idA); delete c.sm; B.win.vaultSaveContacts(l); await B.win.bleInterface._pushAckKeys(); return !nB.ackDesde.has(idA) && nB.ackKeys.has(idA);
  }, 20000)) !== null;
  B.win.close(); nB.destroyActivity(); await sleep(1500);
  id = nuevoId(); { const i0 = id; cambia = (o) => ((o.msgId || o.m) === i0 ? delete o.s2 : false); } manda(id, 'version anterior'); ok.S9_version_anterior = (await waitFor(() => avisos(id).length === 1 && enBuzon(id) === 1, 40000)) !== null;
  info.s9 = { sabe: !!(nB.ackDesde && nB.ackDesde.has(idA)), vistos: vistos.filter((x) => x === id).length, buzon: enBuzon(id), avisos: avisos(id).length };
  fin();
})().catch((e) => { console.log('SELLOAVISO ' + JSON.stringify({ prueba: 'selloaviso', resultado: 'FALLO', error: String(e && e.stack).slice(0, 600) })); process.exit(1); });
