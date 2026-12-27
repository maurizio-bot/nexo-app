// F-199 (cercanos.js roja una vez: «#nexo-est-hint debajo de #ble-panel»). Causa: al cerrar «Agregar» se le quita «active» en el acto, pero la
// hoja tarda 0,3 s en irse; la pista de los estados solo miraba «active» y, si le tocaba salir en ese rato, salía debajo de la hoja y gastaba
// ahí su única vez. Aquí el cierre dura 6 s: la pista, que prueba cada 1,5 s, cae dentro siempre, sin depender del momento.
//  H1 con «Agregar» abierto no sale; H2 mientras se va, tampoco; H3 cuando ya se fue, sale, y nada la tapa.
// Uso: node tests/sim/zona.js pistacerrando.js
'use strict';
const path = require('path');
const { PW, bootPhone } = require('./pw_harness');
const { Radio, NativePhone } = require('./native_mock');
const dist = path.resolve(process.argv[2], 'dist');
const sleep = (ms) => new Promise((s) => setTimeout(s, ms));
(async () => {
  const r = { prueba: 'pistacerrando' }, radio = new Radio(), nat = new NativePhone('A', 'AA:AA:AA:AA:AA:01', { noTor: true, wifi: null });
  radio.add(nat); nat.load();
  const browser = await PW.chromium.launch();
  const A = (await bootPhone(browser, 'A', nat, dist, { phone: true, logs: [], seedName: 'Ana', lang: 'es' })).page;
  await A.waitForFunction(() => !!(window.NEXO && window.NEXO.initialized && window.bleInterface), null, { timeout: 30000 });
  // «Agregar» se abre antes de que haya un contacto: la pista aún no puede haber salido
  await A.evaluate(() => { const b = window.bleInterface, p = document.getElementById('ble-panel'); if (!p.classList.contains('active')) b.togglePanel();
    const c = window.vaultLoadContacts() || []; c.push({ nexoId: 'nx0amigo01', deviceUUID: 'nx0amigo01', name: 'Amigo', addedAt: Date.now() }); window.vaultSaveContacts(c); b.renderContactsList(); });
  const mira = () => A.evaluate(() => { const h = document.getElementById('nexo-est-hint'), q = document.getElementById('ble-panel').getBoundingClientRect(); return { pista: !!h, enPantalla: q.right > 1, dicha: localStorage.getItem('nexo_est_swipe_hint') === '1' }; });
  await sleep(3500); const abierto = await mira();
  await A.evaluate(() => { const p = document.getElementById('ble-panel'); p.style.setProperty('transition', 'transform 6s linear', 'important'); window.bleInterface.togglePanel(); });
  let yendose = 0, tapada = false, sale = null; const t0 = Date.now();
  while (Date.now() - t0 < 14000 && !sale) { const m = await mira(); if (m.enPantalla) { yendose++; if (m.pista || m.dicha) tapada = true; } else if (m.pista) sale = Math.round((Date.now() - t0) / 100) / 10; await sleep(100); }
  r.H1_abierto_no_sale = !abierto.pista && !abierto.dicha && abierto.enPantalla;
  r.H2_yendose_no_sale = yendose >= 20 && !tapada; r.miradas = yendose;
  r.H3_despues_sale = !tapada && sale !== null; r.sale_s = sale;
  r.resultado = r.H1_abierto_no_sale && r.H2_yendose_no_sale && r.H3_despues_sale ? 'OK' : 'FALLO';
  await browser.close(); console.log('PISTACERRANDO ' + JSON.stringify(r)); process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('PISTACERRANDO ' + JSON.stringify({ resultado: 'FALLO', error: String((e && e.stack) || e).slice(0, 400) })); process.exit(1); });
