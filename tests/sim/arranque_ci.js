// Coordinador 20-12 19:08 UTC (paro de 45 min de E3 rev/cafde09 y de S#6 a las 06:54): el push a rev/* NO lanzó el CI porque la
// cabeza solo tocaba NOVEDADES.md (paths-ignore de build-apk.yml: GitHub compara con la rama por defecto en una rama nueva).
// subir.js revisar ya no se fía del push: tras empujar, busca la ejecución de ESE sha; si en ~40 s no hay, la lanza a mano
// (workflow_dispatch sobre rev/<sha7>) y comprueba que arrancó; si a los 2 min sigue sin ejecución, sale con error ≠ 0.
// No despacha cuando el push ya la lanzó: una segunda ejecución del mismo ref cancela la primera (concurrency) y reuso_ci solo
// reaprovecha las de push. Uso: require('./arranque_ci').asegurar({ sha, rama }). Prueba: node tests/sim/arranque_ci.js
'use strict';
const { execSync } = require('child_process');
const REPO = 'maurizio-bot/nexo-app';
function ghReal(args) { return execSync('gh api ' + args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); }
function runsDe(sha, gh) {
  const j = JSON.parse(gh('"repos/' + REPO + '/actions/workflows/build-apk.yml/runs?head_sha=' + sha + '&per_page=10"'));
  return (j.workflow_runs || []).filter((r) => r.head_sha === sha);
}
function dormirReal(ms) { execSync('sleep ' + Math.ceil(ms / 1000)); }
// → { ok, run, despachado, motivo }
function asegurar(o) {
  const gh = o.gh || ghReal, dormir = o.dormir || dormirReal, ahora = o.ahora || Date.now;
  const espera = o.esperaPush || 40e3, plazo = o.plazo || 120e3, paso = o.paso || 10e3, t0 = ahora();
  let despachado = false;
  for (;;) {
    let rs = []; try { rs = runsDe(o.sha, gh); } catch (e) { /* red: se reintenta hasta el plazo */ }
    if (rs.length) return { ok: true, run: rs[0].id, evento: rs[0].event, despachado };
    const t = ahora() - t0;
    if (!despachado && t >= espera) {
      try { gh('-X POST repos/' + REPO + '/actions/workflows/build-apk.yml/dispatches -f ref=' + o.rama); despachado = true; }
      catch (e) { return { ok: false, despachado, motivo: 'workflow_dispatch falló: ' + String(e.message || e).split('\n')[0] }; }
    }
    if (t >= plazo) return { ok: false, despachado, motivo: 'sin ejecución del CI para ' + o.sha.slice(0, 7) + ' en ' + Math.round(plazo / 1000) + ' s' + (despachado ? ' (ni con workflow_dispatch)' : '') };
    dormir(paso);
  }
}
module.exports = { asegurar };
if (require.main === module) { // sin argumentos = la prueba (así la corre zona_estaticas)
  const fs = require('fs'), path = require('path');
  const sha = 'abcdef1234567890';
  function sim(cuandoPush, cuandoDisp, falla) { // ms en que aparece la ejecución tras push / tras despachar (null = nunca)
    let t = 0, td = null, posts = 0;
    const gh = (a) => {
      if (/dispatches/.test(a)) { posts++; if (falla) throw new Error('403'); td = t; return ''; }
      const hay = (cuandoPush != null && t >= cuandoPush) || (cuandoDisp != null && td != null && t >= td + cuandoDisp);
      return JSON.stringify({ workflow_runs: hay ? [{ id: 7, head_sha: sha, event: td != null && cuandoPush == null ? 'workflow_dispatch' : 'push' }] : [] });
    };
    const r = asegurar({ sha, rama: 'rev/abcdef1', gh, dormir: (ms) => { t += ms; }, ahora: () => t });
    return Object.assign(r, { posts });
  }
  const a = sim(5e3, null), b = sim(null, 5e3), c = sim(null, null), d = sim(null, null, true);
  const src = fs.readFileSync(path.join(__dirname, 'subir.js'), 'utf8');
  const r = {
    prueba: 'arranque_ci',
    A_push_lanza_sin_despachar: a.ok && a.posts === 0,
    B_paths_ignore_despacha_y_arranca: b.ok && b.posts === 1 && b.despachado,
    C_sin_ejecucion_2min_falla: !c.ok && c.posts === 1 && /120 s/.test(c.motivo),
    D_dispatch_negado_falla: !d.ok && /workflow_dispatch/.test(d.motivo),
    E_subir_lo_usa_en_revision: /require\('\.\/arranque_ci'\)\.asegurar\(/.test(src) && /arranque_ci[\s\S]{0,400}no\(/.test(src),
  };
  r.resultado = Object.keys(r).filter((k) => k !== 'prueba').every((k) => r[k] === true) ? 'OK' : 'FALLO';
  console.log('ARRANQUE_CI ' + JSON.stringify(r)); process.exit(r.resultado === 'OK' ? 0 : 1);
}
