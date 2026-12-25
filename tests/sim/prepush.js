// 10-12 (B15): desde la v2 (docs/REVISION.md, 09-12) esto es SOLO el RESPALDO de cuando el CI de rev/* no responde (`subir.js` sin
// argumento); lo normal es `subir.js revisar`. Historia: REVISIÓN PREVIA A CADA SUBIDA (dueño 01-12: «ya de fallas vi muchas»). Origen: de las 13 APK del 29-11 al 01-12 fallaron 9 en el CI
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
require('./solo_ci'); // dueño 14-12: fuera del CI solo vía zona.js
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

const HU = require('./huella'), huella0 = HU.huella(); // 07-12: lo que se revisa (subir.js exige que sea lo que se sube)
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
const GI = require('./grafo_imports');   // CI 3349: también las .mjs/.cjs (antes solo .js: syncocupado.mjs nunca entraba a la zona)
const scen = GI.escenarios(ciSrc);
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
for (const f of files) if (/audit/i.test(f) || f === 'tamano.js' || f === 'novedades.js' || f === 'undef.js') add(f, 'revisión barata (siempre)');
// rojo rev/cafde09 (20-12, B35): avisar.js lee src/ COMO TEXTO (L1–L3: nadie llama `_resendPendingMessages(` sin `_avisar(`), así que ni el
// grafo de imports ni el mapa de cobertura la ven y su caché no cambiaba con src/: Z dormido metió dos llamadas directas y la zona salió verde.
// Las pruebas que leen el árbol como texto van siempre (baratas: < 1 s), con caché atada al árbol entero (claveCache) y exentas del tope.
// 23-12: 3 de 14 rojos en dos días traían un archivo nuevo fuera de la lista blanca, y 2 eran solo eso
for (const f of files) if (f === 'nombresweb.js' || f === 'e6b.js') add(f, 'olvido repetido en el CI (siempre)');
for (const f of files) if (f === 'avisar.js') add(f, 'lee src/ como texto (siempre)'); // 07-12: tamaño y NOVEDADES tiraron el CI 3235
const testsChanged = changed.filter((c) => c.startsWith('tests/sim/') && files.includes(path.basename(c)));
for (const c of testsChanged) add(path.basename(c), 'la prueba misma cambió');
// #64 (21-12): un ayudante de pruebas que cambió (sim_casos.js, sim_base.js…) elige a las pruebas que lo cargan (antes: la roja de un caso nuevo no corría nada)
for (const c of changed.filter((x) => /^tests\/sim\/[^/]+\.js$/.test(x))) { const h = path.basename(c).replace(/\.js$/, ''); for (const f of files) if (text[f].includes("require('./" + h + "')")) add(f, 'carga el ayudante ' + h + ' (cambió)'); }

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
// E. GRAFO DE IMPORTS (coordinador 13-12, CI 3349): toda prueba que importe, directa o indirectamente, un archivo cambiado de src/
for (const [f, r] of GI.elige(changed, files)) add(f, r);
// C. pantalla
if (visible) for (const f of files) if (isUi(f)) add(f, 'prueba de pantalla y cambió algo visible');
// PROTOCOLO DE ZONA P2 (dueño 10-12, docs/parches/protocolo_zona.md): con el MAPA DE COBERTURA del CI, D (palabras del nombre) se
// cambia por las pruebas que EJECUTARON la función cambiada (zona_mapa.js). Sin mapa (sin gh, sin red, aún no hay): D como antes.
const ZM = require('./zona_mapa');
let cob = null; try { cob = require('./cobertura_baja').baja(); } catch (e) { cob = null; }
if (cob) {
  for (const [f, r] of ZM.elige({ base, changed, mapa: cob.mapa, edadH: cob.edadH })) if (files.includes(f)) add(f, r);
  console.log('Mapa de cobertura: ' + Object.keys(cob.mapa.pruebas).length + ' pruebas, corrida ' + cob.run + ', de hace ' + cob.edadH.toFixed(1) + ' h → elige por función (D no se usa)');
}
// D. transporte, solo para lo que el mapa no conoce (15-12: pruebas nuevas fuera del mapa, o TODAS si no hay mapa o es viejo → aviso visible)
// (22-12: con PREPUSH_SOLO la elección no se usa: se salta lo caro, ~4 min de CPU por corrida de una sola prueba)
const RF = process.env.PREPUSH_SOLO ? { elegidas: [] } : ZM.respaldoFuera({ scen, mapa: cob && cob.mapa, zoneBt, zoneNet, edadH: cob && cob.edadH,
  dinamica: GI.cargaDinamica && ((f) => GI.cargaDinamica(path.join(SIM, f))), srcCambiado: changed.some((c) => /^(src|plugins)\//.test(c)) });
for (const [f, r] of RF.elegidas) add(f, r);
if (RF.aviso) console.log(RF.aviso);

// --cambio (24-12, coordinación): las de 1 s o menos en el CI van SIEMPRE y no gastan el tope: lo que tardan se le suma (rapidas.js)
const RAP = process.env.ZONA_CAMBIO === '1' && !process.env.PREPUSH_SOLO ? require('./rapidas').elige(files, (f) => text[f], require('./rapidas').tabla()) : { archivos: [], suma: 0 };
for (const f of RAP.archivos) add(f, 'dura 1 s o menos (siempre)');
if (RAP.archivos.length) console.log('Rápidas, siempre: ' + RAP.archivos.length + ' pruebas, ' + RAP.suma + ' s en el CI');
// PREPUSH_SOLO=a.js|b.js: solo para probar el propio prepush (que retome tras un reinicio) sin correr cientos de pruebas
let sel = process.env.PREPUSH_SOLO ? process.env.PREPUSH_SOLO.split('|') : files.filter((f) => why.has(f));
// ZONA P2 — contraprueba (fugas): 4 no elegidas al azar en cada zona y, una vez al día, 10 más; roja ahí = la regla se quedó corta
const cache = ZM.leeCache();
const distintos = cob ? ZM.distintosDelMapa(cob.mapa) : null;
const huellas = {}; for (const f of (process.env.PREPUSH_SOLO ? sel : files)) huellas[f] = cob ? ZM.huellaPrueba(f, cob.mapa, distintos) : null;
const sinCache = process.env.PREPUSH_SIN_CACHE === '1';
const inestCI = new Set(); try { for (const n of Object.keys(require('./inestables.json').inestables || {})) for (const sc of scen) if (sc.name === n) inestCI.add(sc.file); } catch (e) { /* sin lista */ }
const rojaReciente = (f) => cache.rojas[f] && Date.now() - Date.parse(cache.rojas[f]) < 7 * 864e5;
// 11-12: sin mapa (o prueba fuera del mapa) la clave es «arbol:<huella de todo el código>» + la prueba: mismo árbol = mismo resultado
// 14-12 (rev/3490ff7 cayó en el CI por i18n_audit «25 textos fijos > tope 24»): las revisiones baratas leen TODO el árbol, no lo que
// marca el mapa de cobertura → su caché va siempre con la huella del árbol entero (antes podía darlas por verdes con otro src/)
const siempre = (f) => [...(why.get(f) || [])].some((r) => /\(siempre\)/.test(r));
const claveCache = (f) => (siempre(f) ? null : huellas[f]) || ('arbol:' + huella0);
const cacheVale = (f) => !sinCache && cache.verdes[f] === claveCache(f) && !inestCI.has(f) && !rojaReciente(f);
// ZONA CON TOPE (dueño 12-12 20:05, CI_TOPE_HASTA lo pone zona.js): sin contrapruebas al azar; la batería entera ya la corre el CI
if (!process.env.PREPUSH_SOLO && !process.env.CI_TOPE_HASTA && sel.length) {
  const resto = files.filter((f) => !why.has(f) && !cacheVale(f));
  const azar = (n) => { const out = []; while (out.length < n && resto.length) out.push(resto.splice(Math.floor(Math.random() * resto.length), 1)[0]); return out; };
  for (const f of azar(4)) add(f, 'contraprueba al azar (no elegida)');
  if (!cache.diaria || Date.now() - Date.parse(cache.diaria) > 864e5) for (const f of azar(10)) add(f, 'contraprueba diaria al azar (no elegida)');
  sel = files.filter((f) => why.has(f));
}
// CACHÉ: verde con el mismo código que ejecuta → no se repite (nunca las inestables del CI ni las rojas de los últimos 7 días)
const saltadas = sel.filter(cacheVale);
if (saltadas.length) { console.log('Caché: ' + saltadas.length + ' ya pasaron con este mismo código (no se repiten)'); sel = sel.filter((f) => !saltadas.includes(f)); }
// SOLO LO ROJO (dueño 24-12 22:11 MX: «se ataca lo rojo y se deja lo verde»): la vuelta anterior de --cambio en esta rama deja aquí sus verdes y sus
// rojas (también si se cortó a medias). En la siguiente, lo verde que el arreglo no toca (solo_rojo.js) no se repite, y el tope es lo que quedaba.
const RONDA = process.env.ZONA_RONDA && !process.env.PREPUSH_SOLO ? process.env.ZONA_RONDA : null, SR = require('./solo_rojo');
const ronda = { sha: '', base, ms: 0, verdes: [], rojas: [] }; let rojasAntes = new Set();
if (RONDA) {
  ronda.sha = sh('git rev-parse HEAD');
  let a = null; try { a = JSON.parse(fs.readFileSync(RONDA, 'utf8')); } catch (e) { /* primera vuelta */ }
  if (a && Date.now() - Date.parse(a.at) < SR.MAX_H * 36e5) {
    const g = (c) => { try { return execSync(c, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 28 }); } catch (e) { return null; } };
    const af = g('git merge-base --is-ancestor ' + a.sha + ' HEAD') === null ? { todas: 'la rama ya no viene de la vuelta anterior' }
      : SR.afectadas({ guiones: files, cambiados: (g('git diff --name-only ' + a.sha) || '').split('\n').filter(Boolean), mapa: cob && cob.mapa, base: a.sha, edadH: cob ? cob.edadH : 99, arreglo: true,
        leer: (f) => { try { return fs.readFileSync(path.join(ROOT, f), 'utf8'); } catch (e) { return null; } }, leerBase: (f) => g('git show ' + a.sha + ':' + f), elige: ZM.elige });
    if (af.todas) console.log('Vuelta entera: ' + af.todas);
    else {
      const queda = new Set(a.verdes.filter((f) => !af.cuales.has(f))); rojasAntes = new Set(a.rojas.filter((f) => files.includes(f)));
      ronda.verdes = [...queda]; ronda.ms = a.ms; ronda.rojas = [...rojasAntes];
      for (const f of rojasAntes) add(f, 'roja en la vuelta anterior');
      const n0 = sel.length; sel = files.filter((f) => rojasAntes.has(f) || (sel.includes(f) && (!queda.has(f) || RAP.archivos.includes(f)))); // las de 1 s o menos leen el código como texto: van siempre
      console.log('SOLO LO ROJO: ' + queda.size + ' conservan su verde de la vuelta anterior · rojas que vuelven: ' + rojasAntes.size + ' · tocadas por el arreglo: ' + af.cuales.size + ' · quedaban ' + n0 + ', ahora ' + sel.length);
    }
  }
}
const apuntaRonda = (f, estado) => {
  if (!RONDA || !f) return;
  ronda.verdes = ronda.verdes.filter((x) => x !== f); ronda.rojas = ronda.rojas.filter((x) => x !== f);
  (estado === 'verde' ? ronda.verdes : ronda.rojas).push(f);
  try { fs.writeFileSync(RONDA, JSON.stringify(Object.assign({}, ronda, { ms: ronda.ms + (Date.now() - T_RONDA), at: new Date().toISOString() }))); } catch (e) { /* disco: la próxima, entera */ }
};
const T_RONDA = Date.now();
// ORDEN: primero lo que ejecuta la función cambiada y lo que falló hace poco; dentro, las rápidas antes
const prio = (f) => (siempre(f) || rojasAntes.has(f) ? -1 : [...(why.get(f) || [])].some((r) => /función cambiada|nivel superior|la prueba misma/.test(r)) || rojaReciente(f) ? 0 : 1);
// Exentas del tope (14-12): baratas, la prueba misma, rojas recientes y las que EJECUTAN la función cambiada. NO «nivel superior»
// (un import arriba del archivo elige a TODAS las que lo cargan: 404 en S8, y por eso el tope cortaba identidad3247 entre ellas)
// --cambio (23-12): en una rama grande «función cambiada» eligió 468 de 767 y el tope de 10 min no cortaba nada; ahí van primero, pero con tope
// (23-12 tarde: tocar native_mock.js, un ayudante, eximía a todas las que lo cargan: 30 a 40 min en vez de 10; también con tope, y las rojas recientes)
const EXENTAS = process.env.ZONA_CAMBIO === '1' ? /la prueba misma/ : /función cambiada|la prueba misma|carga el ayudante/;
const exentaTope = (f) => siempre(f) || rojasAntes.has(f) || (process.env.ZONA_CAMBIO !== '1' && rojaReciente(f)) || [...(why.get(f) || [])].some((r) => EXENTAS.test(r)); // F1 #27: la roja de un caso nuevo del simulador (ayudante) no la corta el tope
const dur = (f) => cache.secs[f] || 120;
if (process.env.ZONA_CAMBIO === '1') console.log('Sin tope: ' + sel.filter(exentaTope).length + ' de ' + sel.length + ' (las demás, hasta los 10 min; el resto, el CI)');
sel.sort((a, b) => prio(a) - prio(b) || dur(a) - dur(b));
console.log('Base: ' + base.slice(0, 10) + ' · archivos cambiados: ' + changed.length + ' (src: ' + srcChanged.length + ')' +
  (visible ? ' · visible' : '') + (transport ? ' · transporte' : ''));
console.log('Pruebas elegidas: ' + sel.length + ' de ' + files.length);
if (argv.includes('--list') || argv.includes('--why')) {
  for (const f of sel) console.log('  ' + f + ' ← ' + [...why.get(f)].slice(0, 2).join('; '));
}
if (changed.some((c) => /\.kt$|^android\/|^plugins\//.test(c))) console.log('OJO: cambió Kotlin/Android → además: tipos (tests/kotlin-android, gradle compileKotlin) y gradle test en tests/kotlin.');
if (argv.includes('--list') || !sel.length) process.exit(0);

// A PRUEBA DE REINICIOS (dueño 07-12: «ya son varias que se interrumpen por el contenedor… que no se vuelva a repetir»): el contenedor
// se reinicia sin aviso y mataba la revisión a medias (la de las 03:11 iba en 72 ✓ y se repetía entera). Ahora cada línea de ci.js se
// guarda al momento en tests/sim/builds/ (sobrevive al reinicio) junto con la «llave» del código revisado (HEAD + cambios sin subir):
//  · si se vuelve a correr con el MISMO código, retoma (CI_RESUME): solo corre lo que faltaba o falló;
//  · al arrancar la sesión tras un reinicio, el gancho SessionStart (tests/sim/reanudar.js) la relanza sola en segundo plano.
const ST = require('./prepush_estado');
(async () => {
const key = ST.llave();
const prev = ST.leer();
const retoma = prev && !prev.fin && prev.llave === key && fs.existsSync(prev.log) ? prev.log : null;
const logPath = retoma || ST.logDe(key);
if (!retoma) fs.writeFileSync(logPath, '');
else console.log('(se retoma la revisión cortada: ' + ST.pasadas(logPath) + ' ya pasaron con este mismo código)');
ST.escribir({ llave: key, log: logPath, pid: process.pid, boot: ST.boot(), inicio: (retoma && prev.inicio) || new Date().toISOString(), fin: null });
const kt = changed.some((c) => /\.kt$|^android\/|^plugins\//.test(c));
if (!(await require('./preflight').preflight({ kotlin: kt }))) process.exit(2);
// 06-12 (la subida de las 16:10, run 3234, cayó en el CI por «ImageDecoder sin definir» y aquí no se veía): el mismo paso del CI, antes de todo
const ud = spawnSync('node', [path.join(SIM, 'undef.js')], { cwd: ROOT, stdio: 'inherit' });
if (ud.status !== 0) { console.log('✗ prepush: hay nombres sin definir en el código de la app (undef.js): NO se sube'); process.exit(1); }
const b = spawnSync('bash', [path.join(SIM, 'build.sh'), 'wip'], { cwd: ROOT, stdio: 'inherit' });
if (b.status !== 0) { console.error('✗ NO COMPILA: no subir.'); process.exit(1); }
// ci.js con su salida al momento en la pantalla Y en el registro que sobrevive al reinicio (de ahí se retoma)
const env = Object.assign({}, process.env, { CI_ONLY: sel.join('|'), CI_ORDEN: sel.join('|'), CI_PARA: process.env.PREPUSH_SIGUE === '1' ? '0' : '1', CI_TOPE_EXENTAS: sel.filter(exentaTope).join('|') }, process.env.CI_TOPE_HASTA && ronda.ms ? { CI_TOPE_HASTA: String(Date.now() + Math.max(0, 10 * 60e3 - ronda.ms) + RAP.suma * 1000) } : RAP.suma && process.env.CI_TOPE_HASTA ? { CI_TOPE_HASTA: String(Number(process.env.CI_TOPE_HASTA) + RAP.suma * 1000) } : {}, retoma ? { CI_RESUME: logPath } : {});
const status = await new Promise((res) => {
  const ch = require('child_process').spawn('node', ['ci.js', 'builds/wip'], { cwd: SIM, env, stdio: ['ignore', 'pipe', 'pipe'] });
  // 11-12: cada resultado entra en la caché al momento (una zona cortada o relanzada con otro código no repite lo ya verde)
  const porNombre0 = new Map(scen.map((sc) => [sc.name, sc.file])); let resto0 = ''; cache.rojasRun = {};
  const alMomento = (d) => { resto0 += d; const ls = resto0.split('\n'); resto0 = ls.pop(); let c = false; for (const l of ls) { const x = ZM.apuntaLinea(cache, l, porNombre0, claveCache); if (x) { c = true; apuntaRonda(x.f, x.estado); } } if (c) try { ZM.guardaCache(cache); } catch (e) { /* disco */ } };
  const out = (d) => { process.stdout.write(d); try { fs.appendFileSync(logPath, d); } catch (e) { /* disco: la pantalla sigue */ } try { alMomento(String(d)); } catch (e) { /* la caché no frena la zona */ } };
  ch.stdout.on('data', out); ch.stderr.on('data', out);
  ch.on('close', (code) => res(code));
});
const verdict = status === 0 ? '\n✓ REVISIÓN PREVIA EN VERDE: se puede subir (la batería completa la corre el CI).' : '\n✗ REVISIÓN PREVIA EN ROJO: NO subir hasta arreglarlo.';
console.log(verdict);
try { fs.appendFileSync(logPath, verdict + '\n'); } catch (e) { /* idem */ }
ST.escribir(Object.assign(ST.leer() || {}, { fin: new Date().toISOString(), verde: status === 0 }));
// ZONA P2: se apunta qué pasó (caché por huella, rojas con su fecha, segundos) para la próxima
try {
  // el registro entero otra vez (incluye lo retomado de una corrida cortada); misma regla que al momento (ZM.apuntaLinea)
  const porNombre = new Map(scen.map((sc) => [sc.name, sc.file])), ahora = new Date().toISOString();
  cache.rojasRun = cache.rojasRun || {}; // lo de esta corrida (al momento) sigue valiendo: un ✗ que luego pasó solo se deshace igual
  for (const l of fs.readFileSync(logPath, 'utf8').split('\n')) ZM.apuntaLinea(cache, l, porNombre, claveCache, ahora);
  delete cache.rojasRun;
  if (status === 0 && [...why.values()].some((r) => [...r].some((x) => /diaria/.test(x)))) cache.diaria = ahora;
  ZM.guardaCache(cache);
} catch (e) { /* sin caché: la próxima corre todo lo elegido */ }
// sello solo con la revisión completa (sin --base/--head) y si nada cambió mientras corría
if (status === 0 && !opt('--base') && !head) { if (HU.huella() === huella0) fs.writeFileSync(HU.SELLO, JSON.stringify({ huella: huella0, at: new Date().toISOString() })); else console.log('OJO: el árbol cambió mientras corría la revisión: sin sello, hay que repetirla'); }
process.exit(status === 0 ? 0 : 1);
})();
