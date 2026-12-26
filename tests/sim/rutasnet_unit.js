// F-191 (datos «resto»). El anuncio de rutas ('rt') salía cada 30 s a CADA vecino, también a los que solo están por internet: con un contacto en
// línea, ~0,5 MB por hora de sobres guardados en los relés, que además se vuelven a bajar enteros en cada reconexión. Por Bluetooth y Wi-Fi sigue igual.
// Por internet: al momento si algo cambia, y si no, cada 5 min; las rutas que da un vecino así valen 11 min. Dos teléfonos de verdad (el módulo real),
// con el reloj de la prueba: nada depende del de la máquina. Uso: node rutasnet_unit.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod'), { JSDOM } = require('jsdom');
const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://localhost/' });
global.window = dom.window; global.document = dom.window.document; global.localStorage = dom.window.localStorage;
for (const k of ['navigator', 'HTMLElement', 'Node', 'CustomEvent', 'Event', 'MutationObserver', 'getComputedStyle']) { try { if (!(k in global)) global[k] = dom.window[k]; } catch (e) { /* */ } }
(async () => {
  const M = await importSrc('ui/ble_relay.js'), fallos = [], chk = (c, m) => { if (!c) fallos.push(m); };
  let ahora = 1800000000000; Date.now = () => ahora;
  const A = 'nxaaaa0001', B = 'nxbbbb0001', C = 'nxcccc0001', D = 'nxdddd0001', mac = (d) => d.toLowerCase().replace(/[^0-9a-z]/g, '');
  const tel = (yo, vec) => { // vec: vecino → dirección
    const t = { salen: [], falla: false, vec: new Map(vec) };
    const st = () => new Map(Array.from(t.vec.values()).map((d) => [d, { state: 'ready_to_chat' }]));
    t.ble = { get _deviceStates() { return st(); }, _getDeviceState: (d) => st().get(d), get _macToNexoId() { return new Map(Array.from(t.vec).map(([n, d]) => [mac(d), n])); }, _linkIdFail: new Map(), getBLEContacts: () => [], localNexoId: yo, net: { canReach: () => true },
      _sendMessageNative: (d, p) => { const j = JSON.parse(p); if (j.type !== 'rt') return Promise.resolve(); t.salen.push([d, j]); if (t.falla) return Promise.reject(new Error('x')); if (t.otro && t.otro[d]) t.otro[d](j); return Promise.resolve(); } };
    t.rel = M.createRelay(t.ble); t.rel.me = () => yo; t.rel.canRelay = () => true; t.rel._scheduleAdvertise = () => { t.pide = true; }; t.rel._flushQueue = () => {}; t.rel.discover = () => {};
    return t;
  };
  const a = tel(A, [[B, 'net:' + B], [C, 'AA:00:00:00:00:0C']]), b = tel(B, [[A, 'net:' + A]]);
  a.otro = { ['net:' + B]: (j) => b.rel._handleRouteAd(j, 'net:' + A) }; b.otro = { ['net:' + A]: (j) => a.rel._handleRouteAd(j, 'net:' + B) };
  a.rel.capable.add(B); a.rel.capable.add(C); b.rel.capable.add(A);
  const vuelta = async (ms) => { ahora += ms; for (const t of [a, b]) t.rel._periodic(); for (const t of [a, b]) if (t.pide) { t.pide = false; t.rel._advertise(); } await new Promise((r) => setImmediate(r)); };
  const cuantos = (t, d) => t.salen.filter((x) => x[0] === d).length;
  await vuelta(1000); await vuelta(30000);
  a.salen = []; b.salen = []; let siempre = true;
  for (let i = 0; i < 40; i++) { await vuelta(30000); const s = b.rel.routes.get(C); if (!s || s.via !== A || !b.rel.nextHop(C)) siempre = false; }
  const r = { por_internet: cuantos(a, 'net:' + B), por_bluetooth: cuantos(a, 'AA:00:00:00:00:0C'), siempre };
  chk(r.por_internet >= 3 && r.por_internet <= 5, 'R1 en 20 min, por internet, uno cada 5 min (' + r.por_internet + ')');
  chk(r.por_bluetooth === 40, 'R2 por Bluetooth sigue cada 30 s (' + r.por_bluetooth + ')');
  chk(siempre, 'R3 la ruta que da por internet no se pierde entre un anuncio y otro');
  // R4: algo cambia → sale en la primera vuelta, y al otro le llega
  a.salen = []; a.vec.set(D, 'AA:00:00:00:00:0D'); a.rel.onLinkChange(); await vuelta(300); chk(cuantos(a, 'net:' + B) === 1 && b.rel.routes.has(D), 'R4 un vecino nuevo se anuncia al momento');
  a.vec.delete(D); a.rel.onLinkChange(); await vuelta(300); chk(!b.rel.routes.has(D), 'R4b y si se va, la ruta se quita al momento');
  // R5: el que no se pudo mandar se repite en la vuelta siguiente
  a.vec.set(D, 'AA:00:00:00:00:0D'); a.rel.onLinkChange(); a.falla = true; await vuelta(300); a.falla = false; a.salen = []; await vuelta(30000); chk(cuantos(a, 'net:' + B) === 1 && b.rel.routes.has(D), 'R5 uno que falló sale otra vez a los 30 s');
  // R6: cae el enlace y vuelve → se anuncia de nuevo
  const net = a.vec.get(B); a.vec.delete(B); a.rel.onLinkChange(); await vuelta(300); a.vec.set(B, net); a.salen = []; a.rel.onLinkChange(); await vuelta(300); chk(cuantos(a, 'net:' + B) === 1, 'R6 al volver el enlace se anuncia');
  // R10: el otro vuelve a abrir la app (el enlace por internet no cae): sin memoria de lo mío, se le dice ya y no a los 5 min
  await vuelta(30000); const b2 = tel(B, [[A, 'net:' + A]]); b2.rel.capable.add(A); b2.otro = b.otro; a.otro['net:' + B] = (j) => b2.rel._handleRouteAd(j, 'net:' + A); b2.rel._periodic(); await vuelta(300); chk(b2.rel.routes.has(C), 'R10 si el otro reabre la app, tiene las rutas en la primera vuelta');
  // R7: un vecino que no dice que aguanta (app de antes) lo recibe cada 30 s, como hasta ahora
  const v = tel(A, [[B, 'net:' + B]]); v.rel.capable.add(B); for (let i = 0; i < 10; i++) { ahora += 30000; v.rel._periodic(); await new Promise((r) => setImmediate(r)); } chk(v.salen.length === 10, 'R7 a una app de antes, cada 30 s (' + v.salen.length + ')');
  // R8: lo que da una app de antes caduca como siempre
  v.rel._handleRouteAd({ type: 'rt', from: B, r: { [C]: 1 }, d: [] }, 'net:' + B); chk(v.rel.routes.has(C), 'R8a se guarda'); ahora += 100000; v.rel._periodic(); chk(!v.rel.routes.has(C), 'R8b y sin renovar caduca a los 95 s');
  // R9: el de internet que deja de renovar, a los 11 min
  b.rel._handleRouteAd({ type: 'rt', from: A, r: { [C]: 1 }, d: [], l: 1 }, 'net:' + A); ahora += 670000; b.rel._periodic(); chk(!b.rel.routes.has(C), 'R9 sin renovar en 11 min, caduca');
  // Lectura en frío 26-12. R11: el enlace se cayó solo para uno (borra lo del otro) → al volver, el otro repite lo suyo una vez y no rebotan
  const p = tel(A, [[B, 'net:' + B], [C, 'AA:00:00:00:00:0C']]), q = tel(B, [[A, 'net:' + A], [D, 'AA:00:00:00:00:0D']]);
  p.otro = { ['net:' + B]: (j) => q.rel._handleRouteAd(j, 'net:' + A) }; q.otro = { ['net:' + A]: (j) => p.rel._handleRouteAd(j, 'net:' + B) }; [B, C].forEach((n) => p.rel.capable.add(n)); [A, D].forEach((n) => q.rel.capable.add(n));
  const vv = async (ms) => { ahora += ms; for (const t of [p, q]) if (t.pide) { t.pide = false; t.rel._advertise(); } await new Promise((r) => setImmediate(r)); };
  p.rel._periodic(); q.rel._periodic(); for (let i = 0; i < 4; i++) await vv(300);
  const habia = p.rel.routes.has(D); p.vec.delete(B); p.rel.onLinkChange(); await vv(300); const borro = !p.rel.routes.has(D); p.vec.set(B, 'net:' + B); p.salen = []; q.salen = []; p.rel.onLinkChange(); for (let i = 0; i < 6; i++) await vv(300);
  chk(habia && borro && p.rel.routes.has(D), 'R11 al volver recupera las rutas del otro'); chk(cuantos(q, 'net:' + A) === 1 && cuantos(p, 'net:' + B) <= 2, 'R11b sin rebotar (' + cuantos(q, 'net:' + A) + ',' + cuantos(p, 'net:' + B) + ')');
  // R12: cae la ruta que sustituyó a otra buena → vuelve la otra ya; R13: la que su vecino ya retiró, no; R14: una respuesta no recorta el plazo
  const E = 'nxeeee0001', z = tel(A, [[B, 'net:' + B], [E, 'net:' + E]]), ad = (de, r) => z.rel._handleRouteAd({ type: 'rt', from: de, r, d: [], l: 1, s: 1 }, 'net:' + de); z.rel.capable.add(B); z.rel.capable.add(E);
  ad(B, { [C]: 2 }); ad(E, { [C]: 1 }); const de = (z.rel.routes.get(C) || {}).via; ad(E, {}); chk(de === E && (z.rel.routes.get(C) || {}).via === B, 'R12 vuelve la ruta del otro vecino');
  ad(E, { [C]: 1 }); ad(B, {}); ad(E, {}); chk(!z.rel.routes.has(C) && !(z.rel._rtAlts.get(C) || new Map()).size, 'R13 la retirada no queda de alternativa');
  ad(B, { [C]: 1 }); z.rel._rtOffer(C, B, 2, ahora); ahora += 120000; const alt = z.rel._rtAlts.get(C).get(B); chk(ahora - alt.ts < (alt.ttl || 95000), 'R14 una respuesta no recorta el plazo del anuncio');
  // Segunda lectura en frío 26-12. R15: un anuncio viejo que un relé da después del nuevo no pone la ruta que ya no está (ni quita la que está)
  const F = 'nxffff0001', w = tel(A, [[B, 'net:' + B], [E, 'net:' + E]]), aw = (de, r, ts) => w.rel._handleRouteAd({ type: 'rt', from: de, r, d: [], l: 1, s: 1, ts }, 'net:' + de); w.rel.capable.add(B); w.rel.capable.add(E);
  aw(B, { [C]: 1 }, ahora - 60000); aw(B, { [D]: 1 }, ahora); aw(B, { [C]: 1 }, ahora - 60000); chk(!w.rel.routes.has(C) && w.rel.routes.has(D), 'R15 el anuncio viejo no manda');
  ahora += 1000; aw(B, { [C]: 1 }, ahora - 3600000); chk(w.rel.routes.has(C), 'R15b pero si el otro atrasó su reloj, sí');
  // R16: era vecino directo y se va: si otro ya había ofrecido camino hasta él, vuelve ese al momento
  w.vec.set(F, 'AA:00:00:00:00:0F'); w.rel.onLinkChange(); w.rel._rtOffer(F, E, 2, ahora, 660000, false); w.rel.routes.delete(F); w.vec.delete(F); w.rel.onLinkChange(); chk((w.rel.routes.get(F) || {}).via === E, 'R16 se va el vecino directo y queda el camino por otro');
  // R17: lo que cambió sale otra vez en la vuelta siguiente (por si el primero se perdió) y ya no más. R18: mientras se habla, cada 30 s; callados, cada 5 min
  const h = tel(A, [[B, 'net:' + B], [C, 'AA:00:00:00:00:0C']]); let hablan = false; h.ble.net.charlaCon = () => hablan; h.rel.capable.add(B); h.rel._handleRouteAd({ type: 'rt', from: B, r: {}, d: [], l: 1, s: 1, ts: ahora }, 'net:' + B);
  const hv = async (n) => { for (let i = 0; i < n; i++) { ahora += 30000; h.rel._periodic(); await new Promise((r) => setImmediate(r)); } return cuantos(h, 'net:' + B); };
  await hv(12); h.vec.set(D, 'AA:00:00:00:00:0D'); h.rel.onLinkChange(); h.salen = []; const dos = await hv(5); chk(dos === 2, 'R17 el cambio sale dos veces y calla (' + dos + ')');
  hablan = true; h.salen = []; const ch = await hv(10); chk(ch === 10, 'R18 hablando, cada 30 s (' + ch + ')'); hablan = false; h.salen = []; const ca = await hv(10); chk(ca <= 2, 'R18b callados, cada 5 min (' + ca + ')');
  console.log('RUTASNET ' + JSON.stringify({ resultado: fallos.length ? 'FALLA' : 'OK', r, fallos })); process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('RUTASNET ' + JSON.stringify({ resultado: 'ERROR ' + String(e && e.stack || e).slice(0, 500) })); process.exit(1); });
