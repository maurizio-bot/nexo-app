// F-191 (3212 y F-21 rojas al bajar los anuncios de cada 30 s). HECHO: con la conexión callada, la marca «visto hasta» de cada relé se queda en el
// último sobre RECIBIDO; al volver a pedir se bajaba otra vez todo lo de alrededor de ese sobre, cada vez. Los anuncios lo tapaban empujándola.
// Ahora se pide desde lo último que se le OYÓ a esa conexión (− margen), y el hueco que se salta (algo que el relé guardó y no repartió, o que
// llegó con hora vieja) se le pide después, una vez para todas las reconexiones de ese rato. Mientras se debe, la marca guardada no sube.
//  D1  callado 5 min y se corta: no se repite lo ya recibido;
//  D2  lo que el relé guardó y NO repartió en vivo (con la app oyendo) llega solo, al pedir el hueco; y solo una petición por hueco;
//  D3  si la app se cierra antes, al abrir se pide desde la marca de antes: llega también;
//  D4  tres reconexiones seguidas = un solo hueco; el mismo hueco otra vez espera 15 min, no 2;
//  D5  un relé que aún no terminó de dar lo guardado (sin EOSE) no cuenta como oído: se pide desde la marca de siempre;
//  D6  si el relé se corta a medias del hueco, se le vuelve a pedir con otra conexión.
//  Lectura en frío 26-12:  N1  al saldar, la marca sube a lo que dio ESE relé, no a lo último de otro;  N2  el hueco recuerda sus etiquetas (cambio de día o
//  de reparto);  N4  a la escucha nativa se le dice que a ese relé le falta;  N5  un relé que no sirve el hueco (CLOSED, callado o cortando) no lo deja sin
//  pedir: la suscripción siguiente va entera, y sin corte se hace sola;  N9  una etiqueta de ayer nunca oída no se salta;  N10  si el hueco creció hacia
//  atrás mientras contestaba, se pide otra vez;  N11  lo oído de solicitudes y grupos no se olvida con el relé cerrado;  N12  horas sin red no se descuentan.
// El reloj es de la prueba. Uso: node desdeoido.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');
const { NostrRelay } = require('./nostr_relay');
(async () => {
  const r = { prueba: 'desdeoido' }, sleep = (ms) => new Promise((res) => setTimeout(res, ms));
  const store = new Map();
  global.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  const rel = new NostrRelay(), U = await rel.start();
  global.window = { NEXO_NET_RELAYS: [U] };
  const olog = console.log, owarn = console.warn; console.log = () => {}; console.warn = () => {};
  const RD = Date.now; let off = 0; Date.now = () => RD() + off;
  const { NetLink, netMakeEvent } = await importSrc('net/net_link.js');
  const TAG = 'ab'.repeat(32), SK = new Uint8Array(32).fill(7), MIN = 60000;
  let n = 0;
  const sobre = (haceMs) => netMakeEvent(SK, 1059, [['p', TAG]], 'sobre ' + (++n), Math.floor((Date.now() - (haceMs || 0)) / 1000));
  const hasta = async (f) => { for (let i = 0; i < 200; i++) { if (f()) return true; await sleep(20); } return false; };
  const mk = async (state) => {
    const net = new NetLink({ localNexoId: 'nxa0000001', getBLEContacts: () => [] });
    clearInterval(net._timer);
    if (state) net.state = JSON.parse(JSON.stringify(state)); else net.state = { lastSeen: 0 };
    net._saveState = () => {}; net._helloAll = () => {}; net._subWanted = () => true; net._tagsConn = () => ({ p: [TAG], a: [] }); net._tagsOn = net._tagsConn;
    net.inTags = new Map([[TAG, 'nxb0000002']]); net._refreshTags = async () => false;
    net._open = async (nx, c) => ({ c }); net.llegan = []; net.bajados = [];
    net._deliver = (nx, o) => net.llegan.push(o.c);
    const on0 = net._onRelayMsg.bind(net); net._onRelayMsg = (u, x, d) => { try { const m = JSON.parse(d); if (m[0] === 'EVENT') net.bajados.push(m[2].content); } catch (e) {} return on0(u, x, d); };
    const s0 = net._send.bind(net); net.pide = []; net._send = (x, m) => { if (m[0] === 'REQ') m.slice(2).forEach((f) => { if (f['#p']) net.pide.push(f); }); return s0(x, m); };
    net._connect(U); await vivo(net); return net;
  };
  const rl = (net) => net.relays.get(U);
  const vivo = (net) => hasta(() => { const x = rl(net); return x && x.open && x.sub && x.liveSub === x.sub; });
  const corta = async (net) => { const ws = rl(net).ws; rl(net).ws.onclose = null; net._dropDead(U, rl(net), 'prueba'); await hasta(() => rl(net).ws && rl(net).ws !== ws); await vivo(net); await sleep(60); };
  const publica = (ev, callado) => { rel.events.push(ev); if (!callado) rel.wss.clients.forEach((c) => c.subs && c.subs.forEach((fs, sub) => { if (fs.some((f) => rel._match(f, ev))) c.sendM(['EVENT', sub, ev]); })); };
  const late = async (net) => { net._huecoTick && net._huecoTick(); await sleep(120); };
  const oye = async (net) => { net._send(rl(net), ['REQ', 'pbx' + (++n), { ids: ['00'.repeat(32)] }]); const t = Date.now(); await hasta(() => (rl(net).probeOkAt || 0) >= t); };
  const cierra = (net) => { net._noReconnect = true; net._connect = () => {}; net.relays.forEach((x) => { try { x.ws.onclose = null; x.ws.close(); } catch (e) {} }); };
  try {
    let net = await mk({ lastSeen: Date.now() - 20 * MIN, seenBy: { [U]: Date.now() - 20 * MIN } });
    for (let i = 0; i < 5; i++) publica(sobre(0));
    await hasta(() => net.llegan.length === 5); const cinco = net.llegan.length === 5;
    off += 5 * MIN; await oye(net);
    // el relé guarda uno y NO lo reparte, con hora de hace 4 min (llegó tarde al relé): cae en el hueco
    const mudo = sobre(4 * MIN); publica(mudo, true);
    net.bajados = []; await corta(net);
    r.D1_no_repite = cinco && net.bajados.length === 0;
    const marca = net.state.seenBy[U], guardado = JSON.parse(JSON.stringify(net.state));
    publica(sobre(0)); await hasta(() => net.llegan.length === 6);
    r.D3_marca_no_sube_debiendo = net.state.seenBy[U] === marca;
    await corta(net); await corta(net);
    off += MIN; await late(net); const antes = net.llegan.indexOf(mudo.content) < 0;
    net.pide = []; off += 2 * MIN; await late(net); await late(net);
    r.D2_llega_solo = antes && net.llegan.filter((c) => c === mudo.content).length === 1;
    r.D4_un_solo_hueco = net.pide.length === 1 && net.pide[0].until > net.pide[0].since;
    await late(net);
    r.D2_marca_sube_despues = net.state.seenBy[U] > marca;
    // el mismo hueco (nada nuevo desde entonces): 1 h
    off += 5 * MIN; await oye(net); await corta(net); const de1 = rl(net).hueco && rl(net).hueco.de; net.pide = [];
    off += 3 * MIN; await late(net); const pri = net.pide.length; await oye(net); await corta(net); net.pide = [];
    off += 3 * MIN; await late(net); const seg = net.pide.length; off += 15 * MIN; await late(net);
    r.D4_mismo_hueco_15min = !!de1 && pri === 1 && seg === 0 && net.pide.length === 1;
    cierra(net);
    // D3: la app se cerró antes de pedir el hueco
    off += 1000; const n3 = await mk(guardado); await sleep(100);
    r.D3_al_abrir_llega = n3.llegan.indexOf(mudo.content) >= 0; cierra(n3);
    // D5: sin EOSE
    const n5 = await mk({ lastSeen: Date.now(), seenBy: { [U]: Date.now() } }); const m5 = Math.floor(n5.state.seenBy[U] / 1000);
    rl(n5).liveSub = null; rl(n5).oido = undefined; off += 5 * MIN; await oye(n5); n5.pide = []; await corta(n5);
    r.D5_sin_eose_como_siempre = n5.pide.length === 1 && n5.pide[0].since <= m5 - 120 && !rl(n5).hueco;
    // D6: a medias del hueco se corta
    const mudo6 = sobre(4 * MIN); publica(mudo6, true); off += 5 * MIN; await oye(n5); await corta(n5); off += 11 * MIN;
    const o6 = n5._onRelayMsg; n5._onRelayMsg = () => {}; if (n5._huecoTick) n5._huecoTick(); await sleep(100); n5._onRelayMsg = o6;
    const no6 = n5.llegan.indexOf(mudo6.content) < 0; await corta(n5); await late(n5); off += 3 * MIN; await late(n5);
    r.D6_a_medias_otra_vez = no6 && n5.llegan.indexOf(mudo6.content) >= 0; cierra(n5);
    // ---- lectura en frío
    const debe = async () => { const x = await mk({ lastSeen: Date.now() - 20 * MIN, seenBy: { [U]: Date.now() - 20 * MIN } }); const c = sobre(0); publica(c); await hasta(() => x.llegan.indexOf(c.content) >= 0); off += 5 * MIN; await oye(x); await corta(x); return x; };
    const T2 = 'cd'.repeat(32), T3 = 'ef'.repeat(32), pon = (x, l) => { x._tagsConn = () => ({ p: l, a: [] }); x._tagsOn = x._tagsConn; };
    const sordoNh = (x, como) => { const s0 = x._send; x.nh = 0; x._send = (y, m) => { if (m[0] === 'REQ' && /^nh/.test(m[1])) { x.nh++; if (como === 'closed') setTimeout(() => x._onRelayMsg(U, y, JSON.stringify(['CLOSED', m[1], 'error: no'])), 5); if (como === 'corta') setTimeout(() => corta(x), 5); return true; } return s0(y, m); }; };
    let x = await debe(); const dio = x.state.seenBy[U], falso = x.state.lastSeen = Date.now(); off += 3 * MIN; await late(x);
    r.N1_marca_de_este_rele = !rl(x).hueco && x.state.seenBy[U] >= dio && x.state.seenBy[U] < falso; cierra(x);
    x = await debe(); r.N4_nativo_lo_sabe = !!rl(x).hueco && x._seenLag(Date.now() + 1000)[U] > 0;
    x.tagAyer = new Map([[TAG, 'nxb0000002']]); x.inTags.set(T2, 'nxb0000002'); const sobra = x._ayerSobra({ ws: 0, hueco: rl(x).hueco, oido: new Map([[TAG, Date.now()]]) }, TAG);
    pon(x, [T2]); await corta(x); x.pide = []; off += 3 * MIN; await late(x);
    r.N2_recuerda_etiquetas = sobra === false && x.pide.some((f) => f['#p'].indexOf(TAG) >= 0) && !rl(x).hueco; cierra(x);
    r.N5_no_lo_sirve = true;
    for (const como of ['closed', 'callado', 'corta']) {
      x = await debe(); const de = rl(x).hueco && rl(x).hueco.de; sordoNh(x, como);
      for (let i = 0; i < 5; i++) { off += 3 * MIN; await oye(x); await late(x); await sleep(150); }
      const dos = x.nh; x.pide = []; await corta(x); const bien = !!de && dos === 2 && x.pide.some((f) => f.since <= de) && !rl(x).hueco;
      if (!bien) r.N5_no_lo_sirve = [como, dos, x.pide.length, !!rl(x).hueco]; cierra(x);
    }
    x = await debe(); const de5 = rl(x).hueco && rl(x).hueco.de; sordoNh(x, 'closed'); for (let i = 0; i < 3; i++) { off += 3 * MIN; await oye(x); await late(x); }
    x.pide = []; off += 16 * MIN; await oye(x); await late(x); await vivo(x); r.N5_sola_sin_corte = !!de5 && x.pide.some((f) => f.since <= de5) && !rl(x).hueco; cierra(x);
    x = await debe(); off += 3 * MIN; await late(x); const m9 = Math.floor(x.state.seenBy[U] / 1000); x.tagAyer = new Map([[T3, 'nxb0000002']]); x.inTags.set(T3, 'nxb0000002'); off += 5 * MIN; await oye(x); pon(x, [TAG, T3]); x.pide = []; await corta(x);
    r.N9_ayer_nunca_oida = x.pide.length > 0 && x.pide[0].since <= m9 - 120; cierra(x);
    x = await debe(); off += 3 * MIN; const o10 = x._onRelayMsg; let ret = null; x._onRelayMsg = (u, y, d) => { if (/^\["EOSE","nh/.test(d)) { ret = [u, y, d]; return; } return o10(u, y, d); }; await late(x); await hasta(() => ret);
    if (rl(x).hueco) rl(x).hueco.de -= 600; x._onRelayMsg = o10; if (ret) o10(...ret); const sigue = !!rl(x).hueco; x.pide = []; await late(x); r.N10_crecio_atras = !!ret && sigue && x.pide.length === 1 && !rl(x).hueco; cierra(x);
    x = await debe(); x.ble = { localNexoId: 'nxa0000001', getBLEContacts: () => [] }; const dice = []; x._hello = (nx, q) => { dice.push([nx, q]); }; const p3 = { up: true, lastRx: Date.now() - 100000 }; const mira = () => x._preguntaCallado && x._preguntaCallado('nxb0000002', p3, Date.now() - p3.lastRx, true);
    mira(); const n3a = dice.length; off += 15000; mira(); mira(); off += 10000; mira(); r.N3_pregunta_una_vez = n3a === 0 && dice.length === 1 && dice[0][1] === true; cierra(x);
    x = await debe(); x.reqTags = new Map([[T2, 1]]); x.grpTags = new Map([[T3, 'g1']]); const y = { open: false, oido: new Map([[T2, 5], [T3, 6], ['zz', 7]]) }; x.relays.set('wss://cerrado', y); x._ayerPon(new Map()); x.relays.delete('wss://cerrado');
    r.N11_no_olvida = y.oido.has(T2) && y.oido.has(T3) && !y.oido.has('zz');
    const H = 60 * MIN, ah = Date.now(); x._deafAt = 0; x._deaf = []; x._sinRedAt = ah - 3 * H; x._sinRedFin(); r.N12_horas_sin_red = x._deafMs(ah - 4 * H, ah) < 15 * MIN; cierra(x);
  } catch (e) { r.error = String(e && e.stack || e).slice(0, 500); }
  Date.now = RD; console.log = olog; console.warn = owarn;
  try { await rel.stop(); } catch (e) {}
  const ks = Object.keys(r).filter((k) => /^[DN]\d/.test(k));
  r.resultado = !r.error && ks.length === 19 && ks.every((k) => r[k] === true) ? 'OK' : 'FALLO';
  console.log('DESDEOIDO ' + JSON.stringify(r)); process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('DESDEOIDO ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 400) })); process.exit(1); });
