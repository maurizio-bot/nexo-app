// F-80 (diag. 3693/3695 S23↔S24, 22-12): QUÉ difiere en un chat y POR QUÉ, dicho en el diagnóstico de cada teléfono sin contenido.
// PORQUÉ: el chat difería siempre en los mismos ~34 mensajes, la sincronía decía «le reenvío 0; me faltan 0» y no había forma de saber si
// eran marcas de borrado, algo sin salir o mensajes PERDIDOS. Con esto cada lado cuenta los suyos por motivo, tipo y día, y da su huella
// (la misma de 8 cifras que ya viaja en la comparación): cruzando los dos diagnósticos se sabe qué es cada uno.
// Solo cuenta: no reenvía, no pide, no da el chat por igual. Tampoco se le manda al otro (saber que borré algo es cosa mía).
import { syncFp } from './ble_sync.js';

var FPS_MAX = 40, DIAS_MAX = 6;
var TIPOS = { image: 'foto', video: 'vídeo', audio: 'audio', file: 'archivo', location: 'ubicación', sticker: 'sticker', contact: 'contacto' }; // i18n-ok: texto del diagnóstico
function _id(m) { return String((m && (m.msgId || m.messageId)) || ''); }
function _tipo(m) {
  var t = m.attachmentType;
  if (!t && typeof m.content === 'string' && m.content.charAt(0) === '{') { try { var o = JSON.parse(m.content); if (o && o.type === 'attachment') t = o.attachmentType || 'file'; } catch (e) {} }
  return t ? (TIPOS[t] || 'adjunto') : 'texto'; // i18n-ok: texto del diagnóstico
}
function _dia(ts) { var d = new Date(ts); return ('0' + d.getUTCDate()).slice(-2) + '-' + ('0' + (d.getUTCMonth() + 1)).slice(-2); }
function _suma(g, motivo, day, fp) {
  var e = g[motivo] || (g[motivo] = { n: 0, d: {}, f: [] });
  e.n++; e.d[day] = (e.d[day] || 0) + 1; e.f.push(fp);
}
// Lo mío que al otro le falta: por qué no le llega con esta sincronía
function _porque(m, id, o) {
  if (m.deleted) return 'eliminado para todos'; // i18n-ok: texto del diagnóstico
  if ((m.attachmentMeta && m.attachmentMeta.once) || m.onceSeen) return 'de ver una vez: no se repite'; // i18n-ok: texto del diagnóstico
  if (m.attMissing === true) return 'el archivo ya no está'; // i18n-ok: texto del diagnóstico
  if (o.salen[id]) return 'se lo reenvío ahora'; // i18n-ok: texto del diagnóstico
  if (o.enVuelo(id)) return 'en camino'; // i18n-ok: texto del diagnóstico
  if (o.reenviado(id)) return 'ya reenviado y sigue sin tenerlo: espera'; // i18n-ok: texto del diagnóstico
  return 'en espera'; // i18n-ok: texto del diagnóstico
}
/**
 * mios: { día: [{ id, fp, m }] } (m null = marca de borrado) · theirs: { día: [huella] } · raw: el chat tal cual está guardado ·
 * o: { salen: {id: 1}, enVuelo(id), reenviado(id), recibidos: [id] }. Devuelve { demas, faltan } (motivo → { n, d: {día: n}, f: [huellas] }).
 */
export function explicaDif(dayList, mios, theirs, raw, o) {
  var demas = {}, faltan = {}, aqui = null, rec = null;
  dayList.forEach(function(d) {
    var suyas = {}, mias = {};
    (theirs[d] || []).forEach(function(fp) { suyas[fp] = 1; });
    (mios[d] || []).forEach(function(x) {
      mias[x.fp] = 1;
      if (suyas[x.fp]) return;
      if (!x.m) _suma(demas, 'borrados en este teléfono', d, x.fp); // i18n-ok: texto del diagnóstico
      else if (x.m._own !== true) _suma(demas, _tipo(x.m) + ' que escribió el otro y ya no tiene', d, x.fp); // i18n-ok: texto del diagnóstico
      else _suma(demas, _tipo(x.m) + ' mío (' + x.m.status + '), ' + _porque(x.m, x.id, o), d, x.fp); // i18n-ok: texto del diagnóstico
    });
    (theirs[d] || []).forEach(function(fp) {
      if (mias[fp]) return;
      if (!aqui) {
        aqui = {}; (raw || []).forEach(function(m) { var i = _id(m); if (i) aqui[syncFp(i)] = m; });
        rec = {}; (o.recibidos || []).forEach(function(i) { rec[syncFp(i)] = 1; });
      }
      var m = aqui[fp];
      if (!m) _suma(faltan, rec[fp] ? 'lo recibí en esta sesión y no está guardado' : 'no están en este teléfono', d, fp); // i18n-ok: texto del diagnóstico
      else if (m.hidden) _suma(faltan, 'guardado aquí como oculto', d, fp); // i18n-ok: texto del diagnóstico
      else if (m._own === true) _suma(faltan, _tipo(m) + ' mío sin ✓✓ aquí (' + m.status + ')', d, fp); // i18n-ok: texto del diagnóstico
      else _suma(faltan, _tipo(m) + ' guardado aquí que no entra en la comparación', d, fp); // i18n-ok: texto del diagnóstico
    });
  });
  return { demas: demas, faltan: faltan };
}
function _lado(g) {
  var n = 0, x = Object.keys(g).sort(function(a, b) { return g[b].n - g[a].n; }).map(function(k) {
    var e = g[k], ds = Object.keys(e.d).map(Number).sort(function(a, b) { return b - a; });
    n += e.n;
    return e.n + ' ' + k + ' (' + ds.slice(0, DIAS_MAX).map(function(d) { return _dia(d * 86400000) + ' ×' + e.d[d]; }).join(', ') + (ds.length > DIAS_MAX ? ' y ' + (ds.length - DIAS_MAX) + ' día(s) más' : '') + ' UTC) [' + e.f.slice(0, FPS_MAX).join(' ') + (e.f.length > FPS_MAX ? ' …' : '') + ']'; // i18n-ok: texto del diagnóstico
  });
  return { n: n, t: x.join('; ') };
}
/** Las líneas del diagnóstico: lo que hay aquí y el otro no tiene, y al revés. */
export function textoDif(dif) {
  var a = _lado(dif.demas), b = _lado(dif.faltan), out = [];
  if (a.n) out.push('aquí ' + a.n + ' que el otro no tiene: ' + a.t); // i18n-ok: texto del diagnóstico
  if (b.n) out.push('el otro ' + b.n + ' que aquí no cuentan: ' + b.t); // i18n-ok: texto del diagnóstico
  return out;
}
