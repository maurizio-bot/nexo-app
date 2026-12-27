// F-11a (dueño 21-12, diag 3566: 5 audios del 25-11 entraron al final del chat): un mensaje que el emisor tuvo en cola llega tarde.
// Su hora de escritura va en el msgId (msg<13 cifras>…, msg_<13>…, gm<13>…), que entra en el AAD del cifrado E2E (el relé no la cambia).
// Devuelve esa hora si es anterior a la llegada (rxTs) en más de LATE_MS; si no (a tiempo, futura o sin hora en el id), 0.
export var LATE_MS = 10 * 60 * 1000;
var ID_TS_RE = /^(?:msg_?|gm)(\d{13})/;
export function lateTs(msgId, rxTs) {
  var m = ID_TS_RE.exec(String(msgId || '')), w = m ? Number(m[1]) : 0, rx = Number(rxTs) || Date.now();
  return (w > 0 && rx - w > LATE_MS) ? w : 0;
}

// F-201 (dueño 26-12: «Llegó tarde» en mensajes que el teléfono recibió al momento con la app detrás y se abrió media hora después): la hora de
// llegada es la del teléfono (ev._rx, NetForApp.conHora), no la de abrir la app. 0 si no la trae (nativo de antes) o no puede ser.
export function rxTelefono(tn, now) { var t = Number(tn && tn.rx) || 0, n = Number(now) || Date.now(); return t > 0 && t <= n && n - t < 30 * 24 * 3600000 ? t : 0; }

// F-11c (dueño 21-12) y F-80b (dueño 23-12, regla 6): lo mío sin entregar se reintenta solo 3 DÍAS desde que se escribió (la hora del msgId); un
// ARCHIVO 1 a 1, 24 h. Después se queda con la ✕ («No entregado» + «Intentar ya») y lo decide el usuario: «Intentar ya» guarda manualAt y le da
// otro plazo igual. La copia de un mensaje de grupo para un miembro (gm…) sigue SIN plazo: la burbuja del grupo
// queda en ✓ en cuanto le llega a uno, y al que falta se le perdería sin que nadie lo viera.
export var VENCE_MS = 3 * 24 * 3600 * 1000, VENCE_ARCHIVO_MS = 24 * 3600 * 1000;
var DIA_MS = 24 * 3600 * 1000;
var OWN_TS_RE = /^msg_?(\d{13})/;
export var OCULTO_TOPE_MS = VENCE_MS; // F-22: edad a la que lo oculto deja de reenviarse solo; 3 días como un texto (dueño 25-12: «a 30 días no quiero nada»)
var PENDIENTE = { pending: 1, failed: 1, sending: 1, queued: 1 }, _topeDicho = new Set();
function _idDe(m) { return String(m.msgId || m.messageId || m.id || ''); }
export function esArchivo(m) {
  if (!m) return false;
  if (m.attachmentType || m.attachmentRef || m.attachmentPayload) return true;
  return typeof m.content === 'string' && m.content.charAt(0) === '{' && /"type":"attachment"/.test(m.content.slice(0, 400));
}
export function plazoDe(m) { return esArchivo(m) ? VENCE_ARCHIVO_MS : VENCE_MS; }
function _manualVale(m, n, plazo) { return Number(m.manualAt) > 0 && n - Number(m.manualAt) <= plazo; }
/** Un mensaje mío que ya salió (✓) y en 3 días no tuvo ✓✓: no se manda más y en el chat se ve como no enviado. Su estado guardado NO cambia: si
 *  llega su ✓✓ (el buzón lo guarda 7 días), pasa a entregado como cualquiera */
export function sinAcuseVencido(m, now) {
  if (!m || m._own !== true || m.status !== 'sent' || m.hidden || m.deleted) return false;
  var x = OWN_TS_RE.exec(_idDe(m)), n = Number(now) || Date.now();
  return !!x && n - Number(x[1]) > VENCE_MS && !_manualVale(m, n, VENCE_MS);
}
export function vencido(m, now) {
  if (!m) return false;
  var x = OWN_TS_RE.exec(_idDe(m)), w = x ? Number(x[1]) : 0, n = Number(now) || Date.now();
  // F-22: una acción OCULTA (eliminar para todos, editar, reaccionar…) no tiene burbuja donde poner la ✕: no caduca a las 24 h (dejaba de
  // salir sin aviso y el otro conservaba lo borrado), sino a los 3 días, y mientras espera cada vez más entre intentos (ocultoEspera). Las
  // copias viejas de estados las corta staleStatusCopy. Las copias de mensajes de GRUPO (id gm…) son mensajes que el otro lee: como siempre.
  if (m.hidden === true) {
    if (!(w > 0 && n - w > OCULTO_TOPE_MS)) return false;
    if (PENDIENTE[m.status] && !_topeDicho.has(_idDe(m))) { _topeDicho.add(_idDe(m)); console.log('[BLEInterface] ' + _idDe(m) + ': acción oculta de más de 3 días sin entregar: ya no se reenvía sola (sigue guardada)'); } // i18n-ok: registro
    return true;
  }
  var plazo = plazoDe(m);
  return w > 0 && n - w > plazo && !_manualVale(m, n, plazo);
}
export function idTs(msgId) { var m = ID_TS_RE.exec(String(msgId || '')); return m ? Number(m[1]) : 0; }

// F-22 (teléfonos con ~10 contactos ausentes desde hace semanas): lo oculto de entre 24 h y 30 días, tras cada vuelta que no lo saca, espera
// 10 min → 1 h → 6 h → 24 h. Contador y hora del último intento van en el propio mensaje (ocultoN / ocultoT0): sobreviven a cerrar la app.
export var OCULTO_ESPERAS_MS = [10 * 60000, 3600000, 6 * 3600000, 24 * 3600000];
var RELOJ_MS = 60000; // una hora guardada más adelante que esto es de un reloj que se cambió: se ignora
function _ocultoViejo(m, n) {
  var x = m && m.hidden === true ? OWN_TS_RE.exec(_idDe(m)) : null, edad = x ? n - Number(x[1]) : 0;
  return edad > DIA_MS && edad <= OCULTO_TOPE_MS;
}
function _enPlazo(m, n) {
  var k = Number(m.ocultoN) || 0, t0 = Number(m.ocultoT0) || 0;
  return k > 0 && t0 > 0 && t0 <= n + RELOJ_MS && n - t0 < OCULTO_ESPERAS_MS[Math.min(k, OCULTO_ESPERAS_MS.length) - 1];
}
// ¿Está esperando ahora (no se reenvía ni cuenta como pendiente)? Con el contacto dando señal de vida (bleInterface._contactoVivo), no.
export function ocultoEspera(m, nx, now) {
  var n = Number(now) || Date.now();
  if (!_ocultoViejo(m, n) || !_enPlazo(m, n)) return false;
  try { var bi = typeof window !== 'undefined' && window.bleInterface; if (nx && bi && typeof bi._contactoVivo === 'function' && bi._contactoVivo(nx)) return false; } catch (e) {}
  return true;
}
// Tras una vuelta que no lo sacó: qué guardar en el mensaje (null = nada: no es de estos, o la espera en curso aún vale: intentos seguidos
// con el contacto presente no la alargan)
export function ocultoIntento(m, now) {
  var n = Number(now) || Date.now();
  if (!_ocultoViejo(m, n) || _enPlazo(m, n)) return null;
  return { ocultoN: Math.min((Number(m.ocultoN) || 0) + 1, OCULTO_ESPERAS_MS.length), ocultoT0: n };
}

// SEG-R (dueño 22-12, D-4: editar, hasta 24 h): el mismo límite al RECIBIR. Se cuenta desde que YO recibí el mensaje, no desde lo que diga el otro.
// Pasado, solo vale lo que se hizo a tiempo y tardó en llegar (por la hora de quien lo manda, contra la del propio mensaje), y no más de lo que
// una acción puede tardar: 3 días en su cola y 7 en el buzón.
export var EDIT_MS = 24 * 3600000, EDIT_GRACE_MS = 2 * 60000; // el margen: 3195, para escribir la edición si se abrió justo antes de las 24 h
export var EDIT_VIAJE_MS = OCULTO_TOPE_MS + 7 * DIA_MS;
/** m: mi copia del mensaje; hecha: hora de la edición según quien la manda (0 = no la dice); llega: cuándo llegó a este teléfono */
export function edicionTarde(m, hecha, llega) {
  var n = Number(llega) || Date.now(), rx = Number(m.rxTs) || Number(m.timestamp) || 0, plazo = EDIT_MS + EDIT_GRACE_MS;
  if (!(rx > 0) || n - rx <= plazo) return false;
  return !(hecha > 0) || hecha - (idTs(m.msgId || m.messageId) || rx) > plazo || n - rx > plazo + EDIT_VIAJE_MS;
}
