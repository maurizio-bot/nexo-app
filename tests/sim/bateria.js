// 3119 (dueño 15-11: «el tiempo de uso de la aplicación y cuánto gasta NEXO de batería en el tiempo de uso que se le da»). Prueba de
// UNIDAD de usage_power.js con un reloj y un nativo de prueba:
//  B1  30 min a la vista, la batería baja de 80 a 77 → «a la vista 6 %/h (en 30 min)» y «tiempo con la app a la vista: 30 min»;
//  B2  2 h en segundo plano, baja de 77 a 73 → «en segundo plano 2 %/h (en 2 h)»;
//  B3  un rato cargando (sube) no cuenta como gasto;
//  B5  (F-32) qué puso Nexbeat de ese gasto: procesador, teléfono despierto, pantalla, Wi-Fi, escaneo y candados por nombre, SOLO del rato
//      detrás y sin cargar (lo de a la vista y lo de cargando no entra); y los MB de actualizaciones de la app aparte del uso;
//  B6  (F-191 b) procesador con la app a la vista y detrás, con los hilos que más gastan (también cargando);
//  B7  (F-191 b) paquetes por Wi-Fi y por datos móviles, enviados y recibidos, y los de cada red repartidos por causa; lo demás, «resto»;
//  B8  (F-191 b) lo que gasta el servicio con la app cerrada también cuenta;
//  B4  el resumen diario y el diagnóstico llevan esas líneas.
// Uso: node bateria.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');
(async () => {
  const r = { prueba: 'bateria' };
  let now = Date.parse('2026-11-15T15:00:00'), level = 80, charging = false, vis = 'visible', med = null, rx = 1000;
  const ls = new Map(), listeners = {};
  global.localStorage = { getItem: (k) => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => ls.set(k, String(v)), removeItem: (k) => ls.delete(k) };
  global.document = { get visibilityState() { return vis; }, addEventListener: (ev, fn) => { (listeners[ev] = listeners[ev] || []).push(fn); } };
  global.window = { NEXO_POWER_NOW: () => now, NEXO_POWER_SAMPLE_MS: 3600000, Capacitor: { Plugins: { NexoBLE: { getPowerStatus: async () => (Object.assign({ level, charging, rx, tx: 0, net: 'Wi-Fi' }, med ? { med } : {})) } } } };
  const H = 3600000, MB = 1048576, m = (cpu, desp, real, k) => ({ cpu, desp, real, k });
  med = m(1000, 1 * H, 10 * H, { pantalla: [0, 1], recibir: [0, 0] });
  const P = await importSrc('ui/usage_power.js');
  const tick = () => new Promise((res) => setTimeout(res, 20));
  const setVis = async (v) => { vis = v; (listeners.visibilitychange || []).forEach((f) => f()); await tick(); await tick(); };
  P.powerInit(); await tick();
  // B1: 30 min a la vista, 80 → 77
  now += 30 * 60000; level = 77; med = m(601000, 1.5 * H, 10.5 * H, { pantalla: [0.5 * H, 1], recibir: [60000, 4] }); // esto fue a la vista: no entra
  await setVis('hidden');
  // B2: 2 h detrás, 77 → 73
  now += 2 * 3600000; level = 73; rx += 50 * MB; { const U = await importSrc('core/diag/uso_datos.js'); U.usoBajaEmpieza(9); U.usoBajaAcaba(9, 40 * MB); }
  med = m(601000 + 6 * 60000, 2 * H, 12.5 * H, { pantalla: [0.75 * H, 3], recibir: [60000 + 5 * 60000, 24], wifi: [2 * H, 1], esc_normal: [1.9 * H, 2], esc_rapido: [0.1 * H, 1], candados: [5 * 60000, 20] });
  await setVis('visible');
  // B3: 20 min cargando (73 → 76) a la vista: no cuenta
  now += 20 * 60000; level = 76; charging = true; med = m(9e6, 3 * H, 13 * H, { recibir: [9e6, 99], wifi: [9 * H, 9] });
  await window.__nexoPower.sample(); await tick();
  const key = '2026-11-15';
  r.lineas = P.powerLines(key);
  r.B1_tiempo = r.lineas.some((l) => /tiempo con la app a la vista: 50 min/.test(l)); // 30 + 20 a la vista (el rato cargando también es uso)
  r.B1_vista = r.lineas.some((l) => /a la vista 6 %\/h \(en 30 min\)/.test(l));
  r.B2_fondo = r.lineas.some((l) => /en segundo plano 2 %\/h \(en 2 h\)/.test(l));
  r.B3_carga_no_cuenta = P.powerAccount({ at: 0, level: 73, charging: false }, { at: 1200000, level: 76, charging: true }, 1200000) === null &&
    P.powerAccount({ at: 0, level: 70, charging: false }, { at: 600000, level: 72, charging: false }, 0) === null;
  const f = r.lineas.find((l) => /^Nexbeat en segundo plano/.test(l)) || '';
  r.B5_rato = /\(2 h sin cargar\)/.test(f);
  r.B5_procesador = !!f && !/procesador/.test(f) /* ya sale en su línea (B6) y en la de versiones */;
  r.B5_telefono = /teléfono despierto 25 %/.test(f) && /pantalla encendida 15 min/.test(f);
  r.B5_radios = /Wi-Fi despierta 2 h/.test(f) && /escaneo normal 1,9 h/.test(f) && /escaneo rápido 6 min/.test(f);
  r.B5_candados = /candados 5 min \(recibir 5 min, 20 veces\)/.test(f);
  r.B5_datos = /datos 50 MB \(40 MB de actualizaciones de la app\)/.test(f) && r.lineas.some((l) => /datos de NEXO: 50 MB.* actualizaciones de la app 40 MB/.test(l));
  // B5b: la bajada se anota entera al acabar: lo de un rato no puede ser más que lo que se movió en ese rato (10 de 60 MB detrás, y otro rato de 20)
  const F = await importSrc('ui/usage_fondo.js'), rato = { ms: H, cpu: 0, desp: 0, k: {} };
  r.B5_recorte = / datos 30 MB \(10 MB de actualizaciones/.test(F.fondoLinea(F.fondoSuma(F.fondoSuma(null, rato, 10 * MB, 60 * MB), rato, 20 * MB, 0), (b) => Math.round(b / MB) + ' MB'));
  // B6 y B7: otro día, con el módulo recién arrancado y una muestra guardada de la vez anterior
  vis = 'visible'; ls.clear(); now = Date.parse('2026-11-16T08:00:00'); level = 90; charging = false; let ini = 0, hilos = {}, red = {}, px = [1000, 1000], net = 'Wi-Fi', real = 0, cpu = 0;
  window.Capacitor.Plugins.NexoBLE.getPowerStatus = async (q) => ({ level, charging, rx, tx: 0, prx: px[0], ptx: px[1], net, med: { cpu, desp: real, real, k: {}, ...(q && q.gasto ? { ini, hilos: Object.assign({}, hilos), red: JSON.parse(JSON.stringify(red)) } : {}) } });
  const R = await importSrc('core/diag/uso_red.js'), muestra = async () => { await window.__nexoPower.sample(); await tick(); };
  const min = 60000; real = 10 * H; cpu = 2 * min; hilos = { principal: min }; red = { latido: [100, 6500, 100, 6500] };
  await muestra();
  // 30 min a la vista, Wi-Fi: 45 min de procesador; 9.000 latidos, 600 por el relé de la app y 40 del buzón
  now += 30 * min; real += 30 * min; cpu += 45 * min; hilos = { principal: 11 * min, RenderThread: 20 * min, 'nexo-ws': 1000 }; red = { latido: [4600, 299000, 4600, 299000], rele: [50, 9000, 150, 20000] }; px = [7000, 6000];
  R.redRele({}, 'x'.repeat(3000), true); R.redRele({}, 'y', false); R.redRele({ gw: true }, 'y'.repeat(99999), true); R.redRele({}, '["EVENT",{"id":"a","kind":1064,"content":"' + 'z'.repeat(28000) + '"}]', true);
  R.redNota('llamada', true, 500, 90000); R.redDentro('respaldo', 70000);
  await setVis('hidden'); await setVis('hidden');
  // 2 h detrás, con datos móviles, y el proceso arrancó de nuevo entre medio (sus cuentas vuelven a empezar)
  net = 'datos móviles'; now += min; real += min; await muestra(); // el cambio de red: ni una ni otra
  now += 2 * H; real += 2 * H; ini = real - H; cpu = 6 * min; hilos = { 'nexo-ws': 5 * min }; red = { rele: [200, 40000, 300, 60000], busca: [30, 1200, 10, 400] }; px = [7600, 6400]; charging = true;
  await muestra();
  const g = P.powerLines('2026-11-16'); r.gasto = g.filter((l) => /^(procesador|paquetes)/.test(l));
  const lc = g.find((l) => /^procesador de Nexbeat/.test(l)) || '', lw = g.find((l) => /^paquetes por Wi-Fi/.test(l)) || '', lm = g.find((l) => /^paquetes por datos móviles/.test(l)) || '';
  r.B6_vista = /a la vista 45 min en 30 min \(RenderThread 20 min, principal 10 min/.test(lc);
  r.B6_detras = /detrás 6 min en 1 h \(nexo-ws 5 min/.test(lc);
  r.B7_wifi = /enviados 5030, recibidos 6010/.test(lw) && /latido de la red local 9000 \(571 KB\)/.test(lw) && /llamadas 500/.test(lw) && /buzón de archivos 21/.test(lw) && /relés del nativo 200/.test(lw) && /relés de la app 4 /.test(lw) && /buscar en la red local 40 /.test(lw) && /resto 1275 · de los relés: respaldo 50 /.test(lw);
  r.B7_movil = /enviados 370, recibidos 590/.test(lm) && /relés del nativo 500/.test(lm) && /resto 460/.test(lm) && !/latido|buscar/.test(lm);
  // B8: la app se cierra y se abre otra vez (módulo nuevo): lo gastado entre medio por el servicio no se pierde
  now += 60 * min; real += 60 * min; cpu += 3 * min; px[1] += 100;
  const P2 = await import(require('url').pathToFileURL(require('path').join(require('./srcmod').buildDir, 'src/ui/usage_power.js')).href + '?otra'); vis = 'visible'; P2.powerInit(); await tick(); await tick();
  r.B8_cerrada = P2.powerLines('2026-11-16').some((l) => /detrás 9 min en 2 h/.test(l)) && P2.powerLines('2026-11-16').some((l) => /datos móviles: enviados 470,/.test(l));
  // B10 (F-226): ese resto, en la hora en que fue, con los teléfonos del Wi-Fi local, su ida y vuelta, el latido y Tor
  window.bleInterface = Object.assign(window.bleInterface || {}, { net: { tor: { ready: true } } }); net = 'Wi-Fi'; now += min; real += min; let lat = { v: 10, n: 20, esp: 20 }; const gps = window.Capacitor.Plugins.NexoBLE.getPowerStatus;
  window.Capacitor.Plugins.NexoBLE.getPowerStatus = async (q) => { const x = await gps(q); if (q && q.gasto) x.med.lat = Object.assign({}, lat); return x; }; await muestra();
  now += 30 * min; real += 30 * min; lat = { v: 110, n: 220, esp: 140, lento: 60, curso: 20, rn: 100, rt: 45000, dorm: 200 }; px = [px[0] + 600, px[1] + 400]; red = Object.assign({}, red, { tor: [50, 5000, 50, 5000] }); await muestra();
  r.linea_horas = P.powerLines('2026-11-16').find((l) => /^resto del Wi-Fi por horas/.test(l)) || ''; r.linea_tor = P.powerLines('2026-11-16').some((l) => /mensajes por Tor 100 /.test(l));
  r.B10_horas = r.linea_tor && / · 12 h 900 de 1000 \(2 en el Wi-Fi local, dormidos 100 %, ida y vuelta 450 ms, latido espaciado 60 %; si no: más de 1 s 30 %, algo en curso 10 %; Tor 100 % del rato\)/.test(r.linea_horas);
  // B11 (F-226): con la app detrás, Android mata dos veces el proceso; lo que contó cada uno está en el resumen y no en el «resto», una sola vez
  const antesB11 = P.powerLines('2026-11-16').find((l) => /^paquetes por Wi-Fi/.test(l)), num = (l, q) => +((new RegExp(q + ' (\\d+)').exec(l) || [])[1] || 0), iniV = ini, base = (red.latido || [0, 0, 0, 0]).slice();
  const muertos = [{ ini: iniV - 5, at: now - 1000, red: { latido: [9999, 1, 9999, 1] } }, { ini: iniV, at: now + 2 * H, red: { ...red, latido: [base[0] + 3000, base[1] + 9e4, base[2] + 3000, base[3] + 9e4] } }, { ini: iniV + 7, at: now + 3 * H, red: { latido: [500, 15000, 500, 15000] } }];
  now += 4 * H; real += 4 * H; ini = iniV + 9; red = { latido: [100, 3000, 100, 3000] }; px = [px[0] + 6000, px[1] + 6000]; const gp2 = window.Capacitor.Plugins.NexoBLE.getPowerStatus;
  window.Capacitor.Plugins.NexoBLE.getPowerStatus = async (q) => { const x = await gp2(q); if (q && q.gasto) x.med.antes = muertos; return x; }; await muestra();
  const trasB11 = P.powerLines('2026-11-16').find((l) => /^paquetes por Wi-Fi/.test(l)); now += min; real += min; await muestra(); const otraB11 = P.powerLines('2026-11-16').find((l) => /^paquetes por Wi-Fi/.test(l)), LT = 'latido de la red local';
  r.B11 = [num(trasB11, LT) - num(antesB11, LT), num(trasB11, 'resto') - num(antesB11, 'resto'), num(otraB11, LT) - num(trasB11, LT)]; r.B11_murio = r.B11[0] === 7200 && r.B11[1] === 4800 && r.B11[2] === 0;
  // B9: la llamada directa se cuenta una vez por par de candidatos, aunque haya dos elegidos a la vez
  const C = await importSrc('ui/call_p2p.js'), pares = [{ id: 'A', q: 1000 }, { id: 'B', q: 300 }], cp = new C.CallP2P({}); R.redToma();
  cp.peers.set('nx1', { open: true, pc: { getStats: async () => pares.map((x) => ({ id: x.id, type: 'candidate-pair', nominated: true, state: 'succeeded', currentRoundTripTime: 0.05, packetsSent: x.q, packetsReceived: 0, bytesSent: x.q * 100, bytesReceived: 0 })) } });
  await cp.rtt('nx1'); pares[0].q = 1500; await cp.rtt('nx1'); await cp.rtt('nx1');
  r.B9_llamada = (R.redToma().llamada || [])[0] === 1800;
  const ok = r.B11_murio && r.B10_horas && r.B9_llamada && r.B8_cerrada && r.B6_vista && r.B6_detras && r.B7_wifi && r.B7_movil && r.B5_recorte && r.B5_rato && r.B5_procesador && r.B5_telefono && r.B5_radios && r.B5_candados && r.B5_datos && r.B1_tiempo && r.B1_vista && r.B2_fondo && r.B3_carga_no_cuenta;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('BATERIA ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('BATERIA ' + JSON.stringify({ prueba: 'bateria', resultado: 'FALLO', error: String(e && e.message) })); process.exit(1); });
