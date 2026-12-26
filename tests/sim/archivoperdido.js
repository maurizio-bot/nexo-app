// F-208 (lectura en frío, 5): los relés contestan y ya no tienen los trozos. Media hora de charla (un texto suyo por minuto; el reloj de B se adelanta) no
// puede dar un intento por minuto: los adelantados se espacian hasta la espera larga (30 min). Y si vuelve a estar, al reconectar baja ya.
// Uso: node archivoperdido.js <dir_build>
'use strict';
const { arnes } = require('./archivotoque_arnes');
arnes('archivoperdido', async ({ r, relays, A, B, BLOB, nota, tiene, waitFor }) => {
  relays.forEach((x) => x.hideTag('p=B_', BLOB));
  const n = await nota(A, B, 7); let job = null;
  const quieta = () => waitFor(() => !!(job = Array.from((B.bi._blobIn || new Map()).values()).find((j) => j.messageId === n.id && !j.running && j.timer)), 60000);
  r.pre_fallo = (await quieta()) !== null; if (!job) return false;
  // el reloj de B se adelanta: lo que la espera de este archivo ya cumplió, vence (el temporizador de verdad no lo sabría)
  const plazos = new Map(), st = B.win.setTimeout; B.win.setTimeout = function (fn, ms) { const id = st.apply(B.win, arguments); plazos.set(id, { fn, at: B.win.Date.now() + (ms || 0) }); return id; };
  B.adelanta(0); B.bi._blobRetryNow(); await quieta(); // desde aquí, su espera está apuntada
  const vence = () => { const p = plazos.get(job.timer); if (p && p.at <= B.win.Date.now()) { B.win.clearTimeout(job.timer); p.fn(); } };
  let intentos = 0; const f = B.bi._blobTryLocal; B.bi._blobTryLocal = function () { intentos++; return f.apply(this, arguments); };
  for (let i = 0; i < 30; i++) { B.adelanta(60000); vence(); await quieta(); B.bi._blobPrisa(A.id); await quieta(); }
  r.intentos = intentos; r.pocos = intentos >= 2 && intentos <= 6; // por su calendario solo, 4
  relays.forEach((x) => x.showTag('p=B_')); B.bi._netOnline();
  r.baja_al_reconectar = (await waitFor(() => tiene(B, A, n), 15000)) !== null;
  return r.pocos && r.baja_al_reconectar;
});
