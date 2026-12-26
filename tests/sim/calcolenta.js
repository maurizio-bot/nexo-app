// F-208 d (dueño 26-12): una calcomanía propia (texto largo, va en trozos) mandada mientras sube una nota de voz con señal muy débil se quedaba girando
// y no salía. Toda la subida de A pasa por UNA línea de 12 KB/s (así la ve también la app: bufferedAmount), y B despierta hasta el final. La
// calcomanía tiene que quedar en ✓ o ✓✓ y llegar a B, una sola vez, y la nota también, sin que A corte la conexión. Uso: node calcolenta.js <dir_build>
'use strict';
const { arnes } = require('./archivotoque_arnes');
arnes('calcolenta', async ({ r, A, B, nota, tiene, waitFor }) => {
  A.linea.bps = 12000;
  const n = await nota(A, B, 7);
  r.pre_nota_subiendo = (await waitFor(() => A.linea.cola > 20000, 20000)) !== null;
  const img = 'data:image/webp;base64,' + Buffer.alloc(24000, 7).toString('base64');
  A.win.__nexoSendSticker(B.id, { img });
  let s = null; const mio = async () => !!(s = (await A.msgs(B.id)).find((m) => m._own && String(m.content).indexOf('nexo_sticker') >= 0));
  r.pre_calcomania = (await waitFor(mio, 5000)) !== null;
  r.pre_nota_aun_subiendo = A.linea.cola > 0 && !(await tiene(B, A, n));
  const en = async () => (await B.msgs(A.id)).filter((m) => !m._own && String(m.content).indexOf(img.slice(0, 200)) >= 0).length;
  r.calcomania_llega_s = await waitFor(async () => (await en()) > 0, 90000);
  r.calcomania_llega = r.calcomania_llega_s !== null;
  r.calcomania_confirmada = (await waitFor(async () => (await mio()) && /^(delivered|read)$/.test(s.status), 30000)) !== null;
  r.nota_llega = (await waitFor(() => tiene(B, A, n), 90000)) !== null;
  r.una_sola = (await en()) === 1;
  r.sin_cortes = !A.log(/\[NET\] Relé .* no contesta/);
  r.subido_kb = Math.round(A.linea.total / 1024);
  return Object.keys(r).every((k) => typeof r[k] !== 'boolean' || r[k] === true);
});
