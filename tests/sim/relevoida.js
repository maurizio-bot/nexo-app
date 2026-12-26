// F-212: con la app detrás escuchaban los relés la app y el teléfono a la vez. Con el NetLink real y relés de mentira:
//  S1 el teléfono confirma 3 → la app espera su plazo y queda con 0 conexiones, y sus latidos no las reabren;
//  S2 confirma 1, no confirma o no contesta al soltar → no suelta;  S4 con llamada, archivo, puente o algo en vuelo no suelta, y al acabar sí;
//  S5 el teléfono baja de 2 relés, para o no contesta → reabre;  S6 vuelve a los 2 s de soltar → conexiones y suscripción otra vez.
// (S3, un texto en pleno cambio, necesita dos teléfonos: aparte.) Los 30 s se adelantan a mano: la prueba no espera al reloj. Uso: node relevoida.js
'use strict';
const { importSrc } = require('./srcmod'); const { NostrRelay } = require('./nostr_relay');
(async () => {
  const r = { prueba: 'relevoida' }, st = new Map(), sleep = (ms) => new Promise((s) => setTimeout(s, ms)), espera = async (f, ms) => { const t = Date.now(); while (Date.now() - t < ms) { if (f()) return true; await sleep(10); } return false; };
  global.localStorage = { getItem: (k) => (st.has(k) ? st.get(k) : null), setItem: (k, v) => st.set(k, String(v)), removeItem: (k) => st.delete(k) };
  const olog = console.log; console.log = console.warn = () => {};
  let oyen = [], vis = 'visible'; global.document = { get visibilityState() { return vis; }, addEventListener: (t, f) => { if (t === 'visibilitychange') oyen.push(f); }, removeEventListener() {}, getElementById: () => null, querySelectorAll: () => [] };
  // el plazo de 30 s de la app: se guarda y lo dispara la prueba
  const real = global.setTimeout; let plazo = null; global.setTimeout = function (f, ms, ...a) { if (ms !== 30000) return real(f, ms, ...a); const t = real(() => {}, 0); plazo = f; return t; };
  const vence = async () => { const f = plazo; plazo = null; if (f) { f(); await sleep(50); } return !!f; }; // la respuesta del teléfono de mentira es inmediata
  global.window = {}; const { NetLink } = await importSrc('net/net_link.js');
  const pon = (v) => { vis = v; oyen.forEach((f) => f()); };
  const caso = async (n, prueba) => {
    vis = 'visible'; plazo = null; const rel = [new NostrRelay(), new NostrRelay(), new NostrRelay()], urls = []; for (const x of rel) urls.push(await x.start()); window.NEXO_NET_RELAYS = urls; oyen = [];
    const nat = { corre: true, listos: 0, llamada: false, mudo: false, dice: () => {} };
    const estado = () => ({ corre: nat.corre, listos: nat.listos, llamada: nat.llamada });
    const pl = { saveToFile: async () => ({}), loadFromFile: async () => ({ exists: false }), addListener: (e, f) => { if (e === 'onNetBgEscucha') nat.dice = () => f(estado()); }, netBgConfig: async () => ({}), netBgDrain: async () => ({ events: [] }), netBgSuelta: async () => ({ seguia: true }), netBgEscucha: async () => { if (nat.mudo) throw new Error('mudo'); return estado(); } };
    window.Capacitor = { Plugins: { NexoBLE: pl } }; global.Capacitor = window.Capacitor;
    const ble = { localNexoId: 'nxa0000001', getBLEContacts: () => [], _blobIn: new Map(), ackSystem: { _blobOutRunning: new Map() } }, net = new NetLink(ble); net._helloAll = () => {};
    const abiertas = () => net._openCount(), enRele = () => rel.reduce((s, x) => s + Array.from(x.wss.clients).filter((c) => c.readyState === 1).length, 0);
    const suscrita = () => Array.from(net.relays.values()).filter((x) => x.open && x.sub && x.liveSub === x.sub).length === 3;
    await net.init(); await net.tick(); if (!await espera(suscrita, 15000)) throw new Error(n + ': no arrancó');
    net._refreshTags = async () => false; // sin contactos, al ocultarse no quedaría nada que escuchar y cerraría por eso: siguen las etiquetas de ahora
    pon('hidden'); r[n] = await prueba({ net, nat, ble, abiertas, enRele, suscrita, suelto: async () => { nat.listos = 3; nat.dice(); await vence(); return abiertas() === 0; } });
    oyen = []; net._closeAll(); net.relays.forEach((x) => { x.retryAt = Date.now() + 9e6; }); clearInterval(net._timer); rel.forEach((x) => x.stop());
  };
  await caso('S1', async (c) => { c.nat.listos = 3; c.nat.dice(); const antes = c.abiertas() === 3; await vence(); await espera(() => c.enRele() === 0, 5000); await c.net.tick(); await c.net.tick(); await sleep(300); r.S1_conexiones = c.enRele(); return antes && c.abiertas() === 0 && c.enRele() === 0; });
  await caso('S2', async (c) => { await vence(); const nada = c.abiertas() === 3; c.nat.listos = 1; c.nat.dice(); await vence(); const una = c.abiertas() === 3; c.nat.listos = 3; c.nat.dice(); c.nat.mudo = true; await vence(); return nada && una && c.abiertas() === 3; });
  await caso('S4', async (c) => {
    const no = async (pone, quita) => { pone(); const s = await c.suelto(); quita(); return !s && c.abiertas() === 3; };
    r.S4_no = [await no(() => { c.nat.llamada = true; }, () => { c.nat.llamada = false; }), await no(() => c.ble._blobIn.set('x', {}), () => c.ble._blobIn.clear()), await no(() => c.ble.ackSystem._blobOutRunning.set('x', 1), () => c.ble.ackSystem._blobOutRunning.clear()),
      await no(() => c.net.gw.sess.set('x', {}), () => c.net.gw.sess.clear()), await no(() => c.net.relays.values().next().value.waits.set('x', () => {}), () => c.net.relays.values().next().value.waits.clear())];
    return r.S4_no.every(Boolean) && await c.suelto();
  });
  await caso('S5', async (c) => {
    r.S5_reabre = [];
    for (const f of [() => { c.nat.listos = 1; c.nat.dice(); }, () => { c.nat.corre = false; return c.net.tick(); }, () => { c.nat.mudo = true; return c.net.tick(); }]) {
      const s = await c.suelto(); await f(); r.S5_reabre.push(s && await espera(c.suscrita, 10000)); c.nat.corre = true; c.nat.mudo = false;
    }
    return r.S5_reabre.every(Boolean);
  });
  await caso('S6', async (c) => { const s = await c.suelto(); await sleep(2000); pon('visible'); return s && await espera(c.suscrita, 10000) && c.enRele() === 3; });
  const ok = ['S1', 'S2', 'S4', 'S5', 'S6'].every((k) => r[k] === true); r.resultado = ok ? 'OK' : 'FALLO';
  console.log = olog; console.log('RELEVOIDA ' + JSON.stringify(r)); process.exit(ok ? 0 : 1);
})().catch((e) => { process.stdout.write('RELEVOIDA ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack) }) + '\n'); process.exit(1); });
