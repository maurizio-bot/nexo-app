// net_bgtanda.js — F-73 (22-12): lo que el nativo recibió por internet con la app dormida (netBgDrain) sigue en su disco hasta que la app lo
// tenga guardado (rx_disco.js: rxTandaFin). Si algo no se pudo guardar, no se confirma y sus eventos dejan de contar como vistos: la próxima
// vez que el nativo los dé, entran otra vez.
import { rxTandaIni, rxTandaTrozos, rxTandaFin, rxConfirma } from '../ui/rx_disco.js';

// F-168: net._bgSin = los sobres que el nativo conserva (los dará otra vez): entran de nuevo aunque entretanto hayan vuelto por un relé, para
// saber si están guardados. net._bgVivas = las tandas sin acabar.
export function tandaIni(net) {
  var t = { rx: rxTandaIni(net.ble, 'red'), ids: [], nuevos: [], quedan: new Set(), mal: false };
  (net._bgVivas || (net._bgVivas = new Set())).add(t);
  return t;
}

/** ¿Ya visto? Apunta el evento en la tanda. */
export function tandaVa(net, t, id) {
  if (typeof id !== 'string') return false;
  t.ids.push(id);
  if (net._bgSin && net._bgSin.delete(id)) net.seen.delete(id);
  if (net.seen.has(id)) return true;
  t.nuevos.push(id);
  return false;
}
function _conserva(net, ids) { var sin = net._bgSin || (net._bgSin = new Set()); ids.forEach(function(id) { sin.add(id); net.seen.delete(id); }); }
// Las otras tandas en marcha que ya pasaron de largo por uno de esos sobres (era repetido): no lo pueden dar por guardado
function _otras(net, t, ids, fn) { net._bgVivas.forEach(function(o) { if (o !== t) ids.forEach(function(id) { if (o.ids.indexOf(id) >= 0) fn(o, id); }); }); }

/** En fila: una segunda recogida trae también lo de la primera si aún no se confirmó, y no puede confirmarlo por ella. */
export function tandaFin(net, t, pl, res) {
  var marcas = { red: Number(res && res.red) || 0, trozos: Number(res && res.trozos) || 0 };
  t.rx.abierta = false;
  rxTandaTrozos(t.rx); // F-168: los trozos, ya con todos los intentos a la vista
  if (!marcas.red && !marcas.trozos) { net._bgVivas.delete(t); return rxTandaFin(t.rx).then(function() { return false; }); }
  net._bgFila = (net._bgFila || Promise.resolve()).then(function() { return rxTandaFin(t.rx); }).then(function(ok) {
    if (!ok) {
      _conserva(net, t.nuevos);
      _otras(net, t, t.nuevos, function(o) { o.mal = true; });
      console.warn('[NET] Lo recibido en segundo plano no se pudo guardar (' + (t.rx.por || '?') + '): el teléfono lo conserva y se vuelve a intentar'); // i18n-ok: registro
      return false;
    }
    // F-125: los del medio envío siguen en el nativo y vuelven a entrar la próxima vez que los dé
    var q = t.rx.quedan || [];
    _conserva(net, q); _otras(net, t, q, function(o, id) { o.quedan.add(id); });
    if (t.mal) { console.warn('[NET] Lo recibido en segundo plano sin confirmar: trae sobres de una tanda que no se pudo guardar'); return false; } // i18n-ok: registro
    q = Array.from(new Set(q.concat(Array.from(t.quedan))));
    if (q.length) { marcas.quedan = q; console.log('[NET] Lo recibido en segundo plano, guardado; el teléfono conserva ' + q.length + ' de ' + t.ids.length + ' sobre(s)'); } // i18n-ok: registro
    rxConfirma(pl, marcas);
    return true;
  }).catch(function(e) { console.warn('[NET] Lo recibido en segundo plano sin confirmar: ' + ((e && e.message) || e)); return false; }).then(function(ok) { net._bgVivas.delete(t); return ok; });
  return net._bgFila;
}

/** F-292 (dueño 1-01: «si ya había llegado, debe de estar ahí presente»): lo que ya dio aviso (_av, lo pone el teléfono: NetBg.onEvent) entra primero, en
 *  su orden; los saludos, confirmaciones y demás, después. */
export function avisoPrimero(evs) {
  var si = [], no = [];
  evs.forEach(function(e) { var o = e; if (typeof e === 'string') { try { o = JSON.parse(e); } catch (x) { o = null; } } if (o && typeof o === 'object') (o._av === 1 ? si : no).push(o); });
  return si.concat(no);
}
