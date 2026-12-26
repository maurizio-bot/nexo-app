// Diagnóstico automático en 3 capas (D1b, plan de diagnóstico 13-12 §3). PURO: recibe el texto completo de _diagnosticText() y arma
// lo que se manda. PORQUÉ: cada envío llegaba al tope de 40 KB (≈10–13 mil tokens) y el 80–90 % era registro crudo; para la causa
// bastan la ficha, los eventos v2 de la ventana y el crudo solo alrededor de cada anomalía.
//   1. FICHA (≤ 1,5 KB): síntoma, build, firma y su estado, zona, teléfono, línea BAT, caminos por contacto.
//   2. EVENTOS v2 (≤ 8 KB): las líneas de diag_v2.js de los tipos de FOCO.eventos, lo más reciente.
//   3. CRUDO (≤ 6 KB): ±40 líneas alrededor de cada error y ±20 (con los NEXO ID anonimizados) alrededor de cada ANOM de la app, solo si el síntoma está en FOCO.crudo o no tiene firma (y nunca en el
//      emparejado). Lo que sobre del tope normal (16 KB) lleva la sección ESTADO entera (antes del crudo).
import { FIRMAS } from './firmas.js';
import { FOCO } from './foco.js';
import { resumenCambios } from '../ruta/diag_v2.js'; // Grande 17 E1: C10, cambios de camino por causa y por par

export const TOPE_NORMAL = 16000, TOPE_FICHA = 1500, TOPE_EVENTOS = 8000, TOPE_CRUDO_CAPA = 6000, TOPE_FIJO = 5000;
const ANOM = /\[ERROR\]|\[PROMESA\]/;
const ANOM_V2 = /\b\d\d:\d\d:\d\d\.\d{3} ANOM (?=ctc=|tipo=)/, ANOM_VENTANA = 20; // D1: anomalía marcada por la app (diag_v2.anomalias/flujoT)
// D1: un NEXO ID (nx + 8) → «…» + sus 4 últimos, como ctc= de diag_v2 (el crudo alrededor de un ANOM no lleva IDs enteros)
export function anonimizar(l) { return String(l || '').replace(/\bnx([0-9a-z]{8})\b/gi, function(m, r) { return '…' + r.slice(-4).toLowerCase(); }); }

// Firma del texto: la primera firma (no informativa) que aparece al menos `min` veces. estado:
//   'silenciar' (abierta en FOCO y build < arreglo, o abierta sin arreglo) · 'REAPARECE' (abierta y build >= arreglo) · 'conocida'
export function firmaDe(full, build, foco) {
  foco = foco || FOCO;
  var t = String(full || ''), lines = t.split('\n'), b = /^\d+$/.test(String(build)) ? Number(build) : null;
  for (var i = 0; i < FIRMAS.length; i++) {
    var f = FIRMAS[i]; if (f.info || f.soloEstado) continue;
    var n = 0; for (var j = 0; j < lines.length; j++) if (f.re.test(lines[j])) n++;
    if (n < f.min) continue;
    var abierta = (foco.firmasAbiertas || []).indexOf(f.id) >= 0, estado = 'conocida';
    if (abierta) estado = (f.arreglo != null && b != null && b >= f.arreglo && !(f.frenoVisto && f.frenoVisto.test(t))) ? 'REAPARECE' : 'silenciar';
    return { id: f.id, n: n, que: f.que, arreglo: f.arreglo, estado: estado, abierta: abierta };
  }
  return null;
}

function seccion(t, titulo) {
  var i = t.indexOf('===== ' + titulo); if (i < 0) return '';
  var j = t.indexOf('\n=====', i + 6); return t.substring(i, j < 0 ? t.length : j);
}
function hasta(lines, max) { var out = [], n = 0; for (var i = 0; i < lines.length; i++) { if (n + lines[i].length + 1 > max) break; out.push(lines[i]); n += lines[i].length + 1; } return out; }
function ultimas(lines, max) { var out = [], n = 0; for (var i = lines.length - 1; i >= 0; i--) { if (n + lines[i].length + 1 > max) break; out.unshift(lines[i]); n += lines[i].length + 1; } return out; }

// o: { kind, info, build, cuadre, iso, firma (de firmaDe), par (emparejado), foco }
export function armarDiag(full, o) {
  o = o || {}; var foco = o.foco || FOCO; full = String(full || '');
  var fm = o.firma || null;
  var head = 'NEXO diagnóstico AUTOMÁTICO · síntoma: ' + o.kind + (o.info ? ' (' + o.info + ')' : '') + ' · build ' + o.build + (o.cuadre || '') + ' · ' + (o.iso || '') +
    (fm && fm.estado === 'REAPARECE' ? ' · REAPARECE ' + fm.id + ' (arreglada en ' + fm.arreglo + ')' : '') + '\n';
  var lines = full.split('\n'), est = seccion(full, 'ESTADO'), estL = est.split('\n');
  // 1. ficha
  var fi = lines.slice(0, 3).slice(); // «NEXO diagnóstico …», «NEXO ID», «Build»
  fi.push('firma: ' + (fm ? fm.id + ' ×' + fm.n + ' (' + fm.estado + '): ' + fm.que : 'ninguna conocida')); // i18n-ok: texto del diagnóstico
  estL.forEach(function(l) { if (/^(Zona horaria|Teléfono):/.test(l)) fi.push(l); });
  var bat = /batería (\d+%[^·]*)/.exec(est); fi.push('BAT ' + (bat ? bat[1].trim() : '?'));
  var c10 = resumenCambios(lines); if (c10) fi.push(c10); // Grande 17 E1 (C10): cuántos cambios de camino, por causa y por par
  var ci = estL.findIndex(function(l) { return /^Contactos \(\d+\):/.test(l); });
  if (ci >= 0) { fi.push(estL[ci]); for (var k = ci + 1; k < estL.length && /^ {2}…/.test(estL[k]); k++) fi.push(estL[k].substring(0, 200)); }
  var ficha = hasta(fi, TOPE_FICHA - head.length);
  // 2. eventos v2
  var tipos = new RegExp('\\b\\d\\d:\\d\\d:\\d\\d\\.\\d{3} (' + (foco.eventos || []).join('|') + ')[+-]?(?= )');
  // D1 (diagnóstico 13-12): el registro antepone su hora (diag.js) a la línea v2, que ya trae la suya: aquí sale desde la hora v2 (una sola)
  // 3. crudo alrededor de cada anomalía (líneas de la firma o errores)
  var cr = [];
  var conCrudo = !o.par && ((foco.crudo || []).indexOf(String(o.kind).replace(/^par:/, '')) >= 0 || !(fm && fm.abierta)); // revisora 13-12: una firma solo «conocida» (error_codigo, gatt_133…) se anota en la ficha y no quita el crudo
  if (conCrudo) {
    var ses = full.search(/\n===== (REGISTRO NATIVO|SESIÓN)/), base = ses < 0 ? 0 : full.substring(0, ses).split('\n').length;
    var fre = fm ? (FIRMAS.find(function(f) { return f.id === fm.id; }) || {}).re : null, marca = {}, anon = {}, ua = -1;
    for (var i = base; i < lines.length; i++) {
      if (ANOM.test(lines[i]) || (fre && fre.test(lines[i]))) { ua = i; for (var d = Math.max(base, i - 40); d <= Math.min(lines.length - 1, i + 40); d++) marca[d] = 1; }
      // D1 (13-12, APROBADO 10:43): cada ANOM de la app lleva ±20 líneas del crudo alrededor, con los NEXO ID anonimizados (últimos 4)
      if (ANOM_V2.test(lines[i])) { ua = i; for (var d2 = Math.max(base, i - ANOM_VENTANA); d2 <= Math.min(lines.length - 1, i + ANOM_VENTANA); d2++) { marca[d2] = 1; anon[d2] = 1; } }
    }
    // 26-12: una anomalía de hacía rato dejaba fuera las últimas líneas, las de justo antes del síntoma. Ahora van también, en el sitio de las más
    // viejas de la ventana: el crudo ocupa lo mismo que ocupaba
    var tope = TOPE_CRUDO_CAPA, fin = [], de = lines.length;
    if (Object.keys(marca).length && !marca[lines.length - 1]) {
      var antes = 0; Object.keys(marca).forEach(function(x) { antes += lines[x].length + 1; }); tope = Math.min(tope, antes);
      fin = ultimas(lines.slice(Math.max(base, lines.length - ANOM_VENTANA)), Math.floor(tope / 3)).map(anonimizar); de = lines.length - fin.length;
      for (var u = de; u < lines.length; u++) delete marca[u];
      if (fin.length) { fin.unshift('…'); tope -= hasta(fin, Infinity).join('\n').length + 1; }
    }
    var idx = Object.keys(marca).map(Number).sort(function(a, b) { return a - b; }), sel = [], prev = -2;
    if (fin.length) { // y si aun así no cabe, se quita lo de después de la última anomalía, no la anomalía
      var tras = idx.filter(function(x) { return x >= ua; }), caben = hasta(tras.map(function(x) { return lines[x]; }), tope - 2).length;
      idx = idx.filter(function(x) { return x < ua; }).concat(tras.slice(0, caben));
    }
    idx.forEach(function(x) { if (x !== prev + 1) sel.push('…'); sel.push(anon[x] ? anonimizar(lines[x]) : lines[x]); prev = x; });
    if (!sel.length && !fin.length) sel = lines.slice(Math.max(base, lines.length - 80)); // sin anomalía marcada: el final del registro
    cr = ultimas(sel, tope).concat(fin);
  }
  // el ESTADO completo (línea de tiempo, cuadre, calidad…) con lo que sobre del tope normal, antes del crudo
  var crTxt = cr.length ? '\n===== SESIÓN ACTUAL (CRUDO: ±40 líneas por anomalía) =====\n' + cr.join('\n') : ''; // i18n-ok: texto del diagnóstico
  // F-92 (B17): el ESTADO se cortaba por el final y llegaba sin cierres, sin relés, sin el almacén y sin lo medido (F-85, F-88): eso tiene su sitio
  var alm = lines.filter(function(l) { return /^Almacén en sombra/.test(l); }).slice(0, 1), med = [], rel = [], cie = [], libre = [], en = null;
  var im = lines.findIndex(function(l) { return /^Medida de relés/.test(l); });
  if (im >= 0) { med.push(lines[im]); for (var q = im + 1; q < lines.length && lines[q] && !/^=====/.test(lines[q]); q++) med.push(lines[q]); }
  var yaVa = {}; ficha.forEach(function(l) { yaVa[l] = 1; }); // F-92 (B18): lo que ya va en la ficha no se repite aquí (hasta 1,5 KB que quitaban sitio a lo demás)
  estL.forEach(function(l) { if (l && yaVa[l]) return; if (!/^ /.test(l)) en = /^Relés \(/.test(l) ? rel : /^(Cierres de la app|Fallos guardados)/.test(l) ? cie : libre; en.push(l); });
  var fijo = hasta(alm.concat(hasta(rel, 1200), hasta(cie, 1300), med), TOPE_FIJO), fijoTxt = fijo.join('\n');
  var ev = ultimas(lines.reduce(function(a, l) { var m = tipos.exec(l); if (m) a.push(l.substring(m.index)); return a; }, []), Math.min(TOPE_EVENTOS, TOPE_NORMAL - head.length - ficha.join('\n').length - crTxt.length - fijoTxt.length - 400));
  var out = head + ficha.join('\n') + '\n===== EVENTOS v2 (' + ev.length + ') =====\n' + ev.join('\n');
  var resto = TOPE_NORMAL - out.length - crTxt.length - 2;
  if (resto > 200 && est) {
    var va = hasta(libre, resto - fijoTxt.length - 60), faltan = libre.length - va.length;
    out += '\n' + va.concat(faltan > 0 ? ['… (estado recortado: ' + faltan + ' líneas)'] : [], fijo).join('\n'); // i18n-ok: texto del diagnóstico
  }
  out += crTxt;
  return out;
}
