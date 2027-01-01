// F-282 (S24 → S23, 30-12: un audio con ✓✓ azul que el otro no tiene). Con la app de B dormida, su teléfono da la ✓✓ al guardar el AVISO del archivo
// y, si B contesta desde la notificación (F-233), también su «leído». A tomaba ese «leído» por «ya lo bajé» y borraba los trozos de los relés; y como ya
// tenía ✓✓, al comparar los chats no lo volvía a mandar. Dos teléfonos con la app real, solo por internet, y relés que borran lo que se les pide borrar.
//  L1 ✓✓ y «leído» sin haber bajado nada: los trozos siguen en los relés y A no lo enseña leído; B lo baja después y entonces sí queda leído;
//  L2 ya se perdieron los trozos (relé que no los guardó): al comparar los chats, A lo sube otra vez y B lo tiene.
// Uso: node leidosinbajar.js <dir_build>
'use strict';
const { arnes } = require('./archivotoque_arnes');
arnes('leidosinbajar', async ({ r, relays, A, B, BLOB, nota, tiene, sleep, waitFor }) => {
  relays.forEach((x) => { x.opts.honorDeletes = true; });
  const trozos = () => relays.reduce((n, x) => n + x.events.filter((e) => e.kind === BLOB).length, 0), mira = (n) => A.estado(B.id, n.id);
  const esconde = () => relays.forEach((x) => x.hideTag('p=B_', BLOB)), enseña = () => relays.forEach((x) => x.showTag('p=B_'));
  const espera = (n) => waitFor(() => Array.from((B.bi._blobIn || new Map()).values()).some((j) => j.messageId === n.id && j.timer && !j.running), 60000);
  // lo que manda el teléfono de B sin la app (NetBg.publishDeliveryAck y AvisoLibro → NetBg.leido): el mismo paquete firmado, sin «ya lo bajé»
  const teléfono = async (n) => { B.bi.ackSystem.sendAck(null, n.id, A.id); await waitFor(async () => /^(delivered|read)$/.test(await mira(n)), 15000); B.bi.ackSystem.sendReadReceipt(null, n.id, A.id); await sleep(4000); };

  esconde(); const n1 = await nota(A, B, 3);
  r.pre_L1_sin_bajar = (await espera(n1)) !== null; const t0 = trozos(); r.pre_L1_trozos = t0 > 0;
  await teléfono(n1); r.L1_estado = await mira(n1);
  r.L1_no_borra = trozos() === t0; r.L1_no_leido = r.L1_estado === 'delivered';
  enseña(); B.bi._blobRetryNow();
  r.L1_baja = (await waitFor(() => tiene(B, A, n1), 20000)) !== null;
  r.L1_leido_al_bajar = (await waitFor(async () => (await mira(n1)) === 'read', 15000)) !== null;
  r.L1_limpia = (await waitFor(() => trozos() === 0, 15000)) !== null;

  esconde(); const n2 = await nota(A, B, 9); r.pre_L2_sin_bajar = (await espera(n2)) !== null;
  await teléfono(n2); relays.forEach((x) => { x.events = x.events.filter((e) => e.kind !== BLOB); }); enseña();
  B.bi._blobRetryNow(); await espera(n2); r.pre_L2_perdido = !(await tiene(B, A, n2));
  [A, B].forEach((p) => p.adelanta(11 * 60000)); // su aviso es reciente (10 min): hasta entonces se espera a que lo baje de ahí
  A.bi.ackSystem.aperturaNueva(true); r.pre_L2_compara = A.bi.ackSystem.comparaSiToca('net:' + B.id, B.id) !== false;
  r.L2_llega_s = await waitFor(() => tiene(B, A, n2), 90000); r.L2_llega = r.L2_llega_s !== null;
  return Object.keys(r).every((k) => typeof r[k] !== 'boolean' || r[k] === true);
});
