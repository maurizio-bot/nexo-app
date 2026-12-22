// SEG-F (22-12): la forma de la firma de un texto de grupo ({ s, t }). Aquí, sin dependencias: la usan la pantalla (group_firma.js) y la bóveda.
var SIG_RE = /^[A-Za-z0-9+/]{86}==$/;
/** Solo la forma ({ s, t } o undefined); la firma se comprueba al traer un historial, con la clave de quien dice haberlo escrito. */
export function grpFirmaForma(f) { return f && typeof f.s === 'string' && SIG_RE.test(f.s) && Number(f.t) > 0 ? { s: f.s, t: Number(f.t) } : undefined; }
/** Al guardar un mensaje (vault_messages.js): de quién vino si es del historial (hist, histBy), si su firma se comprobó (histOk) y la firma (gf). */
export function histCampos(m, n) {
  if (m.hist && /^nx[0-9a-z]{8}$/.test(String(m.histBy || ''))) { n.hist = 1; n.histBy = String(m.histBy); if (m.histOk === 1) n.histOk = 1; }
  var gf = grpFirmaForma(m.gf); if (gf) n.gf = gf;
}
/** La firma era del texto de antes: un mensaje editado no la conserva (sí que se comprobó: la edición solo entra de su autor, por su canal cifrado). */
export function sinFirmaSiEditado(m) { if (m.edited) { delete m.gf; } return m; }
