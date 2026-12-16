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
process.exit(fallos ? 1 : 0);
