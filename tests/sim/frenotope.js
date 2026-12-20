// Coordinador 16-12 00:31 UTC: el tope aprobado de relevo es 240k TOTALES (revisora) y 250k TOTALES (A y B) (0351a16:
// FIJOS 100k + 140k/150k propios). Las revisoras se relevaban a ~150k totales porque el texto decía «relevo a 140k/150k» y
// las sesiones lo leían como total. Esta estática (corre SIEMPRE en zona.js, zona_estaticas.js) falla si:
//  (a) freno_ctx.js baja el tope total (FIJOS + TOPE) por debajo de 240k/250k;
//  (b) CLAUDE.md o docs/REVISION.md vuelven a dar un umbral de relevo/freno de 100–199k sin decir «propios».
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '../..');
const fallos = [];
function revisar(F, textos) {
  const f = [];
  if (F.FIJOS + F.TOPE.revisora < 240000) f.push('freno_ctx: revisora releva antes de 240k totales (' + (F.FIJOS + F.TOPE.revisora) + ')');
  if (F.FIJOS + F.TOPE.trabajo < 250000) f.push('freno_ctx: A/B relevan antes de 250k totales (' + (F.FIJOS + F.TOPE.trabajo) + ')');
  for (const [nombre, txt] of Object.entries(textos)) {
    txt.split('\n').forEach((l, i) => {
      if (!/relev|freno|cerrar por|tope/i.test(l)) return;
      const m = l.match(/(?:~\s*)?\b1\d{2}(?:\s?k\b| 000 tokens)/gi) || [];
      for (const x of m) {
        const tras = l.slice(l.indexOf(x) + x.length, l.indexOf(x) + x.length + 12);
        if (!/^\s*(\(revisora\)\s*)?propios|^\s*\(\w+\)\s*propios/i.test(tras) && !/propios/.test(l)) f.push(nombre + ':' + (i + 1) + ' umbral «' + x.trim() + '» sin «propios»: usa 240k/250k totales');
      }
    });
  }
  return f;
}
if (process.argv.includes('--prueba')) {
  const bien = { FIJOS: 100000, TOPE: { revisora: 140000, trabajo: 150000 } };
  const r = {
    verde: revisar(bien, { 'C': '- Relevo a 240k totales (revisora) y 250k totales (A/B) = 140k/150k propios.' }).length === 0,
    baja_tope: revisar({ FIJOS: 0, TOPE: bien.TOPE }, {}).length === 2,
    texto_viejo: revisar(bien, { 'C': 'prompt corto (relevo 150k, despertador)' }).length === 1,
    revision_viejo: revisar(bien, { 'R': 'al cerrar por ~150 000 tokens' }).length === 1,
  };
  r.resultado = Object.values(r).every(Boolean) ? 'OK' : 'FALLO';
  console.log('FRENOTOPE_PRUEBA ' + JSON.stringify(r)); process.exit(r.resultado === 'OK' ? 0 : 1);
}
const F = require('./freno_ctx');
const textos = {};
const _sk = (() => { try { return fs.readdirSync(path.join(ROOT, '.claude/skills')).map((d) => '.claude/skills/' + d + '/SKILL.md'); } catch (e) { return []; } })();
for (const f of ['CLAUDE.md', 'docs/REVISION.md', ..._sk]) { try { textos[f] = fs.readFileSync(path.join(ROOT, f), 'utf8'); } catch (e) { /* */ } }
fallos.push(...revisar(F, textos));
if (fallos.length) { console.log('✗ FRENOTOPE:\n' + fallos.join('\n')); process.exit(1); }
console.log('FRENOTOPE ' + JSON.stringify({ resultado: 'OK' }));
