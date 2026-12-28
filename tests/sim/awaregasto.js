// F-38 (dueño 27-12: «todas las condiciones para el gasto de batería y de datos… también» por Wi-Fi Aware): UNA videollamada de verdad, en el
// navegador, entre dos teléfonos sin Wi-Fi ni internet, por el enlace Aware, y lo que gasta. (Voz e imagen en binario, sin repetir, lo de fondo y
// la radio al colgar: awareenlace.js y LanHubEnlaceTest; el latido nativo: LanHubLatidoTest)
//  G1 lo tapado no se anima (una que nace debajo cuenta desde que el navegador avisa que empezó: antes nadie puede pararla)      G4 el micrófono avisa ~50 veces por segundo      G5 la cámara no se copia a ningún lienzo
//  G7 en la llamada, casi nada más que voz e imagen por el enlace     G10 minimizada: el tiempo cambia una vez por segundo y nada late
// Uso: node zona.js awaregasto.js
'use strict';
const path = require('path'), fs = require('fs');
const { callHarness, click, waitFor, clickRowNamed, sendText, calls, sleep } = require('./callharness');
const LOG = path.join(__dirname, 'last_logs_awaregasto.txt'), r = {}; let H = null;
(async () => {
  const o = { wifi: null, wifiDirect: false, aware: true };
  H = await callHarness({ buildDir: path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip')), names: ['A', 'B', 'C'], shots: '', sinReles: true, nativo: { A: o, B: Object.assign({}, o), C: { wifi: null } } }); const A = H.P.A, B = H.P.B;
  for (const p of [A, B]) await p.evaluate(() => {
    window.__copias = 0; const di = CanvasRenderingContext2D.prototype.drawImage; CanvasRenderingContext2D.prototype.drawImage = function(x) { if (x instanceof HTMLVideoElement) window.__copias++; return di.apply(this, arguments); };
    window.__mic = 0; const d = Object.getOwnPropertyDescriptor(MessagePort.prototype, 'onmessage');
    Object.defineProperty(MessagePort.prototype, 'onmessage', { configurable: true, get() { return d.get.call(this); }, set(f) { d.set.call(this, f && function(e) { if (e.data && (e.data.length || e.data.byteLength || typeof e.data === 'object')) window.__mic++; return f.call(this, e); }); } });
  });
  r.pares = [await H.pair('A', 'C'), await H.pair('A', 'B')]; H.radio.block(H.nat.A, H.nat.C); H.radio.block(H.nat.B, H.nat.C); await H.P.C.close();
  r.aware = await waitFor(() => B.evaluate((a) => window.bleInterface.calls.videoAbriendo(a), H.id.A), 40000);
  await clickRowNamed(A, '#main-contacts-list .ble-contact-row', 'C'); await sleep(500); await sendText(A, 'espera'); // un círculo que gira debajo
  const debajo = () => A.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && a.effect && a.effect.target && !a.effect.target.closest('#nexo-call-screen')).map((a) => a.animationName || a.transitionProperty));
  r.espera = await waitFor(async () => (await debajo()).includes('nxEnvGira'), 12000) !== null;
  await clickRowNamed(B, '#main-contacts-list .ble-contact-row', 'A'); await sleep(500); const t0 = Date.now(); await click(B, '#nexo-video-btn');
  await waitFor(() => A.evaluate(() => !!document.querySelector('#nexo-call-screen .call-accept')), 20000); r.suena_ms = Date.now() - t0; const tc = Date.now(); await click(A, '#nexo-call-screen .call-accept');
  r.imagen = await waitFor(() => A.evaluate(() => ((window.NEXO_callVideoStats || {}).decoded || 0) > 0), 25000) !== null; r.de_contestar_a_imagen_ms = Date.now() - tc;
  r.porAware = await waitFor(() => A.evaluate((b) => window.bleInterface.calls._porAware(b) && window.bleInterface.calls.call.camino === 'lan', H.id.B), 10000) !== null;
  await waitFor(() => A.evaluate(() => document.getElementById('nexo-call-screen').classList.contains('nc-hide')), 15000); await sleep(1000);
  const S = 6, env = () => H.nat.A.calls.filter((c) => c.name === 'lanSend').map((c) => String(c.args.content || '')), e0 = env().length, k0 = await A.evaluate(() => [window.__mic, window.__copias, window.NEXO_callVideoStats.decoded]);
  const m = await A.evaluate(async (s) => { const t = performance.now(); let n = 0, corre = 0; const que = {}, dicha = new WeakSet(), oye = (e) => e.target.getAnimations({ subtree: true }).forEach((x) => { if (x.effect.target === e.target) setTimeout(() => dicha.add(x), 0); }); document.getAnimations().forEach((x) => dicha.add(x)); window.addEventListener('animationstart', oye); while (performance.now() - t < s * 1000) { n++; const v = document.getAnimations().filter((a) => a.playState === 'running' && a.effect && a.effect.target && !a.effect.target.closest('#nexo-call-screen') && dicha.has(a)); if (v.length) corre++; v.forEach((a) => { const e = a.effect.target, k = (a.animationName || a.transitionProperty) + ' ' + (e.id || e.className || e.tagName) + (a.effect.pseudoElement || ''); que[k] = (que[k] || 0) + 1; }); await new Promise((ok) => setTimeout(ok, 25)); } return { n, corre, que, s: (performance.now() - t) / 1000 }; }, S);
  const k1 = await A.evaluate(() => [window.__mic, window.__copias, window.NEXO_callVideoStats.decoded]), otros = env().slice(e0).filter((x) => x.indexOf('{"type":"vf"') !== 0);
  r.mic_s = +((k1[0] - k0[0]) / m.s).toFixed(1); r.copias = k1[1] - k0[1]; r.imagenes_s = +((k1[2] - k0[2]) / m.s).toFixed(1); r.miradas = [m.n, m.corre]; r.queSeMueve = m.que; r.otros = otros.length; r.otrosQue = otros.map((x) => x.slice(0, 40)).slice(0, 6); r.enviados = env().length - e0;
  r.G1 = r.espera && m.n > 80 && m.corre === 0; r.G4 = r.mic_s >= 30 && r.mic_s <= 60; r.G5 = r.copias === 0 && r.imagenes_s > 5; /* antes de Aware la imagen chica sale por Bluetooth (F-241) y sí se copia; ya en Aware, ninguna */ r.G7 = r.enviados > 100 && r.otros <= 6;
  await A.evaluate(() => document.querySelector('#nexo-call-screen .nc-min').click()); await sleep(1500);
  r.mini = await A.evaluate(async () => { const b = document.getElementById('nexo-call-bar'), q = () => (/\d+:\d\d/.exec(b.textContent) || [''])[0]; let n = 0, late = 0, u = q(); const t = performance.now(); while (performance.now() - t < 5000) { const x = q(); if (x !== u) { n++; u = x; } if (document.getAnimations().some((a) => a.playState === 'running' && a.effect && a.effect.target && b.contains(a.effect.target))) late++; await new Promise((ok) => setTimeout(ok, 50)); } return { n, late, texto: u }; });
  r.G10 = r.mini.n >= 4 && r.mini.n <= 6 && r.mini.late === 0 && /\d:\d\d/.test(r.mini.texto);
  await A.evaluate(() => window.bleInterface.calls.hangup()); r.radio = await waitFor(() => !(H.nat.A.awRed && H.nat.A.awRed.size) && !(H.nat.B.awRed && H.nat.B.awRed.size), 12000) !== null;
  r.resultado = ['imagen', 'porAware', 'G1', 'G4', 'G5', 'G7', 'G10', 'radio'].every((k) => r[k] === true) ? 'OK' : 'FALLO';
  console.log('AWAREGASTO ' + JSON.stringify(r)); fs.writeFileSync(LOG, JSON.stringify(r) + '\n' + H.logs.join('\n')); await H.close(); process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('AWAREGASTO ERROR ' + String(e && e.stack || e).slice(0, 500) + ' ' + JSON.stringify(r)); if (H) fs.writeFileSync(LOG, H.logs.join('\n')); process.exit(1); });
