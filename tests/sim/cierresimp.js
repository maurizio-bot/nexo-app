// «cierres» (R2 del diagnóstico nx1a93dbfe de la 3358; diseño APROBADO por la revisora 13-12 20:19): en «Cierres de la app» un
// «sin memoria» no decía DÓNDE estaba la app (solo «a la vista»/«detrás») ni cuánta memoria usaba; y uno con la app en caché (lo
// normal de Android: cierra primero lo que está en caché) salía como problema y mandaba un diagnóstico «cierre_fallo».
//  I1  cada fila dice dónde estaba la app según su importance (a la vista, servicio en primer plano, en caché…) y su memoria (pss) en MB;
//  I2  un «sin memoria» en caché sale sin ⚠ y no cuenta como problema; uno con el servicio en primer plano, con ⚠;
//  I3  sin importance (nativo viejo) la fila sigue como antes: «(a la vista)» / «(detrás)», sin memoria;
//  I4  el nativo manda importance y clasifica con ExitReasons.isProblem(reason, importance) (la regla vive en un solo sitio, Kotlin;
//      ExitReasonsTest.sinMemoriaSegunImportancia la prueba en JVM).
// Sin umbrales de pss (revisora: solo con datos medidos). Uso: node cierresimp.js [dir_build]
'use strict';
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { buildDir } = require('./srcmod');
(async () => {
  const r = { prueba: 'cierresimp', build: path.basename(buildDir) };
  const now = Date.parse('2026-12-13T20:00:00'), H = 3600000;
  const ls = new Map(), symptoms = [];
  global.localStorage = { getItem: (k) => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => ls.set(k, String(v)), removeItem: (k) => ls.delete(k) };
  global.CustomEvent = class { constructor(type, o) { this.type = type; this.detail = o && o.detail; } };
  const nat = {
    sdk: 34, maxMemMb: 256,
    exits: [
      { t: now - 1 * H, reason: 3, label: 'sin memoria: Android la cerró', problem: true, fg: false, imp: 125, pssKb: 150 * 1024, rssKb: 220 * 1024 },
      { t: now - 2 * H, reason: 3, label: 'sin memoria: Android la cerró', problem: false, fg: false, imp: 400, pssKb: 40 * 1024 + 300, rssKb: 90 * 1024 },
      { t: now - 3 * H, reason: 10, label: 'cerrada por el usuario (forzar cierre o recientes)', problem: false, fg: true, imp: 100, pssKb: 0 },
      { t: now - 4 * H, reason: 16, label: 'actualización de la app', problem: false, fg: false }
    ]
  };
  global.document = { visibilityState: 'visible', addEventListener: () => {} };
  global.window = {
    NEXO_EXITS_NOW: () => now, NEXO_EXITS_DELAY_MS: 10, addEventListener: () => {},
    dispatchEvent: (e) => { if (e.type === 'nexo:diag:symptom') symptoms.push(e.detail); },
    Capacitor: { Plugins: { NexoBLE: { getExitReasons: async () => nat } } }
  };
  const E = await import(pathToFileURL(path.join(buildDir, 'src', 'ui/diag_exits.js')).href + '?r=imp');
  await E.exitsInit(); await new Promise((res) => setTimeout(res, 60));
  const L = E.exitsLines();
  r.lineas = L;
  const fila = (re) => L.filter((l) => re.test(l))[0] || '';
  const fs1 = fila(/^ {2}⚠ 13-12 19:00 sin memoria/), cache = fila(/13-12 18:00 sin memoria/), usr = fila(/13-12 17:00 cerrada/), upd = fila(/13-12 16:00 actualización/);
  r.I1 = /\(servicio en primer plano\) · memoria 150 MB$/.test(fs1) && /\(en caché\) · memoria 40 MB$/.test(cache) && /\(a la vista\)$/.test(usr);
  r.I2 = !!fs1 && !!cache && !/⚠/.test(cache) && /Cierres de la app \(7 días\): 4, 1 con problema/.test(L[0] || '') &&
    symptoms.length === 1 && /sin memoria: Android la cerró, servicio en primer plano/.test(symptoms[0].info || '');
  r.sintomas = symptoms.map((s) => s.kind + ': ' + s.info);
  r.I3 = /^ {2}13-12 16:00 actualización de la app \(detrás\)$/.test(upd);
  const kt = (f) => { try { return fs.readFileSync(path.join(__dirname, '../../plugins/nexo-ble/android/src/main/java/com/nexo/ble', f), 'utf8'); } catch (e) { return ''; } };
  const log = kt('PluginLog.kt'), er = kt('ExitReasons.kt');
  r.I4 = /\.put\("imp", e\.importance\)/.test(log) && /\.put\("problem", ExitReasons\.isProblem\(e\.reason, e\.importance\)\)/.test(log) &&
    /fun isProblem\(reason: Int, importance: Int\)/.test(er) && /IMPORTANCE_CACHED = 400/.test(er);
  const ok = r.I1 && r.I2 && r.I3 && r.I4;
  r.resultado = ok ? 'OK' : 'FALLO';
  if (ok) delete r.lineas;
  console.log('CIERRESIMP ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('CIERRESIMP ' + JSON.stringify({ prueba: 'cierresimp', resultado: 'FALLO', error: String(e && e.message) })); process.exit(1); });
