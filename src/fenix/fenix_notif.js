// #41 (crítica, prueba real del dueño 17-12): la petición de recuperación solo se veía como tarjeta DENTRO de la app; con la app en
// segundo plano el guardián no se enteraba. Ahora, además, un aviso del sistema (como llamadas y mensajes: notify.js, calls_ui.js),
// una vez por petición y sin secretos: ni pk, ni rid, ni código, ni NEXO ID de quien pide (la confirmación sigue siendo comparar el
// código en la tarjeta). Diseño: docs/diseños_grandes/41_fenix_aviso_guardianes.md.
var _avisadas = new Set();

export function fenixReqNotify(d, pl, hidden, text) {
  if (!d || !d.rid || d.done || d.void) return false;
  var rid0 = String(d.rid).replace(/(:n)?(\.\d+)?$/, '');
  if (_avisadas.has(d.rid) || _avisadas.has(rid0)) return false; // la misma petición (código que llega, otro camino): un solo aviso
  if (!hidden) return false; // a la vista: ya ve la tarjeta
  if (!pl || typeof pl.notifyMessage !== 'function') return false;
  _avisadas.add(d.rid); _avisadas.add(rid0);
  if (_avisadas.size > 64) _avisadas.delete(_avisadas.values().next().value);
  try {
    var p = pl.notifyMessage({ chatId: 'nexo_fenix', name: 'Nexbeat', msgId: 'fenix_req_' + _avisadas.size,
      text: String(text || '🔐 Alguien pide recuperar una cuenta que proteges: abre NEXO y compara el código'), count: 1 });
    if (p && typeof p.catch === 'function') p.catch(function() {});
  } catch (e) { return false; }
  console.log('[FENIX] Aviso del sistema: petición de recuperación (app en segundo plano)');
  return true;
}
