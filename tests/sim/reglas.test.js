// REGLAS CON CANDADO (dueño 20-12 17:39 MX por coordinador): causa raíz de que cada relevo aplique las reglas a medias = son texto.
// Toda regla comprobable de CLAUDE.md lleva «[candado: <ruta>]» con el script que impide hacerla mal; este test falla si:
//  · una marca «[candado: x]» apunta a un archivo que no existe, o una regla dice «[comprobable]» sin su candado;
//  · un candado de la TABLA no existe o su prueba no está registrada en tests/sim/ci.js;
//  · docs/CANDADOS.md (una fila por regla de CLAUDE.md, FOCO.txt, prompt_sucesora y REVISION.md) tiene una fila sin «sin candado:» ni
//    «pendiente A35» cuyo script no existe o cuya prueba no está en tests/sim/ci.js, o falta una regla (Siempre, FOCO 0–23, Roles,
//    Probar y subir) o un [candado:] de CLAUDE.md. Las «pendiente A35» se cuentan y se imprimen (no fallan);
//  · la herramienta del validador (tools/conf_diff.cjs) no da SOLO el diff desde su último CONF del ítem (FOCO 23 · 1; sin CONF, error).
'use strict';
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const RAIZ = path.join(__dirname, '..', '..');
const leer = (f) => fs.readFileSync(path.join(RAIZ, f), 'utf8');

const TABLA = [
  ['REGLA 1 silencio «.»', 'tests/sim/gancho_silencio.js', 'gancho_silencio.test.js'],
  ['FOCO 1 solo ramas de docs/FOCO.txt', 'tests/sim/subir.js', null], // pendiente A35 (prueba de subir.js)
  ['FOCO 7 docs/diag no se publican solos', 'tests/sim/subir.js', null],
  ['Pruebas solo con zona (solo_ci)', 'tests/sim/solo_ci.js', 'solo_ci.test.js'],
  ['Roja aparte + zona combinada', 'tests/sim/roja_zona.js', 'rojazona.test.js'],
  ['Tren por ítem (FOCO 17 a / 22)', 'tests/sim/tren.js', 'tren.test.js'],
  ['Relevo solo al tope / freno de gasto (16, 17 b, 19 d)', 'tests/sim/freno_ctx.js', 'freno_ctx.test.js'],
  ['Arranque ligero (≤ 60k)', 'tests/sim/arranque_ligero.js', 'arranque_ligero.js'],
  ['Recorte de salida (21 · 3)', 'tests/sim/gancho_recorte.js', 'gancho_recorte.test.js'],
  ['Candado B7', 'tests/sim/candado.js', 'candadopaq.js'],
  ['CI incremental (reuso_ci)', 'tests/sim/reuso_ci.js', 'reusoci.js'],
  ['Cruce en anillo', 'tools/cruce.cjs', 'cruce.test.js'],
  ['Push a rev/* y CI solo por subir.js; app a NEXOCHAT solo por publicar', 'tests/sim/gancho_push.js', 'gancho_push.test.js'],
  ['APR de código con roja y zona', 'tests/sim/aprobaciones.js', 'aprobaciones.test.js'],
  ['CI que no arranca (paths de build-apk.yml)', '.github/workflows/build-apk.yml', 'ci_docs.js'],
  ['Validador solo el diff desde su CONF (23 · 1)', 'tools/conf_diff.cjs', 'reglas.test.js'],
  ['No relanzar un árbol ya probado: verde → publicar, rojo → commit nuevo (23 · 3, 4)', 'tests/sim/relanzar.js', 'relanzar.test.js'],
];
const ci = leer('tests/sim/ci.js');
for (const [regla, script, prueba] of TABLA) {
  assert.ok(fs.existsSync(path.join(RAIZ, script)), regla + ': falta su candado ' + script);
  if (prueba) assert.ok(ci.includes("'" + prueba + "'"), regla + ': su prueba ' + prueba + ' no está en tests/sim/ci.js');
}

const md = leer('CLAUDE.md');
const marcas = [...md.matchAll(/\[candado: ([^\]]+)\]/g)].map((m) => m[1].trim());
assert.ok(marcas.length >= 5, 'CLAUDE.md debe marcar con [candado: ruta] sus reglas comprobables');
for (const m of marcas) assert.ok(fs.existsSync(path.join(RAIZ, m)), 'CLAUDE.md [candado: ' + m + '] no existe');
assert.ok(!/\[comprobable\]/.test(md), 'CLAUDE.md tiene una regla [comprobable] sin candado');

// docs/CANDADOS.md: regla | qué la impone hoy | cómo se salta | candado (script) | prueba roja
const cand = leer('docs/CANDADOS.md');
const filas = cand.split('\n').filter((l) => /^\|/.test(l) && !/^\|\s*-/.test(l)).map((l) => l.split('|').slice(1, -1).map((c) => c.trim()));
assert.ok(filas.length > 1 && /regla/i.test(filas[0][0]), 'docs/CANDADOS.md sin tabla «| Regla | … |»');
const cuerpo = filas.slice(1);
let pendientesA35 = 0, sinCandado = 0, conCandado = 0;
const rutas = (c) => [...c.matchAll(/`([\w./-]+\.(?:js|cjs|json|ya?ml))`/g)].map((m) => m[1]);
for (const f of cuerpo) {
  assert.strictEqual(f.length, 5, 'CANDADOS.md: fila con ' + f.length + ' columnas (van 5): ' + f[0]);
  const [regla, , , candado, prueba] = f;
  if (/sin candado:\s*\S.{8,}/i.test(candado)) { sinCandado++; continue; }
  if (/pendiente A35/i.test(candado)) { pendientesA35++; continue; }
  const scripts = rutas(candado);
  assert.ok(scripts.length, 'CANDADOS.md «' + regla + '»: sin script de candado (o «sin candado: <porqué>»)');
  for (const sc of scripts) assert.ok(fs.existsSync(path.join(RAIZ, sc)), 'CANDADOS.md «' + regla + '»: no existe ' + sc);
  const pruebas = [...prueba.matchAll(/`([\w./-]+\.c?js)`/g)].map((m) => path.basename(m[1]));
  assert.ok(pruebas.length, 'CANDADOS.md «' + regla + '»: sin prueba roja');
  for (const pr of pruebas) assert.ok(ci.includes("'" + pr + "'"), 'CANDADOS.md «' + regla + '»: su prueba ' + pr + ' no está en tests/sim/ci.js');
  conCandado++;
}
const reglasTxt = cuerpo.map((f) => f[0]).join('\n');
for (let n = 0; n <= 23; n++) assert.ok(new RegExp('\\bFOCO ' + n + '\\b').test(reglasTxt), 'CANDADOS.md: falta la fila de FOCO ' + n);
for (const sec of ['Siempre', 'Roles', 'Probar y subir', 'FOCO.txt', 'prompt_sucesora', 'REVISION']) assert.ok(reglasTxt.includes(sec), 'CANDADOS.md: falta ' + sec);
for (const m of new Set(marcasCandado())) assert.ok(cand.includes('`' + m + '`'), 'CLAUDE.md marca [candado: ' + m + '] que no está en docs/CANDADOS.md');
function marcasCandado() { return [...leer('CLAUDE.md').matchAll(/\[candado: ([^\]]+)\]/g)].map((m) => m[1].trim()); }

// conf_diff: el sha del último CONF del ítem
const CD = require(path.join(RAIZ, 'tools/conf_diff.cjs'));
const apr = [
  '- 20-12 22:00 UTC · Validador · **Código F1/#64 claude/s20-f1sim 1111111 · CONFIRMADO (caminos)**',
  '- 20-12 23:28 UTC · Validador · **Código F1/#64 claude/s20-f1sim (diff 8b87921a..978c21da -- src) · CONFIRMADO (caminos)**',
  '- 20-12 23:30 UTC · Revisora: APROBADO F1/#64 abcdef0',
].join('\n');
assert.strictEqual(CD.ultimoConf(apr, 'F1/#64'), '978c21da', 'toma el diff..HASTA del último CONF');
assert.strictEqual(CD.ultimoConf(apr, 'P9·S9'), null, 'sin CONF del ítem: null (la CLI sale con error)');
console.log('REGLAS ' + JSON.stringify({ resultado: 'OK', candados: TABLA.length, marcas: marcas.length, filas: cuerpo.length, con_candado: conCandado, sin_candado: sinCandado, pendientes_A35: pendientesA35 }));
