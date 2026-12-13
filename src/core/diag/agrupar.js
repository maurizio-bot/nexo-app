// D1b resto (plan de diagnóstico 13-12 §3): «Copiar los nuevos» AGRUPADO POR FIRMA. PURO. PORQUÉ: diez diagnósticos de la misma firma
// conocida (p. ej. el mismo zombi en 3 teléfonos) son diez veces el mismo texto de 16 KB para leer; basta el primero entero (el más
// reciente) y de los demás una línea (quién, cuándo, síntoma, build). Los sin firma van enteros: son lo que nadie previó.
// entradas: [{ from, at, sym, info, build, text }] (la bandeja, lo más reciente primero) → texto para pegar.
const RE_FIRMA = /^firma: ([a-z0-9_]+) ×\d+/m;

export function firmaDeTexto(text) { var m = RE_FIRMA.exec(String(text || '')); return m ? m[1] : ''; }

function cabecera(e) {
  return '===== DIAGNÓSTICO AUTOMÁTICO de ' + e.from + ' · ' + new Date(e.at).toISOString() + ' · síntoma: ' + e.sym + (e.info ? ' (' + e.info + ')' : '') + ' · build ' + (e.build || '?') + ' ====='; // i18n-ok: texto del diagnóstico (para el desarrollador)
}

export function agruparPorFirma(entradas) {
  var orden = [], grupos = {};
  (entradas || []).forEach(function(e) {
    var f = firmaDeTexto(e.text), k = f ? 'f:' + f : 'u:' + orden.length;
    if (!grupos[k]) { grupos[k] = { firma: f, lista: [] }; orden.push(k); }
    grupos[k].lista.push(e);
  });
  return orden.map(function(k) {
    var g = grupos[k], pri = g.lista[0], txt = cabecera(pri) + '\n' + pri.text;
    if (g.lista.length > 1) {
      txt = '##### FIRMA ' + g.firma + ': ' + g.lista.length + ' diagnósticos; el más reciente entero, los demás en una línea #####\n' + // i18n-ok: texto del diagnóstico
        g.lista.slice(1).map(function(e) { return '  · ' + e.from + ' · ' + new Date(e.at).toISOString() + ' · ' + e.sym + (e.info ? ' (' + e.info + ')' : '') + ' · build ' + (e.build || '?'); }).join('\n') + '\n' + txt;
    }
    return txt;
  }).join('\n\n');
}
