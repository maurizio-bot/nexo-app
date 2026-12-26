// F-208 (dueño 26-12: «si el otro teléfono ya despertó… debe llegar también lo demás»): el aviso de la nota se perdió, y también la única repetición que
// hacía el calendario al ver la app del otro. Al volver a verlo en línea, aunque no haya texto nuevo, sale otra vez solo el aviso: UNO por
// despertar aunque llegue el ✓✓ de otro mensaje, sin subir el archivo, y a B le queda una sola nota. Uso: node archivoenlinea.js <dir_build>
'use strict';
const { arnes } = require('./archivotoque_arnes');
arnes('archivoenlinea', async ({ r, relays, A, B, BLOB, texto, nota, tiene, confirmado, waitFor }) => {
  const traga = (si) => relays.forEach((x) => (si ? x.tragaTag('p=A_') : x.noTragaTag('p=A_')));
  const ack = A.bi.ackSystem, orig = ack._sendBlobPointer, peer = () => A.net.peers.get(B.id);
  let avisos = 0, pierde = true;
  ack._sendBlobPointer = function () { avisos++; if (pierde) traga(true); return orig.apply(this, arguments).finally(() => traga(false)); };
  const repite = A.net._calResend; let cal = 0;
  A.net._calResend = function (k) { if (k.indexOf(r._id) >= 0) { cal++; return; } return repite.apply(this, arguments); }; // se pierde
  // B se duerme (A deja de verlo) y vuelve con su app a la vista
  const despierta = async () => {
    A.adelanta(30000); peer().lastRx = 0; peer().up = false; const g = A.bi._netUp; let visto = false;
    A.bi._netUp = function (nx) { if (nx === B.id) visto = true; return g.apply(this, arguments); };
    B.net._hello(A.id); await waitFor(() => { A.net.tick(); return visto; }, 20000); A.bi._netUp = g; return visto;
  };
  const n = await nota(A, B, 9); r._id = n.id;
  r.pre_nota_en_una_palomita = (await waitFor(async () => (await A.estado(B.id, n.id)) === 'sent', 40000)) !== null;
  const subidos = () => relays[0].events.filter((e) => e.kind === BLOB).length, s0 = subidos();
  r.pre_un_aviso = avisos === 1;
  r.pre_despierta1 = await despierta();
  await waitFor(() => cal + avisos > 1, 10000);
  r.pre_despierta2 = await despierta(); const a2 = avisos;
  r.repite_al_verlo = (await waitFor(() => avisos > a2 || avisos > 1, 12000)) !== null;
  const a3 = avisos; pierde = false; A.adelanta(30000);
  texto(A, 'mismo despertar'); r.pre_texto = (await confirmado(A, B, 'mismo despertar')) !== null;
  await waitFor(() => { const e = ack._reofAcuse && ack._reofAcuse.get(B.id); return e && !e.timer; }, 10000); await new Promise((z) => setTimeout(z, 1500));
  r.uno_por_despertar = avisos === a3 && a3 <= 3;
  r.pre_despierta3 = await despierta();
  r.la_nota_llega = (await waitFor(() => tiene(B, A, n), 20000)) !== null;
  r.doble_palomita = (await waitFor(async () => /^(delivered|read)$/.test(await A.estado(B.id, n.id)), 20000)) !== null;
  r.sin_doble = (await B.msgs(A.id)).filter((m) => m.attachmentType === 'audio').length === 1;
  r.sin_subir_otra_vez = subidos() <= s0; r.avisos = avisos; r.calendario = cal; delete r._id;
  return Object.keys(r).every((k) => typeof r[k] !== 'boolean' || r[k] === true);
});
