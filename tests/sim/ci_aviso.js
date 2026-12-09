// docs/REVISION.md paso 6 (bloqueo B4): tras `node tests/sim/subir.js revisar|publicar`, el turno NO se cierra hasta que el CI de esa APK salga verde o
// haya una revisión programada. Programar primero con send_later (~35 min, lo que tardan las 4 partes del CI) y luego anotarla aquí:
//   node tests/sim/ci_aviso.js <trigger_id>      (sin argumento: muestra el estado del CI de lo último subido)
// PORQUÉ: 04-12 la 3219 salió roja a las 16:52 y nadie la vio hasta las 19:13 (dueño: «2 horas perdidas»).
'use strict';
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const HU = require('./huella');
const ROOT = path.resolve(__dirname, '../..');
let sub = null; try { sub = JSON.parse(fs.readFileSync(HU.SUBIDA(ROOT), 'utf8')); } catch (e) { /* nada subido */ }
if (!sub) { console.log('No hay subida pendiente de vigilar.'); process.exit(0); }
// H1 (09-12): el mismo commit puede tener dos ejecuciones (la revisión en rev/* y la publicación en NEXOCHAT): se mira la de `rama`.
function estadoCI(sha, rama) {
  try {
    const j = JSON.parse(execSync("gh api 'repos/maurizio-bot/nexo-app/actions/runs?head_sha=" + sha + "&per_page=5'", { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 20000 }));
    const runs = (j.workflow_runs || []).filter((w) => !rama || w.head_branch === rama);
    const r = runs.find((w) => /apk/i.test(w.name || w.path || '')) || runs[0];
    if (!r) return { estado: 'sin_run' };
    return { estado: r.status === 'completed' ? (r.conclusion === 'success' ? 'verde' : 'rojo') : 'en_curso', run: r.run_number, url: r.html_url };
  } catch (e) { return { estado: 'desconocido' }; }
}
module.exports = { estadoCI };
if (require.main === module) {
  const e = estadoCI(sub.sha, sub.rama);
  console.log('Subida ' + sub.sha.slice(0, 7) + (sub.rama ? ' a ' + sub.rama : '') + ' (' + sub.at + '): CI ' + e.estado + (e.run ? ' #' + e.run : '') + (e.url ? ' ' + e.url : ''));
  const id = process.argv[2];
  if (id) {
    if (!/^trig_/.test(id)) { console.log('✗ Eso no es un trigger_id de send_later (trig_…).'); process.exit(1); }
    fs.writeFileSync(path.join(path.dirname(HU.SUBIDA(ROOT)), 'ci_aviso.json'), JSON.stringify({ sha: sub.sha, trigger: id, at: new Date().toISOString() }));
    console.log('✓ Revisión del CI anotada (' + id + ').');
  }
}
