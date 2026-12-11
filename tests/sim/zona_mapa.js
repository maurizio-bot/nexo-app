// PROTOCOLO DE ZONA P2 (dueño 10-12 «Aprobado, impleméntenlo»; docs/parches/protocolo_zona.md): con el MAPA DE COBERTURA del CI
// (cobertura_baja.js) elige las pruebas por FUNCIÓN cambiada en lugar de la regla D (palabras del nombre), recuerda lo ya probado
// (CACHÉ por huella de las funciones que ejecuta cada prueba) y ordena (lo cambiado y lo que falló primero, rápidas antes).
// Lo usa prepush.js (y así zona.js). Robusto: ante cualquier duda (mapa viejo, archivo distinto del que midió el mapa, línea de nivel
// superior, archivo nuevo) se toma el ARCHIVO entero; la caché nunca salta una inestable del CI ni una roja de los últimos 7 días.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execSync } = require('child_process');
const { funcionesSrc } = require('./cobertura_mapa');

const SIM = __dirname;
const ROOT = path.resolve(SIM, '../..');
const CACHE = path.join(SIM, 'builds', 'zona_cache.json');
const sh = (c) => execSync(c, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 28 });
const leeRoot = (f) => { try { return fs.readFileSync(path.join(ROOT, f), 'utf8'); } catch (e) { return null; } };
const sha = (s) => crypto.createHash('sha1').update(s).digest('hex');

// archivos de src que hoy son distintos de los que midió el mapa (null = no se puede saber → todos «distintos»)
function distintosDelMapa(mapa) {
  if (!mapa || !mapa.commit) return null;
  try { sh('git cat-file -e ' + mapa.commit + '^{commit}'); } catch (e) {
    try { sh('git fetch -q --depth=50 origin ' + mapa.commit); } catch (e2) { return null; }
  }
  try {
    const d = new Set(sh('git diff --name-only ' + mapa.commit + ' -- src').split('\n').filter(Boolean));
    for (const f of sh('git ls-files --others --exclude-standard src').split('\n').filter(Boolean)) d.add(f);
    return d;
  } catch (e) { return null; }
}

// pruebas que ejecutaron algo de un archivo / una función concreta
const tocan = (mapa, archivo) => Object.keys(mapa.pruebas).filter((t) => mapa.pruebas[t][archivo]);
const ejecutan = (mapa, archivo, i) => Object.keys(mapa.pruebas).filter((t) => (mapa.pruebas[t][archivo] || []).includes(i));

// líneas cambiadas de un archivo entre base y la carpeta, en coordenadas de BASE (una inserción marca la línea de antes y la de después)
function lineasCambiadas(base, archivo) {
  const out = sh('git diff -U0 ' + base + ' -- ' + JSON.stringify(archivo));
  const ls = [];
  for (const m of out.matchAll(/^@@ -(\d+)(?:,(\d+))? \+/gm)) {
    const ini = Number(m[1]), n = m[2] === undefined ? 1 : Number(m[2]);
    if (n === 0) ls.push(ini, ini + 1); else for (let l = ini; l < ini + n; l++) ls.push(l);
  }
  return ls;
}

// 11-12 (causa medida: puente-espera eligió 426 de 515 pruebas, 422 por UNA constante nueva en la línea 2 de net_publish.js; los métodos
// nuevos _sinOk y _contesta también caían «fuera de funciones»): un trozo cambiado fuera de funciones que NO cambia lo que corre al cargar
// no elige el archivo entero. Es inocuo si lo quitado son solo comentarios/blancos y cada línea añadida es comentario/blanco, parte de una
// función NUEVA entera (quien la llama tuvo que cambiar: sus pruebas salen por esa función) o una constante NUEVA (nombre que no existía)
// con valor fijo. Lo demás fuera de funciones (imports, valores cambiados, código que corre al cargar) sigue tomando el archivo entero.
const acornDe = () => { for (const p of [path.join(SIM, '.deps/node_modules/acorn'), path.join(SIM, 'node_modules/acorn'), 'acorn']) { try { return require(p); } catch (e) { /* siguiente */ } } throw new Error('sin acorn'); };
const trivial = (l) => /^\s*(\/\/.*|\/?\*.*|\*\/\s*)?$/.test(l);
function trozos(base, archivo) {
  const out = sh('git diff -U0 ' + base + ' -- ' + JSON.stringify(archivo)).split('\n');
  const hs = []; let h = null;
  for (const l of out) {
    const m = l.match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/);
    if (m) { h = { b: Number(m[1]), nb: m[2] === undefined ? 1 : Number(m[2]), a: Number(m[3]), na: m[4] === undefined ? 1 : Number(m[4]), menos: [], mas: [] }; hs.push(h); continue; }
    if (!h || l.startsWith('---') || l.startsWith('+++')) continue;
    if (l[0] === '-') h.menos.push(l.slice(1)); else if (l[0] === '+') h.mas.push(l.slice(1));
  }
  return hs;
}
const fijo = (n) => !!n && (n.type === 'Literal' || (n.type === 'UnaryExpression' && fijo(n.argument)) || (n.type === 'BinaryExpression' && fijo(n.left) && fijo(n.right)) ||
  (n.type === 'TemplateLiteral' && !n.expressions.length));
function inocuo(h, fnsNuevo, ast, txtBase) {
  if (h.menos.some((l) => !trivial(l))) return false;
  const ini = h.a, fin = h.a + h.na - 1;
  const decl = (ast ? ast.body : []).filter((n) => n.type === 'VariableDeclaration' && n.loc.start.line >= ini && n.loc.end.line <= fin &&
    n.declarations.every((d) => d.id.type === 'Identifier' && fijo(d.init) && !new RegExp('\\b' + d.id.name + '\\b').test(txtBase)));
  for (let k = 0; k < h.na; k++) {
    const ln = ini + k;
    if (trivial(h.mas[k] || '')) continue;
    if (decl.some((n) => n.loc.start.line <= ln && ln <= n.loc.end.line)) continue;
    const fn = fnsNuevo.filter((x) => x.ini <= ln && ln <= x.fin).sort((x, y) => x.ini - y.ini)[0]; // la más externa
    if (fn && fn.ini >= ini && fn.fin <= fin) continue; // función nueva entera dentro de lo añadido
    return false;
  }
  return true;
}
// líneas cambiadas (coordenadas de BASE) sin los trozos inocuos; ante cualquier duda, todas (como antes)
function lineasUtiles(base, archivo, txtBase, txtNuevo) {
  let hs, fnsNuevo, ast;
  try {
    hs = trozos(base, archivo);
    ast = acornDe().parse(txtNuevo, { ecmaVersion: 'latest', sourceType: 'module', locations: true, allowHashBang: true });
    fnsNuevo = funcionesSrc(txtNuevo);
  } catch (e) { return lineasCambiadas(base, archivo); }
  const ls = [];
  for (const h of hs) {
    if (inocuo(h, fnsNuevo, ast, txtBase)) continue;
    if (h.nb === 0) ls.push(h.b, h.b + 1); else for (let l = h.b; l < h.b + h.nb; l++) ls.push(l);
  }
  return ls;
}

// Selección por el mapa: Map(prueba → motivo). opts: { base, changed (rutas), mapa, edadH }
function elige({ base, changed, mapa, edadH }) {
  const elegidas = new Map();
  const add = (t, r) => { if (!elegidas.has(t)) elegidas.set(t, r); };
  const viejo = !(edadH <= 24); // acuerdo: mapa > 1 día → archivo entero
  const distintos = distintosDelMapa(mapa);
  const src = changed.filter((c) => /^src\/.*\.js$/.test(c));
  for (const f of src) {
    const corto = path.basename(f);
    if (!mapa.funciones[f]) { // archivo nuevo (o sin módulo en el bundle): las pruebas de los archivos que lo importan
      const nombre = corto.replace(/\.js$/, '');
      let imp = [];
      try { imp = sh('git grep -l -E ' + JSON.stringify("from ['\"][./a-zA-Z_-]*/" + nombre + "(\\.js)?['\"]|import\\(['\"][./a-zA-Z_-]*/" + nombre) + ' -- src').split('\n').filter(Boolean); } catch (e) { /* nadie lo importa */ }
      for (const i of imp) for (const t of tocan(mapa, i)) add(t, 'usa ' + path.basename(i) + ', que importa el nuevo ' + corto);
      continue;
    }
    const texto = leeRoot(f);
    if (texto === null || viejo || !distintos) {
      for (const t of tocan(mapa, f)) add(t, 'ejecuta ' + corto + (texto === null ? ' (borrado)' : viejo ? ' (mapa de > 1 día: archivo entero)' : ''));
      continue;
    }
    // la versión de BASE debe ser la que midió el mapa (si no, el orden de las funciones no vale): si no, archivo entero
    let txtBase = null; try { txtBase = sh('git show ' + base + ':' + f); } catch (e) { /* no existía en base */ }
    let txtMapa = txtBase; if (distintos.has(f)) { try { txtMapa = sh('git show ' + mapa.commit + ':' + f); } catch (e) { txtMapa = null; } }
    if (txtBase === null || txtBase !== txtMapa) { for (const t of tocan(mapa, f)) add(t, 'ejecuta ' + corto + ' (cambió desde el mapa: archivo entero)'); continue; }
    let fns; try { fns = funcionesSrc(txtBase); } catch (e) { fns = null; }
    if (!fns || fns.length !== mapa.funciones[f]) { for (const t of tocan(mapa, f)) add(t, 'ejecuta ' + corto + ' (funciones distintas del mapa: archivo entero)'); continue; }
    for (const l of lineasUtiles(base, f, txtBase, texto)) {
      // la función más interna que contiene la línea; si nadie la ejecutó, la que la envuelve (hasta el nivel superior)
      const cont = fns.filter((x) => x.ini <= l && l <= x.fin).sort((a, b) => b.ini - a.ini);
      let hecho = false;
      for (const fn of cont) {
        const ts = ejecutan(mapa, f, fn.i);
        if (ts.length) { for (const t of ts) add(t, 'ejecuta la función cambiada de ' + corto + ':' + fn.ini); hecho = true; break; }
      }
      if (!hecho && !cont.length) for (const t of tocan(mapa, f)) add(t, 'carga ' + corto + ' (cambió su nivel superior, línea ' + l + ')');
    }
  }
  return elegidas;
}

// ---- CACHÉ: prueba verde con el mismo código que ejecuta → no se repite ----
const leeCache = () => { try { return JSON.parse(fs.readFileSync(CACHE, 'utf8')); } catch (e) { return { verdes: {}, rojas: {}, secs: {}, diaria: null }; } };
const guardaCache = (c) => { fs.mkdirSync(path.dirname(CACHE), { recursive: true }); fs.writeFileSync(CACHE + '.tmp', JSON.stringify(c)); fs.renameSync(CACHE + '.tmp', CACHE); };

// huella de lo que ejecuta una prueba: su archivo, los ayudantes del simulador, lo que no es JS de src (estilos, página) y, de cada
// archivo de src que tocó, su nivel superior + el texto de las funciones que ejecutó (si el archivo no es el que midió el mapa: entero)
function huellaPrueba(prueba, mapa, distintos) {
  const entrada = mapa && mapa.pruebas[prueba];
  if (!entrada || !distintos) return null;
  const h = crypto.createHash('sha1');
  h.update(prueba + '\0' + (leeRoot('tests/sim/' + prueba) || ''));
  h.update(huellaFija());
  // su línea de ci.js (lo que comprueba), no ci.js entero: sumar una prueba no borra la caché de las demás
  for (const l of (leeRoot('tests/sim/ci.js') || '').split('\n')) if (l.includes("args: ['" + prueba + "'")) h.update(l);
  for (const f of Object.keys(entrada).sort()) {
    const t = leeRoot(f);
    h.update('\0' + f + '\0');
    if (t === null) { h.update('(borrado)'); continue; }
    if (distintos.has(f)) { h.update(t); continue; }
    let fns; try { fns = funcionesSrc(t); } catch (e) { h.update(t); continue; }
    const lineas = t.split('\n');
    const texto = (fn) => lineas.slice(fn.ini - 1, fn.fin).join('\n');
    // nivel superior = el archivo con TODAS las funciones de primer nivel en blanco
    const tapa = lineas.slice();
    for (const fn of fns) for (let l = fn.ini; l <= fn.fin; l++) tapa[l - 1] = '';
    h.update(tapa.join('\n'));
    for (const i of entrada[f]) if (i >= 0 && fns[i]) h.update('\0' + i + '\0' + texto(fns[i]));
  }
  return h.digest('hex');
}
let fija = null;
function huellaFija() { // ayudantes de tests/sim (no son escenarios) + lo que no es JS en src + página + compilación
  if (fija) return fija;
  const h = crypto.createHash('sha1');
  let lista = [];
  try { lista = sh('git ls-files -co --exclude-standard -- tests/sim/*.js tests/sim/package-lock.json tests/sim/build.sh index.html src').split('\n').filter(Boolean); } catch (e) { /* sin git */ }
  const ciSrc = leeRoot('tests/sim/ci.js') || '';
  const esEscenario = new Set([...ciSrc.matchAll(/args: \['([^']+\.js)'/g)].map((m) => 'tests/sim/' + m[1]));
  for (const f of lista.sort()) {
    if (esEscenario.has(f) || /^src\/.*\.js$/.test(f) || /tests\/sim\/(ci|prepush|zona|zona_mapa|subir|ci_aviso|candado|inestables|cobertura_baja)\.js$/.test(f)) continue;
    h.update(f + '\0' + (leeRoot(f) || '') + '\0');
  }
  return (fija = h.digest('hex'));
}

module.exports = { elige, lineasUtiles, inocuo, trozos, leeCache, guardaCache, huellaPrueba, distintosDelMapa, CACHE };
