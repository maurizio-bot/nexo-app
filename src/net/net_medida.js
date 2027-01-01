/**
 * F-85 paso 1 y F-88 (dueño 23-12): MEDIR antes de cambiar nada. Solo cuenta; ninguna decisión depende de esto.
 * Por relé y por parte (la app aquí; la escucha nativa en MedidaRed.kt, con el mismo formato): cada conexión (cuándo abrió y por qué, cuándo se
 * cortó y por qué, última señal de vida), cada tanda de identificaciones y cada «too many auth attempts». Con la app a la vista o detrás.
 * Lo que sale (medidaTexto) va en Copiar diagnóstico y en el resumen diario: solo nombres de relé y números.
 * Formato: h relés; c [relé, abrió, cortó, última señal, por qué abrió, por qué cortó]; a [relé, hora, cuántas, por qué]; l [relé, hora];
 * k las abiertas ahora [relé, abrió, última señal, por qué abrió]; r (solo nativo) cambios de red. Horas en segundos.
 */
import { _relayHost } from './net_link_shared.js';
var KEY = 'nexo_net_medida', GUARDA_S = 48 * 3600, MAX = 800, ESCRIBE_MS = 60000, RED_S = 15, LIM_S = 60;
var d = null, vivas = new Map(), cerro = new Map(), redAt = 0, visAt = 0, escritoAt = 0, sucio = false;
var _s = function(ms) { return Math.round((ms || Date.now()) / 1000); };
function vacio() { return { h: [], c: [], a: [], l: [], k: [] }; }
function carga() {
  if (d) return d;
  d = vacio();
  try {
    var o = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (o && Array.isArray(o.h)) ['h', 'c', 'a', 'l'].forEach(function(k) { if (Array.isArray(o[k])) d[k] = o[k]; });
    if (o && o.o && typeof o.o === 'object') d.o = o.o;
    // Las que seguían abiertas al guardar por última vez: el proceso murió con ellas (hasta donde se sabe, su última señal)
    if (o && Array.isArray(o.k)) o.k.forEach(function(x) { d.c.push([x[0], x[1], x[2], x[2], x[3], 'proceso']); });
  } catch (e) {}
  try { if (typeof document !== 'undefined') document.addEventListener('visibilitychange', function() { if (document.visibilityState === 'visible') visAt = _s(); else guarda(); oculta(document.visibilityState !== 'visible'); }); } catch (e) {}
  return d;
}
function rele(url) { var h = _relayHost(url).split(/[/?#]/)[0].replace(/^.*@/, ''), i = carga().h.indexOf(h); return i >= 0 ? i : d.h.push(h) - 1; }
function poda() {
  var piso = _s() - GUARDA_S;
  d.c = d.c.filter(function(x) { return x[2] >= piso; }).slice(-MAX); d.a = d.a.filter(function(x) { return x[1] >= piso; }).slice(-MAX); d.l = d.l.filter(function(x) { return x[1] >= piso; }).slice(-MAX);
}
function guarda() {
  try { if (!d) return; poda(); sucio = false; escritoAt = Date.now(); localStorage.setItem(KEY, JSON.stringify(medidaApp())); } catch (e) {}
}
var con = function(r, fn) { try { if (r && !r.gw) { carga(); fn(); sucio = true; } } catch (e) {} };
/** Se abrió la conexión: por qué, con lo que pasó desde que se cortó la anterior de ese relé. */
export function medAbre(r) {
  con(r, function() {
    var i = rele(r.url), t = _s(), c = cerro.get(r.url), por;
    if (!c) por = 'abrir';
    else if (/^(reparto|costo|tor|mudo|red)$/.test(c.por)) por = c.por;
    else if (redAt >= c.t - RED_S) por = 'red';
    else por = visAt > c.t ? 'volver' : c.por === 'oida' ? 'oida' : 'caida';
    vivas.set(r, [i, t, t, por]);
  });
}
/** Se cortó una que estaba abierta. */
export function medCierra(r, porque) {
  con(r, function() {
    var v = vivas.get(r); if (!v) return; vivas.delete(r);
    var t = _s(), por = /^cambio de red/.test(porque) ? 'red' : /costo/.test(porque) ? 'costo' : /Tor/.test(porque) ? 'tor' : porque === 'reparto' ? 'reparto' : porque === 'rele' ? (t - redAt <= RED_S ? 'red' : 'rele') : porque === 'fuera' || porque === 'oida' ? porque : 'mudo';
    cerro.set(r.url, { t: t, por: por });
    d.c.push([v[0], v[1], t, Math.max(v[1], Math.min(t, _s(r.rxAt || v[1] * 1000))), v[3], por]);
  });
}
/** Se mandan n identificaciones; la primera tanda de una conexión es por lo que se abrió, las demás porque cambiaron las etiquetas. */
export function medAuth(r, n, lote) { con(r, function() { var v = vivas.get(r); d.a.push([rele(r.realUrl || r.url), _s(), n, v && !v.auth ? v[3] : lote ? 'lotes' : 'etiquetas']); if (v) v.auth = true; }); }
export function medLimite(r) { con(r, function() { d.l.push([rele(r.realUrl || r.url), _s()]); }); }
export function medRed() { redAt = _s(); }
export function medLatido() { if (d && (sucio || vivas.size) && Date.now() - escritoAt >= ESCRIBE_MS) guarda(); }
export function medidaApp() {
  carga(); var k = [];
  vivas.forEach(function(v, r) { k.push([v[0], v[1], Math.max(v[1], _s(r.rxAt || v[1] * 1000)), v[3]]); });
  return { h: d.h, c: d.c, a: d.a, l: d.l, k: k, o: d.o };
}
// F-226: con la app detrás, qué pasó con soltar los relés, por día y desde que esta versión corre (el contador del día mezclaba versiones).
// que: todo | parte | no | retoma | vuelve | presta (F-240); porque: qué lo impidió o qué relés no oye el teléfono
function _ver() { var b = typeof window !== 'undefined' && window ? window.NEXO_BUILD : ''; return /^\d+$/.test(String(b || '')) ? String(b) : 'dev'; }
function _dia() { var x = new Date(); return x.getFullYear() + '-' + (x.getMonth() + 1) + '-' + x.getDate(); }
function oidaDia() { var o = carga().o; return o && o.v === _ver() && o.dia === _dia() ? o : (d.o = { v: _ver(), dia: _dia(), de: _s(), n: {}, por: {}, s: 0 }); }
export function medOida(que, porque, ms) {
  try {
    var o = oidaDia(); o.n[que] = (o.n[que] || 0) + 1; if (ms) o.s += Math.round(ms / 1000);
    (porque || []).forEach(function(p) { if (o.por[p] || Object.keys(o.por).length < 30) o.por[p] = (o.por[p] || 0) + 1; }); sucio = true;
  } catch (e) {}
}
// F-274: cuánto sigue despierta la app al ocultarse. Dormida no suelta sus conexiones y todo se baja dos veces, y no constaba cuándo se duerme. Una
// señal cada 5 s los primeros 3 min; al volver se apunta [hasta cuándo las dio, lo que estuvo oculta]
var OC_PASO = 5000, OC_MAX = 180000, oc = null;
function oculta(si) {
  if (si) { if (!oc) { oc = { t: Date.now(), v: 0, i: null }; oc.i = setInterval(function() { oc.v = Date.now() - oc.t; if (oc.v >= OC_MAX) clearInterval(oc.i); }, OC_PASO); } return; }
  if (!oc) return;
  clearInterval(oc.i); var x = [Math.round(oc.v / 1000), Math.round((Date.now() - oc.t) / 1000)]; oc = null; if (x[1] * 1000 < OC_PASO) return;
  var o = oidaDia(); (o.vi || (o.vi = [])).push(x); if (o.vi.length > 10) o.vi.shift(); sucio = true;
}
function oidaTexto() {
  var o = oidaDia(), n = o.n, por = Object.keys(o.por).sort(function(a, b) { return o.por[b] - o.por[a]; }).slice(0, 8);
  return 'Con la app detrás, versión ' + o.v + ' desde las ' + hora(o.de) + ': escuchó solo el teléfono ' + dur(o.s) + ' (soltó todo ' + (n.todo || 0) + ', parte ' + (n.parte || 0) + ', no pudo ' + (n.no || 0) + ', retomó ' + (n.retoma || 0) + '; usó la conexión del teléfono ' + (n.presta || 0) + '; no volvió a bajar lo reciente ' + (n.vale || 0) + ')' + // i18n-ok: diagnóstico
    (por.length ? '; lo impidió o no lo oía el teléfono: ' + por.map(function(p) { return p + ' ×' + o.por[p]; }).join(', ') : '') + ((o.vi || []).length ? '; al ocultarse siguió despierta ' + o.vi.map(function(x) { return dur(x[0]) + (x[0] * 1000 >= OC_MAX ? ' o más' : '') + ' de ' + dur(x[1]); }).join(', ') : '') + '\n'; // i18n-ok: diagnóstico
}

var _nativa = null;
export function medidaNativa(txt) { try { var o = JSON.parse(txt); if (o && Array.isArray(o.h)) _nativa = o; } catch (e) {} }

// ===== Lo que se lee =====
var NOM = { abrir: 'al abrir', volver: 'al volver a la app', caida: 'tras caerse', red: 'cambio de red', reparto: 'reparto', costo: 'cambio de costo', tor: 'cambio Tor', mudo: 'sin respuesta', rele: 'la cerró el relé o la red', // i18n-ok: diagnóstico
  proceso: 'Android mató el proceso', app: 'paso a la app', nativo: 'paso al nativo', etiquetas: 'etiquetas nuevas', lotes: 'poco a poco', datos: 'por datos', fuera: 'relé quitado', oida: 'la oye el teléfono', guardada: 'etiquetas que faltaban' }; // i18n-ok: diagnóstico
function dur(s) { s = Math.round(s); return s < 90 ? s + ' s' : s < 5400 ? Math.round(s / 60) + ' min' : (s / 3600).toFixed(1).replace('.', ',') + ' h'; }
function hora(s) { var x = new Date(s * 1000), p = function(n) { return ('0' + n).slice(-2); }; return p(x.getHours()) + ':' + p(x.getMinutes()) + ':' + p(x.getSeconds()); }
function cuenta(l, de, n) { var o = {}; l.forEach(function(x) { o[de(x)] = (o[de(x)] || 0) + (n ? n(x) : 1); }); return Object.keys(o).sort(function(a, b) { return o[b] - o[a]; }).map(function(k) { return (NOM[k] || k) + ' ' + o[k]; }).join(', '); }
// La peor racha: cuántas identificaciones cupieron en 60 s
function pico(a) { var m = 0, s = 0, j = 0; for (var i = 0; i < a.length; i++) { s += a[i][2]; while (a[i][1] - a[j][1] >= LIM_S) s -= a[j++][2]; if (s > m) m = s; } return m; }
function tramos(p, i, ini, fin) {
  var t = p.c.filter(function(x) { return x[0] === i; }).map(function(x) { return [x[1], x[2], x[3], x[4], x[5]]; }).concat((p.k || []).filter(function(x) { return x[0] === i; }).map(function(x) { return [x[1], Math.min(fin, _s()), x[2], x[3], '']; }));
  return t.filter(function(x) { return x[1] >= ini && x[0] < fin; });
}
function union(t, ini, fin, i) { // i: hasta el corte (1) o hasta su última señal (2): con la app detrás el corte se ve tarde, y un relé callado no da señales
  var o = []; t.map(function(x) { return [Math.max(ini, x[0]), Math.min(fin, x[i])]; }).filter(function(x) { return x[1] > x[0]; }).sort(function(a, b) { return a[0] - b[0]; })
    .forEach(function(x) { var u = o[o.length - 1]; if (u && x[0] <= u[1]) u[1] = Math.max(u[1], x[1]); else o.push(x); });
  return o;
}
function comun(a, b) { var s = 0; a.forEach(function(x) { b.forEach(function(y) { s += Math.max(0, Math.min(x[1], y[1]) - Math.max(x[0], y[0])); }); }); return s; }
function diaDe(ms) { var x = new Date(ms); x.setHours(0, 0, 0, 0); var y = new Date(x); y.setDate(y.getDate() + 1); return [_s(x.getTime()), _s(y.getTime())]; }

/** Lo medido en el día de `ms` (local), en líneas. detalle: también cada cambio de red con sus lecturas (Copiar diagnóstico). */
export function medidaLineas(ms, detalle) {
  var D = diaDe(ms == null ? Date.now() : ms), ini = D[0], fin = D[1], A = medidaApp(), N = _nativa || vacio(), out = [];
  var hs = A.h.concat(N.h.filter(function(h) { return A.h.indexOf(h) < 0; }));
  hs.forEach(function(h) {
    var us = [['app', A], ['nativo', N]].map(function(q) {
      var p = q[1], i = p.h.indexOf(h), en = function(x) { return x[0] === i && x[1] >= ini && x[1] < fin; };
      return { q: q[0], t: i < 0 ? [] : tramos(p, i, ini, fin), a: p.a.filter(en), l: p.l.filter(en) };
    });
    var todas = us[0].a.concat(us[1].a).sort(function(a, b) { return a[1] - b[1]; });
    if (!todas.length && !us[0].t.length && !us[1].t.length) return;
    var jun = [2, 1].map(function(i) { return dur(comun(union(us[0].t, ini, fin, i), union(us[1].t, ini, fin, i))); });
    out.push(h + ': las dos partes a la vez ' + (jun[0] === jun[1] ? jun[0] : 'entre ' + jun[0] + ' y ' + jun[1]) + (todas.length ? '; máx. ' + pico(todas) + ' identificaciones en 60 s' : '')); // i18n-ok: diagnóstico
    us.forEach(function(u) {
      if (!u.t.length && !u.a.length) return;
      var ds = u.t.map(function(x) { return x[1] - x[0]; }), fi = u.t.filter(function(x) { return x[4]; }), tarde = fi.reduce(function(s, x) { return s + (x[1] - x[2]); }, 0);
      out.push('  ' + u.q + ': ' + ds.length + ' conexiones' + (ds.length ? ', media ' + dur(ds.reduce(function(s, x) { return s + x; }, 0) / ds.length) + ', máx. ' + dur(Math.max.apply(null, ds)) : '') + // i18n-ok: diagnóstico
        (fi.length ? '; cortes: ' + cuenta(fi, function(x) { return x[4]; }) + ' (última señal ' + dur(tarde / fi.length) + ' antes)' : '') + // i18n-ok: diagnóstico
        (u.a.length ? '; identificaciones ' + u.a.reduce(function(s, x) { return s + x[2]; }, 0) + ': ' + cuenta(u.a, function(x) { return x[3]; }, function(x) { return x[2]; }) : '') + // i18n-ok: diagnóstico
        (function(n) { return n ? '; ' + n + ' vez(ces) siguió con la conexión que ya tenía, sin identificarse otra vez' : ''; })(u.t.filter(function(x) { return x[3] === 'guardada'; }).length)); // F-240 i18n-ok: diagnóstico
      u.l.slice(detalle ? -5 : -2).forEach(function(l) {
        var m = todas.filter(function(x) { return x[1] > l[1] - LIM_S && x[1] <= l[1]; });
        out.push('  ' + u.q + ' «too many auth» a las ' + hora(l[1]) + ': llevaba ' + m.reduce(function(s, x) { return s + x[2]; }, 0) + ' en 60 s (' + cuenta(m, function(x) { return x[3]; }, function(x) { return x[2]; }) + ')'); // i18n-ok: diagnóstico
      });
    });
  });
  // F-88: cambios de red (los mide el nativo): [cuándo, de, a, cuánto duró la anterior, lecturas de antes, lecturas de después]
  var rs = (N.r || []).filter(function(x) { return x[0] >= ini && x[0] < fin; });
  if (rs.length) out.push('Cambios de red: ' + rs.length + ' (' + cuenta(rs, function(x) { return x[1] + '→' + x[2]; }) + '); la anterior duró: ' + rs.slice(-12).map(function(x) { return dur(x[3]); }).join(', ')); // i18n-ok: diagnóstico
  if (detalle && rs.length) {
    out.push('  lecturas = segundos desde el cambio:bajada en kbps:enlace Wi-Fi en Mbps:señal en dBm:internet según Android'); // i18n-ok: diagnóstico
    rs.slice(-8).forEach(function(x) { out.push('  ' + hora(x[0]) + ' ' + x[1] + '→' + x[2] + ' · antes ' + (x[4] || '—') + ' · después ' + (x[5] || '—')); }); // i18n-ok: diagnóstico
  }
  return out;
}
var _recibe = '';
/** F-266, F-267: qué despierta al teléfono con la app detrás y qué le repiten los relés (RecibeQue.kt) */
export function medidaRecibe(t) { _recibe = String(t || '').slice(0, 1500); }
export function medidaTexto() {
  var l = []; try { l = medidaLineas(Date.now(), true); } catch (e) {}
  var o = ''; try { o = oidaTexto(); } catch (e) {}
  return o + (l.length ? 'Medida de relés y de red, hoy:\n' + l.join('\n') + '\n' : 'Medida de relés y de red, hoy: sin dato\n') + (_recibe ? 'Con la app detrás, desde que arrancó el proceso: ' + _recibe + '\n' : ''); // i18n-ok: diagnóstico
}
