// CANDADO DE LA REVISORA, parte 1 (docs/REVISORA.md §0, dueño 11-12: «un documento con candados que obligue a la revisora a
// revisiones puntuales, análisis de tiempo, análisis de los problemas del ejecutor y arreglo de raíz»).
// Cada vuelta de la revisora ES este comando. Mide desde GitHub (no de lo que diga otra sesión):
//   - minutos desde la última APK CON CÓDIGO DE LA APP (las de solo herramientas/docs no cuentan: APK 3302, 11-12);
//   - APK publicadas sin código de la app (desperdicio de ~40 min de CI + APK que el dueño no quiere);
//   - revisión rev/* en curso demasiado larga, verde sin publicar, roja sin arreglo.
// y OBLIGA a apuntar el estado del ejecutor (--ejecutor) y, si hay alertas, la acción tomada para cada una (--accion).
// Apunta la vuelta en builds/revisora.log (una línea JSON); gancho_revisora.js no deja cerrar el turno sin vuelta reciente.
// Uso: node tests/sim/revisora_vuelta.js --ejecutor "zona deslizar 61/337, 26 min; quieto 0 min" --accion "…"
//      node tests/sim/revisora_vuelta.js --solo-medir      (mide e imprime; no cuenta como vuelta)
// Prueba: node tests/sim/revisora_vuelta.test.js
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const ROOT = path.resolve(__dirname, '../..');
const LOG = path.join(ROOT, 'builds/revisora.log');
const REPO = process.env.NEXO_REPO || 'maurizio-bot/nexo-app';
// Lo que entra en la APK. Lo demás (docs/, tests/, tools/, .claude/, NOVEDADES, .gitignore, .github/…) es del método.
const APP = /^(src|plugins|android|ios|public|dist|resources)\/|^(capacitor\.config\.[a-z]+|package(-lock)?\.json|index\.html|webpack\.[^/]*|babel\.config\.[a-z]+)$/;
const T = { avisoMin: 150, atrasoMin: 180, revLentaMin: 50, verdeSinPublicarMin: 10, rojoSinArregloMin: 30 };
const esApp = (archivos) => archivos.some((f) => APP.test(f));
const mx = (iso) => new Date(new Date(iso).getTime() - 6 * 3600e3).toISOString().slice(11, 16);
const min = (a, b) => Math.round((new Date(b) - new Date(a)) / 60000);
const gh = (ruta) => JSON.parse(execFileSync('gh', ['api', ruta], { encoding: 'utf8', timeout: 30000, maxBuffer: 64 << 20 }));

// Análisis puro (se prueba con datos inventados): runs = workflow_runs de GitHub; archivosDe(apkAnt, apk) → nombres cambiados.
function analiza(runs, archivosDe, ahora) {
  const alertas = [];
  const apks = runs.filter((r) => r.head_branch === 'NEXOCHAT' && r.conclusion === 'success').sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  const revs = runs.filter((r) => /^rev\//.test(r.head_branch)).sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  let ultimaApp = null;
  const sinApp = [];
  for (let i = 0; i < apks.length - 1 && i < 8; i++) {
    let arch = null; try { arch = archivosDe(apks[i + 1].head_sha, apks[i].head_sha); } catch (e) { arch = null; }
    if (arch === null) continue;
    if (esApp(arch)) { if (!ultimaApp) ultimaApp = apks[i]; } else if (min(apks[i].updated_at, ahora) < 24 * 60) sinApp.push(apks[i]);
  }
  for (const a of sinApp) alertas.push({ k: 'apk_sin_app', txt: 'APK #' + a.run_number + ' (' + mx(a.updated_at) + ') salió sin código de la app: eso va con [skip ci]. Causa en subir.js/ejecutor, arreglarla de raíz.' });
  const reloj = ultimaApp ? min(ultimaApp.updated_at, ahora) : null;
  if (reloj !== null && reloj > T.atrasoMin) alertas.push({ k: 'atraso', txt: 'ATRASO: ' + reloj + ' min desde la última APK con código de app (#' + ultimaApp.run_number + ', ' + mx(ultimaApp.updated_at) + '); tope 180. Medir qué la frena y quitarlo.' });
  else if (reloj !== null && reloj > T.avisoMin) alertas.push({ k: 'reloj', txt: 'Reloj: ' + reloj + ' min desde la APK #' + ultimaApp.run_number + ' con código de app; faltan ' + (T.atrasoMin - reloj) + '. ¿Qué paquete sale y cuándo?' });
  const rev = revs[0];
  for (const x of revs.filter((x) => x.status !== 'completed' && min(x.created_at, ahora) > T.revLentaMin)) alertas.push({ k: 'rev_lenta', txt: x.head_branch + ' lleva ' + min(x.created_at, ahora) + ' min (normal 37–42): ver qué parte tarda.' });
  if (rev && rev.conclusion === 'success') {
    const pub = apks.find((a) => new Date(a.created_at) >= new Date(rev.updated_at));
    const sinPub = min(rev.updated_at, ahora);
    if (!pub && sinPub > T.verdeSinPublicarMin) alertas.push({ k: 'verde_sin_publicar', txt: rev.head_branch + ' verde hace ' + sinPub + ' min y sin publicar (o era solo herramientas: entonces no debió ir a rev/*).' });
  }
  if (rev && rev.conclusion === 'failure' && min(rev.updated_at, ahora) > T.rojoSinArregloMin) alertas.push({ k: 'rojo', txt: rev.head_branch + ' rojo hace ' + min(rev.updated_at, ahora) + ' min sin revisión nueva: raíz ≤ 30 min o revertir.' });
  return { reloj, ultimaApp: ultimaApp && ultimaApp.run_number, rev: rev && (rev.head_branch + ' ' + (rev.conclusion || rev.status)), alertas };
}

function arg(n) { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; }
function ultimaVuelta() {
  try { const l = fs.readFileSync(LOG, 'utf8').trim().split('\n').filter(Boolean); return JSON.parse(l[l.length - 1]); } catch (e) { return null; }
}
module.exports = { analiza, esApp, ultimaVuelta, LOG, T };

if (require.main === module) {
  const ahora = new Date().toISOString();
  const runs = gh('repos/' + REPO + '/actions/runs?per_page=60').workflow_runs;
  const r = analiza(runs, (a, b) => gh('repos/' + REPO + '/compare/' + a + '...' + b).files.map((f) => f.filename), ahora);
  console.log('Vuelta ' + mx(ahora) + ' (México) · última APK con app: #' + r.ultimaApp + ' hace ' + r.reloj + ' min · rev: ' + r.rev);
  for (const a of r.alertas) console.log('  ⚠ ' + a.txt);
  if (!r.alertas.length) console.log('  ✓ sin alertas de tiempo');
  if (process.argv.includes('--solo-medir')) process.exit(0);
  const ejecutor = (arg('--ejecutor') || '').trim(), accion = (arg('--accion') || '').trim();
  const falta = [];
  if (ejecutor.length < 15) falta.push('--ejecutor "<qué hace, avance de su zona/CI (hechas/total, min), min quieto, trabas>" (de get_session + list_events, ≥ 15 letras)');
  if (r.alertas.length && accion.length < 20) falta.push('--accion "<qué hiciste por CADA alerta: mensaje al ejecutor, parche de raíz (rama), aviso al dueño>"');
  if (falta.length) { console.log('✗ La vuelta NO cuenta. Falta:\n  - ' + falta.join('\n  - ')); process.exit(1); }
  fs.mkdirSync(path.dirname(LOG), { recursive: true });
  fs.appendFileSync(LOG, JSON.stringify({ t: ahora, reloj: r.reloj, ultimaApp: r.ultimaApp, rev: r.rev, alertas: r.alertas.map((a) => a.k), ejecutor, accion }) + '\n');
  console.log('✓ Vuelta apuntada en builds/revisora.log');
}
