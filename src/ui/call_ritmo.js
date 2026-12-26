/**
 * call_ritmo.js — F-210 (26-12): cuándo se escribe el diagnóstico de una llamada. Antes, 3 líneas cada 5 s pasara lo que pasara (~830 en 23 min).
 * Ahora se MIRA cada 5 s, pero se escribe una tanda por minuto; antes, solo si algo cambió o va mal (camino, cámara, micrófono, sonido, fallos,
 * voz o imagen que dejan de llegar): así el momento de un fallo queda apuntado igual que antes.
 */
export var DIAG_CADA_MS = 60000;
var ECO_ANTES_MS = 6000;
function _esc(n) { return Math.floor(Math.log2((n || 0) + 1)); } // un contador que no para de subir se apunta a la 1.ª, 3.ª, 7.ª, 15.ª…

/** En qué está la llamada, en una palabra: si cambia, algo pasó. c: llamada, m: media.stats(), st: cuentas de paquetes, camino: por dónde va. */
export function claveDiag(c, m, st, camino) {
  var a = c.ritmo || (c.ritmo = {}), v = (m && m.video) || {}, r = [];
  var voz = (st.got || 0) + (st.gotKeep || 0), sal = (st.sent || 0) + (st.sentKeep || 0), quieto = !!(c.held || c.peerHeld);
  r.push(String(camino || '').replace(/:.*$/, ''), !!c.reconnecting, quieto, _esc(c.cambiosCamino), _esc(st.bad));
  if (m) r.push(m.ctx, m.codec, m.mic, m.micTrack, m.micErr, _esc(m.micReopens));
  r.push(v.cam, v.track, v.enc, v.dec, v.err, _esc(v.reopens), _esc(v.encErr), _esc(v.decErr), _esc(v.keyReq), c.peerCam, c.peerMic, !!c.screen, !!c.peerScreen);
  r.push(!quieto && voz === a.voz ? 'no llega voz' : '', !quieto && sal === a.sal ? 'no sale voz' : '', // i18n-ok: solo se compara
    v.cam === 'on' && v.frames === a.fr ? 'sin imagen mía' : '', (st.gotV || 0) > (a.gv || 0) && v.decoded === a.dec ? 'llega y no se ve' : '', // i18n-ok: solo se compara
    c.peerCam === 'on' && !quieto && c.video && (st.gotV || 0) + (st.gotS || 0) === a.gvs ? 'no llega su imagen' : ''); // i18n-ok: solo se compara
  a.voz = voz; a.sal = sal; a.fr = v.frames; a.dec = v.decoded; a.gv = st.gotV || 0; a.gvs = (st.gotV || 0) + (st.gotS || 0);
  return r.join('|');
}

/** ¿Se escribe ahora? 'si' | 'eco' (falta poco: se manda ya el eco que mide la ida y vuelta de la voz, para que la tanda la lleve fresca) | ''. */
export function tocaDiag(c, now, clave) {
  var a = c.ritmo || (c.ritmo = {});
  if (clave !== a.clave || now - a.at >= DIAG_CADA_MS) { a.clave = clave; a.at = now; a.eco = false; return 'si'; }
  if (!a.eco && now - a.at >= DIAG_CADA_MS - ECO_ANTES_MS) { a.eco = true; return 'eco'; }
  return '';
}
