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
// Revisora 20-12 (CI que no arranca): se emula el filtro de GitHub, sea paths-ignore (se salta si TODOS casan) o paths con «!»
// (en orden: el último patrón que casa decide). Un push de un solo archivo se salta si ignorado(f).
const lista = (k) => { const m = pushBloque.match(new RegExp('^ {4}' + k + ':\\s*\\[([^\\]]*)\\]', 'm')); return m ? m[1].split(',').map((s) => s.trim().replace(/^'|'$/g, '')) : null; };
const ign = lista('paths-ignore'), inc = lista('paths');
const pats = ign || (inc || []).filter((p) => p.startsWith('!')).map((p) => p.slice(1));
const casa = (f, p) => new RegExp('^' + p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*/g, '§').replace(/\*/g, '[^/]*').replace(/§/g, '.*') + '$').test(f);
const ignorado = (f) => {
  if (ign) return ign.some((p) => casa(f, p));
  if (inc) { let dentro = false; for (const p of inc) { const neg = p.startsWith('!'); if (casa(f, neg ? p.slice(1) : p)) dentro = !neg; } return !dentro; }
  return false;
};
ok(ignorado('docs/APROBACIONES.md') && ignorado('docs/x/y.txt'), 'D1 push con solo docs/ no lanza el CI');
ok(ignorado('TRASPASO.md') && ignorado('NOVEDADES.md'), 'D2 push con solo *.md de la raíz (TRASPASO.md) no lanza el CI');
// D3: nada de lo que se salta es app (si se saltara código, una APK podría publicarse sin pruebas)
const ejemplos = ['docs/APROBACIONES.md', 'TRASPASO.md', 'docs/diseños_grandes/F22_salto_wd_reles.md', 'NOVEDADES.md', 'docs/x/y.txt',
  'src/ui/ble_relay.js', 'plugins/nexo-ble/android/src/main/java/A.kt', 'tests/sim/ci.js', 'package.json', '.github/workflows/build-apk.yml'];
const malos = ejemplos.filter((f) => ignorado(f) && !noEsApp(f));
ok(pats.length > 0 && malos.length === 0, 'D3 lo que se salta nunca es código de la app' + (malos.length ? ': ' + malos.join(', ') : ''));
ok(!ignorado('src/ui/ble_relay.js') && !ignorado('tests/sim/ci.js'), 'D4 código y pruebas siguen lanzando el CI');
const nunca = ['src/README.md', 'src/ui/notas.md', 'plugins/nexo-ble/README.md', 'tests/sim/README.md', 'android/app/notas.md', 'ios/App/notas.md',
  'plugins/nexo-ble/android/src/main/java/A.kt', 'android/app/build.gradle', 'ios/App/Podfile', 'tests/sim/zona.js'];
const ign6 = nunca.filter(ignorado);
ok(ign6.length === 0, 'D6 nada de src/, plugins/, tests/, android/ o ios/ (ni sus .md) se salta' + (ign6.length ? ': ' + ign6.join(', ') : ''));
ok(/\n {2}workflow_dispatch:/.test(yml), 'D7 queda workflow_dispatch (arranque_ci.js relanza un rev/* cuyo push no arrancó)');
ok(/branches:\s*\[NEXOCHAT, 'rev\/\*\*'\]/.test(pushBloque), 'D5 siguen las ramas NEXOCHAT y rev/**');
console.log('CIDOCS ' + JSON.stringify({ resultado: fallos ? 'FALLO' : 'OK', fallos }));
process.exit(fallos ? 1 : 0);
