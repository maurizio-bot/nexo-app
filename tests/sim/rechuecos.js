// Recuperar la cuenta en un sitio con varios Nexbeat desconocidos cerca (25-12): las conexiones de paso son 3, y cada una se quedaba con quien ya se
// había preguntado, aunque no guardara nada y no fuera a contestar. Los contactos que sí guardan una parte no llegaban a conectarse.
//  H1 con 6 desconocidos delante, se llega a los 2 que guardan una parte   H2 al que contestó (la persona está escribiendo el código) no se le suelta en 10 min
//  H3 sin nadie esperando hueco, al que aún no contesta tampoco se le suelta   H4 al que se le corta el enlace antes de contestar se le vuelve a llamar enseguida
//  H5 lo mismo que H1 con los contactos anónimos, que solo dicen quiénes son al conectar   H6 el que duerme y contesta más tarde también entra
// El enrutador y la recuperación de verdad; la radio, el reloj y las vueltas de 4 s, a mano. Uso: node rechuecos.js
'use strict';
const { importSrc } = require('./srcmod');
const { JSDOM } = require('jsdom');
const w = new JSDOM('<!doctype html><body></body>', { url: 'https://localhost/' }).window;
global.window = w; global.document = w.document; global.localStorage = w.localStorage; global.CustomEvent = w.CustomEvent;
const disco = new Map(); try { Object.defineProperty(w, 'crypto', { value: globalThis.crypto, configurable: true }); } catch (e) {}
w.Capacitor = global.Capacitor = { Plugins: { NexoBLE: { loadFromFile: async ({ filename: f }) => ({ exists: disco.has(f), content: disco.get(f) }), saveToFile: async ({ filename: f, content }) => { disco.set(f, content); return {}; } } } };
(async () => {
  const lg = console.log; console.log = console.warn = () => {};
  const { BleRelay } = await importSrc('ui/ble_relay.js'), { fenixRecMixin } = await importSrc('fenix/fenix_rec.js');
  const E = await importSrc('vault/e2e_crypto.js'); await E.initE2E(); if (!E.e2eMyPublicKey()) throw new Error('sin mi clave');
  let now = 5000000; Date.now = () => now; const st0 = setTimeout; let vuelta = null;
  global.setTimeout = (fn, ms) => { if (ms === 4000) { vuelta = fn; return 1; } return st0(fn, ms); };
  const ok = {}, info = {}, quieto = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
  // gente: [letra, 'nada' | 'guarda' | ms que tarda en despertar]; anon: los que guardan van sin NEXO ID a la vista
  const monta = (gente, anon) => {
    const x = { pedidos: {}, contesta: {}, listo: new Set(), quiere: [], drops: [], muertos: new Set() }, dev = (i) => 'AA:BB:CC:DD:EE:' + String(10 + i), t0 = now, nx = (l) => 'nx' + l.repeat(8);
    const rel = x.rel = Object.create(BleRelay.prototype);
    Object.assign(rel, { transient: new Map(), anon: new Map(), nearby: new Map(), neighbors: new Map(), anonKnown: new Map(), routes: new Map(), queue: [], _passFail: new Map(), _connecting: new Map() });
    rel._isContact = () => false; rel._isReady = (d) => x.listo.has(d); rel._nativeOwner = () => ''; rel._scan = () => {}; rel._passOk = () => true; rel._passTry = () => true;
    rel.ble = { relay: rel, nativePlugin: {}, _macToNexoId: new Map(), _linkPassWant: (d) => { x.quiere.push(d); }, _linkPassDrop: (d) => { x.listo.delete(d); x.drops.push(d); }, linkPassVivo: () => false,
      _identifyNearby: (d) => { if (!x.listo.has(d)) rel._connectAnon(d); }, _getDeviceState: () => null };
    const quien = {}; x.nx = nx;
    gente.forEach(([l, q], i) => { quien[dev(i)] = [nx(l), q]; if (anon && q !== 'nada') rel.anon.set('anon:' + i, { deviceId: dev(i), tok: 't' + i, ts: now, rssi: -50 }); else rel.nearby.set(nx(l), { deviceId: dev(i), ts: now, rssi: -50 }); });
    const f = x.f = Object.assign({}, fenixRecMixin, { cfg: { t: 4 }, ble: rel.ble, peers: new Map(), recovery: null, ent: null, _readyDevice: () => null, _askNetPending() {}, _recoveryEvent() {}, _recBest: () => '', me: () => 'nxzzzzzzzz' });
    f._ctl = (d, o) => { const [n, q] = quien[d]; if (o.type !== 'fq' || !x.listo.has(d)) return; x.pedidos[n] = (x.pedidos[n] || 0) + 1; const despierta = q === 'guarda' ? 0 : q === 'nada' ? Infinity : q; if (now - t0 >= despierta && !x.muertos.has(d)) { f.recovery.fq = f.recovery.fq || {}; f.recovery.fq[n] = { c: 1 }; x.contesta[n] = x.contesta[n] || now - t0; } };
    x.dev = (l) => Object.keys(quien).find((d) => quien[d][0] === nx(l));
    x.pasa = async (ms) => {
      for (let q = 0; q < ms; q += 4000) {
        // la radio: lo pedido queda listo en la vuelta siguiente, y al conectar cada uno dice quién es
        x.quiere.splice(0).forEach((d) => { if (!Array.from(rel.transient.values()).some((t) => t.deviceId === d)) return; x.listo.add(d); const n = quien[d][0]; f.peers.set(n, 1);
          Array.from(rel.anon.keys()).forEach((k) => { if (rel.anon.get(k).deviceId !== d) return; rel.anon.delete(k); rel.nearby.set(n, { deviceId: d, ts: now, rssi: -50 }); const t = rel.transient.get(Array.from(rel.transient.keys()).find((z) => rel.transient.get(z).deviceId === d)); Array.from(rel.transient.keys()).forEach((z) => { if (rel.transient.get(z).deviceId === d) rel.transient.delete(z); }); rel.transient.set(n, t); }); });
        now += 4000; rel.nearby.forEach((n) => { n.ts = now; }); rel.anon.forEach((n) => { n.ts = now; });
        const v = vuelta; vuelta = null; if (v) v(); await quieto();
      }
    };
    f.startRecovery('T'); return x;
  };
  const seis = 'abcdef'.split('').map((l) => [l, 'nada']), caso = async (n, fn) => { vuelta = null; try { const v = await fn(); ok[n] = v === true; if (v !== true) info[n] = v; } catch (e) { ok[n] = false; info[n] = String((e && e.stack) || e).slice(0, 400); } };
  await caso('H1_llega_a_quien_guarda', async () => { const x = monta(seis.concat([['g', 'guarda'], ['h', 'guarda']])); await x.pasa(180000); return (!!x.contesta[x.nx('g')] && !!x.contesta[x.nx('h')]) || [x.pedidos, x.contesta]; });
  await caso('H2_al_que_contesto_no_se_le_suelta', async () => { const x = monta([['g', 'guarda']].concat(seis)); await x.pasa(600000); return (!!x.contesta[x.nx('g')] && x.drops.indexOf(x.dev('g')) < 0 && x.listo.has(x.dev('g'))) || [x.contesta, x.drops.length]; });
  await caso('H3_sin_nadie_esperando_no_se_suelta', async () => { const x = monta(seis.slice(0, 2)); await x.pasa(600000); return x.drops.length === 0 || x.drops.length; });
  await caso('H4_enlace_cortado_antes_de_contestar', async () => { const x = monta([['g', 'guarda']]); x.muertos.add(x.dev('g')); await x.pasa(12000); const a = x.pedidos[x.nx('g')]; x.listo.clear(); x.rel.transient.clear(); x.rel._connecting.clear(); x.muertos.clear(); await x.pasa(12000); return (a === 1 && x.listo.has(x.dev('g'))) || [a, x.pedidos]; });
  await caso('H5_anonimos', async () => { const x = monta(seis.concat([['g', 'guarda'], ['h', 'guarda']]), true); await x.pasa(180000); return (!!x.contesta[x.nx('g')] && !!x.contesta[x.nx('h')]) || [x.pedidos, x.contesta]; });
  await caso('H6_el_que_despierta_tarde', async () => { const x = monta([['g', 90000]].concat(seis)); await x.pasa(600000); return !!x.contesta[x.nx('g')] || [x.pedidos, x.contesta]; });
  const FALLOS = Object.keys(ok).filter((k) => !ok[k]); console.log = lg;
  console.log('RECHUECOS ' + JSON.stringify({ prueba: 'rechuecos', ok, FALLOS, info })); process.exit(FALLOS.length ? 1 : 0);
})().catch((e) => { process.stdout.write('RECHUECOS ' + JSON.stringify({ prueba: 'rechuecos', FALLOS: ['error'], error: String((e && e.stack) || e).slice(0, 600) }) + '\n'); process.exit(1); });
