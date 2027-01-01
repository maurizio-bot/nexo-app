/**
 * F-287 (dueño 31-12 y 1-01: «actualizados con lo que sí se ocupa y lo que no»). Un diagnóstico de verdad (S24 31-12) traía 30 contactos lejanos, 15
 * archivos que llegaron en 1 s y 25 mensajes sin nada raro: lo que fallaba se perdía entre eso. Lo que va bien se junta en UNA cuenta por lista; lo que no
 * cuadra, lo pendiente, lo lento y lo fallado queda entero. El registro de la sesión no se toca.
 * Pura: texto → texto (tests/sim/sobradiag.js). Lo que se manda solo pasa además por sin_uso.js.
 */
var NADA = /^ {2}⇄ .*?: (?:salieron 0 · ✓✓ 0 · llegaron 0|sin fallos)$/, OCULTAS = /^ {5}acciones ocultas.*?(?: · |: )pendientes \d+ \(la más vieja (\d+) (h|min)\)$/;
var ULTIMOS = 3, CIERRES = 2, RAPIDO_S = 30;

function _plural(n, uno, varios) { return '  … y ' + n + ' ' + (n === 1 ? uno : varios); }
function _archivoBien(l) { // su última ✓✓, en menos de 30 s y sin nada que mirar
  var v = l.match(/✓✓ \d\d:\d\d \((\d+) s\)/g), m = v && /\((\d+) s\)/.exec(v[v.length - 1]);
  return !!m && +m[1] < RAPIDO_S && !/⚠|fall|CAMBIÓ|pendiente|reanudaci|sin chat|miembros/.test(l);
}
function _cuadre(ls) {
  var out = [], n = 0, esperan = 0, vieja = 0, txt = '';
  for (var i = 0; i < ls.length; i++) {
    var j = i + 1; while (j < ls.length && /^ {5}\S/.test(ls[j])) j++;
    var sub = ls.slice(i + 1, j), o = sub.length === 1 ? OCULTAS.exec(sub[0]) : null;
    if (NADA.test(ls[i]) && (!sub.length || o)) {
      n++;
      if (o) { esperan++; var ms = +o[1] * (o[2] === 'h' ? 60 : 1); if (ms >= vieja) { vieja = ms; txt = o[1] + ' ' + o[2]; } }
    } else out = out.concat(ls.slice(i, j));
    i = j - 1;
  }
  if (n) out.push(_plural(n, 'contacto', 'contactos') + ' sin nada que contar' + (esperan ? ' · acciones ocultas que esperan a ' + esperan + ' que no ' + (esperan === 1 ? 'ha' : 'han') + ' vuelto (la más vieja ' + txt + ')' : '')); // i18n-ok: diagnóstico
  return out;
}
function _archivos(ls) {
  var q = ls.filter(function(l) { return !_archivoBien(l); }), n = ls.length - q.length;
  return n ? q.concat(_plural(n, 'archivo más', 'archivos más') + ', bien y en menos de ' + RAPIDO_S + ' s') : ls; // i18n-ok: diagnóstico
}
function _contactos(ls) {
  var lejos = [], q = ls.filter(function(l) {
    var m = /^ {2}(…\S+) ?.*?: camino none( |$)/.exec(l);
    if (!m || /oído hace|fallos BT|reenvío en espera|lo suyo con mi app dormida|EN EL FUTURO|BT listo/.test(l)) return true;
    lejos.push(m[1]); return false;
  });
  return lejos.length ? q.concat('  sin camino y sin señal desde que se abrió la app, ' + lejos.length + ': ' + lejos.join(', ')) : ls; // i18n-ok: diagnóstico
}
function _mensajes(ls) {
  var bien = function(l) { return /(delivered|read)/.test(l) && !/\[LENTO\]|failed/.test(l); }, hay = ls.filter(bien).length, quita = Math.max(0, hay - ULTIMOS), n = quita;
  var q = ls.filter(function(l) { if (!bien(l) || quita <= 0) return true; quita--; return false; });
  return n ? q.concat(_plural(n, 'mensaje más', 'mensajes más') + ', bien') : ls; // i18n-ok: diagnóstico
}
function _cierres(ls) { // los normales (la actualizaste, la quitaste de Recientes): los dos últimos; con ⚠, y lo que va detrás de uno, todos
  var v = 0, n = 0, q = ls.filter(function(l) { if (!/^ {2}\d\d-\d\d \d\d:\d\d /.test(l) || ++v <= CIERRES) return true; n++; return false; });
  return n ? q.concat(_plural(n, 'cierre normal más', 'cierres normales más')) : ls; // i18n-ok: diagnóstico
}
var LISTAS = [[/^CUADRE DE HOY/, _cuadre], [/^Archivos de hoy /, _archivos], [/^Contactos \(/, _contactos], [/^Mensajes propios recientes /, _mensajes], [/^Cierres de la app \(/, _cierres]];

export function sinSobra(texto) {
  var ls = String(texto || '').split('\n'), out = [], i = 0;
  for (; i < ls.length; i++) {
    if (/^===== (REGISTRO NATIVO|SESIÓN|EVENTOS)/.test(ls[i])) break; // de aquí abajo, el registro tal cual
    out.push(ls[i]);
    var f = null; LISTAS.forEach(function(x) { if (x[0].test(ls[i])) f = x[1]; });
    if (!f) continue;
    var j = i + 1; while (j < ls.length && /^ {2}/.test(ls[j])) j++;
    // una cuenta que ya estaba puesta queda como está: pasarlo dos veces no cambia nada
    var hechas = [], filas = ls.slice(i + 1, j).filter(function(l) { if (/^ {2}(… y \d+ |sin camino y sin señal desde)/.test(l)) { hechas.push(l); return false; } return true; });
    out = out.concat(hechas.length ? ls.slice(i + 1, j) : f(filas)); i = j - 1;
  }
  return out.concat(ls.slice(i)).join('\n');
}
