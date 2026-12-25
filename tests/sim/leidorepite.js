// F-113: un «leído» que se perdió sale otra vez al volver un enlace directo, una sola vez. La app real (dist) en dos teléfonos (sim_base.js),
// solo por Wi-Fi local (sin internet y lejos por Bluetooth); lo que se mueve es la red, nunca una función interna de la app.
//  R1  B lee y su «leído» se pierde por el camino (el Wi-Fi lo dio por salido y ya no llegaba): al volver el Wi-Fi, A ve «leído».
//  R2  una sola vez: con otra vuelta más del Wi-Fi no sale de nuevo.
//  R3  B lee sin ningún camino y Android mata la app: al abrirla y volver el Wi-Fi, A ve «leído».
//  R4  confirmaciones de lectura apagadas después de perderse: no se repite.
//  R5, R6 (F-153)  B lee sin ningún camino y luego las apaga: al volver el Wi-Fi no sale, tampoco con la app reabierta en medio.
// Uso: node leidorepite.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const S = require('./sim_base');
const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const { sleep } = S;
(async () => {
  const r = { prueba: 'leidorepite' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v === true; if (v !== true) fallos.push(k + ' ' + String(info === undefined ? '' : JSON.stringify(info)).slice(0, 300)); };
  const m = await S.mundo(buildDir), { A, B } = await m.pareja(), waitFor = m.waitFor;
  const estado = (t) => { const x = Array.from(A.win.document.querySelectorAll('#messages-container .message.own')).find((q) => (q.querySelector('.msg-content') || {}).textContent === t); return ((x && x.querySelector('.msg-status')) || { className: '' }).className.replace('msg-status status-', '').trim(); };
  const idDe = (t) => { const x = Array.from(A.win.document.querySelectorAll('#messages-container .message.own')).find((q) => (q.querySelector('.msg-content') || {}).textContent === t); return x && (x.getAttribute('data-msg-id') || x.dataset.msgId || x.id); };
  // Lo que llega a A por el Wi-Fi: cuenta los «leído» y, si se pide, los pierde (salieron de B y no llegaron)
  const llega = A.native._lanLlega.bind(A.native), leidos = []; let pierde = false, perdidos = 0;
  A.native._lanLlega = (from, c) => {
    let o = null; try { o = JSON.parse(c); } catch (e) {}
    const ids = !o ? [] : o.type === 'read_receipt' ? [o.msgId] : o.type === 'acks' ? o.l.filter((x) => x.t === 'r').map((x) => x.m) : [];
    if (ids.length && pierde) { perdidos += ids.length; return; }
    ids.forEach((i) => leidos.push(i));
    llega(from, c);
  };
  const wifi = async (on) => {
    [A, B].forEach((p) => p.native.setWifi(on ? 'casa' : null));
    if (!on) { await sleep(2000); return true; }
    setTimeout(() => [A, B].forEach((p) => p.native.emit('onLanNet', { wifi: true })), 300);
    return (await waitFor(() => A.bi.lan.canReach(B.id) && B.bi.lan.canReach(A.id), 60000)) !== null;
  };
  const manda = async (t) => { m.sendText(A, t); return (await waitFor(() => estado(t) === 'delivered', 30000)) !== null; };
  const lee = () => m.openChatWith(B, ['A', 'B']);

  m.offline(A); m.offline(B); await sleep(500);
  ok('R0_wifi', await wifi(true));
  await m.openChatWith(A, ['B', 'A']);

  // R1
  ok('R1_entregado', await manda('uno'), estado('uno'));
  pierde = true; await lee();
  ok('R1_se_perdio', (await waitFor(() => perdidos >= 1, 10000)) !== null, perdidos);
  await m.closeChat(B); pierde = false;
  ok('R1_sigue_entregado', estado('uno') === 'delivered', estado('uno'));
  const antes = leidos.length;
  await wifi(false); ok('R1_vuelve_wifi', await wifi(true));
  r.R1_s = await waitFor(() => estado('uno') === 'read', 30000);
  ok('R1_leido_al_volver', r.R1_s !== null, estado('uno'));
  // R2
  await wifi(false); await wifi(true); await sleep(8000);
  ok('R2_una_sola_vez', leidos.slice(antes).filter((i) => i === idDe('uno')).length === 1, { leidos, id: idDe('uno') });

  // R3
  ok('R3_entregado', await manda('dos'), estado('dos'));
  await sleep(1500); // el «sin leer» de B ya está en su disco
  await wifi(false); await lee(); await sleep(2500);
  B.win.close(); B.native.destroyActivity(); await sleep(1000);
  B.native.load(); await m.boot(B);
  ok('R3_vuelve_wifi', await wifi(true));
  r.R3_s = await waitFor(() => estado('dos') === 'read', 40000);
  ok('R3_leido_tras_matar', r.R3_s !== null, estado('dos'));

  // R4
  await m.closeChat(B);
  ok('R4_entregado', await manda('tres'), estado('tres'));
  pierde = true; const p0 = perdidos; await lee();
  await waitFor(() => perdidos > p0, 10000); await m.closeChat(B); pierde = false;
  B.win.localStorage.setItem('nexo_read_receipts', '0');
  await wifi(false); await wifi(true); await sleep(8000);
  ok('R4_apagadas_no_repite', perdidos > p0 && estado('tres') === 'delivered', estado('tres'));

  // R5 (F-153): leído sin ningún camino y después se apagan las confirmaciones: al volver el Wi-Fi no sale (ni tras reabrir la app)
  B.win.localStorage.setItem('nexo_read_receipts', '1');
  ok('R5_entregado', await manda('cuatro'), estado('cuatro')); await sleep(1500);
  await wifi(false); await lee(); await sleep(1500); await m.closeChat(B);
  B.win.localStorage.setItem('nexo_read_receipts', '0');
  await wifi(true); await sleep(9000);
  ok('R5_apagadas_no_sale', estado('cuatro') === 'delivered', estado('cuatro'));
  // y uno que queda apuntado en el disco al cerrarse la app
  B.win.localStorage.setItem('nexo_read_receipts', '1');
  ok('R6_entregado', await manda('cinco'), estado('cinco')); await sleep(1500);
  await wifi(false); await lee(); await sleep(1500);
  B.win.localStorage.setItem('nexo_read_receipts', '0'); B.win.close(); B.native.destroyActivity(); await sleep(1000);
  B.native.load(); await m.boot(B); r.R6_siguen_apagadas = B.win.localStorage.getItem('nexo_read_receipts') === '0'; B.win.localStorage.setItem('nexo_read_receipts', '0');
  await wifi(true); await sleep(9000);
  ok('R6_apagadas_no_sale_al_reabrir', estado('cinco') === 'delivered', estado('cinco'));

  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('LEIDOREPITE ' + JSON.stringify(r));
  try { fs.writeFileSync(path.join(__dirname, 'last_logs_leidorepite.txt'), m.logs.join('\n')); } catch (e) {}
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('LEIDOREPITE ' + JSON.stringify({ prueba: 'leidorepite', resultado: 'FALLO', error: String((e && e.stack) || e).slice(0, 600) })); process.exit(1); });
