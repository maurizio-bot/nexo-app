// 21-12 (dueño): `subir.js publicar <sha>` se negaba cada vez que NEXOCHAT avanzaba con herramientas o pruebas (S-6: #3576 y #3580
// verdes sin publicar; ~1 h por vuelta de CI). Regla del dueño: solo se niega si desde el verde cambió código de la APP (src/, plugins/,
// android/, package*.json… lo que no es tests/, tools/, docs/, .github/, .claude/ ni .md; NOVEDADES.md sí cuenta: va en la release).
// Camino real: la huella de la APP (huella.js) es la que comparan `subir.js publicar` (traeCodigo y «el árbol ya no es el revisado»)
// y el CI de NEXOCHAT (sello_ci.js mismosArbol: «este árbol salió VERDE en rev/*»).
// P1: encima del verde, un commit que solo toca tests/sim, tools, docs y .claude → mismosArbol lo reconoce (mismo árbol de app).
// P2: un commit que toca src/ → ya NO es el árbol revisado. P3: NOVEDADES.md también cuenta.
// P4 (B27, contraprueba): un push a NEXOCHAT que solo trae herramientas SIN [skip ci] ya no cae en «SUBIDO SIN REVISIÓN» sino que
//     casaría con el verde: sello_ci.sinCambioApp(antes) lo detecta (misma app que el NEXOCHAT anterior) → ni pruebas ni APK repetida.
'use strict';
const { execSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const SC = require('./sello_ci');
let fallos = 0;
const ok = (c, m) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) fallos++; };
const d = fs.mkdtempSync(path.join(os.tmpdir(), 'pubherr-'));
const g = (c) => execSync('git ' + c, { cwd: d, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
const w = (f, t) => { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), t); };
try {
  g('init -q'); g('config user.email t@t'); g('config user.name t');
  w('src/ui/a.js', 'a1'); w('tests/sim/ci.js', 'c1'); w('tests/sim/x.test.js', 'x1'); w('NOVEDADES.md', 'n1'); w('package.json', '{}');
  g('add -A'); g('commit -qm verde'); const verde = g('rev-parse HEAD').trim();
  w('tests/sim/ci.js', 'c2'); w('tests/sim/x.test.js', 'x2'); w('tools/h.cjs', 'h'); w('docs/COLA_S.md', 'q'); w('.claude/settings.json', '{}');
  g('add -A'); g('commit -qm herramientas');
  ok(typeof SC.sinCambioApp === 'function' && SC.sinCambioApp(d, verde) === true, 'P4 solo herramientas sobre el NEXOCHAT anterior: sin cambio de la app (no se publica otra APK igual)');
  ok(SC.mismosArbol(d, 10).shas.includes(verde), 'P1 NEXOCHAT con solo pruebas/herramientas/docs encima del verde: sigue siendo el árbol revisado');
  w('src/ui/a.js', 'a2'); g('add -A'); g('commit -qm app');
  ok(typeof SC.sinCambioApp === 'function' && SC.sinCambioApp(d, verde) === false, 'P4b con la app cambiada sí hay cambio');
  ok(!SC.mismosArbol(d, 10).shas.includes(verde), 'P2 con código de la app cambiado ya no es el árbol revisado');
  g('reset -q --hard HEAD~1'); w('NOVEDADES.md', 'n2'); g('add -A'); g('commit -qm nov');
  ok(!SC.mismosArbol(d, 10).shas.includes(verde), 'P3 NOVEDADES.md cambiado cuenta (va en la release)');
} finally { fs.rmSync(d, { recursive: true, force: true }); }
console.log('PUBHERR ' + JSON.stringify({ resultado: fallos ? 'FALLO' : 'OK', fallos }));
process.exit(fallos ? 1 : 0);
