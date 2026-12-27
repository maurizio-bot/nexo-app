// F-104: el vale llega solo al aceptar (src/ui/senal_vale.js). Tres teléfonos por internet, con los relés de mentira y la app entera.
//  P1 A le pide a B por ID a secas: la solicitud va sin vale; al quedar los dos, el contacto de B tiene el vale de A · P2 a nadie se le abre nada
//  de más, no se empieza de nuevo el cifrado y se siguen escribiendo · P3 sale una vez, y ninguna si la solicitud ya llevaba la clave · P4 los dos se piden por ID:
//  cada uno tiene el vale del otro · P5 sin poder salir al confirmar, sale luego · P7 agregado antes por
//  una tarjeta: también llega · P8 si no sale, se espera cada vez más · P9 a quien tengo bloqueado se lo guardo sin decir nada · P6 una aceptación con vale de quien no tengo no abre nada
// Uso: node senalacepta.js <dir_build>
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
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base, { wifi: 'casa' }));
  const nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, { wifi: 'oficina' }));
  const nC = new NativePhone('C', 'CC:CC:CC:CC:CC:03', Object.assign({}, base, { wifi: 'calle' }));
  [nA, nB, nC].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA), B = await boot('B', nB), C = await boot('C', nC);
  const idA = A.bi.localNexoId.toLowerCase(), idB = B.bi.localNexoId.toLowerCase(), idC = C.bi.localNexoId.toLowerCase();
  const r = { prueba: 'senalacepta' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info !== undefined ? ' ' + JSON.stringify(info).slice(0, 300) : '')); };
  const vaDe = (p, id) => { const c = hasContact(p, id); return (c && c.va) || null; }, bandeja = (p) => p.bi.pendingRequests().map((x) => x.id);
  // lo que manda cada uno a los buzones de solicitudes, y lo que deja de poder salir
  const sale = [], corta = new Set(); [A, B, C].forEach((p) => { const f = p.bi.net.sendRequest; p.bi.net.sendRequest = function(to, t, n, x) { if (corta.has(p)) return Promise.reject(Object.assign(new Error('sin red'), { code: 'NET_DOWN' })); sale.push(p.name + String(to).toLowerCase().slice(-2) + t); return f.call(this, to, t, n, x); }; });
  const cuantas = (p, id, t) => sale.filter((x) => x === p.name + id.slice(-2) + t).length, aviso = { A: 0, B: 0, C: 0 };
  [A, B, C].forEach((p) => p.win.addEventListener('nexo:ble:reqIncoming', (e) => { if (e.detail && e.detail.id) aviso[p.name]++; }));
  const pide = async (p, q, idP, idQ, x) => { await p.bi.addByNexoId(idQ, x && x.ic, x && x.x).catch((e) => logs.push('[' + p.name + '] add ' + e.message)); return waitFor(() => bandeja(q).includes(idP), 15000); };
  const parte = async (pk) => { const I = await require('./srcmod').importSrc('ui/invite.js'); return { ic: 'ABCDEFGH', x: I.pkToDigits(pk) + '.' + '1'.repeat(39) }; };
  try {
    ok('en_internet', await waitFor(() => A.bi.net && A.bi.net.online() && B.bi.net.online() && C.bi.net.online(), 20000));
    ok('P1a_llega_sin_vale', await pide(A, B, idA, idB) && !B.bi.pendingRequests()[0].va);
    await B.bi.acceptRequest(idA); await waitFor(() => bandeja(A).includes(idB), 20000); const antesB = aviso.B, sin = !!hasContact(B, idA) && !vaDe(B, idA);
    await A.bi.acceptRequest(idB);
    const llego = await waitFor(() => !!vaDe(B, idA), 12000), v = vaDe(B, idA), kA = (hasContact(B, idA) || {}).publicKey;
    ok('P1b_al_confirmar_llega_el_vale', sin && llego && v.k === kA && !!v.s && !!v.f, [sin, v]);
    const ven = await waitFor(() => A.bi.net.canReach(idB) && B.bi.net.canReach(idA), 40000); await sleep(1500);
    const reini = logs.filter((l) => /agregado_otra_vez/.test(l)).length;
    ok('P2_nada_de_mas_en_pantalla', ven && aviso.B === antesB && bandeja(B).length === 0 && bandeja(A).length === 0 && reini === 0 && B.bi.pendingRequests().length === 0, [ven, aviso, bandeja(A), bandeja(B)]);
    ok('P3a_una_vez_y_sin_vuelta', cuantas(A, idB, 'acc') === 1 && cuantas(A, idB, 'req') === 1 && cuantas(B, idA, 'acc') === 1 && !(hasContact(A, idB) || {}).vp, sale);
    ok('P3b_a_quien_no_pidio_nada_no', !vaDe(A, idB));

    // con el enlace de A: su clave va en él desde el principio
    const inv = await parte(kA); const l0 = sale.length; const conK = inv && await pide(C, A, idC, idA, inv); const e = A.bi.pendingRequests().find((x) => x.id === idC) || {}; const traia = !!e.va;
    if (conK) await A.bi.acceptRequest(idC); await waitFor(() => !!hasContact(C, idA) || bandeja(C).includes(idA), 20000); if (!hasContact(C, idA)) await C.bi.acceptRequest(idA).catch(() => {});
    A.bi.net.senalPide(); C.bi.net.senalPide(); await sleep(2500);
    ok('P3c_con_su_clave_no_sale_de_mas', !!conK && traia && !!vaDe(A, idC) && !!hasContact(C, idA) && cuantas(C, idA, 'acc') === 0 && !(hasContact(C, idA) || {}).vp, [conK, traia, sale.slice(l0)]);

    // B le pide a C por ID y C, sin aceptarla, también a B: el «sí» de B lleva el vale que faltaba, y no salen dos
    const l4 = sale.length; const lleg = await pide(B, C, idB, idC); await pide(C, B, idC, idB); const sin4 = !(C.bi.pendingRequests().find((x) => x.id === idB) || { va: 1 }).va; await B.bi.acceptRequest(idC);
    const acc4 = await waitFor(() => C.bi.pendingRequests().some((x) => x.id === idB && x.acc), 15000); await C.bi.acceptRequest(idB).catch(() => {});
    ok('P4_los_dos_a_la_vez', lleg && sin4 && acc4 && await waitFor(() => !!vaDe(C, idB) && !!vaDe(B, idC) && !(hasContact(B, idC) || {}).vp, 8000) && sale.slice(l4).filter((x) => /acc$/.test(x)).length === 1, [lleg, sin4, acc4, sale.slice(l4)]);
    // C se lo debe a B y no hay red: sigue apuntado y sale cuando la haya
    const pon = (p, id, f) => { const l = p.win.vaultLoadContacts(); l.filter((c) => String(c.nexoId || c.deviceUUID).toLowerCase() === id).forEach(f); p.win.vaultSaveContacts(l); };
    pon(B, idC, (c) => { delete c.va; }); pon(C, idB, (c) => { c.vp = Date.now() - 120000; }); corta.add(C); C.bi.net.senalPide(); await sleep(600); const falta = (hasContact(C, idB) || {}).vp > 0 && !vaDe(B, idC);
    corta.clear(); C.bi.net.senalPide(); ok('P5_sin_red_sale_luego', falta && await waitFor(() => !!vaDe(B, idC) && !(hasContact(C, idB) || {}).vp, 10000), [falta, sale.slice(l4)]);

    // P8: el relé no lo admite: no se insiste en cada repaso. Y si el vale no se puede hacer, no sale una aceptación de más
    pon(C, idB, (c) => { c.vp = Date.now() - 120000; }); const l8 = sale.length, f8 = C.bi.net._publish; C.bi.net._publish = async () => { throw new Error('lleno'); }; for (let i = 0; i < 6; i++) { C.bi.net.senalPide(); await sleep(250); }
    C.bi.net._publish = f8; const veces = sale.slice(l8).filter((x) => x === 'C' + idB.slice(-2) + 'acc').length, debe8 = (hasContact(C, idB) || {}).vp > 0; pon(C, idB, (c) => { delete c.vp; });
    ok('P8_si_no_sale_se_espera', veces === 1 && debe8, [veces, debe8]);
    // P7: C le pide a A (que ya no lo tiene) por ID, y antes del «sí» lo agrega por una tarjeta de otro
    const kC = hasContact(B, idC).publicKey, borra = (p, id) => p.win.vaultSaveContacts(p.win.vaultLoadContacts().filter((c) => String(c.nexoId || c.deviceUUID).toLowerCase() !== id)); borra(C, idA); borra(A, idC); if (C.bi._kxPeers) C.bi._kxPeers.delete(idA); const l7 = sale.length;
    C.bi._reqSave('nexo_req_out', [{ id: idA, at: Date.now() }]); C.bi.addSharedContacts([{ nexoId: idA, name: 'A', publicKey: kA, nt: 1 }], null); A.bi.addSharedContacts([{ nexoId: idC, name: 'C', publicKey: kC, nt: 1 }], null);
    pon(C, idA, (c) => { c.sinMi = Date.now() - 5000; c.sinMiAt = c.sinMi; }); // y entre medias supo que A no lo tenía
    C.bi._onNetRequest({ kind: 'acc', id: idA, pk: kA, name: 'A', n3: true, sgOk: true, sgK: true, idk: true, sealed: true, ts: Date.now() });
    ok('P7_agregado_por_tarjeta_tambien', await waitFor(() => !!vaDe(A, idC), 8000) && cuantas(C, idA, 'acc') === 1, sale.slice(l7));
    // P9: B tiene a C bloqueado cuando le llega
    const vC = vaDe(B, idC); pon(B, idC, (c) => { delete c.va; }); B.win.__nexoBlock.set(idC, true, 'C'); const n9 = sale.length;
    B.bi._onNetRequest({ kind: 'acc', id: idC, pk: kC, name: 'C', n3: true, n4: true, va: vC, sgOk: true, sgK: true, idk: true, sealed: true, ts: Date.now() }); await sleep(200); const g9 = !!vaDe(B, idC), sigue = B.win.__nexoBlock.isBlocked(idC); B.win.__nexoBlock.set(idC, false);
    ok('P9_bloqueado_se_guarda', !!vC && g9 && sigue && bandeja(B).length === 0 && sale.slice(n9).filter((x) => x[0] === 'B').length === 0, [!!vC, g9, sigue, sale.slice(n9)]);

    // B borra a A sin que A lo sepa todavía: su aceptación con vale no le abre una solicitud
    const nB = aviso.B; const ev = { kind: 'acc', id: idA, pk: kA, name: 'A', n3: true, n4: true, va: v, sgOk: true, sgK: true, idk: true, sealed: true, ts: Date.now() };
    const todos = B.win.vaultLoadContacts(); B.win.vaultSaveContacts(todos.filter((c) => String(c.nexoId || c.deviceUUID).toLowerCase() !== idA)); const fuera = !hasContact(B, idA);
    B.bi._onNetRequest(ev); await sleep(300); ok('P6_de_quien_no_tengo_no_abre_nada', fuera && bandeja(B).length === 0 && aviso.B === nB, [fuera, bandeja(B)]);
  } catch (e) { ok('sin_excepcion', false, String((e && e.stack) || e)); }
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('SENALACEPTA ' + JSON.stringify(r)); if (fallos.length) console.log(logs.slice(-25).join('\n'));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('SENALACEPTA {"resultado":"FALLO","error":' + JSON.stringify(String(e && e.message)) + '}'); process.exit(1); });
