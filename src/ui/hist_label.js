import { t } from './i18n.js';
/** S7 (dueño 16-12 07:45): el historial de grupo lo trae UN miembro y no lleva firma por mensaje: la burbuja dice quién lo trajo y que no está verificado.
 *  msg.hist = 1 y msg.histBy = NEXO ID de quien lo trajo (group_history.js). Devuelve el texto o '' si el mensaje no es de historial. */
export function histLabel(msg, memberName) {
  if (!msg || !msg.hist || !msg.histBy) return '';
  var id = String(msg.histBy), nm = '';
  try { nm = (typeof memberName === 'function' && memberName(id)) || ''; } catch (e) {}
  if (msg.histOk) return t('grp_hist_by_ok', 'Historial traído por {name}, firmado por quien lo escribió').replace('{name}', function() { return nm || id.toUpperCase(); }); // SEG-F
  return t('grp_hist_by', 'Historial traído por {name}, sin verificar').replace('{name}', function() { return nm || id.toUpperCase(); });
}
