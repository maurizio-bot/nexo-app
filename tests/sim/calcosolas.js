// F-102 / F-208 (27-12): con la señal muy débil, dos calcomanías propias seguidas (texto largo, van en trozos) llenan solas la subida, sin ningún
// archivo de por medio. Los relés tardan en contestar porque lo que falta por salir hace cola, no porque la conexión esté muerta: A no la corta (cada
// corte tira lo que iba a medias y se vuelve a subir) y las dos llegan, una sola vez. Uso: node calcosolas.js <dir_build>
'use strict';
const { arnes } = require('./archivotoque_arnes');
arnes('calcosolas', async ({ r, A, B, waitFor, sleep }) => {
  A.linea.bps = 8000;
  const img = (k) => 'data:image/webp;base64,' + Buffer.alloc(24000, k).toString('base64');
  const en = async (k) => (await B.msgs(A.id)).filter((m) => !m._own && String(m.content).indexOf(img(k).slice(0, 200)) >= 0).length;
  A.win.__nexoSendSticker(B.id, { img: img(7) }); await sleep(300); A.win.__nexoSendSticker(B.id, { img: img(9) });
  r.pre_cola_larga = (await waitFor(() => A.linea.cola > 8000 * 4, 20000)) !== null; // más de 4 s de cola
  r.una_s = await waitFor(async () => (await en(7)) > 0, 90000); r.dos_s = await waitFor(async () => (await en(9)) > 0, 90000);
  r.llegan = r.una_s !== null && r.dos_s !== null;
  r.una_sola = (await en(7)) === 1 && (await en(9)) === 1;
  r.sin_cortes = !A.log(/\[NET\] Relé .* no contesta/);
  r.subido_kb = Math.round(A.linea.total / 1024);
  return r.pre_cola_larga && r.llegan && r.una_sola && r.sin_cortes;
});
