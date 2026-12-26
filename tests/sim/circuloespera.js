// F-191 (dueño 26-12: la app abierta gasta de más). El círculo de «esperando» obligaba a componer un cuadro por cada refresco de la pantalla
// (60 al segundo aquí; 90-120 en un teléfono) mientras se viera. Por el camino real: dos teléfonos por Bluetooth, B se va, A manda y espera.
// Se cuentan los cuadros que el navegador compone (Display::DrawAndSwap) por vuelta del círculo, en su propio reloj (el del rastro):
//  C1  recién mandado: a lo más 30 por vuelta, y sí gira (24 pasos: si se parara, tampoco vale)
//  C2  dos esperando a la vez: igual (van en el mismo paso; si no, los pasos se suman)
//  C3  fuera de la vista (chat subido): no gira (él solo pondría 24)    C4  con el chat cerrado (la lista): igual
//  C5  las tres reglas que giran, a pasos
// Cargada, la máquina compone MENOS cuadros, nunca más: una prueba lenta no la pone roja. Uso: node zona.js circuloespera.js
'use strict';
const path = require('path');
const { PW, bootPhone, click, sleep } = require('./pw_harness');
const { Radio, NativePhone } = require('./native_mock');
const dist = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'), 'dist');
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [5, 5], ioDelay: 10, asymmetric: true, noTor: true };
(async () => {
  const [bA, bB] = await Promise.all([PW.chromium.launch(), PW.chromium.launch()]);
  const radio = new Radio(), nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts);
  radio.add(nA); radio.add(nB); nA.load(); nB.load();
  const [PA] = await Promise.all([bootPhone(bA, 'A', nA, dist, { phone: true, quiet: true, seedName: 'Ana', lang: 'es' }), bootPhone(bB, 'B', nB, dist, { phone: true, quiet: true, seedName: 'Beto', lang: 'es' })]);
  const A = PA.page, cdp = PA.cdp, r = {};
  const hasta = async (fn, a) => { for (let i = 0; i < 200; i++) { if (await A.evaluate(fn, a)) return true; await sleep(100); } return false; };
  await A.evaluate(() => window.bleInterface.togglePanel());
  await hasta(() => !!document.querySelector('#ble-new-device button')); await click(A, '#ble-new-device button');
  await hasta(() => !!document.querySelector('#main-contacts-list .ble-contact-row'));
  await A.evaluate(() => { if (document.getElementById('ble-panel').classList.contains('active')) window.bleInterface.togglePanel(); });
  await click(A, '#main-contacts-list .ble-contact-row');
  const send = (t) => A.evaluate((t) => { const i = document.getElementById('message-input'); i.value = t; i.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('send-btn').click(); }, t);
  await send('hola Beto'); r.entregado = await hasta(() => !!document.querySelector('.message.own .status-delivered, .message.own .status-read'));
  await bB.close(); radio.block(nA, nB);
  // cuadros compuestos y cuánto duró el rastro, según el rastro mismo
  const cuadros = async () => {
    const ev = [], on = (x) => ev.push(...x.value); cdp.on('Tracing.dataCollected', on);
    await cdp.send('Tracing.start', { categories: 'viz,disabled-by-default-devtools.timeline', transferMode: 'ReportEvents' }); await sleep(3000);
    const fin = new Promise((ok) => cdp.once('Tracing.tracingComplete', ok)); await cdp.send('Tracing.end'); await fin; cdp.off('Tracing.dataCollected', on);
    const t = ev.filter((e) => e.ts > 0).map((e) => e.ts), s = (Math.max(...t) - Math.min(...t)) / 1e6, n = ev.filter((e) => e.name === 'Display::DrawAndSwap' && e.ph !== 'E').length;
    return +(n / Math.max(3, s)).toFixed(1);
  };
  const giran = () => A.evaluate(() => document.getAnimations().filter((x) => x.animationName === 'nxEnvGira' && x.playState === 'running').map((x) => String(x.effect.target.getAttribute('class') || '')));
  await A.evaluate(() => { window.NEXO_RETRY_MS = 60000; });
  await send('Este se queda esperando. ' + 'texto largo para que el chat se pueda subir. '.repeat(60));
  r.gira1 = await hasta(() => document.getAnimations().some((x) => x.animationName === 'nxEnvGira'));
  await sleep(1500); r.quienes1 = (await giran()).join('|'); r.recien = await cuadros();
  await A.evaluate(() => { document.getElementById('messages-container').scrollTop = 0; }); await sleep(800); r.quienes3 = (await giran()).join('|'); r.fuera = await cuadros();
  await A.evaluate(() => { const c = document.getElementById('messages-container'); c.scrollTop = c.scrollHeight; window.NEXO_RETRY_MS = 1200; });
  await send('otro'); r.gira2 = await hasta(() => !!document.querySelector('.nx-env-on .nx-env-svg'));
  await sleep(1500); r.quienes2 = (await giran()).join('|'); r.atascado = await cuadros();
  await A.evaluate(() => { const b = document.querySelector('#chat-back-btn,.chat-back,#back-btn'); if (b) b.click(); else history.back(); });
  await hasta(() => !document.body.classList.contains('chat-view-active')); await sleep(1500); r.quienes4 = (await giran()).join('|'); r.lista = await cuadros();
  // C5: todas las reglas que giran (también el círculo de las palomitas, que dura poco) van a pasos
  r.reglas = await A.evaluate(() => { const o = []; const anda = (l) => { for (const x of l) { if (x.style && x.style.animationName === 'nxEnvGira') o.push(x.style.animationTimingFunction); if (x.cssRules) anda(x.cssRules); } }; for (const h of document.styleSheets) { try { anda(h.cssRules); } catch (e) {} } return o; });
  r.C5 = r.reglas.length >= 3 && r.reglas.every((x) => /^steps\(24/.test(x));
  r.C1 = r.gira1 && r.recien >= 5 && r.recien <= 30; r.C2 = r.gira2 && r.atascado >= 5 && r.atascado <= 30; r.C3 = !r.quienes3 && r.fuera <= 15; r.C4 = !r.quienes4 && r.lista <= 15;
  require('fs').writeFileSync(path.join(__dirname, 'last_logs_circulo.txt'), JSON.stringify(r) + '\n');
  console.log('CIRCULO ' + JSON.stringify(r)); await bA.close(); process.exit(0);
})().catch((e) => { const m = 'CIRCULO ERROR ' + String(e && e.stack || e).slice(0, 600); require('fs').writeFileSync(path.join(__dirname, 'last_logs_circulo.txt'), m + '\n'); console.log(m); process.exit(1); });
