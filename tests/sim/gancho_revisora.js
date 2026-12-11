// CANDADO DE LA REVISORA, parte 2 (docs/REVISORA.md §0, dueño 11-12). Gancho Stop: solo actúa en el contenedor de una revisora
// (existe .claude/rol_revisora, que la revisora crea al empezar; está en .gitignore). No deja cerrar el turno si:
//   1. no hay vuelta (node tests/sim/revisora_vuelta.js --ejecutor … [--accion …]) en los últimos VUELTA_MIN minutos;
//   2. la última vuelta tuvo alertas y no hay una vuelta posterior sin ellas o con acción apuntada (lo hace cumplir revisora_vuelta.js);
//   3. la vuelta tiene ATRASO y la misma acción que la anterior (repetir el mismo mensaje no es arreglar: escalar o parche de raíz).
// A diferencia de gancho_stop.js, frena hasta MAX_FRENOS veces seguidas en el mismo turno (no una sola): el dueño pidió obligar.
// Después deja pasar para no atrapar a la sesión, y lo apunta en builds/revisora.log como «cierre forzado» (lo ve la siguiente vuelta).
// Prueba: node tests/sim/revisora_vuelta.test.js
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const RV = require('./revisora_vuelta');
const ROOT = path.resolve(__dirname, '../..');
const VUELTA_MIN = 12, MAX_FRENOS = 3;

function motivos(vueltas, ahora) {
  const m = [];
  const u = vueltas[vueltas.length - 1], p = vueltas[vueltas.length - 2];
  if (!u || (ahora - new Date(u.t)) > VUELTA_MIN * 60000) m.push('Sin vuelta en ' + VUELTA_MIN + ' min: corre `node tests/sim/revisora_vuelta.js --ejecutor "…" [--accion "…"]` (tiempos desde GitHub + estado del ejecutor) y programa la siguiente con send_later (5 min si hay atraso, 10 si no).');
  else if (u.alertas.includes('atraso') && p && p.alertas.includes('atraso') && u.accion && u.accion === p.accion) m.push('ATRASO dos vueltas seguidas con la MISMA acción: no es arreglo. Mide la causa (zona, CI, ejecutor quieto), deja el arreglo de raíz (parche con prueba) o avisa al dueño en 1 línea.');
  return m;
}
module.exports = { motivos };

if (require.main === module) {
  if (!fs.existsSync(path.join(ROOT, '.claude/rol_revisora'))) process.exit(0);
  let ent = {}; try { ent = JSON.parse(fs.readFileSync(0, 'utf8') || '{}'); } catch (e) { /* */ }
  let vueltas = []; try { vueltas = fs.readFileSync(RV.LOG, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((v) => v.t); } catch (e) { /* */ }
  const m = motivos(vueltas, Date.now());
  const fF = path.join(os.tmpdir(), 'nexo_revisora_frenos_' + String(ent.session_id || 'x').replace(/[^\w-]/g, ''));
  let n = 0; try { n = Number(fs.readFileSync(fF, 'utf8')) || 0; } catch (e) { /* */ }
  if (!m.length) { try { fs.unlinkSync(fF); } catch (e) { /* */ } process.exit(0); }
  if (n >= MAX_FRENOS) {
    try { fs.appendFileSync(RV.LOG, JSON.stringify({ cierreForzado: new Date().toISOString(), motivos: m }) + '\n'); fs.unlinkSync(fF); } catch (e) { /* */ }
    process.exit(0);
  }
  try { fs.writeFileSync(fF, String(n + 1)); } catch (e) { /* */ }
  process.stderr.write('✗ CANDADO REVISORA (docs/REVISORA.md §0), freno ' + (n + 1) + '/' + MAX_FRENOS + ':\n- ' + m.join('\n- ') + '\n');
  process.exit(2);
}
