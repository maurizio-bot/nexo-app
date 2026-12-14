// Paquete «cierres» (diagnóstico nx1a93dbfe, 3358: 4 cierres «sin memoria» detrás en 5 min; revisora 14-12). Android guarda de cada cierre
// su importancia (ApplicationExitInfo.getImportance) y su memoria (pss/rss); el nativo ya mandaba pss/rss pero solo «fg» de la importancia,
// y la línea no los mostraba: no se podía separar «Android mató la app en caché (normal)» de «la mató con el servicio en primer plano
// activo (se dejan de recibir mensajes)». Sin umbrales inventados: solo por importancia (125 servicio en primer plano = problema,
// ≥ 400 caché = normal) hasta tener registros crudos.
//  I1  la línea de cada cierre lleva la importancia y la memoria («imp 400 · pss 176 MB»)
//  I2  «sin memoria» con importancia ≥ 400 (en caché): sin ⚠ y sin diagnóstico automático
//  I3  «sin memoria» con importancia 125 (servicio en primer plano): ⚠ y un diagnóstico automático «cierre_fallo»
//  I4  sin importancia (APK anterior): como antes (⚠ si el nativo lo marcó)
// Uso: node cierresimp.js [dir_build]
'use strict';
const path = require('path');
const { pathToFileURL } = require('url');
const { buildDir } = require('./srcmod');
const fresh = (rel, tag) => import(pathToFileURL(path.join(buildDir, 'src', rel)).href + '?r=' + tag);
(async () => {
  const r = { prueba: 'cierresimp', build: path.basename(buildDir) };
  const now = Date.parse('2026-12-13T18:51:00'), M = 60000;
  const ls = new Map(), listeners = {}, symptoms = [];
  global.localStorage = { getItem: (k) => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => ls.set(k, String(v)), removeItem: (k) => ls.delete(k) };
  global.CustomEvent = class { constructor(type, o) { this.type = type; this.detail = o && o.detail; } };
  let nat = null;
  global.window = {
    NEXO_EXITS_NOW: () => now, NEXO_EXITS_DELAY_MS: 10,
    addEventListener: (ev, fn) => { (listeners[ev] = listeners[ev] || []).push(fn); },
    dispatchEvent: (e) => { if (e.type === 'nexo:diag:symptom') symptoms.push(e.detail); (listeners[e.type] || []).forEach((f) => f(e)); },
    Capacitor: { Plugins: { NexoBLE: { getExitReasons: async () => nat } } }
  };
  const wait = (ms) => new Promise((res) => setTimeout(res, ms));
  const LM = 'sin memoria: Android la cerró';
  // I1 + I2: en caché (el nativo calcula problem con ExitReasons.isProblem(reason, importance): false; ExitReasonsTest lo prueba)
  nat = { sdk: 34, exits: [{ t: now - 5 * M, reason: 3, label: LM, problem: false /* ExitReasons.isProblem(3, 400) */, fg: false, imp: 400, pssKb: 180224, rssKb: 250000 }] };
  let E = await fresh('ui/diag_exits.js', 1);
  await E.exitsInit(); await wait(60);
  let L = E.exitsLines();
  r.I1_linea = L.filter((l) => /sin memoria/.test(l))[0] || '';
  r.I1 = /imp 400/.test(r.I1_linea) && /pss 176 MB/.test(r.I1_linea);
  r.I2 = !/⚠/.test(r.I1_linea) && symptoms.length === 0;
  // I3: con el servicio en primer plano
  ls.clear();
  nat = { sdk: 34, exits: [{ t: now - 4 * M, reason: 3, label: LM, problem: true /* ExitReasons.isProblem(3, 125) */, fg: false, imp: 125, pssKb: 90000 }] };
  E = await fresh('ui/diag_exits.js', 2);
  await E.exitsInit(); await wait(60);
  L = E.exitsLines();
  r.I3_linea = L.filter((l) => /sin memoria/.test(l))[0] || '';
  r.I3 = /^ {2}⚠ /.test(r.I3_linea) && /imp 125/.test(r.I3_linea) && symptoms.length === 1 && symptoms[0].kind === 'cierre_fallo';
  // I4: APK anterior (sin imp)
  ls.clear(); symptoms.length = 0;
  nat = { sdk: 34, exits: [{ t: now - 3 * M, reason: 3, label: LM, problem: true, fg: false }] };
  E = await fresh('ui/diag_exits.js', 3);
  await E.exitsInit(); await wait(60);
  L = E.exitsLines();
  r.I4 = /^ {2}⚠ /.test(L.filter((l) => /sin memoria/.test(l))[0] || '') && symptoms.length === 1;
  r.resultado = r.I1 && r.I2 && r.I3 && r.I4 ? 'OK' : 'FALLO';
  console.log('CIERRESIMP ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
