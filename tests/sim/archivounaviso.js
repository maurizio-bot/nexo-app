// F-208 (lectura en frío, 2 y 3): los avisos de dos notas se perdieron hace más de 10 min; llega el ✓✓ de otro mensaje JUSTO al ver a B en línea. Cada aviso sale
// UNA vez y no se vuelve a subir el archivo; un minuto después, otro ✓✓ tampoco lo saca ni lo sube. Uso: node archivounaviso.js <dir_build>
'use strict';
const { arnes } = require('./archivotoque_arnes');
arnes('archivounaviso', async ({ r, relays, A, B, BLOB, texto, nota, confirmado, sleep, waitFor }) => {
  const traga = (si) => relays.forEach((x) => (si ? x.tragaTag('p=A_') : x.noTragaTag('p=A_')));
  const ack = A.bi.ackSystem, orig = ack._sendBlobPointer; let avisos = 0, subidas = 0; const ids = [];
  ack._sendBlobPointer = function () { avisos++; traga(true); return orig.apply(this, arguments).finally(() => traga(false)); }; // se pierden todos
  const go = ack._stageBlobGo; ack._stageBlobGo = function () { subidas++; return go.apply(this, arguments); };
  const rep = A.net._calResend; A.net._calResend = function (k) { if (ids.some((x) => k.indexOf(x) >= 0)) return; return rep.apply(this, arguments); };
  for (const s of [9, 11]) { const n = await nota(A, B, s); ids.push(n.id); r['pre_una_palomita' + s] = (await waitFor(async () => (await A.estado(B.id, n.id)) === 'sent', 40000)) !== null; }
  r.pre_dos_avisos = avisos === 2 && subidas === 2;
  const tanda = async () => { await waitFor(() => { const e = ack._reofAcuse && ack._reofAcuse.get(B.id); return e && !e.timer; }, 15000); await sleep(4000); };
  A.adelanta(15 * 60000);
  // Los dos en el mismo día UTC: si no, A manda al buzón de mañana y lo que falla es el reloj de la prueba, no el aviso (archivotoque_arnes.js)
  const dia = (p) => Math.floor(p.win.Date.now() / 86400000); r.pre_mismo_dia = dia(A) === dia(B);
  texto(A, 'uno'); r.pre_uno = (await confirmado(A, B, 'uno')) !== null; // su ✓✓ y verlo en línea, en la misma tanda
  A.bi._netUp(B.id); await tanda();
  r.avisos_al_verlo = avisos - 2; r.sale_una_vez = avisos === 4;
  for (let i = 0; i < 2; i++) { A.adelanta(61000); texto(A, 'mas' + i); r['pre_mas' + i] = (await confirmado(A, B, 'mas' + i)) !== null; await tanda(); }
  r.sin_otro_en_el_mismo_despertar = avisos === 4; r.avisos = avisos;
  r.sin_subir_otra_vez = subidas === 2; r.subidas = subidas;
  return Object.keys(r).every((k) => typeof r[k] !== 'boolean' || r[k] === true);
});
