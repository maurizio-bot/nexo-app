// B8 (dueño 08-12: «si realmente limitan los errores, aplícalas»): el CI de NEXOCHAT comprueba AL EMPEZAR que lo que va a compilar es
// exactamente lo que pasó la revisión completa en verde; si no: «subido sin revisión» y para en ~1 min.
// v2 (H1, dueño 09-12, docs/REVISION.md pasos 3–4): la revisión completa es el CI en una rama `rev/*` (`subir.js revisar`). Aquí se buscan,
//   entre los últimos commits, los que tienen la MISMA huella que este árbol (los de solo documentos encima no la cambian) y, por la API
//   de GitHub, una ejecución VERDE de ese commit en `rev/*`. Si está: `pruebas=no` (ya pasaron todas allí; solo se compila y publica).
// v1 (respaldo): un commit «Sello-revision: <huella>» de `subir.js` sin argumento (prepush.js local en verde) → `pruebas=si`: el CI corre
//   las pruebas antes de publicar.
// PORQUÉ: los bloqueos de Claude Code (B2/B3) solo valen en sesiones con los ganchos; esto vale para CUALQUIER push a NEXOCHAT.
// Uso (CI, tras el checkout con historia corta; GITHUB_TOKEN con actions: read): node tests/sim/sello_ci.js [n_commits=40]
'use strict';
const { execSync } = require('child_process');
const fs = require('fs');
const HU = require('./huella');
const FLUJO = '.github/workflows/build-apk.yml';
// v1 → { ok, huella, sellos }
function revisar(root, n) {
  const h = HU.huella(root);
  const msgs = execSync('git log -n ' + n + ' --format=%B%x1e', { cwd: root, encoding: 'utf8' });
  const sellos = [...msgs.matchAll(/^Sello-revision:\s*([0-9a-f]{40})\s*$/gm)].map((m) => m[1]);
  return { ok: sellos.includes(h), huella: h, sellos };
}
// v2: commits de los últimos n con la huella de este árbol, del más nuevo al más viejo
function mismosArbol(root, n) {
  const h = HU.huellaApp(root); // 21-12 (dueño): solo la app; pruebas/herramientas/docs encima no cambian el árbol revisado
  const shas = execSync('git log -n ' + n + ' --format=%H', { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean);
  const out = [];
  for (const s of shas) { try { if (HU.huellaAppDe(root, s) === h) out.push(s); } catch (e) { /* commit fuera de la historia corta */ } }
  return { huella: h, shas: out };
}
// 21-12 (B27 con la huella de la app): ¿este árbol trae la MISMA app que `antes` (el NEXOCHAT anterior al push)? → nada que publicar
function sinCambioApp(root, antes) {
  if (!antes || /^0+$/.test(antes)) return false;
  try { return HU.huellaAppDe(root, antes) === HU.huellaApp(root); } catch (e) { return false; }
}
// runsDe(sha) → Promise<[{ head_branch, status, conclusion, path, run_number, html_url }]>
// → { ok, huella, sha, run, enCurso }  (enCurso: una revisión de este árbol que aún no termina)
async function revisionVerde(root, n, runsDe) {
  const m = mismosArbol(root, n);
  let enCurso = null;
  for (const s of m.shas) {
    const runs = (await runsDe(s)).filter((r) => /^rev\//.test(r.head_branch || '') && (!r.path || r.path === FLUJO));
    const v = runs.find((r) => r.status === 'completed' && r.conclusion === 'success');
    if (v) return { ok: true, huella: m.huella, sha: s, run: v };
    if (!enCurso) enCurso = runs.find((r) => r.status !== 'completed') || null;
  }
  return { ok: false, huella: m.huella, enCurso };
}
// Ejecuciones de un commit por la API (CI: fetch con GITHUB_TOKEN; local: gh api)
function runsApi(repo, token) {
  return async (sha) => {
    const r = await fetch('https://api.github.com/repos/' + repo + '/actions/runs?head_sha=' + sha + '&per_page=50', { headers: Object.assign({ Accept: 'application/vnd.github+json', 'User-Agent': 'nexo-sello-ci' }, token ? { Authorization: 'Bearer ' + token } : {}) });
    if (!r.ok) throw new Error('API de GitHub ' + r.status);
    return (await r.json()).workflow_runs || [];
  };
}
function runsGh(repo) {
  return async (sha) => JSON.parse(execSync("gh api 'repos/" + repo + '/actions/runs?head_sha=' + sha + "&per_page=50'", { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 30000 })).workflow_runs || [];
}
module.exports = { revisar, revisionVerde, mismosArbol, sinCambioApp, runsApi, runsGh, FLUJO };
if (require.main === module) {
  (async () => {
    const n = Number(process.argv[2]) || 40;
    const salida = (k, v) => { if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, k + '=' + v + '\n'); };
    if (sinCambioApp(HU.ROOT, process.env.ANTES)) {
      console.log('✓ SIN CAMBIOS DE LA APP respecto al NEXOCHAT anterior (' + String(process.env.ANTES).slice(0, 7) + '): solo pruebas/herramientas/docs → ni pruebas ni APK (B27)');
      salida('pruebas', 'sinapp'); process.exit(0);
    }
    let v2 = null, err = '';
    try { v2 = await revisionVerde(HU.ROOT, n, runsApi(process.env.GITHUB_REPOSITORY || 'maurizio-bot/nexo-app', process.env.GITHUB_TOKEN || '')); } catch (e) { err = e.message; }
    if (v2 && v2.ok) {
      console.log('✓ SELLO v2: este árbol (' + v2.huella.slice(0, 10) + ') salió VERDE en la revisión ' + v2.run.head_branch + ' (#' + v2.run.run_number + ', ' + v2.sha.slice(0, 7) + '): se salta las pruebas, solo compila y publica');
      salida('pruebas', 'no'); process.exit(0);
    }
    const v1 = revisar(HU.ROOT, n);
    if (v1.ok) {
      console.log('✓ SELLO v1: este árbol pasó la revisión local completa (prepush.js) en verde (' + v1.huella.slice(0, 10) + '): el CI corre las pruebas antes de publicar' + (err ? ' (API: ' + err + ')' : ''));
      salida('pruebas', 'si'); process.exit(0);
    }
    console.log('✗ SUBIDO SIN REVISIÓN (B8, docs/REVISION.md): la huella de este árbol (' + v1.huella.slice(0, 10) + ') no salió verde en ninguna revisión en rev/* de los últimos ' + n +
      ' commits' + (v2 && v2.enCurso ? ' (hay una en curso: ' + v2.enCurso.head_branch + ' #' + v2.enCurso.run_number + ')' : '') + (err ? ' (API: ' + err + ')' : '') +
      ' ni tiene un «Sello-revision». Subir solo con `node tests/sim/subir.js revisar` y, en verde, `node tests/sim/subir.js publicar`.');
    process.exit(1);
  })();
}
