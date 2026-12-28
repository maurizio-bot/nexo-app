// CI INCREMENTAL (dueño 12-12 19:53, 14 h sin APK: «si da un error se corrige y la revisión se hace desde ese punto en adelante; no se
// vuelve a revisar todo»; 24-12 22:11 MX: «se ataca lo rojo y se deja lo verde»). PRUEBA POR PRUEBA: cada parte lee el registro de la
// revisión anterior del MISMO camino (una rev/* antepasada de este commit) y corre solo lo que ahí no quedó en verde y lo que toca lo cambiado
// desde entonces (solo_rojo.js, la misma regla que la previa local). Hasta el 24-12 decidía por parte entera: un .css o una línea repetían las 12.
//   · Lo que conserva su verde sale en el registro como «↺ nombre · verde en rev/x fecha»: así pasa a la siguiente revisión. Vale un día.
//   · Ante CUALQUIER duda (sin corrida base, sin registro, sin mapa, error de la API, un archivo que no se sabe a quién toca) corre todo y dice por qué.
//   · El trabajo Kotlin se salta sus pruebas si salió verde y no cambió nada nativo; si no, corre solo sus clases rojas y las que toca lo
//     cambiado (kotlin_rojo.js, dueño 26-12), y las demás salen como «↺ kotlin Clase · verde en rev/x fecha».
// Uso en el CI: node tests/sim/reuso_ci.js <parte> <partes> → en $GITHUB_OUTPUT `sim=reusa|corre`, `salta=<archivo con las que no corren>` y
// `kotlin=reusa|corre` y `pruebas=--tests A --tests B` (vacío = todas): node tests/sim/reuso_ci.js kotlin (su propio trabajo). El nombre del trabajo lleva la cuenta («tests (3/18)»): un verde de otro reparto no se reusa.
'use strict';
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const SIM = __dirname;
const ROOT = path.resolve(SIM, '../..');
const REPO = process.env.GITHUB_REPOSITORY || 'maurizio-bot/nexo-app';
const sh = (c, o) => execSync(c, Object.assign({ cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 28 }, o || {}));
const lee = (f) => { try { return fs.readFileSync(path.join(ROOT, f), 'utf8'); } catch (e) { return null; } };
const PASO_SIM = 'Pruebas del simulador', PASO_KT = 'Pruebas Kotlin (JVM)';

const { afectadas, verdesDe, verdesPorAvisos, reparte } = require('./solo_rojo');
const { eligeKotlin, lineaVerde, DIR: KT_DIR } = require('./kotlin_rojo');

function decideKotlin(cambiados) {
  const f = cambiados.find((x) => /^plugins\/|^tests\/kotlin\/|^android\/|^tests\/sim\/(package(-lock)?\.json|net_bg|netbg)/i.test(x) || /\.(kt|kts|gradle)$/.test(x));
  return f ? { reusa: false, porque: f } : { reusa: true, porque: 'nada de Kotlin cambió' };
}

const api = (p) => JSON.parse(sh('gh api ' + JSON.stringify(p)));
function antepasado(sha, head) {
  try { sh('git cat-file -e ' + sha + '^{commit}'); } catch (e) { try { sh('git fetch -q --depth=200 origin ' + head); sh('git cat-file -e ' + sha + '^{commit}'); } catch (e2) { return false; } }
  try { sh('git merge-base --is-ancestor ' + sha + ' ' + head); return true; } catch (e) { return false; }
}
const rutaRuns = 'repos/' + REPO + '/actions/workflows/build-apk.yml/runs?per_page=40';
// las corridas rev/* terminadas y antepasadas de HEAD, de la más nueva a la más vieja, con su trabajo («tests (3/18)» o «kotlin»)
// ¿ese árbol ya se publicó? (es antepasado de NEXOCHAT). Ante la duda, sí: se mira más
function publicado(sha) { try { sh('git fetch -q --depth=300 origin +refs/heads/NEXOCHAT:refs/remotes/origin/NEXOCHAT'); return antepasado(sha, 'origin/NEXOCHAT'); } catch (e) { return true; } }
function* anteriores(head, trabajo) {
  const runs = (api(rutaRuns).workflow_runs || []).filter((r) => /^rev\//.test(r.head_branch) && r.head_sha !== head && (r.event === 'push' || r.event === 'workflow_dispatch')); // arranque_ci: la lanzada a mano también
  for (const r of runs) {
    if (r.status !== 'completed' || !antepasado(r.head_sha, head)) continue;
    const j = (api('repos/' + REPO + '/actions/runs/' + r.id + '/jobs?per_page=50').jobs || []).find((x) => x.name === trabajo);
    if (j) yield { r, j };
  }
}
// para Kotlin: la última cuyo paso salió verde
function base(head, trabajo, paso) {
  for (const { r, j } of anteriores(head, trabajo)) { const s = (j.steps || []).find((x) => x.name === paso); if (s && s.conclusion === 'success') return r; }
  return null;
}
// para el simulador: la última que terminó esa parte, verde o ROJA (de la roja valen sus verdes), con lo que dice su registro
const espera = (s) => { try { execSync('sleep ' + s); } catch (e) { /* */ } };
const causa = (e) => (String((e && e.stderr) || '').trim().split('\n').pop() || String(e && e.message).split('\n')[0]).slice(0, 200);
function verdesDeTrabajo(r, j, nombres) {
  let por = ''; // el gh nuevo del CI se niega a sacar registros con colores sin --allow-escape-sequences (por eso se repetía todo, 25-12); el viejo no la conoce
  for (let i = 0; i < 2; i++) {
    try { const v = verdesDe(sh('gh api' + (i ? ' --allow-escape-sequences' : '') + ' repos/' + REPO + '/actions/jobs/' + j.id + '/logs'), r.head_branch, j.completed_at); if (v.size) return v; por = 'registro sin verdes'; break; } catch (e) { por = causa(e); espera(3); }
  }
  console.log('(sin el registro de ' + r.head_branch + ': ' + por + '; uso el resultado del trabajo y sus avisos)');
  const avisos = api('repos/' + REPO + '/check-runs/' + j.id + '/annotations?per_page=100').map((a) => ({ title: a.title || '', message: a.message || '' }));
  return verdesPorAvisos({ nombres, ciBase: sh('git show ' + r.head_sha + ':tests/sim/ci.js'), conclusion: j.conclusion, avisos, de: r.head_branch, at: j.completed_at });
}
function baseSim(head, parte, partes, nombres) {
  for (const { r, j } of anteriores(head, 'tests (' + parte + '/' + partes + ')')) {
    if (!/^(success|failure)$/.test(j.conclusion || '')) continue;
    const verdes = verdesDeTrabajo(r, j, nombres);
    if (verdes.size) return { r, verdes };
  }
  return null;
}
// el mapa junto de NEXOCHAT (rama `mapa-cobertura`, la deja el trabajo `mapa`); el repo es público: git lo baja sin token
function bajaMapa() {
  sh('git fetch -q --depth=1 origin +refs/heads/mapa-cobertura:refs/remotes/origin/mapa-cobertura');
  return JSON.parse(sh('git show origin/mapa-cobertura:mapa_cobertura.json'));
}

function main() {
  const parte = Number(process.argv[2]), partes = Number(process.argv[3]) || require('./ci_partes.json').partes, head = process.env.GITHUB_SHA || sh('git rev-parse HEAD').trim();
  const out = (k, v) => { if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, k + '=' + v + '\n'); };
  const cambiadosDesde = (sha) => sh('git diff --name-only ' + sha + ' ' + head).split('\n').filter(Boolean);
  if (process.argv[2] === 'kotlin') return kotlin(head, out, cambiadosDesde);
  let sim = 'corre';
  try {
    const pruebas = JSON.parse(sh('node ci.js x', { cwd: SIM, env: Object.assign({}, process.env, { CI_LISTA: '2', CI_SHARD: parte + '/' + partes }) }).trim().split('\n').pop());
    const b0 = baseSim(head, parte, partes, pruebas.map((p) => p.name));
    if (!b0) console.log('parte ' + parte + ': corre entera (sin revisión anterior de esta parte en el camino)');
    else {
      const rs = b0.r, cambiados = cambiadosDesde(rs.head_sha);
      let mapa = null; try { mapa = bajaMapa(); } catch (e) { mapa = null; }
      const edadH = mapa && mapa.generado ? (Date.now() - Date.parse(mapa.generado)) / 36e5 : 99;
      const { elige } = require('./zona_mapa');
      const leerBase = (f) => { try { return sh('git show ' + rs.head_sha + ':' + f); } catch (e) { return null; } };
      const arreglo = !publicado(rs.head_sha); // la revisión anterior no llegó a publicarse: esto es su arreglo
      const af = afectadas({ guiones: [...new Set(pruebas.map((p) => p.file))], cambiados, mapa, base: rs.head_sha, edadH, leer: lee, leerBase, elige, arreglo });
      const R = require('./rapidas').tabla(), siempre = new Set(pruebas.map((p) => p.file).filter((f) => R[f] >= 0));
      const { corre, salta } = reparte(pruebas, b0.verdes, af, siempre, Date.now());
      const t = 'SOLO LO ROJO · parte ' + parte + ': corren ' + corre.length + ' de ' + pruebas.length + ' (base ' + rs.head_branch + ' #' + rs.run_number + ', ' + cambiados.length + ' archivos cambiados' + (arreglo ? ', arreglo' : ', APK nueva') + ')' + (af.todas ? ' · TODAS por ' + af.todas : '');
      console.log(t);
      if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, t + '\n');
      const de = {}; corre.forEach((c) => { (de[c.por] = de[c.por] || []).push(c.name.slice(0, 60)); });
      Object.keys(de).forEach((k) => console.log('  · ' + k + ': ' + de[k].length + ' (' + de[k].slice(0, 4).join(' | ') + (de[k].length > 4 ? ' …' : '') + ')'));
      salta.forEach((x) => console.log('↺ ' + x.name + ' · verde en ' + x.de + ' ' + x.at));
      if (salta.length) console.log('::notice title=REUSO::' + salta.map((x) => x.at).sort()[0]);
      if (!corre.length) sim = 'reusa';
      else if (salta.length) { const f = path.join(process.env.RUNNER_TEMP || require('os').tmpdir(), 'nx_salta_' + parte + '.json'); fs.writeFileSync(f, JSON.stringify(salta.map((x) => x.name))); out('salta', f); }
    }
  } catch (e) { console.log('::warning title=SIN REUSO::parte ' + parte + ': corre entera (reuso: ' + causa(e) + ')'); sim = 'corre'; }
  out('sim', sim);
}
const sinPruebas = (c, registro) => c === 'failure' && !!registro && !/^\S*\s*\w+ > .+ (PASSED|FAILED)\r?$/m.test(registro) && /Could not (resolve|GET|download)/.test(registro) && !/^\S*\s*e: /m.test(registro);
// la última corrida del camino en que Gradle llegó a correr (saltado = no dice nada: se mira la anterior) y su registro
function baseKotlin(head) {
  for (const { r, j } of anteriores(head, 'kotlin')) {
    const s = (j.steps || []).find((x) => x.name === PASO_KT);
    if (!s || s.conclusion === 'skipped') continue;
    let registro = null;
    if (/^(success|failure)$/.test(s.conclusion || '')) for (let i = 0; i < 2 && !registro; i++) { // como en verdesDeTrabajo
      try { registro = sh('gh api' + (i ? ' --allow-escape-sequences' : '') + ' repos/' + REPO + '/actions/jobs/' + j.id + '/logs'); } catch (e) { console.log('(sin el registro de ' + r.head_branch + ': ' + causa(e) + ')'); espera(3); }
    }
    // 28-12 (rev/4c254b0): Gradle no pudo bajar sus piezas y no corrió ni una prueba: no dice nada, se mira la anterior (antes: repetir todas)
    if (sinPruebas(s.conclusion, registro)) continue;
    return { sha: r.head_sha, num: r.run_number, conclusion: s.conclusion, registro, de: r.head_branch, at: j.completed_at };
  }
  return null;
}
function kotlin(head, out, cambiadosDesde) {
  let kt = 'corre', pruebas = '';
  const di = (t) => { console.log(t); if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, t + '\n'); };
  try {
    const rk = base(head, 'kotlin', PASO_KT), r = rk && decideKotlin(cambiadosDesde(rk.head_sha));
    if (r && r.reusa) { kt = 'reusa'; di('Kotlin: REUSA el verde de ' + rk.head_branch + ' #' + rk.run_number + ' · ' + r.porque); }
    else {
      const b = baseKotlin(head);
      const e = !b ? { todo: 'sin revisión anterior en el camino' } : b.registro === null && b.conclusion !== 'cancelled' ? { todo: 'sin el registro de ' + b.de } :
        eligeKotlin(Object.assign({ ahora: Date.now(), cambiados: cambiadosDesde(b.sha), archivos: fs.readdirSync(path.join(ROOT, KT_DIR)), leer: lee, leerBase: (f) => { try { return sh('git show ' + b.sha + ':' + f); } catch (x) { return null; } } }, b));
      if (e.todo) di('Kotlin: corre TODO · ' + e.todo);
      else {
        di('SOLO LO ROJO · Kotlin: corren ' + e.corre.length + ' de ' + (e.corre.length + e.salta.length) + ' clases (base ' + b.de + ' #' + b.num + ')');
        e.corre.forEach((c) => console.log('  · ' + c.clase + ': ' + c.por));
        e.salta.forEach((x) => console.log(lineaVerde(x)));
        pruebas = e.corre.map((c) => '--tests ' + c.clase).join(' ');
      }
    }
  } catch (e) { console.log('::warning title=SIN REUSO::Kotlin: corre TODO (reuso: ' + causa(e) + ')'); kt = 'corre'; pruebas = ''; }
  out('kotlin', kt); out('pruebas', pruebas);
}

module.exports = { decideKotlin, sinPruebas };
if (require.main === module) main();
