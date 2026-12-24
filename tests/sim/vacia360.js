// F-94 + F-95 (dueño 23-12): la lista vacía en un navegador de verdad a 360x640, sin deslizar: el botón «+» no tapa «Invitar con un enlace»
// (con la guía arriba, y también con una solicitud enviada esperando), y la fila «Esperando que acepte» se ve entera.
// Deja capturas en VACIA_CAPS (si se da). Imprime VACIA360 {json}. Uso: node vacia360.js <dir_build>
'use strict';
const fs = require('fs'), path = require('path'), os = require('os');
const { PW, bootPhone, sleep } = require('./pw_harness');
const { Radio, NativePhone } = require('./native_mock');
const dist = path.join(path.resolve(process.argv[2]), 'dist');
const out = process.env.VACIA_CAPS || fs.mkdtempSync(path.join(os.tmpdir(), 'vacia-')); fs.mkdirSync(out, { recursive: true });
(async () => {
  const b = await PW.chromium.launch(), radio = new Radio(), logs = [], r = { prueba: 'vacia360' };
  const n = new NativePhone('Luis', 'AA:AA:AA:AA:AA:01', { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [5, 5], ioDelay: 10, asymmetric: true });
  radio.add(n); n.load();
  const P = (await bootPhone(b, 'L', n, dist, { phone: true, logs, seedName: 'Luis', lang: 'es' })).page;
  await P.setViewportSize({ width: 360, height: 640 });
  await P.waitForFunction(() => !!document.getElementById('nx-pri-link'), null, { timeout: 20000 });
  await P.evaluate(() => { const h = document.querySelector('#nx-navidad button'); if (h) h.click(); localStorage.setItem('nexbeat_guia', '1'); });
  // lo que hay en el centro y en las cuatro esquinas del botón de invitar: él mismo, y nada del «+»
  const mira = () => P.evaluate(() => {
    const e = document.getElementById('nx-pri-link'), f = document.getElementById('ble-fab-btn'), a = e.getBoundingClientRect(), z = f.getBoundingClientRect();
    // se VE entera: dentro de la pantalla y, en sus cuatro puntas, lo que hay es ella (no recortada por la lista ni tapada)
    const seVe = (q) => { const x = document.querySelector(q), c = x && x.getBoundingClientRect(); return !!c && c.width > 0 && c.height > 0 &&
      [[c.left + 20, c.top + 4], [c.right - 20, c.top + 4], [c.left + 20, c.bottom - 4], [c.right - 20, c.bottom - 4]].every(([h, v]) => { const y = document.elementFromPoint(h, v); return !!y && x.contains(y); }); };
    return { invitar: [Math.round(a.top), Math.round(a.bottom)], mas: [Math.round(z.top), Math.round(z.bottom)], tapa: a.left < z.right && a.right > z.left && a.top < z.bottom && a.bottom > z.top,
      cabe: a.top >= 0 && a.bottom <= innerHeight, fila: seVe('.nx-enviada'), guia: seVe('#nx-guia-fila'), boton: seVe('#nx-pri-link') };
  });
  const pinta = async () => { await P.evaluate(() => window.bleInterface._renderContactsListNow()); await sleep(500); };
  await pinta(); r.vacia = await mira(); await P.screenshot({ path: path.join(out, '1_vacia.png') });
  await P.evaluate(() => { localStorage.setItem('nexo_req_out', JSON.stringify([{ id: 'nxana00001', at: Date.now(), name: 'Ana' }])); });
  await pinta(); r.espera = await mira(); await P.screenshot({ path: path.join(out, '2_esperando.png') });
  await b.close();
  const ok = r.vacia.guia && r.vacia.boton && r.vacia.cabe && !r.vacia.tapa && r.espera.guia && r.espera.boton && r.espera.cabe && !r.espera.tapa && r.espera.fila;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('VACIA360 ' + JSON.stringify(r)); process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('VACIA360 ' + JSON.stringify({ prueba: 'vacia360', resultado: 'FALLO', error: String(e && e.stack || e) })); process.exit(1); });
