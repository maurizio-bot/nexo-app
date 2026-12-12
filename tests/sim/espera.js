// B18 (10-12, causa medida): ÚNICA forma de esperar (zona, CI). Termina en cuanto pasa ALGO que pide actuar, no a los N minutos:
//   · la zona terminó (ya no corre `tests/sim/zona.js`; si se da --log, dice ✓/✗ con las 3 últimas líneas que importan);
//   · una corrida del CI que estaba en curso al empezar terminó (verde → «publícala YA»; roja → «arréglala de raíz»), o tiene ya un
//     trabajo rojo aunque siga corriendo (dueño 12-12: falla rápido, avisa YA);
//   · el tope (--max, 9 min por defecto: la herramienta corta a los 10). Al llegar al tope solo dice qué sigue corriendo.
// PORQUÉ: el 10-12 la sesión de trabajo esperó la zona con bucles de `sleep` de 9,5 min. El aviso del CI llegaba en medio y lo veía al
// acabar el bucle: publicó la pausa Bluetooth 19 min después del verde y vio la calma verde 13 min tarde. Además cada bucle volcaba
// el final del registro (0,4–3,6 KB) aunque nada hubiera cambiado. El gancho de Bash (B18) niega los bucles con `sleep`.
// Uso: node tests/sim/espera.js [--log <registro de la zona>] [--max <min>]
'use strict';
const { execSync } = require('child_process');
const fs = require('fs');
const argv = process.argv.slice(2);
const opt = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
const LOG = opt('--log');
const MAX_MS = Math.min(Number(opt('--max')) || 9, 9.5) * 60e3;
const REPO = 'maurizio-bot/nexo-app';
const sh = (c) => { try { return execSync(c, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch (e) { return ''; } };
// solo un proceso `node …zona.js` de verdad (no el bash que lo lanzó, cuya línea de órdenes también dice «zona.js»)
const zonaCorre = () => sh('ps -eo pid=,args=').split('\n').some((l) => { const t = l.trim().split(/\s+/); return /(^|\/)node$/.test(t[1] || '') && /(^|\/)zona\.js$/.test(t[2] || ''); });
const corridas = () => { try { return JSON.parse(sh("gh api 'repos/" + REPO + "/actions/runs?per_page=10'") || '{}').workflow_runs || []; } catch (e) { return []; } };
// el primer trabajo (y su paso) ya en rojo de una corrida en curso, o null
function trabajoRojo(id) {
  let jobs = []; try { jobs = JSON.parse(sh("gh api 'repos/" + REPO + "/actions/runs/" + id + "/jobs?per_page=50'") || '{}').jobs || []; } catch (e) { return null; }
  const j = jobs.find((x) => x.conclusion === 'failure') || jobs.find((x) => (x.steps || []).some((st) => st.conclusion === 'failure'));
  if (!j) return null;
  const st = (j.steps || []).find((x) => x.conclusion === 'failure');
  return j.name + (st ? ' · ' + st.name : '');
}
const hora = (d) => new Date(d).toLocaleTimeString('es-MX', { timeZone: 'America/Mexico_City', hour: '2-digit', minute: '2-digit' });
function finZona() {
  if (!LOG) return '';
  let t = ''; try { t = fs.readFileSync(LOG, 'utf8'); } catch (e) { return ' (no pude leer ' + LOG + ')'; }
  const l = t.split('\n').filter((x) => /ZONA EN|✗|FALLO|Pruebas elegidas|SIN MAPA/.test(x)).slice(-3).map((x) => '  ' + x.slice(0, 200));
  return l.length ? '\n' + l.join('\n') : '';
}

const t0 = Date.now(), zona0 = zonaCorre();
const enCurso = new Map(corridas().filter((r) => r.status !== 'completed').map((r) => [r.id, r]));
console.log('Espero (máx. ' + Math.round(MAX_MS / 60e3) + ' min): ' + (zona0 ? 'zona' : 'sin zona') + (enCurso.size ? ' · CI en curso: ' +
  [...enCurso.values()].map((r) => r.head_branch + ' #' + r.run_number).join(', ') : ' · sin CI en curso'));
if (!zona0 && !enCurso.size) { console.log('Nada que esperar.' + finZona()); process.exit(0); }
let ultimoCI = 0;
for (;;) {
  execSync('sleep 20');
  if (zona0 && !zonaCorre()) { console.log('→ La zona terminó.' + finZona()); process.exit(0); }
  if (enCurso.size && Date.now() - ultimoCI >= 60e3) {
    ultimoCI = Date.now();
    for (const r of corridas()) {
      if (!enCurso.has(r.id) || r.status !== 'completed') continue;
      const s7 = r.head_sha.slice(0, 7), rev = /^rev\//.test(r.head_branch);
      const sig = r.conclusion === 'success'
        ? (rev ? 'VERDE → publícala YA: `node tests/sim/subir.js publicar ' + s7 + '` (antes de mandar otra a revisar, B17)' : 'VERDE → APK publicada: NOVEDADES al historial y TRASPASO')
        : r.conclusion.toUpperCase() + ' → `node tests/sim/ci_aviso.js` dice qué prueba y «porque:»; arreglo de raíz (roja antes) o revert';
      console.log('→ CI ' + r.head_branch + ' #' + r.run_number + ' terminó ' + hora(r.updated_at) + ': ' + sig + (zona0 ? ' (la zona sigue corriendo)' : ''));
      process.exit(0);
    }
    // FALLA RÁPIDO (dueño 12-12: #3306 falló Kotlin a las 18:37 y se supo 19:10): un trabajo ya rojo en una corrida que sigue → avisa YA
    for (const id of enCurso.keys()) {
      const rojo = trabajoRojo(id);
      if (!rojo) continue;
      const r = enCurso.get(id);
      console.log('→ CI ' + r.head_branch + ' #' + r.run_number + ' ROJO TEMPRANO (fail-fast corta las demás partes): ' + rojo + ' → `node tests/sim/ci_aviso.js` dice qué y «porque:»; rojo = REVERTIR en el acto (dueño 12-12 20:05) y el arreglo de raíz aparte. Las partes que ya salieron verdes se reusan al volver a subir (reuso_ci.js)' + (zona0 ? ' (la zona sigue corriendo)' : ''));
      process.exit(0);
    }
  }
  if (Date.now() - t0 >= MAX_MS) {
    console.log('… ' + Math.round(MAX_MS / 60e3) + ' min sin cambios' + (zona0 ? ' · la zona sigue' : '') + (enCurso.size ? ' · CI aún en curso' : '') + '. Vuelve a llamar espera.js (o trabaja el paquete siguiente).');
    process.exit(0);
  }
}
