// F-208 (dueño 26-12, S24 → S23: la nota de voz se quedó en ✓; el texto de después llegó y se confirmó, y la nota siguió sin llegar): a B le llegó el
// aviso de la nota pero la bajada falló, y espera su turno (30 s, 2, 8, 30 min). Un texto que entra o un toque prueban que ya hay red: tiene que
// intentarla YA. Los relés no sirven los trozos a B hasta que la bajada falla; luego sí. La espera de B se para (no vence nunca), así que solo la baja
// quien la adelante; el control al final (lo que hace la app al volver internet) prueba que lo único que faltaba era intentarlo.
// Uso: node archivoespera.js <dir_build>
'use strict';
const { arnes } = require('./archivotoque_arnes');
arnes('archivoespera', async ({ r, relays, A, B, BLOB, texto, nota, tiene, confirmado, sleep, waitFor }) => {
  const caso = async (nombre, semilla, senal) => {
    const c = r[nombre] = {};
    relays.forEach((x) => x.hideTag('p=B_', BLOB));
    const n = await nota(A, B, semilla);
    let job = null;
    c.pre_la_bajada_fallo_y_espera = (await waitFor(() => !!(job = Array.from((B.bi._blobIn || new Map()).values()).find((j) => j.messageId === n.id && j.timer && !j.running)), 60000)) !== null;
    if (!job) return false;
    B.win.clearTimeout(job.timer); // la espera no vence: job.timer sigue puesto, como a mitad de los 8 min
    c.pre_A_en_una_palomita = (await waitFor(async () => (await A.estado(B.id, n.id)) === 'sent', 15000)) !== null;
    relays.forEach((x) => x.showTag('p=B_'));
    c.pre_senal = await senal();
    c.baja_con_la_senal = (await waitFor(() => tiene(B, A, n), 12000)) !== null;
    if (!c.baja_con_la_senal) B.bi._blobRetryNow();
    c.control_bajable = (await waitFor(() => tiene(B, A, n), 20000)) !== null;
    c.control_doble_palomita = (await waitFor(async () => /^(delivered|read)$/.test(await A.estado(B.id, n.id)), 20000)) !== null;
    return Object.keys(c).every((k) => c[k] === true);
  };
  const a = await caso('texto', 5, async () => { texto(A, 'Buenos dias'); return (await confirmado(A, B, 'Buenos dias')) !== null; });
  await sleep(500);
  const b = await caso('toque', 6, async () => { B.native.emit('onWakeTouch', { ts: Date.now(), deg: false }); return true; });
  return a && b;
});
