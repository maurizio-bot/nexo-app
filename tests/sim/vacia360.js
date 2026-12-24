// F-94 + F-95 (dueño 23-12): la lista vacía en un navegador de verdad a 360x640, sin deslizar: el botón «+» no tapa «Invitar con un enlace»
// (con la guía arriba, y también con una solicitud enviada esperando), y la fila «Esperando que acepte» se ve entera.
// Dueño 24-12: el «+» no tapa NINGÚN texto de las tres tarjetas ni de quien sale en «Cerca de ti»: renglón por renglón, en reposo y con la
// lista deslizada hasta abajo, con letra normal y con la letra del teléfono al 130 % (lo que hace el WebView: cada tamaño de letra x 1,3).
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
  // cada renglón de texto de la lista vacía que pisa el «+» (rectángulo del texto, no el de la tarjeta), y cuántos se midieron por tarjeta
  const textos = () => P.evaluate(() => {
    const z = document.getElementById('ble-fab-btn').getBoundingClientRect(), v = { medidos: {}, tapados: [] }, caja = document.getElementById('main-contacts-empty-msg');
    const w = document.createTreeWalker(caja, NodeFilter.SHOW_TEXT);
    for (let n; (n = w.nextNode());) {
      if (!n.data.trim()) continue;
      const c = n.parentElement.closest('.nx-pri-card, .nx-pri-near-row'), k = c ? (c.id || 'persona') : 'arriba', g = document.createRange(); g.selectNodeContents(n);
      for (const q of g.getClientRects()) { if (!q.width) continue; v.medidos[k] = (v.medidos[k] || 0) + 1;
        if (q.left < z.right && q.right > z.left && q.top < z.bottom && q.bottom > z.top) v.tapados.push(k + ': ' + n.data.slice(0, 40)); }
    }
    return v;
  });
  const fin = (si) => P.evaluate((si) => { const c = document.getElementById('main-contacts-empty-msg'); c.scrollTop = si ? c.scrollHeight : 0; }, si);
  const letra = (x) => P.evaluate((x) => { const l = [...document.querySelectorAll('body *')].map((e) => [e, parseFloat(getComputedStyle(e).fontSize)]); l.forEach(([e, f]) => e.style.setProperty('font-size', (f * x) + 'px', 'important')); }, x);
  const mide = async () => { await fin(false); const reposo = await textos(); await fin(true); const abajo = await textos(); await fin(false); return { reposo, abajo }; };
  const pinta = async () => { await P.evaluate(() => window.bleInterface._renderContactsListNow()); await sleep(500); };
  const cap = (f) => P.screenshot({ path: path.join(out, f) });
  await P.evaluate(() => { document.getElementById('main-contacts-empty-msg').style.scrollBehavior = 'auto'; });
  await pinta(); r.vacia = await mira(); r.tVacia = await mide(); await cap('1_vacia.png');
  await P.evaluate(() => { localStorage.setItem('nexo_req_out', JSON.stringify([{ id: 'nxana00001', at: Date.now(), name: 'Ana' }])); });
  await pinta(); r.espera = await mira(); r.tEspera = await mide(); await cap('2_esperando.png');
  await P.evaluate(() => { window.bleInterface.foundDevices.set('AA:AA:AA:AA:AA:09', { name: 'Maximiliano Fernández', deviceUUID: 'nxmax00009' }); });
  await pinta(); await P.waitForSelector('.nx-pri-near-row', { timeout: 10000 }); r.tCerca = await mide(); await fin(true); await cap('3_cerca.png');
  await letra(1.3); r.tCerca130 = await mide();
  await P.evaluate(() => window.bleInterface.foundDevices.clear());
  await P.waitForSelector('.nx-pri-near-row', { state: 'detached', timeout: 10000 }); await pinta(); await letra(1.3); r.tEspera130 = await mide(); await cap('4_esperando_130.png');
  await P.evaluate(() => localStorage.removeItem('nexo_req_out'));
  await P.evaluate(() => document.querySelectorAll('body *').forEach((e) => e.style.removeProperty('font-size')));
  await pinta(); await letra(1.3); r.tVacia130 = await mide(); await cap('5_vacia_130.png');
  await b.close();
  const limpio = (m, persona) => [m.reposo, m.abajo].every((x) => !x.tapados.length && ['nx-pri-link', 'nx-pri-id', 'nx-pri-near'].every((k) => x.medidos[k] >= 2) && (!persona || x.medidos.persona >= 2));
  r.textos = limpio(r.tVacia) && limpio(r.tEspera) && limpio(r.tCerca, true) && limpio(r.tCerca130, true) && limpio(r.tEspera130) && limpio(r.tVacia130);
  const ok = r.textos && r.vacia.guia && r.vacia.boton && r.vacia.cabe && !r.vacia.tapa && r.espera.guia && r.espera.boton && r.espera.cabe && !r.espera.tapa && r.espera.fila;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('VACIA360 ' + JSON.stringify(r)); process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('VACIA360 ' + JSON.stringify({ prueba: 'vacia360', resultado: 'FALLO', error: String(e && e.stack || e) })); process.exit(1); });
