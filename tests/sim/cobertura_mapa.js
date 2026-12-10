// PROTOCOLO DE ZONA, paquete 1 (docs/parches/protocolo_zona.md): junta lo que midió cobertura_hook.js en cada prueba y arma el MAPA
// prueba → archivo de src → funciones que ejecutó. Una función se nombra por su ORDEN dentro de su archivo (recorrido del árbol de
// acorn: 0, 1, 2…), igual en el bundle que en src (webpack development sin devtool ni babel no añade ni quita funciones; solo se
// saltan sus propios «getters» de export y la envoltura del módulo). -1 = el archivo se cargó (su nivel superior corrió).
// Así el paquete 2 pasa una línea cambiada de src → función que la contiene (mismo recorrido) → pruebas que la ejecutaron.
// Uso: node tests/sim/cobertura_mapa.js <dir_crudos> <dir_build> <salida.json> [--revisa]
//      node tests/sim/cobertura_mapa.js --junta <salida.json> <parte1.json> <parte2.json> …
//      --revisa: comprueba que cada módulo del bundle tiene las mismas funciones que su archivo de src (si no, el orden no vale)
'use strict';
const fs = require('fs');
const path = require('path');
const SIM = __dirname;
const ROOT = path.resolve(SIM, '../..');
let acorn0 = null; // se carga al usarlo (--junta no lo necesita)
const acornCarga = () => { for (const p of [path.join(SIM, '.deps/node_modules/acorn'), path.join(SIM, 'node_modules/acorn'), 'acorn']) { try { return require(p); } catch (e) { /* siguiente */ } } throw new Error('sin acorn'); };
const acorn = { parse: (...a) => (acorn0 || (acorn0 = acornCarga())).parse(...a) };

const ES_FN = /^(FunctionDeclaration|FunctionExpression|ArrowFunctionExpression)$/;
const esWebpackD = (n) => n.type === 'CallExpression' && n.callee && n.callee.type === 'MemberExpression' && n.callee.object && n.callee.object.name === '__webpack_require__' && n.callee.property && n.callee.property.name === 'd';
// funciones de un árbol en preorden (por inicio); saltar(n) = no entrar en ese nodo
function recorre(nodo, fns, saltar) {
  const pila = [nodo];
  while (pila.length) {
    const n = pila.pop();
    if (!n || typeof n.type !== 'string' || (saltar && saltar(n))) continue;
    if (ES_FN.test(n.type)) fns.push(n);
    const hijos = [];
    for (const k of Object.keys(n)) {
      if (k === 'loc') continue;
      const v = n[k];
      if (Array.isArray(v)) for (const x of v) { if (x && typeof x.type === 'string') hijos.push(x); }
      else if (v && typeof v.type === 'string') hijos.push(v);
    }
    hijos.sort((a, b) => b.start - a.start); // la pila saca primero el de menor inicio
    for (const h of hijos) pila.push(h);
  }
  return fns.sort((a, b) => a.start - b.start);
}
// funciones de un archivo de src: [{ i, ini, fin (líneas, 1…) }]
function funcionesSrc(texto) {
  const ast = acorn.parse(texto, { ecmaVersion: 'latest', sourceType: 'module', locations: true, allowHashBang: true });
  return recorre(ast, []).map((f, i) => ({ i, ini: f.loc.start.line, fin: f.loc.end.line }));
}
// módulos de src en un archivo del bundle: [{ archivo, ini, fin, fns: [inicio de cada función, en orden] }]
function modulosBundle(texto) {
  const ast = acorn.parse(texto, { ecmaVersion: 'latest', sourceType: 'script' });
  const mods = [];
  const pila = [ast];
  while (pila.length) {
    const n = pila.pop();
    if (!n || typeof n.type !== 'string') continue;
    if (n.type === 'Property' && n.key && typeof n.key.value === 'string' && /^\.\/src\/.*\.js$/.test(n.key.value) && n.value && ES_FN.test(n.value.type)) {
      const fns = recorre(n.value.body, [], esWebpackD).map((f) => f.start);
      mods.push({ archivo: n.key.value.slice(2), ini: n.start, fin: n.end, envoltura: n.value.start, fns });
      continue;
    }
    for (const k of Object.keys(n)) { const v = n[k]; if (Array.isArray(v)) v.forEach((x) => x && typeof x.type === 'string' && pila.push(x)); else if (v && typeof v.type === 'string') pila.push(v); }
  }
  return mods.sort((a, b) => a.ini - b.ini);
}
module.exports = { funcionesSrc, modulosBundle };

// --junta <salida.json> <parte1.json> …: une los mapas de las partes del CI (cada prueba corre en una sola parte; si sale en dos, se unen)
function junta(salida, partes) {
  const out = { version: 1, generado: new Date().toISOString(), commit: process.env.GITHUB_SHA || null, partes: 0, funciones: {}, pruebas: {} };
  for (const f of partes) {
    let d; try { d = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { console.log('✗ parte ilegible: ' + f); continue; }
    out.partes++;
    Object.assign(out.funciones, d.funciones || {});
    for (const [t, arch] of Object.entries(d.pruebas || {})) {
      const p = out.pruebas[t] || (out.pruebas[t] = {});
      for (const [a, l] of Object.entries(arch)) p[a] = [...new Set((p[a] || []).concat(l))].sort((x, y) => x - y);
    }
  }
  fs.mkdirSync(path.dirname(path.resolve(salida)), { recursive: true });
  fs.writeFileSync(salida, JSON.stringify(out));
  console.log('Mapa de cobertura junto: ' + out.partes + ' partes, ' + Object.keys(out.pruebas).length + ' pruebas, ' + Object.keys(out.funciones).length + ' archivos de src → ' + salida);
  return out.partes;
}
module.exports.junta = junta;

if (require.main === module && process.argv[2] === '--junta') {
  if (!process.argv[3] || !junta(process.argv[3], process.argv.slice(4))) process.exit(1);
} else if (require.main === module) {
  const [crudos, build, salida] = process.argv.slice(2);
  if (!crudos || !build || !salida) { console.log('Uso: node tests/sim/cobertura_mapa.js <dir_crudos> <dir_build> <salida.json> [--revisa]'); process.exit(2); }
  const dist = path.join(path.resolve(build), 'dist/js');
  const porScript = {}; // nombre del archivo del bundle → módulos
  for (const f of fs.readdirSync(dist).filter((x) => /^(app|main)\..*\.js$/.test(x))) porScript[f] = modulosBundle(fs.readFileSync(path.join(dist, f), 'utf8'));
  const total = {};
  for (const mods of Object.values(porScript)) for (const m of mods) total[m.archivo] = m.fns.length;
  if (process.argv.includes('--revisa')) {
    let mal = 0;
    for (const [a, n] of Object.entries(total)) {
      let ns = -1; try { ns = funcionesSrc(fs.readFileSync(path.join(ROOT, a), 'utf8')).length; } catch (e) { ns = 'error: ' + e.message; }
      if (ns !== n) { mal++; console.log('✗ ' + a + ': bundle ' + n + ' / src ' + ns); }
    }
    console.log((mal ? '✗ ' + mal : '✓ 0') + ' módulos con funciones distintas entre bundle y src (de ' + Object.keys(total).length + ')');
    if (mal) process.exit(1);
  }
  // función del bundle (inicio según V8) → [archivo, orden]; V8 empieza un método en su nombre y acorn en «(»: la más cercana
  const ubica = (mods, off) => {
    let lo = 0, hi = mods.length - 1, m = null;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (mods[mid].ini <= off) { m = mods[mid]; lo = mid + 1; } else hi = mid - 1; }
    if (!m || off > m.fin) return null;
    let mejor = -1, dist0 = Infinity;
    for (let i = 0; i < m.fns.length; i++) { const d = m.fns[i] - off; if (d >= -20 && d <= 200 && Math.abs(d) < dist0) { dist0 = Math.abs(d); mejor = i; } if (d > 200) break; }
    if (mejor < 0 && Math.abs(off - m.envoltura) <= 200) mejor = -1; else if (mejor < 0) return null;
    return [m.archivo, mejor];
  };
  const pruebas = {};
  let crudosN = 0, sinUbicar = 0;
  for (const f of fs.existsSync(crudos) ? fs.readdirSync(crudos).filter((x) => x.endsWith('.json')) : []) {
    let d; try { d = JSON.parse(fs.readFileSync(path.join(crudos, f), 'utf8')); } catch (e) { continue; }
    crudosN++;
    const p = pruebas[d.prueba] || (pruebas[d.prueba] = {});
    for (const [script, lista] of Object.entries(d.scripts || {})) {
      let mods = porScript[script];
      if (!mods && /^src\//.test(script)) { // módulo de src importado tal cual: un solo «módulo», el archivo entero
        try {
          const t = fs.readFileSync(path.join(path.resolve(build), script), 'utf8');
          const ast = acorn.parse(t, { ecmaVersion: 'latest', sourceType: 'module', allowHashBang: true });
          mods = porScript[script] = [{ archivo: script, ini: 0, fin: t.length, envoltura: 0, fns: recorre(ast, []).map((f) => f.start) }];
          total[script] = total[script] || mods[0].fns.length;
        } catch (e) { continue; }
      }
      if (!mods) continue;
      for (const x of lista) {
        const off = Array.isArray(x) ? x[0] : x;
        const u = ubica(mods, off);
        if (!u) { sinUbicar++; continue; }
        (p[u[0]] || (p[u[0]] = new Set())).add(u[1]);
      }
    }
  }
  const out = { version: 1, generado: new Date().toISOString(), commit: process.env.GITHUB_SHA || null, funciones: total, pruebas: {} };
  for (const [t, arch] of Object.entries(pruebas)) { out.pruebas[t] = {}; for (const [a, s] of Object.entries(arch)) out.pruebas[t][a] = [...s].sort((x, y) => x - y); }
  fs.mkdirSync(path.dirname(path.resolve(salida)), { recursive: true });
  fs.writeFileSync(salida, JSON.stringify(out));
  console.log('Mapa de cobertura: ' + Object.keys(out.pruebas).length + ' pruebas (' + crudosN + ' procesos), ' + Object.keys(total).length + ' archivos de src' + (sinUbicar ? ', ' + sinUbicar + ' funciones sin ubicar (fuera de src)' : '') + ' → ' + salida);
}
