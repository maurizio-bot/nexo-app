// 16-12 (rojo #3526 en NEXOCHAT 0e71c14): el diseño F22 (solo docs/) llegó a NEXOCHAT sin [skip ci]; el job «sello» no halló
// revisión verde del árbol y salió rojo. Causa raíz: el CI dependía de que cada sesión recordara «[skip ci]». Arreglo: build-apk.yml
// salta solo los push que SOLO tocan documentos (paths-ignore), con la misma regla que noEsApp (es_app.js). Esta prueba lo vigila.
'use strict';
const fs = require('fs');
const path = require('path');
const { noEsApp } = require('./es_app');
const yml = fs.readFileSync(path.resolve(__dirname, '../../.github/workflows/build-apk.yml'), 'utf8');
let fallos = 0;
const ok = (c, m) => { if (c) console.log('✓ ' + m); else { fallos++; console.log('✗ ' + m); } };
const pushBloque = (yml.match(/\n {2}push:\n((?: {4}.*\n)+)/) || [])[1] || '';
const m = pushBloque.match(/^ {4}paths-ignore:\s*\[([^\]]*)\]/m);
const pats = m ? m[1].split(',').map((s) => s.trim().replace(/^'|'$/g, '')) : [];
ok(pats.includes('docs/**'), 'D1 push con solo docs/ no lanza el CI (paths-ignore docs/**)');
ok(pats.includes('**.md'), 'D2 push con solo *.md (TRASPASO.md, docs) no lanza el CI (paths-ignore **.md)');
// D3: nada de lo que se salta es app (si se saltara código, una APK podría publicarse sin pruebas)
const casa = (f, p) => new RegExp('^' + p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*/g, '§').replace(/\*/g, '[^/]*').replace(/§/g, '.*') + '$').test(f);
const ejemplos = ['docs/APROBACIONES.md', 'TRASPASO.md', 'docs/diseños_grandes/F22_salto_wd_reles.md', 'NOVEDADES.md', 'docs/x/y.txt',
  'src/ui/ble_relay.js', 'plugins/nexo-ble/android/src/main/java/A.kt', 'tests/sim/ci.js', 'package.json', '.github/workflows/build-apk.yml'];
const malos = ejemplos.filter((f) => pats.some((p) => casa(f, p)) && !noEsApp(f));
ok(pats.length > 0 && malos.length === 0, 'D3 lo que se salta nunca es código de la app' + (malos.length ? ': ' + malos.join(', ') : ''));
ok(!pats.some((p) => casa('src/ui/ble_relay.js', p) || casa('tests/sim/ci.js', p)), 'D4 código y pruebas siguen lanzando el CI');
ok(/branches:\s*\[NEXOCHAT, 'rev\/\*\*'\]/.test(pushBloque), 'D5 siguen las ramas NEXOCHAT y rev/**');
// D6 (20-12, rev/5a34f3a sin CI): rama rev/* NUEVA cuya cabeza es un merge de NEXOCHAT que solo trajo docs → GitHub evalúa
// paths-ignore con el diff de la cabeza contra su primer padre y salta TODO el push (0 runs); y si ese sha ya estaba en otra rama de
// origin (rev/cd4b543: la rama claude/ ya empujada), el push no trae commits nuevos y tampoco corre. subir.js debe negar las dos.
let CC = null; try { CC = require('./cabeza_ci'); } catch (e) { /* sin módulo: rojo */ }
ok(!!CC && CC.saltaCI(['TRASPASO.md', 'docs/APROBACIONES.md']) === true, 'D6a cabeza solo-docs: el CI se saltaría');
ok(!!CC && CC.saltaCI(['docs/a.md', 'src/ui/x.js']) === false, 'D6b cabeza con código: el CI corre');
ok(!!CC && CC.saltaCI([]) === true, 'D6c cabeza vacía (commit sin archivos): también se salta (todos sus 0 archivos «casan»)');
ok(!!CC && CC.saltaCI(['src/ui/x.js'], ['claude/s20-s6']) === true, 'D6e el sha ya está en otra rama de origin: el push de rev/* no trae commits nuevos y GitHub no lanza el CI (rev/cd4b543)');
ok(/cabeza_ci/.test(fs.readFileSync(path.resolve(__dirname, 'subir.js'), 'utf8')), 'D6d subir.js usa cabeza_ci (niega la cabeza solo-docs)');
process.exit(fallos ? 1 : 0);
