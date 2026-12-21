// FOCO 23 · 3 y orden del dueño (e) (20-12, «nada se prueba dos veces»): ¿puede `subir.js revisar` lanzar este árbol a rev/*?
// runs = ejecuciones de los commits con la MISMA huella de árbol que HEAD (sello_ci.mismosArbol + runsGh). Verde → publicar, no relanzar;
// en curso → esperar su aviso; rojo sin verde → el arreglo va en un commit NUEVO que cambie el árbol (con la huella nueva sí sale).
'use strict';
const FLUJO = require('./sello_ci').FLUJO;
function decidir(runs) {
  const rev = (runs || []).filter((r) => /^rev\//.test(r.head_branch || '') && (!r.path || r.path === FLUJO));
  const v = rev.find((r) => r.status === 'completed' && r.conclusion === 'success');
  if (v) return { ok: false, motivo: 'este árbol ya tiene CI verde (' + v.head_branch + ' #' + v.run_number + '): no se relanza; publica con `node tests/sim/subir.js publicar ' + String(v.head_sha || '').slice(0, 7) + '` (FOCO 23 · 3)' };
  const c = rev.find((r) => r.status !== 'completed');
  if (c) return { ok: false, motivo: 'ya hay una revisión de este árbol en curso (' + c.head_branch + ' #' + c.run_number + '): espera su aviso, no la dupliques (FOCO 23)' };
  const r = rev.find((x) => x.status === 'completed' && x.conclusion && x.conclusion !== 'success' && x.conclusion !== 'cancelled');
  if (r) return { ok: false, motivo: 'este árbol ya salió ROJO (' + r.head_branch + ' #' + r.run_number + '): causa raíz y arreglo en un commit NUEVO que cambie el árbol; nada de relanzar igual (FOCO 23 · 4)' };
  return { ok: true };
}
// Pregunta a GitHub (runsDe de sello_ci) por las ejecuciones de todos los commits con la huella de HEAD
async function runsMismoArbol(root, n, runsDe) {
  const m = require('./sello_ci').mismosArbol(root, n), out = [];
  for (const s of m.shas) out.push(...(await runsDe(s)));
  return out;
}
module.exports = { decidir, runsMismoArbol };
