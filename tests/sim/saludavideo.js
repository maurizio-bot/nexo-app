// F-281 parte 1 (dueño 1-01): al agregar a alguien, un letrero en medio del chat propone saludar por video. Chromium, tres teléfonos en la misma Wi-Fi.
//  S0  al abrirse el chat recién agregado no sale: sale tras el primer mensaje que escribo (F-269, Mau 1-01: eran tres avisos juntos)
//  S1  sale en el chat recién agregado, en medio, con su nombre; no tapa la cabecera ni la barra de texto, y los botones del chat siguen en su sitio
//  S2  a los 6 s sigue y a los 8,5 s ya no (como los demás letreros: 7 s); al volver a abrir el chat no sale otra vez
//  S5  con la tarjeta «está cerca: prueben sin internet» puesta, no sale encima: una propuesta a la vez
//  S3  al escribir se quita;  S4  tocarlo llama por video a esa persona
// Uso: node tests/sim/zona.js saludavideo.js (SALIDA_FOTO=<carpeta>: captura)
'use strict';
const path = require('path'), { callHarness, waitFor, clickRowNamed, closeChat, sendText, sleep } = require('./callharness');
(async () => {
  const buildDir = path.resolve(process.argv[2]), r = { prueba: 'saludavideo' }, mal = [], ok = (k, v, i) => { r[k] = v === undefined ? null : v; if (!v) mal.push(k + ' ' + JSON.stringify(i === undefined ? v : i)); };
  const H = await callHarness({ buildDir, names: ['A', 'B', 'C'], shots: '', sinReles: true });
  const mira = (p) => p.evaluate(() => { const e = document.getElementById('nexo-saluda'), caja = (q) => { const x = document.querySelector(q); if (!x) return null; const b = x.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom].map(Math.round); };
    return { esta: !!e, txt: e ? e.textContent : '', dibujo: !!(e && e.querySelector('svg')), caja: caja('#nexo-saluda'), cab: caja('#chat-header'), barra: caja('#input-area'), video: caja('#nexo-video-btn'), llamar: caja('#nexo-call-btn'), enviar: caja('#send-btn'), W: innerWidth, H: innerHeight }; });
  const abre = async (p, n) => { await closeChat(p); await sleep(400); await clickRowNamed(p, '#main-contacts-list .ble-contact-row', n); };
  try {
    const sinTarjeta = (p) => p.evaluate(() => localStorage.setItem('nexbeat_prueba_sin_net', '1')); await sinTarjeta(H.P.A); await sinTarjeta(H.P.B);
    r.par = [await H.pair('A', 'B', true), await H.pair('A', 'C', true)]; r.wifi = await H.wifiAll(); const A = H.P.A, B = H.P.B, C = H.P.C;
    await abre(A, 'B'); let pronto = false; for (let i = 0; i < 16; i++) { await sleep(250); pronto = pronto || (await mira(A)).esta; } ok('S0_espera', !pronto); const antes = await mira(A); await sendText(A, 'hola B');
    const s = await waitFor(async () => (await mira(A)).esta, 30000), t0 = Date.now(), m = await mira(A); r.m = m;
    if (process.env.SALIDA_FOTO) await A.screenshot({ path: path.join(process.env.SALIDA_FOTO, 'saludavideo.png') });
    ok('S1_sale', s !== null && /Ya agregaste a B\. Si quieres, saluda por video\./.test(m.txt) && m.dibujo, m);
    ok('S1_en_medio', !!m.caja && Math.abs((m.caja[0] + m.caja[2]) / 2 - m.W / 2) <= 2 && Math.abs((m.caja[1] + m.caja[3]) / 2 - m.H / 2) <= 2 && m.caja[0] >= 8 && m.caja[2] <= m.W - 8, m.caja);
    ok('S1_no_tapa', !!m.caja && m.caja[1] > m.cab[3] && m.caja[3] < m.barra[1]);
    ok('S1_botones_igual', ['video', 'llamar', 'enviar', 'barra'].every((k) => antes[k] && JSON.stringify(antes[k]) === JSON.stringify(m[k])), [antes, m]);
    await sleep(Math.max(0, 6000 - (Date.now() - t0))); ok('S2_sigue', (await mira(A)).esta); await sleep(2500); ok('S2_acaba', !(await mira(A)).esta);
    await abre(A, 'B'); let otra = false; for (let i = 0; i < 20; i++) { await sleep(250); otra = otra || (await mira(A)).esta; } ok('S2_una_vez', !otra);
    await abre(C, 'A'); await sleep(500); await sendText(C, 'hola A'); let dos = false; const tarjeta = await waitFor(() => C.evaluate(() => !!document.getElementById('nx-prueba')), 10000); for (let i = 0; i < 16; i++) { await sleep(250); dos = dos || (await mira(C)).esta; } ok('S5_una_a_la_vez', tarjeta !== null && !dos, [tarjeta, dos]);
    await sinTarjeta(C); await C.evaluate(() => { const e = document.getElementById('nx-prueba'); const b = e && Array.from(e.querySelectorAll('button')).pop(); if (b) b.click(); }); ok('S3_sale', (await waitFor(async () => (await mira(C)).esta, 30000)) !== null);
    await C.evaluate(() => { const i = document.getElementById('message-input'); i.value = 'h'; i.dispatchEvent(new Event('input', { bubbles: true })); }); ok('S3_al_escribir', !(await mira(C)).esta);
    await abre(B, 'A'); await sleep(500); await sendText(B, 'hola A'); ok('S4_sale', (await waitFor(async () => (await mira(B)).esta, 30000)) !== null);
    await B.evaluate(() => document.getElementById('nexo-saluda').click());
    ok('S4_llama', (await waitFor(() => A.evaluate(() => { const c = window.bleInterface.calls.call; return !!c && !!c.video; }), 15000)) !== null); ok('S4_se_quita', !(await mira(B)).esta);
    await H.hangAll();
  } catch (e) { mal.push(String(e && e.stack).slice(0, 400)); }
  const err = H.logs.filter((l) => /PAGEERROR/.test(l)).slice(0, 3); if (err.length) mal.push(err.join(' '));
  r.mal = mal; r.resultado = mal.length ? 'FALLO' : 'OK'; console.log('SALUDAVIDEO ' + JSON.stringify(r)); await H.close(); process.exit(mal.length ? 1 : 0);
})();
