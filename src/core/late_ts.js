// F-11a (dueño 21-12, diag 3566: 5 audios del 25-11 entraron al final del chat): un mensaje que el emisor tuvo en cola llega tarde.
// Su hora de escritura va en el msgId (msg<13 cifras>…, msg_<13>…, gm<13>…), que entra en el AAD del cifrado E2E (el relé no la cambia).
// Devuelve esa hora si es anterior a la llegada (rxTs) en más de LATE_MS; si no (a tiempo, futura o sin hora en el id), 0.
export var LATE_MS = 10 * 60 * 1000;
var ID_TS_RE = /^(?:msg_?|gm)(\d{13})/;
export function lateTs(msgId, rxTs) {
  var m = ID_TS_RE.exec(String(msgId || '')), w = m ? Number(m[1]) : 0, rx = Number(rxTs) || Date.now();
  return (w > 0 && rx - w > LATE_MS) ? w : 0;
}
