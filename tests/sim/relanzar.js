// FOCO 23 · 3 y orden del dueño (e) (20-12, «nada se prueba dos veces»): ¿puede `subir.js revisar` lanzar este árbol a rev/*?
// runs = ejecuciones de los commits con la MISMA huella de árbol que HEAD (sello_ci.mismosArbol + runsGh). Verde → publicar, no relanzar;
// en curso → esperar su aviso; rojo sin verde → el arreglo va en un commit NUEVO que cambie el árbol (con la huella nueva sí sale).
'use strict';
const FLUJO = require('./sello_ci').FLUJO;
// Dueño 22-12 (textual): «después de una revisión en rojo, se puede repetir si se corrigieron los archivos de todas las pruebas que fallaron.
// Sin cambios, se sigue negando.» previo = rojoPrevio de ESTE árbol; cambiados = archivos desde su sha. Rojas sin identificar → se niega.
// Dueño 30-12 («Si»): también las pruebas Kotlin (del registro de gradle); su «guion» es su archivo, y también hay que haberlo corregido.
const KT = 'tests/kotlin/src/test/kotlin/', esKt = (p) => String(p).startsWith(KT);
function faltanPorCorregir(ultima, previo, cambiados) { // → null si no se sabe qué salió rojo
  if (!previo || previo.desconocidas || !(previo.rojas || []).length || previo.run !== ultima.run_number) return null;
  return previo.rojas.filter((p) => !(cambiados || []).includes(esKt(p) ? p : 'tests/sim/' + p));
}
function decidir(runs, previo, cambiados) {
  const rev = (runs || []).filter((r) => /^rev\//.test(r.head_branch || '') && (!r.path || r.path === FLUJO));
  const v = rev.find((r) => r.status === 'completed' && r.conclusion === 'success');
  if (v) return { ok: false, motivo: 'este árbol ya tiene CI verde (' + v.head_branch + ' #' + v.run_number + '): no se relanza; publica con `node tests/sim/subir.js publicar ' + String(v.head_sha || '').slice(0, 7) + '` (FOCO 23 · 3)' };
  const c = rev.find((r) => r.status !== 'completed');
  if (c) return { ok: false, motivo: 'ya hay una revisión de este árbol en curso (' + c.head_branch + ' #' + c.run_number + '): espera su aviso, no la dupliques (FOCO 23)' };
  const rs = rev.filter((x) => x.status === 'completed' && x.conclusion && x.conclusion !== 'success' && x.conclusion !== 'cancelled'), r = rs[0];
  const falta = r ? faltanPorCorregir(rs.reduce((a, b) => (b.run_number > a.run_number ? b : a)), previo, cambiados) : null;
  if (falta && !falta.length) return { ok: true };
  if (r) return { ok: false, motivo: 'este árbol ya salió ROJO (' + r.head_branch + ' #' + r.run_number + '): causa raíz y arreglo en un commit NUEVO que cambie el árbol; nada de relanzar igual (FOCO 23 · 4)' + (falta ? '; o corrige también las pruebas rojas que faltan: ' + falta.join(', ') : '') };
  return { ok: true };
}
// Pregunta a GitHub (runsDe de sello_ci) por las ejecuciones de todos los commits con la huella de HEAD
async function runsMismoArbol(root, n, runsDe) {
  const m = require('./sello_ci').mismosArbol(root, n), out = [];
  for (const s of m.shas) out.push(...(await runsDe(s)));
  return out;
}
// FOCO 23 · 4 (e2, revisora 21-12): tras un rev rojo el arreglo tiene que tocar lo rojo. rojas = archivos de prueba rojos;
// cambiados = archivos desde el sha rojo; mapa = mapa de cobertura (pruebas[prueba][archivo src]). Sin mapa, sin rojas conocidas o
// con una roja fuera del mapa: no se niega (mejor dejar pasar que trabar sin datos).
function tocaRojo(rojas, cambiados, mapa, srcDe) { // srcDe(prueba) → su código: lo que lee por fs (NOVEDADES.md…) no sale en la cobertura JS
  if (!mapa || !mapa.pruebas || !(rojas || []).length) return { ok: true };
  rojas = rojas.filter((p) => !esKt(p)); if (!rojas.length) return { ok: true }; // las de Kotlin no están en el mapa
  const ch = new Set((cambiados || []).map((f) => String(f).replace(/^\.\//, '')));
  for (const p of rojas) {
    const e = mapa.pruebas[p];
    if (!e) return { ok: true };
    if (ch.has('tests/sim/' + p) || Object.keys(e).some((f) => ch.has(f) || [...ch].some((c) => c.endsWith('/' + f)))) return { ok: true };
    let src = ''; try { src = srcDe ? String(srcDe(p) || '') : ''; } catch (x) { src = ''; }
    if (src && [...ch].some((c) => !/\.(js|cjs|mjs|ts)$/.test(c) && src.includes("'" + c.split('/').pop() + "'"))) return { ok: true };
    // dueño 23-12: la roja recorre TODO src/ leyéndolo (no sale en la cobertura): cuenta un cambio en un .js de src/
    if (/readdirSync/.test(src) && /path\.join\([^()]*'src'\)/.test(src) && [...ch].some((c) => /^src\/.*\.js$/.test(c))) return { ok: true };
  }
  return { ok: false, motivo: 'el commit nuevo no toca nada de lo que ejecutan las pruebas rojas (' + rojas.join(', ') + '): relanzar así repite el rojo (FOCO 23 · 4); el arreglo va donde está la causa' };
}
// e2 parte 2: rojas de un rev rojo, del log de sus trabajos fallidos. ci.js escribe «--- <nombre> (final de la salida) ---» por cada
// prueba que quedó roja (también sola); el nombre se cruza con ci.js (ciSrc) para sacar su guion (args[0], la clave del mapa).
function rojasDeLog(log, ciSrc) { return leerRojas(log, ciSrc).rojas; }
function leerRojas(log, ciSrc) { // sinId: hay una roja que no está en ci.js, o el registro no nombra ninguna
  const porNombre = new Map(), re = /name: '((?:[^'\\]|\\.)*)'[^\n]*?args: \['([^']+)'/g;
  let m; while ((m = re.exec(ciSrc || ''))) porNombre.set(m[1].replace(/\\(.)/g, '$1'), m[2]);
  const out = []; let sinId = false; const rl = /^(?:.*?Z )?--- (.+) \(final de la salida\) ---\s*$/gm;
  while ((m = rl.exec(log || ''))) { const g = porNombre.get(m[1]); if (!g) sinId = true; else if (!out.includes(g)) out.push(g); }
  const kt = [...String(log || '').matchAll(/^(?:\S+Z )?([A-Z]\w*) > \S.* FAILED\s*$/gm)].map((x) => x[1]), res = /^(?:\S+Z )?\d+ tests completed, (\d+) failed/m.exec(log || '');
  if ((kt.length || res) && !(res && Number(res[1]) === kt.length)) sinId = true; // no cuadra con el resumen de gradle: no se sabe
  for (const c of kt) if (!out.includes(KT + c + '.kt')) out.push(KT + c + '.kt');
  return { rojas: out, sinId: sinId || !out.length };
}
// El último rev/* ROJO (por fecha) entre los commits de la rama (shas, sin HEAD) y sus rojas. io = { runsDe(sha), jobsDe(runId),
// logDe(jobId), ciSrc }. Sin rojo → null.
async function rojoPrevio(shas, io) {
  let ult = null;
  for (const s of shas || []) for (const r of await io.runsDe(s)) {
    if (!/^rev\//.test(r.head_branch || '') || (r.path && r.path !== FLUJO) || r.status !== 'completed' || r.conclusion !== 'failure') continue;
    if (!ult || String(r.created_at) > String(ult.created_at)) ult = r;
  }
  if (!ult) return null;
  const rojas = []; let desconocidas = false;
  for (const j of await io.jobsDe(ult.id)) {
    if (j.conclusion === 'timed_out' || j.conclusion === 'cancelled') desconocidas = true; // cortado: no se sabe qué faltó
    if (j.conclusion !== 'failure') continue;
    const l = leerRojas(await io.logDe(j.id), io.ciSrc); if (l.sinId) desconocidas = true;
    for (const g of l.rojas) if (!rojas.includes(g)) rojas.push(g);
  }
  return Object.assign({ sha: ult.head_sha, run: ult.run_number, rojas }, desconocidas ? { desconocidas } : {});
}
module.exports = { decidir, runsMismoArbol, tocaRojo, rojasDeLog, rojoPrevio };
