// F-208: el toque que despierta al otro sale cuando el archivo ya subió entero (con el aviso). Con la señal débil la subida tarda minutos y el otro
// teléfono no se entera de nada hasta el final. Tiene que salir un toque al EMPEZAR la subida. Los relés no aceptan los trozos hasta que se mira.
// Control: al aceptarlos, sube, sale el aviso y con él el toque de hoy. Uso: node archivolento.js <dir_build>
'use strict';
const { arnes } = require('./archivotoque_arnes');
arnes('archivolento', async ({ r, relays, A, B, BLOB, nota, tiene, waitFor }) => {
  let lento = true, trozos = 0;
  relays.forEach((x) => { x.opts.refuse = (ev) => { if (ev.kind !== BLOB || !lento) return null; trozos++; return 'error: lento'; }; });
  const peer = A.net.peers.get(B.id), n0 = A.toques.length; peer._wakeAt = 0;
  const n = await nota(A, B, 7);
  const sube = () => !!(A.bi.ackSystem._blobOutRunning && A.bi.ackSystem._blobOutRunning.has(n.id));
  // tres vueltas de trozos rechazados: la subida va de verdad y sigue en marcha
  r.pre_subiendo = (await waitFor(() => sube() && trozos >= 6, 40000)) !== null;
  r.pre_sin_terminar = sube() && !(await tiene(B, A, n));
  r.toque_al_empezar = A.toques.length > n0;
  peer._wakeAt = 0; const n1 = A.toques.length;
  lento = false;
  r.control_llega = (await waitFor(() => tiene(B, A, n), 40000)) !== null;
  r.control_toque_con_el_aviso = A.toques.length > n1;
  return r.pre_subiendo && r.pre_sin_terminar && r.toque_al_empezar && r.control_llega;
});
