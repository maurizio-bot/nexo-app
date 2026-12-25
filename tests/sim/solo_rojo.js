// SOLO LO ROJO (dueño 12-12 19:53 y 24-12 22:11 MX: «si se presenta algo rojo, se ataca lo rojo y se deja lo verde»). Qué pruebas pueden haber
// cambiado de resultado desde un árbol donde ya salieron verdes: las demás conservan su verde. Lo usan la revisión del CI (reuso_ci.js) y la
// previa local (prepush.js con --cambio): UNA regla para las dos. Antes el CI decidía por parte entera y un .css mandaba repetir las 12 (rev/3b4c0da
// tras rev/0a668f3), y la previa volvía a llenar sus 10 minutos con otras. Lo vigila solorojo.js. PURA salvo `elige` (git). Ante la duda, corre.
'use strict';
const path = require('path');
const crypto = require('crypto');

// los archivos de tests/sim que carga un guion, con lo que cargan ellos
function cierre(guiones, leer) {
  const ver = new Set(), cola = guiones.map((g) => 'tests/sim/' + g);
  while (cola.length) {
    const f = cola.shift(); if (ver.has(f)) continue; ver.add(f);
    const t = leer(f); if (t === null) continue;
    for (const m of t.matchAll(/(?:require\(|from\s+|import\()\s*['"]\.\/([^'"]+)['"]/g)) {
      let d = 'tests/sim/' + m[1]; if (!/\.(c|m)?js(on)?$/.test(d)) d += '.js';
      if (!ver.has(d)) cola.push(d);
    }
  }
  return ver;
}
const leeApp = (t) => /\bsrc\b|buildDir|builds\/|\bdist\b|importSrc/.test(t || '');
const NADA = (f) => f === '.gitignore' || /^docs\/|^\.claude\/|^ios\//.test(f) || (/^[^/]+\.md$/.test(f) && f !== 'NOVEDADES.md');

// quién ve los estilos: las de navegador de verdad y las que leen un .css o el estilo calculado (nombrar «styles.css» en un filtro de registros, no)
const ESTILOS = /['"]playwright|chromium\.launch|getComputedStyle|src\/styles|(?:readFileSync|leer?|read)\([^\n]*\.css/;
const COMUN = 0.3;
const toca1de10 = (g, base) => parseInt(crypto.createHash('sha1').update(g + base).digest('hex').slice(0, 8), 16) % 10 === 0;
// el archivo y lo que exporta, sin los nombres tan comunes que no dicen nada (están en más del 15 % de las pruebas)
function nombres(f, d) {
  const ids = [path.basename(f, '.js') + '\\.js', path.basename(f, '.js') + "'"], t = d.leer(f) || '';
  for (const m of t.matchAll(/export\s+(?:async\s+)?(?:function\*?|const|let|var|class)\s+([A-Za-z_$][\w$]{3,})/g)) { const n = d.guiones.filter((g) => (d.leer('tests/sim/' + g) || '').includes(m[1])).length; if (n <= d.guiones.length * 0.15) ids.push('\\b' + m[1].replace(/\$/g, '\\$') + '\\b'); }
  return new RegExp(ids.join('|'));
}
const CAPAS = 'tests/sim/capas_guard.js';
const lineasDistintas = (x, y) => { const a = new Set((x || '').split('\n')), b = new Set((y || '').split('\n')); return [...a].filter((l) => !b.has(l)).concat([...b].filter((l) => !a.has(l))); };
const tapa = (css) => ((css || '').match(/(?:z-index|position|display)\s*:[^;}]+/g) || []).map((x) => x.replace(/\s+/g, '')).sort().join('|'); // las declaraciones, no la línea: una línea retocada en otra cosa no cuenta
/** d = { guiones, cambiados, mapa, base, edadH, leer, leerBase, elige, arreglo } → { todas: motivo } o { cuales: Map(guion → motivo) } */
function afectadas(d) {
  const out = new Map(), propios = new Set(d.guiones), src = [], memo = new Map();
  const add = (g, r) => { if (propios.has(g) && !out.has(g)) out.set(g, r); };
  const de = (g) => { if (!memo.has(g)) { const c = cierre([g], d.leer); memo.set(g, { c, t: [...c].filter((f) => f !== CAPAS).map((f) => d.leer(f) || '').join('\n') }); } return memo.get(g); };
  const porTexto = (re, r) => { for (const g of propios) if (re.test(de(g).t)) add(g, r); };
  for (const f of d.cambiados) {
    if (NADA(f)) continue;
    if (f === 'tests/sim/ci.js') {
      for (const l of lineasDistintas(d.leerBase(f), d.leer(f))) {
        if (!l.trim() || /^\s*\/\//.test(l)) continue;
        const m = /args: \['([^']+)'/.exec(l);
        if (!m) return { todas: 'ci.js: cambió una línea que no es de una prueba' };
        add(m[1], 'ci.js: cambió su línea');
      }
      continue;
    }
    if (f === 'NOVEDADES.md') { porTexto(/NOVEDADES/, 'lee NOVEDADES.md'); continue; }
    if (/^tests\/sim\/(package(-lock)?\.json|build\.sh|ci_partes\.js(on)?)$/.test(f)) return { todas: f };
    if (/^tests\/sim\//.test(f)) { const n = path.basename(f); for (const g of propios) if (de(g).c.has(f) || (!/\.js$/.test(n) && de(g).t.includes(n))) add(g, 'usa ' + n); continue; }
    if (/^src\/.*\.js$/.test(f)) { src.push(f); continue; }
    if (/\.css$/.test(f)) {
      porTexto(ESTILOS, 'mira los estilos (' + path.basename(f) + ')');
      // capas_guard.js (en 557 pruebas) mira si una pantalla tapa a otra: solo si cambió algo que tapa
      if (tapa(d.leerBase(f)) !== tapa(d.leer(f))) for (const g of propios) if (de(g).c.has(CAPAS)) add(g, 'mira qué pantalla tapa a otra (' + path.basename(f) + ')');
      continue;
    }
    if (/^plugins\/|^tests\/(kotlin|vectores)|^android\//.test(f)) { const n = path.basename(f); porTexto(new RegExp('plugins/|\\.kt\\b|vectores|' + n.replace(/[^\w.]/g, '.')), 'lee lo nativo (' + n + ')'); continue; }
    // el flujo del CI: a las pruebas les importa la máquina y lo que se instala; lo demás, solo a las que lo leen
    if (/^\.github\//.test(f) && !lineasDistintas(d.leerBase(f), d.leer(f)).some((l) => !/^\s*#|playwright install/.test(l) && /runs-on|node-version|java-version|setup-|npm |npx |playwright|build\.sh|ci\.js/.test(l))) { porTexto(/\.github/, 'lee el flujo del CI'); continue; }
    return { todas: f + ' (no se sabe a quién toca)' };
  }
  if (src.length) {
    if (!d.mapa || !d.mapa.pruebas) return { todas: 'cambió src y no hay mapa' };
    const conocidas = Object.keys(d.mapa.pruebas).length;
    for (const f of src) {
      let el; try { el = d.elige({ base: d.base, changed: [f], mapa: d.mapa, edadH: d.edadH }); } catch (e) { return { todas: 'mapa: ' + e.message }; }
      // En un ARREGLO tras una revisión, lo que corre al abrir la app (press.js, main.js) lo ejecutan casi todas sin mirarlo: ahí bastan las que
      // nombran el archivo o lo que exporta y una de cada diez (si el arranque se rompe, caen todas; el reparto cambia con cada base). En una APK nueva, todas.
      const comun = d.arreglo && el.size > conocidas * COMUN;
      const nombra = comun ? nombres(f, d) : null;
      for (const [g, r] of el) if (!comun) add(g, r); else if (nombra.test(de(g).t)) add(g, 'mira ' + path.basename(f)); else if (toca1de10(g, d.base)) add(g, 'muestra de ' + path.basename(f));
    }
    for (const g of propios) if (!d.mapa.pruebas[g] && leeApp(de(g).t)) add(g, 'lee la app y el mapa no la conoce');
  }
  return { cuales: out };
}

// Lo que dice el registro de una corrida: nombre → { de, at } de cada verde (el suyo o el que ya traía de antes con su fecha)
const LINEA = /^(?:\d{4}-\d\d-\d\dT\S+Z )?(✓|✗✗|✗|≈ INESTABLE \(pasa sola, falló con carga\):|↺) (.*)$/;
function verdesDe(registro, de, at) {
  const v = new Map(), mal = new Set();
  for (const l of String(registro).split('\n')) {
    const m = LINEA.exec(l.replace(/\r$/, '')); if (!m) continue;
    if (m[1] === '✓') { const n = /^(.*) \(\d+ s\)$/.exec(m[2]); if (n) v.set(n[1], { de, at }); continue; }
    if (m[1] === '↺') { const n = /^(.*) · verde en (\S+) (\S+)$/.exec(m[2]); if (n) v.set(n[1], { de: n[2], at: n[3] }); continue; }
    const n = /^(.*?)(?: \(\d+ s\)|: falla también sola)/.exec(m[2]); if (n) mal.add(n[1]); // roja, o que pasó solo al repetirla: se corre otra vez
  }
  for (const n of mal) v.delete(n);
  return v;
}
// Sin el registro (el CI no siempre deja bajarlo: rev/b58a8af, a6ef06e y 1bf201c repitieron las ~950 por eso): los mismos verdes por el resultado del
// trabajo y sus avisos. `avisos` = [{ title, message }]: «ROJA» = una roja o inestable; «REUSO» = la hora del verde más viejo que traía. Una prueba
// cuenta como verde si ya estaba en el ci.js de aquella revisión y no la nombra ninguna roja. Roja sin decir cuáles, o cortado: ninguno.
function verdesPorAvisos(d) {
  const v = new Map(), mal = new Set(d.avisos.filter((a) => a.title === 'ROJA').map((a) => a.message.trim()));
  if (!/^(success|failure)$/.test(d.conclusion || '') || (d.conclusion === 'failure' && !mal.size) || mal.has('MUCHAS')) return v;
  const viejo = d.avisos.filter((a) => a.title === 'REUSO').map((a) => a.message.trim()).filter((x) => Date.parse(x) < Date.parse(d.at)).sort()[0];
  const plano = String(d.ciBase || '').replace(/\\(.)/g, '$1');
  for (const n of d.nombres) if (!mal.has(n) && plano.includes("{ name: '" + n + "'")) v.set(n, { de: d.de, at: viejo || d.at });
  return v;
}
const MAX_H = 24; // un verde vale un día: ninguna prueba se queda sin correr de verdad más que eso

/** pruebas: [{ name, file }] · verdes: verdesDe(...) · af: afectadas(...) · siempre: Set de guiones baratos → { corre: [{name, por}], salta: [{name, de, at}] } */
function reparte(pruebas, verdes, af, siempre, ahora) {
  const corre = [], salta = [];
  for (const p of pruebas) {
    const v = verdes.get(p.name);
    const por = !v ? 'no estaba en verde' : af.todas ? af.todas : af.cuales.has(p.file) ? af.cuales.get(p.file) : siempre.has(p.file) ? 'dura 1 s o menos' : !(ahora - Date.parse(v.at) < MAX_H * 36e5) ? 'su verde tiene más de un día' : null;
    if (por) corre.push({ name: p.name, por }); else salta.push({ name: p.name, de: v.de, at: v.at });
  }
  return { corre, salta };
}
module.exports = { afectadas, cierre, leeApp, verdesDe, verdesPorAvisos, reparte, MAX_H };
