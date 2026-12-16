// REVISIÓN DEL EQUIPO ANTES DE PROBAR (dueño 03-12: «antes de que empieces pruebas, revisa tener todo lo necesario»).
// PORQUÉ: el 02-12 y el 03-12 se perdieron horas de pruebas por el contenedor, no por la app: 26 pruebas «rojas» en 0 s porque faltaba
// el Chromium que pide el Playwright del simulador, sin `npm ci` en tests/sim (ni jsdom ni Playwright 1.56), y dos de ~540 s porque el
// Chromium de aquí (más nuevo que el del CI) bloquea ws://127.0.0.1 (los relés del simulador). Esta revisión ARREGLA lo que puede sola
// y, si algo no se puede, para ANTES de empezar diciendo qué falta (nada de «rojas» que no son de la app).
// La llaman ci.js y prepush.js al arrancar (en GitHub no hace nada: allí el flujo instala lo suyo).
// Uso: node tests/sim/preflight.js [--kotlin] [--base]   (--kotlin: además Java y Gradle para tests/kotlin y tests/kotlin-android)
//   --base (dueño 04-12): deja compilada en tests/sim/builds/base la ÚLTIMA versión publicada (origin/NEXOCHAT) para la prueba «roja antes»
//   (`node <prueba>.js builds/base` debe fallar y `builds/wip` pasar). Carpeta aparte: no toca builds/wip ni el código; si ya está
//   compilada para ese mismo commit no se repite. PORQUÉ: compilar la base a mitad de un arreglo costaba tiempo cada vez.
'use strict';
const fs = require('fs');
const path = require('path');
const { execSync, spawnSync } = require('child_process');

const SIM = __dirname, ROOT = path.resolve(SIM, '../..'), PW_DIR = process.env.PLAYWRIGHT_BROWSERS_PATH || '/opt/pw-browsers';
const fixed = [], problems = [];
const sh = (c, o) => execSync(c, Object.assign({ encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }, o || {})).trim();
const has = (p) => { try { fs.accessSync(p); return true; } catch (e) { return false; } };

function deps() {
  // 1. Dependencias del simulador exactamente como en el CI (package-lock): jsdom y Playwright de la versión fijada
  const want = require(path.join(SIM, 'package.json')).dependencies;
  const ver = (m) => { try { return require(path.join(SIM, 'node_modules', m, 'package.json')).version; } catch (e) { return null; } };
  if (Object.keys(want).some((m) => ver(m) !== want[m])) {
    const r = spawnSync('npm', ['ci', '--no-audit', '--no-fund'], { cwd: SIM, stdio: 'pipe', env: Object.assign({}, process.env, { PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD: '1' }) });
    if (r.status !== 0) problems.push('npm ci en tests/sim falló: ' + String(r.stderr).slice(-300));
    else fixed.push('instaladas las dependencias del simulador (npm ci: ' + Object.keys(want).map((m) => m + ' ' + want[m]).join(', ') + ')');
  }
  // 1b. Lote #3520: caché de selectores de nwsapi (jsdom) más grande que nuestras hojas (ver nwsapi_cache.js); idempotente
  try { if (require('./nwsapi_cache.js').aplicar() === 'aplicado') fixed.push('caché de selectores de nwsapi ampliada (nwsapi_cache.js)'); } catch (e) { problems.push(String(e.message || e)); }
  // 2. Las de webpack para compilar (build.sh las pone en tests/sim/.deps la primera vez; aquí se adelanta para no fallar a mitad)
  if (!has(path.join(SIM, '.deps/node_modules/webpack-cli'))) {
    fs.mkdirSync(path.join(SIM, '.deps'), { recursive: true });
    ['package.json', 'package-lock.json'].forEach((f) => fs.copyFileSync(path.join(ROOT, f), path.join(SIM, '.deps', f)));
    const r = spawnSync('npm', ['install', '--no-audit', '--no-fund'], { cwd: path.join(SIM, '.deps'), stdio: 'pipe' });
    if (r.status !== 0) problems.push('no se pudieron instalar las dependencias de webpack (tests/sim/.deps)');
    else fixed.push('instaladas las dependencias de webpack (tests/sim/.deps)');
  }
}

// Lanzador que pasa al Chromium real y desactiva el bloqueo de red local (el del CI no lo tiene; sin esto los relés del simulador,
// en ws://127.0.0.1, no se alcanzan desde la página https de la app)
function wrapper(real) {
  return '#!/bin/bash\n# preflight.js: Chromium del contenedor + sin bloqueo de red local (relés del simulador en ws://127.0.0.1)\n' +
    'a=(); f=0; for x in "$@"; do if [[ $x == --disable-features=* ]]; then a+=("$x,LocalNetworkAccessChecks"); f=1; else a+=("$x"); fi; done\n' +
    '[ $f = 0 ] && a+=("--disable-features=LocalNetworkAccessChecks")\nexec ' + real + ' "${a[@]}"\n';
}
function newest(prefix, inner) {
  // el Chromium instalado más nuevo de ese tipo (el ejecutable de verdad, no un lanzador nuestro)
  let best = null;
  for (const d of fs.readdirSync(PW_DIR)) {
    const m = new RegExp('^' + prefix + '-(\\d+)$').exec(d); if (!m) continue;
    for (const rel of inner) { const p = path.join(PW_DIR, d, rel); if (has(p) && !/preflight\.js/.test(fs.readFileSync(p).subarray(0, 200).toString('latin1'))) { if (!best || +m[1] > best.rev) best = { rev: +m[1], p }; } }
  }
  return best && best.p;
}
async function browsers() {
  if (!has(PW_DIR)) { problems.push('no existe ' + PW_DIR + ' (Chromium del contenedor)'); return; }
  let registry;
  try { registry = require(path.join(SIM, 'node_modules/playwright-core/lib/server/registry/index.js')).registry; } catch (e) { problems.push('no se pudo leer qué Chromium pide Playwright: ' + e.message); return; }
  const kinds = [
    { name: 'chromium', prefix: 'chromium', inner: ['chrome-linux64/chrome', 'chrome-linux/chrome'] },
    { name: 'chromium-headless-shell', prefix: 'chromium_headless_shell', inner: ['chrome-headless-shell-linux64/chrome-headless-shell', 'chrome-linux/headless_shell'] },
  ];
  for (const k of kinds) {
    const exe = registry.findExecutable(k.name).executablePath('javascript');
    const ok = has(exe) && (fs.readFileSync(exe).subarray(0, 2).toString() !== '#!' || /LocalNetworkAccessChecks/.test(fs.readFileSync(exe, 'utf8')));
    if (ok) continue;
    const real = newest(k.prefix, k.inner);
    if (!real) { problems.push('no hay ningún ' + k.name + ' instalado en ' + PW_DIR); continue; }
    try {
      const dir = path.dirname(exe), top = dir.split(path.sep).slice(0, 4).join(path.sep); // /opt/pw-browsers/<tipo>-<rev>
      fs.mkdirSync(dir, { recursive: true });
      try { fs.unlinkSync(exe); } catch (e) {}
      fs.writeFileSync(exe, wrapper(real), { mode: 0o755 });
      ['INSTALLATION_COMPLETE', 'DEPENDENCIES_VALIDATED'].forEach((f) => fs.writeFileSync(path.join(top, f), ''));
      fixed.push(k.name + ': ' + exe + ' → ' + real + ' (sin bloqueo de red local)');
    } catch (e) { problems.push('no se pudo preparar ' + exe + ': ' + e.message); }
  }
  // Prueba de verdad: arrancar los dos (con y sin pantalla) y abrir una página
  const pw = require(path.join(SIM, 'node_modules/playwright'));
  for (const headless of [true, false]) {
    let b;
    try {
      b = await pw.chromium.launch({ headless, args: headless ? [] : ['--headless=new'], timeout: 30000 });
      const p = await b.newPage(); await p.setContent('<p>ok</p>');
      if ((await p.textContent('p')) !== 'ok') throw new Error('la página no responde');
    } catch (e) { problems.push('Chromium ' + (headless ? 'sin pantalla' : 'completo') + ' no arranca: ' + String(e.message).split('\n')[0]); }
    finally { try { if (b) await b.close(); } catch (e) {} }
  }
  try { if (!has(registry.findExecutable('ffmpeg').executablePath('javascript'))) problems.push('falta ffmpeg de Playwright (pruebas de vídeo)'); } catch (e) {}
}

function kotlin() {
  try { sh('java -version 2>&1'); } catch (e) { problems.push('falta Java (pruebas de Kotlin)'); }
  try { sh('gradle --version'); } catch (e) { problems.push('falta Gradle (pruebas de Kotlin)'); }
}

function base() {
  const out = path.join(SIM, 'builds/base'), mark = path.join(out, '.commit');
  try { sh('git fetch -q origin NEXOCHAT', { cwd: ROOT }); } catch (e) { /* sin red: se usa la que haya */ }
  let sha; try { sh('git rev-parse -q --verify origin/NEXOCHAT', { cwd: ROOT }); sha = sh('git rev-parse origin/NEXOCHAT', { cwd: ROOT }); } catch (e) { problems.push('no se encontró origin/NEXOCHAT para compilar la base'); return; }
  if (has(path.join(out, 'dist')) && has(mark) && fs.readFileSync(mark, 'utf8').trim() === sha) return;
  const r = spawnSync('bash', [path.join(SIM, 'build.sh'), sha], { cwd: ROOT, stdio: 'pipe', env: Object.assign({}, process.env, { NEXO_OUT: 'base' }) });
  if (r.status !== 0 || !has(path.join(out, 'dist'))) { problems.push('no se pudo compilar la base (' + sha.slice(0, 8) + '): ' + String(r.stderr).slice(-300)); return; }
  fs.writeFileSync(mark, sha + '\n');
  fixed.push('compilada la base publicada ' + sha.slice(0, 8) + ' en tests/sim/builds/base (para la «roja antes»)');
}

function disk() {
  try { const free = +sh("df -Pk " + JSON.stringify(ROOT) + " | tail -1 | awk '{print $4}'"); if (free < 3 * 1024 * 1024) problems.push('queda poco disco (' + Math.round(free / 1048576) + ' GB; hacen falta ~3 GB)'); } catch (e) {}
}

async function preflight(opts) {
  opts = opts || {};
  if (process.env.GITHUB_ACTIONS) return true; // el CI instala lo suyo
  deps(); await browsers(); disk(); if (opts.kotlin) kotlin(); if (opts.base) base();
  fixed.forEach((f) => console.log('🔧 preflight: ' + f));
  if (problems.length) { problems.forEach((p) => console.error('✗ preflight: ' + p)); console.error('✗ EQUIPO INCOMPLETO: no se empieza a probar (esto no es un fallo de la app).'); return false; }
  console.log('✓ preflight: equipo listo para probar' + (opts.kotlin ? ' (también Kotlin)' : ''));
  return true;
}
module.exports = { preflight };
if (require.main === module) preflight({ kotlin: process.argv.includes('--kotlin'), base: process.argv.includes('--base') }).then((ok) => process.exit(ok ? 0 : 1));
