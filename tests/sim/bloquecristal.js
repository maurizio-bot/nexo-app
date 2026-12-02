// Bloque de mensajes RECIBIDOS sin líneas (dueño 02-12, foto de la tablet: «se nota la línea entre uno y otro»). Causa: cada línea del
// bloque (chat_layout.js) era su propio .message con su PROPIO cristal (backdrop-filter): cada una desenfoca solo su trozo de fondo y en
// la unión los desenfoques no casan → franja sobre una foto de fondo. Ahora el bloque tiene UNA superficie: el ::before de la primera
// línea, alto de todo el bloque (--nx-blk-h); las líneas, sin cristal propio. Chromium, A y B, B manda 4 textos seguidos:
//  C1 las 4 líneas forman un bloque (primera/medio/última) y ninguna tiene cristal propio (contraprueba: blur(6px) en cada una);
//  C2 la superficie de la primera mide el bloque entero (±1 px) y lleva el cristal;
//  C3 un mensaje recibido suelto sigue igual (su cristal propio);
//  C4 al deslizar la primera línea (responder), la superficie se queda en su sitio (solo se mueve el texto).
// Uso: node bloquecristal.js <dir_build>
'use strict';
const path = require('path');
const { PW, bootPhone, click, sleep } = require('./pw_harness');
const { Radio, NativePhone } = require('./native_mock');
const dist = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'), 'dist');
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [5, 5], ioDelay: 10, asymmetric: true };
(async () => {
  const r = { prueba: 'bloquecristal' };
  const browser = await PW.chromium.launch();
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts);
  radio.add(nA); radio.add(nB); nA.load(); nB.load();
  const logs = [];
  const [A, B] = (await Promise.all([bootPhone(browser, 'A', nA, dist, { phone: true, logs, seedName: 'Ana', lang: 'es' }), bootPhone(browser, 'B', nB, dist, { phone: true, logs, seedName: 'Beto', lang: 'es' })])).map((x) => x.page || x);
  await A.evaluate(() => window.bleInterface.togglePanel());
  for (let i = 0; i < 100; i++) { await sleep(150); if (await A.evaluate(() => !!document.querySelector('#ble-new-device button'))) break; }
  await click(A, '#ble-new-device button'); await sleep(1500);
  await A.evaluate(() => { if (document.getElementById('ble-panel').classList.contains('active')) window.bleInterface.togglePanel(); });
  const send = (p, t) => p.evaluate((t) => { const i = document.getElementById('message-input'); i.value = t; i.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('send-btn').dispatchEvent(new MouseEvent('click', { bubbles: true })); }, t);
  await click(A, '#main-contacts-list .ble-contact-row'); await sleep(500);
  await click(B, '#main-contacts-list .ble-contact-row'); await sleep(500);
  await send(B, 'Suelto'); await sleep(7000);
  for (const t of ['Hola', 'O', 'O', 'O']) { await send(B, t); await sleep(400); }
  await sleep(2500);
  const geo = () => A.evaluate(() => Array.from(document.querySelectorAll('#messages-container .message.other')).map((e) => {
    const b = e.getBoundingClientRect(), c = getComputedStyle(e), p = getComputedStyle(e, '::before');
    return { cls: ['nx-blk-first', 'nx-blk-mid', 'nx-blk-last'].find((k) => e.classList.contains(k)) || 'solo', top: b.top, bottom: b.bottom, left: b.left, bf: c.backdropFilter, pbf: p.backdropFilter, ph: parseFloat(p.height) || 0, pt: p.transform };
  }));
  const g = await geo();
  const blk = g.filter((x) => x.cls !== 'solo');
  r.C1_bloque = blk.map((x) => x.cls).join(',') === 'nx-blk-first,nx-blk-mid,nx-blk-mid,nx-blk-last';
  r.C1_sin_cristal_por_linea = blk.length === 4 && blk.every((x) => x.bf === 'none');
  r.C2_una_superficie = blk.length === 4 && /blur/.test(blk[0].pbf) && Math.abs(blk[0].ph - (blk[3].bottom - blk[0].top)) <= 1.5;
  const solo = g.filter((x) => x.cls === 'solo');
  r.C3_suelto_igual = solo.length === 1 && /blur/.test(solo[0].bf);
  // C4: deslizar la primera línea 50 px a la derecha (como chat_actions), la superficie no se mueve
  const s = await A.evaluate(() => {
    const f = document.querySelector('#messages-container .message.other.nx-blk-first');
    const b0 = f.getBoundingClientRect().left;
    f.style.transform = 'translateX(50px)'; f.style.setProperty('--nx-sw', '50px');
    const m = new DOMMatrix(getComputedStyle(f, '::before').transform);
    const d = { mueve: f.getBoundingClientRect().left - b0, sup: m.m41 };
    f.style.transform = ''; f.style.removeProperty('--nx-sw');
    return d;
  });
  r.C4_superficie_quieta = Math.round(s.mueve) === 50 && Math.round(s.sup) === -50;
  const fuente = require('fs').readFileSync(path.join(__dirname, '../../src/ui/chat_actions.js'), 'utf8');
  r.C4_deslizar_lo_pone = /target\.style\.setProperty\('--nx-sw', tx \+ 'px'\)/.test(fuente) && /t\.style\.removeProperty\('--nx-sw'\)/.test(fuente);
  r.resultado = Object.keys(r).filter((k) => /^C\d/.test(k)).every((k) => r[k] === true) ? 'OK' : 'FALLO';
  console.log('BLOQUECRISTAL ' + JSON.stringify(r));
  await browser.close(); process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('BLOQUECRISTAL ' + JSON.stringify({ prueba: 'bloquecristal', resultado: 'FALLO', error: String(e && e.message) })); process.exit(1); });
