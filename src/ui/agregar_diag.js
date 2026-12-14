// Chico 9 (diseño APROBADO por la revisora 14-12): diagnóstico de «Agregar» de cerca, sin cambiar conducta. Una línea por etapa y
// teléfono, contada desde que se abre el panel: `[AGREGAR] …ab2f e=<etapa> t=+ms`. Así un solo intento del dueño dice dónde se va el
// tiempo (visto → fila → pulso → sol → acc; en el otro: req_llega → acc_sale). Ids siempre truncados (condición de la revisora).
var t0 = 0, vistos = new Map(), timer = null;
var RESUMEN_MS = 120000, MAX = 30;

export function agCorto(id) {
  var s = String(id || '').toLowerCase().replace(/[^0-9a-z]/g, '');
  return s ? '…' + s.slice(-4) : '?';
}

export function agAbrir() {
  t0 = Date.now(); vistos.clear();
  if (timer) clearTimeout(timer);
  timer = setTimeout(function() { agResumen(true); }, RESUMEN_MS);
}

// una vez por etapa y teléfono (los reintentos llevan su número en la etapa: `reintento1`, `reintento2`…)
export function agEtapa(id, e, extra) {
  try {
    var k = agCorto(id), v = vistos.get(k), now = Date.now();
    if (v && !t0 && now - v.desde > 300000) { vistos.delete(k); v = null; } // sin panel (el otro lado): cada intento, de cero
    if (!v) {
      if (vistos.size >= MAX) return;
      v = { desde: t0 || now, e: [] }; vistos.set(k, v);
    }
    if (e === 'sol') e = 'sol' + (v.e.filter(function(x) { return /^sol\d/.test(x.e); }).length + 1); // cada intento de este «Agregar»
    if (v.e.some(function(x) { return x.e === e; })) return;
    var dt = now - v.desde;
    v.e.push({ e: e, t: dt });
    console.log('[AGREGAR] ' + k + ' e=' + e + ' t=+' + dt + (extra ? ' ' + extra : '')); // i18n-ok: registro
  } catch (x) { /* el diagnóstico nunca frena «Agregar» */ }
}

// ¿ese teléfono/enlace ya pasó por esa etapa? (para `identificado`: solo si antes estuvo «identificando»)
export function agTiene(id, e) { var v = vistos.get(agCorto(id)); return !!(v && v.e.some(function(x) { return x.e === e; })); }

// al cerrar el panel o a los 120 s: una línea por teléfono con la etapa donde se quedó. A los 120 s con el panel abierto (`sigue`)
// solo lo cuenta: no reinicia el reloj ni lo visto (revisora 19:12, 3)
export function agResumen(sigue) {
  try {
    if (timer) { clearTimeout(timer); timer = null; }
    vistos.forEach(function(v, k) {
      var u = v.e[v.e.length - 1];
      console.log('[AGREGAR] ' + k + ' resumen: ' + v.e.map(function(x) { return x.e + '+' + x.t; }).join(' ') + ' · se quedó en ' + (u ? u.e : '?')); // i18n-ok: registro
    });
    if (!sigue) { vistos.clear(); t0 = 0; }
  } catch (x) { /* */ }
}
