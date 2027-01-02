// Dueño 27-12: «Si mando solicitud a alguien y me doy cuenta que me equivoqué debo de tener opción para cancelar la solicitud». Teléfonos con la app
// entera, relés y Bluetooth de mentira; se toca el botón de la fila «Esperando que acepte».
//  C1 «Cancelar» pregunta antes; al confirmar desaparece aquí y de «Solicitudes para ti» del otro · C2 se puede mandar otra vez enseguida, y llega
//  C3 el otro (versión anterior: ignora el aviso) acepta después: no queda agregado solo, me pregunta; si digo que sí, quedamos los dos
//  C4 igual con la invitación de su enlace, que antes agregaba sola · C5 nadie más la retira, ni un aviso viejo repetido quita la nueva
//  C6 el aviso llega ANTES que la solicitud (en vuelo o relé desordenado): la solicitud ya no entra · C7 sin internet: sale cuando lo haya
//  C8 la que caducó también se cancela · C9 de cerca, por Bluetooth y sin internet: deja de repetirse y se le quita
//  C10 si se manda otra vez antes de que salga el aviso, el aviso no se lleva la nueva · C11 una que no salió no reaparece tras cancelarla
// Uso: node cancelasolicitud.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');

const buildDir = path.resolve(process.argv[2]);
const base = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true, nearAutoAccept: false };
let RELAYS = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DistLoader extends ResourceLoader {
  constructor(dir) { super(); this.dir = dir; }
  fetch(url) { const f = path.join(this.dir, decodeURIComponent(new URL(url).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); }
}
const logs = [];
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`[${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.NEXO_NET_RELAYS = native.sinRed ? [] : RELAYS; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win, bi: win.bleInterface };
}
const contactsOf = (p) => (p.bi.getBLEContacts ? p.bi.getBLEContacts() : []);
const hasContact = (p, id) => contactsOf(p).find((c) => (c.nexoId || c.deviceUUID || '').toLowerCase() === id.toLowerCase());
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await sleep(300); } return false; }

const click = (p, el) => !!el && el.dispatchEvent(new p.win.MouseEvent('click', { bubbles: true, cancelable: true }));
(async () => {
  const r1 = new NostrRelay(), r2 = new NostrRelay({ authRequired: true });
  RELAYS = [await r1.start(), await r2.start()];
  const radio = new Radio(), cerca = new Radio();
  const nat = ['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((n, i) => new NativePhone(n, [n + n, n + n, n + n, n + n, n + n, '0' + (i + 1)].join(':').replace(/G/g, '9'), Object.assign({}, base, i < 5 ? { wifi: 'red' + n } : {})));
  nat.forEach((n, i) => { (i < 5 ? radio : cerca).add(n); n.sinRed = i > 4; n.load(); });
  const [A, B, C, D, E, F, G] = await Promise.all(nat.map((n) => boot(n.name, n))), red = [A, B, C, D, E]; C.win.NEXO_INV_A_MANO = true; // se cancela mientras espera: quien invitó no contesta solo (dueño 2-01)
  [A, B, C, D, E, F, G].forEach((p) => { p.id = p.bi.localNexoId.toLowerCase(); });
  const r = { prueba: 'cancelasolicitud' }, fallos = [];
  const ok = (k, v, info) => { r[k] = !!v; if (!v) fallos.push(k + (info !== undefined ? ' ' + JSON.stringify(info).slice(0, 300) : '')); };
  const deEl = (p, q) => p.bi.pendingRequests().find((x) => x.id === q.id), mia = (p, q) => p.bi._reqStore('nexo_req_out').find((x) => x.id === q.id);
  const fila = (p, q) => { p.bi.renderContactsList(); return p.win.document.querySelector('.nx-enviada[data-id="' + q.id + '"]'); };
  const boton = (p, q) => { const f = fila(p, q); return f && f.querySelector('.nx-env-canc'); }, aviso = (p) => p.win.document.getElementById('nx-env-aviso');
  const cancela = (p, q) => { click(p, boton(p, q)); const a = aviso(p); click(p, a && a.querySelector('.env-si')); return !!a; };
  const hay = (f, ms) => waitFor(f, ms || 12000);
  const captura = async (p, f) => { const v = p.net0 || (p.net0 = p.bi.net._publish), l = []; p.bi.net._publish = (ev) => { l.push(ev); return Promise.resolve(true); }; try { await f(); } finally { p.bi.net._publish = v; } return l; };
  try {
    ok('C0_en_internet', await waitFor(() => red.every((p) => p.bi.net && p.bi.net.online()), 20000));
    await Promise.all([(async () => {
      // C1
      await A.bi.addByNexoId(B.id, null, null, 'Beto'); const l = await hay(() => deEl(B, A)), b = boton(A, B);
      ok('C1a_boton', l && b && b.textContent === 'Cancelar' && b.getAttribute('aria-label'), [!!l, b && b.outerHTML]);
      click(A, b); const q = aviso(A); ok('C1b_pregunta', q && /a (Beto|B)\?/.test(q.textContent) && mia(A, B) && deEl(B, A), q && q.textContent);
      click(A, q && q.querySelector('.env-no')); ok('C1c_volver_no_cancela', !aviso(A) && mia(A, B));
      cancela(A, B); ok('C1d_se_va_aqui', !mia(A, B) && await hay(() => !fila(A, B), 2000));
      ok('C1e_se_le_quita', await hay(() => !deEl(B, A)), deEl(B, A)); await sleep(1500);
      ok('C1f_nadie_agregado', !hasContact(A, B.id) && !hasContact(B, A.id));
      // C2
      await A.bi.addByNexoId(B.id); ok('C2_otra_vez_llega', await hay(() => deEl(B, A)), logs.filter((x) => /^\[B\].*REQ/.test(x)).slice(-3));
      // C5
      const v = Number((deEl(B, A).sk || {}).ts), antes = (x) => B.bi._onNetRequest(Object.assign({ kind: 'off', id: A.id, pk: deEl(B, A) && deEl(B, A).pk, name: '', sgOk: true, sgK: true, idk: true, ts: v - 1 }, x));
      antes({}); antes({ ts: v + 5, pk: 'B' + 'A'.repeat(87) }); antes({ ts: v + 5, sgOk: false, sgK: false, idk: false });
      const evs = await captura(E, async () => { const me = E.bi.net.me; E.bi.net.me = () => A.id; try { await E.bi.net.sendRequest(B.id, 'off', '', { ts: Date.now() }); } catch (e) {} E.bi.net.me = me; });
      for (const ev of evs) await B.bi.net._onReq(ev.content);
      await sleep(500); ok('C5_nadie_mas', deEl(B, A) && evs.length === 1, [!!deEl(B, A), evs.length]);
      const y = await captura(A, async () => { await A.bi.net.sendRequest(B.id, 'off', '', { ts: v - 1 }); }); for (const ev of y) await B.bi.net._onReq(ev.content);
      ok('C5b_uno_viejo', deEl(B, A) && y.length === 1);
      // C10: sin internet cancela y manda otra; al volver, el aviso de antes no quita la nueva
      const on = A.bi.net.online; A.bi.net.online = () => false; cancela(A, B); ok('C10a', !mia(A, B)); await sleep(1200); const at = Date.now(); A.bi.net.online = on;
      const y2 = await captura(A, async () => { await A.bi.net.sendRequest(B.id, 'off', '', { ts: at - 500 }); });
      await A.bi.addByNexoId(B.id); await sleep(3500);
      ok('C10_la_nueva_sigue', await hay(() => (deEl(B, A) || {}).rt >= at) && mia(A, B), deEl(B, A));
      for (const ev of y2) await B.bi.net._onReq(ev.content); await sleep(300); ok('C10b_aviso_tarde', y2.length === 1 && deEl(B, A) && deEl(B, A).rt >= at);
    })(), (async () => {
      // C3: C, versión anterior
      const de = C.bi._onNetRequest; C.bi._onNetRequest = function (i) { return i.kind === 'off' ? undefined : de.call(this, i); };
      await D.bi.addByNexoId(C.id); await hay(() => deEl(C, D)); cancela(D, C); ok('C3a_cancelada', !mia(D, C));
      await sleep(2500); await C.bi.acceptRequest(D.id);
      ok('C3b_me_pregunta', await hay(() => (deEl(D, C) || {}).acc === true) && !hasContact(D, C.id), [deEl(D, C), !!hasContact(D, C.id)]);
      if (deEl(D, C)) await D.bi.acceptRequest(C.id); ok('C3c_si_digo_que_si', await hay(() => (hasContact(D, C.id) || {}).publicKey && hasContact(C, D.id)));
      // C4: por el enlace de C, que agregaba solo
      const inv = C.win.__nexoInvite.create(C.id, 'Ceci'), m = /#(NX[0-9A-Z]{8})-([2-9A-HJ-NP-Z]{8})~([^\s&]+)(?:&2\.(\d{80}\.\d{39}))?/.exec(inv.link) || [];
      await E.bi.addByNexoId(C.id, m[2], m[4], 'Ceci'); await hay(() => deEl(C, E)); cancela(E, C); await sleep(2500);
      await C.bi.acceptRequest(E.id); ok('C4_enlace_me_pregunta', m[4] && await hay(() => deEl(E, C)) && !hasContact(E, C.id), [!!m[4], deEl(E, C), !!hasContact(E, C.id)]);
    })(), (async () => {
      // C9: de cerca, sin internet
      const ve = await hay(() => { const d = F.bi.foundDevices && F.bi.foundDevices.get(G.id.toUpperCase()); if (!d && !F.bi.isScanning) F.bi.startScan && F.bi.startScan(); return d; }, 30000);
      F.bi.togglePanel(); let mas = null; await hay(() => { const f = [...F.win.document.querySelectorAll('#ble-new-device > div')].find((d) => (d.querySelector('span') || {}).textContent === 'G'); mas = f && f.querySelector('button'); if (!mas && !F.bi.isScanning) click(F, F.win.document.getElementById('ble-scan-btn')); return mas; }, 40000);
      click(F, mas); const l = await hay(() => deEl(G, F), 20000); F.bi.togglePanel();
      ok('C9a_llega_de_cerca', l && deEl(G, F).near === 1, [!!ve, !!mas, deEl(G, F)]);
      cancela(F, G); ok('C9b_se_le_quita', !mia(F, G) && await hay(() => !deEl(G, F), 15000), deEl(G, F));
      await sleep(9500); ok('C9c_no_se_repite', !deEl(G, F) && !hasContact(F, G.id) && !hasContact(G, F.id));
    })()]);
    // C6: la solicitud va en vuelo; el aviso llega antes
    const ev = await captura(D, () => D.bi.addByNexoId(B.id)); await sleep(20);
    const off = await captura(D, async () => { cancela(D, B); await sleep(1500); });
    for (const x of off.concat(ev)) await B.bi.net._onReq(x.content);
    await sleep(500); ok('C6_aviso_antes', ev.length === 1 && off.length >= 1 && !deEl(B, D), [ev.length, off.length, deEl(B, D)]);
    // C7: sin internet
    await C.bi.addByNexoId(B.id); await hay(() => deEl(B, C)); const on = C.bi.net.online; C.bi.net.online = () => false; cancela(C, B); await sleep(1500);
    const sigue = !!deEl(B, C) && !mia(C, B); C.bi.net.online = on; await C.bi.net.tick();
    ok('C7_sale_al_volver', sigue && await hay(() => !deEl(B, C)), [sigue, !!deEl(B, C)]);
    // C8: caducada
    E.bi._reqSave('nexo_req_out', [{ id: B.id, at: Date.now() - 4 * 86400000, name: 'Beto' }]);
    const cad = /Caducó/.test((fila(E, B) || {}).textContent || ''); let otra = 0; const rv = E.bi.reqOtraVez; E.bi.reqOtraVez = function () { otra++; return Promise.resolve(); };
    cancela(E, B); ok('C8_caducada', cad && !mia(E, B) && await hay(() => !fila(E, B), 2000) && !otra, [cad, otra]); E.bi.reqOtraVez = rv;
    // C11: cancelada mientras salía, y no salió
    E.bi._reqSave('nexo_req_out', [{ id: B.id, at: Date.now() - 1000, name: 'Beto' }]); const p0 = E.bi.net._publish; let no; E.bi.net._publish = () => new Promise((_, f) => { no = f; });
    const sale = E.bi.addByNexoId(B.id).catch(() => {}); await hay(() => no); cancela(E, B); E.bi.net._publish = p0; no(new Error('x')); await sale;
    ok('C11_no_reaparece', !mia(E, B), mia(E, B));
  } catch (e) { ok('sin_excepcion', false, String((e && e.stack) || e)); }
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('CANCELASOLICITUD ' + JSON.stringify(r)); if (fallos.length) console.log(logs.filter((l) => /REQ|rror/.test(l)).slice(-15).join('\n'));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('CANCELASOLICITUD {"resultado":"FALLO","error":' + JSON.stringify(String(e && e.stack)) + '}'); process.exit(1); });
