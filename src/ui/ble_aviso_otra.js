// F-208 (dueño 26-12: «si el otro teléfono ya despertó y llegó el texto, debe llegar también lo demás»): el archivo ya está en los relés y su aviso
// (puntero, unos KB) se perdió. Con el ✓✓ de uno más nuevo, o al ver al otro en línea, sale OTRA VEZ SOLO EL AVISO, sin subir el archivo:
// Todo lo decide avisoDecide, para 1 a 1 y para la copia de cada miembro de un grupo:
//   · 'aviso'  = que salga: una vez por despertar del otro (despertó = volvió a verse en línea por internet, ble_links._netUp), no antes de
//     AVISO_MIN_MS del anterior (puede venir en camino) y AVISO_MAX veces en total;
//   · 'espera' = salió hace poco (AVISO_FRESCO_MS) o está saliendo: ni aviso ni archivo;
//   · 'mira'   = ese aviso acaba de repetirlo el calendario y el primero ya es viejo: no sale otro, pero si los relés ya no tienen el archivo, se sube;
//   · 'otro'   = no toca aquí: lo de siempre (F-21, _blobOtraVez, que si hace falta lo sube otra vez, una vez al día).
// En un grupo el aviso va dentro de la copia de cada miembro (gm…): sale esa copia. Pruebas: archivosinaviso, archivoenlinea, archivogrupo, archivounaviso
import { _normId } from './ble_helpers.js';
export var AVISO_MIN_MS = 20000, AVISO_MAX = 3, AVISO_FRESCO_MS = 10 * 60000;
var GRUPO_RE = /payload\\*":\\*"ptr\\*"/;

function _mapa(o, n) { return o[n] || (o[n] = new Map()); }
/** El otro volvió a verse en línea: desde aquí cuenta otro despertar. */
export function desperto(bi, nx) { var m = _mapa(bi, '_despertares'), k = _normId(nx); m.set(k, (m.get(k) || 0) + 1); }
/** El aviso sale AHORA: se apunta antes de mandarlo, para que nada más lo repita mientras. Devuelve cómo deshacerlo si no salió. */
export function avisoApunta(ack, id, k) {
  var rec = ack._blobRecord(_base(id)), m = _mapa(ack, '_avisoEn'), kk = k + '|' + id, enA = m.get(kk);
  m.set(kk, _mapa(ack.ble, '_despertares').get(k) || 0); if (m.size > 500) m.delete(m.keys().next().value);
  if (!rec) return function() {};
  var av = rec.avN = rec.avN || {}, at = rec.avAt = rec.avAt || {}, n0 = av[k] || 0, at0 = at[k];
  av[k] = n0 + 1; at[k] = Date.now(); ack._blobGuarda();
  var cal = _cal(ack, id, k), c0 = cal && cal.reenvioApp; avisoServido(ack, id, k);
  return function() { if (cal) cal.reenvioApp = c0; av[k] = n0; if (at0) at[k] = at0; else delete at[k]; if (enA === undefined) m.delete(kk); else m.set(kk, enA); ack._blobGuarda(); };
}
/** Su saludo no lo repite además (una vez por despertar). Al salir se apunta otra vez: el envío pudo abrir otro registro en el calendario. */
export function avisoServido(ack, id, k) { var cal = _cal(ack, id, k); if (cal) cal.reenvioApp = true; }
function _base(id) { return /^gm\d/.test(String(id)) ? String(id).split('_')[0] : id; } // gm…_miembro → gm…: el archivo del grupo se apunta una vez
function _cal(ack, id, k) { var net = ack.ble && ack.ble.net; return net && typeof net.calDe === 'function' ? net.calDe(k, id) : null; }
/** ¿Queda algún archivo cuyo aviso salió para él y que no ha dicho que ya lo bajó? (barato: sin leer el chat) */
export function hayAvisos(ack, nx) {
  var k = _normId(nx), hay = false;
  ack._blobRecord(''); // carga el registro
  ack._blobOut.forEach(function(r) { if (r && r.to && r.to[k] && r.to[k] !== 'delivered' && r.expires > Date.now()) hay = true; });
  return hay;
}
/** ¿Es la copia de un miembro de un mensaje de grupo que lleva un aviso de archivo? */
export function esAvisoGrupo(m) { return m.hidden === true && GRUPO_RE.test(String(m.content || '')); }
export function avisoDecide(ack, id, k) {
  var bi = ack.ble, net = bi && bi.net, rec = typeof ack._blobRecord === 'function' ? ack._blobRecord(_base(id)) : null, now = Date.now();
  if (!net || !rec || !rec.ptr || !rec.to || !rec.to[k] || rec.to[k] === 'delivered') return 'otro';
  if ((bi.lan && typeof bi.lan.canReach === 'function' && bi.lan.canReach(k)) || (typeof bi._bleReadyFor === 'function' && bi._bleReadyFor(k))) return 'otro'; // va directo
  var hace = now - Math.max((rec.avAt && rec.avAt[k]) || 0, (rec.at && rec.at[k]) || 0), cal = _cal(ack, id, k);
  if (hace >= 0 && hace < AVISO_MIN_MS) return 'espera';
  // el calendario ya lo repitió al verlo con la app abierta (net_cal.calContactoApp), o lo está repitiendo: este despertar ya está servido
  if (cal && cal.reenvioApp && now - Math.max(cal.guardadoAt || 0, cal.estado === 'GUARDADO' ? 0 : cal.proximoAt || 0) < AVISO_MIN_MS) {
    _gasta(ack, id, k); return hace < AVISO_FRESCO_MS || _base(id) !== id ? 'espera' : 'mira'; // la copia de un grupo nunca sube el archivo
  }
  if (((rec.avN && rec.avN[k]) || 0) < AVISO_MAX && _mapa(ack, '_avisoEn').get(k + '|' + id) !== (_mapa(bi, '_despertares').get(k) || 0)) return 'aviso';
  return hace >= 0 && hace < AVISO_FRESCO_MS ? 'espera' : 'otro';
}
/** 1 a 1: pregunta a los relés y, si aún lo tienen, manda otra vez solo el aviso (con soloMira, ni eso). true = salió; false = no salió; null = ya no lo
 *  tienen: que se suba otra vez. */
export function avisoManda(ack, id, k, m, soloMira) {
  if (soloMira) return ack._blobSigue(ack._blobRecord(id)).then(function(sigue) { return sigue ? false : null; });
  var rec = ack._blobRecord(id), at = (rec.at && rec.at[k]) || 0, deshace = avisoApunta(ack, id, k);
  return Promise.resolve(Date.now() - at < AVISO_FRESCO_MS ? true : ack._blobSigue(rec)).then(function(sigue) {
    if (!sigue) { deshace(); _gasta(ack, id, k); return null; }
    var meta = Object.assign({}, m.attachmentMeta || {}, { type: m.attachmentType });
    delete meta.thumbOnly; delete meta.fullRef; delete meta.lazyRef;
    console.log('[BLOB] ' + id + ': ' + k + ' ya está recibiendo y no lo tiene: le repito solo el aviso'); // i18n-ok: registro
    return ack._sendBlobPointer(k, id, rec, meta).then(function() {
      rec.at = rec.at || {}; rec.at[k] = at; ack._blobGuarda(); avisoServido(ack, id, k); // la hora del primer aviso no cambia: a los 10 min se comprueba si los relés aún lo tienen
      return true;
    }, function() { deshace(); return false; });
  });
}
/** En este despertar ya no hay aviso que repetir. */
function _gasta(ack, id, k) { _mapa(ack, '_avisoEn').set(k + '|' + id, _mapa(ack.ble, '_despertares').get(k) || 0); }
