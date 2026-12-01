// Modo sol (dueño 01-12): capturas del chat, la lista y Ajustes → Apariencia en oscuro y en «Siempre claro», para revisar el aspecto.
// Uso: node sol_shots.js <dir_build> <carpeta_capturas>
'use strict';
const fs = require('fs');
const path = require('path');
const { PW, bootPhone, click, sleep } = require('./pw_harness');
const { Radio, NativePhone } = require('./native_mock');
const dist = path.resolve(process.argv[2], 'dist');
const out = path.resolve(process.argv[3] || 'shots_sol');
fs.mkdirSync(out, { recursive: true });
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [5, 5], ioDelay: 10, asymmetric: true };
(async () => {
  const browser = await PW.chromium.launch();
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts);
  radio.add(nA); radio.add(nB); nA.load(); nB.load();
  const logs = [];
  const [A, B] = (await Promise.all([bootPhone(browser, 'A', nA, dist, { phone: true, logs, seedName: 'Ana', lang: 'es' }), bootPhone(browser, 'B', nB, dist, { phone: true, logs, seedName: 'Beto', lang: 'es' })])).map((x) => x.page || x);
  const shot = async (p, name) => { await sleep(700); await p.screenshot({ path: path.join(out, name + '.png') }); };
  await A.evaluate(() => window.bleInterface.togglePanel());
  for (let i = 0; i < 100; i++) { await sleep(150); const ok = await A.evaluate(() => !!document.querySelector('#ble-new-device button')); if (ok) break; }
  await click(A, '#ble-new-device button'); await sleep(1500);
  await A.evaluate(() => { if (document.getElementById('ble-panel').classList.contains('active')) window.bleInterface.togglePanel(); });
  const send = (p, t) => p.evaluate((t) => { const i = document.getElementById('message-input'); i.value = t; i.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('send-btn').dispatchEvent(new MouseEvent('click', { bubbles: true })); }, t);
  await click(A, '#main-contacts-list .ble-contact-row'); await sleep(500);
  await send(A, 'Hola B, ¿qué tal? 😀'); await sleep(1500);
  await click(B, '#main-contacts-list .ble-contact-row'); await sleep(500);
  await send(B, 'Muy bien, ¿y tú? Esto es un mensaje un poco más largo para ver cómo se lee al sol.'); await sleep(1500);
  await send(A, 'Genial 👍'); await sleep(300); await send(A, 'Y otro seguido'); await sleep(1500);
  await shot(A, '01_chat_oscuro');
  await A.evaluate(() => window.__nexoSol.setModoSol('claro')); 
  await shot(A, '02_chat_sol');
  await A.evaluate(() => window.dispatchEvent(new CustomEvent('nexo:ble:closeChat', { detail: {} }))); await sleep(400);
  await shot(A, '03_lista_sol');
  await click(A, '#nexo-profile-btn'); await sleep(500);
  await shot(A, '04_perfil_sol');
  const r = await A.evaluate(() => ({ cls: document.documentElement.className, f: getComputedStyle(document.documentElement).filter }));
  console.log('SOLSHOTS ' + JSON.stringify(r));
  await browser.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
