// Cola de pulido A1 (modo adelanto, 10-11): auditoría de textos y traducciones. Prueba de UNIDAD, no necesita build.
// Revisa: (1) claves de la tabla sin es/it/en o con alguna vacía; (2) claves cuyo it o en es IGUAL al es (posible texto sin
// traducir; se ignoran las palabras iguales en los tres idiomas como «Internet»); (3) claves USADAS con t('clave', '…') que no
// existen en la tabla (en italiano e inglés se verá el texto de respaldo en español); (4) claves de la tabla que nadie usa.
// Uso: node i18n_audit.js [--strict]   (con --strict sale con error si hay (1) o (3))
'use strict';
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '../..');
// Reestructuración 15-11: un archivo por idioma (src/ui/i18n/<idioma>.js, «export default { clave: 'texto' }»). Se juntan aquí en
// la forma de antes ({ clave: { es, it, en } }) para que el resto de la auditoría no cambie; las claves y el orden mandan en español.
const LANGS = (/export var LANGS = \[([^\]]*)\]/.exec(fs.readFileSync(path.join(root, 'src/ui/i18n.js'), 'utf8')) || [, "'es','it','en'"])[1].split(',').map((x) => x.trim().replace(/['"]/g, '')).filter(Boolean);
const TAB = {};
for (const l of LANGS) {
  const f = path.join(root, 'src/ui/i18n', l + '.js');
  if (!fs.existsSync(f)) { console.log('I18NAUDIT ' + JSON.stringify({ resultado: 'FALLO', error: 'falta el archivo del idioma ' + l })); process.exit(1); }
  const txt = fs.readFileSync(f, 'utf8'), a = txt.indexOf('export default {'), b = txt.lastIndexOf('\n};');
  TAB[l] = new Function('return ' + txt.slice(a + 'export default '.length, b + 2))();
  // 22-11: segunda parte del idioma (<idioma>_b.js; la primera llegó al tope de líneas): mismas reglas, se junta con la primera
  // 25-12: y la tercera (<idioma>_c.js), por lo mismo
  for (const suf of ['_b', '_c']) { const f2 = path.join(root, 'src/ui/i18n', l + suf + '.js');
  if (fs.existsSync(f2)) { const t2 = fs.readFileSync(f2, 'utf8'), a2 = t2.indexOf('export default {'), b2 = t2.lastIndexOf('\n};'); Object.assign(TAB[l], new Function('return ' + t2.slice(a2 + 'export default '.length, b2 + 2))()); } }
}
// P-21 (16-12): claves duplicadas dentro de un mismo archivo de idioma: en un literal gana la última y la anterior se pierde en silencio.
const duplicadas = [];
for (const l of LANGS) for (const suf of ['', '_b', '_c']) {
  const f = path.join(root, 'src/ui/i18n', l + suf + '.js'); if (!fs.existsSync(f)) continue;
  const vistas = new Set();
  for (const m of fs.readFileSync(f, 'utf8').matchAll(/^\s{2}([A-Za-z0-9_]+):\s/gm)) { if (vistas.has(m[1])) duplicadas.push(m[1] + ':' + l + suf); vistas.add(m[1]); }
}
const STR = {};
for (const k of Object.keys(TAB.es)) { STR[k] = {}; for (const l of LANGS) if (k in TAB[l]) STR[k][l] = TAB[l][k]; }
const keys = Object.keys(STR);
// claves que están en otro idioma y no en español (sobran o se escribieron mal)
const deMas = []; for (const l of LANGS) for (const k of Object.keys(TAB[l])) if (!(k in TAB.es)) deMas.push(k + ':' + l);

function walk(d, out) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); const s = fs.statSync(p); if (s.isDirectory()) walk(p, out); else if (/\.js$/.test(f)) out.push(p); } return out; }
const files = walk(path.join(root, 'src'), []).filter((f) => !/[\\/]ui[\\/]i18n(\.js$|[\\/])/.test(f));
const used = new Map(); // clave -> [archivo...]
const re = /\bt\(\s*(['"])([a-zA-Z0-9_.]+)\1\s*(?:,|\))/g;
for (const f of files) {
  const txt = fs.readFileSync(f, 'utf8'); let m;
  while ((m = re.exec(txt))) { const k = m[2]; if (!used.has(k)) used.set(k, new Set()); used.get(k).add(path.relative(root, f)); }
}
// data-i18n="clave" en HTML estático
for (const f of ['index.html']) {
  const p = path.join(root, f); if (!fs.existsSync(p)) continue;
  const txt = fs.readFileSync(p, 'utf8'); const r2 = /data-i18n(?:-ph|-title)?="([a-zA-Z0-9_.]+)"/g; let m;
  while ((m = r2.exec(txt))) { if (!used.has(m[1])) used.set(m[1], new Set()); used.get(m[1]).add(f); }
}

// Dueño 27-12: «Tetris» es marca ajena; ningún texto que ve el usuario la nombra (tablas de todos los idiomas y textos de respaldo de t()).
const AJENA = /tetris|т[еє]тр[иі]с|تتريس|تتریس|ٹیٹرس|टेट्रिस|টেট্রিস|テトリス|테트리스|เตตริส|俄罗斯方块/i, marcaAjena = [];
for (const k of keys) for (const l of LANGS) if (AJENA.test(STR[k][l] || '')) marcaAjena.push(k + ':' + l);
for (const f of files) for (const m of fs.readFileSync(f, 'utf8').matchAll(/\bt\(\s*'([a-zA-Z0-9_.]+)'\s*,\s*'([^']*)'/g)) if (AJENA.test(m[2])) marcaAjena.push(m[1] + ':' + path.relative(root, f));
const VACIAS_OK = new Set(['it', 'en', 'id', 'hi', 'uk', 'ru', 'tr', 'vi', 'th', 'tl', 'ja', 'ko', 'zh', 'fa', 'ur', 'my', 'sw', 'bn', 'ps', 'ne', 'ha'].map((l) => 'grp_ago_prefix:' + l)); // vacías a propósito: en estos idiomas «hace» va detrás del número (en grp_ago_min/_h)
const faltan = [], vacias = [], iguales = [], sinTabla = [], sinUso = [];
for (const k of keys) {
  const v = STR[k];
  for (const l of LANGS) if (!v || typeof v[l] !== 'string' || !v[l].trim()) { (v && l in v ? (VACIAS_OK.has(k + ':' + l) ? null : vacias) : faltan)?.push(k + ':' + l); }
  if (v && LANGS.every((l) => v[l])) {
    const otros = LANGS.filter((l) => l !== 'es');
    const same = (x) => x === v.es && v.es.length > 3 && /[a-záéíóúñ]{4,}/i.test(v.es) && !otros.every((l) => v[l] === v.es);
    otros.forEach((l) => { if (same(v[l])) iguales.push(k + ':' + l); });
  }
  if (!used.has(k)) sinUso.push(k);
}
for (const [k, fs_] of used) if (!(k in STR)) sinTabla.push(k + '  (' + Array.from(fs_).slice(0, 2).join(', ') + ')');

const ok = !duplicadas.length && !faltan.length && !vacias.length && !sinTabla.length && !deMas.length && !marcaAjena.length;
const r = { prueba: 'i18n_audit', resultado: ok ? 'OK' : 'FALLO', idiomas: LANGS.join(','), de_mas: deMas.length, claves: keys.length, usadas: used.size, faltan_idioma: faltan.length, vacias: vacias.length, usadas_sin_tabla: sinTabla.length, iguales_al_es: iguales.length, sin_uso: sinUso.length, marca_ajena: marcaAjena.length };
console.log('I18NAUDIT ' + JSON.stringify(r));
const show = (t, a_) => { if (a_.length) console.log('\n' + t + ' (' + a_.length + '):\n  ' + a_.slice(0, 60).join('\n  ') + (a_.length > 60 ? '\n  …' : '')); };
show('Claves DUPLICADAS en un mismo archivo de idioma (gana la última)', duplicadas);
show('Claves con idioma que falta o vacío', faltan.concat(vacias));
show('Claves que no están en español (sobran o mal escritas)', deMas);
show('Claves USADAS que no están en la tabla (en it/en se verá el respaldo en español)', sinTabla);
show('Nombra una MARCA AJENA (Tetris): el juego se llama «Bloques»', marcaAjena);
show('Traducción igual al español (posible sin traducir)', iguales);

// (5) Textos FIJOS en español dentro de src/ui (A1b, 10-11): cadenas con ≥2 palabras vacías del español que no pasan por t().
// Heurística: ignora comentarios, console/log y throw; no son todos avisos al usuario (muchos son razones internas). Es un TOPE
// que solo baja: si alguien agrega un texto fijo nuevo, la prueba falla; al pasar uno a t(), se baja el tope.
// 06-12: «throw _err('…', 'WD_…')» (Error con código, wifi_direct.js) es lo mismo que «throw new Error»: motivo interno que se
// clasifica por código; el usuario ve el aviso con t() según el código. Antes contaba como texto fijo (26 > 25 al pasar a códigos).
const FIJOS_TOPE = 24;
const STOP = /\b(el|la|los|las|de|del|que|para|con|por|una?|no|se|tu|tus|mi|su|esta|este|más|ya|al|sin|hay|puede|pudo|toca|elige|tocá|podés|tenés)\b/gi;
const fijos = [];
for (const f of files.filter((x) => /[\\/]src[\\/]ui[\\/]/.test(x))) {
  fs.readFileSync(f, 'utf8').split('\n').forEach((l, i) => {
    if (/^\s*(\/\/|\*|\/\*)/.test(l) || /console\.|\bt\(\s*['"]|throw (new Error|_err)\(|\.log\(|_log\(|dbg|diag|i18n-ok/i.test(l)) return;   // «i18n-ok» al final de la línea: texto para el desarrollador, no para el usuario
    for (const x of l.matchAll(/(['"`])((?:(?!\1).){14,})\1/g)) {
      const s2 = x[2]; const w = (s2.match(STOP) || []).length;
      if (w >= 2 && /\s/.test(s2) && !/[{}();=<>]{2}/.test(s2.slice(0, 6))) { fijos.push(path.relative(root, f) + ':' + (i + 1) + '  ' + s2.slice(0, 70)); break; }
    }
  });
}
console.log('I18NFIJOS ' + JSON.stringify({ fijos_es: fijos.length, tope: FIJOS_TOPE }));
show('Textos fijos en español (no pasan por t(); tope ' + FIJOS_TOPE + ')', fijos);
if (fijos.length > FIJOS_TOPE) { console.log('FALLO: ' + fijos.length + ' textos fijos > tope ' + FIJOS_TOPE + ' (pasa los nuevos por t())'); if (process.argv.includes('--strict')) process.exit(1); }

// (6) D2 (dueño 10-11, «el sentido por defecto»): la interfaz en español va en «tú», sin voseo (vos, podés, tenés, apagás, llamás…) ni «vosotros».
const VOSEO = /\b(seguí|abrí|tocá|podés|tenés|escribí|mandá|elegís|elegí|vos|leés|apagás|querés|sabés|pegá|copiá|esperá|probá|decime|fijate|mirá|volvé|pedí|usá|agregá|activá|desactivá|dejá|cambiá|borrá|guardá|enviá|permití|aceptá|confirmá|revisá|intentá|escaneá|compartí|sacá|andá|venís|hacés|vivís|llegás|enviás|usás|necesitás|quedás|tocás|cerrás|abrís|seguís|ponés|mandás|pasás|buscás|agregás|activás|desactivás|borrás|guardás|aceptás|confirmás|cambiás|escribís|esperás|probás|recibís|decís|salís|tomás|tené|mantené|poné|asegurate|fijá|ingresá|presioná|hacé|llamás|ustedes|vosotros|estáis|tenéis|podéis|queréis|sois)\b/i;
const voseo = keys.filter((k) => STR[k] && typeof STR[k].es === 'string' && VOSEO.test(STR[k].es)).map((k) => k + ': ' + STR[k].es.match(VOSEO)[0]);
console.log('I18NVOSEO ' + JSON.stringify({ voseo_es: voseo.length }));
show('Voseo en español (la interfaz va en «tú»)', voseo);
if (voseo.length && process.argv.includes('--strict')) { console.log('FALLO: voseo en la tabla de textos'); process.exit(1); }
if (process.argv.includes('--strict') && !ok) process.exit(1);
