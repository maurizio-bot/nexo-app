// F-103 (dueño 23-12): lo que solo salía con gestos, también a la vista, sin flechas ni botones en la cabecera (los quitó él). Ana y Beto, por Bluetooth.
//  A1 sin estados nuevos no hay línea; Beto sube dos: «2 estados nuevos» encima de la lista
//  A2 tocarla abre la pantalla Estados; vistos los dos, la línea se quita
//  A3 entra deslizándose de derecha a izquierda, por posiciones intermedias; con «menos movimiento», sin animar
//  B1 al abrir un chat, «Ver opciones» debajo del nombre; se quita sola y vuelve lo de siempre
//  B2 tocar el nombre abre las opciones, y desde entonces la pista no vuelve a salir
// Uso: node tests/sim/zona.js accesos.js (ACCESOS_FOTOS=<carpeta> guarda capturas)
'use strict';
const path = require('path'), fs = require('fs');
const { PW, bootPhone, sleep } = require('./pw_harness');
const { Radio, NativePhone } = require('./native_mock');
const dist = path.resolve(process.argv[2], 'dist'), fotos = process.env.ACCESOS_FOTOS;
if (fotos) fs.mkdirSync(fotos, { recursive: true });
const espera = async (f, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await f()) return true; await sleep(100); } return false; };
const logs = [], out = (r, c) => { console.log('ACCESOS ' + JSON.stringify(r)); fs.writeFileSync(path.join(__dirname, 'last_logs_accesos.txt'), logs.join('\n')); process.exit(c); };
(async () => {
  const r = { prueba: 'accesos' }, mal = [], ok = (k, v, info) => { r[k] = v ? true : (info === undefined ? false : info); if (!v) mal.push(k); };
  const browser = await PW.chromium.launch(), radio = new Radio(), o = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [5, 5], ioDelay: 10, asymmetric: true, noTor: true, nearAutoAccept: true };
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', o), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', o);
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const phA = await bootPhone(browser, 'A', nA, dist, { phone: true, logs, seedName: 'Ana', lang: 'es' }), A = phA.page, B = (await bootPhone(browser, 'B', nB, dist, { phone: true, logs, seedName: 'Beto', lang: 'es' })).page;
  await A.setViewportSize({ width: 360, height: 740 });
  const id = async (p) => { await p.waitForFunction(() => !!(window.NEXO && window.NEXO.initialized && window.bleInterface && window.bleInterface.localNexoId), null, { timeout: 30000 }); return p.evaluate(() => window.bleInterface.localNexoId.toLowerCase()); };
  const idA = await id(A), idB = await id(B), foto = async (n) => { if (fotos) await A.screenshot({ path: path.join(fotos, 'tam_' + n + '.png') }); };
  const tiene = (p, x) => p.evaluate((n) => (window.vaultLoadContacts() || []).some((c) => String(c.nexoId || c.deviceUUID).toLowerCase() === n), x);
  await A.evaluate(() => window.bleInterface.togglePanel()); await B.evaluate(() => window.bleInterface.togglePanel());
  await espera(() => A.evaluate((n) => { const b = window.bleInterface; if (!b.isScanning) b.toggleScan(); return b.foundDevices.has(n); }, idB), 20000);
  await A.evaluate((n) => window.bleInterface._addNewDevice(n), idB);
  const son = await espera(async () => (await tiene(A, idB)) && (await tiene(B, idA)), 25000);
  for (const p of [A, B]) await p.evaluate(() => { if (document.getElementById('ble-panel').classList.contains('active')) window.bleInterface.togglePanel(); });
  // A1
  const linea = () => A.evaluate(() => { const e = document.getElementById('nx-est-linea'); return e && e.getClientRects().length ? e.textContent : ''; });
  await espera(() => A.evaluate(() => !!document.querySelector('#main-contacts-list .ble-contact-row')), 10000);
  const nada = await linea();
  await B.evaluate(() => { window.NEXO_addMyStatus('hola desde Beto'); }); const uno = await espera(async () => (await linea()) === '1 estado nuevo', 20000);
  await B.evaluate(() => { window.NEXO_addMyStatus('otro más'); }); const dos = await espera(async () => (await linea()) === '2 estados nuevos', 20000);
  await A.waitForFunction(() => !Array.from(document.body.children).some((e) => getComputedStyle(e).position === 'fixed' && /solicitud|agregad/i.test(e.textContent) && e.getBoundingClientRect().height < 200), null, { timeout: 12000 }).catch(() => {});
  await A.touchscreen.tap(150, 28); await espera(() => A.evaluate(() => !document.getElementById('nexo-est-hint') && !document.getElementById('nexo-est-edge')), 5000);
  const cerca = await espera(() => A.evaluate(() => !!document.getElementById('nx-cerca')), 10000);
  const orden = await A.evaluate(() => { const e = document.getElementById('nx-est-linea'), c = document.getElementById('nx-cerca'); return !!e && !!c && e.nextElementSibling === c; });
  await foto('lista'); ok('A1_linea', son && !nada && uno && dos && cerca && orden, { son, nada, uno, dos, cerca, orden, ahora: await linea() });
  // A2
  const caja = dos ? await A.locator('#nx-est-linea').boundingBox() : { height: 0 };
  // el camino: la pantalla entra desde la derecha pasando por en medio, sin saltos ni vueltas
  const mira = () => A.evaluate(() => { window.__pos = []; const f = () => { const s = document.getElementById('estados-screen'); if (s && document.body.classList.contains('nx-est-on')) window.__pos.push(Math.round(s.getBoundingClientRect().left)); if (window.__pos.length < 400) requestAnimationFrame(f); }; f(); });
  await mira(); if (dos) await A.locator('#nx-est-linea').click();
  const abre = await espera(() => A.evaluate(() => document.body.classList.contains('nx-est-on')), 3000);
  await espera(() => A.evaluate(() => window.__pos.length > 2 && window.__pos[window.__pos.length - 1] === 0), 5000);
  const pos = await A.evaluate(() => window.__pos), medio = [...new Set(pos.filter((x) => x > 5 && x < 355))];
  ok('A3_se_desliza', medio.length >= 5 && pos.every((x, i) => !i || x <= pos[i - 1]) && pos[pos.length - 1] === 0, medio.slice(0, 12));
  // se ven los dos como una persona: el primero ya está en pantalla; deslizar, el siguiente; y atrás
  await sleep(900); const toca = (type, x) => phA.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: 420 }] });
  await toca('touchStart', 280); for (let x = 265; x >= 70; x -= 15) { await sleep(16); await toca('touchMove', x); } await toca('touchEnd'); await sleep(900);
  await foto('estados'); await A.evaluate(() => window.__nexoEstadosBack());
  await espera(() => A.evaluate(() => !document.body.classList.contains('nx-est-on') && document.getElementById('app').getBoundingClientRect().left === 0 && !document.querySelector('.nx-est-anim')), 5000);
  const fuera = await espera(async () => (await linea()) === '', 5000);
  ok('A2_abre_y_se_quita', dos && caja.height >= 44 && abre && fuera, { alto: caja.height, abre, fuera });
  // B1 y B2
  const pista = () => A.evaluate(() => { const i = document.getElementById('chat-contact-info'), c = getComputedStyle(i, '::after').content; return i.classList.contains('nx-pista-op') ? c : ''; });
  const sub = () => A.evaluate(() => { const e = document.getElementById('chat-contact-subtitle'); return e.getClientRects().length > 0; });
  const entra = async () => { await A.evaluate(() => document.querySelector('#main-contacts-list .ble-contact-row').click()); return espera(() => A.evaluate(() => document.body.classList.contains('chat-view-active')), 5000); };
  const sale = async () => { await A.evaluate(() => window.__nexoHandleBack()); await espera(() => A.evaluate(() => !document.body.classList.contains('chat-view-active') && document.getElementById('app').classList.contains('hidden')), 5000); };
  await entra(); const p1 = await pista(), tapa = !(await sub()); await foto('chat');
  const seVa = await espera(async () => (await pista()) === '' && (await sub()), 10000);
  await sale(); await entra(); const p2 = await pista(); // sin haberla usado, vuelve
  ok('B1_pista', /Ver opciones/.test(p1) && tapa && seVa && /Ver opciones/.test(p2), { p1, tapa, seVa, p2 });
  await A.locator('#chat-contact-info').click(); const hoja = await espera(() => A.evaluate(() => !!document.getElementById('nexo-chat-info')), 3000), luego = await pista();
  await A.evaluate(() => { const h = window.__nexoHandleBack; if (h) h(); }); await sleep(400); await sale(); await entra(); const p3 = await pista();
  ok('B2_una_vez', hoja && luego === '' && p3 === '', { hoja, luego, p3 });
  await sale(); await A.emulateMedia({ reducedMotion: 'reduce' }); await B.evaluate(() => { window.NEXO_addMyStatus('y uno más'); }); const otra = await espera(async () => (await linea()) === '1 estado nuevo', 20000);
  await mira(); if (otra) await A.locator('#nx-est-linea').click(); await espera(() => A.evaluate(() => window.__pos.length > 5 && window.__pos[window.__pos.length - 1] === 0), 5000);
  const quieto = await A.evaluate(() => [...new Set(window.__pos.filter((x) => x > 5 && x < 355))]); ok('A3_menos_movimiento', otra && quieto.length === 0, { otra, quieto });
  r.resultado = mal.length ? 'FALLO' : 'OK'; r.mal = mal; out(r, mal.length ? 1 : 0);
})().catch((e) => out({ resultado: 'FALLO', error: String((e && e.stack) || e).slice(0, 500) }, 1));
