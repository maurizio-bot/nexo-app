// 3245 (dueño 18-11: «¿por qué no despertó el teléfono de Yael?»): el registro nativo del diagnóstico eran solo las últimas
// 150 líneas, y los latidos del Bluetooth (4 líneas cada 18 s) empujaban fuera justo lo que hacía falta: si llegó el toque
// (FCM), si NEXO volvió sola, cuándo empezó a escuchar internet sin la app. Ahora, de lo anterior a esas 150 líneas, se
// conservan las líneas clave (despertares, arranques, red y sobres), hasta 60.
var NAT_TAIL = 150, NAT_TAIL_LETRAS = 10000, NAT_KEY_MAX = 60, NAT_ALM_MAX = 10, NAT_CORTE_MAX = 12;
var NAT_KEY = /\[(FCM|VUELVE|AUTO_START|FILE_IO|AVISO)\]|\[CC\]|\[LIFECYCLE\] load|Internet sin la app|escuchando \d+ contacto|sobre de |Red por defecto|No se pudo|\[WARN\]\[NET\]/;
// S6 cond. 4: solo las líneas desde `corte` (epoch ms). La línea nativa empieza con «MM-dd HH:mm:ss» en hora local y sin año: se toma
// el año de hoy (o el anterior si quedaría en el futuro). Una línea sin hora sigue a la de antes; antes de la primera con hora, fuera.
export function nativeDesde(log, corte, ahora) {
  if (!log || !corte) return log || '';
  var now = ahora || Date.now(), y = new Date(now).getFullYear(), dentro = false, RE = /^(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})/, m;
  return String(log).split('\n').filter(function(l) {
    if ((m = RE.exec(l))) {
      var t = new Date(y, +m[1] - 1, +m[2], +m[3], +m[4], +m[5]).getTime(); if (t > now + 86400000) t = new Date(y - 1, +m[1] - 1, +m[2], +m[3], +m[4], +m[5]).getTime();
      dentro = t >= corte - 1000;
    }
    return dentro;
  }).join('\n');
}
// SEG-A (sombra): cuánto habría negado la lista de nombres, por tipo. Siempre sale: con 0 lo dice, y si el nativo no lo cuenta, «sin dato»
// (que no se confunda con 0). Solo pasan los tipos conocidos, nunca un nombre de archivo.
var ALM_TIPOS = ['lista_negra', 'nativo', 'fuera_tabla', 'enlace', 'fuera_dir', 'sin_comprobar'];
export function almacenDiagText(txt) {
  var v = {}, s = typeof txt === 'string' ? txt : '';
  s.split(' ').forEach(function(p) { var m = /^([a-z_]+)=([0-9]{1,15})$/.exec(p); if (m) v[m[1]] = Number(m[2]); });
  var tipos = ALM_TIPOS.filter(function(k) { return k in v; });
  if (!v.desde || !tipos.length) return 'Almacén en sombra: sin dato\n'; // i18n-ok: diagnóstico
  return 'Almacén en sombra, se negarían desde ' + new Date(v.desde).toISOString().slice(0, 10) + ': ' + tipos.map(function(k) { return k + '=' + v[k]; }).join(' ') + '\n'; // i18n-ok: diagnóstico
}
export function nativeDiagText(log) {
  if (!log) return '';
  var lines = String(log).split('\n');
  // 02-12 (diag. Motorola: un teléfono sin identificar entra y sale cada 36 s; sus ~4 líneas por minuto llenaban el registro):
  // se cuentan por dirección y se quitan sus líneas (y el «Reanudando advertising» que las acompaña); arriba queda el resumen.
  var flap = {}, FL = /Teléfono sin identificar …([0-9a-f]{4}) entra y sale/, m;
  lines.forEach(function(l) { if ((m = FL.exec(l))) { var f = flap[m[1]] || (flap[m[1]] = { n: 0, a: l.substring(0, 14), z: '' }); f.n++; f.z = l.substring(0, 14); } });
  var tails = Object.keys(flap), head = '';
  if (tails.length) {
    var CN = new RegExp('GATT_SERVER\\] Connection [0-9a-f]{8}(' + tails.join('|') + ') status=\\d+ newState=');
    var n0 = lines.length;
    lines = lines.filter(function(l) { return !FL.test(l) && !CN.test(l) && !/Reanudando advertising tras desconexion/.test(l); });
    head = 'Teléfonos sin identificar que entran y salen (frenados 5 min cada vez): ' + tails.map(function(k) { return '…' + k + ' ×' + flap[k].n + ' frenos (' + flap[k].a.trim() + ' → ' + flap[k].z.trim() + ')'; }).join('; ') + ' · ' + (n0 - lines.length) + ' líneas quitadas\n'; // i18n-ok: diagnóstico
  }
  // Dueño 26-12: el diagnóstico no crece. 150 líneas o NAT_TAIL_LETRAS, lo que se llene antes (el latido Bluetooth ya va en una con la cuenta)
  var desde = desdeCola(lines, NAT_TAIL, NAT_TAIL_LETRAS);
  var tail = lines.slice(desde);
  var antes = lines.slice(0, desde), clave = antes.filter(function(l) { return NAT_KEY.test(l); }).slice(-NAT_KEY_MAX);
  // SEG-A: las [ALMACEN] se conservan con su propio tope, sin quitarle sitio a las demás
  var alm = antes.filter(function(l) { return /\[ALMACEN\]/.test(l); }).slice(-NAT_ALM_MAX);
  // F-248 (S24 28-12: cuatro enlaces caídos con la app detrás y ni una línea que dijera por qué): los últimos cortes Bluetooth con su motivo
  var cortes = antes.filter(function(l) { return /\[LINK\] Enlace |\[GATT_(CLIENT_CB|SERVER)\].* newState=0/.test(l); }).slice(-NAT_CORTE_MAX);
  // F-165 (2-01): los pasos de la búsqueda quedaban fuera, tapados por el Bluetooth
  var busca = antes.filter(function(l) { return /\] búsquedas/.test(l); }).slice(-30); // i18n-ok: diagnóstico
  var old = antes.filter(function(l) { return busca.indexOf(l) >= 0 || clave.indexOf(l) >= 0 || alm.indexOf(l) >= 0 || cortes.indexOf(l) >= 0; });
  return '\n===== REGISTRO NATIVO (segundo plano / app cerrada) =====\n' +
    head +
    (old.length ? '--- antes: solo despertares, arranques, red, mensajes y cortes Bluetooth ---\n' + old.join('\n') + '\n--- últimas líneas ---\n' : '') + // i18n-ok: diagnóstico
    tail.join('\n') + '\n';
}

/** Desde qué línea va la cola: las últimas `max` líneas o `tope` letras, lo que se llene antes. La última entra siempre */
export function desdeCola(lines, max, tope) {
  var desde = lines.length, letras = 0;
  while (desde > 0 && lines.length - desde < max && (desde === lines.length || letras + lines[desde - 1].length < tope)) letras += lines[--desde].length + 1;
  return desde;
}
