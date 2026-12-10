// Gancho SessionStart (dueño 08-12): al arrancar, la sesión lee los pasos de docs/REVISION.md que los bloqueos hacen cumplir.
// H3 (dueño 09-12, B9/B10): y además el reloj (horas desde la última APK verde) y, al reanudar, el contexto ya usado.
'use strict';
console.log('REVISIÓN ESTÁNDAR (docs/REVISION.md; los ganchos la hacen cumplir): 1 preflight · 2 tras cada cambio `node tests/sim/zona.js` en verde ANTES del commit (si no, el commit se niega) · 3 commit + push a tu rama al momento · 4 antes de APK: NOVEDADES y `node tests/sim/subir.js revisar` (todas las pruebas en el CI, rama rev/*) · 5 en verde, publicar SOLO con `node tests/sim/subir.js publicar` · 6 tras cada uno, send_later ~35 min + `node tests/sim/ci_aviso.js <trigger_id>`; rojo = arreglar ya (tren: el paquete siguiente mientras revisa) · 7 no se cierra el turno con código sin subir ni CI sin vigilar. Una sola sesión toca código.');
try {
  const S = require('./gancho_stop');
  let j = {}; try { j = JSON.parse(require('fs').readFileSync(0, 'utf8') || '{}'); } catch (e) { /* sin entrada */ }
  console.log(S.reloj().texto);
  const c = S.contexto(j.transcript_path ? S.tokensTranscripcion(j.transcript_path) : null);
  if (c.nivel) console.log(c.texto);
} catch (e) { /* el aviso nunca impide arrancar */ }
// B1 (10-12): subida.json no viaja entre sesiones: la sesión nueva pregunta a GitHub qué CI está en curso o rojo para vigilarlo.
try {
  const CA = require('./ci_aviso'), ahora = Date.now();
  const runs = CA.corridas(() => JSON.parse(require('child_process').execSync("gh api 'repos/maurizio-bot/nexo-app/actions/runs?per_page=60'", { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 8000 })));
  const p = CA.pendientesGitHub(runs, ahora);
  if (p.length) console.log('CI que vigilar (B1): ' + p.map((x) => x.rama + ' #' + x.run + ' ' + (x.estado === 'rojo' ? 'ROJO (arreglar ya)' : 'en curso, faltan ~' + CA.falta(runs, x.tipo, x.inicio, ahora).faltan + ' min')).join(' · ') +
    '. Vigílalo: send_later + `node tests/sim/ci_aviso.js <trigger_id>`.');
} catch (e) { /* sin red: nada */ }
// B13 (10-12): inestables.js una vez al día, en segundo plano (lee registros del CI: tarda); al arrancar se dice cuáles reinciden (≥ 2 en
// 7 días): esas entran a la Cola para arreglarlas de raíz (regla 4: esperar hechos, no segundos).
try {
  const fs = require('fs'), path = require('path'), f = path.join(__dirname, 'builds', 'inestables_hoy.json');
  let j = null; try { j = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { /* aún no */ }
  if (!j || Date.now() - Date.parse(j.generado) > 20 * 3600000) {
    fs.mkdirSync(path.dirname(f), { recursive: true });
    require('child_process').spawn(process.execPath, [path.join(__dirname, 'inestables.js'), '--salida', f], { detached: true, stdio: 'ignore' }).unref();
  }
  const rein = j ? Object.entries(j.inestables || {}).filter(([, e]) => e.veces >= 2) : [];
  if (rein.length) console.log('Inestables que reinciden (B13, ' + j.generado.slice(0, 10) + '): ' + rein.map(([k, e]) => k.slice(0, 50) + '… ×' + e.veces).join(' · ') + '. Van a la Cola.');
} catch (e) { /* nunca impide arrancar */ }
