/** S9 (dueño 16-12 07:40): ¿este contacto se agregó SIN la prueba de cerca? Solo contactos nuevos (s9) y con clave: se agregó de cerca → nearPk = su llave;
 *  si la llave de ahora no es la que se vio de cerca (o nunca hubo prueba) y no la verificaste, el chat avisa. Los contactos anteriores a S9 no se tocan. */
export function sinComprobar(c) {
  return !!(c && c.s9 && c.publicKey && c.nearPk !== c.publicKey && c.verified !== c.publicKey);
}
/** ¿Sale el aviso en el chat? Dueño 2-01: se quita solo al día de agregarlo si los dos ya se escribieron (hablando se sabe si es). habladoPk: con qué llave
 *  hablaron; si cambia, el aviso vuelve. */
export function sinPruebaCerca(c) { return sinComprobar(c) && c.habladoPk !== c.publicKey; }
var DIA_MS = 86400000;
/** Con sus mensajes (ms) y la hora: ¿ya toca quitarlo? Puro. */
export function yaHablaron(c, ms, now) {
  if (!sinPruebaCerca(c) || c.pendingKey || !c.addedAt || now - c.addedAt < DIA_MS) return false;
  var mio = false, suyo = false; (ms || []).forEach(function(m) { if (!m || m._system || m.system) return; if (m._own) mio = true; else suyo = true; });
  return mio && suyo;
}
