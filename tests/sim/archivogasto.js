// F-208: el caso normal (el otro despierto, sin fallos) no gasta nada de más salvo el toque del principio: una subida, un aviso, un intento de bajada,
// ninguna repetición, ni con el ✓✓ de otro mensaje y otro despertar después. Uso: node archivogasto.js <dir_build>
'use strict';
const { arnes } = require('./archivotoque_arnes');
arnes('archivogasto', async ({ r, relays, A, B, BLOB, texto, nota, tiene, confirmado, sleep, waitFor }) => {
  const ack = A.bi.ackSystem, peer = A.net.peers.get(B.id), n = { subidas: 0, avisos: 0, calendario: 0, intentos: 0, preguntas: 0, toques: 0 }, ids = [];
  const cuenta = (o, f, k, si) => { const g = o[f]; o[f] = function (a) { if (!si || si(a)) n[k]++; return g.apply(this, arguments); }; };
  cuenta(ack, '_stageBlobGo', 'subidas'); cuenta(ack, '_sendBlobPointer', 'avisos'); cuenta(ack, '_blobSigue', 'preguntas');
  cuenta(A.net, '_calResend', 'calendario', (k) => ids.some((x) => String(k).indexOf(x) >= 0)); cuenta(B.bi, '_blobTryLocal', 'intentos');
  peer._wakeAt = 0; const t0 = A.toques.length;
  const v = await nota(A, B, 4); ids.push(v.id);
  r.pre_llega = (await waitFor(() => tiene(B, A, v), 20000)) !== null;
  r.pre_doble = (await waitFor(async () => /^(delivered|read)$/.test(await A.estado(B.id, v.id)), 20000)) !== null; await sleep(1000);
  n.toques = A.toques.length - t0; const trozos = relays[0].events.filter((e) => e.kind === BLOB).length;
  A.adelanta(30000); texto(A, 'despues'); r.pre_despues = (await confirmado(A, B, 'despues')) !== null;
  A.bi._netUp(B.id); await sleep(500); await waitFor(() => { const e = ack._reofAcuse && ack._reofAcuse.get(B.id); return !e || !e.timer; }, 15000); await sleep(2000);
  Object.assign(r, n); r.trozos_guardados = trozos;
  r.nada_de_mas = n.subidas === 1 && n.avisos === 1 && n.calendario === 0 && n.intentos === 1 && n.preguntas === 0 && n.toques === 2;
  return Object.keys(r).every((k) => typeof r[k] !== 'boolean' || r[k] === true);
});
