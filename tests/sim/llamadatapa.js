// F-210 (dueño 26-12: la videollamada calienta y gasta de más). Con la pantalla de llamada encima, nada de lo de debajo se anima. Por el camino
// real: tres teléfonos; C se va, A le escribe y el mensaje queda esperando (B, con poca batería, no hace de puente; el círculo da vueltas); B llama con vídeo y A contesta.
//  T1  8 s de videollamada, mirando cada 25 ms: ninguna animación de debajo corre ni un momento. PORQUÉ: el reloj de la llamada reescribe cada
//      segundo las mismas clases de su pantalla y el freno (freno_vista.js) lo tomaba por «se está quitando»: soltaba lo de debajo ~0,4 s cada segundo
//  T2  al minimizar, el círculo gira; al volver a la llamada, se para     T3  al colgar, gira otra vez y al mismo paso que si no hubiera parado
//  T4  cuadros que saca la página: a lo más uno por imagen recibida y 4 más (reloj y textos). Mi miniatura es un vídeo y saca los suyos aparte
// Uso: node zona.js llamadatapa.js
'use strict';
const path = require('path'), fs = require('fs');
const { callHarness, click, waitFor, clickRowNamed, sendText, closeChat, calls, sleep } = require('./callharness');
const LOG = path.join(__dirname, 'last_logs_llamadatapa.txt');
const T0 = Date.now(), r = {}, paso = {}, ya = (k) => { paso[k] = Math.round((Date.now() - T0) / 100) / 10; }; let H = null;
(async () => {
  H = await callHarness({ buildDir: path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip')), names: ['A', 'B', 'C'], shots: '', sinReles: true, nativo: { B: { battery: { level: 10 } }, C: { wifi: null } } }); const A = H.P.A, B = H.P.B; ya('abre');
  r.pares = [await H.pair('A', 'C'), await H.pair('A', 'B')];
  ya('pares'); H.radio.block(H.nat.A, H.nat.C); H.radio.block(H.nat.B, H.nat.C); await H.P.C.close();
  [H.nat.A, H.nat.B].forEach((n) => n.setWifi('casa')); // ya son contactos: se buscan otra vez en el Wi-Fi (si no, hasta un minuto)
  r.wifi = await waitFor(() => B.evaluate((a) => !!window.bleInterface.calls.canVideo(a), H.id.A), 40000); ya('wifi');
  // las que se repiten y corren fuera de la pantalla de llamada
  const debajo = () => A.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && a.effect && a.effect.target && a.effect.getTiming().iterations === Infinity && !a.effect.target.closest('#nexo-call-screen, #nexo-call-bar')).map((a) => a.animationName));
  const gira = async () => (await debajo()).includes('nxEnvGira');
  await clickRowNamed(A, '#main-contacts-list .ble-contact-row', 'C'); await sleep(500); await sendText(A, 'espera'); await sleep(2500);
  r.espera = await waitFor(gira, 10000) !== null; ya('espera');
  await clickRowNamed(B, '#main-contacts-list .ble-contact-row', 'A'); await sleep(500); await click(B, '#nexo-video-btn');
  await waitFor(() => A.evaluate(() => !!document.querySelector('#nexo-call-screen .call-accept')), 20000); await click(A, '#nexo-call-screen .call-accept');
  r.activa = await waitFor(async () => (await calls(A)).uno === 'active' && await A.evaluate(() => document.getElementById('nexo-call-screen').classList.contains('nc-hide')), 25000) !== null; ya('activa'); await sleep(1000);
  if (!r.activa) throw new Error('la videollamada no empezó');
  const cdp = await H.browser.newBrowserCDPSession(), evs = []; cdp.on('Tracing.dataCollected', (d) => evs.push(...d.value));
  await cdp.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['cc', 'viz', 'blink.user_timing'] } });
  const m = await A.evaluate(async () => {
    performance.mark('SOY_A'); const t = performance.now(), v0 = window.NEXO_callVideoStats.decoded, q = {}; let n = 0, corre = 0;
    while (performance.now() - t < 8000) { n++; const v = document.getAnimations().filter((a) => a.playState === 'running' && a.effect && a.effect.target && !a.effect.target.closest('#nexo-call-screen')); if (v.length) corre++; v.forEach((a) => { const k = a.animationName || a.transitionProperty; q[k] = (q[k] || 0) + 1; }); await new Promise((ok) => setTimeout(ok, 25)); }
    return { miradas: n, corre, quien: q, s: (performance.now() - t) / 1000, imagenes: window.NEXO_callVideoStats.decoded - v0, hay: document.getAnimations().filter((a) => a.animationName === 'nxEnvGira').length };
  });
  const fin = new Promise((ok) => cdp.once('Tracing.tracingComplete', ok)); await cdp.send('Tracing.end'); await fin;
  const pid = evs.find((e) => e.name === 'SOY_A').pid; // cada cuadro trae principio (b) y final (e): se cuenta una vez
  m.cuadros_s = +(evs.filter((e) => e.pid === pid && e.ph === 'b' && e.name === 'SubmitCompositorFrameToPresentationCompositorFrame').length / m.s).toFixed(1); m.imagenes_s = +(m.imagenes / m.s).toFixed(1); r.m = m;
  r.T1 = r.espera && r.activa && m.miradas > 100 && m.hay > 0 && m.corre === 0;
  r.T4 = m.imagenes_s > 8 && m.cuadros_s > 0 && m.cuadros_s <= m.imagenes_s + 4;
  await A.evaluate(() => document.querySelector('#nexo-call-screen .nc-min').click()); const t2a = await waitFor(gira, 6000);
  await A.evaluate(() => document.querySelector('#nexo-call-bar .ncb-txt').click()); const t2b = await waitFor(async () => !(await gira()), 6000); r.t2 = [t2a, t2b]; r.T2 = t2a !== null && t2b !== null;
  await click(A, '#nexo-call-screen .call-hangup'); const t3 = await waitFor(gira, 8000);
  r.paso = await A.evaluate(() => document.getAnimations().filter((a) => a.animationName === 'nxEnvGira').map((a) => a.startTime)); r.T3 = t3 !== null && r.paso.length > 0 && r.paso.every((x) => x === 0);
  if (!r.espera) r.estado = await A.evaluate(() => Array.from(document.querySelectorAll('.message.own .msg-status')).map((e) => e.className));
  await closeChat(A); console.log('LLAMADATAPA ' + JSON.stringify(r)); fs.writeFileSync(LOG, JSON.stringify(r) + '\n' + H.logs.join('\n')); await H.close(); process.exit(0);
})().catch((e) => { console.log('LLAMADATAPA ERROR ' + String(e && e.stack || e).slice(0, 500) + ' ' + JSON.stringify([r, paso])); if (H) fs.writeFileSync(LOG, H.logs.join('\n')); process.exit(1); });
