// Dos fallos vistos al recorrer la app a 360×640 (24-12): (M1) el menú de un contacto se salía por abajo y no se llegaba a «Bloquear» ni a
// «Eliminar»; (M2) el botón de «Cerca de ti» decía «Buscar/Parar» en español en los 18 idiomas (lo escribía el CSS).
// Uso: node menubajo.js <dir_build>. Imprime MENUBAJO {json}
'use strict';
process.env.SHOTS_VIEWPORT = '360x640';
const path = require('path');
const { PW, bootPhone, sleep } = require('./pw_harness');
const { Radio, NativePhone } = require('./native_mock');
const dist = path.resolve(process.argv[2], 'dist');
const o = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [5, 5], ioDelay: 10, asymmetric: true };
(async () => {
  const r = { prueba: 'menubajo' }, logs = [], browser = await PW.chromium.launch(), radio = new Radio();
  const N = ['A', 'B'].map((n, i) => new NativePhone(n, ['AA:AA:AA:AA:AA:01', 'BB:BB:BB:BB:BB:02'][i], o)); N.forEach((n) => { radio.add(n); n.load(); });
  const [A] = (await Promise.all(N.map((n, i) => bootPhone(browser, 'AB'[i], n, dist, { phone: true, logs, seedName: ['Ana', 'Beto'][i], lang: i ? 'es' : 'en' })))).map((x) => x.page);
  await A.evaluate(() => window.bleInterface.togglePanel()); await sleep(700);
  const texto = () => A.evaluate(() => { const b = document.getElementById('ble-scan-btn'); return (b.textContent + ' ' + getComputedStyle(b, '::before').content.replace(/none|normal|"/g, '')).trim(); });
  const pon = (on) => A.evaluate((on) => { window.bleInterface.isScanning = on; window.bleInterface.updateScanButton(); }, on);
  await pon(false); r.M2_quieto = await texto(); await pon(true); r.M2_buscando = await texto(); await pon(false); r.M2_ok = r.M2_quieto === 'Search' && r.M2_buscando === 'Stop';
  for (let i = 0; i < 100 && !(await A.evaluate(() => (window.vaultLoadContacts() || []).length)); i++) { await A.evaluate(() => { const b = document.querySelector('#ble-new-device button'); if (b) b.click(); else if (!window.bleInterface.isScanning) document.getElementById('ble-scan-btn').click(); }); await sleep(500); }
  await sleep(1500); await A.evaluate(() => { if (document.getElementById('ble-panel').classList.contains('active')) window.bleInterface.togglePanel(); }); await sleep(800);
  // la fila, a media pantalla: ni abajo ni arriba cabe el menú entero
  r.M1 = await A.evaluate(async () => {
    const f = document.querySelector('#main-contacts-list .ble-contact-row'); f.style.marginTop = '90px'; f.querySelector('.ble-contact-avatar').click(); await new Promise((s) => setTimeout(s, 400));
    const m = document.querySelector('.ble-contact-menu'), l = Array.from(m.querySelectorAll('.ble-menu-item'));
    return l.map((e) => { e.scrollIntoView({ block: 'nearest' }); const q = e.getBoundingClientRect(), h = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2); return [e.dataset.action, q.top >= 0 && q.bottom <= innerHeight && !!h && e.contains(h)]; });
  });
  r.M1_ok = r.M1.length >= 7 && r.M1.some((x) => x[0] === 'delete') && r.M1.every((x) => x[1]);
  r.resultado = r.M1_ok && r.M2_ok ? 'OK' : 'FALLO'; console.log('MENUBAJO ' + JSON.stringify(r)); process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('MENUBAJO ' + JSON.stringify({ prueba: 'menubajo', resultado: 'FALLO', error: String(e && e.stack).replace(/"/g, "'").slice(0, 400) })); process.exit(1); });
