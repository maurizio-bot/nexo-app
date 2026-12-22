// SEG-F (22-12): la forma de la firma de un texto de grupo ({ s, t }). Aquí, sin dependencias: la usan la pantalla (group_firma.js) y la bóveda.
var SIG_RE = /^[A-Za-z0-9+/]{86}==$/;
/** Solo la forma ({ s, t } o undefined); la firma se comprueba al traer un historial, con la clave de quien dice haberlo escrito. */
export function grpFirmaForma(f) { return f && typeof f.s === 'string' && SIG_RE.test(f.s) && Number(f.t) > 0 ? { s: f.s, t: Number(f.t) } : undefined; }
/** Al guardar un mensaje (vault_messages.js): de quién vino si es del historial (hist, histBy), si su firma se comprobó (histOk) y la firma (gf). */
export function histCampos(m, n) {
  if (m.hist && /^nx[0-9a-z]{8}$/.test(String(m.histBy || ''))) { n.hist = 1; n.histBy = String(m.histBy); if (m.histOk === 1) n.histOk = 1; }
  var gf = grpFirmaForma(m.gf); if (gf) n.gf = gf;
}
/** Llega un mensaje que ya está guardado y uno de los dos es del historial (viejo = guardado, nuevo = el que llega; directo = llegó de su autor por
 *  su canal cifrado). 'queda': el guardado no se toca (lo que trae otro nunca lo cambia, ni hereda su comprobación). 'cambia': el guardado iba sin
 *  verificar y este sí vale: ocupa su sitio entero. '': como siempre. */
export function histChoque(viejo, nuevo, directo) {
  if (!viejo) return '';
  var duda = histCorregible(viejo);
  if (nuevo.hist) return duda && nuevo.histOk === 1 ? 'cambia' : 'queda';
  return duda && directo && !viejo.edited ? 'cambia' : '';
}
/** ¿Se puede corregir lo guardado con una copia que sí valga? (group_history.js, group_sync.js) */
export function histCorregible(m) { return !!m && !!m.hist && m.histOk !== 1 && !m._own && !m.deleted; }
/** Pone [n] en el sitio de [v], lo sin verificar que corrige (si ya no está, al final). borra(v): los archivos de lo que se quita. */
export function histCoser(lista, n, v, borra) {
  if (v.starred) n.starred = v.starred;
  if (v.attachmentRef && v.attachmentRef !== n.attachmentRef) borra(v);
  var k = lista.indexOf(v); if (k < 0) lista.push(n); else lista[k] = n;
}
/** Para los avisos de serie: '1' sin verificar, '?' no se sabe (estaba antes de entrar al grupo, o volvió de la copia, y no dice de dónde vino), '' normal. */
export function histDuda(m, alta) {
  if (!m || m._own || !m.groupId) return '';
  if (m.hist) return m.histOk === 1 ? '' : '1';
  return !m.directo && (m.fenix || (alta > 0 && Number(m.timestamp) > 0 && Number(m.timestamp) < alta)) ? '?' : '';
}
/** La firma era del texto de antes: un mensaje editado no la conserva (sí que se comprobó: la edición solo entra de su autor, por su canal cifrado). */
export function sinFirmaSiEditado(m) { if (m.edited) { delete m.gf; } return m; }
