// F-166: saca de los datos de Google (libphonenumber, tal como los reparte el paquete npm libphonenumber-js) la tabla CONGELADA de
// src/core/numero_tabla.js. Se corre a mano: la tabla no se actualiza sola, porque dos teléfonos con tablas distintas buscarían cosas distintas.
// Uso: npm pack libphonenumber-js@1.13.19 && tar xzf …; node tools/numero_tabla.cjs package/metadata.max.json > src/core/numero_tabla.js
'use strict';
const m = JSON.parse(require('fs').readFileSync(process.argv[2], 'utf8'));
const filas = Object.keys(m.countries).sort().map((p) => {
  const c = m.countries[p]; // [prefijo, salida, forma, largos, formatos, de marcar, …]
  return [p, c[0], c[1], c[5] || '', c[3].join(',')].join(' ');
});
const lineas = [];
for (let i = 0; i < filas.length; i += 5) lineas.push("  '" + filas.slice(i, i + 5).join(';').replace(/\\/g, '\\\\') + "'");
process.stdout.write(`// F-166: por país, prefijo, prefijo de salida (expresión), prefijo de marcar y largos del número sin prefijo. ${filas.length} países.
// CONGELADA (libphonenumber-js 1.13.19, datos de Google libphonenumber, licencia Apache 2.0): NO se edita ni se actualiza; cambiarla
// cambia lo que se busca y exige otra versión de la etiqueta. La hace tools/numero_tabla.cjs.
export var NUMERO_TABLA = [
${lineas.join(',\n')}
].join(';');
`);
