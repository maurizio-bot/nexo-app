// F-208 (dueño 26-12: «si el otro teléfono ya despertó y llegó el texto, debe llegar también lo demás»): el archivo ya está en los relés y su aviso
// (puntero, unos KB) se perdió. Con el ✓✓ de uno más nuevo, o al ver al otro en línea, sale OTRA VEZ SOLO EL AVISO, sin subir el archivo:
//   · una vez por archivo y por despertar del otro (despertó = volvió a verse en línea por internet, ble_links._netUp), aunque haya varios ✓✓;
//   · no antes de AVISO_MIN_MS de la última vez que salió (puede venir en camino), y AVISO_MAX veces en total: de ahí en adelante, lo de siempre
//     (ble_ack_files._blobOtraVez, que si hace falta lo sube otra vez, una vez al día).
// En un grupo el aviso va dentro de la copia de cada miembro (gm…): sale esa copia. Pruebas: archivosinaviso.js, archivoenlinea.js, archivogrupo.js
import { _normId } from './ble_helpers.js';
export var AVISO_MIN_MS = 20000, AVISO_MAX = 3;
var CHECA_MS = 10 * 60000, GRUPO_RE = /payload\\*":\\*"ptr\\*"/;

function _mapa(o, n) { return o[n] || (o[n] = new Map()); }
/** El otro volvió a verse en línea: desde aquí cuenta otro despertar. */
export function desperto(bi, nx) { var m = _mapa(bi, '_despertares'), k = _normId(nx); m.set(k, (m.get(k) || 0) + 1); }
function _nuevo(ack, id, k) { return _mapa(ack, '_avisoEn').get(k + '|' + id) !== (_mapa(ack.ble, '_despertares').get(k) || 0); }
export function avisoUsado(ack, id, k) {
  var m = _mapa(ack, '_avisoEn'); m.set(k + '|' + id, _mapa(ack.ble, '_despertares').get(k) || 0);
  if (m.size > 500) m.delete(m.keys().next().value);
}
/** ¿Queda algún archivo cuyo aviso salió para él y que no ha dicho que ya lo bajó? (barato: sin leer el chat) */
export function hayAvisos(ack, nx) {
  var k = _normId(nx), hay = false;
  ack._blobRecord(''); // carga el registro
  ack._blobOut.forEach(function(r) { if (r && r.to && r.to[k] && r.to[k] !== 'delivered' && r.expires > Date.now()) hay = true; });
  return hay;
}
/** La copia de un miembro de un mensaje de grupo que lleva un aviso, y este despertar aún no se gastó. */
export function avisoDeGrupo(ack, id, k, m) { return m.hidden === true && GRUPO_RE.test(String(m.content || '')) && _nuevo(ack, id, k); }
/** ¿Toca repetir el aviso de este archivo mío 1 a 1? */
export function avisoToca(ack, id, k) {
  var bi = ack.ble, net = bi && bi.net, rec = typeof ack._blobRecord === 'function' ? ack._blobRecord(id) : null, now = Date.now();
  if (!net || !rec || !rec.ptr || rec.group || !rec.to || !rec.to[k] || rec.to[k] === 'delivered' || (rec.av || 0) >= AVISO_MAX) return false;
  if ((ack._blobOutRunning && ack._blobOutRunning.has(id)) || !_nuevo(ack, id, k)) return false;
  if ((bi.lan && typeof bi.lan.canReach === 'function' && bi.lan.canReach(k)) || (typeof bi._bleReadyFor === 'function' && bi._bleReadyFor(k))) return false; // va directo
  var hace = now - ((rec.avAt && rec.avAt[k]) || (rec.at && rec.at[k]) || 0);
  if (hace >= 0 && hace < AVISO_MIN_MS) return false;
  // el calendario ya lo repitió al verlo con la app abierta (net_cal.calContactoApp): este despertar ya está servido
  var cal = typeof net.calDe === 'function' ? net.calDe(k, id) : null;
  if (cal && cal.reenvioApp && now - cal.guardadoAt < AVISO_MIN_MS) { avisoUsado(ack, id, k); return false; }
  return true;
}
/** Manda otra vez solo el aviso. true = salió; false = no salió; null = los relés ya no tienen el archivo: que siga el camino de siempre. */
export function avisoManda(ack, id, k, m) {
  var rec = ack._blobRecord(id), at = (rec.at && rec.at[k]) || 0;
  avisoUsado(ack, id, k);
  return Promise.resolve(Date.now() - at < CHECA_MS ? true : ack._blobSigue(rec)).then(function(sigue) {
    if (!sigue) return null;
    var meta = Object.assign({}, m.attachmentMeta || {}, { type: m.attachmentType });
    delete meta.thumbOnly; delete meta.fullRef; delete meta.lazyRef;
    console.log('[BLOB] ' + id + ': ' + k + ' ya está recibiendo y no lo tiene: le repito solo el aviso'); // i18n-ok: registro
    return ack._sendBlobPointer(k, id, rec, meta).then(function() {
      // la hora del primer aviso no cambia: a los 10 min el camino de siempre comprueba si los relés aún lo tienen
      rec.av = (rec.av || 0) + 1; rec.avAt = rec.avAt || {}; rec.avAt[k] = Date.now(); rec.at = rec.at || {}; rec.at[k] = at;
      ack._blobGuarda();
      var net = ack.ble.net, cal = net && typeof net.calDe === 'function' ? net.calDe(k, id) : null;
      if (cal) cal.reenvioApp = true; // su saludo no lo repite además (una vez por despertar)
      return true;
    }, function() { _mapa(ack, '_avisoEn').delete(k + '|' + id); return false; });
  });
}
