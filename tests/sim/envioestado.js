// ENVIO EN VEZ DE «REINTENTAR» (dueño 07-12). Chromium real, dos teléfonos por Bluetooth (sin internet). B se va de alcance:
//  P1  no hay botón «Reintentar» (ni .msg-retry ni el texto) en ningún momento;
//  P2  el mensaje atascado lleva un envio en el sitio de las palomitas, visible, con alto dentro de ±25 % del de ✓✓ (medido en la
//      misma pantalla, la tinta de las palomitas de un mensaje entregado), anima en pantalla y queda quieto con «reducir movimiento»;
//  P3  tocarlo explica («…Beto… se intenta solo») y «Intentar ya» manda (lo de antes: calForzar + freno 3004 borrado);
//  P4  reintento automático sin tocar nada (registro «[ENVIO] … reintento automático»; window.NEXO_RETRY_MS acorta las esperas) y sin
//      quitar el freno 3004 (vaultBigSendEnd solo a mano);
//  P5  B vuelve: llega a B y en A el envio se va y quedan las palomitas;
//  P6  dos textos seguidos atascados = bloque con UN solo envio al final;
//  P7  imposible (24 h sin salir, acortado con NEXO_RETRY_MAX_MS): el MISMO envio, del mismo alto, QUIETO (sin animación) y con los
//      ojos como dos ✕ blancos (posición normal: solo hay dos estados, girando o quieto con ✕); tocarlo explica («No se pudo…») con «Intentar ya», que lo vuelve a poner a girar.
// Capturas (deviceScaleFactor 2) en ENVIO_SHOTS (carpeta) si se da. Contraprueba: la build anterior falla P1–P4 y P7.
// Uso: node envio.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { PW, bootPhone, sleep } = require('./pw_harness');
const { Radio, NativePhone } = require('./native_mock');
const dist = path.resolve(process.argv[2], 'dist');
const SHOTS = process.env.ENVIO_SHOTS || '';
(async () => {
  const r = { prueba: 'envio', build: path.basename(process.argv[2]) };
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
    const st = m.querySelector('.msg-status'), p = m.querySelector('.msg-meta .nx-envio'), svg = p && p.querySelector('svg');
    const vis = (e) => !!e && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().height > 0;
    return { st: st && (st.className.match(/status-(\w+)/) || [])[1], stVis: vis(st), pulp: vis(svg), h: svg ? parseFloat(getComputedStyle(svg).height) || 0 : 0, /* 08-12: el alto PROPIO, no la caja en pantalla: girando, la caja del cuadrado rotado mide 8–11,3 px según el ángulo del momento (fallaba al azar: 8,8 y 9,5 > 7 + 25 %) */ on: !!(p && p.classList.contains('nx-env-on')),
      anim: svg ? getComputedStyle(svg).animationName : '', stuck: m.classList.contains('nx-stuck'),
      dead: !!(svg && svg.classList.contains('nx-env-svg-dead')), ojosX: svg ? svg.querySelectorAll('.nx-env-xx').length : 0,
      ojoXColor: svg && svg.querySelector('.nx-env-xx') ? svg.querySelector('.nx-env-xx').getAttribute('stroke') : '',
      fail: (m.querySelector('.nx-env-info.nx-env-fail') || {}).textContent || '', infoTx: (m.querySelector('.nx-env-info') || {}).textContent || '' };
  }, id);
  const autoN = (id) => logs.filter((l) => l.indexOf('[ENVIO] ' + id + ': reintento automático') >= 0).length;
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
  // 13-12 (CI #3331 rojo: on=false con el envio ya visible): «nx-env-on» lo pone el IntersectionObserver, que avisa DESPUÉS de pintar;
  // con carga se miraba antes de su aviso. Se espera a que esté visible Y con el aviso dado (máx. 8 s)
  r.P2_envio_s = await waitFor(async () => { const x = await info(id1) || {}; return x.pulp && x.on; }, 8000);
  let s1 = await info(id1);
  r.envio = s1 && { h: +s1.h.toFixed(1), estado_oculto: !s1.stVis, anima_en_pantalla: s1.on && s1.anim === 'nxEnvGira' };
  r.P2_ok = !!(r.P2_envio_s !== null && s1 && !s1.stVis && Math.abs(s1.h - tick.tinta) <= 0.25 * tick.tinta && s1.on && s1.anim === 'nxEnvGira');
  await A.emulateMedia({ reducedMotion: 'reduce' }); await sleep(100);
  r.P2_quieto_reducir_movimiento = ((await info(id1)) || {}).anim === 'none';
  await A.emulateMedia({ reducedMotion: 'no-preference' });
  if (SHOTS) await A.screenshot({ path: path.join(SHOTS, 'envio_chat.png') });
  // ---- P4: reintento automático sin tocar ----
  const f0 = autoN(id1);
  r.P4_auto_s = await waitFor(async () => autoN(id1) >= f0 + 2, 12000);
  r.P4_calForzar = await A.evaluate((id) => window.__forz.filter((x) => x === id).length, id1);
  r.P4_ok = r.P4_auto_s !== null && (await A.evaluate((id) => window.__bigEnd.indexOf(id) < 0, id1));   // el automático respeta el freno 3004
  // ---- P3: tocar el envio ----
  await A.evaluate((id) => { const p = document.querySelector('.message[data-msg-id="' + id + '"] .nx-envio'); if (p) p.click(); }, id1);
  await sleep(200);
  s1 = await info(id1);
  r.P3_explica = s1 && s1.infoTx;
  if (SHOTS) await A.screenshot({ path: path.join(SHOTS, 'envio_tocado.png') });
  await A.evaluate((id) => { const b = document.querySelector('.message[data-msg-id="' + id + '"] .nx-env-info .nx-env-now'); if (b) b.click(); }, id1);
  await sleep(300);
  r.P3_ok = !!(s1 && /Beto/.test(s1.infoTx) && /se intenta solo/.test(s1.infoTx) && /Intentar ya/.test(s1.infoTx)) &&
    (await A.evaluate((id) => window.__bigEnd.indexOf(id) >= 0 && !document.querySelector('.message[data-msg-id="' + id + '"] .nx-env-info'), id1)) &&
    !!((await info(id1)) || {}).pulp;
  // ---- P6: dos textos seguidos atascados → un bloque con un solo envio ----
  await sleep(5500);
  await send('uno'); await sleep(400); await send('dos'); await sleep(300);
  const ids6 = [await idOf('uno'), await idOf('dos')];
  r.P6_s = await waitFor(() => A.evaluate((ids) => {
    const els = ids.map((id) => document.querySelector('.message[data-msg-id="' + id + '"]'));
    if (!els[0] || !els[1] || !els[1].classList.contains('nx-blk-last')) return false;
    const vis = (e) => getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().height > 0;
    const pul = Array.from(document.querySelectorAll('.nx-envio, .nx-blk-env')).filter((e) => vis(e) && ids.indexOf(e.closest('.message').dataset.msgId) >= 0);
    return pul.length === 1 && pul[0].classList.contains('nx-blk-env') && pul[0].closest('.message') === els[1] && els.every((e) => e.classList.contains('nx-stuck'));
  }, ids6), 8000);
  r.P6_ok = r.P6_s !== null;
  // ---- P8 (F-99): sin ningún camino, el ÚLTIMO que espera lo dice en UNA línea, sin tocarlo; uno solo; al volver B se quita ----
  const por = () => A.evaluate(() => Array.from(document.querySelectorAll('.nx-env-por')).map((e) => ({ id: e.closest('.message').dataset.msgId, tx: e.textContent, alto: e.getBoundingClientRect().height })));
  r.P8_s = await waitFor(async () => { const p = await por(); return p.length === 1 && p[0].id === ids6[1] && p[0].alto > 8; }, 40000);
  r.P8_por = await por();
  r.P8_dice = r.P8_por.length === 1 && /^Sin conexión\. Se enviará\u00a0solo\.$/.test(r.P8_por[0].tx);
  if (SHOTS) await A.screenshot({ path: path.join(SHOTS, 'envio_por.png') });
  // la frase cabe en una línea en los 18 idiomas (se pone cada una en la misma burbuja, solo para medirla)
  const frases = fs.readdirSync(path.join(__dirname, '../../src/ui/i18n')).filter((f) => /^[a-z]{2}_b\.js$/.test(f)).map((f) => [f.slice(0, 2), (/\n  envio_por: "([^"]+)"/.exec(fs.readFileSync(path.join(__dirname, '../../src/ui/i18n', f), 'utf8')) || [])[1]]);
  r.P8_dos_lineas = await A.evaluate((l) => { const e = document.querySelector('.nx-env-por'); if (!e) return ['sin frase']; const antes = e.textContent, m = []; l.forEach(([k, x]) => { e.textContent = x || ''; const g = document.createRange(); g.selectNodeContents(e); if (!x || new Set(Array.from(g.getClientRects()).map((c) => Math.round(c.top))).size !== 1) m.push(k); }); e.textContent = antes; return m; }, frases);
  r.P8_18_idiomas = frases.length === 18 && r.P8_dos_lineas.length === 0;
  // ---- P5: vuelve B ----
  radio.unblock(nA, nB);
  await B.evaluate(() => { if (!window.bleInterface.isScanning) { const b = document.getElementById('ble-scan-btn'); if (b) b.click(); } });
  r.P5_llega_s = await waitFor(() => B.evaluate(() => Array.from(document.querySelectorAll('#main-contacts-list .ble-contact-row')).some((e) => /dos|uno|atascado/.test(e.textContent))).catch(() => false), 60000);
  r.P5_palomitas_s = await waitFor(async () => { const s = await info(id1); return s && /sent|delivered|read/.test(s.st) && !s.pulp && !s.stuck && s.stVis; }, 60000);
  r.P5_ok = r.P5_palomitas_s !== null;
  r.P8_se_quita_s = await waitFor(async () => (await por()).length === 0, 20000);
  r.P8_ok = r.P8_s !== null && r.P8_dice && r.P8_18_idiomas && r.P8_se_quita_s !== null;
  // ---- P7: imposible (24 h acortadas a 5 s): el mismo envio, quieto, con los ojos ✕ blancos; tocarlo explica e «Intentar ya» ----
  await A.evaluate(() => { window.NEXO_RETRY_MAX_MS = 5000; });
  radio.block(nA, nB); await sleep(6000);
  await send('sin salida');
  await sleep(300);
  const id7 = await idOf('sin salida');
  r.P7_envio_s = await waitFor(async () => (await info(id7) || {}).pulp, 8000);
  r.P7_quieto_s = await waitFor(async () => !!(await info(id7) || {}).dead, 15000);
  const s7 = await info(id7);
  r.P7_fallido = s7 && { visible: s7.pulp, h: +s7.h.toFixed(1), animacion: s7.anim, ojosX: s7.ojosX, color: s7.ojoXColor, estado_oculto: !s7.stVis };
  const s7okSize = !!s7 && Math.abs(s7.h - tick.tinta) <= 0.25 * tick.tinta;
  await A.evaluate((id) => { const p = document.querySelector('.message[data-msg-id="' + id + '"] .nx-envio'); if (p) p.click(); }, id7);
  await sleep(200);
  const s7i = await info(id7);
  r.P7_explica = s7i && s7i.fail;
  if (SHOTS) await A.screenshot({ path: path.join(SHOTS, 'envio_fallido.png') });
  await A.evaluate((id) => { const b = document.querySelector('.message[data-msg-id="' + id + '"] .nx-env-fail .nx-env-now'); if (b) b.click(); }, id7);
  await sleep(300);
  const s7b = await info(id7);
  r.P7_ok = r.P7_quieto_s !== null && !!s7 && s7.pulp && s7.dead && s7.anim === 'none' && s7.ojosX === 1 && s7.ojoXColor === '#ff6b6b' && !s7.stVis && s7okSize &&
    !!s7i && /No se pudo/.test(s7i.fail) && /Intentar ya/.test(s7i.fail) && !!s7b && s7b.pulp && !s7b.dead && s7b.anim === 'nxEnvGira' && !s7b.infoTx;
  r.P1_sin_reintentar = !(await A.evaluate(() => window.__retryEver));
  r.errores = logs.filter((l) => /PAGEERROR|envio_estado/.test(l)).slice(0, 3);
  const ok = r.P1_sin_reintentar && r.P2_ok && r.P2_quieto_reducir_movimiento && r.P3_ok && r.P4_ok && r.P5_ok && r.P6_ok && r.P7_ok && r.P8_ok && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('ENVIO ' + JSON.stringify(r));
  await browser.close();
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('ENVIO ' + JSON.stringify({ prueba: 'envio', resultado: 'FALLO', error: String(e && e.stack).slice(0, 400) })); process.exit(1); });
