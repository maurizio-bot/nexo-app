// CI INCREMENTAL (dueño 12-12 19:53, 14 h sin APK: «si da un error se corrige y la revisión se hace desde ese punto en adelante; no se
// vuelve a revisar todo»). Cada parte del CI (shard 1–4) y el paso Kotlin miran la revisión anterior del MISMO camino (una corrida rev/*
// cuyo commit es antepasado de este): si ahí esa parte salió verde y lo cambiado desde entonces no toca nada de lo que esa parte prueba,
// se salta y vale el verde de antes; si no, corre entera. Ante CUALQUIER duda (sin corrida base, sin mapa, error de la API, un archivo que
// no se sabe a quién toca) corre: lo robusto es probar de más, nunca de menos.
//   · src/**/*.js → las pruebas que ejecutan lo cambiado según el MAPA DE COBERTURA de esa parte en la corrida base (zona_mapa.elige, el
//     mismo criterio de la zona); una prueba de la parte que no está en el mapa y lee la app (src, builds, dist) → corre.
//   · tests/sim: un guion de prueba de esta parte o algo que importa (cierre de require/import) → corre; los de otras partes, no.
//     ci.js: cambió la línea de una prueba de esta parte o una línea que no es de prueba → corre.
//   · docs/, *.md de la raíz (menos NOVEDADES.md: corre si alguna prueba de la parte lo lee), .claude/ → no cuentan para el simulador;
//     plugins/, tests/kotlin/, android/ → solo para el paso Kotlin. Lo demás (index.html, build.sh, package*.json, .github…) → corre.
// Uso en el CI: node tests/sim/reuso_ci.js <parte> → escribe en $GITHUB_OUTPUT `sim=reusa|corre` y `kotlin=reusa|corre` (solo parte 1)
// 12 PARTES Y MAPA SOLO EN NEXOCHAT (dueño 12-12 20:05: meta < 12 min por revisión; medir la cobertura alarga cada prueba): rev/* ya no
// mide; el mapa lo hace NEXOCHAT tras publicar (trabajo `cobertura`) y lo deja JUNTO en la rama `mapa-cobertura`. Aquí se usa ese mapa
// junto (sus pruebas de esta parte); elige() compara la base con el commit que midió el mapa y, si el archivo difiere, toma el archivo
// entero (lo seguro). El nombre del trabajo lleva la cuenta («tests (3/12)»): un verde de otro reparto (4 partes) no se reusa nunca.
// Uso: node tests/sim/reuso_ci.js <parte> <partes>
'use strict';
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const SIM = __dirname;
const ROOT = path.resolve(SIM, '../..');
const REPO = process.env.GITHUB_REPOSITORY || 'maurizio-bot/nexo-app';
const sh = (c, o) => execSync(c, Object.assign({ cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 28 }, o || {}));
const lee = (f) => { try { return fs.readFileSync(path.join(ROOT, f), 'utf8'); } catch (e) { return null; } };
const PASO_SIM = 'Pruebas del simulador', PASO_KT = 'Pruebas Kotlin (JVM)';

// los archivos locales que carga un guion (require/import de './x'), con lo que cargan ellos
function cierre(guiones, leer) {
  const ver = new Set(), cola = guiones.map((g) => 'tests/sim/' + g);
  while (cola.length) {
    const f = cola.shift(); if (ver.has(f)) continue; ver.add(f);
    const t = leer(f); if (t === null) continue;
    for (const m of t.matchAll(/(?:require\(|from\s+|import\()\s*['"]\.\/([^'"]+)['"]/g)) {
      let d = 'tests/sim/' + m[1]; if (!/\.(c|m)?js(on)?$/.test(d)) d += '.js';
      if (!ver.has(d)) cola.push(d);
    }
  }
  return ver;
}
const leeApp = (t) => /\bsrc\b|buildDir|builds\/|\bdist\b|importSrc/.test(t || '');

// ¿la parte puede reusar su verde? PURA salvo `elige` (git). d = { guiones, cambiados, mapa, base, edadH, leer, leerBase, elige }
function decideSim(d) {
  const leer = d.leer || lee, cerr = cierre(d.guiones, leer), propios = new Set(d.guiones);
  const src = [];
  for (const f of d.cambiados) {
    if (f === '.gitignore' || /^docs\/|^\.claude\/|^plugins\/|^tests\/kotlin\/|^android\/|^ios\//.test(f) || (/^[^/]+\.md$/.test(f) && f !== 'NOVEDADES.md')) continue;
    if (f === 'NOVEDADES.md') { if ([...cerr].some((g) => /NOVEDADES/.test(leer(g) || ''))) return { reusa: false, porque: 'NOVEDADES.md (la lee una prueba de esta parte)' }; continue; }
    if (f === 'tests/sim/ci.js') {
      const a = new Set((d.leerBase(f) || '').split('\n')), b = new Set((leer(f) || '').split('\n'));
      for (const l of [...a].filter((x) => !b.has(x)).concat([...b].filter((x) => !a.has(x)))) {
        const m = /args: \['([^']+)'/.exec(l);
        if (!m && !l.trim()) continue;
        if (!m) return { reusa: false, porque: 'ci.js: cambió una línea que no es de una prueba' };
        if (propios.has(m[1])) return { reusa: false, porque: 'ci.js: cambió la prueba ' + m[1] };
      }
      continue;
    }
    if (/^tests\/sim\/(package(-lock)?\.json|build\.sh|ci_partes\.js(on)?)$/.test(f)) return { reusa: false, porque: f };
    if (/^tests\/sim\//.test(f)) { if (cerr.has(f)) return { reusa: false, porque: f + ' (lo usa esta parte)' }; continue; }
    if (/^src\/.*\.js$/.test(f)) { src.push(f); continue; }
    return { reusa: false, porque: f + ' (no se sabe a quién toca)' };
  }
  if (!src.length) return { reusa: true, porque: 'nada de lo cambiado lo prueba esta parte' };
  if (!d.mapa || !d.mapa.pruebas) return { reusa: false, porque: 'cambió src y no hay mapa de la base' };
  const sinMapa = d.guiones.filter((g) => !d.mapa.pruebas[g] && leeApp(leer('tests/sim/' + g)));
  if (sinMapa.length) return { reusa: false, porque: 'cambió src y ' + sinMapa[0] + ' lee la app sin mapa' };
  let el; try { el = d.elige({ base: d.base, changed: src, mapa: d.mapa, edadH: d.edadH }); } catch (e) { return { reusa: false, porque: 'mapa: ' + e.message }; }
  const toca = [...el.keys()].filter((t) => propios.has(t));
  if (toca.length) return { reusa: false, porque: toca[0] + ': ' + el.get(toca[0]) + (toca.length > 1 ? ' (+' + (toca.length - 1) + ')' : '') };
  return { reusa: true, porque: 'lo cambiado en src no lo ejecuta ninguna prueba de esta parte' };
}
function decideKotlin(cambiados) {
  const f = cambiados.find((x) => /^plugins\/|^tests\/kotlin\/|^android\/|^tests\/sim\/(package(-lock)?\.json|net_bg|netbg)/i.test(x) || /\.(kt|kts|gradle)$/.test(x));
  return f ? { reusa: false, porque: f } : { reusa: true, porque: 'nada de Kotlin cambió' };
}

const api = (p) => JSON.parse(sh('gh api ' + JSON.stringify(p)));
function antepasado(sha, head) {
  try { sh('git cat-file -e ' + sha + '^{commit}'); } catch (e) { try { sh('git fetch -q --depth=200 origin ' + head); sh('git cat-file -e ' + sha + '^{commit}'); } catch (e2) { return false; } }
  try { sh('git merge-base --is-ancestor ' + sha + ' ' + head); return true; } catch (e) { return false; }
}
// la corrida rev/* más nueva, antepasada de HEAD, cuyo PASO salió verde en el trabajo «tests (parte)»
function base(head, parte, paso, partes) {
  const runs = (api('repos/' + REPO + '/actions/workflows/build-apk.yml/runs?per_page=40').workflow_runs || [])
    .filter((r) => /^rev\//.test(r.head_branch) && r.head_sha !== head && (r.event === 'push' || r.event === 'workflow_dispatch')); // arranque_ci: la rev/* lanzada a mano también cuenta
  for (const r of runs) {
    if (r.status !== 'completed' || !antepasado(r.head_sha, head)) continue;
    const jobs = api('repos/' + REPO + '/actions/runs/' + r.id + '/jobs?per_page=50').jobs || [];
    const j = jobs.find((x) => x.name === 'tests (' + parte + '/' + partes + ')');
    const s = j && (j.steps || []).find((x) => x.name === paso);
    if (s && s.conclusion === 'success') return r;
  }
  return null;
}
// el mapa junto de NEXOCHAT (rama `mapa-cobertura`, la deja el trabajo `mapa`); el repo es público: git lo baja sin token
function bajaMapa() {
  sh('git fetch -q --depth=1 origin +refs/heads/mapa-cobertura:refs/remotes/origin/mapa-cobertura');
  return JSON.parse(sh('git show origin/mapa-cobertura:mapa_cobertura.json'));
}

function main() {
  const parte = Number(process.argv[2]), partes = Number(process.argv[3]) || 12, head = process.env.GITHUB_SHA || sh('git rev-parse HEAD').trim();
  const out = (k, v) => { if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, k + '=' + v + '\n'); };
  const cambiadosDesde = (sha) => sh('git diff --name-only ' + sha + ' ' + head).split('\n').filter(Boolean);
  let sim = 'corre', kt = 'corre';
  try {
    const rs = base(head, parte, PASO_SIM, partes);
    if (!rs) console.log('parte ' + parte + ': corre (sin revisión anterior verde de esta parte en el camino)');
    else {
      const cambiados = cambiadosDesde(rs.head_sha);
      const guiones = JSON.parse(sh('node ci.js x', { cwd: SIM, env: Object.assign({}, process.env, { CI_LISTA: '1', CI_SHARD: parte + '/' + partes }) }).trim().split('\n').pop());
      let mapa = null; try { mapa = bajaMapa(); } catch (e) { mapa = null; }
      const edadH = mapa && mapa.generado ? (Date.now() - Date.parse(mapa.generado)) / 36e5 : 99;
      const { elige } = require('./zona_mapa');
      const leerBase = (f) => { try { return sh('git show ' + rs.head_sha + ':' + f); } catch (e) { return null; } };
      const r = decideSim({ guiones, cambiados, mapa, base: rs.head_sha, edadH, leerBase, elige });
      console.log('parte ' + parte + ': ' + (r.reusa ? 'REUSA el verde de ' : 'corre (base ') + rs.head_branch + ' #' + rs.run_number + (r.reusa ? '' : ')') + ' · ' + cambiados.length + ' archivos cambiados · ' + r.porque);
      if (r.reusa) sim = 'reusa';
    }
  } catch (e) { console.log('parte ' + parte + ': corre (reuso: ' + e.message.split('\n')[0] + ')'); sim = 'corre'; }
  if (parte === 1) {
    try {
      const rk = base(head, 1, PASO_KT, partes);
      if (rk) { const r = decideKotlin(cambiadosDesde(rk.head_sha)); console.log('Kotlin: ' + (r.reusa ? 'REUSA el verde de ' + rk.head_branch + ' #' + rk.run_number : 'corre') + ' · ' + r.porque); if (r.reusa) kt = 'reusa'; }
      else console.log('Kotlin: corre (sin revisión anterior verde en el camino)');
    } catch (e) { console.log('Kotlin: corre (reuso: ' + e.message.split('\n')[0] + ')'); kt = 'corre'; }
  }
  out('sim', sim); out('kotlin', kt);
}

module.exports = { decideSim, decideKotlin, cierre };
if (require.main === module) main();
