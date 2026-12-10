#!/usr/bin/env node
// H2 (docs/REVISION.md «Registro de inestables», 09-12): cuenta las pruebas que el CI marcó «≈ INESTABLE» (fallaron con carga y
// pasaron solas al repetirlas, ci.js) en los últimos N días (7 por omisión) y deja la cuenta en tests/sim/inestables.json.
// La que sale 2 veces o más entra a la cola como paquete (regla 4: esperar hechos, no segundos).
// Se lee de los registros del CI por la API (el CI no hace commits), así cuenta lo de NEXOCHAT y lo de rev/*.
// Uso: node tests/sim/inestables.js [--dias 7]
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const REPO = process.env.NX_REPO || 'maurizio-bot/nexo-app';
const dArg = process.argv.indexOf('--dias');
const DIAS = dArg > 0 ? Number(process.argv[dArg + 1]) || 7 : 7;
const gh = (ruta) => execFileSync('gh', ['api', ruta], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });

// Líneas «≈ INESTABLE (pasa sola, falló con carga): <nombre> (N s) · antes: <fallos>» → { nombre, antes }
function deLineas(texto) {
  const out = [];
  for (const l of String(texto).split('\n')) {
    const m = /≈ INESTABLE \(pasa sola, falló con carga\): (.*) \(\d+ s\) · antes: (.*)$/.exec(l);
    if (m) out.push({ nombre: m[1].trim(), antes: m[2].trim().slice(0, 200) });
  }
  return out;
}

// Cuenta por prueba: { nombre: { veces, ultimas: [{ run, at, antes }] } }, de mayor a menor
function contar(hallazgos) {
  const c = {};
  for (const h of hallazgos) {
    const e = c[h.nombre] || (c[h.nombre] = { veces: 0, ultimas: [] });
    e.veces++;
    e.ultimas.push({ run: h.run, at: h.at, antes: h.antes });
  }
  return Object.fromEntries(Object.entries(c).sort((a, b) => b[1].veces - a[1].veces));
}

function main() {
  const desde = new Date(Date.now() - DIAS * 864e5).toISOString().slice(0, 10);
  const hallazgos = [];
  let runs = 0, trabajos = 0;
  for (let page = 1; page <= 10; page++) {
    const r = JSON.parse(gh(`repos/${REPO}/actions/runs?created=>=${desde}&per_page=100&page=${page}`)).workflow_runs || [];
    for (const run of r) {
      if (run.status !== 'completed') continue;
      runs++;
      const jobs = JSON.parse(gh(`repos/${REPO}/actions/runs/${run.id}/jobs?per_page=100`)).jobs || [];
      for (const j of jobs) {
        if (!(j.steps || []).some((s) => s.name === 'Pruebas del simulador' && s.conclusion && s.conclusion !== 'skipped')) continue;
        trabajos++;
        let log = '';
        try { log = gh(`repos/${REPO}/actions/jobs/${j.id}/logs`); } catch (e) { continue; } // registro caducado
        for (const h of deLineas(log)) hallazgos.push(Object.assign(h, { run: run.run_number, at: run.created_at }));
      }
    }
    if (r.length < 100) break;
  }
  const cuenta = contar(hallazgos);
  const salida = { generado: new Date().toISOString(), dias: DIAS, ejecuciones: runs, trabajos_con_pruebas: trabajos, inestables: cuenta };
  // B13 (10-12): el gancho de inicio la corre una vez al día con --salida en builds/ (ignorado: no ensucia el árbol)
  const sArg = process.argv.indexOf('--salida');
  fs.writeFileSync(sArg > 0 ? process.argv[sArg + 1] : path.join(__dirname, 'inestables.json'), JSON.stringify(salida, null, 2) + '\n');
  const cola = Object.entries(cuenta).filter(([, e]) => e.veces >= 2);
  console.log(`${runs} ejecuciones del CI en ${DIAS} días (${trabajos} trabajos con pruebas): ${Object.keys(cuenta).length} prueba(s) inestable(s).`);
  for (const [n, e] of Object.entries(cuenta)) console.log((e.veces >= 2 ? '→ A LA COLA ' : '  ') + '×' + e.veces + ' ' + n.slice(0, 140));
  if (!cola.length) console.log('Ninguna con 2 o más: nada nuevo a la cola.');
}

if (require.main === module) main();
module.exports = { deLineas, contar };
