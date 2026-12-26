// F-208 (lectura en frío, 4 y 6): el aviso de una nota de grupo (la copia de B) se pierde siempre. En cada despertar de B, con otro saludo y con el ✓✓ de otro
// mensaje, sale UNA copia por el aire (el calendario o la tanda de avisos, no los dos) y nunca se sube otra vez la nota.
// Y una nota 1 a 1 que sube en un momento da dos toques: el del principio no se come el del final. Uso: node archivogrupouno.js <dir_build>
'use strict';
const { arnes } = require('./archivotoque_arnes');
arnes('archivogrupouno', async ({ r, relays, A, B, BLOB, texto, nota, tiene, confirmado, sleep, waitFor }) => {
  const peer = A.net.peers.get(B.id); await sleep(500); peer._wakeAt = 0; const t0 = A.toques.length;
  const u = await nota(A, B, 3); r.pre_uno_a_uno = (await waitFor(() => tiene(B, A, u), 20000)) !== null; await sleep(1000);
  r.toques = A.toques.length - t0; r.dos_toques = r.toques === 2;
  const g = { id: A.bi.groups.create('Paseo', [B.id]).id }, ack = A.bi.ackSystem;
  await A.bi.openChat(g.id); await sleep(800);
  const traga = (si) => relays.forEach((x) => (si ? x.tragaTag('p=A_') : x.noTragaTag('p=A_')));
  const env = A.bi.groups.sendText; A.bi.groups.sendText = function () { traga(true); return env.apply(this, arguments); };
  const n = await nota(A, g, 6);
  const copia = async () => (await A.msgs(B.id)).find((x) => x._own && x.hidden && String(x.msgId || x.messageId).indexOf(n.id) === 0);
  r.pre_copia = (await waitFor(async () => ((await copia()) || {}).status === 'sent', 40000)) !== null;
  await sleep(1500); traga(false); const wid = (await copia()).msgId, subidos = () => relays[0].events.filter((e) => e.kind === BLOB).length, s0 = subidos();
  // por el aire: lo del calendario y lo que manda la tanda. Se pierde: no llega a salir, pero queda apuntado como guardado hace un momento
  let aire = 0; const cr = A.net._calResend, sr = ack.sendWithRetry, sc = ack.sendChunkedMessage, cal = () => A.net.calDe(B.id, wid);
  const perdido = () => { aire++; const c = cal(); if (c) { c.estado = 'GUARDADO'; c.guardadoAt = A.win.Date.now(); } };
  A.net._calResend = function (k) { if (k.indexOf(wid) >= 0) return perdido(); return cr.apply(this, arguments); };
  ack.sendWithRetry = function (d, x, id) { if (id === wid) { perdido(); return Promise.resolve(); } return sr.apply(this, arguments); };
  ack.sendChunkedMessage = function (d, x, o, id) { if (id === wid) { perdido(); return Promise.resolve(); } return sc.apply(this, arguments); };
  const tanda = async () => { await waitFor(() => { const e = ack._reofAcuse && ack._reofAcuse.get(B.id); return !e || !e.timer; }, 15000); await sleep(1500); };
  const saluda = async (dormido) => {
    if (dormido) { peer.lastRx = 0; peer.up = false; }
    const f = A.net.calContactoApp; let visto = false; A.net.calContactoApp = function () { visto = true; return f.apply(this, arguments); };
    A.adelanta(30000); peer.lastRx = 0; B.net._hello(A.id); await waitFor(() => { A.net.tick(); return visto; }, 20000); A.net.calContactoApp = f; await sleep(1800); await tanda(); return visto;
  };
  await A.bi.openChat(B.id); await sleep(500); const porDespertar = [];
  for (let i = 0; i < 2; i++) {
    const a0 = aire; r['pre_despierta' + i] = await saluda(true);
    await saluda(false);
    A.adelanta(30000); texto(A, 'otro' + i); r['pre_texto' + i] = (await confirmado(A, B, 'otro' + i)) !== null; await tanda();
    porDespertar.push(aire - a0);
  }
  r.por_despertar = porDespertar.join(','); r.una_por_despertar = porDespertar.every((x) => x === 1);
  r.sin_subir_otra_vez = subidos() <= s0;
  return Object.keys(r).every((k) => typeof r[k] !== 'boolean' || r[k] === true);
});
