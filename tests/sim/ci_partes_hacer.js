// T-LENTA (dueño 25-12, «hay que revisar la lentitud»): rehace ci_partes.json con lo que tardó cada prueba en revisiones de verdad. La tabla se
// queda vieja sola: las pruebas nuevas no están y caen por su huella, varias largas en la misma parte (la 5 y la 1 acababan 3 min después).
// Solo cambia DÓNDE corre cada prueba; no quita ninguna. Se corre a mano cuando la parte más lenta se separa de las demás.
//   1) bajar los registros de los 12 trabajos «tests (i/12)» de una o más revisiones: gh api repos/<repo>/actions/jobs/<id>/logs > <carpeta>/<id>.log
//   2) node tests/sim/ci_partes_hacer.js <carpeta>
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const PARTES = 12, VECES = 3, KOTLIN_S = 460, LARGA_S = 60; // VECES = CI_PARALLEL de ci.js; la parte 1 corre además Kotlin antes de empezar
const huella = (n) => crypto.createHash('sha1').update(n).digest('hex').slice(0, 10);
function reparte(dur) { // dur: { huella: segundos } → { de, largas, fin }: la más larga primero, a la parte que antes acaba
  const huecos = Array.from({ length: PARTES }, (_, i) => Array(VECES).fill(i ? 0 : KOTLIN_S)), de = {}, largas = {};
  Object.keys(dur).sort((a, b) => dur[b] - dur[a] || (a < b ? -1 : 1)).forEach((h) => {
    let p = 0; const libre = (x) => Math.min(...x);
    for (let i = 1; i < PARTES; i++) if (libre(huecos[i]) < libre(huecos[p])) p = i;
    huecos[p][huecos[p].indexOf(libre(huecos[p]))] += Math.max(dur[h], 0.5);
    de[h] = p + 1; if (dur[h] >= LARGA_S) largas[h] = dur[h];
  });
  return { de, largas, fin: huecos.map((x) => Math.round(Math.max(...x))) };
}
module.exports = { reparte, huella };
if (require.main === module) {
  const v = {}, dir = process.argv[2];
  fs.readdirSync(dir).filter((f) => /\.log$/.test(f)).forEach((f) => fs.readFileSync(path.join(dir, f), 'utf8').split('\n').forEach((l) => {
    const m = /^(?:\S+Z )?✓ (.*) \((\d+) s\)\s*$/.exec(l); if (m) (v[huella(m[1])] = v[huella(m[1])] || []).push(Number(m[2]));
  }));
  const dur = {}; Object.keys(v).forEach((h) => { dur[h] = Math.round(v[h].reduce((a, b) => a + b, 0) / v[h].length); });
  const r = reparte(dur), orden = (o) => Object.fromEntries(Object.keys(o).sort().map((k) => [k, o[k]]));
  const nota = 'Parte del CI (1 a 12) de cada prueba: sha1(nombre)[0:10] -> parte. Lo hace ci_partes_hacer.js con lo que tardo cada una; la 1 lleva menos porque ademas corre Kotlin. Las que no salen aqui van por su huella (ci_partes.js). Cambiarlo obliga a correr las 12 (reuso_ci.js). «largas»: segundos de las de 60 o mas; empiezan antes para que ninguna quede sola al final.';
  fs.writeFileSync(path.join(__dirname, 'ci_partes.json'), JSON.stringify({ nota, partes: PARTES, de: orden(r.de), largas: orden(r.largas) }, null, 1) + '\n');
  console.log(Object.keys(dur).length + ' pruebas; acaba cada parte (s, sin preparar): ' + r.fin.join(' '));
}
