// D-17 (dueño 22-12 y 25-12): cuánta gente con Nexbeat hay cerca. Ana, Beto (su contacto), Carla y Dora (desconocidas), sin internet.
//  K1 sin nadie cerca no hay línea; con Beto dice 1; al ver a Carla y Dora, 3
//  K2 tocar la línea abre en UN toque el mismo panel que el «+», sin hoja en medio
//  K3 no queda nada de la hoja «Cerca de ti» ni de los saludos, y el «+» va sin número
//  K5 «Los teléfonos que encuentre aparecerán aquí» solo sale con la lista del panel vacía (coordinación 25-12)
//  K6 (F-272, dueño 29-12) al volver de un chat, la línea ya está puesta cuando se ve la lista: las filas no bajan de golpe a media vuelta
//  K7 (F-272) «Actualizando el chat…» (el gesto de verdad) no tapa el nombre del contacto
//  K4 se van todos: al rato la línea se quita
// Uso: node tests/sim/zona.js cercanos.js (CERCANOS_FOTOS=<carpeta> guarda capturas)
'use strict';
const path = require('path'), fs = require('fs');
const { PW, bootPhone } = require('./pw_harness');
const { Radio, NativePhone } = require('./native_mock');
const dist = path.resolve(process.argv[2], 'dist'), fotos = process.env.CERCANOS_FOTOS; // carpeta de capturas
if (fotos) fs.mkdirSync(fotos, { recursive: true });
const sleep = (ms) => new Promise((s) => setTimeout(s, ms));
const espera = async (f, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await f()) return true; await sleep(150); } return false; };
const base = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [5, 5], ioDelay: 10, asymmetric: true, noTor: true, wifi: null };
const out = (r, c) => { console.log('CERCANOS ' + JSON.stringify(r)); process.exit(c); };
(async () => {
  const r = { prueba: 'cercanos' }, mal = [], ok = (k, v, info) => { r[k] = v ? true : (info === undefined ? false : info); if (!v) mal.push(k); };
  const browser = await PW.chromium.launch(), radio = new Radio(), logs = [];
  const nat = {}, P = {}, id = {}, nombre = { A: 'Ana', B: 'Beto', C: 'Carla', D: 'Dora' };
  ['A', 'B', 'C', 'D'].forEach((k, i) => { nat[k] = new NativePhone(k, `A${i}:A${i}:A${i}:A${i}:A${i}:0${i + 1}`, Object.assign({}, base, { nearAutoAccept: k === 'B' || k === 'A' })); radio.add(nat[k]); nat[k].load(); });
  ['C', 'D'].forEach((k) => nat[k].setOffline(true));
  await Promise.all(Object.keys(nat).map(async (k) => {
    P[k] = (await bootPhone(browser, k, nat[k], dist, { phone: true, logs, seedName: nombre[k], lang: process.env.CERCA_LANG && k === 'A' ? process.env.CERCA_LANG : 'es' })).page;
    await P[k].waitForFunction(() => !!(window.NEXO && window.NEXO.initialized && window.bleInterface && window.bleInterface.localNexoId), null, { timeout: 30000 });
    id[k] = await P[k].evaluate(() => window.bleInterface.localNexoId.toLowerCase());
  }));
  const A = P.A, foto = async (n) => { if (fotos) { await sleep(500); await A.screenshot({ path: path.join(fotos, n + '.png') }); } };
  const pastilla = () => A.evaluate(() => (document.getElementById('nx-cerca') || {}).textContent || '');
  const nums = async () => ((await pastilla()).match(/\d+/) || ['0'])[0];
  const panel = (p, on) => p.evaluate((v) => { const b = window.bleInterface, e = document.getElementById('ble-panel').classList.contains('active'); if (e !== v) b.togglePanel(); }, on);
  const ve = (k) => A.evaluate((n) => { const b = window.bleInterface; if (!b.isScanning) b.toggleScan(); return b.foundDevices.has(n); }, id[k]);
  const esContacto = (p, x) => p.evaluate((n) => (window.vaultLoadContacts() || []).some((c) => String(c.nexoId || c.deviceUUID).toLowerCase() === n), x);
  // K1
  const nadie = await pastilla();
  const lista = () => A.evaluate(() => { const v = (x) => !!x && x.getClientRects().length > 0; return { pista: v(document.querySelector('#ble-panel .ble-empty')), filas: Array.from(document.querySelectorAll('#ble-new-device > div')).filter(v).length }; });
  await panel(A, true); const vacia = await lista();
  await panel(P.B, true); await espera(() => ve('B'), 20000);
  await A.evaluate((n) => window.bleInterface._addNewDevice(n), id.B);
  await espera(async () => (await esContacto(A, id.B)) && (await esContacto(P.B, id.A)), 25000);
  await panel(A, false); await panel(P.B, false);
  const uno = await espera(async () => (await nums()) === '1', 15000); await foto('1_uno');
  ['C', 'D'].forEach((k) => nat[k].setOffline(false)); await panel(P.C, true); await panel(P.D, true); await panel(A, true);
  await espera(async () => (await ve('C')) && (await ve('D')), 30000); await panel(A, false);
  const tres = await espera(async () => (await nums()) === '3', 15000); await foto('2_tres');
  ok('K1_cuenta', !nadie && uno && tres, { nadie, uno, tres, ahora: await pastilla() });
  // K2: un toque en la línea = un toque en «+»: el mismo panel, sin nada en medio
  await espera(() => A.evaluate(() => !window.bleInterface.isScanning), 20000);
  const vista = () => A.evaluate(() => { const e = document.getElementById('ble-panel'), v = (x) => !!x && x.getClientRects().length > 0; return { panel: e.classList.contains('active'), capa: document.getElementById('ble-overlay') ? document.getElementById('ble-overlay').classList.contains('active') : null, buscando: !!window.bleInterface.isScanning, hojas: Array.from(document.querySelectorAll('.nx-chat-sheet')).filter(v).length }; });
  const antes = await vista();
  await A.locator('#nx-cerca').click(); const enUno = await vista();
  await espera(async () => (await vista()).buscando, 5000); const linea = await vista(); await espera(async () => (await lista()).filas >= 2, 20000); const llena = await lista(); await foto('3_panel');
  await panel(A, false); await espera(() => A.evaluate(() => !window.bleInterface.isScanning), 20000);
  await A.locator('#ble-fab-btn').click(); await espera(async () => (await vista()).buscando, 5000); const mas = await vista(); await panel(A, false);
  ok('K2_un_toque', !antes.panel && enUno.panel && enUno.hojas === 0 && linea.buscando && JSON.stringify(linea) === JSON.stringify(mas), { antes, enUno, linea, mas });
  ok('K5_pista', vacia.pista && vacia.filas === 0 && llena.filas >= 2 && !llena.pista, { vacia, llena });
  // K3
  const resto = await A.evaluate(() => ({ hoja: !!document.getElementById('nx-cerca-hoja'), saludo: typeof window.NEXO_saludoLlega, numero: !!document.querySelector('#ble-fab-btn .ble-fab-badge'), mas: !!document.querySelector('#ble-fab-btn svg') }));
  ok('K3_sin_hoja_ni_saludos', !resto.hoja && resto.saludo === 'undefined' && !resto.numero && resto.mas, resto);
  // K7 y K6
  await A.evaluate(() => { const b = window.bleInterface; window.__br = b._bleReadyFor; b._bleReadyFor = () => null; window.NEXO_CERCA_MS = 1; }); await espera(async () => (await pastilla()) === '', 20000);
  await A.locator('.ble-contact-row', { hasText: 'Beto' }).locator('.ble-contact-name').click(); await A.waitForFunction(() => document.body.classList.contains('chat-view-active'), null, { timeout: 8000 }); await sleep(900);
  const k7 = await A.evaluate(async () => {
    const mc = document.getElementById('messages-container'), x = innerWidth / 2, toque = (n, y) => { const o = new Touch({ identifier: 1, target: mc, clientX: x, clientY: y }); mc.dispatchEvent(new TouchEvent(n, { bubbles: true, cancelable: true, touches: n === 'touchend' ? [] : [o], changedTouches: [o] })); };
    mc.scrollTop = mc.scrollHeight; toque('touchstart', innerHeight * 0.8); for (let y = 0.75; y >= 0.35; y -= 0.05) toque('touchmove', innerHeight * y); toque('touchend', innerHeight * 0.35); await new Promise((f) => setTimeout(f, 400));
    const e = Array.from(document.body.children).find((q) => /Actualizando/.test(q.textContent) && getComputedStyle(q).position === 'fixed'), n = document.getElementById('chat-contact-name').getBoundingClientRect(), b = e && e.getBoundingClientRect();
    return { sale: !!b && b.height > 0, tapa: !!b && b.top < n.bottom && b.bottom > n.top && b.left < n.right && b.right > n.left, aviso: b && [b.top, b.bottom], nombre: [n.top, n.bottom] };
  }); await foto('4_aviso');
  ok('K7_el_nombre_se_ve', k7.sale && !k7.tapa, k7);
  const antes6 = await pastilla() === '';
  const k6 = await A.evaluate(async () => {
    delete window.NEXO_CERCA_MS; window.bleInterface._bleReadyFor = window.__br; const ys = []; document.getElementById('chat-back-btn').click();
    const t0 = performance.now(); while (performance.now() - t0 < 1200) { await new Promise(requestAnimationFrame); const f = document.querySelector('#main-contacts-list .ble-contact-row'); if (f && f.getClientRects().length) ys.push(Math.round(f.getBoundingClientRect().top)); }
    return { ys: ys.filter((y, i) => y !== ys[i - 1]), linea: (document.getElementById('nx-cerca') || {}).textContent || '' };
  });
  ok('K6_vuelve_sin_salto', antes6 && !!k6.linea && k6.ys.length === 1, Object.assign({ sin_linea: antes6 }, k6));
  // K4
  const tres4 = await espera(async () => (await nums()) === '3', 15000);
  await A.evaluate(() => { window.NEXO_CERCA_MS = 20000; }); // la ventana de verdad son 6 min
  ['B', 'C', 'D'].forEach((k) => nat[k].setOffline(true)); const cero = await espera(async () => (await pastilla()) === '', 90000);
  ok('K4_se_van', tres4 && cero, { tres4, cero, ahora: await pastilla() });
  r.resultado = mal.length ? 'FALLO' : 'OK'; r.mal = mal;
  fs.writeFileSync(path.join(__dirname, 'last_logs_cercanos.txt'), logs.join('\n'));
  out(r, mal.length ? 1 : 0);
})().catch((e) => out({ resultado: 'FALLO', error: String((e && e.stack) || e).slice(0, 500) }, 1));
