// 08-12 (APK 3246 en rojo: ridsecreto.js, «al agregar un contacto no se intercambian las claves»). Dos causas de raíz:
//  1) Reensamblado del nativo (regla 3059, SafeJson.startsMessage): un trozo que EMPIEZA como un mensaje ({"v": / {"t":" / {"type":")
//     con algo pendiente → lo pendiente se tiraba como «mensaje cortado». Pero el saludo (kx) lleva DENTRO un objeto que empieza igual
//     ("b2":{"v":2,…}) y con MTU 247 y un nombre de 1 letra el corte del trozo cae justo delante: la cabeza del saludo se tiraba SIEMPRE
//     y subía el b2 suelto. Arreglo a los dos lados: quien manda no deja que un trozo del medio empiece así (Utf8Split) y quien recibe
//     no resincroniza si lo pendiente acaba donde toca un valor (SafeJson.expectsValue).
//  2) La app: ese b2 suelto (JSON sin cifrar y SIN id, de alguien conectado que no es contacto) lo agregaba como contacto SIN clave
//     (ble_receive.js, el descarte exigía id) y, ya «contacto», la solicitud de cerca no le ponía la clave (ble_near_req.js).
// Cuatro teléfonos, MTU 247, nombres de 1 letra. A–B con el nativo nuevo; C con el nativo de la 3246 (opts.kotlin3246) y D nuevo:
// una build anterior y una nueva también se entienden, en los dos sentidos.
//  K1  al agregarse (A–B, C–D) el saludo completo llega entero a los dos, ningún b2 suelto, ninguna resincronización en falso
//  K2  un mensaje con un objeto interno {"v":2…} (y otro con {"t":"…} en una lista) justo al principio de un trozo llega entero
//  K3  un JSON sin cifrar y sin id de un no-contacto conectado NO crea el contacto                      (roja con la app anterior)
//  K4  a un contacto que quedó sin clave, su solicitud de cerca (con la llave que dijo de cerca) le pone la clave  (roja con la app anterior)
// --kotlin3246: los cuatro con el nativo anterior (contraprueba: K1 y K2 en rojo).
// Uso: node kxcortado.js <build> [--kotlin3246]
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const TODOS_VIEJOS = process.argv.includes('--kotlin3246');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
async function boot(name, native) {
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 300))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
const foundBtn = (p, name) => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
async function waitFound(p, name) {
  let add = null;
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = foundBtn(p, name); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  return add;
}
const setPanel = (p, open) => { const pn = p.win.document.getElementById('ble-panel'); if (!!(pn && pn.classList.contains('active')) !== open) p.win.bleInterface.togglePanel(); };
const lower = (s) => String(s || '').toLowerCase();
const contactById = (p, id) => p.win.vaultLoadContacts().find((c) => lower(c.nexoId || c.deviceUUID) === lower(id));

(async () => {
  const radio = new Radio();
  const names = ['A', 'B', 'C', 'D'], nat = {}, P = {}, rx = {};
  names.forEach((n, i) => {
    const h = n.repeat(2);
    nat[n] = new NativePhone(n, [h, h, h, h, h, '0' + (i + 1)].join(':'), { readsContentFallback: true, mtu: 247, pace: [15, 15], retain: ['onPayloadReceived'], kotlin3246: TODOS_VIEJOS || n === 'C' });
    radio.add(nat[n]); nat[n].load();
    // lo que el nativo le sube a la app, entero
    rx[n] = []; const emit = nat[n].emit.bind(nat[n]);
    nat[n].emit = (ev, d) => { if (ev === 'onPayloadReceived' && d && typeof d.content === 'string') rx[n].push(d.content); return emit(ev, d); };
  });
  (await Promise.all(names.map((n) => boot(n, nat[n])))).forEach((p) => { P[p.name] = p; });
  const nx = (n) => P[n].win.bleInterface.localNexoId;
  const r = { build: path.basename(buildDir), nativo: TODOS_VIEJOS ? 'todos como la 3246' : 'A, B y D nuevos; C como la 3246' };
  const only = (x, y) => names.forEach((a) => names.forEach((b) => { if (a < b) { if ((a === x && b === y) || (a === y && b === x)) radio.unblock(nat[a], nat[b]); else radio.block(nat[a], nat[b]); } }));
  // la dirección por la que x le escribe a y, y el tamaño de trozo de ese enlace
  const linkTo = (x, y) => {
    let mac = null;
    nat[x].serverConnected.forEach((peer, m) => { if (peer === nat[y] && nat[x].serverNotif.get(m)) mac = m; });
    if (!mac) nat[x].clients.forEach((cl, m) => { if (cl.peer === nat[y] && cl.state === 'connected') mac = m; });
    return mac ? { mac, size: Math.min(Math.max((nat[x].mtu.get(mac) || 23) - 3, 20), 512) } : null;
  };
  // un mensaje con `inner` justo donde empieza el segundo trozo
  const aligned = (size, mid, inner, tail) => { const h = '{"v":1,"type":"zz_prueba","pad":"'; const m = h + 'p'.repeat(size - h.length - mid.length) + mid + inner + tail; if (m.indexOf(inner) !== size) throw new Error('mal alineado'); JSON.parse(m); return m; };
  async function synth(x, y) {
    const l = linkTo(x, y); if (!l) return { enlace: false };
    const big = 'q'.repeat(300);
    const m1 = aligned(l.size, '","in":', '{"v":2,"x":"' + big + '"}', ',"fin":1}');
    const m2 = aligned(l.size, '","lista":[{"t":"a"},', '{"t":"b","x":"' + big + '"}', '],"fin":2}');
    nat[x]._sendChunkedOrSingle(l.mac, m1); await sleep(700);
    nat[x]._sendChunkedOrSingle(l.mac, m2);
    for (let i = 0; i < 30 && !(rx[y].includes(m1) && rx[y].includes(m2)); i++) await sleep(100);
    return { objeto: rx[y].includes(m1), lista: rx[y].includes(m2) };
  }
  const isKx = (c) => c.indexOf('"type":"kx"') >= 0 && c.indexOf('"b2":{"v":2') >= 0;
  const isB2Solo = (c) => /^\{"v":2,"ik"/.test(c);
  async function pair(x, y) {
    only(x, y);
    const i0 = { [x]: rx[x].length, [y]: rx[y].length }, l0 = logs.length;
    setPanel(P[x], true); const add = await waitFound(P[x], y); click(P[x].win, add); await sleep(2000); setPanel(P[x], false);
    for (let i = 0; i < 40 && !((contactById(P[x], nx(y)) || {}).publicKey && (contactById(P[y], nx(x)) || {}).publicKey); i++) await sleep(500);
    await sleep(3000); // los saludos completos de después de agregarse
    const o = { agregados: !!((contactById(P[x], nx(y)) || {}).publicKey && (contactById(P[y], nx(x)) || {}).publicKey) };
    [x, y].forEach((n) => { const got = rx[n].slice(i0[n]); o['kx_entero_en_' + n] = got.filter(isKx).length; o['b2_suelto_en_' + n] = got.filter(isB2Solo).length; });
    o.sin_cifrar = logs.slice(l0).filter((l) => /sin cifrar/.test(l)).length;
    o[x + '→' + y] = await synth(x, y);
    o[y + '→' + x] = await synth(y, x);
    return o;
  }
  r.AB = await pair('A', 'B');
  r.CD = await pair('C', 'D');
  r.resincronizaciones_en_falso = names.reduce((s, n) => s + (nat[n].stats.resyncs3059 || 0), 0);
  const pairOk = (o, x, y) => o.agregados && o['kx_entero_en_' + x] > 0 && o['kx_entero_en_' + y] > 0 && !o['b2_suelto_en_' + x] && !o['b2_suelto_en_' + y] && !o.sin_cifrar;
  const synthOk = (o, x, y) => [o[x + '→' + y], o[y + '→' + x]].every((s) => s && s.objeto && s.lista);
  r.K1 = pairOk(r.AB, 'A', 'B') && pairOk(r.CD, 'C', 'D') && r.resincronizaciones_en_falso === 0;
  r.K2 = synthOk(r.AB, 'A', 'B') && synthOk(r.CD, 'C', 'D');

  // K3 / K4: A y C no son contactos. C le pide agregarse de cerca y A NO acepta sola (queda en su bandeja): hay enlace, A oyó el
  // saludo de C y C sigue sin ser contacto de A
  only('A', 'C');
  const bi = P.A.win.bleInterface;
  nat.A.opts.nearAutoAccept = false; bi._nearAutoP = null;
  setPanel(P.A, true); setPanel(P.C, true);
  click(P.C.win, await waitFound(P.C, 'A'));
  let lCA = null, kxC = null;
  for (let i = 0; i < 300 && !(lCA && kxC); i++) {
    await sleep(100);
    lCA = linkTo('C', 'A');
    (bi._kxPeers || new Map()).forEach((v, k) => { if (lower(k) === lower(nx('C')) && v && v.pk && v.deviceId) kxC = v; });
  }
  await sleep(1500);
  r.A_oyo_el_saludo_de_C = !!(lCA && kxC);
  r.C_aun_no_es_contacto_de_A = !contactById(P.A, nx('C'));
  if (lCA && kxC && r.C_aun_no_es_contacto_de_A) {
    nat.C._sendChunkedOrSingle(lCA.mac, JSON.stringify({ v: 2, ik: 'AAAA', sk: 'BBBB', spk: 'CCCC', spkId: 1 }));
    await sleep(2500);
    const c3 = contactById(P.A, nx('C'));
    r.K3_contacto_creado = !!c3;
    r.K3_mensaje_mostrado = P.A.win.vaultLoadContacts().some((c) => lower(c.nexoId || c.deviceUUID) === lower(nx('C')) && c.lastMessage);
    r.K3 = !c3;
    // K4: C queda como contacto SIN clave en A (lo que dejaba la app anterior) y llega su solicitud de cerca con la llave que dijo de cerca
    const list = P.A.win.vaultLoadContacts().filter((c) => lower(c.nexoId || c.deviceUUID) !== lower(nx('C')));
    const id = lower(nx('C'));
    list.push({ nexoId: id, deviceUUID: id, name: 'C', deviceId: kxC.deviceId || null, addedAt: Date.now(), lastSeen: Date.now(), online: true, unreadCount: 0, lastMessage: '' });
    P.A.win.vaultSaveContacts(list);
    const antes = (contactById(P.A, nx('C')) || {}).publicKey || null;
    // S9 (seguridad, P-14): la solicitud de cerca va FIRMADA (prueba de posesión): una sin firma no le pone la clave; la que arma C (su
    // _sendNear, firmada para A) sí. (El JS de C es el nuevo; lo de «como la 3246» es su nativo)
    // (la de sin firma la mide s9cerca N1 aislada: aquí C sigue conectado y su kx directo le repone la clave igual)
    let pktC = null; const biC = P.C.win.bleInterface, smC = biC._sendMessageNative;
    biC._sendMessageNative = (d, t) => { pktC = t; return Promise.resolve(true); };
    try { await biC._sendNear(lower(nx('A')), 'req', 'EE:EE:EE:EE:EE:77'); } catch (e) {}
    biC._sendMessageNative = smC;
    const qC = (() => { try { return JSON.parse(pktC); } catch (e) { return null; } })();
    if (qC) bi._onNearReq(kxC.deviceId, qC);
    await sleep(800);
    const tras = (contactById(P.A, nx('C')) || {}).publicKey || null;
    r.K4 = !antes && !!qC && tras === kxC.pk;
    // y con OTRA llave que la que dijo de cerca no se guarda nada
    const list2 = P.A.win.vaultLoadContacts().map((c) => { if (lower(c.nexoId || c.deviceUUID) === id) { const d = Object.assign({}, c); delete d.publicKey; return d; } return c; });
    P.A.win.vaultSaveContacts(list2);
    const pkOtra = kxC.pk.slice(0, -4) + 'AAA=';
    if (qC) bi._onNearReq(kxC.deviceId, Object.assign({}, qC, { pk: pkOtra, nn: 'OTRO' + String(qC.nn).slice(4) }));
    await sleep(800);
    r.K4_otra_llave_no_entra = (contactById(P.A, nx('C')) || {}).publicKey !== pkOtra; // (su kx directo puede reponer la buena)
  }
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css/.test(l)).slice(0, 5);
  const ok = r.K1 && r.K2 && r.K3 === true && r.K4 === true && r.K4_otra_llave_no_entra === true && r.errores.length === 0;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('KXCORTADO ' + JSON.stringify(r));
  if (!ok) fs.writeFileSync(path.join(__dirname, 'last_logs_kxcortado.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); fs.writeFileSync(path.join(__dirname, 'last_logs_kxcortado.txt'), logs.join('\n')); process.exit(1); });
