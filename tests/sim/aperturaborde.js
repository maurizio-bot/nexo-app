// F-80b, bordes de la comparación por apertura (lectura en frío 23-12). BleAckSystem y almacén reales, dos lados en un proceso:
//  B1 la respuesta llegó pero la comparación se cortó a medias (se perdió un «sd»): en esa apertura vuelve a tocarle, como mucho 3 veces en total;
//  B2 una comparación terminada (iguales, o con sus pasos completos) no se repite;
//  B3 nadie contesta (su app duerme): se vuelve a pedir cada vez más espaciado (1, 1, 10 min y luego cada hora), no se abandona ni va en bucle;
//  B4 el reloj del teléfono se atrasa: volver a la app sigue contando como apertura;
//  B5 grupo: lo que escribió el otro (o me llegó de un historial) no lo mando yo, así que no gasta el cupo de 100 KB: lo mío sale.
//  B6 al arrancar la app (sin «volver» todavía) dos contactos se comparan a la vez: el segundo espera y usa lo que sobró, no se queda en 0;
//  B7 con uno esperando turno, deslizar en OTRO chat le da a ese sus 100 KB y no deja en 0 al que esperaba;
//  B8 una comparación a medias cuyo reintento no tiene respuesta: el siguiente, a los 2 min, no en la vuelta de 15 s;
//  B9 si el reintento dice que los chats ya son iguales, no se pide más.
// Uso: node aperturaborde.js [dir_build]
'use strict';
const { JSDOM } = require('jsdom');
const { importSrc } = require('./srcmod');
const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://localhost/' });
global.window = dom.window; global.document = dom.window.document; global.localStorage = dom.window.localStorage;
for (const k of ['navigator', 'HTMLElement', 'Node', 'CustomEvent', 'Event', 'MutationObserver', 'getComputedStyle']) { try { if (!(k in global)) global[k] = dom.window[k]; } catch (e) {} }
Object.defineProperty(document, 'hidden', { value: false, configurable: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hasta = async (f, ms) => { for (let t = 0; t < ms; t += 20) { if (f()) return true; await sleep(20); } return false; };
const ol = console.log, logs = []; console.log = (...a) => { logs.push(a.join(' ')); }; console.warn = console.log;
const real = Date.now; let corre = 0; Date.now = () => real() + corre;
const MIN = 60000, H = 3600000, DAY = 86400000;

(async () => {
  const r = { prueba: 'aperturaborde' };
  const { BleAckSystem } = await importSrc('ui/ble_ack.js');
  const V = await importSrc('vault/vault_manager.js');
  const { syncFp } = await importSrc('core/sync_fp.js');
  window.vaultLoadMessages = V.vaultLoadMessages;
  const NA = 'nxaaaaaaa1', NB = 'nxbbbbbbb2', DEV = 'AA:AA:AA:AA:AA:01';
  const ts0 = real() - 2 * DAY;
  // el mismo almacén guarda los dos chats: el de A (con NB) y el de B (con NA); a B le falta uno de A
  for (let j = 0; j < 4; j++) {
    const i = 'msg_' + (ts0 + j * 1000) + '_00000' + j;
    await V.vaultAppendMessage(NB, { msgId: i, content: 't' + j, timestamp: ts0 + j * 1000, _own: true, status: 'delivered', senderNexoId: NA });
    if (j) await V.vaultAppendMessage(NA, { msgId: i, content: 't' + j, timestamp: ts0 + j * 1000, _own: false, status: 'received', senderNexoId: NA });
  }
  const lados = {}; let corta = '';
  const lado = (me, peer, quien, otro) => {
    const s = new BleAckSystem({ localNexoId: me, groups: null, _isMsgInFlight: () => false, _receivedMessageIds: new Set() });
    s._contactOf = () => ({ nexoId: peer, proto: 2, publicKey: 'PK' }); s._syncFromLinkOwner = () => true; s._dispatchStatus = () => {}; s._syncLater = () => {};
    s._srSigned = () => Promise.resolve(true);
    s._syncSend = (d, nx, sess, st, rr, body) => { if (corta === st) return Promise.resolve(true); const p = JSON.parse(JSON.stringify({ v: 1, t: 'sd', fr: me, s: st, r: rr, b: body, _n: sess.n })); setTimeout(() => lados[otro]._handleSyncDiff(DEV, p), 1); return Promise.resolve(true); };
    s._syncVerify = (nx, sess, m) => Promise.resolve(sess.n === m._n);
    s.sendWithRetry = s.sendChunkedMessage = () => Promise.resolve(true);
    lados[quien] = s; return s;
  };
  const A = lado(NA, NB, 'A', 'B'), B = lado(NB, NA, 'B', 'A');
  let n = 100, pedidas = 0, contesta = true;
  // A pide; B contesta con su «sr» (por donde entra de verdad)
  A.sendSessionSync = () => {
    pedidas++; if (!contesta) return;
    const yo = ++n;
    (async () => { const Sa = await A._syncSummary(NB, 0), S = await B._syncSummary(NA, 0, Sa.own, 2); B._syncAnswered(DEV, NA, yo, S.floor, 2); A._handleSessionSyncResponse(DEV, { t: 'sr', fr: NB, z: S.z, o: S.own, x: 2, _n: yo }); })();
  };
  const pide = async () => { const p = pedidas; A.comparaSiToca(DEV, NB); await sleep(400); return pedidas - p; };

  // B1
  corta = 'i'; A.aperturaNueva(true);
  const b1 = [await pide()]; for (let k = 0; k < 5; k++) { corre += 3 * MIN; b1.push(await pide()); }
  r.B1_pedidas = b1; r.B1 = b1[0] === 1 && b1[1] === 1 && b1.reduce((a, x) => a + x, 0) === 3;
  // B2
  corta = ''; corre += H; A.aperturaNueva(true);
  const b2 = [await pide()]; r.B2_acabo = await hasta(() => logs.some((l) => /le reenvío 1 mío/.test(l)), 3000);
  for (let k = 0; k < 4; k++) { corre += 3 * MIN; b2.push(await pide()); }
  if (!r.B2_acabo) r.B2_dice = logs.filter((l) => /SYNC|rror/.test(l)).slice(-8).map((l) => l.slice(0, 160));
  r.B2_pedidas = b2; r.B2 = r.B2_acabo && b2.join() === '1,0,0,0,0';
  // B3: cada minuto durante 4 h
  contesta = false; corre += H; A.aperturaNueva(true);
  const t0 = Date.now(), min = [];
  for (let k = 0; k <= 240; k++) { const p = pedidas; A.comparaSiToca(DEV, NB); if (pedidas > p) min.push(Math.round((Date.now() - t0) / MIN)); corre += MIN; }
  r.B3_minutos = min; r.B3 = min.length >= 5 && min.length <= 8 && min[min.length - 1] >= 120;
  // B4
  corre -= 5 * H; r.B4 = A.aperturaNueva() === true;
  // B5: 40 textos de 4 KB del otro (recientes), 3 de un historial y 5 míos más viejos
  const it = (min2, x, c) => { const ts = real() - min2 * MIN, id = 'msg' + ts + 'x' + min2; return { id, ts, fp: syncFp(id), m: Object.assign({ msgId: id, timestamp: ts, content: c || 'mío', _own: true, status: 'sent' }, x) }; };
  const items = []; for (let k = 0; k < 40; k++) items.push(it(10 + k, { _own: false }, 'z'.repeat(4096)));
  for (let k = 0; k < 3; k++) items.push(it(60 + k, { hist: 1 }, 'z'.repeat(4096)));
  for (let k = 0; k < 5; k++) items.push(it(100 + k, {}));
  const dias = Array.from(new Set(items.map((x) => Math.floor(x.ts / DAY)))), otros = {}; dias.forEach((d) => { otros[d] = []; });
  let nb = -1, ns = -1; const d0 = logs.length;
  await Promise.resolve(A._syncApplyGroup(NB, 'grabcdefgh', { items }, dias, otros, 100 * 1024, (a, b) => { nb = a; ns = b; })).catch(() => {});
  r.B5_datos = { nb, ns, dice: (logs.slice(d0).find((l) => /grupo grabcdefgh/.test(l)) || '').slice(-60) };
  r.B5 = ns === 5 && nb > 0 && nb < 100;

  // B6
  const NC = 'nxccccccc3', K100 = 100 * 1024, nuevo = () => new BleAckSystem({ localNexoId: NA, groups: null, _isMsgInFlight: () => false, _receivedMessageIds: new Set() });
  const con = (p, ms) => Promise.race([p, sleep(ms).then(() => 'espera')]);
  { const s = nuevo(), x = {}, y = {}; const px = s._cupoToma(x, NB), py = s._cupoToma(y, NC); const a = await con(px, 500), antes = await con(py, 300);
    s._cupoGasta(x, 30000); if (x.suelta) x.suelta(); r.B6_datos = [a, antes, await con(py, 500)]; r.B6 = a === K100 && antes === 'espera' && r.B6_datos[2] === K100 - 30000; }
  // B7
  { const s = nuevo(); s.aperturaNueva(true); const x = {}, y = {}, z = {}; await con(s._cupoToma(x, NA), 500); const py = s._cupoToma(y, NB);
    s.apManual(NC, true); const c = await con(s._cupoToma(z, NC), 500); s._cupoGasta(x, 40000); if (x.suelta) x.suelta();
    r.B7_datos = [c, await con(py, 500)]; r.B7 = c === K100 && r.B7_datos[1] === K100 - 40000; }
  // B8 y B9: la misma comparación a medias
  const vueltas = async () => { const seg = [], t1 = Date.now(); for (let k = 0; k < 40; k++) { corre += 15000; const p = pedidas; A.comparaSiToca(DEV, NB); if (pedidas > p) { seg.push(Math.round((Date.now() - t1) / 1000)); await sleep(contesta ? 400 : 0); } } return seg; };
  corre += 6 * H; contesta = true; corta = 'i'; A.aperturaNueva(true); await pide(); contesta = false;
  r.B8_seg = await vueltas(); r.B8 = r.B8_seg.length === 2 && r.B8_seg[1] - r.B8_seg[0] >= 110;
  corre += H; contesta = true; A.aperturaNueva(true); await pide(); corta = '';
  const falta = (await V.vaultLoadMessages(NB)).find((m) => m.content === 't0');
  await V.vaultAppendMessage(NA, Object.assign({}, falta, { _own: false, status: 'received' }));
  r.B9_seg = await vueltas(); r.B9 = r.B9_seg.length === 1;

  r.resultado = ['B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7', 'B8', 'B9'].every((k) => r[k] === true) ? 'OK' : 'FALLO';
  ol('APERTURABORDE ' + JSON.stringify(r)); process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { ol('APERTURABORDE ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack).slice(0, 500) })); process.exit(1); });
