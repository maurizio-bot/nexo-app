// 07-12 (dueño: «muchos errores… y siempre de lo mismo»): la 3245 cayó por un cambio hecho DESPUÉS de la revisión previa y subido sin
// volver a revisar. La huella es el contenido de todo lo que entra a la APK o a las pruebas (todo menos los .md que no son NOVEDADES);
// prepush.js la sella al salir en verde y subir.js se niega a subir si el árbol ya no es el revisado.
'use strict';
const { execSync } = require('child_process');
const path = require('path');
const crypto = require('crypto');
const ROOT = path.resolve(__dirname, '../..');
// 14-12 (coordinador: S2 #3392 verde perdió ~30 min por tools/ci_fallos.sh): tools/ no va en la APK; solo cuentan las herramientas
// que usan las pruebas o el CI (grep 'tools/' en tests/ y .github/). Si una prueba empieza a usar otra, va en esta lista.
const TOOLS_PRUEBAS = new Set(['tools/diag_analyze.cjs', 'tools/diag_reader.cjs', 'tools/pagina16k.py', 'tools/revisa_paquete.py']);
// 14-12 16:49 MX (dueño: «si ya una parte la tiene aprobada, no lo tiene que volver a hacer»): las herramientas de PROCESO (cómo se elige,
// se sube, se publica y se orquesta el CI) no cambian ni la APK ni lo que comprueba una prueba: un cambio en ellas en NEXOCHAT ya no
// invalida una rev/* verde y aprobada (S9 50dd9ff y k 039fb77 quedaron bloqueadas por prepush.js y el workflow sin fail-fast).
// Lo que define pruebas (ci.js, los escenarios, vectores, gemelos) SÍ cuenta.
const PROCESO = /^\.github\/|^tests\/sim\/(prepush|prepush_estado|zona|zona_mapa|subir|candado|ci_aviso|sello_ci|reuso_ci|solo_rojo|cobertura_baja|rev_descartes|es_app|huella|guardas|gancho_[a-z_]+|reanudar|solo_ci|espera|preflight|grafo_imports|docs_al_dia)\.js$/;
const cuenta = (f) => f && !/^tests\/sim\/builds\//.test(f) && !/^docs\//.test(f) && !(/\.md$/i.test(f) && f !== 'NOVEDADES.md')
  && !(/^tools\//.test(f) && !TOOLS_PRUEBAS.has(f)) && !PROCESO.test(f);
// 21-12 (dueño): para PUBLICAR solo cuenta la app (lo que entra en la APK, más NOVEDADES.md que va en la release): si NEXOCHAT avanzó
// solo con pruebas, herramientas, docs o .claude, el verde se publica tal cual (tests/sim/publicar_herramientas.js, PUBHERR).
const { noEsApp } = require('./es_app');
const esApp = (f) => !!f && (!noEsApp(f) || f === 'NOVEDADES.md');
function huella(root, filtro) {
  root = root || ROOT; filtro = filtro || cuenta;
  const files = execSync('git ls-files -co --exclude-standard', { cwd: root, encoding: 'utf8', maxBuffer: 64 << 20 }).split('\n').filter(filtro).sort();
  const fs = require('fs');
  const vivos = files.filter((f) => fs.existsSync(path.join(root, f)));
  const hs = vivos.length ? execSync('git hash-object --stdin-paths', { cwd: root, input: vivos.join('\n'), encoding: 'utf8', maxBuffer: 64 << 20 }).split('\n') : [];
  const h = crypto.createHash('sha1');
  vivos.forEach((f, i) => h.update(f + ' ' + hs[i] + '\n'));
  return h.digest('hex');
}
// H1 (09-12): la huella de un COMMIT sin carpeta de trabajo (los hash de git ls-tree son los mismos que da hash-object): es la que da
// huella() en un checkout limpio de ese commit. La usa el CI de NEXOCHAT para saber si su árbol ya salió verde en una revisión en rev/*.
function huellaDe(root, rev, filtro) {
  filtro = filtro || cuenta;
  const out = execSync('git ls-tree -r -z ' + rev, { cwd: root || ROOT, encoding: 'utf8', maxBuffer: 64 << 20 });
  const fil = out.split('\0').filter(Boolean).map((l) => { const t = l.indexOf('\t'); const m = l.slice(0, t).split(' '); return { f: l.slice(t + 1), tipo: m[1], h: m[2] }; })
    .filter((x) => x.tipo === 'blob' && filtro(x.f)).sort((a, b) => (a.f < b.f ? -1 : a.f > b.f ? 1 : 0));
  const h = crypto.createHash('sha1');
  fil.forEach((x) => h.update(x.f + ' ' + x.h + '\n'));
  return h.digest('hex');
}
// 08-12 (docs/REVISION.md): sello de ZONA (zona.js) por carpeta de trabajo: el commit de código exige que lo que hay en la carpeta pasó
// las pruebas de su zona; y lo que subió subir.js (para no cerrar el turno sin vigilar su CI).
// 09-12: `builds/` no se versiona; en un contenedor nuevo no existe y escribir ahí fallaba (subir.js ya había empujado). Se crea al pedir la ruta.
const enBuilds = (root, nombre) => { const d = path.join(root || ROOT, 'tests', 'sim', 'builds'); try { require('fs').mkdirSync(d, { recursive: true }); } catch (e) { /* solo lectura */ } return path.join(d, nombre); };
const ZONA = (root) => enBuilds(root, 'zona_sello.json');
const SUBIDA = (root) => enBuilds(root, 'subida.json');
const huellaApp = (root) => huella(root, esApp), huellaAppDe = (root, rev) => huellaDe(root, rev, esApp);
module.exports = { huella, huellaDe, huellaApp, huellaAppDe, esApp, cuenta, ROOT, ZONA, SUBIDA, SELLO: path.join(__dirname, 'builds', 'prepush_sello.json') };
if (require.main === module) console.log(huella());
