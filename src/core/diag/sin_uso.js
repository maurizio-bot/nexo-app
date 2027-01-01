/**
 * F-92 (dueño 25-12): a Nexbeat no le importa lo que hace la persona, solo si las funciones trabajan. Esto pasa por TODO lo que se manda solo al
 * desarrollador (resumen diario y avisos de un fallo) y quita las cuentas de uso: cuántos mensajes, fotos, chats, contactos, cuánto tiempo la app
 * a la vista. En su lugar, porcentajes. Se queda lo técnico: fallos con causa, rapidez, conexiones, relés, batería, temperatura y datos de la app.
 * PORQUÉ aquí, a la salida, y no en cada línea: lo que la persona ve o copia a mano en su teléfono no cambia, y una línea nueva pasa por aquí igual.
 * Pura: texto → texto (tests/sim/sinuso.js). El registro crudo de alrededor de un fallo no se toca.
 */
function _num(s) { return parseFloat(String(s).replace(',', '.')) || 0; }
function _pc(a, b) { var p = b > 0 ? 100 * a / b : 0; return Math.min(100, p > 0 && p < 1 ? 1 : p > 99 && p < 100 ? 99 : Math.round(p)) + ' %'; } // un fallo entre mil no es «100 %»
function _ms(n, u) { return _num(n) * (u === 'h' ? 3600000 : u === 'min' ? 60000 : 1000); }
function _kb(n, u) { return _num(n) * (u === 'MB' ? 1024 : 1); }
function _hoja(p) { return p.filter(Boolean).join(' · '); }

/** «llegó el 98 %…» de una línea de entrega por camino. total = lo mandado por todos */
function _entrega(l, total) {
  var m = /^(\s+)(.+?): salieron (\d+), con ✓✓ (\d+)(.*)$/.exec(l), n = +m[3], r = m[5], b = /<1 s (\d+), <5 s (\d+), <30 s (\d+), más (\d+)/.exec(r), out = [];
  out.push('llegó el ' + _pc(+m[4], n));
  if (b) { var c = [+b[1], +b[1] + +b[2], +b[1] + +b[2] + +b[3]], t = c[2] + +b[4]; out.push('en menos de 1 s ' + _pc(c[0], t) + ', de 5 s ' + _pc(c[1], t) + ', de 30 s ' + _pc(c[2], t)); }
  var me = /media [\d.,]+ s, máx\. [\d.,]+ s/.exec(r), d = /con la app dormida (\d+)/.exec(r), viejo = 0, v = '';
  if (me) out.push(me[0]);
  if (d) out.push('con la app dormida ' + _pc(+d[1], +m[4]));
  r.replace(/hace (\d+) (h|min)/g, function(x, k, u) { if (_ms(k, u) >= viejo) { viejo = _ms(k, u); v = x; } return x; });
  if (v) out.push('lo más viejo sin ✓✓, ' + v);
  return m[1] + m[2] + ' (' + _pc(n, total) + ' de lo mandado): ' + out.join(' · ');
}
function _wdLado(x, que, n, ok, resto) {
  var f = /fallaron \d+: ((?:[^()]|\([^()]*\))*)$/.exec(resto.replace(/, sin resultado \d+$/, ''));
  return que + ': salió el ' + _pc(+ok, +n) + (f ? ' (fallos: ' + f[1] + ')' : '');
}
function _cuadre(l) { // «  ⇄ …1234 (Ana): salieron 28 (1 archivo) · ✓✓ 27 · llegaron 49 · …»
  var m = /^(\s+⇄ .*?): (salieron (\d+).*)$/.exec(l); if (!m) return l;
  var ps = m[2].split(' · '), ok = /^✓✓ (\d+)/.exec(ps[1] || '');
  return m[1] + ': ' + _hoja([+m[3] ? 'llegó el ' + _pc(ok ? +ok[1] : 0, +m[3]) : ''].concat(ps.slice(2).filter(function(p) { return !/^(llegaron \d|por camino )/.test(p); }))).replace(/^$/, 'sin fallos');
}
function _distinto(l) { // lo que un teléfono tiene y el otro no: la causa, sin cuántos ni de qué tipo; lo que la persona borró no es un fallo
  var m = /^(\s+≠ \S+ \S+ )(.*?): (.*)$/.exec(l); if (!m) return null;
  var cs = m[3].replace(/ \([^)]*\)?| \[[^\]]*\]?/g, '').split('; ').filter(function(c) { return !/borrados en este teléfono/.test(c); }).map(function(c) { return c.replace(/^\d+ (?:(?:textos?|fotos?|images?|vídeos?|audios?|archivos?) )?/, ''); });
  return cs.length ? m[1] + m[2].replace(/ \d+/, '') + ': ' + cs.join('; ') : null;
}
function _sobres(l) { // «Sobres a los relés (última hora): text ×20, ack ×3 · por relé: …»
  return l.replace(/^(\s*Sobres a los relés \(última hora\): )([^·]*?×\d+[^·]*)( · )/, function(x, a, cs, z) {
    var c = cs.split(', ').map(function(y) { var i = y.lastIndexOf(' ×'); return [y.slice(0, i), +y.slice(i + 2)]; }), t = c.reduce(function(s, y) { return s + y[1]; }, 0);
    return a + c.map(function(y) { return y[0] + ' ' + _pc(y[1], t); }).join(', ') + z;
  });
}
function _fondo(l) { // tiempos en segundo plano → parte del rato medido; «pantalla encendida» es uso del teléfono
  var h = /^Nexbeat en segundo plano \(([\d.,]+) (h|min|s) sin cargar\)/.exec(l.trim()); if (!h) return l;
  var t = _ms(h[1], h[2]);
  return l.replace(h[0].slice(h[0].indexOf(' (')), '').replace(/ · pantalla encendida [\d.,]+ (h|min|s)/, '')
    .replace(/, (\d+) veces/g, function(x, n) { return ', ' + Math.round(n / (t / 3600000)) + ' por hora'; })
    .replace(/([\d.,]+) (h|min|s)(?=[ ,)]|$)/g, function(x, n, u) { return _pc(_ms(n, u), t); });
}
function _datos(l) {
  var re = /([^·:]+?) ([\d.,]+) (MB|KB)(?= ·|$)/g, i = l.indexOf(': ') + 2, c = [], m; while ((m = re.exec(l.slice(i)))) c.push([m[1].trim(), _kb(m[2], m[3])]);
  var t = c.reduce(function(s, x) { return s + x[1]; }, 0);
  return l.slice(0, i) + c.map(function(x) { return x[0] + ' ' + _pc(x[1], t); }).join(' · ');
}

function _causas(l) { // F-226: los megas de lo técnico; lo que hace la persona, junto en una sola parte
  var i = l.indexOf(': ') + 2, uso = 0, ps = l.slice(i).split(' · ').filter(function(p) { var m = /^(?:llamadas|buzón de archivos) ([\d.,]+) (MB|KB)$/.exec(p); if (m) uso += _kb(m[1], m[2]); return !m; });
  if (uso) ps.splice(ps.length && /^resto /.test(ps[ps.length - 1]) ? ps.length - 1 : ps.length, 0, 'archivos y llamadas ' + (uso >= 1024 ? (Math.round(uso / 102.4) / 10).toString().replace('.', ',') + ' MB' : Math.round(uso) + ' KB'));
  return l.slice(0, i) + ps.join(' · ').replace(/, archivos [\d.,]+ [MK]B(?=\))/g, '').replace(/ \(archivos [\d.,]+ [MK]B\)/g, '');
}
function _gastoCpu(l) { // F-191 (b): minutos de procesador → parte del rato; cuánto duró el rato a la vista es uso
  return l.replace(/(a la vista|detrás) ([\d.,]+) (min|s) en ([\d.,]+) (h|min|s)(?: \(([^)]*)\))?/g, function(x, q, n, u, r, v, hs) {
    var t = _ms(r, v), pc = function(ms) { return Math.round(100 * ms / t) + ' %'; }; // más de 100 % = más de un núcleo entero
    hs = (hs || '').split(', ').filter(function(y) { var z = /([\d.,]+) (min|s)$/.exec(y); return z && 100 * _ms(z[1], z[2]) / t >= 0.5; }).join(', '); // un hilo con «0 %» no dice nada
    return q + ' ' + pc(_ms(n, u)) + (hs ? ' (' + hs.replace(/([\d.,]+) (min|s)(?=,|$)/g, function(y, a, b) { return pc(_ms(a, b)); }) + ')' : '');
  });
}
function _gastoRed(l) { // paquetes: el total redondeado y cada causa en parte del total
  var m = /^(\s*paquetes por [^:]+): enviados (\d+), recibidos (\d+)(.*)$/.exec(l); if (!m) return null;
  var t = +m[2] + +m[3], tot = t >= 1e6 ? String(Math.round(t / 1e5) / 10).replace('.', ',') + ' millones' : t >= 1000 ? Math.round(t / 1000) + ' mil' : 'menos de mil';
  var ps = m[4].split(' · ').filter(function(p) { return p && !/^de los relés: /.test(p); }), uso = 0; // lo que hace la persona, junto en una sola parte
  ps = ps.filter(function(p) { var u = /^(?:llamadas|mensajes por la red local|buzón de archivos|archivos de teléfono a teléfono) (\d+)/.exec(p); if (u) uso += +u[1]; return !u; });
  if (uso) ps.splice(ps.length && /^resto /.test(ps[ps.length - 1]) ? ps.length - 1 : ps.length, 0, 'mensajes, archivos y llamadas ' + uso);
  return m[1] + ': ' + tot + ps.map(function(p) { return ' · ' + p; }).join('').replace(/ (\d+)(?: \([^)]*\))?(?= ·|$)/g, function(x, n) { return ' ' + _pc(+n, t); });
}

// [qué línea, qué se hace con ella]; null = no sale. La primera que coincide.
var REGLAS = [
  [/^\s*tiempo con la app a la vista:/, function(l) { var m = / · (lecturas de chats: .*)$/.exec(l); return m ? '  ' + m[1] : null; }], // F-211: lo técnico queda; el tiempo, no
  [/^\s*batería sin cargar \(/, function(l) { return l.replace(/ \(en [\d.,]+ (min|h)\)/g, ''); }],
  [/^\s*Nexbeat en segundo plano \(/, _fondo],
  [/^\s*procesador de Nexbeat \(/, _gastoCpu],
  [/^\s*paquetes por /, _gastoRed],
  [/^\s*resto del Wi-Fi por horas: /, null], // F-226: solo en lo que la persona copia a mano
  [/^\s*datos móviles por uso: /, _datos],
  [/^\s*datos móviles por causa: /, _causas],
  [/^\s*gasto por versión, /, function(l) { return l.replace(/(mAh\/h|%\/h) \([\d.,]+ → [\d.,]+ h\)/, '$1'); }], // cuánto estuvo a la vista es uso
  [/^\s+archivos por /, function(l) { return l.replace(/enviados \d+, /, 'al mandar, ').replace(/recibidos \d+, /, 'al recibir, '); }],
  [/^\s+fallos con causa por camino hoy: /, function(l) { return l.replace(/×(\d+) intentos? de (\d+)(?: o más)? envíos?/g, function(x, n, e) { return '×' + n + ' (' + Math.round(n / e) + ' por envío)'; }); }], // F-194: sin cuántos envíos
  [/^\s+conexión lista en /, function(l) { return l.replace(/(internet al abrir el chat [^(]*)\((?:1 vez|\d+ veces, (de [^)]*))\)/, function(x, a, b) { return b ? a + '(' + b + ')' : a.trim(); }); }],
  [/^\s+cronómetro de actividades /, function(l) { return l.replace(/\b(foto|archivo|vídeo|audio) por /g, 'adjunto por ').replace(/ \(1 vez\)/g, '').replace(/\(\d+ veces, /g, '('); }],
  [/^\s+sin camino apuntado: /, function(l) { return l.replace(/(\d+) de (\d+) enviados/, function(x, a, b) { return _pc(+a, +b) + ' de lo mandado'; }); }],
  [/^\s+Wi-Fi Direct hoy: /, function(l) { return l.replace(/ · trabajando [\d.,]+ min en total/, '').replace(/(enviar|recibir) (\d+) \(salieron (\d+)((?:[^()]|\([^()]*\))*)\)/g, _wdLado); }],
  [/^\s+Wi-Fi Direct tiempos: /, function(l) { return l.replace(/\(\d+ veces, /g, '('); }],
  [/^\s+Wi-Fi Direct preparado al abrir el chat: /, function(l) { return l.replace(/: (\d+) ve(?:z|ces), usado (\d+), montado .*$/, function(x, n, u) { return ': se usó el ' + _pc(+u, +n); }); }],
  [/^\s+Wi-Fi Direct y el Wi-Fi normal: /, function(l) { var m = /conectado (\d+)(?: \(cambió de canal (\d+)\))? · se cayó (\d+) · no había Wi-Fi (\d+)/.exec(l), t = m ? +m[1] + +m[3] : 0; return !m ? null : t ? '  Wi-Fi Direct y el Wi-Fi normal: seguía conectado el ' + _pc(+m[1], t) + (m[2] ? ' (cambió de canal el ' + _pc(+m[2], t) + ')' : '') + ' · se cayó el ' + _pc(+m[3], t) : null; }],
  [/^\s+Wi-Fi Direct por canal /, function(l) { return l.replace(/(\d+) de (\d+)(?= ·|$)/g, function(x, a, b) { return _pc(+a, +b); }); }],
  [/^\s+Wi-Fi Direct en archivos /, function(l) { return l.replace(/ ×\d+/g, ''); }],
  [/^ {2}… y \d+ contactos? sin nada que contar/, function(l) { var v = /\(la más vieja [^)]*\)/.exec(l); return '  … los demás, sin nada que contar' + (v ? ' · acciones ocultas que esperan a quien no ha vuelto ' + v[0] : ''); }], // F-287: sin cuántos contactos
  [/^ {2}sin camino y sin señal desde /, null],
  [/^\s+⇄ /, _cuadre],
  [/^\s+acciones ocultas /, function(l) { var m = / · (pendientes .*)$/.exec(l); return m ? '     acciones ocultas: ' + m[1] : null; }],
  [/^\s+≠ /, _distinto],
  [/^Contactos \(\d+\):/, function() { return 'Contactos (con camino o con fallos):'; }],
  [/^ {2}… ?\S+ \(?.*: camino /, function(l) { return / camino none /.test(l + ' ') && !/fallos BT|reenvío en espera/.test(l) ? null : l.replace(/ · últ\. msj [^·]*(?= ·|$)/, ''); }],
  [/^Contactos quitados /, function(l) { return l.replace(/, quedan \d+/g, ''); }],
  [/^Lista de contactos al arrancar: /, function(l) { return l.replace(/\d+ contacto\(s\) en el archivo/, 'leída del archivo').replace(/recuperados \d+/, 'recuperados'); }],
  [/^Teléfono: /, function(l) { return l.replace(/(sesiones), \d+ subidos/, '$1'); }],
  [/^\s*Sobres a los relés /, _sobres],
  [/^Uso de hoy:/, function() { return 'Batería y datos de hoy:'; }]
];
// Listas de lo que la persona mandó hoy: solo salen las filas con algo mal
var LISTAS = [
  [/^Archivos de hoy /, /⚠|fallo|fallado|CAMBIÓ|pendiente|reanudaci|sin chat/],
  [/^Mensajes propios recientes /, /\[LENTO\]|failed/]
];

export function sinUso(texto) {
  var ls = String(texto || '').split('\n'), out = [], total = 0, lista = null, en = -1;
  ls.forEach(function(l) { var m = /^\s+.+?: salieron (\d+), con ✓✓ \d+/.exec(l); if (m) total += +m[1]; });
  var cierra = function() { if (lista && en === out.length - 1) out.pop(); lista = null; }; // sin filas: tampoco el título
  ls.forEach(function(l) {
    if (lista) { if (/^ {2}\S/.test(l)) { if (lista[1].test(l)) out.push(l); return; } cierra(); }
    for (var j = 0; j < LISTAS.length; j++) if (LISTAS[j][0].test(l)) { lista = LISTAS[j]; en = out.length; out.push(l); return; }
    if (/^\s+.+?: salieron \d+, con ✓✓ \d+/.test(l)) { out.push(_entrega(l, total)); return; }
    for (var i = 0; i < REGLAS.length; i++) if (REGLAS[i][0].test(l)) { var r = REGLAS[i][1] && REGLAS[i][1](l); if (r) out.push(r); return; }
    out.push(l);
  });
  cierra();
  return out.join('\n');
}
