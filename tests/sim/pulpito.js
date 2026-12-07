// ESTADO DE ENVÍO EN VEZ DE «REINTENTAR» (dueño 07-12; SIN pulpo, dicho 3 veces: círculo girando y ✕; «pulpito» es solo el nombre interno). Chromium real, dos teléfonos por Bluetooth (sin internet). B se va de alcance:
//  P1  no hay botón «Reintentar» (ni .msg-retry ni el texto) en ningún momento;
//  P2  el mensaje atascado lleva un CÍRCULO girando (un <circle> y su arco; nada de pulpo) en el sitio de las palomitas, visible, con alto dentro de ±25 % del de ✓✓ (medido en la
//      misma pantalla, la tinta de las palomitas de un mensaje entregado), anima en pantalla y queda quieto con «reducir movimiento»;
//  P3  tocarlo explica («…Beto… se intenta solo») y «Intentar ya» manda (lo de antes: calForzar + freno 3004 borrado);
//  P4  reintento automático sin tocar nada (registro «[PULPITO] … reintento automático»; window.NEXO_RETRY_MS acorta las esperas) y sin
//      quitar el freno 3004 (vaultBigSendEnd solo a mano);
//  P5  B vuelve: llega a B y en A el pulpito se va y quedan las palomitas;
//  P6  dos textos seguidos atascados = bloque con UN solo pulpito al final;
//  P7  imposible (24 h sin salir, acortado con NEXO_RETRY_MAX_MS): en su lugar una ✕ quieta, del mismo alto (sin animación); tocarla
//      explica («No se pudo…») con «Intentar ya», que vuelve a poner el círculo a girar.
// Capturas (deviceScaleFactor 2) en PULPITO_SHOTS (carpeta) si se da. Contraprueba: la build anterior falla P1–P4 y P7.
// Uso: node pulpito.js <dir_build>
'use strict';
const path = require('path');
const { PW, bootPhone, sleep } = require('./pw_harness');
const { Radio, NativePhone } = require('./native_mock');
const dist = path.resolve(process.argv[2], 'dist');
const SHOTS = process.env.PULPITO_SHOTS || '';
(async () => {
  const r = { prueba: 'pulpito', build: path.basename(process.argv[2]) };
  const browser = await PW.chromium.launch();
  const radio = new Radio();
  const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [5, 5], ioDelay: 10, asymmetric: true, noTor: true };
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts);
  radio.add(nA); radio.add(nB); nA.load(); nB.load();
  const logs = [];
  const A = (await bootPhone(browser, 'A', nA, dist, { phone: true, logs, seedName: 'Ana', lang: 'es' })).page;
  const B = (await bootPhone(browser, 'B', nB, dist, { phone: true, logs, seedName: 'Beto', lang: 'es' })).page;
  const waitFor = async (fn, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Date.now() - t0; await sleep(150); } return null; };
  await A.evaluate(() => window.bleInterface.togglePanel());
  for (let i = 0; i < 100; i++) { await sleep(150); if (await A.evaluate(() => !!document.querySelector('#ble-new-device button'))) break; await A.evaluate(() => { if (!window.bleInterface.isScanning) { const b = document.getElementById('ble-scan-btn'); if (b) b.click(); } }); }
  await A.evaluate(() => { const b = document.querySelector('#ble-new-device button'); if (b) b.click(); }); await sleep(1800);
  await A.evaluate(() => { if (document.getElementById('ble-panel').classList.contains('active')) window.bleInterface.togglePanel(); });
  await A.evaluate(() => { const row = document.querySelector('#main-contacts-list .ble-contact-row'); if (row) row.click(); }); await sleep(800);
  await A.evaluate(() => {
    window.NEXO_RETRY_MS = 1200;                       // 30 s → 1,2 s (y las demás esperas a escala: 2,4 s, 4,8 s…)
    window.__forz = []; window.__bigEnd = [];
    const n = window.bleInterface.net;
    if (n && n.calForzar) { const o = n.calForzar.bind(n); n.calForzar = (c, id) => { window.__forz.push(id); return o(c, id); }; }
    const be = window.vaultBigSendEnd; window.vaultBigSendEnd = (id) => { window.__bigEnd.push(id); return be ? be(id) : Promise.resolve(); };
    window.__retryEver = false;
    new MutationObserver(() => { if (document.querySelector('.msg-retry, .nx-blk-retry') || /Reintentar/.test((document.getElementById('messages-container') || {}).textContent || '')) window.__retryEver = true; })
      .observe(document.body, { childList: true, subtree: true, characterData: true });
  });
  const send = (txt) => A.evaluate((t) => { const i = document.getElementById('message-input'); i.value = t; i.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('send-btn').click(); }, txt);
  const idOf = (txt) => A.evaluate((t) => { const m = Array.from(document.querySelectorAll('#messages-container .message.own')).reverse().find((e) => ((e.querySelector('.msg-text') || e.querySelector('.msg-content') || {}).textContent || '').indexOf(t) === 0); return m ? m.dataset.msgId : null; }, txt);
  const info = (id) => A.evaluate((id) => {
    const m = document.querySelector('.message[data-msg-id="' + id + '"]'); if (!m) return null;
    const st = m.querySelector('.msg-status'), p = m.querySelector('.msg-meta .nx-pulpito'), svg = p && p.querySelector('svg');
    const vis = (e) => !!e && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().height > 0;
    return { st: st && (st.className.match(/status-(\w+)/) || [])[1], stVis: vis(st), pulp: vis(svg), h: svg ? svg.getBoundingClientRect().height : 0, on: !!(p && p.classList.contains('nx-pulp-on')),
      anim: svg ? getComputedStyle(svg).animationName : '', stuck: m.classList.contains('nx-stuck'),
      dead: !!(svg && svg.classList.contains('nx-pulp-svg-dead')), circulo: svg ? svg.querySelectorAll('circle').length : 0, ojosX: svg ? svg.querySelectorAll('.nx-pulp-xx').length : 0,
      ojoXColor: svg && svg.querySelector('.nx-pulp-xx') ? svg.querySelector('.nx-pulp-xx').getAttribute('stroke') : '',
      fail: (m.querySelector('.nx-pulp-info.nx-pulp-fail') || {}).textContent || '', infoTx: (m.querySelector('.nx-pulp-info') || {}).textContent || '' };
  }, id);
  const autoN = (id) => logs.filter((l) => l.indexOf('[PULPITO] ' + id + ': reintento automático') >= 0).length;
  // ---- palomitas de referencia: un texto entregado ----
  await send('hola Beto');
  const okId = await (async () => { await sleep(500); return idOf('hola Beto'); })();
  r.entregado_s = await waitFor(async () => /delivered|read/.test((await info(okId) || {}).st || ''), 20000);
  const tick = await A.evaluate((id) => {
    const el = document.querySelector('.msg-status[data-msg-id="' + id + '"]'); const cs = getComputedStyle(el);
    const c = document.createElement('canvas').getContext('2d'); c.font = cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
    const m = c.measureText(el.textContent); return { txt: el.textContent, caja: el.getBoundingClientRect().height, tinta: m.actualBoundingBoxAscent + m.actualBoundingBoxDescent };
  }, okId);
  r.palomitas = { txt: tick.txt, caja: +tick.caja.toFixed(1), tinta: +tick.tinta.toFixed(1) };
  // ---- B se va de alcance ----
  radio.block(nA, nB); await sleep(6000);   // > 5 s: que no se junte en un bloque con «hola Beto»
  await send('texto atascado');
  await sleep(300);
  const id1 = await idOf('texto atascado');
  r.P2_pulpito_s = await waitFor(async () => (await info(id1) || {}).pulp, 8000);
  let s1 = await info(id1);
  r.pulpito = s1 && { h: +s1.h.toFixed(1), estado_oculto: !s1.stVis, anima_en_pantalla: s1.on && s1.anim === 'nxPulpGira' };
  r.P2_ok = !!(r.P2_pulpito_s !== null && s1 && !s1.stVis && s1.circulo === 1 && Math.abs(s1.h - tick.tinta) <= 0.25 * tick.tinta && s1.on && s1.anim === 'nxPulpGira');
  await A.emulateMedia({ reducedMotion: 'reduce' }); await sleep(100);
  r.P2_quieto_reducir_movimiento = ((await info(id1)) || {}).anim === 'none';
  await A.emulateMedia({ reducedMotion: 'no-preference' });
  if (SHOTS) await A.screenshot({ path: path.join(SHOTS, 'pulpito_chat.png') });
  // ---- P4: reintento automático sin tocar ----
  const f0 = autoN(id1);
  r.P4_auto_s = await waitFor(async () => autoN(id1) >= f0 + 2, 12000);
  r.P4_calForzar = await A.evaluate((id) => window.__forz.filter((x) => x === id).length, id1);
  r.P4_ok = r.P4_auto_s !== null && (await A.evaluate((id) => window.__bigEnd.indexOf(id) < 0, id1));   // el automático respeta el freno 3004
  // ---- P3: tocar el pulpito ----
  await A.evaluate((id) => { const p = document.querySelector('.message[data-msg-id="' + id + '"] .nx-pulpito'); if (p) p.click(); }, id1);
  await sleep(200);
  s1 = await info(id1);
  r.P3_explica = s1 && s1.infoTx;
  if (SHOTS) await A.screenshot({ path: path.join(SHOTS, 'pulpito_tocado.png') });
  await A.evaluate((id) => { const b = document.querySelector('.message[data-msg-id="' + id + '"] .nx-pulp-info .nx-pulp-now'); if (b) b.click(); }, id1);
  await sleep(300);
  r.P3_ok = !!(s1 && /Beto/.test(s1.infoTx) && /se intenta solo/.test(s1.infoTx) && /Intentar ya/.test(s1.infoTx)) &&
    (await A.evaluate((id) => window.__bigEnd.indexOf(id) >= 0 && !document.querySelector('.message[data-msg-id="' + id + '"] .nx-pulp-info'), id1)) &&
    !!((await info(id1)) || {}).pulp;
  // ---- P6: dos textos seguidos atascados → un bloque con un solo pulpito ----
  await sleep(5500);
  await send('uno'); await sleep(400); await send('dos'); await sleep(300);
  const ids6 = [await idOf('uno'), await idOf('dos')];
  r.P6_s = await waitFor(() => A.evaluate((ids) => {
    const els = ids.map((id) => document.querySelector('.message[data-msg-id="' + id + '"]'));
    if (!els[0] || !els[1] || !els[1].classList.contains('nx-blk-last')) return false;
    const vis = (e) => getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().height > 0;
    const pul = Array.from(document.querySelectorAll('.nx-pulpito, .nx-blk-pulp')).filter((e) => vis(e) && ids.indexOf(e.closest('.message').dataset.msgId) >= 0);
    return pul.length === 1 && pul[0].classList.contains('nx-blk-pulp') && pul[0].closest('.message') === els[1] && els.every((e) => e.classList.contains('nx-stuck'));
  }, ids6), 8000);
  r.P6_ok = r.P6_s !== null;
  // ---- P5: vuelve B ----
  radio.unblock(nA, nB);
  await B.evaluate(() => { if (!window.bleInterface.isScanning) { const b = document.getElementById('ble-scan-btn'); if (b) b.click(); } });
  r.P5_llega_s = await waitFor(() => B.evaluate(() => Array.from(document.querySelectorAll('#main-contacts-list .ble-contact-row')).some((e) => /dos|uno|atascado/.test(e.textContent))).catch(() => false), 60000);
  r.P5_palomitas_s = await waitFor(async () => { const s = await info(id1); return s && /sent|delivered|read/.test(s.st) && !s.pulp && !s.stuck && s.stVis; }, 60000);
  r.P5_ok = r.P5_palomitas_s !== null;
  // ---- P7: imposible (24 h acortadas a 5 s): el mismo pulpito, quieto, con los ojos ✕ blancos; tocarlo explica e «Intentar ya» ----
  await A.evaluate(() => { window.NEXO_RETRY_MAX_MS = 5000; });
  radio.block(nA, nB); await sleep(6000);
  await send('sin salida');
  await sleep(300);
  const id7 = await idOf('sin salida');
  r.P7_pulpito_s = await waitFor(async () => (await info(id7) || {}).pulp, 8000);
  r.P7_quieto_s = await waitFor(async () => !!(await info(id7) || {}).dead, 15000);
  const s7 = await info(id7);
  r.P7_fallido = s7 && { visible: s7.pulp, h: +s7.h.toFixed(1), animacion: s7.anim, ojosX: s7.ojosX, color: s7.ojoXColor, estado_oculto: !s7.stVis };
  const s7okSize = !!s7 && Math.abs(s7.h - tick.tinta) <= 0.25 * tick.tinta;
  await A.evaluate((id) => { const p = document.querySelector('.message[data-msg-id="' + id + '"] .nx-pulpito'); if (p) p.click(); }, id7);
  await sleep(200);
  const s7i = await info(id7);
  r.P7_explica = s7i && s7i.fail;
  if (SHOTS) await A.screenshot({ path: path.join(SHOTS, 'pulpito_fallido.png') });
  await A.evaluate((id) => { const b = document.querySelector('.message[data-msg-id="' + id + '"] .nx-pulp-fail .nx-pulp-now'); if (b) b.click(); }, id7);
  await sleep(300);
  const s7b = await info(id7);
  r.P7_ok = r.P7_quieto_s !== null && !!s7 && s7.pulp && s7.dead && s7.anim === 'none' && s7.ojosX === 1 && s7.circulo === 0 && !s7.stVis && s7okSize &&
    !!s7i && /No se pudo/.test(s7i.fail) && /Intentar ya/.test(s7i.fail) && !!s7b && s7b.pulp && !s7b.dead && s7b.anim === 'nxPulpGira' && !s7b.infoTx;
  r.P1_sin_reintentar = !(await A.evaluate(() => window.__retryEver));
  r.errores = logs.filter((l) => /PAGEERROR|pulpito_envio/.test(l)).slice(0, 3);
  const ok = r.P1_sin_reintentar && r.P2_ok && r.P2_quieto_reducir_movimiento && r.P3_ok && r.P4_ok && r.P5_ok && r.P6_ok && r.P7_ok && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('PULPITO ' + JSON.stringify(r));
  await browser.close();
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('PULPITO ' + JSON.stringify({ prueba: 'pulpito', resultado: 'FALLO', error: String(e && e.stack).slice(0, 400) })); process.exit(1); });
