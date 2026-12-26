// F-166: saca de los datos de Google (libphonenumber, tal como los reparte el paquete npm libphonenumber-js) la tabla CONGELADA de
// src/core/numero_tabla.js. Se corre a mano: la tabla no se actualiza sola, porque dos teléfonos con tablas distintas buscarían cosas distintas.
// Uso: npm pack libphonenumber-js@1.13.19 && tar xzf …; node tools/numero_tabla.cjs package/metadata.max.json > src/core/numero_tabla.js
'use strict';
const m = JSON.parse(require('fs').readFileSync(process.argv[2], 'utf8'));
const filas = Object.keys(m.countries).sort().map((p) => {
  const c = m.countries[p], T = c[11] || [], mo = T[1] || [], fi = T[0] || []; // [prefijo, salida, forma, largos, formatos, de marcar, regla para leerlo, cambio, …, tipos]
  const f = [p, c[0], c[1], c[5] || '', c[7] || '', c[8] || '', [...new Set((fi[0] ? fi[1] || c[3] : []).concat(mo[0] ? mo[1] || c[3] : []))].sort((a, b) => a - b).join(',') || c[3].join(','), mo[0] || '', c[2]];
  if (f.some((x) => /[ ;'~]/.test(x))) throw new Error('separador en ' + p);
  return f.join(' ');
});
process.stdout.write(`// F-166: por país: prefijo, prefijo de salida, prefijo de marcar, todo lo que se añade al marcar, cómo queda sin ello, largos de fijos y
// móviles, forma de un móvil y forma de cualquier número (expresiones). ${filas.length} países. Solo la lee numero.js.
// CONGELADA (libphonenumber-js 1.13.19, datos de Google libphonenumber, licencia Apache 2.0): NO se edita ni se actualiza; cambiarla
// cambia lo que se busca y exige otra versión de la etiqueta. La hace tools/numero_tabla.cjs.
export var NUMERO_TABLA = [
${filas.map((f) => "  '" + f.replace(/\\/g, '\\\\') + "'").join(',\n')}
].join(';');
`);
