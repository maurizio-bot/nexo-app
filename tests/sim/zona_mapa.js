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
const { funcionesSrc, funcionesSrcDet, deRangos } = require('./cobertura_mapa');

const SIM = __dirname;
const ROOT = path.resolve(SIM, '../..');
// FOCO 23·2: ZONA_CACHE = caché de otra carpeta (la del tren en worktree aparte usa la de la principal: reusa el veredicto de cada
// prueba cuyo código no cambió al combinar, por su huella)
const CACHE = process.env.ZONA_CACHE || path.join(SIM, 'builds', 'zona_cache.json');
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

// v2 (11-12, zona por BLOQUES): como lineasUtiles pero una inserción es un HUECO entre dos líneas de base ({ hueco: a } = entre a y a+1),
// no las dos líneas: así lo añadido dentro de un `if` cuenta como de ese `if`, no de la línea de su cabecera. Cambios: { l }.
function puntosUtiles(base, archivo, txtBase, txtNuevo) {
  let hs, fnsNuevo, ast;
  try {
    hs = trozos(base, archivo);
    ast = acornDe().parse(txtNuevo, { ecmaVersion: 'latest', sourceType: 'module', locations: true, allowHashBang: true });
    fnsNuevo = funcionesSrc(txtNuevo);
  } catch (e) { return lineasCambiadas(base, archivo).map((l) => ({ l })); }
  const ps = [];
  for (const h of hs) {
    if (inocuo(h, fnsNuevo, ast, txtBase)) continue;
    if (h.nb === 0) ps.push({ hueco: h.b }); else for (let l = h.b; l < h.b + h.nb; l++) ps.push({ l });
  }
  return ps;
}
// v2, PURA: pruebas del mapa afectadas por UN punto cambiado de un archivo (det = funcionesSrcDet de la versión de BASE).
// Devuelve { pruebas, motivo } o null si el punto cae fuera de toda función (nivel superior: lo decide quien llama).
//  1. función más interna que contiene el punto; si ninguna prueba la ejecutó, la que la envuelve (como v1);
//  2. dentro de ella, la SENTENCIA del punto: en una línea, la más externa que EMPIEZA en esa línea (la cabecera de un `if` es el `if`
//     entero) y, si ninguna empieza ahí, la más interna que la contiene; en un hueco, la más interna que lo abarca;
//  3. pruebas = las que ejecutaron la función y no tienen esa sentencia entre sus «no corridas». Sin sentencia (cabecera de la función,
//     flecha de una expresión) = toda la función, como v1. Si ninguna prueba corrió esa sentencia, ninguna del mapa la puede notar:
//     quedan las nuevas, las de la prueba cambiada y las contrapruebas al azar (prepush.js), y el CI de rev/* corre TODAS igual.
function pruebasDePunto(mapa, f, det, punto) {
  const dentro = (x) => (punto.hueco !== undefined ? x.ini <= punto.hueco && punto.hueco + 1 <= x.fin : x.ini <= punto.l && punto.l <= x.fin);
  const cont = det.fns.filter(dentro).sort((a, b) => b.ini - a.ini || a.fin - b.fin);
  if (!cont.length) return null;
  const corto = path.basename(f);
  for (const fn of cont) {
    const ts = ejecutan(mapa, f, fn.i);
    if (!ts.length) continue;
    let s = null;
    if (punto.hueco === undefined) s = fn.sents.filter((x) => x.ini === punto.l).sort((a, b) => b.fin - a.fin || a.k - b.k)[0] || null;
    if (!s) s = fn.sents.filter(dentro).sort((a, b) => (b.ini - a.ini) || (a.fin - b.fin) || (b.k - a.k))[0] || null;
    if (!s) return { pruebas: ts, motivo: 'ejecuta la función cambiada de ' + corto + ':' + fn.ini };
    const noCorre = (t) => deRangos(((mapa.noejec[t] || {})[f] || {})[fn.i]).includes(s.k);
    return { pruebas: ts.filter((t) => !noCorre(t)), motivo: 'ejecuta el bloque cambiado de ' + corto + ':' + s.ini };
  }
  return { pruebas: [], motivo: '' };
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
    // v2: mapa con bloques y las mismas sentencias que midió (firma) → por SENTENCIA; si no, por función como siempre
    let det = null; if (mapa.version >= 2 && mapa.noejec && mapa.firmas && mapa.firmas[f]) { try { det = funcionesSrcDet(txtBase); } catch (e) { det = null; } }
    if (det && det.firma === mapa.firmas[f]) {
      for (const p of puntosUtiles(base, f, txtBase, texto)) {
        const r = pruebasDePunto(mapa, f, det, p);
        if (r === null) { for (const t of tocan(mapa, f)) add(t, 'carga ' + corto + ' (cambió su nivel superior, línea ' + (p.l || p.hueco) + ')'); continue; }
        for (const t of r.pruebas) add(t, r.motivo);
      }
      continue;
    }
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

// 11-12 (ejecutor: «al reiniciar la zona empieza de cero»): cada línea de resultado de ci.js se apunta en la caché AL MOMENTO (prepush.js
// guarda tras cada una), no solo al final: una zona cortada o relanzada con otro código salta lo ya verde con el mismo código que ejecuta.
// clave(f) = huella de la prueba (lo que ejecuta) o, sin mapa, «arbol:<huella del árbol>»: mismo código + misma prueba = mismo resultado.
// «≈ INESTABLE (pasa sola, falló con carga)» = ci.js la repitió SOLA y pasó (si falla dos veces sale «✗✗» y es roja): no es roja de 7
// días (antes la caché la apuntaba así y la ponía primera en cada zona durante una semana); tampoco se guarda como verde: se repite.
const RES = /^(✓|✗|≈ INESTABLE \(pasa sola, falló con carga\):) (.*?) \((\d+) s\)/;
function apuntaLinea(cache, linea, porNombre, clave, ahora) {
  const m = RES.exec(linea);
  const f = m && porNombre.get(m[2]);
  if (!f) return null;
  cache.secs[f] = Math.max(Number(m[3]), m[1] === '✓' ? 0 : cache.secs[f] || 0);
  if (m[1] === '✓') { const k = clave(f); if (k && !((cache.rojasRun || {})[f] !== undefined)) cache.verdes[f] = k; return { f, estado: 'verde' }; }
  const rr = cache.rojasRun || (cache.rojasRun = {});
  if (m[1] === '✗') { if (!(f in rr)) rr[f] = cache.rojas[f] || null; cache.rojas[f] = ahora || new Date().toISOString(); delete cache.verdes[f]; return { f, estado: 'roja' }; }
  // el ✗ de esta misma corrida era la carga: se deshace (vuelve la fecha de roja que hubiera antes, si había)
  if (f in rr) { if (rr[f]) cache.rojas[f] = rr[f]; else delete cache.rojas[f]; }
  delete cache.verdes[f]; (cache.notas || (cache.notas = {}))[f] = 'inestable: pasó al repetirla sola ' + (ahora || new Date().toISOString());
  return { f, estado: 'inestable' };
}

// huella de lo que ejecuta una prueba: su archivo, los ayudantes del simulador, lo que no es JS de src (estilos, página) y, de cada
// archivo de src que tocó, su nivel superior + el texto de las funciones que ejecutó (si el archivo no es el que midió el mapa: entero)
// 23-12: cada archivo se analizaba otra vez por CADA prueba que lo toca (725 × ~300): más de 5 min de CPU antes de la primera prueba
const yaVistas = new Map();
const fnsDe = (t) => { let f = yaVistas.get(t); if (!f) yaVistas.set(t, f = funcionesSrc(t)); return f; };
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
    let fns; try { fns = fnsDe(t); } catch (e) { h.update(t); continue; }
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

// 15-12 (dueño, arreglo de raíz): el mapa solo conoce las pruebas que existían cuando el CI lo generó; las nuevas («fuera») no
// salen en ninguna regla suya y quedaban SIEMPRE sin elegir (medido: 56 de 622). Con mapa viejo o sin mapa, además, la zona
// bajaba a «por nombre» sin decir nada. Ahora: toda prueba que el mapa no conoce (o TODAS si no hay mapa) usa la regla D (tema del
// nombre + zona del envío cambiada); y se devuelve un aviso visible si el mapa falta o tiene > 24 h.
const T_BT = /bluetooth|jump|puente|zombi|lpvida|enlace|btonoff/i, T_NET = /internet|relé|rele|puente|buzón|saludo|tor\b|wi-?fi/i;
function respaldoFuera({ scen, mapa, zoneBt, zoneNet, edadH, dinamica, srcCambiado }) {
  const elegidas = new Map(), vistos = new Set(), fuera = [];
  const conocida = (f) => !!(mapa && mapa.pruebas && mapa.pruebas[f]);
  for (const s of scen) {
    if (conocida(s.file)) continue;
    if (!vistos.has(s.file)) { vistos.add(s.file); fuera.push(s.file); }
    const head = s.file + ' ' + s.name.slice(0, 70);
    const pref = mapa ? 'fuera del mapa: ' : '';
    if (zoneBt && T_BT.test(head) && !elegidas.has(s.file)) elegidas.set(s.file, pref + 'Bluetooth y cambió esa parte del envío');
    if (zoneNet && T_NET.test(head) && !elegidas.has(s.file)) elegidas.set(s.file, pref + 'internet y cambió esa parte del envío');
    // 15-12 (A): sin import estático y con nombre de otro tema, pero carga el bundle o src/ por fs/new Function/dist: puede ejecutar lo cambiado
    if (srcCambiado && dinamica && !elegidas.has(s.file) && dinamica(s.file)) elegidas.set(s.file, pref + 'carga el bundle o src/ sin import estático y cambió src/ o plugins/');
  }
  let aviso = '';
  if (!mapa) aviso = '✗ SIN MAPA DE COBERTURA (B16): TODAS las pruebas son desconocidas; elige con el grafo de imports + regla D (palabras del nombre), MUCHO más lenta. Causa: `node tests/sim/cobertura_baja.js`; arréglala, no la esperes.';
  else {
    if (!(edadH <= 24)) aviso = '⚠ MAPA VIEJO (' + (isFinite(edadH) ? edadH.toFixed(1) + ' h' : 'sin fecha') + '): se usa el archivo entero de cada cambio; el CI debe regenerarlo.';
    if (fuera.length) aviso += (aviso ? ' ' : '') + '⚠ ' + fuera.length + ' prueba(s) del CI fuera del mapa (nuevas): entran por el grafo de imports y la regla D.';
  }
  return { elegidas, fuera, aviso };
}

module.exports = { respaldoFuera, T_BT, T_NET, elige, lineasUtiles, puntosUtiles, pruebasDePunto, apuntaLinea, inocuo, trozos, leeCache, guardaCache, huellaPrueba, distintosDelMapa, CACHE };
