// 3119 (dueño 15-11: «el tiempo de uso de la aplicación y cuánto gasta NEXO de batería en el tiempo de uso que se le da»). Prueba de
// UNIDAD de usage_power.js con un reloj y un nativo de prueba:
//  B1  30 min a la vista, la batería baja de 80 a 77 → «a la vista 6 %/h (en 30 min)» y «tiempo con la app a la vista: 30 min»;
//  B2  2 h en segundo plano, baja de 77 a 73 → «en segundo plano 2 %/h (en 2 h)»;
//  B3  un rato cargando (sube) no cuenta como gasto;
//  B5  (F-32) qué puso Nexbeat de ese gasto: procesador, teléfono despierto, pantalla, Wi-Fi, escaneo y candados por nombre, SOLO del rato
//      detrás y sin cargar (lo de a la vista y lo de cargando no entra); y los MB de actualizaciones de la app aparte del uso;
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
  now += 2 * 3600000; level = 73; rx += 50 * MB; (await importSrc('core/diag/uso_datos.js')).usoNota('actualizacion', 40 * MB);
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
  r.B5_procesador = /procesador 6 min \(sin la parte web\)/.test(f);
  r.B5_telefono = /teléfono despierto 25 %/.test(f) && /pantalla encendida 15 min/.test(f);
  r.B5_radios = /Wi-Fi despierta 2 h/.test(f) && /escaneo normal 1,9 h/.test(f) && /escaneo rápido 6 min/.test(f);
  r.B5_candados = /candados 5 min \(recibir 5 min, 20 veces\)/.test(f);
  r.B5_datos = /datos 50 MB \(40 MB de actualizaciones de la app\)/.test(f) && r.lineas.some((l) => /datos de NEXO .*50 MB.* actualizaciones de la app 40 MB/.test(l));
  // B5b: la bajada se anota entera al acabar: lo de un rato no puede ser más que lo que se movió en ese rato (10 de 60 MB detrás, y otro rato de 20)
  const F = await importSrc('ui/usage_fondo.js'), rato = { ms: H, cpu: 0, desp: 0, k: {} };
  r.B5_recorte = / datos 30 MB \(10 MB de actualizaciones/.test(F.fondoLinea(F.fondoSuma(F.fondoSuma(null, rato, 10 * MB, 60 * MB), rato, 20 * MB, 0), (b) => Math.round(b / MB) + ' MB'));
  const ok = r.B5_recorte && r.B5_rato && r.B5_procesador && r.B5_telefono && r.B5_radios && r.B5_candados && r.B5_datos && r.B1_tiempo && r.B1_vista && r.B2_fondo && r.B3_carga_no_cuenta;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('BATERIA ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('BATERIA ' + JSON.stringify({ prueba: 'bateria', resultado: 'FALLO', error: String(e && e.message) })); process.exit(1); });
