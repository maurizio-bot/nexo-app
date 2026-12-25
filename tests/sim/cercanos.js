// D-17 (dueño 22-12): cuánta gente con Nexbeat hay cerca y saludo opcional. Ana, Beto (su contacto), Carla y Dora (desconocidas), sin internet.
//  K1 sin nadie cerca no hay pastilla; con Beto dice 1; al ver a Carla y Dora, 3
//  K2 la hoja: Beto con su nombre; de las desconocidas solo cuántas, sin nombre, ID ni foto; los saludos vienen apagados y abrirla no escanea
//  K3 encendido solo en Ana: «Saludar» no enseña nada a Beto y se queda en «Enviado»
//  K4 encendido en los dos: a Beto le sale el saludo una vez, y Ana lo ve «Saludado»; en el chat no queda nada
//  K5 un saludo de quien no es contacto no se enseña
//  K7 con la app oculta el saludo espera y sale al volver
//  K6 «atrás» cierra la hoja y no la app; «Agregar» abre el panel de siempre; se van todos: al rato la pastilla se quita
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
  const boton = (n) => A.evaluate((x) => { const f = Array.from(document.querySelectorAll('.nx-cerca-fila')).find((y) => y.querySelector('.nx-cerca-nom').textContent === x), b = f && f.querySelector('button'); return b ? { t: b.textContent, off: b.disabled } : null; }, n);
  const toca = (n) => A.evaluate((x) => { const f = Array.from(document.querySelectorAll('.nx-cerca-fila')).find((y) => y.querySelector('.nx-cerca-nom').textContent === x), b = f && f.querySelector('button'); if (b) b.click(); }, n);
  const abre = () => A.evaluate(() => document.getElementById('nx-cerca').click());
  const saludos = () => P.B.evaluate(() => window.__saludos.length);
  await P.B.evaluate(() => { window.__saludos = []; new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => { if (/te saluda/.test(n.textContent || '')) window.__saludos.push(n.textContent); }))).observe(document.body, { childList: true, subtree: true }); });
  // K1
  const nadie = await pastilla();
  await panel(P.B, true); await panel(A, true); await espera(() => ve('B'), 20000);
  await A.evaluate((n) => window.bleInterface._addNewDevice(n), id.B);
  await espera(async () => (await esContacto(A, id.B)) && (await esContacto(P.B, id.A)), 25000);
  await panel(A, false); await panel(P.B, false);
  const uno = await espera(async () => (await nums()) === '1', 15000); await foto('1_uno');
  ['C', 'D'].forEach((k) => nat[k].setOffline(false)); await panel(P.C, true); await panel(P.D, true); await panel(A, true);
  await espera(async () => (await ve('C')) && (await ve('D')), 30000); await panel(A, false);
  const tres = await espera(async () => (await nums()) === '3', 15000); await foto('2_tres');
  ok('K1_cuenta', !nadie && uno && tres, { nadie, uno, tres, ahora: await pastilla() });
  // K2
  await espera(() => A.evaluate(() => !window.bleInterface.isScanning), 20000);
  await abre(); await foto('3_hoja');
  const h = await A.evaluate(() => { const o = document.getElementById('nx-cerca-hoja'); return { txt: o.querySelector('.nx-cerca-lista').textContent, html: o.innerHTML, fotos: o.querySelectorAll('.nx-person-av').length, casilla: o.querySelector('input').checked, escanea: !!window.bleInterface.isScanning }; });
  const fuga = [nombre.C, nombre.D, id.C, id.D].filter((x) => h.html.toLowerCase().includes(x.toLowerCase())); delete h.html;
  ok('K2_hoja', /Beto/.test(h.txt) && !/Saludar/.test(h.txt) && /Sin agregar: 2/.test(h.txt) && h.fotos === 1 && !fuga.length && h.casilla === false && !h.escanea, { h, fuga });
  // K3
  await A.evaluate(() => document.querySelector('.nx-cerca-hola input').click()); await foto('4_encendido');
  const b0 = await boton('Beto'); await toca('Beto'); const b3 = await boton('Beto'); await sleep(5000); const b3b = await boton('Beto'), n3 = await saludos();
  ok('K3_solo_uno', b0 && /Saludar/.test(b0.t) && b3 && b3.off && b3b.t === 'Enviado' && n3 === 0, { b0, b3, b3b, n3 });
  // K4: Beto lo enciende y saluda él, con Ana ya encendida; luego llega a Ana y queda confirmado
  const PB = P.B, abreB = await espera(() => PB.evaluate(() => { const p = document.getElementById('nx-cerca'); if (p) p.click(); return !!document.getElementById('nx-cerca-hoja'); }), 15000);
  await A.evaluate(() => { window.__saludos = []; new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => { if (/te saluda/.test(n.textContent || '')) window.__saludos.push(n.textContent); }))).observe(document.body, { childList: true, subtree: true }); });
  const mio = () => PB.evaluate(() => { const b = document.querySelector('.nx-cerca-fila:not(.nx-cerca-otros) button'); return b ? b.textContent : ''; });
  await PB.evaluate(() => { document.querySelector('.nx-cerca-hola input').click(); document.querySelector('.nx-cerca-fila:not(.nx-cerca-otros) button').click(); });
  const llega = await espera(() => A.evaluate(() => window.__saludos.length > 0), 15000); await foto('5_te_saluda');
  const conf = await espera(async () => (await mio()) === 'Saludado', 15000);
  await PB.evaluate(() => document.querySelector('.nx-cerca-fila:not(.nx-cerca-otros) button').click()); await sleep(2000);
  const k4 = { abreB, llega, conf, veces: await A.evaluate(() => window.__saludos), chat: await A.evaluate(async (b) => ((await window.vaultLoadMessages(b)) || []).filter((m) => !m.hidden && /hola|👋/.test(m.content)).length, id.B) };
  ok('K4_los_dos', abreB && llega && conf && k4.chat === 0 && new Set(k4.veces).size === 1 && /Beto te saluda/.test(k4.veces[0]), k4);
  // K7: con la app oculta ni se enseña ni se confirma; al volver, sí
  await PB.evaluate(() => { window.__saludos.length = 0; window.__vis = 'hidden'; Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => window.__vis }); });
  await PB.evaluate((a) => window.NEXO_saludoLlega(a, { act: 'hola', ts: Date.now() }), id.A); await sleep(1000);
  const oculto = await saludos(); await PB.evaluate(() => { window.__vis = 'visible'; document.dispatchEvent(new Event('visibilitychange')); });
  const alVolver = await espera(async () => (await saludos()) > 0, 8000);
  ok('K7_oculta', oculto === 0 && alVolver, { oculto, alVolver });
  // K5: la misma puerta por la que entra toda acción
  const antes5 = (await A.evaluate(() => window.__saludos.length)), puerta = await A.evaluate((c) => { if (typeof window.NEXO_saludoLlega !== 'function') return false; window.NEXO_saludoLlega(c, { act: 'hola', ts: Date.now() }); return true; }, id.C); await sleep(800);
  ok('K5_desconocido', puerta && (await A.evaluate(() => window.__saludos.length)) === antes5);
  // K6
  const atras = await A.evaluate(() => { const l = document.getElementById('nx-cerca-hoja'); if (!l) return 'sin hoja'; return window.__nexoHandleBack() === true && !document.getElementById('nx-cerca-hoja'); });
  await espera(async () => !!(await pastilla()), 8000); await abre(); await A.evaluate(() => { const b = document.querySelector('.nx-cerca-otros button'); if (b) b.click(); });
  const agrega = await espera(() => A.evaluate(() => document.getElementById('ble-panel').classList.contains('active') && !document.getElementById('nx-cerca-hoja')), 3000); await panel(A, false);
  const tres6 = await espera(async () => (await nums()) === '3', 15000);
  await A.evaluate(() => { window.NEXO_CERCA_MS = 20000; }); // la ventana de verdad son 6 min
  ['B', 'C', 'D'].forEach((k) => nat[k].setOffline(true)); const cero = await espera(async () => (await pastilla()) === '', 90000);
  ok('K6_se_van', atras === true && agrega && tres6 && cero, { atras, agrega, tres6, cero, ahora: await pastilla() });
  r.resultado = mal.length ? 'FALLO' : 'OK'; r.mal = mal;
  fs.writeFileSync(path.join(__dirname, 'last_logs_cercanos.txt'), logs.join('\n'));
  out(r, mal.length ? 1 : 0);
})().catch((e) => out({ resultado: 'FALLO', error: String((e && e.stack) || e).slice(0, 500) }, 1));
