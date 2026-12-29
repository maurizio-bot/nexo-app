// F-259 (Vivo y S24 pegados, 28-12 02:56): por qué cayó el Bluetooth con un contacto, para la línea ENL- del diagnóstico. Quien corta por su
// prueba de vida lo sabe por el nativo (_linkLostNote); el otro solo ve que cayó: el nativo le dice hace cuánto oía, hace cuánto salió lo último
// suyo y desde cuándo debía una respuesta (EnlaceHabla.kt). Solo informa: no decide nada.
import { motivoBt } from '../core/ruta/diag_v2.js'; // F-252: el código de Android, en palabras
var VALE_MS = 15000;

/** El nativo avisa de que cayó un enlace (onDeviceDisconnected). Lo de «vista» lo dice la propia app: no trae motivo. */
export function apuntaCorte(bi, nx, data, now) {
  if (!/^nx[0-9a-z]{8}$/.test(nx) || !data) return;
  var h = {}, hay = false, vista = data.reason === 'vista';
  [['oido', 'oidoS'], ['salio', 'salioS'], ['debe', 'debeS']].forEach(function(k) { if (typeof data[k[1]] === 'number') { h[k[0]] = data[k[1]] + 's'; hay = true; } });
  var mot = vista ? '' : motivoBt(data), flojo = !mot || /^sin_código/.test(mot); // «sin código» no tapa un motivo de verdad
  if (!mot && !hay) return;
  var m = bi._bleCorte || (bi._bleCorte = new Map());
  // los dos papeles de un enlace avisan por separado: el segundo no borra lo que dijo el primero
  var antes = m.get(nx), t = now || Date.now(); if (antes && t - antes.t >= VALE_MS) antes = null;
  m.delete(nx); m.set(nx, { t: t, mot: flojo && antes && antes.mot ? antes.mot : mot, habla: hay ? h : antes ? antes.habla : null });
  if (m.size > 100) m.delete(m.keys().next().value);
}

/** { mot, habla } de la caída de ahora mismo, o null. El motivo del nativo que decidió el corte manda sobre el de la radio. */
export function corteDe(bi, nx, now) {
  now = now || Date.now();
  var fresco = function(e) { return e && Math.abs(now - e.t) < VALE_MS ? e : null; };
  var n = fresco(bi._linkLostNote && bi._linkLostNote.get(nx)), c = fresco(bi._bleCorte && bi._bleCorte.get(nx));
  return n || c ? { mot: (n && n.why) || (c && c.mot) || '', habla: c && c.habla } : null;
}

/** Lo mismo para la línea de la caída: la ENL- solo sale si alguien pregunta por la ruta mientras dura, y una de 8 s se quedó sin motivo. */
export function hablaTxt(data) {
  var r = [['oidoS', 'oído hace'], ['salioS', 'lo último mío hace'], ['debeS', 'debía respuesta hace']].filter(function(k) { return typeof data[k[0]] === 'number'; }).map(function(k) { return k[1] + ' ' + data[k[0]] + ' s'; });
  return r.length ? ' · ' + r.join(', ') : ''; // i18n-ok: registro
}
