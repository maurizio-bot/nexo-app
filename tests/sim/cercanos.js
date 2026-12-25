// D-17 (dueño 22-12): cuánta gente con Nexbeat hay cerca y saludo opcional. Ana, Beto (su contacto), Carla y Dora (desconocidas), sin internet.
//  K1 sin nadie cerca no hay pastilla; con Beto dice 1; al ver a Carla y Dora, 3
//  K2 la hoja: «Saludar» a Beto y «Agregar» a las otras; la casilla del 👋 viene apagada; abrirla no escanea
//  K3 «Saludar»: a Beto le llega un 👋, uno solo, y el botón queda en «Saludado»
//  K4 Carla con la casilla: su solicitud llega sin saludo; al aceptar le llega un 👋
//  K5 Dora sin la casilla: acepta y no le llega nada
//  K6 «atrás» cierra la hoja y no la app; se van todos: al minuto la pastilla se quita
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
  ['A', 'B', 'C', 'D'].forEach((k, i) => { nat[k] = new NativePhone(k, `A${i}:A${i}:A${i}:A${i}:A${i}:0${i + 1}`, Object.assign({}, base, { nearAutoAccept: k === 'B' })); radio.add(nat[k]); nat[k].load(); });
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
  const holas = (k) => P[k].evaluate(async (a) => ((await window.vaultLoadMessages(a)) || []).filter((m) => !m._own && /^👋$|"t":"👋"/.test(m.content)).length, id.A).catch(() => 0);
  const esContacto = (p, x) => p.evaluate((n) => (window.vaultLoadContacts() || []).some((c) => String(c.nexoId || c.deviceUUID).toLowerCase() === n), x);
  const fila = (k) => A.evaluate((n) => { const f = Array.from(document.querySelectorAll('.nx-cerca-fila')).find((x) => x.querySelector('.nx-cerca-nom').textContent === n); const b = f && f.querySelector('button'); return b ? { t: b.textContent, off: b.disabled } : null; }, nombre[k]);
  const toca = (k) => A.evaluate((n) => { const f = Array.from(document.querySelectorAll('.nx-cerca-fila')).find((x) => x.querySelector('.nx-cerca-nom').textContent === n); f.querySelector('button').click(); }, nombre[k]);
  const abre = async () => { await A.evaluate(() => document.getElementById('nx-cerca').click()); };
  const acepta = async (k) => {
    const llega = await espera(() => P[k].evaluate((a) => (window.bleInterface.pendingRequests() || []).some((x) => x.id === a), id.A), 20000);
    const antes = await holas(k);
    await P[k].evaluate(() => { window.bleInterface.renderRequests(); document.querySelector('#ble-requests-list button').click(); });
    return { llega, antes, amigo: await espera(async () => (await esContacto(A, id[k])) && (await esContacto(P[k], id.A)), 25000) };
  };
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
  const h = { b: await fila('B'), c: await fila('C'), d: await fila('D'), casilla: await A.evaluate(() => { const l = document.querySelector('.nx-cerca-hola'); return l.hidden ? null : l.querySelector('input').checked; }), escanea: await A.evaluate(() => !!window.bleInterface.isScanning) };
  ok('K2_hoja', h.b && /Saludar/.test(h.b.t) && h.c && h.c.t === 'Agregar' && h.d && h.d.t === 'Agregar' && h.casilla === false && !h.escanea, h);
  // K3
  await toca('B');
  const b3 = await fila('B'), llega3 = await espera(async () => (await holas('B')) === 1, 20000);
  await toca('B'); await sleep(1500); await foto('4_saludado');
  ok('K3_saludar', b3 && b3.off && b3.t === 'Saludado' && llega3 && (await holas('B')) === 1, { b3, llega3, n: await holas('B') });
  // K4
  await A.evaluate(() => document.querySelector('.nx-cerca-hola input').click()); await foto('5_casilla'); await toca('C');
  const k4 = await acepta('C'); k4.hola = await espera(async () => (await holas('C')) === 1, 20000);
  ok('K4_con_casilla', k4.llega && k4.antes === 0 && k4.amigo && k4.hola, k4);
  // K5
  await A.evaluate(() => { const i = document.getElementById('nx-cerca-hoja'); if (i) i.remove(); });
  await panel(A, true); await espera(() => ve('D'), 20000); await panel(A, false); await espera(async () => !!(await pastilla()), 8000); await abre();
  await toca('D'); const k5 = await acepta('D'); await sleep(3000); k5.n = await holas('D');
  ok('K5_sin_casilla', k5.llega && k5.amigo && k5.n === 0, k5);
  // K6
  const atras = await A.evaluate(() => { const l = document.getElementById('nx-cerca-hoja'); if (!l) return 'sin hoja'; return window.__nexoHandleBack() === true && !document.getElementById('nx-cerca-hoja'); });
  await A.evaluate(() => { const i = document.getElementById('nx-cerca-hoja'); if (i) i.remove(); });
  const tres6 = await espera(async () => (await nums()) === '3', 15000);
  ['B', 'C', 'D'].forEach((k) => nat[k].setOffline(true)); const cero = await espera(async () => (await pastilla()) === '', 90000);
  ok('K6_se_van', atras === true && tres6 && cero, { atras, tres6, cero, ahora: await pastilla() });
  r.resultado = mal.length ? 'FALLO' : 'OK'; r.mal = mal;
  fs.writeFileSync(path.join(__dirname, 'last_logs_cercanos.txt'), logs.join('\n'));
  out(r, mal.length ? 1 : 0);
})().catch((e) => out({ resultado: 'FALLO', error: String((e && e.stack) || e).slice(0, 500) }, 1));
