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
// v2 (11-12, zona por BLOQUES, docs/parches/zona_bloques_11-12.md): SENTENCIAS de una función (sin entrar en sus funciones de dentro),
// en preorden por inicio. Webpack (development, sin babel) solo cambia nombres importados por expresiones: no añade ni quita sentencias,
// así que el orden k de una sentencia es el mismo en el bundle y en src (--revisa lo comprueba con la «firma» de cada archivo).
const ES_SENT = /(Statement|Declaration)$|^SwitchCase$/;
function sentencias(fn) {
  const out = [];
  const pila = [fn.body];
  while (pila.length) {
    const n = pila.pop();
    if (!n || typeof n.type !== 'string' || ES_FN.test(n.type)) continue;
    if (ES_SENT.test(n.type)) out.push(n);
    const hijos = [];
    for (const k of Object.keys(n)) {
      if (k === 'loc') continue;
      const v = n[k];
      if (Array.isArray(v)) for (const x of v) { if (x && typeof x.type === 'string') hijos.push(x); }
      else if (v && typeof v.type === 'string') hijos.push(v);
    }
    hijos.sort((a, b) => b.start - a.start);
    for (const h of hijos) pila.push(h);
  }
  return out.sort((a, b) => a.start - b.start || b.end - a.end);
}
// firma de un archivo = cuántas sentencias tiene cada función, en orden (si el bundle y src no coinciden, la zona vuelve a «por función»)
const firmaDe = (cuentas) => require('crypto').createHash('sha1').update(cuentas.join(',')).digest('hex').slice(0, 12);
// funciones de src con sus sentencias en líneas: [{ i, ini, fin, sents: [{ k, ini, fin }] }] y la firma del archivo
function funcionesSrcDet(texto) {
  const ast = acorn.parse(texto, { ecmaVersion: 'latest', sourceType: 'module', locations: true, allowHashBang: true });
  const fns = recorre(ast, []).map((f, i) => ({ i, ini: f.loc.start.line, fin: f.loc.end.line, sents: sentencias(f).map((n, k) => ({ k, ini: n.loc.start.line, fin: n.loc.end.line })) }));
  return { fns, firma: firmaDe(fns.map((f) => f.sents.length)) };
}
// «3,5-9,12» ⇄ [3,5,6,7,8,9,12] (el mapa guarda así las sentencias NO corridas, para que no crezca)
const aRangos = (l) => { const o = []; const s = [...new Set(l)].sort((a, b) => a - b); for (let i = 0; i < s.length; i++) { let j = i; while (j + 1 < s.length && s[j + 1] === s[j] + 1) j++; o.push(j > i ? s[i] + '-' + s[j] : String(s[i])); i = j; } return o.join(','); };
const deRangos = (t) => { const o = []; for (const p of String(t || '').split(',').filter(Boolean)) { const [a, b] = p.split('-').map(Number); for (let x = a; x <= (b === undefined ? a : b); x++) o.push(x); } return o; };
// módulos de src en un archivo del bundle: [{ archivo, ini, fin, fns: [inicio de cada función, en orden] }]
function modulosBundle(texto) {
  const ast = acorn.parse(texto, { ecmaVersion: 'latest', sourceType: 'script' });
  const mods = [];
  const pila = [ast];
  while (pila.length) {
    const n = pila.pop();
    if (!n || typeof n.type !== 'string') continue;
    if (n.type === 'Property' && n.key && typeof n.key.value === 'string' && /^\.\/src\/.*\.js$/.test(n.key.value) && n.value && ES_FN.test(n.value.type)) {
      const fnNodos = recorre(n.value.body, [], esWebpackD);
      const fns = fnNodos.map((f) => f.start);
      const sents = fnNodos.map((f) => sentencias(f).map((x) => [x.start, x.end]));
      mods.push({ archivo: n.key.value.slice(2), ini: n.start, fin: n.end, envoltura: n.value.start, fns, sents });
      continue;
    }
    for (const k of Object.keys(n)) { const v = n[k]; if (Array.isArray(v)) v.forEach((x) => x && typeof x.type === 'string' && pila.push(x)); else if (v && typeof v.type === 'string') pila.push(v); }
  }
  return mods.sort((a, b) => a.ini - b.ini);
}
module.exports = { funcionesSrc, funcionesSrcDet, sentencias, firmaDe, aRangos, deRangos, modulosBundle };

// --junta <salida.json> <parte1.json> …: une los mapas de las partes del CI (cada prueba corre en una sola parte; si sale en dos, se unen)
function junta(salida, partes) {
  const out = { version: 1, generado: new Date().toISOString(), commit: process.env.GITHUB_SHA || null, partes: 0, funciones: {}, pruebas: {} };
  const ds = [];
  for (const f of partes) {
    let d; try { d = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { console.log('✗ parte ilegible: ' + f); continue; }
    out.partes++; ds.push(d);
    Object.assign(out.funciones, d.funciones || {});
    for (const [t, arch] of Object.entries(d.pruebas || {})) {
      const p = out.pruebas[t] || (out.pruebas[t] = {});
      for (const [a, l] of Object.entries(arch)) p[a] = [...new Set((p[a] || []).concat(l))].sort((x, y) => x - y);
    }
  }
  // v2: solo si TODAS las partes son v2 (una v1 no dice qué bloques corrieron → la zona sigue «por función»). Una sentencia queda
  // «no corrida» en una prueba solo si no corrió en NINGUNA parte donde corrió su función.
  if (ds.length && ds.every((d) => d.version >= 2 && d.noejec && d.firmas)) {
    out.version = 2; out.firmas = {}; out.noejec = {};
    for (const d of ds) Object.assign(out.firmas, d.firmas);
    for (const [t, arch] of Object.entries(out.pruebas)) for (const [a, fnsT] of Object.entries(arch)) for (const i of fnsT) {
      let sin = null;
      for (const d of ds) {
        if (!((d.pruebas[t] || {})[a] || []).includes(i)) continue;
        const aqui = deRangos(((d.noejec[t] || {})[a] || {})[i]);
        sin = sin === null ? aqui : sin.filter((k) => aqui.includes(k));
      }
      if (sin && sin.length) ((out.noejec[t] || (out.noejec[t] = {}))[a] || (out.noejec[t][a] = {}))[i] = aRangos(sin);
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
      let ns = -1, fs0 = null; try { const d = funcionesSrcDet(fs.readFileSync(path.join(ROOT, a), 'utf8')); ns = d.fns.length; fs0 = d.firma; } catch (e) { ns = 'error: ' + e.message; }
      if (ns !== n) { mal++; console.log('✗ ' + a + ': bundle ' + n + ' / src ' + ns); continue; }
      // v2: mismas sentencias por función (si no, la zona de ese archivo vuelve sola a «por función»: no es error, se avisa)
      const mb = [].concat(...Object.values(porScript)).find((m) => m.archivo === a);
      if (mb && mb.sents && firmaDe(mb.sents.map((x) => x.length)) !== fs0) console.log('≈ ' + a + ': sentencias distintas entre bundle y src (zona por función en ese archivo)');
    }
    console.log((mal ? '✗ ' + mal : '✓ 0') + ' módulos con funciones distintas entre bundle y src (de ' + Object.keys(total).length + ')');
    if (mal) process.exit(1);
  }
  // función del bundle (inicio según V8) → [archivo, orden]; V8 empieza un método en su nombre y acorn en «(»: la más cercana
  const ubica = (mods, off) => {
    let lo = 0, hi = mods.length - 1, m = null;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (mods[mid].ini <= off) { m = mods[mid]; lo = mid + 1; } else hi = mid - 1; }
    if (!m || off > m.fin) return null;
    // 11-12: la envoltura del módulo (o el script entero de un módulo de src importado tal cual, offset 0) es su nivel superior (-1), no
    // la primera función que empiece a < 200 caracteres (antes un módulo cargado «ejecutaba» su primera función)
    if (off === m.envoltura) return [m.archivo, -1, m];
    let mejor = -1, dist0 = Infinity;
    for (let i = 0; i < m.fns.length; i++) { const d = m.fns[i] - off; if (d >= -20 && d <= 200 && Math.abs(d) < dist0) { dist0 = Math.abs(d); mejor = i; } if (d > 200) break; }
    if (mejor < 0 && Math.abs(off - m.envoltura) <= 200) mejor = -1; else if (mejor < 0) return null;
    return [m.archivo, mejor, m];
  };
  const pruebas = {};
  const noej = {}; // prueba → archivo → función → Set(sentencias no corridas), intersección entre procesos
  let crudosN = 0, sinUbicar = 0;
  for (const f of fs.existsSync(crudos) ? fs.readdirSync(crudos).filter((x) => x.endsWith('.json')) : []) {
    let d; try { d = JSON.parse(fs.readFileSync(path.join(crudos, f), 'utf8')); } catch (e) { continue; }
    crudosN++;
    const p = pruebas[d.prueba] || (pruebas[d.prueba] = {});
    const ne = noej[d.prueba] || (noej[d.prueba] = {});
    for (const [script, lista] of Object.entries(d.scripts || {})) {
      let mods = porScript[script];
      if (!mods && /^src\//.test(script)) { // módulo de src importado tal cual: un solo «módulo», el archivo entero
        try {
          const t = fs.readFileSync(path.join(path.resolve(build), script), 'utf8');
          const ast = acorn.parse(t, { ecmaVersion: 'latest', sourceType: 'module', allowHashBang: true });
          const fnNodos = recorre(ast, []);
          mods = porScript[script] = [{ archivo: script, ini: 0, fin: t.length, envoltura: 0, fns: fnNodos.map((f) => f.start), sents: fnNodos.map((f) => sentencias(f).map((x) => [x.start, x.end])) }];
          total[script] = total[script] || mods[0].fns.length;
        } catch (e) { continue; }
      }
      if (!mods) continue;
      for (const x of lista) {
        const off = Array.isArray(x) ? x[0] : x;
        const u = ubica(mods, off);
        if (!u) { sinUbicar++; continue; }
        (p[u[0]] || (p[u[0]] = new Set())).add(u[1]);
        if (u[1] < 0) continue; // nivel superior del módulo: sin bloques
        // v2: sentencias de esta función que caen enteras dentro de un trozo que no corrió en este proceso
        const st = (u[2].sents || [])[u[1]] || [];
        const rangos = Array.isArray(x) && Array.isArray(x[2]) ? x[2] : [];
        const aqui = new Set(); for (let k = 0; k < st.length; k++) if (rangos.some((r) => r[0] <= st[k][0] && st[k][1] <= r[1])) aqui.add(k);
        const porA = ne[u[0]] || (ne[u[0]] = {});
        porA[u[1]] = porA[u[1]] === undefined ? aqui : new Set([...porA[u[1]]].filter((k) => aqui.has(k)));
      }
    }
  }
  const out = { version: 2, generado: new Date().toISOString(), commit: process.env.GITHUB_SHA || null, funciones: total, pruebas: {}, firmas: {}, noejec: {} };
  for (const [t, arch] of Object.entries(pruebas)) { out.pruebas[t] = {}; for (const [a, s] of Object.entries(arch)) out.pruebas[t][a] = [...s].sort((x, y) => x - y); }
  // v2: firma de cada archivo del bundle (cuántas sentencias tiene cada función) y, por prueba, lo que NO corrió (rangos compactos)
  for (const mods of Object.values(porScript)) for (const m of mods) if (m.sents) out.firmas[m.archivo] = firmaDe(m.sents.map((x) => x.length));
  for (const [t, arch] of Object.entries(noej)) for (const [a, fns] of Object.entries(arch)) for (const [i, set] of Object.entries(fns)) {
    if (set.size) ((out.noejec[t] || (out.noejec[t] = {}))[a] || (out.noejec[t][a] = {}))[i] = aRangos([...set]);
  }
  fs.mkdirSync(path.dirname(path.resolve(salida)), { recursive: true });
  fs.writeFileSync(salida, JSON.stringify(out));
  console.log('Mapa de cobertura: ' + Object.keys(out.pruebas).length + ' pruebas (' + crudosN + ' procesos), ' + Object.keys(total).length + ' archivos de src' + (sinUbicar ? ', ' + sinUbicar + ' funciones sin ubicar (fuera de src)' : '') + ' → ' + salida);
}
