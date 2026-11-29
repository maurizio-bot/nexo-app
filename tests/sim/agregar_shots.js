// Captura de «Agregar contactos» (dueño 29-11: «muy feo, muy complejo, no intuitivo»). Uso: node agregar_shots.js <dir_build> <carpeta>
'use strict';
const fs = require('fs');
const path = require('path');
const { PW, bootPhone, sleep } = require('./pw_harness');
const { Radio, NativePhone } = require('./native_mock');
const dist = path.resolve(process.argv[2], 'dist');
const out = path.resolve(process.argv[3] || 'shots_agregar');
fs.mkdirSync(out, { recursive: true });
(async () => {
  const browser = await PW.chromium.launch();
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [5, 5], ioDelay: 10, asymmetric: true });
  radio.add(nA); nA.load();
  const { page } = await bootPhone(browser, 'A', nA, dist, { phone: true, logs: [], seedName: 'Ana', lang: 'es' });
  await page.setViewportSize({ width: 393, height: 852 });
  await sleep(1200);
  await page.evaluate(() => document.getElementById('ble-fab-btn').click()); await sleep(900);
  await page.screenshot({ path: path.join(out, 'agregar.png') });
  await page.setViewportSize({ width: 393, height: 1500 }); await sleep(300);
  await page.screenshot({ path: path.join(out, 'agregar_largo.png') });
  fs.writeFileSync(path.join(out, 'agregar_texto.txt'), await page.evaluate(() => document.getElementById('ble-panel').innerText));
  await browser.close();
  console.log('AGREGAR_SHOTS ok');
})().catch((e) => { console.error(e); process.exit(1); });
