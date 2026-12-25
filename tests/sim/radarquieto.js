// F-191: el radar de «Cerca de ti» (Agregar) solo se mueve con esa pantalla abierta. Antes seguía animándose con el panel cerrado mientras la
// app buscaba por Bluetooth, y el teléfono preparaba un cuadro tras otro para algo que no se ve (batería). Chromium, un teléfono:
//  R1 abierta y buscando: se mueve;  R2 cerrada y buscando: nada del panel se anima;  R3 al volver a abrir, se mueve otra vez.
// Uso: node radarquieto.js <dir_build>
'use strict';
const path = require('path');
const { PW, bootPhone, sleep } = require('./pw_harness');
const { Radio, NativePhone } = require('./native_mock');
const dist = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'), 'dist');
(async () => {
  const r = { prueba: 'radarquieto' }, browser = await PW.chromium.launch(), radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', { readsContentFallback: true, ioDelay: 10 }); radio.add(nA); nA.load();
  const x = await bootPhone(browser, 'A', nA, dist, { phone: true, logs: [], seedName: 'Ana', lang: 'es' }), A = x.page || x;
  // buscando = lo que pone la app al empezar a buscar; las animaciones que corren dentro del panel
  const mira = (abierto) => A.evaluate((ab) => { const bi = window.bleInterface, p = document.getElementById('ble-panel'); if (p.classList.contains('active') !== ab) bi.togglePanel(); bi.isScanning = true; bi.updateScanButton(); return new Promise((ok) => setTimeout(() => { bi.isScanning = true; bi.updateScanButton(); requestAnimationFrame(() => ok({ on: !!p.querySelector('.nx-add-near.on'), n: document.getAnimations().filter((a) => a.playState === 'running' && a.effect && a.effect.target && p.contains(a.effect.target)).length })); }, 1200)); }, abierto);
  const a = await mira(true), b = await mira(false), c = await mira(true);
  r.R1_abierta_se_mueve = a.on && a.n >= 2; r.R2_cerrada_quieta = b.on && b.n === 0; r.R3_vuelve = c.on && c.n >= 2; r.n = [a.n, b.n, c.n];
  const fallos = Object.keys(r).filter((k) => /^R\d/.test(k) && !r[k]); r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('RADARQUIETO ' + JSON.stringify(r));
  await browser.close(); await sleep(50); process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('RADARQUIETO ' + JSON.stringify({ resultado: 'FALLO', error: String(e).slice(0, 300) })); process.exit(1); });
