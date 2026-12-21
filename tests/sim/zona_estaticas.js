// A15 15-12 (coordinador 19:19, rojo #3507: NetBg.kt de 1001 líneas ya COMMITEADO; zona solo mira lo sin commit y no la vio):
// las pruebas estáticas baratas (tamaño de archivos, nombres sin definir) corren SIEMPRE en zona.js, haya o no código sin commit.
// Uso desde zona.js: require('./zona_estaticas').correr(ROOT) → { ok, fallos:[nombre] }. Prueba: node zona_estaticas.js --prueba
'use strict';
const path = require('path');
const { spawnSync } = require('child_process');
const LISTA = ['tamano.js', 'undef.js', 'frenotope.js', 'arranque_ligero.js', 'arranque_ci.js', 'aprobaciones.js']; // lo barato (<2 s) que ha tirado el CI por no verse en local
function correr(root, lista, dir) {
  const fallos = [];
  for (const t of (lista || LISTA)) {
    const r = spawnSync(process.execPath, [path.join(dir || __dirname, t)], { cwd: root, encoding: 'utf8', timeout: 60e3 });
    if (r.status !== 0) { fallos.push(t); console.log('✗ estática ' + t + ':\n' + ((r.stdout || '') + (r.stderr || '')).split('\n').filter(Boolean).slice(-6).join('\n')); }
    else console.log('✓ estática ' + t);
  }
  return { ok: fallos.length === 0, fallos };
}
module.exports = { correr, LISTA };
if (require.main === module && process.argv.includes('--prueba')) {
  const fs = require('fs'), os = require('os');
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'zest-'));
  fs.writeFileSync(path.join(d, 'bien.js'), 'process.exit(0);'); fs.writeFileSync(path.join(d, 'mal.js'), 'console.log("1001 líneas"); process.exit(1);');
  const a = correr(d, ['bien.js'], d), b = correr(d, ['bien.js', 'mal.js'], d);
  const src = fs.readFileSync(path.join(__dirname, 'zona.js'), 'utf8');
  const enZona = /zona_estaticas/.test(src) && !/if \(cambios\.length\) \{[^}]*zona_estaticas/s.test(src);
  const r = { prueba: 'zona_estaticas', verde_ok: a.ok, rojo_detectado: !b.ok && b.fallos.join() === 'mal.js', lista_real: LISTA.every((t) => fs.existsSync(path.join(__dirname, t))), zona_siempre: enZona };
  r.resultado = r.verde_ok && r.rojo_detectado && r.lista_real && r.zona_siempre ? 'OK' : 'FALLO';
  console.log('ZONA_ESTATICAS ' + JSON.stringify(r)); process.exit(r.resultado === 'OK' ? 0 : 1);
}
