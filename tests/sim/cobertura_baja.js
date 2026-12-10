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

// 10-12 (B16, causa medida): el ZIP del artefacto lo sirve GitHub desde su almacén (productionresultssa*.blob.core.windows.net), que la
// red de las sesiones NO alcanza (403). Por eso prepush.js NUNCA tuvo mapa desde el 10-12: eligió con la regla D (244 de 549 pruebas
// para 2 archivos) y cada zona de archivos comunes tardó ~65 min. Ahora el CI deja el mapa también en la rama `mapa-cobertura` (un
// solo commit, se reemplaza) y se baja por git, que sí llega. El artefacto queda de respaldo.
const RAMA = process.env.NX_MAPA_RAMA || 'mapa-cobertura';
const ROOT = path.resolve(__dirname, '../..');
function desdeGit() {
  const git = (args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 28, timeout: 90000 });
  try {
    git(['fetch', '-q', 'origin', '+refs/heads/' + RAMA + ':refs/remotes/origin/' + RAMA]);
    const sha = git(['rev-parse', 'origin/' + RAMA]).trim();
    let meta = null; try { meta = JSON.parse(fs.readFileSync(META, 'utf8')); } catch (e) { /* primera vez */ }
    if (!(meta && meta.id === 'git:' + sha && fs.existsSync(DEST))) {
      const txt = git(['show', 'origin/' + RAMA + ':mapa_cobertura.json']);
      JSON.parse(txt); // que sea un mapa entero antes de reemplazar el de antes
      let m = {}; try { m = JSON.parse(git(['show', 'origin/' + RAMA + ':meta.json'])); } catch (e) { /* sin meta */ }
      fs.mkdirSync(path.dirname(DEST), { recursive: true });
      fs.writeFileSync(DEST, txt);
      fs.writeFileSync(META, JSON.stringify({ id: 'git:' + sha, run: m.run, rama: m.rama, creado: m.creado || git(['show', '-s', '--format=%cI', 'origin/' + RAMA]).trim() }));
    }
    return true;
  } catch (e) { return false; }
}
function baja() {
  if (desdeGit()) return leer();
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
  return leer();
}
function leer() {
  let meta = null; try { meta = JSON.parse(fs.readFileSync(META, 'utf8')); } catch (e) { /* sin meta */ }
  if (!meta || !fs.existsSync(DEST)) return null;
  let mapa; try { mapa = JSON.parse(fs.readFileSync(DEST, 'utf8')); } catch (e) { return null; }
  return { mapa, edadH: (Date.now() - Date.parse(meta.creado)) / 3600e3, run: meta.run, rama: meta.rama };
}
module.exports = { baja, DEST, RAMA };

if (require.main === module) {
  const r = baja();
  if (!r) { console.log('✗ Sin mapa de cobertura: ni la rama «' + RAMA + '» ni el artefacto (sin red, o el CI aún no lo dejó). La zona elegirá con la regla D: mucho más lenta.'); process.exit(1); }
  console.log('Mapa de cobertura: ' + Object.keys(r.mapa.pruebas || {}).length + ' pruebas, ' + Object.keys(r.mapa.funciones || {}).length +
    ' archivos de src · corrida ' + r.run + ' (' + r.rama + '), de hace ' + r.edadH.toFixed(1) + ' h → ' + DEST);
}
