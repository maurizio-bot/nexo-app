// carga_segura.js — 07-12 (pérdida de datos, mismo patrón que A2): lectura segura de un archivo pequeño de datos del usuario (silenciados,
// fijados, bloqueados, stickers propios…). ANTES, si el plugin no podía LEERLO (Keystore aún no listo, error de E/S) se seguía como si
// estuviera vacío y el siguiente guardado lo escribía encima (todo lo anterior perdido). AHORA:
//  - «no existe» y «no se pudo leer» son distintos: con una lectura que falla, el guardado ESPERA (hold) y se reintenta solo;
//  - al poder leerlo, quien lo usa une lo leído con lo de memoria (apply) y, si algo esperaba, se guarda;
//  - un archivo que no es JSON se guarda tal cual aparte (.roto) y cuenta como vacío (no se arregla reintentando).
// Prueba: tests/sim/ajustespisados.js.
var RETRY_MS = [1000, 2000, 5000, 10000, 30000, 60000];

// file: nombre del archivo; save(): lo guarda (se llama si algo esperaba a poder leerlo)
export function storeGuard(file, save) {
  var g = { file: file, started: false, ok: false, dirty: false, tries: 0 };
  // ¿Hay que esperar para guardar? (se empezó a leer y aún no se pudo): queda pendiente y se guarda al leerlo
  g.hold = function() { if (!g.started || g.ok) return false; g.dirty = true; return true; };
  // Ya está leído por otra vía (p. ej. la copia de localStorage): se puede guardar
  g.done = function() { g.started = true; g.ok = true; };
  // Lee el archivo; apply(obj | null) al poder leerlo (null = no hay o no servía). Devuelve una promesa que se cumple tras el primer
  // intento (leído o no); si no se pudo, sigue reintentando por su cuenta.
  g.load = function(pl, apply) {
    g.started = true;
    if (!pl || typeof pl.loadFromFile !== 'function') { g.ok = true; apply(null); return Promise.resolve(); }
    return _read(pl, file).then(function(o) {
      if (g.tries) console.log('[CARGA] ' + file + ' leído tras ' + g.tries + ' intento(s)'); // i18n-ok: registro
      g.ok = true; g.tries = 0;
      apply(o);
      if (g.dirty) { g.dirty = false; save(); }
    }, function(e) {
      g.tries++;
      var err = (e && e.message) || String(e);
      console.warn('[CARGA] ' + file + ' NO LEÍDO (' + err + '): no se escribe encima; intento ' + g.tries); // i18n-ok: registro
      if (g.tries === 1) { try { window.dispatchEvent(new CustomEvent('nexo:diag:symptom', { detail: { kind: 'archivo_ilegible', info: file + ' ' + err } })); } catch (x) {} }
      setTimeout(function() { g.load(pl, apply); }, RETRY_MS[Math.min(g.tries - 1, RETRY_MS.length - 1)]);
    });
  };
  return g;
}

// → objeto leído | null (no hay, o no era JSON: ya guardado aparte). LANZA si no se pudo leer (o no se pudo guardar la copia de lo roto).
async function _read(pl, file) {
  var r = await pl.loadFromFile({ filename: file });
  if (!(r && r.exists && r.content)) return null;
  try { return JSON.parse(r.content); } catch (e) {}
  await pl.saveToFile({ filename: file.replace(/\.json$/, '') + '.roto.' + Date.now() + '.json', content: String(r.content) });
  console.warn('[CARGA] ' + file + ' no es JSON: guardado aparte y se sigue sin él'); // i18n-ok: registro
  return null;
}
