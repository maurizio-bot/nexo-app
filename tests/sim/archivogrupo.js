// F-208 en un grupo: G1 la bajada de una nota del grupo falló y espera; un texto 1 a 1 del que la mandó la baja YA. G2 su aviso (dentro de la copia de
// cada miembro) se perdió, y la repetición del calendario también: al volver a ver al miembro en línea sale otra vez, sin subir nada, y queda
// una sola. Además, un toque al empezar a subir para cada miembro. Uso: node archivogrupo.js <dir_build>
'use strict';
const { arnes } = require('./archivotoque_arnes');
arnes('archivogrupo', async ({ r, relays, A, B, BLOB, texto, nota, tiene, sleep, waitFor }) => {
  const g = { id: A.bi.groups.create('Paseo', [B.id]).id };
  await A.bi.openChat(g.id); await sleep(800);
  // G1
  relays.forEach((x) => x.hideTag('p=B_', BLOB));
  A.net.peers.get(B.id)._wakeAt = 0; const t0 = A.toques.length; let alSubir = null; const st = A.bi.ackSystem._stageBlobGo;
  A.bi.ackSystem._stageBlobGo = function () { if (alSubir === null) alSubir = A.toques.length > t0; return st.apply(this, arguments); };
  const n = await nota(A, g, 5); let job = null;
  r.G1_pre_espera = (await waitFor(() => !!(job = Array.from((B.bi._blobIn || new Map()).values()).find((j) => j.genv && j.timer && !j.running)), 60000)) !== null;
  r.toque_al_empezar = alSubir === true;
  if (!job) return false;
  r.pre_grupo = B.bi.groups.isGroup(g.id) === true; // B lo conoce con su primer mensaje
  B.win.clearTimeout(job.timer); relays.forEach((x) => x.showTag('p=B_'));
  await A.bi.openChat(B.id); await sleep(600); texto(A, 'Buenos dias');
  r.G1_baja_con_el_texto = (await waitFor(() => tiene(B, g, n), 15000)) !== null;
  if (!r.G1_baja_con_el_texto) { B.bi._blobRetryNow(); await waitFor(() => tiene(B, g, n), 15000); }
  // G2
  await A.bi.openChat(g.id); await sleep(600);
  const traga = (si) => relays.forEach((x) => (si ? x.tragaTag('p=A_') : x.noTragaTag('p=A_')));
  const subidos = () => relays[0].events.filter((e) => e.kind === BLOB).length;
  const m = await (async () => { const env = A.bi.groups.sendText; A.bi.groups.sendText = function () { traga(true); return env.apply(this, arguments); }; const v = await nota(A, g, 6); return v; })();
  const copia = async () => (await A.msgs(B.id)).find((x) => x._own && x.hidden && String(x.msgId || x.messageId).indexOf(m.id) === 0);
  r.G2_pre_copia_en_una_palomita = (await waitFor(async () => ((await copia()) || {}).status === 'sent', 40000)) !== null;
  await sleep(1500); traga(false); const s0 = subidos(), repite = A.net._calResend;
  A.net._calResend = function (k) { if (k.indexOf(m.id) >= 0) return; return repite.apply(this, arguments); };
  r.G2_pre_B_sin_nada = !(await tiene(B, g, m));
  const despierta = async () => {
    A.adelanta(30000); const p = A.net.peers.get(B.id); p.lastRx = 0; p.up = false; const u = A.bi._netUp; let visto = false;
    A.bi._netUp = function (nx) { if (nx === B.id) visto = true; return u.apply(this, arguments); };
    B.net._hello(A.id); await waitFor(() => { A.net.tick(); return visto; }, 20000); A.bi._netUp = u; return visto;
  };
  r.G2_pre_despierta = await despierta();
  r.G2_llega = (await waitFor(() => tiene(B, g, m), 20000)) !== null;
  r.G2_sin_doble = (await B.msgs(g.id)).filter((x) => x.attachmentType === 'audio').length === 2;
  r.G2_sin_subir_otra_vez = subidos() <= s0;
  return Object.keys(r).every((k) => typeof r[k] !== 'boolean' || r[k] === true);
});
