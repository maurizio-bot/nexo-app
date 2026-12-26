// D-11, parte 1d: ocultar un chat desde su menú (se elige dónde, y el dibujo dos veces), abrirlo con el dedo en ese sitio, y que se cierre solo.
//  Un dibujo malo o en otro sitio no cambia nada en pantalla; al salir de la app se cierra la lista y también el chat abierto.
// Chromium real a 360 px con toques de verdad. Uso: node ocultosdibujo.js <dir_build>   (OCULTOS_SHOTS=<carpeta>: capturas)
'use strict';
const path = require('path');
if (!process.env.SHOTS_VIEWPORT) process.env.SHOTS_VIEWPORT = '360x740';
const { PW, bootPhone, sleep } = require('./pw_harness');
const { Radio, NativePhone } = require('./native_mock');
const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip')), shots = process.env.OCULTOS_SHOTS || '';
const now = Date.now(), MIN = 60000, r = {}, fallos = [], ID = { mama: 'nxmama0001', luc: 'nxlucia001' }, GID = 'grsorpre01';
const contacto = (id, name, m, txt, un) => ({ nexoId: id, deviceUUID: id, name, addedAt: now - 9e8, lastSeen: 0, online: false, unreadCount: un || 0, lastMessage: txt, lastMessageAt: now - m * MIN });
const ZETA = [[0, 0], [70, 0], [0, 70], [70, 70]], CUADRO = [[0, 0], [70, 0], [70, 70], [0, 70], [0, 5]];
const ok = (k, v, info) => { r[k] = v === true; if (v !== true) fallos.push(k + (info === undefined ? '' : ': ' + JSON.stringify(info).slice(0, 160))); };
(async () => {
  const browser = await PW.chromium.launch();
  try {
    const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', { readsContentFallback: true, retain: ['onPayloadReceived'], pace: [5, 5], ioDelay: 5, noTor: true });
    const radio = new Radio(); radio.add(nA); nA.load();
    nA.files.set('nexo_vault_contacts.json', JSON.stringify({ contacts: [contacto(ID.mama, 'Mamá', 3, '¿Ya comiste?'), contacto(ID.luc, 'Lucía', 5, 'Nos vemos a las 8', 1), contacto('nxjorge001', 'Jorge', 90, 'Va, mañana te digo')], savedAt: now }));
    nA.files.set('nexo_groups.json', JSON.stringify({ groups: { [GID]: { id: GID, name: 'Sorpresa de Beto', members: [ID.mama], createdBy: ID.mama, createdAt: now - 9e7, lastMessageAt: now - 40 * MIN, lastMessage: 'Yo llevo el pastel', unreadCount: 0 } }, st: {} }));
    const ph = await bootPhone(browser, 'A', nA, path.join(buildDir, 'dist'), { phone: true, logs: [], seedName: 'Yo', lang: 'es' });
    const P = ph.page, cdp = ph.cdp; P.setDefaultTimeout(5000);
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
    // Ocultar a Lucía desde el menú de su foto
    await oculta(() => { Array.from(document.querySelectorAll('.ble-contact-row')).find((x) => /Lucía/.test(x.textContent)).querySelector('.ble-contact-avatar').click(); document.querySelector('.ble-contact-menu [data-action=ocultar]').click(); }, 'titulo', CUADRO);
    await foto('1.png'); await lienzo(ZETA); ok('otro_dibujo_empieza_de_nuevo', await P.evaluate(() => document.querySelector('#nx-ocultar .oc-ok').disabled));
    await lienzo(CUADRO); ok('distintos_no_valen', await P.evaluate(() => document.querySelector('#nx-ocultar .oc-ok').disabled));
    await lienzo(ZETA); await lienzo(ZETA); await P.evaluate(() => document.querySelector('#nx-ocultar .oc-ok').click());
    ok('se_oculta', !!(await espera(() => !document.querySelector('#nx-ocultar') && !/Lucía/.test(document.querySelector('#main-contacts-list').textContent))), await nombres());
    // El grupo, con el mismo dibujo en el mismo sitio: va con ella
    await oculta((x) => { window.NEXO_openGroupMenu('grsorpre01'); document.querySelector('#nexo-group-menu .gm-ocultar').click(); }, 'titulo', ZETA); await P.evaluate(() => document.querySelector('#nx-ocultar .oc-ok').click()); await espera(() => !document.querySelector('#nx-ocultar'));
    await sleep(300); ok('lista_de_siempre', (await nombres()) === 'Mamá,Jorge', await nombres()); await foto('2.png');
    const T = await centro('#main-title'), F = await centro('#nexo-profile-btn'), capas = () => P.evaluate(() => Array.from(document.body.children).filter((e) => !/^(nexo-est-hint|nx-pista)$/.test(e.id) && e.getBoundingClientRect().height > 0).map((e) => e.id || e.className).join()), antes = await capas();
    await dibuja(T[0], T[1], CUADRO); await dibuja(F[0], F[1], ZETA); await sleep(1500);
    ok('malo_no_dice_nada', (await P.evaluate(() => !document.querySelector('#nx-solotu, #nexo-profile-sheet, #nexo-toast.show'))) && (await capas()) === antes, [antes, await capas()]);
    await dibuja(T[0], T[1], ZETA); await espera(() => !!document.querySelector('#nx-solotu')); ok('se_abren', (await abiertos()) === 'Lucía,Sorpresa de Beto', await abiertos()); await sleep(200); await foto('3.png');
    // Entrar al chat y volver deja en «Solo tú»; atrás la cierra
    await P.evaluate(() => document.querySelector('#nx-solotu .ble-contact-row').click()); ok('entra_al_chat', !!(await espera(() => document.body.classList.contains('chat-view-active') && getComputedStyle(document.querySelector('#nx-solotu')).display === 'none')));
    await P.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
    ok('al_salir_se_cierra_todo', !!(await espera(() => !document.querySelector('#nx-solotu') && !document.body.classList.contains('chat-view-active')))); await P.evaluate(() => { delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange')); }); await sleep(600);
    // El fondo de la lista: cambiar el dibujo y abrir desde ahí
    await dibuja(T[0], T[1], ZETA); await espera(() => !!document.querySelector('#nx-solotu')); await P.evaluate(() => document.querySelector('.oc-cambia').click()); await P.evaluate(() => document.querySelector('#nx-ocultar [data-lugar=fondo]').click());
    await lienzo(CUADRO); await lienzo(CUADRO); await P.evaluate(() => document.querySelector('#nx-ocultar .oc-ok').click()); await espera(() => !document.querySelector('#nx-ocultar')); await P.evaluate(() => document.querySelector('#nx-solotu .oc-cerrar').click());
    await dibuja(120, 480, CUADRO); ok('desde_el_fondo', !!(await espera(() => !!document.querySelector('#nx-solotu'))));
    await P.evaluate(() => document.querySelectorAll('#nx-solotu .oc-mostrar')[0].click()); ok('vuelve_a_la_lista', !!(await espera(() => /Lucía/.test(document.querySelector('#main-contacts-list').textContent))));
    // Queda el grupo oculto: al recuperar la cuenta con Fénix vuelve a la vista (la única salida de un dibujo olvidado), también tras reabrir
    ok('sigue_oculto_el_grupo', !/Sorpresa/.test(await nombres())); await P.evaluate(() => window.dispatchEvent(new CustomEvent('nexo:fenix:restored', { detail: { nexoId: 'NXYO', contacts: 1 } })));
    ok('fenix_los_devuelve', !!(await espera(() => /Sorpresa/.test(document.querySelector('#main-contacts-list').textContent)))); await sleep(200); ok('fenix_guardado', JSON.parse(nA.files.get('nexo_ocultos.json')).g.length === 0);
  } catch (e) { fallos.push('error: ' + String(e && e.message || e).slice(0, 250)); }
  await browser.close();
  console.log('OCULTOSDIBUJO ' + JSON.stringify({ ok: !fallos.length, n: Object.keys(r).length, fallos })); process.exit(fallos.length ? 1 : 0);
})();
