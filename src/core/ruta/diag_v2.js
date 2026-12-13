// Diagnóstico v2 (docs/DIAGNOSTICO.md §2.1, 06-12: «se construye junto con el mando único»): UNA línea por evento, campos fijos y cortos,
// sin texto libre: `HH:MM:SS.mmm TIPO ctc=…xxxx cam=BT|WL|WD|NET|JUMP|GW <campos> causa=…` (hora de México, contacto con los 4 últimos
// del NEXO ID). PURO. PORQUÉ: el diagnóstico es solo para Claude; con líneas cortas y fijas cabe más tiempo y el analizador las cruza
// sin leer prosa. El primer evento que sale de aquí es `CAMB` (cambio de camino), desde el ÚNICO sitio que decide (elegir()).

// Hora de México (Ciudad de México, UTC−6 todo el año desde 2022: sin horario de verano)
export function horaMx(ms) {
  var d = new Date((typeof ms === 'number' ? ms : Date.now()) - 6 * 3600000);
  var p = function(n, w) { n = String(n); while (n.length < (w || 2)) n = '0' + n; return n; };
  return p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()) + ':' + p(d.getUTCSeconds()) + '.' + p(d.getUTCMilliseconds(), 3);
}
// carril de elegir() → nombre corto del camino en la línea
var CAM = { lan: 'WL', ble: 'BT', net: 'NET', gw: 'GW', wd: 'WD', jump: 'JUMP', buzon: 'NET', PAUSADO: '-' };
export function cam(carril, gw) { if (carril === 'net' && gw) return 'GW'; return CAM[carril] || String(carril || '-'); }
export function ctc(nx) { nx = String(nx || ''); return '…' + nx.slice(-4); }
// campos: objeto en el orden en que se quiere ver; los vacíos no salen
export function linea(tipo, campos, ms) {
  var out = [horaMx(ms), tipo];
  Object.keys(campos || {}).forEach(function(k) { var v = campos[k]; if (v === undefined || v === null || v === '') return; out.push(k + '=' + String(v).replace(/\s+/g, '_')); });
  return out.join(' ');
}
// Causa de un cambio de camino (B.2.4, nombre corto): por qué la decisión de ahora no es la de antes
//   motivo = el de elegir(); antes = carril anterior; listos = los caminos directos listos ahora
export function causaCambio(motivo, antes, listos) {
  var m = String(motivo || '');
  if (/^todos MALO/.test(m)) return 'todos_malos';
  if (/MALO/.test(m)) return 'calidad';
  var e = /^ble (\w+): cambia/.exec(m);
  if (e) return 'error:' + e[1];
  if (antes && antes !== 'PAUSADO' && (listos || []).indexOf(antes) < 0) return 'caida';
  if (antes === 'PAUSADO') return 'listo';
  return 'mejor';
}

// ENL+ / ENL- (DIAGNOSTICO.md §2.2, D1b resto 13-12): un camino directo con un contacto que SUBE o BAJA, visto desde los mismos hechos
// que usa elegir() (ble/lan/net/gw de _rutaHechos). PURO. antes: { ble: desdeMs|0, … } de la vuelta anterior (undefined = primera vez:
// se anota sin línea, como CAMB). La bajada lleva cuánto estuvo arriba (dur en s). Devuelve { estado, lineas }.
var ENL_CAM = ['ble', 'lan', 'net', 'gw'];
export function cambiosEnlace(nx, antes, h, ms) {
  ms = typeof ms === 'number' ? ms : Date.now();
  var estado = {}, lineas = [], primera = !antes; antes = antes || {};
  ENL_CAM.forEach(function(c) {
    var up = !!(h && h[c]);
    if (up) estado[c] = antes[c] || ms;
    if (primera) return;
    if (up && !antes[c]) lineas.push(linea('ENL+', { ctc: ctc(nx), cam: cam(c) }, ms));
    else if (!up && antes[c]) lineas.push(linea('ENL-', { ctc: ctc(nx), cam: cam(c), dur: Math.round((ms - antes[c]) / 1000) + 's' }, ms));
  });
  return { estado: estado, lineas: lineas };
}

// MSG (DIAGNOSTICO.md §2.2, D1 resto 13-12): un texto propio CONFIRMADO por el contacto: id corto, camino de verdad (del dispositivo
// por el que salió: lan:/net:/wd: o Bluetooth), reintentos y ms desde que se encoló hasta la confirmación. PURO.
// (revisora 13-12) gw: → GW (puente); solo un MAC es Bluetooth; cualquier otro prefijo → '?' (nunca un BT falso)
export function camDeDispositivo(dev) {
  var d = String(dev || '').toLowerCase();
  if (/^lan:?nx/.test(d)) return 'WL'; if (/^net:?nx/.test(d)) return 'NET'; if (/^wd:?nx/.test(d)) return 'WD'; if (/^gw:/.test(d)) return 'GW';
  return /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/.test(d) ? 'BT' : '?';
}
export function msgEntregado(nx, id, dev, ms, n, now) {
  return linea('MSG', { ctc: ctc(nx), cam: camDeDispositivo(dev), id: String(id || '').slice(-8), n: n || 0, ok: 1, ms: Math.max(0, Math.round(ms || 0)) }, now);
}
