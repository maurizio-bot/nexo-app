// Coordinador 20-12 11:59 (causa del gasto ~$30/h: sucesoras arrancaban leyendo TRASPASO de 462 líneas y docs enteros, llegaban
// al tope en ~13 min y se relevaban en bucle, 7 relevos en 1 h). Guarda estática (zona_estaticas): TRASPASO.md queda en un bloque
// por rol (≤ 40 líneas) y ningún prompt/regla de arranque manda leer archivos enteros.
// Uso: node tests/sim/arranque_ligero.js  (real) · node tests/sim/arranque_ligero.js --prueba (rojas con textos malos)
'use strict';
const fs = require('fs'), path = require('path');
const ROLES = ['Revisora', 'A', 'B', 'Validador'], MAX_LINEAS = 40, MAX_BLOQUE = 8;
function revisarTraspaso(txt) {
  const f = [], l = txt.split('\n');
  while (l.length && l[l.length - 1] === '') l.pop();
  if (l.length > MAX_LINEAS) f.push('TRASPASO.md tiene ' + l.length + ' líneas (máx ' + MAX_LINEAS + '): lo viejo a docs/traspaso_historia.md');
  const tit = l.map((x, i) => [x, i]).filter(([x]) => /^## /.test(x));
  for (const r of ROLES) {
    const n = tit.filter(([x]) => new RegExp('^## Ahora — ' + r + '\\b').test(x)).length;
    if (n !== 1) f.push('TRASPASO.md: ' + n + ' bloques «## Ahora — ' + r + '» (debe ser 1; el relevo REEMPLAZA su bloque)');
  }
  for (let k = 0; k < tit.length; k++) {
    const [x, i] = tit[k];
    if (!ROLES.some((r) => new RegExp('^## Ahora — ' + r + '\\b').test(x))) f.push('TRASPASO.md: sección ajena «' + x.slice(0, 60) + '»');
    const fin = k + 1 < tit.length ? tit[k + 1][1] : l.length, n = l.slice(i + 1, fin).filter((y) => y.trim()).length;
    if (n > MAX_BLOQUE) f.push('TRASPASO.md: bloque «' + x.slice(0, 40) + '» con ' + n + ' líneas (máx ' + MAX_BLOQUE + ')');
  }
  return f;
}
// Órdenes de leer entero: «lee/leer … entero/completo», `cat x.md`, `git show …:X.md` sin filtro (| sed/grep/head), «este archivo» como lectura.
function revisarPrompt(nombre, txt) {
  const f = [];
  txt.split('\n').forEach((x, i) => {
    const neg = /\b(nunca|no|sin|ni|ningún|ninguna)(?![\wáéíóú])[^;]*\b(enter[oa]s?|complet[oa]s?)\b/i.test(x);
    if (!neg && /\b(lee|leer|lea|léel[oa]|leyendo)\b[^;]*\b(enter[oa]s?|complet[oa]s?)\b/i.test(x)) f.push(nombre + ':' + (i + 1) + ' manda leer entero');
    if (/\bcat\s+[^|\s]+\.(md|txt|js|kt)\b/.test(x)) f.push(nombre + ':' + (i + 1) + ' usa cat de un archivo');
    const gs = x.match(/git show [^`\n]*?:[A-Za-z_./]+\.md[^`\n]*/g) || [];
    for (const g of gs) if (!/\|\s*(sed|grep|head|tail)\b/.test(g)) f.push(nombre + ':' + (i + 1) + ' git show de un .md sin filtro');
    if (/leer SOLO este archivo/i.test(x)) f.push(nombre + ':' + (i + 1) + ' manda releer CLAUDE.md (ya viene cargado)');
  });
  return f;
}
function revisarArranqueClaude(txt) {
  const i = txt.indexOf('**Arranque ligero'); if (i < 0) return ['CLAUDE.md sin regla «Arranque ligero»'];
  return revisarPrompt('CLAUDE.md(arranque)', txt.slice(i, txt.indexOf('\n- **', i + 5) > 0 ? txt.indexOf('\n- **', i + 5) : undefined));
}
// La plantilla de sucesora manda medir el arranque (freno_ctx.js --arranque, tope 60k propios = 160k used_tokens)
function revisarFrenoArranque(txt) { return /freno_ctx\.js --arranque/.test(txt) ? [] : ['docs/prompt_sucesora.md no manda `node tests/sim/freno_ctx.js --arranque` al cerrar el primer turno']; }
// Los procedimientos movidos de CLAUDE.md a .claude/skills/*/SKILL.md se revisan con las mismas reglas (sin debilitar la guarda)
function revisarSkills(root) {
  const d = path.join(root, '.claude/skills'); let n = []; try { n = fs.readdirSync(d); } catch (e) { return ['falta .claude/skills']; }
  const f = [];
  for (const k of ['relevo', 'subir', 'cruce']) if (!n.includes(k)) f.push('falta skill ' + k);
  for (const k of n) { try { f.push(...revisarPrompt('skill:' + k, fs.readFileSync(path.join(d, k, 'SKILL.md'), 'utf8'))); } catch (e) { /* */ } }
  return f;
}
function revisar(root) {
  const lee = (p) => fs.readFileSync(path.join(root, p), 'utf8');
  return [...revisarTraspaso(lee('TRASPASO.md')), ...revisarPrompt('docs/prompt_sucesora.md', lee('docs/prompt_sucesora.md')),
    ...revisarFrenoArranque(lee('docs/prompt_sucesora.md')),
    ...revisarArranqueClaude(lee('CLAUDE.md')), ...revisarSkills(root)];
}
module.exports = { revisarTraspaso, revisarPrompt, revisar };
if (require.main === module) {
  if (process.argv.includes('--prueba')) {
    const bien = '# T\n\n' + ROLES.map((r) => '## Ahora — ' + r + ' (x)\n- uno').join('\n\n') + '\n';
    const apilado = bien + '\n## Ahora — A (viejo)\n- dos\n', largo = bien + '\n'.repeat(1) + Array(45).fill('- x').join('\n');
    const casos = {
      bien_ok: revisarTraspaso(bien).length === 0,
      apilado_rojo: revisarTraspaso(apilado).length > 0,
      largo_rojo: revisarTraspaso(largo).length > 0,
      entero_rojo: revisarPrompt('p', 'Arranque: lee TRASPASO.md entero y APROBACIONES completo.').length > 0,
      gitshow_rojo: revisarPrompt('p', 'Lee `git show origin/NEXOCHAT:TRASPASO.md`.').length > 0,
      gitshow_filtro_ok: revisarPrompt('p', 'Lee `git show origin/NEXOCHAT:TRASPASO.md | sed -n 1,9p`; nunca archivos enteros.').length === 0,
      claude_rojo: revisarPrompt('p', 'leer SOLO este archivo y TRASPASO').length > 0,
      arranque_pesado_rojo: require('./freno_ctx.js').evaluarArranque(161000).nivel === 'arranque_pesado',
      arranque_ok: require('./freno_ctx.js').evaluarArranque(140000).nivel === 'ok',
      prompt_sin_freno_arranque_rojo: revisarFrenoArranque('Arranque ligero: lee tu bloque.').length > 0,
    };
    const ok = Object.values(casos).every(Boolean);
    console.log('ARRANQUE_LIGERO_PRUEBA ' + JSON.stringify(casos) + ' ' + (ok ? 'OK' : 'FALLO')); process.exit(ok ? 0 : 1);
  }
  const f = revisar(path.resolve(__dirname, '../..')); // el CI la corre con cwd tests/sim (ci.js:806): rojo rev/3bdb614 5/12
  if (f.length) { console.log('✗ arranque ligero:\n' + f.slice(0, 10).join('\n')); process.exit(1); }
  console.log('✓ arranque ligero (TRASPASO un bloque por rol, prompts sin lecturas enteras)');
}
