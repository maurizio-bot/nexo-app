// F-208 (lectura en frío, 1): la bajada de una nota falló y espera; B vuelve a la app con las conexiones muertas (abiertas para el teléfono, el relé
// ya no contesta) y la intenta por ellas. Al caerse y reconectar, ese intento no cuenta: se baja ya, no a los 8 o 30 min. A no está (nada suyo entra
// que la adelante). Antes, tres fallos de verdad, para que la espera que le toca sea la larga.
// Y el porcentaje que ve B no va hacia atrás. Uso: node archivovuelve.js <dir_build>
'use strict';
const { arnes } = require('./archivotoque_arnes');
arnes('archivovuelve', async ({ r, relays, A, B, BLOB, nota, tiene, waitFor }) => {
  relays.forEach((x) => x.hideTag('p=B_', BLOB));
  const pcts = []; B.win.addEventListener('nexo:ble:fileProgress', (e) => { if (e.detail.direction === 'in' && e.detail.status === 'receiving') pcts.push(e.detail.percent); });
  const n = await nota(A, B, 5), jobs = () => Array.from((B.bi._blobIn || new Map()).values());
  let job = null; const espera = () => waitFor(() => !!(job = jobs().find((j) => j.messageId === n.id && j.timer && !j.running)), 60000);
  r.pre_fallo = (await espera()) !== null; if (!job) return false;
  await waitFor(async () => (await A.estado(B.id, n.id)) === 'sent', 15000);
  relays.forEach((x) => x.sleepTag('p=A_')); await new Promise((z) => setTimeout(z, 1500)); r.pre_A_en_una_palomita = (await A.estado(B.id, n.id)) === 'sent';
  // un intento a medias (dos de tres trozos): al acabar de bajar, el porcentaje no retrocede y la velocidad solo cuenta lo bajado esa vez
  const fe = B.net.fetchEvents, ult = job.att.ptr.chunks[2].id; let vel = null; const ns = B.win.NEXO_noteSpeed;
  B.win.NEXO_noteSpeed = function (c, d2, b) { if (c === 'buzon' && d2 === 'in') vel = b; return ns && ns.apply(this, arguments); };
  B.net.fetchEvents = function () { return fe.apply(this, arguments).then((l) => l.filter((e) => e.id !== ult)); };
  relays.forEach((x) => x.showTag('p=B_')); B.bi._blobRetryNow(); await espera(); B.net.fetchEvents = fe; relays.forEach((x) => x.hideTag('p=B_', BLOB));
  r.pre_a_medias = pcts[pcts.length - 1] === 66;
  for (let i = 0; i < 3; i++) { B.bi._blobRetryNow(); await espera(); }
  B.win.clearTimeout(job.timer); // su espera no vence
  const g = B.bi._netOnline; let online = 0; B.bi._netOnline = function () { online++; return g.apply(this, arguments); };
  // los trozos solo están en el primer relé del aviso; el otro contesta que no los tiene
  const u0 = job.att.ptr.relays[0], uno = relays.find((x) => u0.indexOf(':' + x.wss.address().port) > 0); r.pre_un_rele = !!uno; if (!uno) return false;
  uno.showTag('p=B_'); relays.forEach((x) => x.muteTag('p=B_'));
  let v = 'hidden'; const d = B.win.document;
  Object.defineProperty(d, 'visibilityState', { configurable: true, get: () => v }); Object.defineProperty(d, 'hidden', { configurable: true, get: () => v === 'hidden' });
  d.dispatchEvent(new B.win.Event('visibilitychange')); await new Promise((z) => setTimeout(z, 300));
  B.adelanta(10 * 60000); // diez minutos fuera
  v = 'visible'; d.dispatchEvent(new B.win.Event('visibilitychange'));
  r.pre_la_intenta_por_la_muerta = (await waitFor(() => job.running, 5000)) !== null;
  r.pre_reconecta = (await waitFor(() => online > 0, 30000)) !== null;
  r.pre_seguia_en_la_muerta = job.running === true;
  r.baja_al_reconectar_s = await waitFor(() => tiene(B, A, n), 40000);
  r.baja_al_reconectar = r.baja_al_reconectar_s !== null;
  if (!r.baja_al_reconectar) { r.espera_otra_vez = !!job.timer; B.bi._blobRetryNow(); }
  r.control_bajable = (await waitFor(() => tiene(B, A, n), 20000)) !== null;
  r.porcentaje_sin_retroceder = pcts.every((p, i) => !i || p >= pcts[i - 1]); r.pcts = pcts.join(','); r.velocidad_de_lo_bajado = vel > 0 && vel < 45000; r.vel = vel;
  return Object.keys(r).every((k) => typeof r[k] !== 'boolean' || k === 'espera_otra_vez' || r[k] === true);
});
