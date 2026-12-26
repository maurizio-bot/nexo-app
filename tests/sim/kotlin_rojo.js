// SOLO LO ROJO, para el trabajo `kotlin` del CI (dueño 26-12: «se revisa solo la parte roja… la revisión completa va en contra de mi regla»;
// rev/3fd61ec: falló una clase, el arreglo tocó solo esa prueba y se repetían las 196, 12 min). Lo mismo que solo_rojo.js hace con las del
// simulador, CLASE por clase y con el criterio de kotlinTests (zona.js): corre lo que no quedó en verde, lo cambiado y lo que nombra o lee
// lo cambiado. PURA: no toca la red ni git (reuso_ci.js le da el registro y los archivos). Ante la duda, todo. La vigila reusoci.js.
'use strict';
const path = require('path');

const DIR = 'tests/kotlin/src/test/kotlin/';
const MAX_NATIVOS = 12; // más archivos nativos cambiados que estos: ya no es un arreglo, corre todo
const MAX_H = 24; // un verde vale un día, como en solo_rojo.js
const TODO = /^tests\/kotlin\/(?!src\/test\/kotlin\/\w+\.kt$)|\.(kts|gradle)$|(^|\/)gradle\.properties$|^tests\/sim\/(package(-lock)?\.json|build\.sh|net_?bg.*|reuso_ci\.js|kotlin_rojo\.js)$/i;
const NATIVO = /^plugins\/|^android\/|^tests\/kotlin\/|\.kt$/;
const AYUDANTE = /netbg_helper/; // las que usan el código real de la app (tests/sim/builds/wip) por netbg_helper.mjs
const RAICES_AYUDANTE = ['src/net/net_link.js', 'src/net/net_link_shared.js', 'src/vault/e2e_crypto.js'];
const CARPETA = (t) => /android\/src\/(main|debug)(\/java\/com\/nexo\/ble)?"/.test(t) && /walk|listFiles/.test(t); // repasa la carpeta entera

// Lo que dice el registro de una corrida → { verdes: Map(clase → { de, at }), rojas: Set } o { duda }
const CASO = /^(\w+) > .+ (PASSED|FAILED)$/, TRAIDA = /^↺ kotlin (\w+) · verde en (\S+) (\S+)$/;
function clasesDe(registro, conclusion, de, at) {
  const verdes = new Map(), rojas = new Set(); let n = 0, malas = 0, fin = null, bien = false;
  for (const cruda of String(registro || '').split('\n')) {
    const l = cruda.replace(/\r$/, '').replace(/^\uFEFF?\d{4}-\d\d-\d\dT\S+Z /, '');
    let m = CASO.exec(l);
    if (m) { n++; if (m[2] === 'FAILED') { malas++; rojas.add(m[1]); } else verdes.set(m[1], { de, at }); continue; }
    if ((m = TRAIDA.exec(l))) { if (!verdes.has(m[1])) verdes.set(m[1], { de: m[2], at: m[3] }); continue; }
    if ((m = /^(\d+) tests? completed, (\d+) failed(?:, (\d+) skipped)?$/.exec(l))) fin = [m[1] - (m[3] || 0), Number(m[2])];
    if (/^BUILD SUCCESSFUL\b/.test(l)) bien = true;
  }
  for (const c of rojas) verdes.delete(c);
  if (conclusion === 'success') return bien && n && !malas ? { verdes, rojas } : { duda: 'el registro de la base no está completo' };
  // roja: la cuenta de Gradle tiene que ser la de las líneas; si no, falta alguna y no se sabe cuáles fallaron (o no llegó a compilar)
  if (!fin || !malas) return { duda: 'la base salió roja sin decir qué clases' };
  return fin[0] === n && fin[1] === malas ? { verdes, rojas } : { duda: 'el registro de la base no cuadra (' + n + ' de ' + fin[0] + ' pruebas, ' + malas + ' de ' + fin[1] + ' rojas)' };
}

// las clases con pruebas de un archivo (WdDecideTest.kt tiene tres) y lo que declara arriba, para saber quién lo nombra
function clases(t) {
  const trozos = String(t || '').split(/^(?=(?:(?:internal|open|public) )*class \w)/m);
  return trozos.filter((x) => /^(?:\w+ )*class \w/.test(x) && /@Test\b/.test(x)).map((x) => /class (\w+)/.exec(x)[1]);
}
const DECLARA = /^(?:@\S+\s+)*(?:(?:internal|public|private|data|open|abstract|sealed|enum|inline|suspend|const|value|annotation|operator|infix|tailrec|lateinit)\s+)*(?:fun\s+interface|class|object|interface|typealias|fun|val|var)\s+(?:<[^>\n]*>\s*)?(?:[\w<>?, ]+\.)?(\w+)/gm;
function nombra(f, textos) {
  const ids = new Set([path.basename(f, '.kt')]);
  for (const t of textos) for (const m of String(t || '').matchAll(DECLARA)) if (m[1].length > 2) ids.add(m[1]);
  return new RegExp('\\b(?:' + [...ids].join('|') + ')\\b');
}
// lo que carga netbg_helper.mjs del código de la app
function cierreApp(leer) {
  const ver = new Set(), cola = RAICES_AYUDANTE.slice(), IDIOMA = /^src\/ui\/i18n\/[a-z]{2,3}\.js$/; // un texto traducido no cambia lo que va por la red
  while (cola.length) {
    const f = cola.pop(); if (ver.has(f) || IDIOMA.test(f)) continue; ver.add(f);
    for (const m of String(leer(f) || '').matchAll(/(?:from\s+|import\s*\(?\s*)['"](\.[^'"]+)['"]/g)) cola.push(path.posix.join(path.posix.dirname(f), m[1]));
  }
  return ver;
}
const trabajoKotlin = (t) => (/\n  kotlin:\n[\s\S]*?(?=\n  [\w-]+:\n|$)/.exec(String(t || '')) || [''])[0].replace(/^\s*#.*$/gm, '').trim();

/** d = { conclusion (del paso de Gradle), registro, de, at, ahora, cambiados, archivos: [nombres de DIR], leer, leerBase }
 *  → { todo: motivo } o { corre: [{ clase, por }], salta: [{ clase, de, at }] } */
function eligeKotlin(d) {
  if (!/^(success|failure)$/.test(d.conclusion || '')) return { todo: 'la corrida de ' + d.de + ' se cortó (' + (d.conclusion || 'sin terminar') + ')' };
  if (!(d.ahora - Date.parse(d.at) < MAX_H * 36e5)) return { todo: 'la revisión anterior (' + d.de + ') tiene más de un día' };
  const b = clasesDe(d.registro, d.conclusion, d.de, d.at);
  if (b.duda) return { todo: b.duda };
  const seguro = d.cambiados.find((f) => TODO.test(f)); if (seguro) return { todo: 'cambió ' + seguro };
  const nativos = d.cambiados.filter((f) => NATIVO.test(f));
  if (nativos.length > MAX_NATIVOS) return { todo: nativos.length + ' archivos nativos cambiados (tope ' + MAX_NATIVOS + ')' };

  const P = d.archivos.filter((f) => /\.kt$/.test(f)).map((f) => { const t = d.leer(DIR + f) || ''; return { f, t, cl: clases(t) }; }).filter((p) => p.cl.length);
  const todas = P.flatMap((p) => p.cl); if (!todas.length || new Set(todas).size !== todas.length) return { todo: 'no se sabe qué clases hay (ninguna, o dos con el mismo nombre)' };
  const af = new Map(), pon = (re, por) => { const ps = P.filter((p) => (typeof re === 'function' ? re(p) : re.test(p.t))); ps.forEach((p) => { if (!af.has(p.f)) af.set(p.f, por); }); return ps.length; };
  const gradle = d.leer('tests/kotlin/build.gradle.kts') || ''; let app = null;
  for (const f of d.cambiados) {
    const n = path.basename(f);
    if (f.startsWith(DIR)) {
      const ahora = d.leer(f), antes = d.leerBase(f);
      if (!clases(ahora === null ? antes : ahora).length) return { todo: 'cambió ' + n + ', un ayudante de las pruebas' };
      pon((p) => p.f === n, 'cambió'); pon(nombra(f, [ahora, antes]), 'usa ' + n); continue;
    }
    if (/\.kt$/.test(f)) {
      const k = pon(nombra(f, [d.leer(f), d.leerBase(f)]), 'nombra ' + n);
      if (!k && gradle.includes('"' + n + '"')) return { todo: 'cambió ' + n + ' y ninguna prueba lo nombra' };
      if (/^plugins\//.test(f)) pon((p) => CARPETA(p.t), 'repasa la carpeta del plugin');
      continue;
    }
    if (f === '.github/workflows/build-apk.yml') { if (trabajoKotlin(d.leer(f)) !== trabajoKotlin(d.leerBase(f))) return { todo: 'cambió el trabajo kotlin del flujo' }; continue; }
    if (/^(package(-lock)?\.json|webpack\.config\.js)$/.test(f)) { pon(AYUDANTE, 'usa el código de la app (' + n + ')'); continue; }
    if (/^src\/.*\.js$/.test(f) && (app = app || cierreApp(d.leer)).has(f)) pon(AYUDANTE, 'usa el código de la app (' + n + ')');
    const k = pon(new RegExp('(?<![\\w.-])' + n.replace(/[^\w]/g, '\\$&') + '(?![\\w-])'), 'lee ' + n);
    if (!k && NATIVO.test(f)) return { todo: 'cambió ' + f + ' (no se sabe a quién toca)' };
  }
  const corre = [], salta = [];
  for (const p of P) for (const clase of p.cl) {
    const v = b.verdes.get(clase);
    const por = b.rojas.has(clase) ? 'estaba en rojo' : !v ? 'no estaba en verde' : af.get(p.f) || (!(d.ahora - Date.parse(v.at) < MAX_H * 36e5) ? 'su verde tiene más de un día' : null);
    if (por) corre.push({ clase, por }); else salta.push({ clase, de: v.de, at: v.at });
  }
  return corre.length ? { corre, salta } : { todo: 'no se encontró ninguna clase que correr' };
}
const lineaVerde = (x) => '↺ kotlin ' + x.clase + ' · verde en ' + x.de + ' ' + x.at;

module.exports = { eligeKotlin, clasesDe, clases, lineaVerde, DIR, MAX_NATIVOS };
