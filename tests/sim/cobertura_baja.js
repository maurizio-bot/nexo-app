// PROTOCOLO DE ZONA P1 (dueño 10-12, docs/parches/protocolo_zona.md): baja el MAPA DE COBERTURA más nuevo del CI (artefacto
// «mapa-cobertura» de la última corrida que lo tenga, en NEXOCHAT o rev/*) a tests/sim/builds/mapa_cobertura.json. Si ya está el
// de esa misma corrida no baja nada. Sin gh o sin red: sigue sin mapa (P1 solo mide; la elección de prepush.js no cambia).
// Uso: node tests/sim/cobertura_baja.js   ·   require('./cobertura_baja').baja() → { mapa, edadH, run } | null
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');
const REPO = 'maurizio-bot/nexo-app';
const DEST = path.join(__dirname, 'builds', 'mapa_cobertura.json');
const META = DEST.replace(/\.json$/, '.meta.json');

function baja() {
  const gh = (args, bin) => execFileSync('gh', args, { encoding: bin ? null : 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 28 });
  let art = null;
  try {
    const lista = JSON.parse(gh(['api', 'repos/' + REPO + '/actions/artifacts?name=mapa-cobertura&per_page=10']));
    art = (lista.artifacts || []).filter((a) => !a.expired).sort((a, b) => b.created_at.localeCompare(a.created_at))[0] || null;
  } catch (e) { /* sin gh o sin red */ }
  let meta = null; try { meta = JSON.parse(fs.readFileSync(META, 'utf8')); } catch (e) { /* primera vez */ }
  if (art && !(meta && meta.id === art.id && fs.existsSync(DEST))) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nx_mapa_'));
    try {
      fs.writeFileSync(path.join(tmp, 'm.zip'), gh(['api', 'repos/' + REPO + '/actions/artifacts/' + art.id + '/zip'], true));
      execFileSync('unzip', ['-o', '-q', path.join(tmp, 'm.zip'), '-d', tmp]);
      fs.mkdirSync(path.dirname(DEST), { recursive: true });
      fs.copyFileSync(path.join(tmp, 'mapa_cobertura.json'), DEST);
      meta = { id: art.id, run: art.workflow_run && art.workflow_run.id, rama: art.workflow_run && art.workflow_run.head_branch, creado: art.created_at };
      fs.writeFileSync(META, JSON.stringify(meta));
    } catch (e) { /* se queda el de antes, si hay */ } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  }
  if (!meta || !fs.existsSync(DEST)) return null;
  let mapa; try { mapa = JSON.parse(fs.readFileSync(DEST, 'utf8')); } catch (e) { return null; }
  return { mapa, edadH: (Date.now() - Date.parse(meta.creado)) / 3600e3, run: meta.run, rama: meta.rama };
}
module.exports = { baja, DEST };

if (require.main === module) {
  const r = baja();
  if (!r) { console.log('Sin mapa de cobertura (aún no hay artefacto «mapa-cobertura» o no hay gh/red).'); process.exit(0); }
  console.log('Mapa de cobertura: ' + Object.keys(r.mapa.pruebas || {}).length + ' pruebas, ' + Object.keys(r.mapa.funciones || {}).length +
    ' archivos de src · corrida ' + r.run + ' (' + r.rama + '), de hace ' + r.edadH.toFixed(1) + ' h → ' + DEST);
}
