// F-11b (dueño 21-12): orden de los paquetes que se juntan en sobres (net_link _joinFlush). Al volver la red los reintentos llegan en el
// orden en que FALLARON; los mensajes salen por la hora en que se escribieron (la del msgId «msg…<13 cifras>») y lo demás (✓✓, acciones)
// queda en su sitio. Lo que no cabe en un sobre va en el siguiente, en ese mismo orden.
// items: [{ content }], idDe(content) → msgId o null. Devuelve las tandas: [{ items, chars }].
export function tandasEnOrden(items, idDe, maxChars, maxItems) {
  var ts = items.map(function(it) { var m = /^msg_?(\d{13})/.exec(String(idDe(it.content) || '')); return m ? Number(m[1]) : null; });
  var conTs = items.map(function(it, i) { return i; }).filter(function(i) { return ts[i] !== null; });
  var orden = conTs.slice().sort(function(a, b) { return ts[a] - ts[b] || a - b; });
  var ord = items.slice(); conTs.forEach(function(pos, k) { ord[pos] = items[orden[k]]; });
  var tandas = [], t = null;
  ord.forEach(function(it) {
    if (!t || t.chars + it.content.length > maxChars || t.items.length >= maxItems) { t = { items: [], chars: 0 }; tandas.push(t); }
    t.items.push(it); t.chars += it.content.length;
  });
  return tandas;
}
