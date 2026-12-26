// F-208: la nota de voz subió y su aviso quedó en ✓ (un relé dijo OK), pero a B no le llegó; el texto de después sí, con su ✓✓. Desde la F-21 el ✓✓ de uno
// más nuevo vuelve a mandar lo anterior que sigue en ✓; a un archivo se lo salta durante 10 min si su aviso es reciente («ya está en su buzón de
// archivos»). Tiene que volver a salir el aviso (unos KB, no el archivo). Los relés se tragan SOLO el aviso: OK sin guardarlo.
// Comparación: un texto en la misma situación sí vuelve a salir. Uso: node archivosinaviso.js <dir_build>
'use strict';
const { arnes } = require('./archivotoque_arnes');
arnes('archivosinaviso', async ({ r, relays, A, B, BLOB, texto, nota, tiene, confirmado, waitFor }) => {
  const traga = (si) => relays.forEach((x) => (si ? x.tragaTag('p=A_') : x.noTragaTag('p=A_')));
  const ack = A.bi.ackSystem, orig = ack._sendBlobPointer;
  const net = A.net, id0 = net._newMsgId; let conId = 0;
  // el aviso sale en UN sobre con su id: lo que el teléfono del otro (NetBg.kt, NetAckGate.toca) avisa y confirma él mismo, sin su app
  net._newMsgId = function (p) { const v = id0.apply(this, arguments); if (v && r._id && v === r._id && /"type":"chat"/.test(p)) conId++; return v; };
  ack._sendBlobPointer = function (cid, fileId) { r._id = fileId; traga(true); return orig.apply(this, arguments).finally(() => traga(false)); };
  const n = await nota(A, B, 8);
  r.pre_nota_en_una_palomita = (await waitFor(async () => (await A.estado(B.id, n.id)) === 'sent', 40000)) !== null;
  ack._sendBlobPointer = orig;
  r.pre_aviso_en_un_sobre_con_id = conId >= 1; delete r._id;
  r.pre_trozos_en_los_reles = relays.some((x) => x.events.some((e) => e.kind === BLOB));
  traga(true); texto(A, 'viejo'); r.pre_texto_viejo_en_una_palomita = (await waitFor(async () => (await A.msgs(B.id)).some((m) => m._own && m.content === 'viejo' && m.status === 'sent'), 20000)) !== null; traga(false);
  r.pre_B_sin_nada = !(await tiene(B, A, n)) && !(await B.msgs(A.id)).some((m) => m.content === 'viejo') && !(B.bi._blobIn && B.bi._blobIn.size);
  A.adelanta(60000); // un minuto después: ya no es «recién salido» (10 s) y sigue siendo un aviso de menos de 10 min
  texto(A, 'nuevo');
  r.pre_nuevo_confirmado = (await confirmado(A, B, 'nuevo')) !== null;
  r.comparacion_el_texto_viejo_llega = (await waitFor(async () => (await B.msgs(A.id)).some((m) => m.content === 'viejo'), 20000)) !== null;
  r.la_nota_llega = (await waitFor(() => tiene(B, A, n), 12000)) !== null;
  r.A_la_salta_por_reciente = A.log(/le falta pero ya está en su buzón de archivos/);
  // control: con el aviso otra vez, baja lo que ya estaba en los relés
  if (!r.la_nota_llega) { const rec = ack._blobRecord(n.id); delete rec.to[B.id]; A.bi.sendFile(B.id, n.id, n.b64, { type: 'audio', format: 'mp4', duration: 9, mimeType: 'audio/mp4' }).catch(() => {}); }
  const subidos = relays[0].events.filter((e) => e.kind === BLOB).length;
  r.control_llega = (await waitFor(() => tiene(B, A, n), 30000)) !== null;
  r.control_sin_subir_otra_vez = relays[0].events.filter((e) => e.kind === BLOB).length === subidos;
  return Object.keys(r).every((k) => typeof r[k] !== 'boolean' || k === 'A_la_salta_por_reciente' || r[k] === true);
});
