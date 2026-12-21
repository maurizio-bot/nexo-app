// S-11 (dueño 21-12: «al entrar a un chat me llegan de golpe todos los mensajes»). Dos causas leídas en el código y el registro real:
//  · SINCRONÍA (src/ui/ble_sync.js): con > 1900 guardados el chat «difiere» siempre (yo 2095, el otro 2062) y cada vuelta (al abrir y cada
//    15 s) reenvía hasta 100 que el otro YA tenía («[SYNC] guardo un texto viejo …: ya estaba»). Las huellas de un día van en varias partes
//    «sd i» (150 por parte) y por internet/relés llegan en otro orden: la parte final (e:1) llegaba antes que las otras y se comparaba con
//    la lista a medias. Además la espera de reenvío (_syncResent) vivía solo en memoria: al reiniciar, todo volvía a salir.
//  · CALENDARIO DE INTERNET (src/net/net_cal.js): un ✓✓ repetido sin envío esperando se tiraba sin avisar al calendario (ble_ack.js), lo
//    entregado no sobrevivía al reinicio (un reenvío lo volvía GUARDADO), lo caducado (> 7 d) se recargaba y «un envío más» al ver al
//    contacto con la app abierta salía también para lo que el chat ya tiene con ✓✓.
// Comprueba (por los métodos reales; el transporte entre los dos lados es de la prueba, y puede desordenar como un relé):
//  R1  2400 vs 2600 guardados (suelo activo), los dos con el mismo historial salvo 2 míos que el otro perdió y 3 míos «pendiente» que el
//      otro sí tiene; las partes «i» llegan al revés: se reenvían SOLO los 2 que faltan (nada que el otro ya tenga);
//  R1b otra vuelta enseguida (reabrir) y otra tras REINICIAR la app (memoria nueva, < 1 min): no se reenvía nada de lo ya reenviado;
//  R2  un ✓✓ repetido (id ya visto, sin envío esperando) cierra la entrada GUARDADA del calendario;
//  R3  el calendario no conserva ni da «un envío más» a lo caducado, ni a lo que el chat ya tiene con ✓✓;
//  R4  lo entregado sobrevive al reinicio del calendario: un reenvío posterior del mismo id no lo deja GUARDADO.
// Uso: node s11rafaga.js [dir_build]   (en local, sin argumento, carga src/ del repositorio)
'use strict';
const path = require('path');
const { pathToFileURL } = require('url');
const { JSDOM } = require('jsdom');
const base = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '..', '..');
const importSrc = (rel) => import(pathToFileURL(path.join(base, 'src', rel)).href);
const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://localhost/' });
global.window = dom.window; global.document = dom.window.document; global.localStorage = dom.window.localStorage;
for (const k of ['navigator', 'HTMLElement', 'Node', 'CustomEvent', 'Event', 'MutationObserver', 'getComputedStyle']) { try { if (!(k in global)) global[k] = dom.window[k]; } catch (e) {} }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const realNow = Date.now; let skew = 0; Date.now = () => realNow() + skew;
const logs = []; const ol = console.log; console.log = (...a) => { logs.push(a.join(' ')); }; console.warn = console.log;

(async () => {
  const r = { prueba: 's11rafaga', build: path.basename(base) };
  const { BleAckSystem } = await importSrc('ui/ble_ack.js');
  const { netCal } = await importSrc('net/net_cal.js');
  const NA = 'nxaaaaaaa1', NB = 'nxbbbbbbb2', DEVA = 'AA:AA:AA:AA:AA:01', DEVB = 'BB:BB:BB:BB:BB:02';
  // ---------- R1: sincronía con historial grande ----------
  const DAY = 86400000, t0 = Math.floor((realNow() - 40 * DAY) / DAY) * DAY + 3600000;
  const vault = { [NB]: [], [NA]: [] }; // vault[NB] = el chat de A con B; vault[NA] = el chat de B con A
  let k = 0;
  const mk = (ts, ownA) => { const id = 'msg_' + ts + '_' + (++k).toString(36).padStart(6, '0'); return { id, ts, ownA }; };
  const hist = [];
  for (let i = 0; i < 200; i++) hist.push(Object.assign(mk(t0 + i * 60000, false), { soloB: true })); // B guarda más atrás (2600 > 1900)
  for (let d = 2; d < 12; d++) for (let i = 0; i < 240; i++) hist.push(mk(t0 + d * DAY + i * 60000, i % 2 === 0));
  const perdidosB = [hist[200 + 3 * 240 + 10].id, hist[200 + 3 * 240 + 20].id]; // míos (A), con ✓✓, que B perdió
  const pendA = [hist[200 + 5 * 240 + 30].id, hist[200 + 5 * 240 + 40].id, hist[200 + 5 * 240 + 50].id]; // míos «pendiente» que B sí tiene
  hist.forEach((h) => {
    const base = { msgId: h.id, messageId: h.id, content: 'texto ' + h.id.slice(-6), text: 'texto ' + h.id.slice(-6), timestamp: h.ts, seq: 0 };
    if (!h.soloB) vault[NB].push(Object.assign({}, base, h.ownA ? { _own: true, status: pendA.includes(h.id) ? 'pending' : 'delivered', senderNexoId: NA } : { _own: false, status: 'received', senderNexoId: NB }));
    if (perdidosB.includes(h.id)) return;
    vault[NA].push(Object.assign({}, base, h.ownA ? { _own: false, status: 'received', senderNexoId: NA } : { _own: true, status: 'delivered', senderNexoId: NB }));
  });
  window.vaultLoadMessages = async (cid) => (vault[cid] || []).map((m) => Object.assign({}, m));
  const sides = {};
  const sent = { A: [], B: [] }, yaEstaba = { A: 0, B: 0 };
  const iHold = [];
  let desorden = true;
  const deliver = (to, dev, pkt) => setTimeout(() => { try { sides[to]._handleSyncDiff(dev, pkt); } catch (e) {} }, 1);
  const mkSide = (who) => {
    const me = who === 'A' ? NA : NB, peer = who === 'A' ? NB : NA, myDev = who === 'A' ? DEVA : DEVB, other = who === 'A' ? 'B' : 'A';
    const ble = { localNexoId: me, groups: null, _isMsgInFlight: () => false };
    const s = new BleAckSystem(ble);
    s._contactOf = () => ({ nexoId: peer, proto: 2, publicKey: 'PK' });
    s._syncFromLinkOwner = () => true;
    s._dispatchStatus = () => {};
    // transporte de la prueba: el paquete «sd» tal cual (JSON), con el número de su sesión (la firma real lo ata a él)
    s._syncSend = function(deviceId, nx, sess, st, rr, body) {
      const pkt = JSON.parse(JSON.stringify({ v: 1, t: 'sd', fr: me, s: st, r: rr, b: body, _n: sess.n }));
      if (st === 'i' && desorden) { iHold.push(pkt); if (body.e) { const l = iHold.splice(0).reverse(); l.forEach((p) => deliver(other, myDev, p)); } }
      else deliver(other, myDev, pkt);
      return Promise.resolve(true);
    };
    s._syncVerify = (nx, sess, msg) => Promise.resolve(sess.n === msg._n);
    const out = (deviceId, txt, msgId) => {
      sent[who].push(msgId);
      const dst = vault[me]; // el chat del otro conmigo
      if (dst.some((m) => m.msgId === msgId)) yaEstaba[other]++;
      else if (!s._dropOut) dst.push({ msgId, messageId: msgId, content: txt, text: txt, _own: false, status: 'received', timestamp: Date.now(), seq: 0, senderNexoId: me });
      return Promise.resolve(true);
    };
    s.sendWithRetry = out; s.sendChunkedMessage = (d, txt, o, id) => out(d, txt, id);
    sides[who] = s;
    return s;
  };
  mkSide('A'); mkSide('B');
  let nn = 1000;
  const vuelta = async () => {
    const A = sides.A, B = sides.B, n = ++nn;
    const S1 = await A._syncSummary(NB, 0);
    const S = await B._syncSummary(NA, 0, S1.own, 2);
    B._syncAnswered(DEVA, NA, n, S.floor, 2);
    A._syncStart(DEVB, NB, n, { z: S.z, o: S.own, oa: S1.own, x: 2 });
    await sleep(1500);
  };
  await vuelta();
  const v1 = { A: sent.A.slice(), B: sent.B.slice() };
  r.R1_datos = { guardadosA: vault[NB].length, guardadosB: vault[NA].length + perdidosB.length, reenviaA: v1.A.length, reenviaB: v1.B.length, yaEstaba: Object.assign({}, yaEstaba) };
  r.R1 = v1.A.length === 2 && perdidosB.every((id) => v1.A.includes(id)) && v1.B.length === 0 && yaEstaba.A === 0 && yaEstaba.B === 0;
  // R1b: lo reenviado «no llegó» (se perdió por el camino): reabrir enseguida y tras reiniciar (< 1 min) no lo vuelve a mandar
  vault[NA] = vault[NA].filter((m) => !perdidosB.includes(m.msgId));
  sent.A.length = 0; sent.B.length = 0;
  sides.A._dropOut = true;
  skew += 25000; await vuelta();
  const reabrir = sent.A.length + sent.B.length;
  skew += 25000; mkSide('A'); sides.A._dropOut = true; await vuelta(); // «reinicio»: memoria nueva del lado A
  const reiniciar = sent.A.length + sent.B.length - reabrir;
  r.R1b_datos = { reabrir, reiniciar };
  r.R1b = reabrir === 0 && reiniciar === 0;
  skew = 0;

  // ---------- R2: ✓✓ repetido sin envío esperando → el calendario lo cierra ----------
  const mkNet = (state) => { const n = Object.assign({ state: state || {}, _saveState() {}, send: () => Promise.resolve(true) }, netCal); return n; };
  const net2 = mkNet();
  const id2 = 'msg_' + (realNow() - 3600000) + '_r2r2r2';
  net2.calSale(NB, id2, 10, realNow() - 3600000); net2.calGuardado(NB, id2, realNow() - 3600000);
  const sys2 = new BleAckSystem({ localNexoId: NA, net: net2 });
  sys2.receivedAcks.add('ack:' + id2); // su ✓✓ ya se vio antes en esta sesión (p. ej. por Bluetooth, cuando aún no había sobre por internet)
  sys2._applyAck({ type: 'ack', from: NB, msgId: id2 }, id2);
  await sleep(50);
  r.R2_estado = (net2._cal().get(NB + '|' + id2) || {}).estado || null;
  r.R2 = r.R2_estado === 'ENTREGADO';

  // ---------- R5 (frío S-11, 1): el ✓✓ repetido no cierra lo que la sincronía reabrió, ni la entrada de OTRO contacto ----------
  const net5 = mkNet(), t5 = realNow() - 3600000, id5 = 'msg_' + t5 + '_r5r5r5', NC = 'nxc5c5c5c5';
  net5.calSale(NB, id5, 10, t5); net5.calGuardado(NB, id5, t5); net5.calAcuse(id5);   // su primer ✓✓: entregado
  net5.calSincro(NB, [id5], realNow());                                                  // la sincronía demuestra que NO lo tiene
  net5.calSale(NB, id5, 10, realNow()); net5.calGuardado(NB, id5, realNow());            // se reenvía: guardado otra vez
  const sys5 = new BleAckSystem({ localNexoId: NA, net: net5 });
  sys5.receivedAcks.add('ack:' + id5);
  sys5._applyAck({ type: 'ack', from: NB, msgId: id5 }, id5);                            // el ✓✓ viejo, repetido por un relé
  const id5b = 'msg_' + t5 + '_r5otro';
  net5.calSale(NC, id5b, 10, t5); net5.calGuardado(NC, id5b, t5);
  sys5.receivedAcks.add('ack:' + id5b);
  sys5._applyAck({ type: 'ack', from: NB, msgId: id5b }, id5b);                          // repetido que dice venir de B, entrada de C
  await sleep(50);
  r.R5_datos = { reabierto: (net5._cal().get(NB + '|' + id5) || {}).estado || null, otro: (net5._cal().get(NC + '|' + id5b) || {}).estado || null };
  r.R5 = r.R5_datos.reabierto === 'GUARDADO' && r.R5_datos.otro === 'GUARDADO';
  // ---------- R6 (frío S-11, 2): con la app abierta, lo reabierto por la sincronía sale otra vez aunque el chat diga ✓✓ ----------
  const net6 = mkNet(), t6 = realNow() - 3600000, id6 = 'msg_' + t6 + '_r6r6r6', salen6 = [];
  net6.send = (nx, p) => { try { salen6.push(JSON.parse(p).msgId); } catch (e) {} return Promise.resolve(true); };
  net6.calSale(NB, id6, 10, t6, '{"v":1,"type":"chat","msgId":"' + id6 + '"}'); net6.calGuardado(NB, id6, t6); net6.calAcuse(id6);
  net6.calSincro(NB, [id6], realNow() - 60000);
  net6.calSale(NB, id6, 10, realNow() - 60000, '{"v":1,"type":"chat","msgId":"' + id6 + '"}'); net6.calGuardado(NB, id6, realNow() - 60000);
  vault[NB] = [{ msgId: id6, messageId: id6, _own: true, status: 'delivered', content: 'x' }];
  await Promise.resolve(net6.calContactoApp(NB, realNow()));
  await sleep(300);
  r.R6_datos = { estado: (net6._cal().get(NB + '|' + id6) || {}).estado || null, salen6 };
  r.R6 = r.R6_datos.estado !== 'ENTREGADO' && r.R6_datos.estado !== 'LEIDO';

  // ---------- R3: lo caducado y lo que el chat ya tiene con ✓✓ ----------
  const now3 = realNow(), CAD = 7 * DAY;
  const idViejo = 'msg_' + (now3 - CAD - 3 * 3600000) + '_viejo1', idOk = 'msg_' + (now3 - 2 * 3600000) + '_conok1', idNo = 'msg_' + (now3 - 3600000) + '_sinok1';
  const st3 = { cal: [
    [NB + '|' + idViejo, now3 - CAD - 2 * 3600000, '', [], 0, 0, '{"v":1,"type":"chat","msgId":"' + idViejo + '"}', 0],
    [NB + '|' + idOk, now3 - 2 * 3600000, '', [], 0, 0, '{"v":1,"type":"chat","msgId":"' + idOk + '"}', 0],
    [NB + '|' + idNo, now3 - 3600000, '', [], 0, 0, '{"v":1,"type":"chat","msgId":"' + idNo + '"}', 0],
  ] };
  vault[NB] = [{ msgId: idOk, messageId: idOk, _own: true, status: 'delivered', content: 'x' }, { msgId: idNo, messageId: idNo, _own: true, status: 'sent', content: 'y' }, { msgId: idViejo, messageId: idViejo, _own: true, status: 'sent', content: 'z' }];
  const net3 = mkNet(st3), salen = [];
  net3.send = (nx, p) => { try { salen.push(JSON.parse(p).msgId); } catch (e) {} return Promise.resolve(true); };
  net3._cal();
  const linea = net3.calLine();
  await Promise.resolve(net3.calContactoApp(NB, now3));
  await sleep(300);
  r.R3_datos = { linea: linea.slice(0, 80), salen, viejo: (net3._cal().get(NB + '|' + idViejo) || {}).estado || null, conOk: (net3._cal().get(NB + '|' + idOk) || {}).estado || null };
  r.R3 = !salen.includes(idViejo) && !salen.includes(idOk) && salen.includes(idNo) && /: 2 guardado|: 1 guardado/.test(linea) && !/: 3 guardado/.test(linea)
    && r.R3_datos.viejo === null && r.R3_datos.conOk !== 'GUARDADO';

  // ---------- R4: lo entregado sobrevive al reinicio ----------
  const st4 = {}, net4 = mkNet(st4), now4 = realNow(), id4 = 'msg_' + (now4 - 600000) + '_entre4';
  net4.calSale(NB, id4, 10, now4 - 600000); net4.calGuardado(NB, id4, now4 - 590000); net4.calAcuse(id4);
  const net4b = mkNet(JSON.parse(JSON.stringify(st4))); // reinicio: lo que quedó en disco
  const per = net4b.calPermiso(NB, id4, now4);
  net4b.calSale(NB, id4, 10, now4); net4b.calGuardado(NB, id4, now4);
  r.R4_datos = { permiso: per, estado: (net4b._cal().get(NB + '|' + id4) || {}).estado || null };
  r.R4 = per.ok === false && !!per.entregado && r.R4_datos.estado !== 'GUARDADO';

  r.resultado = ['R1', 'R1b', 'R2', 'R3', 'R4', 'R5', 'R6'].every((x) => r[x] === true) ? 'OK' : 'FALLO';
  if (r.resultado !== 'OK') r.registro = logs.filter((l) => /\[SYNC\]|\[RUTA\]/.test(l)).slice(-12);
  ol('S11RAFAGA ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { ol('S11RAFAGA ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack || e) })); process.exit(1); });
