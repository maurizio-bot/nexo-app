// F-216: dos personas se mandan solicitud por internet casi a la vez (cada solicitud llega cuando la mía ya salió) y una acepta antes de 30 s:
// su «sí» se frenaba en _reqFlood («mismo origen martillando») y a la otra no le aparecía. Teléfonos con la app entera y relés de mentira.
//  P1 A y B se piden a la vez, B acepta a los 5 s: a A le aparece, la confirma y quedan los dos · P2 C y D igual, aceptan los dos a la vez
//  P3 el freno sigue igual: el «sí» de quien no le pedí no pasa; P4 uno solo por solicitud mía, aunque la solicitud siga abierta; P5 lo no comprobado, tampoco
// Uso: node solicitudcruzada.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');

const buildDir = path.resolve(process.argv[2]);
const base = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true };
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
    beforeParse(win) { win.NEXO_NET_RELAYS = RELAYS; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win, bi: win.bleInterface };
}
const contactsOf = (p) => (p.bi.getBLEContacts ? p.bi.getBLEContacts() : []);
const hasContact = (p, id) => contactsOf(p).find((c) => (c.nexoId || c.deviceUUID || '').toLowerCase() === id.toLowerCase());
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await sleep(300); } return false; }

(async () => {
  const r1 = new NostrRelay(), r2 = new NostrRelay({ authRequired: true });
  RELAYS = [await r1.start(), await r2.start()];
  const radio = new Radio(), nat = ['A', 'B', 'C', 'D'].map((n, i) => new NativePhone(n, [n + n, n + n, n + n, n + n, n + n, '0' + (i + 1)].join(':'), Object.assign({}, base, { wifi: 'red' + n })));
  nat.forEach((n) => { radio.add(n); n.load(); });
  const [A, B, C, D] = await Promise.all(nat.map((n) => boot(n.name, n))), todos = [A, B, C, D];
  todos.forEach((p) => { p.id = p.bi.localNexoId.toLowerCase(); p.avisos = []; p.win.addEventListener('nexo:ble:reqIncoming', (e) => { if (e.detail && e.detail.id) p.avisos.push(e.detail.id + (e.detail.acc ? ':si' : '')); }); });
  const r = { prueba: 'solicitudcruzada' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info !== undefined ? ' ' + JSON.stringify(info).slice(0, 400) : '')); };
  const deEl = (p, q) => p.bi.pendingRequests().find((x) => x.id === q.id), sies = (p, q) => p.avisos.filter((x) => x === q.id + ':si').length;
  const cruzan = async (p, q) => { // las dos salen antes de que llegue ninguna
    await Promise.all([p.bi.addByNexoId(q.id), q.bi.addByNexoId(p.id)]);
    return waitFor(() => !!deEl(p, q) && !!deEl(q, p), 15000);
  };
  const quedan = (p, q) => waitFor(() => !!(hasContact(p, q.id) || {}).publicKey && !!(hasContact(q, p.id) || {}).publicKey && p.bi.net.canReach(q.id) && q.bi.net.canReach(p.id), 25000);
  const si = (p, q) => p.bi.net.sendRequest(q.id, 'acc', p.name, { sealTo: q.pk }); // un «sí» de verdad, firmado y sellado, sin pasar por la pantalla
  try {
    ok('en_internet', await waitFor(() => todos.every((p) => p.bi.net && p.bi.net.online()), 20000));
    // P1 y P2 a la vez (parejas que no se tocan)
    await Promise.all([(async () => {
      const cruz = await cruzan(A, B); await sleep(5000);
      await B.bi.acceptRequest(A.id);
      const llega = await waitFor(() => (deEl(A, B) || {}).acc === true, 10000);
      ok('P1a_su_si_aparece', cruz && llega, [cruz, deEl(A, B), A.avisos]);
      if (llega) await A.bi.acceptRequest(B.id);
      ok('P1b_quedan_los_dos', llega && await quedan(A, B), [!!hasContact(A, B.id), !!hasContact(B, A.id)]);
    })(), (async () => {
      const cruz = await cruzan(C, D); await sleep(5000);
      await Promise.all([C.bi.acceptRequest(D.id), D.bi.acceptRequest(C.id)]);
      ok('P2_aceptan_los_dos', cruz && await quedan(C, D) && !deEl(C, D) && !deEl(D, C), [cruz, deEl(C, D), deEl(D, C)]);
    })()]);

    A.pk = hasContact(B, A.id).publicKey;
    // P3: C le pide a A y sin que A le haya pedido nada le manda además un «sí», firmado y todo: frenado
    await C.bi.addByNexoId(A.id); const l3 = await waitFor(() => !!deEl(A, C), 15000), n3 = A.avisos.length;
    for (let i = 0; i < 3; i++) await si(C, A);
    await sleep(3000);
    ok('P3_sin_pedirle_no_pasa', l3 && A.avisos.length === n3 && !deEl(A, C).acc, [l3, A.avisos.slice(n3)]);

    // P4: D le pide a A; A también a D, y esa solicitud de A sigue abierta (de cerca: solo la cierra la llave dicha de cerca). D manda diez «sí» seguidos,
    // cada uno con su firma, y solicitudes entre medias: entra uno
    await D.bi.addByNexoId(A.id); const l4 = await waitFor(() => !!deEl(A, D), 15000), n4 = A.avisos.length;
    const visto = A.bi._reqSeen.get(D.id), abre = (at) => A.bi._reqSave('nexo_req_out', [{ id: D.id, at, near: 1 }]);
    abre(visto - 1000);
    for (let i = 0; i < 10; i++) { await si(D, A); if (i % 3 === 0) await D.bi.net.sendRequest(A.id, 'req', 'D', {}); }
    await sleep(3000);
    ok('P4a_uno_por_solicitud', l4 && sies(A, D) === 1 && A.avisos.length === n4 + 1, [l4, A.avisos.slice(n4)]);

    // P5: lo mismo sin comprobar (la firma no vale, cuenta vieja): se frena como siempre, aunque traiga la clave de la bandeja
    const n5 = A.avisos.length, pkD = deEl(A, D).pk; A.bi._reqSeen.set(D.id, Date.now()); abre(Date.now() - 1000); // otra solicitud mía: le tocaría pasar
    for (let i = 0; i < 5; i++) A.bi._onNetRequest({ kind: 'acc', id: D.id, pk: pkD, name: 'D', sgOk: false, idk: false, ts: Date.now() + i });
    const sin5 = A.avisos.length === n5;
    await si(D, A); // y la buena, detrás, entra: lo falso no le gasta el paso
    ok('P5_sin_comprobar_no_pasa', sin5 && await waitFor(() => A.avisos.length === n5 + 1, 8000), [sin5, A.avisos.slice(n5)]);
  } catch (e) { ok('sin_excepcion', false, String((e && e.stack) || e)); }
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('SOLICITUDCRUZADA ' + JSON.stringify(r)); if (fallos.length) console.log(logs.filter((l) => /REQ|sin_exc|rror/.test(l)).slice(-20).join('\n'));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('SOLICITUDCRUZADA {"resultado":"FALLO","error":' + JSON.stringify(String(e && e.message)) + '}'); process.exit(1); });
