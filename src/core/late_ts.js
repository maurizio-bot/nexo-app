// F-11a (dueño 21-12, diag 3566: 5 audios del 25-11 entraron al final del chat): un mensaje que el emisor tuvo en cola llega tarde.
// Su hora de escritura va en el msgId (msg<13 cifras>…, msg_<13>…, gm<13>…), que entra en el AAD del cifrado E2E (el relé no la cambia).
// Devuelve esa hora si es anterior a la llegada (rxTs) en más de LATE_MS; si no (a tiempo, futura o sin hora en el id), 0.
export var LATE_MS = 10 * 60 * 1000;
var ID_TS_RE = /^(?:msg_?|gm)(\d{13})/;
export function lateTs(msgId, rxTs) {
  var m = ID_TS_RE.exec(String(msgId || '')), w = m ? Number(m[1]) : 0, rx = Number(rxTs) || Date.now();
  return (w > 0 && rx - w > LATE_MS) ? w : 0;
}

// F-11c (dueño 21-12 06:39 UTC): lo pendiente de MÁS de 24 h desde que se escribió (la hora del msgId de un mensaje 1-a-1) ya no sale
// solo: se queda con la ✕ («No entregado» + «Intentar ya») y lo decide el usuario. «Intentar ya» guarda manualAt y le da otras 24 h de reenvío.
export var VENCE_MS = 24 * 3600 * 1000;
var OWN_TS_RE = /^msg_?(\d{13})/;
export function vencido24h(m, now) {
  if (!m) return false;
  // F-22: una acción OCULTA (eliminar para todos, editar, reaccionar…) no tiene burbuja donde poner la ✕: no caduca aquí (dejaba de salir sin
  // aviso y el otro conservaba lo borrado); sigue en el reenvío normal, con sus frenos. Las copias viejas de estados las corta staleStatusCopy.
  if (m.hidden === true) return false;
  var x = OWN_TS_RE.exec(String(m.msgId || m.messageId || m.id || '')), w = x ? Number(x[1]) : 0, n = Number(now) || Date.now();
  if (!(w > 0 && n - w > VENCE_MS)) return false;
  return !(Number(m.manualAt) > 0 && n - Number(m.manualAt) <= VENCE_MS);
}
export function idTs(msgId) { var m = ID_TS_RE.exec(String(msgId || '')); return m ? Number(m[1]) : 0; }
