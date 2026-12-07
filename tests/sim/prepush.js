// REVISIÓN PREVIA A CADA SUBIDA (dueño 01-12: «ya de fallas vi muchas»). Origen: de las 13 APK del 29-11 al 01-12 fallaron 9 en el CI
// (~85 min cada vuelta) por pruebas que aquí no se corrieron: lo «cercano» al cambio lo decidía el criterio del momento y se quedaba
// corto (3203: la burbuja de las pistas tapaba toques en TODAS las pantallas; la sincronía salía por Bluetooth apagado; 3202: el tope
// de textos fijos, una revisión de segundos). Ahora lo decide ESTA regla fija según los archivos cambiados, no el criterio:
//   A. siempre: las revisiones baratas (textos/traducciones, grupos) y las pruebas que nombran un archivo cambiado;
//   B. cada archivo de src cambiado: toda prueba que use su nombre o una de sus funciones exportadas;
//   C. algo visible (src/ui, styles, index.html, idiomas): TODAS las pruebas de pantalla (Chromium);
//   D. el transporte (src/net, src/core, src/vault, src/ui/ble_*, net_*, link_*, diag_*): todas las de Bluetooth, internet,
//      relés, puente, Jump, Wi-Fi, enlaces y caminos.
// No sustituye a la batería completa (la corre el CI): evita subir lo que el CI va a tirar. Tarda ~10–25 min (3 a la vez).
// Uso: node tests/sim/prepush.js [--base <commit>] [--list]   (sin --base: el último commit que pasó el CI en NEXOCHAT)
//      --base: SOLO para --list (07-12: con --base acotada no vio 3 rojas de la base y el CI 3235 falló); para subir, sin --base.
//      --list solo muestra qué correría y por qué, sin compilar ni correr.
'use strict';
const fs = require('fs');
const path = require('path');
const { execSync, spawnSync } = require('child_process');

const SIM = __dirname;
const ROOT = path.resolve(SIM, '../..');
const argv = process.argv.slice(2);
const opt = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
const sh = (c) => execSync(c, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

function lastGreen() {
  try {
    const shaList = sh("gh api 'repos/maurizio-bot/nexo-app/actions/runs?branch=NEXOCHAT&status=success&per_page=5' --jq '.workflow_runs[].head_sha'").split('\n');
    for (const s of shaList) { try { sh('git cat-file -e ' + s + '^{commit}'); return s; } catch (e) { /* no está en el clon */ } }
  } catch (e) { /* sin gh: abajo */ }
  return 'origin/NEXOCHAT';
}

const base = opt('--base') || lastGreen();
const head = opt('--head'); // para revisar a posteriori un rango ya subido (sin --head: el árbol de trabajo)
let changed = [];
try {
  changed = head ? sh('git diff --name-only ' + base + ' ' + head).split('\n')
    : sh('git diff --name-only ' + base).split('\n').concat(sh('git ls-files --others --exclude-standard src').split('\n'));
} catch (e) { console.error('No pude comparar con ' + base + ': ' + e.message); process.exit(2); }
changed = [...new Set(changed.filter(Boolean))];

// Escenarios del CI (archivo de prueba + nombre), leídos de ci.js para no duplicar la lista
const ciSrc = fs.readFileSync(path.join(SIM, 'ci.js'), 'utf8');
const scen = [...ciSrc.matchAll(/\{ name: '((?:[^'\\]|\\.)*)', args: \['([^']+\.js)'/g)].map((m) => ({ name: m[1], file: m[2] }));
const files = [...new Set(scen.map((s) => s.file))];
const read = (f) => { try { return fs.readFileSync(path.join(SIM, f), 'utf8'); } catch (e) { return ''; } };
const text = {}; for (const f of files) text[f] = read(f);

// Pruebas de pantalla: usan Chromium directamente o a través de un ayudante que lo usa (transitivo)
const uiHelpers = new Set(fs.readdirSync(SIM).filter((f) => /\.js$/.test(f) && /playwright|chromium/.test(read(f))).map((f) => f.replace(/\.js$/, '')));
let grew = true;
while (grew) { grew = false; for (const f of fs.readdirSync(SIM).filter((x) => /\.js$/.test(x) && x !== 'ci.js' && x !== 'prepush.js')) { const b = f.replace(/\.js$/, ''); if (!uiHelpers.has(b) && [...uiHelpers].some((h) => read(f).includes("require('./" + h + "')"))) { uiHelpers.add(b); grew = true; } } }
const isUi = (f) => uiHelpers.has(f.replace(/\.js$/, ''));

const why = new Map(); // archivo de prueba → motivos
const add = (f, r) => { if (!why.has(f)) why.set(f, new Set()); why.get(f).add(r); };

// A. siempre
for (const f of files) if (/audit/i.test(f) || f === 'tamano.js' || f === 'novedades.js' || f === 'undef.js') add(f, 'revisión barata (siempre)'); // 07-12: tamaño y NOVEDADES tiraron el CI 3235
const testsChanged = changed.filter((c) => c.startsWith('tests/sim/') && files.includes(path.basename(c)));
for (const c of testsChanged) add(path.basename(c), 'la prueba misma cambió');

const srcChanged = changed.filter((c) => /^src\/.*\.(js|ts)$/.test(c));
// «visible» = estilos, página, idiomas, o un archivo de src que pinta en pantalla (toca el DOM); no basta con estar en src/ui
const paints = (c) => { try { return /document\.|innerHTML|classList|createElement|\.style\./.test(fs.readFileSync(path.join(ROOT, c), 'utf8')); } catch (e) { return false; } };
const visible = changed.some((c) => /^src\/styles\/|^index\.html$|\.(css|html)$|i18n|idioma/i.test(c) || (/^src\/.*\.js$/.test(c) && paints(c)));
// D por zona: qué parte del envío se tocó → solo las pruebas de esa zona
const zoneBt = changed.some((c) => /^src\/core\/|^src\/ui\/(ble_|link_|mesh|jump|bridge)/i.test(c));
const zoneNet = changed.some((c) => /^src\/(net|core)\/|^src\/ui\/(net_|relay|bridge|calidad)/i.test(c));
const transport = zoneBt || zoneNet;

// B. nombre del archivo y sus funciones exportadas
for (const c of srcChanged) {
  const base0 = path.basename(c).replace(/\.(js|ts)$/, '');
  let src = ''; try { src = fs.readFileSync(path.join(ROOT, c), 'utf8'); } catch (e) { /* borrado */ }
  const ids = new Set([base0]);
  for (const m of src.matchAll(/export\s+(?:async\s+)?(?:function\*?|const|let|var|class)\s+([A-Za-z_$][\w$]{3,})/g)) ids.add(m[1]);
  for (const m of src.matchAll(/window\.([A-Za-z_$][\w$]{5,})\s*=/g)) ids.add(m[1]);
  for (const id of [...ids]) if (files.filter((f) => text[f].includes(id)).length > files.length * 0.15) ids.delete(id); // demasiado común (dispatchEvent…): no dice nada
  for (const f of files) for (const id of ids) if (text[f].includes(id)) { add(f, 'usa ' + (id === base0 ? 'el archivo ' + base0 : id + ' (' + base0 + ')')); break; }
}
// C. pantalla
if (visible) for (const f of files) if (isUi(f)) add(f, 'prueba de pantalla y cambió algo visible');
// D. transporte
const T_BT = /bluetooth|jump|puente|zombi|lpvida|enlace|btonoff/i, T_NET = /internet|relé|rele|puente|buzón|saludo|tor\b|wi-?fi/i;
for (const s of scen) {
  const head = s.file + ' ' + s.name.slice(0, 70); // el principio del nombre dice el tema; el resto es la historia del caso
  if (zoneBt && T_BT.test(head)) add(s.file, 'Bluetooth y cambió esa parte del envío');
  if (zoneNet && T_NET.test(head)) add(s.file, 'internet y cambió esa parte del envío');
}

const sel = files.filter((f) => why.has(f));
console.log('Base: ' + base.slice(0, 10) + ' · archivos cambiados: ' + changed.length + ' (src: ' + srcChanged.length + ')' +
  (visible ? ' · visible' : '') + (transport ? ' · transporte' : ''));
console.log('Pruebas elegidas: ' + sel.length + ' de ' + files.length);
if (argv.includes('--list') || argv.includes('--why')) {
  for (const f of sel) console.log('  ' + f + ' ← ' + [...why.get(f)].slice(0, 2).join('; '));
}
if (changed.some((c) => /\.kt$|^android\/|^plugins\//.test(c))) console.log('OJO: cambió Kotlin/Android → además: tipos (tests/kotlin-android, gradle compileKotlin) y gradle test en tests/kotlin.');
if (argv.includes('--list') || !sel.length) process.exit(0);

// Compilar y correr (la misma máquina del CI: ci.js con CI_ONLY por archivo). Antes, el equipo (dueño 03-12): si falta algo, no se empieza
(async () => {
const kt = changed.some((c) => /\.kt$|^android\/|^plugins\//.test(c));
if (!(await require('./preflight').preflight({ kotlin: kt }))) process.exit(2);
// 06-12 (la subida de las 16:10, run 3234, cayó en el CI por «ImageDecoder sin definir» y aquí no se veía): el mismo paso del CI, antes de todo
const ud = spawnSync('node', [path.join(SIM, 'undef.js')], { cwd: ROOT, stdio: 'inherit' });
if (ud.status !== 0) { console.log('✗ prepush: hay nombres sin definir en el código de la app (undef.js): NO se sube'); process.exit(1); }
const b = spawnSync('bash', [path.join(SIM, 'build.sh'), 'wip'], { cwd: ROOT, stdio: 'inherit' });
if (b.status !== 0) { console.error('✗ NO COMPILA: no subir.'); process.exit(1); }
const r = spawnSync('node', ['ci.js', 'builds/wip'], { cwd: SIM, stdio: 'inherit', env: Object.assign({}, process.env, { CI_ONLY: sel.join('|') }) });
console.log(r.status === 0 ? '\n✓ REVISIÓN PREVIA EN VERDE: se puede subir (la batería completa la corre el CI).' : '\n✗ REVISIÓN PREVIA EN ROJO: NO subir hasta arreglarlo.');
process.exit(r.status === 0 ? 0 : 1);
})();
