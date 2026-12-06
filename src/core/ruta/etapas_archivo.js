// M1 del paquete multimedia (TABLERO privado §3b, 06-12): TIEMPOS POR ETAPA de los envíos de archivos. PURO (reloj inyectable).
// PORQUÉ: el dueño ve envíos largos que «se congelan a cierto %» y es un fallo de TRANSPORTE; el cuadre solo decía «A MEDIAS 60 %»
// sin decir por qué. Aquí cada archivo deja líneas fijas del diagnóstico v2 (`diag_v2.js`, tipo ARCH):
//   ev=ini   empieza (camino, tamaño)            ev=pct   cada 10 % confirmado (con el camino de ese momento)
//   ev=para  se paró y POR QUÉ (una vez por causa) ev=sigue vuelve a avanzar tras una parada (por qué camino, desde qué %)
//   ev=camb  cambia de camino a mitad (de→a)     ev=fin   confirmado entero (duración)      ev=falla  quedó fallado
// y `resumen()` da al cuadre «se quedó en X % por …». Sin causa conocida y sin avanzar SIN_AVANCE_MS → causa «sin_avance».
import { linea, ctc } from './diag_v2.js';

// Causas (nombre corto en la línea → texto del cuadre)
export var CAUSAS = {
  caida: 'camino caído',
  calla: 'el otro no confirma',
  dormido: 'la app del otro duerme',
  sin_pedidos: 'el otro no pide trozos',
  memoria: 'sin memoria',
  reintentos: 'se agotaron los reintentos',
  cede: 'cedió el paso (queda pendiente)',
  puente: 'el puente no confirma',
  camino_no: 'el camino dice que no',
  wd_fallo: 'Wi-Fi Direct falló',
  sin_avance: 'sin avanzar'
};
export var SIN_AVANCE_MS = 60000;
var MAX = 30;
var _m = new Map();
var _log = function(l) { try { console.log(l); } catch (e) {} };

/** Solo pruebas: empezar de cero y/o capturar las líneas. */
export function reiniciar(logFn) { _m.clear(); if (logFn) _log = logFn; }

// Camino de un deviceId de ChatStream (mismo criterio que chat_stream: «net:», «lan:», puente con meta.dst, si no Bluetooth)
export function camDe(deviceId, meta) {
  var d = String(deviceId || '');
  if (meta && meta.dst) return 'JUMP';
  if (d.indexOf('net:') === 0) return 'NET';
  if (d.indexOf('lan:') === 0) return 'WL';
  return d ? 'BT' : '-';
}

function _seg(ms) { return Math.round(ms / 1000) + 's'; }
function _tam(bytes) { if (!(bytes > 0)) return ''; return bytes >= 1048576 ? Math.round(bytes / 104857.6) / 10 + 'MB' : Math.round(bytes / 1024) + 'KB'; }
function _emit(r, ev, campos, now) {
  var c = { ctc: r.nx ? ctc(r.nx) : '', cam: r.cam, id: String(r.id).slice(-8), ev: ev };
  Object.keys(campos || {}).forEach(function(k) { c[k] = campos[k]; });
  var l = linea('ARCH', c, now); _log(l); return l;
}
function _get(id, now, crear) {
  var r = _m.get(id);
  if (r || !crear) return r || null;
  r = { id: id, nx: '', cam: '-', t0: now, tAv: now, pct: 0, p10: 0, causa: '', tPara: 0, pctPara: 0, paradas: [], cambios: 0, fin: 0 };
  _m.set(id, r);
  if (_m.size > MAX) _m.delete(_m.keys().next().value);
  return r;
}

/** Empieza (o vuelve a empezar) un envío. o: { nx, cam, bytes }. Devuelve las líneas emitidas. */
export function ini(id, o, now) {
  now = typeof now === 'number' ? now : Date.now(); o = o || {};
  var r = _m.get(id), out = [];
  if (r && !r.fin) { // ya en curso: un reinicio por otro camino es un cambio, no otro archivo
    if (o.nx) r.nx = o.nx;
    if (o.cam && o.cam !== r.cam) out = out.concat(_camb(r, o.cam, now));
    return out;
  }
  if (r && r.fin) _m.delete(id);
  r = _get(id, now, true);
  r.nx = o.nx || ''; r.cam = o.cam || '-';
  out.push(_emit(r, 'ini', { tam: _tam(o.bytes) }, now));
  return out;
}
function _camb(r, cam, now) {
  var de = r.cam; r.cam = cam; r.cambios++;
  return [_emit(r, 'camb', { de: de, pct: r.pct, t: _seg(now - r.t0) }, now)];
}

/** Progreso de un envío (el evento nexo:ble:fileProgress de salida): status, pct y, si se sabe, cam y nx. */
export function progreso(id, d, now) {
  now = typeof now === 'number' ? now : Date.now(); d = d || {};
  var st = d.status, out = [];
  var r = _get(id, now, st === 'sending');
  if (!r) return out;
  if (d.nx && !r.nx) r.nx = d.nx;
  if (r.fin) return out;
  if (r.cam === '-' && d.cam) r.cam = d.cam;
  else if (d.cam && d.cam !== r.cam) out = out.concat(_camb(r, d.cam, now));
  var pct = typeof d.pct === 'number' ? Math.max(0, Math.min(100, Math.floor(d.pct))) : null;
  if (st === 'sending' && pct !== null && pct > r.pct) {
    r.pct = pct; r.tAv = now;
    if (r.causa) { // vuelve a avanzar tras una parada
      out.push(_emit(r, 'sigue', { desde: r.pctPara, causa: r.causa, parado: _seg(now - r.tPara) }, now));
      r.causa = '';
    }
    var b = Math.floor(pct / 10) * 10;
    if (b > r.p10 && b < 100) { r.p10 = b; out.push(_emit(r, 'pct', { pct: b, t: _seg(now - r.t0) }, now)); }
  } else if (st === 'delivered' || st === 'read' || st === 'sent') {
    r.fin = now; r.pct = 100;
    out.push(_emit(r, 'fin', { dur: _seg(now - r.t0), paradas: r.paradas.length || '', cambios: r.cambios || '', buzon: st === 'sent' ? 1 : '' }, now));
  } else if (st === 'failed' || st === 'cancelled') {
    out.push(_emit(r, 'falla', { pct: r.pct, causa: r.causa || st }, now));
  }
  return out;
}

/** Se paró y se sabe por qué (ChatStream, Wi-Fi Direct…). Una línea por causa nueva; la misma causa repetida no vuelve a salir. */
export function para(id, causa, now, extra) {
  now = typeof now === 'number' ? now : Date.now();
  var r = _get(id, now, false);
  if (!r || r.fin || !causa || r.causa === causa) return [];
  r.causa = causa; r.tPara = now; r.pctPara = r.pct;
  r.paradas.push({ t: now, pct: r.pct, causa: causa });
  if (r.paradas.length > 8) r.paradas.shift();
  var c = { pct: r.pct, causa: causa, quieto: _seg(now - r.tAv) };
  Object.keys(extra || {}).forEach(function(k) { c[k] = extra[k]; });
  return [_emit(r, 'para', c, now)];
}

/** Repaso: lo que lleva SIN_AVANCE_MS sin avanzar y sin causa conocida queda como «sin_avance». */
export function revisar(now) {
  now = typeof now === 'number' ? now : Date.now();
  var out = [];
  _m.forEach(function(r) { if (!r.fin && !r.causa && now - r.tAv >= SIN_AVANCE_MS) out = out.concat(para(r.id, 'sin_avance', now)); });
  return out;
}

/** Para el cuadre: { pct, cam, causa, texto } de un envío (null si no se siguió). texto = «se quedó en X % por …» o lo último que pasó. */
export function resumen(id, now) {
  now = typeof now === 'number' ? now : Date.now();
  var r = _m.get(id);
  if (!r) return null;
  if (!r.fin && !r.causa && now - r.tAv >= SIN_AVANCE_MS) para(id, 'sin_avance', now);
  var t = '';
  if (!r.fin && r.causa) t = 'se quedó en ' + r.pct + ' % por ' + (CAUSAS[r.causa] || r.causa) + ' (' + r.cam + ')'; // i18n-ok: texto del diagnóstico
  else if (r.paradas.length) { var u = r.paradas[r.paradas.length - 1]; t = 'se paró en ' + u.pct + ' % por ' + (CAUSAS[u.causa] || u.causa) + (r.fin ? '; terminó por ' + r.cam : '; siguió por ' + r.cam); } // i18n-ok: texto del diagnóstico
  return { pct: r.pct, cam: r.cam, causa: r.causa, texto: t };
}
