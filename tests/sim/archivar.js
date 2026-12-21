'use strict';
// CANDADO DE ARCHIVO (coordinador 21-12 01:36; prueba: archivar.test.js). PORQUÉ: A35 se archivó con unpushed_work true (commits
// sin subir en su contenedor): lo que no está en el remoto se pierde al archivar. Antes de archive_session, quien archiva mira
// get_session de esa sesión y corre: node tests/sim/archivar.js --unpushed <external_metadata.unpushed_work> --sesion <id>
// true → NO se archiva: se le pide a esa sesión que suba (push) y se repite; sin dato → niega igual (hay que mirarlo).
const a = process.argv.slice(2), val = (k) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : undefined; };
const u = val('--unpushed'), s = val('--sesion') || '(sin id)';
if (u === 'false') { console.log('✓ ' + s + ': sin trabajo sin subir; se puede archivar'); process.exit(0); }
if (u === 'true') { console.log('✗ NO SE ARCHIVA ' + s + ': tiene trabajo sin subir (unpushed_work true). Pídele que haga push de sus ramas y repite.'); process.exit(2); }
console.log('✗ NO SE ARCHIVA ' + s + ': falta --unpushed <true|false> (de get_session: external_metadata.unpushed_work); sin dato no se archiva.'); process.exit(2);
