// F-240, lado de la app: offchain.pub quiere una identificación por etiqueta y por conexión. La app suelta su conexión con ese relé a los 30 s de ocultarse
// (la oye el teléfono) y al volver abría otra y firmaba otra vez las etiquetas de hoy; el teléfono ya tiene una con las mismas, identificada y viva. Con el
// NetLink real, 15 contactos (34 etiquetas) y tres relés, el tercero así. El teléfono de mentira tiene su conexión y sabe prestarla (torConnect { presta }).
//  V1 cinco salidas y vueltas: ninguna firma más, lo que solo está en ese relé entra (a la vista, y lo de mientras se volvía) y una sola conexión en él;
//  V2 la prestada se cae con la app a la vista → la app abre la suya, firma las suyas y entra lo que llegó mientras;
//  V3 el teléfono dice que no (Tor, por partes, no contesta) → la suya, como siempre;  V4 sobra una etiqueta de las firmadas (SEG-3) → la suya;
//  V7 la app se abre desde cerrada con el teléfono ya identificado en ese relé → tampoco firma;  V8 igual, pero el teléfono no la tiene, no contesta o le sobra una → la suya;
//  V5 falta una (contacto nuevo) → por la prestada, firmando solo las suyas;  V6 al ocultarse otra vez la app la deja sin cortarle nada al teléfono.
// Uso: node oidafirma.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod'); const { NostrRelay } = require('./nostr_relay'); const WS = require('ws');
// Empieza siempre a mediodía UTC: en los últimos 15 min del día la app escucha también la etiqueta de mañana y la cuenta de firmas sube (rojo de
// rev/62d59d3 a las 23:58 UTC). Lo de la víspera tiene su prueba; HORA_UTC=23.9 lo repite. El reloj sigue andando; solo cambia de dónde parte.
const _D = Date, _ahora = _D.now.bind(_D), MUEVE = Math.round((Number(process.env.HORA_UTC) || 12) * 3600000) - _ahora() % 86400000;
global.Date = class R extends _D { constructor(...a) { if (a.length) super(...a); else super(R.now()); } static now() { return _ahora() + MUEVE; } };
(async () => {
  const r = { prueba: 'oidafirma' }, st = new Map(), sleep = (ms) => new Promise((s) => setTimeout(s, ms)), espera = async (f, ms) => { const t = Date.now(); while (Date.now() - t < ms) { if (f()) return true; await sleep(10); } return false; };
  global.localStorage = { getItem: (k) => (st.has(k) ? st.get(k) : null), setItem: (k, v) => st.set(k, String(v)), removeItem: (k) => st.delete(k) };
  const olog = console.log; console.log = console.warn = () => {};
  let oyen = [], vis = 'visible'; global.document = { get visibilityState() { return vis; }, addEventListener: (t, f) => { if (t === 'visibilitychange') oyen.push(f); }, removeEventListener() {}, getElementById: () => null, querySelectorAll: () => [] };
  const real = global.setTimeout; let plazo = null; global.setTimeout = function (f, ms, ...a) { if (ms !== 30000 || !/_oidaSuelta/.test(String(f))) return real(f, ms, ...a); const t = real(() => {}, 0); plazo = f; return t; }; // el plazo de 30 s lo dispara la prueba
  global.window = { addEventListener() {}, removeEventListener() {}, dispatchEvent() {} };
  const { NetLink } = await importSrc('net/net_link.js'), S = await importSrc('net/net_link_shared.js');
  const caso = async (n, prueba) => {
    vis = 'visible'; plazo = null; oyen = []; const rel = [new NostrRelay(), new NostrRelay(), new NostrRelay({ authRequired: true })], urls = []; for (const x of rel) urls.push(await x.start()); window.NEXO_NET_RELAYS = urls;
    const oye = {}, caro = rel[2], tel = { ws: null, reto: '', pubs: new Set(), firmas: 0, lee: new Set(), oye: 0, no: false, app: null, cortes: 0 };
    const dice = (id, ev, data) => (oye.onTorWs || (() => {}))({ ws: id, ev, data });
    // La conexión del teléfono en el relé caro (NetBg): firma las etiquetas de la app y se queda abierta. Prestada: lo que manda la app sale por ella y a la app le llega lo de sus peticiones
    const abreTel = (net, ps) => new Promise((ok) => {
      const w = tel.ws = new WS(urls[2]); tel.pubs = new Set(); const mios = new Set(), suyos = new Set(), subs = new Set(); let faltan = 0;
      w.on('message', (d) => {
        const t = String(d), m = JSON.parse(t);
        if (m[0] === 'AUTH') { tel.reto = m[1]; (ps || net._tagsOn(net.relays.get(urls[2])).p).forEach((p) => { faltan++; tel.firmas++; const ev = S._event(net.tagSk.get(p) || net.reqTags.get(p), 22242, [['relay', urls[2]], ['challenge', m[1]]], ''); mios.add(ev.id); tel.pubs.add(p); w.send(JSON.stringify(['AUTH', ev])); }); }
        else if (m[0] === 'OK' && mios.has(m[1])) { if (!--faltan) ok(); }
        else if (tel.app && (subs.has(m[1]) || suyos.has(m[1]))) dice(tel.app, 'msg', t);
      });
      w.on('close', () => { if (tel.ws === w) tel.ws = null; if (tel.app) { const id = tel.app; tel.app = null; dice(id, 'close'); } }); w.on('error', () => {});
      tel.manda = (t) => { if (!t) return; const m = JSON.parse(t); if (m[0] === 'REQ') { subs.add(m[1]); } else if (m[0] === 'CLOSE') subs.delete(m[1]); else { suyos.add(m[1].id); if (m[0] === 'AUTH') tel.pubs.add(m[1].pubkey); } w.send(t); };
      tel.deja = () => { subs.forEach((s) => { try { w.send(JSON.stringify(['CLOSE', s])); } catch (e) {} }); subs.clear(); };
    });
    const estado = () => ({ corre: vis === 'hidden', listos: tel.oye, llamada: false, urls: urls.slice(0, tel.oye), faltan: {} });
    const pl = { saveToFile: async () => ({}), loadFromFile: async () => ({ exists: false }), addListener: (e, f) => { oye[e] = f; }, netBgConfig: async () => ({}), netBgDrain: async () => ({ events: [] }), netBgSuelta: async () => ({ seguia: true }), netBgEscucha: async () => estado(),
      torStart: async () => ({}), torConnect: async (a) => { if (!a.presta) throw new Error('Tor no listo'); if (tel.no === 'calla') return new Promise(() => {}); if (tel.no || a.url !== urls[2] || !tel.ws) return { presta: false }; tel.app = a.ws; tel.prestadas = (tel.prestadas || 0) + 1; return { presta: true, reto: tel.reto, pubs: Array.from(tel.pubs) }; },
      torSend: async (a) => { if (a.ws !== tel.app || !tel.ws) throw new Error('sin conexión'); tel.manda(a.content); return { sent: true }; },
      torDrop: async (a) => { if (a.ws !== tel.app) return {}; tel.app = null; if (a.deja) tel.deja(); else { tel.cortes++; if (tel.ws) tel.ws.close(); } return { dropped: true }; } };
    window.Capacitor = { Plugins: { NexoBLE: pl } }; global.Capacitor = window.Capacitor;
    const lista = Array.from({ length: 15 }, (_, i) => ({ nexoId: 'nxc0000' + String(100 + i), nt: 1, publicKey: 'clave-' + i, lastSeen: Date.now() }));
    const ble = { localNexoId: 'nxa0000001', getBLEContacts: () => lista, _blobIn: new Map(), ackSystem: { _blobOutRunning: new Map() } }, llego = new Map(), pares = new Map(); let net, firmasApp = 0;
    const nace = () => { net = new NetLink(ble); net.pairs = pares;
    net._saveState = () => {}; net._hello = () => {}; net._helloAll = () => {}; net._presPublish = () => Promise.resolve(false); net._onEvent = async (e) => { llego.set(e.id, (llego.get(e.id) || 0) + 1); };
    const envia = net._send; net._send = function (x, m) { if (m[0] === 'AUTH') firmasApp++; return envia.call(this, x, m); }; }; nace();
    const claves = async (nx, pub) => { const kraw = crypto.getRandomValues(new Uint8Array(32)); pares.set(nx, { pub, kraw, aes: await crypto.subtle.importKey('raw', kraw, 'AES-GCM', false, ['encrypt', 'decrypt']) }); }; for (const c of lista) await claves(c.nexoId, c.publicKey);
    const calla = () => { clearInterval(net._timer); net.relays.forEach((x) => { x.retryAt = Date.now() + 9e6; }); net._connect = () => {}; net._closeAll(); };
    const c = { get net() { return net; }, tel, caro, lista, claves, urls, llego, abreTel: (ps) => abreTel(net, ps), firmas: () => firmasApp, conex: () => caro.wss.clients.size, url: urls[2],
      vivos: () => Array.from(net.relays.values()).filter((x) => x.open && x.sub && x.liveSub === x.sub).length === 3,
      // un sobre que SOLO está en el relé caro
      sobre: () => { const p = Array.from(net.inTags.keys())[0], ev = S._event(crypto.getRandomValues(new Uint8Array(32)), S.KIND, [['p', p]], 'x'); const w = new WS(urls[2]); w.on('open', () => { w.send(JSON.stringify(['EVENT', ev])); setTimeout(() => w.close(), 300); }); w.on('error', () => {}); return ev.id; },
      llega: (id, ms) => espera(() => llego.has(id), ms || 6000), n: () => net._tagsOn(net.relays.get(urls[2])).p.length,
      pon: (x) => { vis = x; oyen.forEach((f) => f()); },
      sale: async () => { c.pon('hidden'); await espera(() => !net._oidaOcupada(), 5000); if (!tel.ws) await c.abreTel(); tel.oye = 3; oye.onNetBgEscucha(estado()); const f = plazo; plazo = null; if (f) f(); return espera(() => net._oida && net._oida.queda.size === 0 && !tel.app, 3000); },
      // El sistema mató la app estando detrás (el teléfono sigue escuchando) y se abre otra vez: todo nuevo menos lo guardado
      frio: async () => { calla(); oyen = []; plazo = null; tel.app = null; tel.oye = 0; vis = 'visible'; nace(); await net.init(); return espera(c.vivos, 15000); },
      vuelve: async () => { tel.oye = 0; c.pon('visible'); return espera(c.vivos, 15000); } };
    await net.init(); await net.tick(); if (!await espera(c.vivos, 15000)) throw new Error(n + ': no arrancó');
    try { r[n] = await prueba(c); } catch (e) { r[n] = String(e && e.stack); }
    oyen = []; calla(); if (tel.ws) tel.ws.terminate(); rel.forEach((x) => x.stop());
  };
  const bien = (n, pasos) => { r[n + '_pasos'] = pasos; return pasos.every((x) => x === true); };
  await caso('V1', async (c) => {
    const f0 = c.firmas(), ok = []; r.V1_alAbrir = f0;
    for (let i = 0; i < 5; i++) { const s = await c.sale(), mientras = c.sobre(); await sleep(200); const v = await c.vuelve(), una = c.conex(), vista = c.sobre(); ok.push(s && v && await c.llega(mientras) && await c.llega(vista)); await espera(() => c.conex() === 1, 1000); if (una > 1 && c.conex() !== 1) ok.push('dos conexiones'); }
    r.V1_firmas = c.firmas() - f0; r.V1_telefono = c.tel.firmas; return bien('V1', [f0 >= 30, ok.every((x) => x === true), r.V1_firmas === 0, c.tel.firmas === f0]);
  });
  await caso('V2', async (c) => {
    const s = await c.sale(), v = await c.vuelve(), a = c.firmas(), dada = !!c.tel.app; c.tel.ws.terminate(); const mientras = c.sobre(), otra = await espera(() => c.firmas() - a >= c.n() && c.vivos(), 15000);
    return bien('V2', [s, v, dada, otra, await c.llega(mientras), await c.llega(c.sobre())]);
  });
  await caso('V3', async (c) => {
    const ok = []; for (const no of [true, 'calla']) { c.tel.no = no; const s = await c.sale(), a = c.firmas(), v = await c.vuelve(); ok.push(s, v, c.firmas() - a === c.n(), await c.llega(c.sobre())); } return bien('V3', ok);
  });
  await caso('V4', async (c) => {
    c.pon('hidden'); await c.abreTel(); const quita = c.lista[7].nexoId; c.lista.splice(7, 1); c.net.pairs.delete(quita); await c.net.tick();
    const s = await c.sale(), a = c.firmas(), n0 = c.caro.stats.conns, v = await c.vuelve(); await sleep(1500); const nuevas = c.caro.stats.conns - n0; return bien('V4', [nuevas === 1, s, v, c.firmas() - a === c.n(), c.tel.cortes === 0, !c.tel.app, await c.llega(c.sobre())]);
  });
  await caso('V5', async (c) => {
    const s = await c.sale(), v = await c.vuelve(), a = c.firmas(); await c.claves('nxd0000001', 'nueva'); c.lista.push({ nexoId: 'nxd0000001', nt: 1, publicKey: 'nueva', lastSeen: Date.now() }); await c.net.tick();
    const firma = await espera(() => c.firmas() - a >= 2 && c.vivos(), 8000); await sleep(300); r.V5_firmas = c.firmas() - a; return bien('V5', [s, v, firma, r.V5_firmas <= 2, !!c.tel.app, c.conex() === 1, await c.llega(c.sobre())]);
  });
  await caso('V6', async (c) => { const s = await c.sale(), v = await c.vuelve(), dada = !!c.tel.app, w = c.tel.ws, s2 = await c.sale(); await sleep(200); return bien('V6', [s, v, dada, s2, c.tel.ws === w && w.readyState === 1, c.tel.cortes === 0, c.conex() === 1]); });
  await caso('V7', async (c) => {
    const s = await c.sale(), a = c.firmas(), mientras = c.sobre(); await sleep(200); const v = await c.frio(); await espera(() => c.conex() === 1, 1000); r.V7_firmas = c.firmas() - a; r.V7_etiquetas = c.n();
    return bien('V7', [s, v, r.V7_firmas === 0, !!c.tel.app, c.tel.cortes === 0, c.conex() === 1, await c.llega(mientras), await c.llega(c.sobre())]);
  });
  await caso('V8', async (c) => {
    const ok = []; for (const no of [true, 'calla', 'sobra']) { const s = await c.sale(); c.tel.no = no === 'sobra' ? false : no; if (no === 'sobra') c.tel.pubs.add('f'.repeat(64)); const a = c.firmas(), v = await c.frio(); ok.push(s, v, c.firmas() - a === c.n(), !c.tel.app, await c.llega(c.sobre())); c.tel.no = false; if (no === 'sobra') c.tel.pubs.delete('f'.repeat(64)); }
    return bien('V8', ok);
  });
  r.resultado = ['V1', 'V2', 'V3', 'V4', 'V5', 'V6', 'V7', 'V8'].every((k) => r[k] === true) ? 'OK' : 'FALLO';
  console.log = olog; console.log('OIDAFIRMA ' + JSON.stringify(r)); process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { process.stdout.write('OIDAFIRMA ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack) }) + '\n'); process.exit(1); });
