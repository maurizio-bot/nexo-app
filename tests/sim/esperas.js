// ESPERAS ETERNAS (dueño, diagnósticos del 04-12: S24 ↔ S23). Lo que el dueño vio en pruebas reales, cada punto reproducido aquí con su
// mecanismo («roja antes» con la build base o la perilla de contraprueba) y medido antes/después:
//  E1  (puntos 1 y 2, 3 h) A manda al S23 sin internet; lo suyo queda en su buzón (✓ sin ✓✓) y A se oculta. Antes el nativo no lo
//      buscaba (no estaba en la bandeja): B vuelve con su app oculta (él no busca) y nadie conecta. Ahora la app le pide al nativo a
//      QUIÉN buscar (seek). DECISIÓN DEL DUEÑO 06-12: la búsqueda calmada PARA a los 30 min (antes, desde «esperas eternas», seguía cada
//      5 min sin fin); se vuelve a buscar con una ocasión nueva (abrir la app, enviar). Se mide: busca dentro de los 30 min, 0 escaneos
//      después y, al abrir A la app, encuentra a B. Tiempo escalado (outDialScale 0,01: los 30 min en ~18 s, cada 5 min = 3 s).
//      Contrapruebas (--antes): NEXO_SIN_SEEK (sin la lista: no busca) y --var para (kotlinCalmSigue: la de antes, sigue sin tope).
//  E2  (punto 2, 34 s) el enlace del contacto cae con una dirección que la libreta no tiene (Android la rota): salía «Enlace ?» y no se
//      apuntaba la pérdida → con algo pendiente su búsqueda no arrancaba hasta escribirle. Ahora arranca sola al momento.
//  E3  (punto 3, ×5/×2/×2) al volver, el repaso de conexiones «de paso» soltaba una dirección que la app ya no sabía de quién era
//      («?») aunque el nativo la tenía identificada como enlace del contacto: corte «suelta» y ruta ble→ninguno. Ahora ni la app la
//      suelta (pregunta al nativo de quién es) ni el nativo corta por «suelta» el enlace de un contacto (LinkDial).
//  E4  (punto 4) ~30 acuses de golpe por un enlace lento (MTU 23): cada uno un paquete con cabecera. Ahora van juntos («acks») y el
//      texto que sale detrás llega antes. Contraprueba: NEXO_ACK_SUELTOS.
//  E5  (punto 5) al agregar, un segundo enlace al mismo teléfono (MTU 23) que no prueba ser suyo mientras el primero ya lo probó: se
//      corta al momento (motivo «identidad»). Contraprueba: CONF.ID_FAIL_SIGUE (gemelo LinkFsm, el mismo de los vectores).
// Uso: node esperas.js <dir_build> [--caso E1|E2|E3|E4|E5] [--antes]   (--antes: las contrapruebas; deben salir en rojo)
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const argv = process.argv.slice(2);
const buildDir = path.resolve(argv[0] && !argv[0].startsWith('--') ? argv[0] : path.join(__dirname, 'builds/wip'));
const opt = (k) => (argv.indexOf(k) >= 0 ? argv[argv.indexOf(k) + 1] || '' : '');
const CASO = opt('--caso').toUpperCase();
const ANTES = argv.includes('--antes');
const VAR = opt('--var');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const logs = [];
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); } }
const s1 = (ms) => (ms === null ? null : Math.round(ms / 100) / 10);

async function boot(name, native, dir, knobs) {
  let vis = 'visible';
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 300))));
  const dom = new JSDOM(fs.readFileSync(path.join(dir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(dir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = []; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
      Object.assign(win, knobs || {});
      Object.defineProperty(win.document, 'visibilityState', { configurable: true, get: () => vis });
      Object.defineProperty(win.document, 'hidden', { configurable: true, get: () => vis === 'hidden' });
      win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {};
    },
  });
  const win = dom.window;
  for (let i = 0; i < 1000 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(10);
  await sleep(800);
  const p = { name, native, win };
  p.setActive = (active) => { vis = active ? 'visible' : 'hidden'; win.document.dispatchEvent(new win.Event('visibilitychange')); native.setAppActive(active); };
  return p;
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  const row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name);
  click(p.win, row); await sleep(500); return !!row;
}
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Date.now() - t0; await sleep(200); } return null; }
const has = async (p, nx, t) => (await p.win.vaultLoadMessages(nx)).some((m) => m.content === t);
const fila = (p, n) => Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).some((r) => (r.querySelector('.ble-contact-name') || {}).textContent === n);

// A y B emparejados por Bluetooth (sin internet) y con un primer mensaje entregado
async function pareja(optsA, optsB, knobs, dir) {
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', optsA), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', optsB);
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA, dir || buildDir, knobs), B = await boot('B', nB, dir || buildDir, knobs);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (await waitFor(() => fila(A, 'B'), 90000) === null) throw new Error('no empareja');
  await openChatWith(A, 'B'); sendText(A, 'hola B');
  if (await waitFor(() => has(B, idA, 'hola B'), 60000) === null) throw new Error('el primer mensaje no llega');
  // y su ✓✓ de vuelta (que no quede nada pendiente del emparejado)
  await waitFor(async () => (await A.win.vaultLoadMessages(idB)).some((m) => m.content === 'hola B' && (m.status === 'delivered' || m.status === 'read')), 60000);
  return { radio, nA, nB, A, B, idA, idB };
}
const BASE = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true, noL2: true };

const CASOS = {
  // ── E1: puntos 1 y 2 (3 h) ──
  async E1() {
    const r = {};
    const optsA = Object.assign({}, BASE, { outDialScale: 0.01, outboxTickMs: 1000, kotlinCalmSigue: ANTES && VAR === 'para' });
    const { nA, nB, A, B, idA, idB } = await pareja(optsA, Object.assign({}, BASE), { NEXO_SIN_SEEK: ANTES && VAR !== 'para' ? 1 : 0 });
    const biA = A.win.bleInterface;
    nB.setOffline(true); B.setActive(false);
    await waitFor(() => !biA._bleReadyFor(idB), 30000);
    // lo que no va en la bandeja del nativo (como los 3 archivos del 04-12, que ya estaban en su buzón): aquí, un texto más largo que
    // lo que la bandeja acepta, pendiente (F-70: desde los 12 000 y hasta 300 000 letras ya va en ella, en trozos: LARGO_MAX de ble_outbox_bt.js)
    const largo = 'archivo para B ' + 'x'.repeat(301000);
    await openChatWith(A, 'B'); sendText(A, largo);
    await sleep(2000);
    // A se oculta y Android congela su JS (en el 04-12 el Bluetooth solo lo encontró al ABRIR la app): solo busca el nativo
    A.setActive(false);
    await sleep(3000);
    nA.setFrozen(true); biA._calScanOnce = () => {}; biA._autoScanForKnownContacts = () => {};
    r.seek = (await waitFor(() => nA._outboxSeek && nA._outboxSeek().includes(idB), 10000)) !== null;
    r.en_bandeja = ((nA.outbox && nA.outbox.items) || []).some((x) => x.nx === idB);
    const sc0 = nA.stats.outboxScans || 0;
    // los primeros «30 min» (escala 0,01: 18 s): busca. 07-12 (CI 3237): antes se medía «después» desde un reloj fijo (15 s tras ver la
    // búsqueda), que podía caer ANTES de los 30 min de la racha y contar como «después» un escaneo legítimo del minuto 28; ahora se
    // espera a que la calmada PARE (como el Kotlin, OutboxDial.CALM_MAX_MS) y se comprueba que paró a los ~30 min de la racha
    const paro = await waitFor(() => (nA.stats.calmStopped || 0) > 0, 30000);
    const sc1 = nA.stats.outboxScans || 0;
    r.escaneos_30min = sc1 - sc0;
    r.para_a_los_min = paro !== null && nA._outDial ? Math.round((Date.now() - nA._outDial.t0) / 600) : null;
    // pasada la media hora (hasta ~45 min): la calmada ya paró (dueño 06-12)
    await sleep(9000);
    r.escaneos_tras_30min = (nA.stats.outboxScans || 0) - sc1;
    // B vuelve con su app oculta (él no busca) y A sin abrir la app: sin escanear no se le ve (lo que el dueño acepta con el tope)
    nB.setOffline(false);
    await sleep(5000);
    const snapB = () => { const s = nA.linkFsm.snap(idB, Date.now()); return s && s.state === 'LISTO'; };
    r.enlace_sin_ocasion = snapB();
    // ocasión nueva: A abre la app (su calendario vuelve a empezar al reanudar) → ¿encuentra a B?
    delete biA._calScanOnce; delete biA._autoScanForKnownContacts;
    nA.setFrozen(false); A.setActive(true);
    const enl = await waitFor(snapB, 60000);
    r.enlace_al_abrir_s = s1(enl);
    r.escala = 0.01;
    r.ok = r.seek && !r.en_bandeja && r.escaneos_30min >= 1 && r.para_a_los_min !== null && r.para_a_los_min >= 29 && r.para_a_los_min <= 33 && r.escaneos_tras_30min === 0 && enl !== null && enl <= 20000;
    return r;
  },

  // ── E2: punto 2 (34 s): la pérdida de un enlace con dirección rotada ──
  async E2() {
    const r = {};
    const dir = ANTES ? path.join(__dirname, 'builds/base') : buildDir;
    const { nA, nB, A, idB } = await pareja(Object.assign({}, BASE), Object.assign({}, BASE), {}, dir);
    const biA = A.win.bleInterface;
    await waitFor(() => !!biA._bleReadyFor(idB), 30000);
    await sleep(3000);
    // la libreta guarda UNA dirección por contacto y Android la rota: la de ahora ya no es la guardada
    const c = biA.getBLEContacts().find((x) => String(x.nexoId || x.deviceUUID).toLowerCase() === idB);
    c.deviceId = 'DE:AD:BE:EF:00:01';
    // B tiene algo mío sin ✓✓ de hace más del margen (el S23 con 3 archivos en su buzón)
    biA._pendingAgeOf = (nx) => Promise.resolve(String(nx).toLowerCase() === idB ? 25000 : -1);
    const scans = () => nA.calls.filter((x) => x.name === 'startScan').length;
    const sc0 = scans(), n0 = logs.length;
    nB.setOffline(true);
    const t0 = Date.now();
    const busca = await waitFor(() => scans() > sc0, 30000);
    r.busqueda_arranca_s = s1(busca);
    r.log_enlace = (logs.slice(n0).find((l) => /\[A\]/.test(l) && /Enlace .* desconectado/.test(l)) || '').replace(/^.*Enlace/, 'Enlace').slice(0, 60);
    r.ok = busca !== null && busca <= 5000;
    return r;
  },

  // ── E3: punto 3 (×5): al volver, soltar «de paso» un enlace que el nativo ya sabe de quién es ──
  async E3() {
    const r = {};
    const ld = require('./link_dial.js');
    // --var ambos: la app y el nativo de antes; app: solo el arreglo de la app; nativo: solo el del nativo (cada capa basta sola)
    if (ANTES && VAR !== 'nativo') ld.CONF.SUELTA_CUALQUIERA = true;       // el nativo de antes («suelta» corta sea de quien sea)
    const dir = ANTES && VAR !== 'app' ? path.join(__dirname, 'builds/base') : buildDir; // la app de antes (suelta sin preguntar al nativo)
    const { nA, A, idB } = await pareja(Object.assign({}, BASE), Object.assign({}, BASE), {}, dir);
    const biA = A.win.bleInterface;
    await waitFor(() => !!biA._bleReadyFor(idB) && nA.linkFsm.snap(idB, Date.now()).state === 'LISTO', 30000);
    await sleep(3000);
    const link = String(nA.linkFsm.snap(idB, Date.now()).link || '');
    const mac = link.slice(2), devId = mac.toUpperCase().match(/../g).join(':');
    // al volver: la app ya no sabe de quién es esa dirección («Enlace ?») y su repaso tiene una conexión «de paso» vieja por ella
    biA._macToNexoId.delete(mac); biA._macToNexoId.delete(devId);
    biA.relay.transient.set('anon:' + mac, { deviceId: devId, since: Date.now() - 120000, lastUse: Date.now() - 120000 });
    const cuts0 = (nA.stats.linkCutWhy && nA.stats.linkCutWhy.suelta) || 0, t0 = Date.now();
    biA.relay._closeIdleTransient();
    await sleep(3000);
    r.cortes_suelta = ((nA.stats.linkCutWhy && nA.stats.linkCutWhy.suelta) || 0) - cuts0;
    r.listo_a_los_3s = nA.linkFsm.snap(idB, Date.now()).state === 'LISTO';
    const back = await waitFor(() => nA.linkFsm.snap(idB, Date.now()).state === 'LISTO', 60000);
    r.sin_enlace_s = r.listo_a_los_3s ? 0 : s1(back === null ? null : Date.now() - t0);
    r.ok = r.cortes_suelta === 0 && r.listo_a_los_3s;
    return r;
  },

  // ── E4: punto 4: ~30 acuses de golpe por un enlace lento ──
  async E4() {
    const r = {};
    const slow = Object.assign({}, BASE, { pace: [40, 80], mtu: 23 });
    const { nA, A, B, idA, idB } = await pareja(Object.assign({}, slow), Object.assign({}, slow), { NEXO_ACK_SUELTOS: ANTES ? 1 : 0 });
    const biA = A.win.bleInterface, ack = biA.ackSystem;
    await waitFor(() => !!biA._bleReadyFor(idB), 60000);
    // que no quede nada del emparejado saliendo (10 s sin reintentos)
    const ruido = /ACK timeout|Reenviando \d+ pending|Pending fallo|aún sale por Bluetooth/;
    const quieto = () => { const t = new Date(Date.now() - 10000).toISOString().substring(14, 23); return !logs.slice(-200).some((l) => ruido.test(l) && l.substring(0, 9) >= t); };
    await waitFor(() => (!ack.pendingAcks || ack.pendingAcks.size === 0) && quieto(), 150000);
    // B debe saber que A entiende «acks» (su kx); en la base no existe: no cuenta
    const dev = biA._bleReadyFor(idB);
    const c0 = nA.calls.length;
    for (let i = 0; i < 30; i++) ack.sendAck(dev, 'msgE4rafaga' + String(i).padStart(3, '0'));
    await sleep(60);
    await openChatWith(A, 'B'); sendText(A, 'texto tras la ráfaga');
    const t0 = Date.now();
    const lleg = await waitFor(() => has(B, idA, 'texto tras la ráfaga'), 90000);
    const sent = nA.calls.slice(c0).filter((x) => x.name === 'sendMessage' && /"type":"acks?"/.test(String((x.args || {}).message || '')));
    r.paquetes_de_acuses = sent.length;
    r.letras_de_acuses = sent.reduce((n, x) => n + String(x.args.message).length, 0);
    r.texto_llega_s = s1(lleg === null ? null : Date.now() - t0);
    r.cortes = Object.assign({}, nA.stats.linkCutWhy || {});
    r.ok = lleg !== null && r.paquetes_de_acuses <= 3;
    return r;
  },

  // ── E5: punto 5: el segundo enlace que no prueba ser del contacto (gemelo LinkFsm, el de los vectores) ──
  async E5() {
    const { LinkFsm, CONF } = require('./link_fsm.js');
    if (ANTES) CONF.ID_FAIL_SIGUE = true;
    const B = 'nxbbbbbbbb', M2 = 'AA:AA:AA:AA:AA:02', M7 = 'AA:AA:AA:AA:AA:07';
    const cli = (mac, nx, mtu) => ({ mac, connected: true, subscribed: true, mtu: mtu || 247, coded: false, nx });
    const f = new LinkFsm('nxaaaaaaaa', 0);
    const ids = [];
    const run = (out) => { (out || []).forEach((a) => { if (a.t === 'lp') ids.push([a.mac, a.id]); }); return out || []; };
    run(f.sync([cli(M2, B)], [], 1000));
    run(f.lpAck(M2, ids.pop()[1], 'ok', true, 1100));
    run(f.sync([cli(M2, B), cli(M7, B, 23)], [], 2000));
    const q = ids.find((x) => x[0].replace(/:/g, '').toLowerCase() === 'aaaaaaaaaa07' || x[0] === M7);
    const out = run(f.lpAck(M7, q[1], 'mala', true, 2100));
    const cut = out.find((a) => a.t === 'cut');
    const bueno = f.snap(B, 2100).state === 'LISTO';
    let fin = cut ? 2100 : null;
    // si no se corta: ¿cuánto sigue colgado ese enlace (el plugin lo sigue teniendo)?
    for (let t = 2200; fin === null && t <= 62100; t += 100) {
      const o = run(f.sync([cli(M2, B), cli(M7, '', 23)], [], t)).concat(run(f.tick(t)));
      if (o.some((a) => a.t === 'cut' && String(a.mac).replace(/:/g, '').toLowerCase() === 'aaaaaaaaaa07')) fin = t;
    }
    const r = { motivo: cut ? cut.why : '', corte_tras_fallar_ms: fin === null ? null : fin - 2100, bueno_sigue_listo: bueno };
    r.ok = !!cut && cut.why === 'identidad' && r.bueno_sigue_listo;
    return r;
  },
};

(async () => {
  if (CASO) {
    let r;
    try { r = await CASOS[CASO](); } catch (e) { r = { ok: false, error: String(e && e.message) }; }
    fs.writeFileSync(path.join(__dirname, 'last_logs_esperas_' + CASO.toLowerCase() + (ANTES ? '_antes' + (VAR ? '_' + VAR : '') : '') + '.txt'), logs.join('\n'));
    console.log('CASO ' + JSON.stringify(Object.assign({ caso: CASO, antes: ANTES, var: VAR }, r)));
    process.exit(0);
  }
  // todos, cada uno en su proceso (sin mezclar relojes ni estados)
  const { execFileSync } = require('child_process');
  const corre = (c, extra) => {
    let o = '';
    try { o = execFileSync(process.execPath, [__filename, buildDir, '--caso', c].concat(extra || []), { encoding: 'utf8', maxBuffer: 1 << 26, timeout: 600000 }); } catch (e) { o = String((e && e.stdout) || ''); }
    const l = o.split('\n').reverse().find((x) => x.startsWith('CASO '));
    return l ? JSON.parse(l.slice(5)) : { caso: c, ok: false, error: 'sin resultado' };
  };
  const R = { prueba: 'esperas', build: path.basename(buildDir), antes: ANTES };
  if (!ANTES) {
    for (const c of Object.keys(CASOS)) R[c] = corre(c);
    R.resultado = Object.keys(CASOS).every((c) => R[c].ok) ? 'OK' : 'FALLO';
  } else {
    const list = [['E1', ['--var', 'seek']], ['E1', ['--var', 'para']], ['E2', []], ['E3', ['--var', 'ambos']], ['E3', ['--var', 'app']], ['E3', ['--var', 'nativo']], ['E4', []], ['E5', []]];
    for (const [c, x] of list) R[c + (x[1] ? '_' + x[1] : '')] = corre(c, ['--antes'].concat(x));
    // rojas: E1 (sin lista / calendario que para), E2, E3 sin ninguna de las dos capas, E4, E5; E3 con UNA capa ya basta (verde)
    const rojo = (k) => R[k] && !R[k].ok;
    R.contraprueba_falla = rojo('E1_seek') && rojo('E1_para') && rojo('E2') && rojo('E3_ambos') && R.E3_app.ok && R.E3_nativo.ok && rojo('E4') && rojo('E5');
    R.resultado = R.contraprueba_falla ? 'OK' : 'FALLO';
  }
  console.log('ESPERAS ' + JSON.stringify(R));
  process.exit(R.resultado === 'OK' ? 0 : 1);
})();
