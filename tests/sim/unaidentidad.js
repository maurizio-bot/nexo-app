// F-170 (diagnósticos reales: nos.lol y nostr.mom, «too many auth attempts» y pausas de 20 s a 10 min que nunca servían). CAUSA, en su propio
// código (strfry 3e54537 y 93f8692, los que anuncian): aceptan UNA clave por conexión, a las demás dicen «already authenticated as different
// pubkey», y desde la 21.ª de esa conexión «too many auth attempts» hasta que se cierre. Y para leer no piden identificarse: no hacía falta ninguna.
// NetLink de verdad con un relé que hace lo mismo (nostr_relay.js, unaPorConexion):
//  U1  lo guardado para mí llega;   U2  ese relé no queda «en pausa por identificarse»;
//  U3  un contacto AÑADIDO después (etiqueta nueva) se oye enseguida (antes, hasta 10 min sin pedirla);
//  U4  al reconectar se le firma una y otra de sonda, y lo de mientras tanto llega;   U5  otra sesión de la app ya lo sabe (dos y no 40);
//  U6  si un día exige identificarse para leer (y acepta varias), se vuelve a hacer como siempre y llega;
//  U8  se lo dice a la parte nativa;
//  U7  si lo exige y sigue aceptando UNA, se le firma una por conexión (y otra de sonda), sin límite.
//  U9  si aun con una aceptada cierra cada petición, no se insiste sin freno;  U10  SEG-3: al sobrar una etiqueta, conexión nueva;
//  U11  lo que conteste un puente no marca a ese relé;   U12  esperar la tanda no gasta las firmas de esa conexión;
//  U13  si el relé cierra la petición antes de identificarme en una conexión nueva, no cuenta como límite (lo aceptado era de la anterior);
//  U14  que un puente acepte la sonda no borra la marca del relé;   U15  con más de 40 etiquetas, la segunda tanda no se anota como «etiquetas nuevas».
// Uso: node unaidentidad.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');
const { NostrRelay } = require('./nostr_relay');
const { JSDOM } = require('jsdom');
const sleep = (ms) => new Promise((x) => setTimeout(x, ms));
const hasta = async (fn, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Date.now() - t0; await sleep(50); } return null; };

(async () => {
  const r = { prueba: 'unaidentidad' }, logs = [], T0 = Date.now(), olog = console.log;
  console.log = console.warn = (...a) => { logs.push(((Date.now() - T0) / 1000).toFixed(1) + ' ' + a.join(' ').slice(0, 240)); };
  const dom = new JSDOM('<body></body>', { url: 'https://a.nexo.test/' }), w = dom.window;
  for (const k of ['window', 'document', 'localStorage']) Object.defineProperty(global, k, { value: k === 'window' ? w : w[k], configurable: true, writable: true });
  const rele = new NostrRelay({ unaPorConexion: 20 }), url = await rele.start();
  w.NEXO_NET_RELAYS = [url]; w.NEXO_SPARE_RELAYS = [];
  const { NetLink } = await importSrc('net/net_link.js');
  const A = 'nxa0000001', otros = Array.from({ length: 27 }, (_, i) => 'nxc0000' + String(100 + i)), nuevo = otros.pop(), pares = {};
  for (const nx of otros.concat(nuevo)) { const kraw = crypto.getRandomValues(new Uint8Array(32)); pares[nx] = { pub: 'clave-' + nx, kraw, aes: await crypto.subtle.importKey('raw', kraw, 'AES-GCM', false, ['encrypt', 'decrypt']) }; }
  const crea = (yo, lista, llegados) => {
    const n = new NetLink({ localNexoId: yo, getBLEContacts: () => lista.map((nx) => ({ nexoId: nx, nt: 1, publicKey: pares[yo === A ? nx : yo].pub, lastSeen: Date.now() })), _onNetPayload: (nx, p) => llegados && llegados.add(nx + '|' + p) });
    n._saveState = () => {}; n._bgConfig = () => {}; n._hello = () => {}; n._helloAll = () => {}; n._presPublish = () => Promise.resolve(false); n._probeRelays = () => {};
    lista.forEach((nx) => n.pairs.set(nx, pares[yo === A ? nx : yo])); return n;
  };
  const emisores = {};
  const manda = async (nx, txt) => {
    const n = emisores[nx] || (emisores[nx] = crea(nx, [A])); if (!n.openRelayUrls().length) { n._connect(url + '/?emi'); await hasta(() => n.openRelayUrls().length, 5000); }
    return n.send(A, txt, { solo: true, noWake: true }).then(() => true, () => false);
  };
  const deA = (t) => { rele.opts.onAuth = (ws) => { if (!/emi/.test(ws.tag)) t.push(ws); }; };
  await manda(otros[25], 'guardado'); await sleep(300);
  let firmas = []; deA(firmas);
  const lista = otros.slice(), ll = new Set(), net = crea(A, lista, ll), re = () => net.relays.get(url);
  await net.tick(); r.U1 = (await hasta(() => ll.has(otros[25] + '|guardado'), 6000)) !== null; await sleep(1500);
  r.etiquetas = net._tagsOn(re()).p.length; r.firmas1 = firmas.length;
  r.U2 = r.etiquetas > 20 && !net._authNoHasta(re()) && !net._enEspera(re());
  net.pairs.set(nuevo, pares[nuevo]); lista.push(nuevo); const reloj = setInterval(() => net.tick(), 1000); await net.tick();
  await manda(nuevo, 'nuevo'); r.U3_ms = await hasta(() => ll.has(nuevo + '|nuevo'), 8000); r.U3 = r.U3_ms !== null;
  // reconexión: solo la de A
  for (const n of Object.values(emisores)) n._closeAll(); await sleep(200);
  firmas.length = 0; const c0 = rele.stats.conns; await manda(otros[3], 'entre'); emisores[otros[3]]._closeAll(); rele.dropAll();
  r.U4_llega = (await hasta(() => ll.has(otros[3] + '|entre'), 8000)) !== null; await hasta(() => re().open, 8000); await sleep(1500);
  r.U4_firmas = firmas.length; r.U4 = r.U4_llega && rele.stats.conns > c0 && r.U4_firmas > 0 && r.U4_firmas <= 2 * (rele.stats.conns - c0);
  r.U8 = net._unaBg().join() === url; // y se lo dice a la parte nativa (_bgConfig → una)
  // U10 (SEG-3): se va un contacto: en ese relé, conexión nueva, sin mezclar sus etiquetas con las que vengan; U11: lo que diga un puente no vale
  { const c2 = rele.stats.conns, w0 = re().ws; const x = re(); x.repN = 0; lista.splice(0, 1); net.pairs.delete(otros[0]); r.U10 = (await hasta(() => re().ws && re().ws !== w0 && re().open, 9000)) !== null; r.U10_conns = rele.stats.conns - c2;
    net._unaAprende('wss://otro.test', { gw: true, url: 'wss://otro.test' }); r.U11 = net._unaBg().join() === url; }
  clearInterval(reloj); net._closeAll(); net._connect = () => {}; net.tick = () => Promise.resolve();
  firmas.length = 0; const ll2 = new Set(), n2 = crea(A, lista, ll2); await n2.tick(); r.U5_llega = (await hasta(() => ll2.has(otros[25] + '|guardado') && ll2.has(nuevo + '|nuevo'), 8000)) !== null; await sleep(1000);
  r.U5_firmas = firmas.length; r.U5 = r.U5_llega && r.U5_firmas === 2;
  // desde hoy exige identificarse para leer, una clave por conexión: dos por conexión como mucho y sin límite
  const reloj2 = setInterval(() => n2.tick(), 1000);
  const antes = rele.stats.authLimited || 0; rele.opts.authRequired = true; firmas.length = 0; const c1 = rele.stats.conns; rele.dropAll();
  await hasta(() => firmas.length > 0, 8000); await sleep(2500);
  r.U7_firmas = firmas.length; r.U7_conns = rele.stats.conns - c1; r.U7 = r.U7_firmas > 0 && r.U7_firmas <= 2 * r.U7_conns && (rele.stats.authLimited || 0) === antes;
  // U9: con una aceptada, cierra cada petición (la quiere de todas): no se insiste en cada vuelta
  const x2 = n2.relays.get(url), pide0 = (rele.reqLog || []).length; let cierres = 0;
  const cierra = setInterval(() => { if (x2.open && x2.sub) { cierres++; n2._onRelayMsg(url, x2, JSON.stringify(['CLOSED', x2.sub, 'auth-required: todas'])); } }, 100);
  await sleep(3000); clearInterval(cierra); r.U9_cierres = cierres; r.U9 = cierres > 0 && cierres <= 2; n2._authSuelta(x2); x2.authLim = null;
  // U12: con un límite de hace poco (tandas cada 8 s) y dos cortes seguidos: en la segunda conexión hay que esperar la tanda, pero al llegar se
  // firma. Antes la espera ya gastaba las dos firmas y esa conexión se quedaba sin identificar (y sorda) hasta el siguiente corte
  { x2.authLim = { hasta: Date.now() - 1000, n: 1 }; x2.loteAt = 0; x2.loteMas = false; firmas.length = 0; rele.dropAll();
    await hasta(() => firmas.length > 0, 12000); const f1 = Date.now(), w1 = x2.ws; rele.dropAll();
    await hasta(() => x2.open && x2.ws !== w1 && x2.challenge && x2.authWs === x2.ws, 7500); r.U12_reabre_ms = Date.now() - f1; firmas.length = 0; const w2 = x2.ws;
    r.U12_firma_ms = await hasta(() => firmas.length > 0, 12000); r.U12 = r.U12_reabre_ms < 7500 && r.U12_firma_ms !== null && x2.ws === w2; x2.authLim = null; }
  // y luego acepta varias
  rele.opts.unaPorConexion = 0; rele.dropAll(); emisores[otros[7]] = null; delete emisores[otros[7]]; await sleep(300); await manda(otros[7], 'exige');
  r.U6 = (await hasta(() => ll2.has(otros[7] + '|exige'), 12000)) !== null; clearInterval(reloj2);
  // U13: conexión nueva que aún no se identificó y cierra la petición: lo aceptado era de la conexión de antes
  { const x = n2.relays.get(url), ws = x.ws, aw = x.authWs, au = x.authed, sb = x.sub; n2._unaMapa()[url] = Date.now(); n2._authSuelta(x); x.authLim = null; x.authed = true; x.authWs = {}; x.ws = ws; x.needSub = false; x.sub = 'nueva';
    n2._onRelayMsg(url, x, JSON.stringify(['CLOSED', 'nueva', 'auth-required: identifícate'])); r.U13_ve = [!x.authLim, !n2._enEspera(x), x.needSub === true, x.open, !!x.ws].join(); r.U13 = !x.authLim && !n2._enEspera(x) && x.needSub === true; n2._authSuelta(x); x.authLim = null; x.authWs = aw; x.authed = au; x.sub = sb; }
  // U16: conexión nueva que tiene que esperar la tanda para firmar: mientras, no está identificada (si no, el «identifícate» que el relé manda a la
  // primera petición pasaba por un límite, y 20 s sin oír ese relé)
  { const x = n2.relays.get(url), g = Object.assign({}, x, { ws: { send() {}, close() {} }, waits: new Map(), authWs: {}, authCh: 'viejo', authed: true, authLim: { hasta: Date.now() - 1000, n: 1 }, loteAt: Date.now(), loteMas: false, hold: null, holdT: null, sub: 'primera', authP: new Set(), unaN: 0 });
    n2._auth(url, g, 'nuevo'); const espera = g.waits.size === 0; n2._onRelayMsg(url, g, JSON.stringify(['CLOSED', 'primera', 'auth-required: identifícate'])); r.U16 = espera && g.authed === false && !n2._authNoHasta(g); n2._authSuelta(g); }
  // U17: un relé que no es «de una», acepta unas y cierra igual: se le pide otra vez solo con las aceptadas y luego se espera (antes, pedir y cerrar sin
  // freno). El motivo que escriba no alarga la pausa: «paid» o «banned» eran 10 minutos o más
  { const ws = { send() {}, close() {} }, g = { url: 'wss://varias.test', ws, authWs: ws, open: true, authed: true, authOk: new Set(['a']), authNo: new Set(['b']), authIn: new Set(['a']), authP: new Set(['a', 'b']), waits: new Map(), sub: 's0' }, s0 = n2._subscribe, t0 = n2._tagsOn; let pide = [];
    n2._tagsOn = () => ({ p: ['a', 'b'], keys: [] }); n2._subscribe = (x) => { x.sub = 's' + (pide.length + 1); pide.push(n2._tagsConn(x).p.join()); };
    for (let i = 0; i < 6; i++) n2._onRelayMsg(g.url, g, JSON.stringify(['CLOSED', g.sub, 'auth-required: paid members, others banned']));
    r.U17_pide = pide; r.U17_pausa = Math.round((n2._authNoHasta(g) - Date.now()) / 1000); r.U17 = pide.join('|') === 'a' && r.U17_pausa > 0 && r.U17_pausa <= 60; n2._authSuelta(g); n2._subscribe = s0; n2._tagsOn = t0; }
  // U14: por un puente contesta el vecino: que acepte la segunda no dice nada del relé de verdad
  { const real = 'wss://real.test', ws = { send() {}, close() {} }, g = Object.assign({}, { url: 'gw:nxc0000105', realUrl: real, gw: true, ws, open: true, waits: new Map(), sub: null, challenge: 'z' });
    const tg = n2._tagsOn(n2.relays.get(url)); n2._unaMapa()[real] = Date.now(); const t0 = n2._tagsOn, s0 = n2._subscribe; let pidio = 0; n2._tagsOn = () => tg; n2._subscribe = () => { pidio++; };
    try { n2._auth(g.url, g, 'z'); r.U14_firmas = g.waits.size; for (const [id, fn] of Array.from(g.waits)) { g.waits.delete(id); fn(true, ''); } r.U14_luego = g.waits.size; r.U14 = r.U14_firmas === 2 && r.U14_luego === 0 && pidio > 0 && n2._unaBg().includes(real); } catch (e) { r.U14 = false; r.U14_error = String(e && e.message); }
    n2._tagsOn = t0; n2._subscribe = s0; n2._authSuelta(g); }
  // U15: la medida
  { const M = await importSrc('net/net_medida.js'), g = { url: 'wss://muchas.test', ws: { send() {}, close() {} }, open: true, waits: new Map(), sub: null, challenge: 'm' }, t0 = n2._tagsOn, s0 = n2._subscribe;
    const p = Array.from({ length: 45 }, () => { const sk = crypto.getRandomValues(new Uint8Array(32)), h = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('hex'); n2.tagSk.set(h, sk); return h; });
    n2._tagsOn = () => ({ p, keys: [] }); n2._subscribe = () => {}; M.medAbre(g); n2._auth(g.url, g, 'm'); for (const [id, fn] of Array.from(g.waits)) { g.waits.delete(id); fn(true, ''); }
    g.loteAt = Date.now() - 9000; n2._auth(g.url, g, 'm'); const m = M.medidaApp(), l = m.a.filter((x) => m.h[x[0]] === 'muchas.test');
    r.U15_tandas = l.map((x) => x[2] + ' ' + x[3]); r.U15 = l.length === 2 && l[0][2] === 40 && l[1][2] === 5 && l[1][3] === 'lotes'; n2._authSuelta(g); n2._tagsOn = t0; n2._subscribe = s0; p.forEach((h) => n2.tagSk.delete(h)); }
  const ks = ['U1', 'U2', 'U3', 'U4', 'U5', 'U6', 'U7', 'U8', 'U9', 'U10', 'U11', 'U12', 'U13', 'U14', 'U15', 'U16', 'U17'];
  r.resultado = ks.every((k) => r[k] === true) ? 'OK' : 'FALLO';
  console.log = olog; if (r.resultado !== 'OK') console.log(logs.slice(-40).join('\n'));
  console.log('UNAIDENTIDAD ' + JSON.stringify(r)); process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { process.stdout.write('UNAIDENTIDAD {"resultado":"FALLO","error":' + JSON.stringify(String(e && e.stack)) + '}\n'); process.exit(1); });
