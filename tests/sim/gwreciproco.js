// F-178 (dueño 25-12, sustituye a la reciprocidad por persona del 24-11): el que presta su internet da textos y también archivos a CUALQUIERA. A
// quien probó que lleva la app oficial, con los topes de siempre (ya se limita él); a los demás, de una bolsa común de 10 MB al día, 2 por enlace; y
// con sus datos móviles, 100 MB al mes. Prueba del lado que presta (GwLink), sin red:
//  oferta_f1      a quien nunca me ayudó le ofrezco con f:1, también a un desconocido
//  pasa           su trozo del buzón (1064) sube, y lo grande que pide baja
//  presta         cuento como prestado lo que el relé aceptó, una vez; lo que rechazó, no
//  bolsa_enlace   gastados sus 2 MB: «no» como un relé, f:0, y otro enlace sigue pudiendo
//  textos_siguen  y sus textos siguen subiendo
//  repetido_no_suma, bolsa_otro_dia
//  bolsa_todos    gastados los 10 MB entre todos: f:0 para uno nuevo
//  oficial        quien probó ser la app oficial no gasta de la bolsa; quien dice su nombre por otro enlace, sí
//  datos_mes      gastados mis 100 MB de datos móviles: nadie, tampoco el oficial; en Wi-Fi, sí
//  cliente        el que pide: con un puente f:0 los archivos no salen por él (quedan ⏳); con f:1 o sin f (versión anterior), sí; por un desconocido,
//                 solo si dice f:1
// Uso: node gwreciproco.js
'use strict';
const { importSrc } = require('./srcmod');

(async () => {
  global.window = global.window || {};
  const { GwLink } = await importSrc('net/gw_link.js');
  const { GwCuenta } = await importSrc('net/gw_cuenta.js');
  const { netMakeEvent } = await importSrc('net/net_link.js');
  const r = {}, mal = [], chk = (k, v) => { r[k] = !!v; if (!v) mal.push(k); };
  const R = 'wss://relay.example';
  const sent = [];
  const sockets = [];
  const net = {
    relays: new Map([[R, { open: true }]]), wifi: true,
    _newSocket(url) { const ws = { url, up: [], send(d) { this.up.push(d); }, close() {} }; sockets.push(ws); setTimeout(() => ws.onopen && ws.onopen(), 0); return ws; },
    ble: { _sendMessageNative(dev, str) { sent.push({ dev, p: JSON.parse(str) }); return Promise.resolve(); }, _macToNexoId: new Map(), relay: null },
  };
  const gw = new GwLink(net);
  const duenos = { devA: 'nxaaaaaaaa', devB: 'nxbbbbbbbb' }; net.ble.relay = { _duenoReal: (d) => duenos[d] || '', _isContact: () => true };
  gw.me = () => 'nxtttttttt';
  const A = 'nxaaaaaaaa', B = 'nxbbbbbbbb';
  const sleep = (ms) => new Promise((x) => setTimeout(x, ms));
  const last = (op) => sent.filter((s) => s.p.op === op).pop();
  const sk = new Uint8Array(require('crypto').randomBytes(32));
  const frame = (kind, content) => JSON.stringify(['EVENT', netMakeEvent(sk, kind, [['p', 'ab'.repeat(32)]], content)]);

  // el nativo: una cuenta por teléfono, con la regla de verdad
  let DIA = 20003; const cta = new GwCuenta(''), vale = new Set(); cta.mes(24000, true);
  window.Capacitor = { Plugins: { NexoBLE: { gwRecip: async ({ op, id, bytes }) => {
    const o = {}; if (op === 'archivoPresta') cta.presta(bytes); else if (op === 'archivoDatos') o.ok = cta.datos(bytes); else if (op === 'archivoBolsa') o.ok = cta.bolsa(DIA, bytes); else if (op === 'sube') { o.sube = 0; o.comprobado = vale.has(id); }
    return Object.assign(o, { cuenta: { tiene: cta.tiene(), prestado: cta.prestado(), usado: cta.usado(), datos: cta.datosMes(), bolsa: cta.bolsaHoy(DIA) } });
  } } } };
  const q = async (de, dev) => { gw.handle({ v: 1, type: 'ig', op: 'q', from: de }, dev); await sleep(5); return last('a').p.f; };
  const abre = async (de, dev, sid) => { gw.handle({ v: 1, type: 'ig', op: 'o', from: de, s: sid, u: R }, dev); await sleep(10); return sockets[sockets.length - 1]; };
  const sube = async (de, dev, sid, kind, n) => { const d = frame(kind, 'x'.repeat(n)); gw.handle({ v: 1, type: 'ig', op: 'f', from: de, s: sid, d }, dev); await sleep(5); return { id: JSON.parse(d)[1].id, n: d.length, d }; };
  const dice = () => { const e = last('e'); try { return JSON.parse(e.p.d); } catch (x) { return []; } };
  const S = '0123456789ab';
  chk('oferta_f1', (await q(A, 'devA')) === 1);
  const ws = await abre(A, 'devA', S);
  chk('abre_f1', last('k') && last('k').p.ok === 1 && last('k').p.f === 1); // al abrir también dice si pasa archivos
  const t1 = await sube(A, 'devA', S, 1064, 30000), t2 = await sube(A, 'devA', S, 1064, 30000);
  ws.onmessage({ data: '["EVENT","s",' + JSON.stringify({ content: 'y'.repeat(20000) }) + ']' }); await sleep(5);
  chk('pasa', ws.up.length === 2 && /yyyy/.test(last('e').p.d));
  ws.onmessage({ data: JSON.stringify(['OK', t1.id, true, '']) }); ws.onmessage({ data: JSON.stringify(['OK', t1.id, true, '']) }); ws.onmessage({ data: JSON.stringify(['OK', t2.id, false, 'no']) }); await sleep(5);
  chk('presta', cta.prestado() === t1.n);
  gw.handle({ v: 1, type: 'ig', op: 'f', from: A, s: S, d: t1.d }, 'devA'); await sleep(5); ws.onmessage({ data: JSON.stringify(['OK', t1.id, true, '']) }); await sleep(5);
  chk('repetido_no_suma', cta.prestado() === t1.n && ws.up.length === 3);
  let subio = 0; for (let i = 0; i < 45; i++) { const antes = ws.up.length; await sube(A, 'devA', S, 1064, 60000); if (ws.up.length === antes) break; subio++; }
  const no = dice(), gastado = cta.bolsaHoy(DIA);
  chk('bolsa_enlace', subio > 30 && gastado <= 2 * 1048576 && gastado > 1.9 * 1048576 && no[0] === 'OK' && no[2] === false && /^rate-limited/.test(no[3]) && (await q(A, 'devA')) === 0 && (await q(B, 'devB')) === 1);
  const antesT = ws.up.length; await sube(A, 'devA', S, 1059, 400); chk('textos_siguen', ws.up.length === antesT + 1);
  // otros se llevan el resto de la bolsa
  cta.bolsa(DIA, 10 * 1048576 - cta.bolsaHoy(DIA) - 100); gw.pre.gasta(gw, 'nxdddddddd', 'devD', 10); await sleep(5);
  chk('bolsa_todos', (await q(B, 'devB')) === 0);
  DIA++; await q(B, 'devB'); chk('bolsa_otro_dia', (await q(B, 'devB')) === 1); DIA--; cta.bn = 10 * 1048576 - 50; cta.b = DIA; await q(B, 'devB'); // el día siguiente vuelve a haber, sin reabrir la app
  // B prueba que lleva la app oficial
  vale.add(B); await q(B, 'devB'); const wB = await abre(B, 'devB', 'ba9876543210'), b0 = cta.bolsaHoy(DIA); await sube(B, 'devB', 'ba9876543210', 1064, 30000);
  chk('oficial', (await q(B, 'devB')) === 1 && wB.up.length === 1 && cta.bolsaHoy(DIA) === b0 && (await q(B, 'devX')) === 0);
  net.wifi = false; cta.datos(100 * 1048576 - cta.datosMes()); gw.pre.gasta(gw, B, 'devB', 1); await sleep(5);
  const conDatos = await q(B, 'devB'); net.wifi = true; chk('datos_mes', conDatos === 0 && (await q(B, 'devB')) === 1);

  // cliente: un puente f:0 no lleva archivos
  const net2 = { relays: new Map(), ble: net.ble };
  const cli = new GwLink(net2); cli.me = () => 'nxcccccccc';
  cli.bridges.set('nxtttttttt', { nx: 'nxtttttttt', files: false, wifi: true });
  const c0 = cli.fileMaxB64();
  cli.bridges.set('nxtttttttt', { nx: 'nxtttttttt', files: true, wifi: false });
  const c1 = cli.fileMaxB64();
  cli.tick = () => {}; cli._cliOffer('nxuuuuuuuu', 'devU', { u: [R], w: 1 });
  chk('cliente', c0 === 0 && c1 > 0 && cli.offers.get('nxuuuuuuuu').files === true && cli.offers.get('nxuuuuuuuu').f1 === false);
  cli._cliOffer('nxvvvvvvvv', 'devV', { u: [R], w: 1, f: 1 }); chk('cliente_f1', cli.offers.get('nxvvvvvvvv').f1 === true);

  r.fallos = mal; r.resultado = mal.length ? 'FALLO' : 'OK';
  console.log('GWRECIPROCO ' + JSON.stringify(r));
  process.exit(mal.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
