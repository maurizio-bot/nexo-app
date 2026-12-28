// D-11: desde un chat oculto se puede mandar una foto, un archivo o una foto de la cámara (el selector del teléfono tapa la app: eso no es salir), y
//  lo elegido no va nunca a otro chat aunque se tarde. Al salir de verdad se cierra también lo que el chat tenía encima (la ficha, la foto, la revisión).
// Chromium real a 360 px. Uso: node ocultosafuera.js <dir_build>
'use strict';
const path = require('path');
if (!process.env.SHOTS_VIEWPORT) process.env.SHOTS_VIEWPORT = '360x740';
const { PW, bootPhone, sleep } = require('./pw_harness');
const { Radio, NativePhone } = require('./native_mock');
const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip')), shots = process.env.OCULTOS_SHOTS || '';
const now = Date.now(), MIN = 60000, r = {}, fallos = [], ID = { mama: 'nxmama0001', luc: 'nxlucia001' }, GID = 'grsorpre01';
const contacto = (id, name, m, txt, un) => ({ nexoId: id, deviceUUID: id, name, addedAt: now - 9e8, lastSeen: 0, online: false, unreadCount: un || 0, lastMessage: txt, lastMessageAt: now - m * MIN });
const ZETA = [[0, 0], [70, 0], [0, 70], [70, 70]], CUADRO = [[0, 0], [70, 0], [70, 70], [0, 70], [0, 5]];
const ok = (k, v, info) => { r[k] = v === true; if (v !== true) fallos.push(k + (info === undefined ? '' : ': ' + JSON.stringify(info).slice(0, 500))); };
(async () => {
  const browser = await PW.chromium.launch();
  try {
    const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', { readsContentFallback: true, retain: ['onPayloadReceived'], pace: [5, 5], ioDelay: 5, noTor: true });
    const radio = new Radio(); radio.add(nA); nA.load();
    nA.files.set('nexo_vault_contacts.json', JSON.stringify({ contacts: [contacto(ID.mama, 'Mamá', 3, '¿Ya comiste?'), contacto(ID.luc, 'Lucía', 5, 'Nos vemos a las 8', 1), contacto('nxjorge001', 'Jorge', 90, 'Va, mañana te digo')], savedAt: now }));
    nA.files.set('nexo_groups.json', JSON.stringify({ groups: { [GID]: { id: GID, name: 'Sorpresa de Beto', members: [ID.mama], createdBy: ID.mama, createdAt: now - 9e7, lastMessageAt: now - 40 * MIN, lastMessage: 'Yo llevo el pastel', unreadCount: 0 } }, st: {} }));
    const ph = await bootPhone(browser, 'A', nA, path.join(buildDir, 'dist'), { phone: true, logs: [], seedName: 'Yo', lang: 'es' });
    const P = ph.page, cdp = ph.cdp; P.setDefaultTimeout(5000); if (process.env.LENTO) await cdp.send('Emulation.setCPUThrottlingRate', { rate: +process.env.LENTO });
    await P.waitForFunction(() => document.querySelectorAll('#main-contacts-list .ble-contact-row').length === 4, null, { timeout: 30000 });
    const espera = async (fn, ms) => { const t0 = Date.now(); for (;;) { const v = await P.evaluate(fn).catch(() => 0); if (v) return v; if (Date.now() - t0 > (ms || 5000)) return null; await sleep(40); } };
    const tq = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p[0], y: p[1] }] : [] });
    const dibuja = async (x, y, v) => { await tq('touchStart', [x + v[0][0], y + v[0][1]]); for (let i = 1; i < v.length; i++) for (let q = 1; q <= 8; q++) await tq('touchMove', [x + v[i - 1][0] + (v[i][0] - v[i - 1][0]) * q / 8, y + v[i - 1][1] + (v[i][1] - v[i - 1][1]) * q / 8]); await tq('touchEnd'); await sleep(120); };
    const centro = (s) => P.evaluate((x) => { const e = document.querySelector(x); e.scrollIntoView({ block: 'nearest' }); const b = e.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; }, s);
    const foto = async (f) => { if (shots) await P.screenshot({ path: path.join(shots, f) }); };
    const nombres = () => P.evaluate(() => Array.from(document.querySelectorAll('#main-contacts-list .ble-contact-name')).map((e) => e.textContent).join());
    const lienzo = async (v) => { const c = await centro('#nx-ocultar .oc-lienzo'); await dibuja(c[0] - 35, c[1] - 35, v); };
    const abiertos = () => P.evaluate(() => Array.from(document.querySelectorAll('#nx-solotu .ble-contact-name')).map((e) => e.textContent).join());
    const oculta = async (abre, lugar, v) => {
      await P.evaluate(abre, ID.luc); await espera(() => !!document.querySelector('#nx-ocultar')); await P.evaluate((l) => document.querySelector('#nx-ocultar [data-lugar=' + l + ']').click(), lugar);
      await lienzo(v); await lienzo(v);
    };
    await oculta(() => { Array.from(document.querySelectorAll('.ble-contact-row')).find((x) => /Lucía/.test(x.textContent)).querySelector('.ble-contact-avatar').click(); document.querySelector('.ble-contact-menu [data-action=ocultar]').click(); }, 'titulo', ZETA);
    await P.evaluate(() => document.querySelector('#nx-ocultar .oc-ok').click()); ok('se_oculta', !!(await espera(() => !document.querySelector('#nx-ocultar') && !/Lucía/.test(document.querySelector('#main-contacts-list').textContent))));
    const T = await centro('#main-title'), enChat = () => P.evaluate((x) => document.body.classList.contains('chat-view-active') && window.NEXO.app.bleInterface._activeChatDeviceId === x, ID.luc);
    const entra = async () => { await dibuja(T[0], T[1], ZETA); await espera(() => !!document.querySelector('#nx-solotu')); await P.evaluate(() => document.querySelector('#nx-solotu .ble-contact-row').click()); await espera(() => document.body.classList.contains('chat-view-active')); await sleep(500); };
    const tapa = () => P.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
    const vuelve = (min) => P.evaluate((m) => { if (m) { const d = Date.now; Date.now = () => d() + m * 60000; } delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange')); }, min || 0);
    const elige = async (tipo) => { const [fc] = await Promise.all([P.waitForEvent('filechooser'), P.evaluate((x) => document.querySelector('.attach-menu-item[data-type=' + x + ']').click(), tipo)]); return fc; };
    const FOTO = { name: 'f.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') }, DOC = { name: 'papel.txt', mimeType: 'text/plain', buffer: Buffer.from('hola') };
    const guardado = (id, re) => P.evaluate(async ([x, s]) => (await window.vaultLoadMessages(x)).some((m) => new RegExp(s).test(JSON.stringify(m))), [id, re]);
    const llega = async (id, re, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await guardado(id, re)) return true; await sleep(100); } return false; };
    // Un archivo: el selector tapa la app más que la animación de cerrar un chat
    await entra(); let fc = await elige('file'); await tapa(); await sleep(700); await vuelve(); ok('sigue_en_su_chat', await enChat());
    await fc.setFiles(DOC); ok('archivo_sale', await llega(ID.luc, 'papel[.]txt', 6000));
    // Una foto: se abre la revisión, sobre su chat
    if (!(await enChat())) await entra(); fc = await elige('gallery'); await tapa(); await sleep(700); await vuelve(); await fc.setFiles(FOTO); ok('foto_a_revisar', !!(await espera(() => !!document.querySelector('#nexo-gallery-review'))) && (await enChat()));
    // Salir de verdad con la revisión encima: fuera la revisión y el chat
    const salir = async (k, sel) => { await tapa(); await sleep(700); ok(k, await P.evaluate((x) => !document.querySelector(x) && !document.querySelector('#nx-solotu') && !document.body.classList.contains('chat-view-active'), sel)); await P.evaluate((x) => document.querySelectorAll(x).forEach((e) => e.remove()), sel); await vuelve(); await sleep(300); };
    await salir('salir_cierra_la_revision', '#nexo-gallery-review');
    await entra(); await P.evaluate((x) => window.NEXO_openChatInfo(x), ID.luc); await espera(() => !!document.querySelector('.nx-panel')); await salir('salir_cierra_la_ficha', '.nx-panel');
    await entra(); await P.evaluate((f) => window.__nexoOpenMedia(f, 'image', true), 'data:image/png;base64,' + FOTO.buffer.toString('base64')); await espera(() => !!document.querySelector('#fullscreen-media-overlay')); await salir('salir_cierra_la_foto', '#fullscreen-media-overlay');
    // La cámara del teléfono, igual que el selector
    await P.evaluate((b) => { window.Capacitor.Plugins.Camera = { getPhoto: () => new Promise((si) => { window.__foto = () => si({ base64String: b }); }) }; }, FOTO.buffer.toString('base64'));
    await entra(); await P.evaluate(() => document.querySelector('.attach-menu-item[data-type=camera]').click()); await espera(() => !!window.__foto); await tapa(); await sleep(700); await vuelve(); await P.evaluate(() => window.__foto());
    ok('camara_a_revisar', !!(await espera(() => !!document.querySelector('#nexo-gallery-review'))) && (await enChat())); await salir('salir_tras_la_camara', '#nexo-gallery-review');
    // Se tarda demasiado (10 min): se cierra, y lo elegido no va a otro chat
    await entra(); fc = await elige('file'); await tapa(); await sleep(700); await vuelve(10); await sleep(700); ok('tarde_se_cierra', !(await enChat()));
    await P.evaluate((x) => window.bleInterface.openChat(x), ID.mama); await espera(() => document.body.classList.contains('chat-view-active')); await sleep(500); await fc.setFiles(Object.assign({}, DOC, { name: 'secreto.txt' }));
    ok('no_va_a_otro', !(await llega(ID.mama, 'secreto[.]txt', 2500)));
    // Lo mismo con la galería: elegida tarde, sobre la lista, y después se abre otro chat y se toca «Enviar»
    const aMama = async () => { await P.evaluate((x) => window.bleInterface.openChat(x), ID.mama); await espera(() => document.body.classList.contains('chat-view-active')); await sleep(500); };
    const enviar = async () => { await P.evaluate(() => { const b = document.querySelector('#nexo-grev-send'); if (b) b.click(); }); };
    const aLista = async () => { await P.evaluate(() => { const r = document.querySelector('#nexo-gallery-review'); if (r) r.remove(); }); if (await P.evaluate(() => document.body.classList.contains('chat-view-active'))) await P.evaluate(() => document.querySelector('#chat-back-btn, #back-btn, .chat-back-btn').click()); await espera(() => !document.body.classList.contains('chat-view-active')); await sleep(600); };
    // Mamá está en el grupo: la app le pide sola el estado del grupo y guarda en su chat esa copia oculta, que no es un mensaje. Se cuenta lo que se ve
    const nMama = () => P.evaluate(async (x) => (await window.vaultLoadMessages(x)).filter((m) => !m.hidden).length, ID.mama), nada = async (k, n) => { await sleep(2500); const h = await nMama(); ok(k, h === n, h === n ? undefined : { antes: n, ahora: h, ultimos: await P.evaluate(async (x) => (await window.vaultLoadMessages(x)).slice(-3).map((m) => [m.msgId, m.type, String(m.content).slice(0, 60), m.status]), ID.mama) }); };
    await aLista(); await entra(); fc = await elige('gallery'); await tapa(); await sleep(700); await vuelve(10); await sleep(700); await fc.setFiles(FOTO); await sleep(1500);
    let n0 = await nMama(); await aMama(); await enviar(); await nada('galeria_tarde_no_va_a_otro', n0);
    // Archivo grande con el enlace rehaciéndose: se espera hasta 4 s, y en ese rato se abre otro chat
    await aLista(); await entra(); await P.evaluate(() => { const b = window.bleInterface.bigFiles; b._r0 = b.route; b.route = () => 'lan'; window.NEXO_FILE_REVIEW = true; }); fc = await elige('file');
    await P.evaluate(() => { window.bleInterface.bigFiles.route = () => null; }); await fc.setFiles({ name: 'grande.bin', mimeType: 'application/octet-stream', buffer: Buffer.alloc(6 * 1048576, 7) }); await sleep(300);
    n0 = await nMama(); await aLista(); await aMama(); /* a propósito, el pedido oculto en ese rato */ await P.evaluate(([g, x]) => { const G = window.bleInterface.groups; G._syncAt = new Map(); G._askState(g, x); }, [GID, ID.mama]); await sleep(4500); ok('grande_no_se_revisa_en_otro', !(await P.evaluate(() => !!document.querySelector('#nexo-gallery-review')))); await enviar(); await nada('grande_no_va_a_otro', n0);
    await P.evaluate(() => { const b = window.bleInterface.bigFiles; b.route = b._r0; window.NEXO_FILE_REVIEW = false; });
    // La cámara de Nexbeat (de reserva): la foto por revisar es del chat donde se hizo
    await aLista(); await entra(); await P.evaluate((b) => window.NEXO_cameraReview({ type: 'photo', b64: b, w: 1, h: 1 }), FOTO.buffer.toString('base64')); await sleep(300);
    n0 = await nMama(); await aMama(); await P.evaluate(() => document.querySelector('#cam-review-send').click()); await nada('camara_propia_no_va_a_otro', n0);
    // Con la revisión de un oculto encima de otro chat, salir de la app también la cierra
    await aLista(); await entra(); fc = await elige('gallery'); await tapa(); await sleep(700); await vuelve(); await fc.setFiles(FOTO); await espera(() => !!document.querySelector('#nexo-gallery-review')); await aMama(); await tapa(); await sleep(700);
    ok('salir_cierra_la_revision_sobre_otro', !(await P.evaluate(() => !!document.querySelector('#nexo-gallery-review')))); await vuelve();
  } catch (e) { fallos.push('error: ' + String(e && e.message || e).slice(0, 250)); }
  await browser.close();
  console.log('OCULTOSAFUERA ' + JSON.stringify({ ok: !fallos.length, n: Object.keys(r).length, fallos })); process.exit(fallos.length ? 1 : 0);
})();
