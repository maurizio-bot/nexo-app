// 07-12 (dueño: «muchos errores… y siempre de lo mismo»): ÚNICA forma de subir algo que genera APK. v2 (H1, dueño 09-12, REVISION pasos 3–4):
//   node tests/sim/subir.js revisar   → empuja HEAD (con NEXOCHAT dentro) a `rev/<sha7>`: el CI corre TODAS las pruebas en 4 máquinas y
//                                       compila una APK de prueba (no publica). Tren: la sesión sigue con el paquete siguiente.
//   node tests/sim/subir.js publicar  → NEXOCHAT avanza a ese mismo commit si su huella salió VERDE en rev/* (si NEXOCHAT trajo solo
//                                       documentos, se junta sin cambiar la huella); el CI de NEXOCHAT se salta las pruebas y publica.
//   node tests/sim/subir.js           → v1 (respaldo, p. ej. con el CI de rev/* caído): exige prepush.js completo sellado en verde y deja
//                                       la huella en un commit «Sello-revision»; el CI de NEXOCHAT corre las pruebas antes de publicar.
// Se niega siempre si hay cambios sin commit, archivos sin seguimiento que cuentan, o esta sesión no tiene el candado de código (B7).
// Al subir deja tests/sim/builds/subida.json (sha + rama) para B4: el turno no se cierra sin vigilar ese CI (send_later + ci_aviso.js).
// Solo documentos ([skip ci]) no necesita esto.
'use strict';
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const HU = require('./huella');
const SC = require('./sello_ci');
const ROOT = path.resolve(__dirname, '../..');
const REPO = 'maurizio-bot/nexo-app';
const sh = (c) => execSync(c, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const no = (m) => { console.log('✗ NO SE SUBE: ' + m); process.exit(1); };
const modo = process.argv[2] || '';
if (modo && !/^(revisar|publicar)$/.test(modo)) no('uso: node tests/sim/subir.js revisar | publicar   (sin argumento: v1 de respaldo con prepush.js)');
if (sh('git status --porcelain --untracked-files=no')) no('hay cambios sin commit');
// 08-12 (B8): un archivo sin seguimiento que cuenta entra en la revisión de aquí pero NO llega al CI (pasa aquí y falla allí)
const sueltos = sh('git ls-files -o --exclude-standard').split('\n').filter(HU.cuenta);
if (sueltos.length) no('hay archivos sin seguimiento que entran en las pruebas (' + sueltos.slice(0, 4).join(', ') + '): commit o borrarlos');
// B7: solo la sesión con el candado de código sube
const sinCandado = require('./candado').motivoNo(ROOT);
if (sinCandado) no(sinCandado);

function empujar(destino, tipo, revHecha) {
  for (let i = 0; i < 4; i++) {
    try { sh('git push -q origin HEAD:refs/heads/' + destino); } catch (e) { execSync('sleep ' + (2 << i)); continue; }
    require('./candado').refrescar(ROOT);
    // 08-12 (B4, docs/REVISION.md): lo subido queda anotado; el gancho Stop no deja cerrar el turno sin vigilar su CI
    const sha = sh('git rev-parse HEAD');
    fs.writeFileSync(HU.SUBIDA(ROOT), JSON.stringify({ sha, rama: destino, tipo, at: new Date().toISOString() }));
    try { fs.unlinkSync(path.join(path.dirname(HU.SUBIDA(ROOT)), 'ci_aviso.json')); } catch (e) { /* no había */ }
    // La rama de la revisión ya publicada sobra (su ejecución verde sigue en la API, que es lo que mira sello_ci.js)
    if (revHecha) { try { sh('git push -q origin --delete ' + revHecha); } catch (e) { /* ya no estaba */ } }
    console.log('✓ ' + (tipo === 'revision' ? 'a revisión en ' + destino + ' (todas las pruebas + APK de prueba; NO publica)' : 'subido a NEXOCHAT') + ': ' + sha.slice(0, 7) +
      '\nSIGUIENTE (obligatorio, B4): send_later a ~35 min para revisar el CI y `node tests/sim/ci_aviso.js <trigger_id>`.' +
      (tipo === 'revision' ? ' En verde: `node tests/sim/subir.js publicar`. Mientras, el paquete siguiente (tren).' : ''));
    process.exit(0);
  }
  no('git push a ' + destino + ' falló 4 veces');
}
// Lo que trae NEXOCHAT desde la base común, solo lo que cuenta (código, pruebas, NOVEDADES)
const traeCodigo = () => sh('git diff --name-only HEAD...origin/NEXOCHAT').split('\n').filter(HU.cuenta);

if (modo === 'revisar') {
  sh('git fetch -q origin NEXOCHAT');
  // Lo revisado tiene que llevar NEXOCHAT dentro: así `publicar` lo pone tal cual (sin que lo de NEXOCHAT quede sin revisar)
  try { sh('git merge-base --is-ancestor origin/NEXOCHAT HEAD'); } catch (e) {
    try { sh('git merge -q --no-edit origin/NEXOCHAT'); } catch (x) { try { sh('git merge --abort'); } catch (y) { /* */ } no('el merge con NEXOCHAT choca: júntalo a mano (zona.js sobre lo que entra) y repite'); }
    console.log('(se juntó NEXOCHAT: ' + sh('git rev-parse --short HEAD') + '; la revisión lo cubre)');
  }
  empujar('rev/' + sh('git rev-parse --short=7 HEAD'), 'revision');
} else if (modo === 'publicar') {
  (async () => {
  let r = null;
  try { r = await SC.revisionVerde(ROOT, 40, SC.runsGh(REPO)); } catch (e) { no('no pude preguntar a GitHub por la revisión (' + (e.message || '').split('\n')[0] + ')'); }
  if (!r.ok) no('la huella de este árbol (' + r.huella.slice(0, 10) + ') no salió verde en ninguna revisión en rev/*' + (r.enCurso ? ': está en curso ' + r.enCurso.head_branch + ' #' + r.enCurso.run_number + ', espera su resultado' : ': `node tests/sim/subir.js revisar` primero'));
  console.log('✓ revisión verde: ' + r.run.head_branch + ' #' + r.run.run_number);
  sh('git fetch -q origin NEXOCHAT');
  const trae = traeCodigo();
  if (trae.length) no('NEXOCHAT trae cambios de código desde la base común (' + trae.slice(0, 5).join(', ') + '): `subir.js revisar` otra vez con eso dentro');
  const h = HU.huella(), antes = sh('git rev-parse HEAD');
  try { sh('git merge-base --is-ancestor origin/NEXOCHAT HEAD'); } catch (e) {
    try { sh('git merge -q --no-edit origin/NEXOCHAT'); } catch (x) { try { sh('git merge --abort'); } catch (y) { /* */ } no('el merge con NEXOCHAT choca'); }
  }
  if (HU.huella() !== h) { sh('git reset -q --hard ' + antes); no('tras juntar NEXOCHAT el árbol ya no es el revisado'); }
  empujar('NEXOCHAT', 'publicar', r.run.head_branch);
  })();
} else {
  // v1 (respaldo): la revisión local completa (prepush.js, sin --base) selló en verde ESTE árbol
  let sello = null; try { sello = JSON.parse(fs.readFileSync(HU.SELLO, 'utf8')); } catch (e) { /* sin sello */ }
  const h = HU.huella();
  if (!sello || sello.huella !== h) no('este árbol no pasó la revisión previa completa (node tests/sim/prepush.js, sin --base); ' + (sello ? 'la sellada es de ' + sello.at + ' y desde entonces cambió algo' : 'no hay sello') + '. Lo normal (v2): `node tests/sim/subir.js revisar`');
  sh('git fetch -q origin NEXOCHAT');
  const antes = sh('git rev-parse HEAD');
  const trae = traeCodigo();
  if (trae.length) no('NEXOCHAT trae cambios de código desde la base común (' + trae.slice(0, 5).join(', ') + '): juntarlos y repetir la revisión');
  try { sh('git merge -q --no-edit origin/NEXOCHAT'); } catch (e) { no('el merge con NEXOCHAT choca: ' + e.message); }
  if (HU.huella() !== h) { sh('git reset -q --hard ' + antes); no('tras juntar NEXOCHAT el árbol ya no es el revisado'); }
  // B8: la huella revisada viaja en el commit; el CI (sello_ci.js) la busca al empezar y para en 1 min si no está
  // 08-12 (CI 3249 parado en «sello»): con un solo -m, JSON.stringify dejaba «\\n» LITERAL: dos -m = dos párrafos.
  sh('git commit -q --allow-empty -m ' + JSON.stringify('Subida sellada: revisión completa en verde (' + sello.at + ')') + ' -m ' + JSON.stringify('Sello-revision: ' + h));
  empujar('NEXOCHAT', 'v1');
}
