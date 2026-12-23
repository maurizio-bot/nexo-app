// net_bgtanda.js — F-73 (22-12): lo que el nativo recibió por internet con la app dormida (netBgDrain) sigue en su disco hasta que la app lo
// tenga guardado (rx_disco.js: rxTandaFin). Si algo no se pudo guardar, no se confirma y sus eventos dejan de contar como vistos: la próxima
// vez que el nativo los dé, entran otra vez.
import { rxTandaIni, rxTandaFin, rxConfirma } from '../ui/rx_disco.js';

export function tandaIni(net) { return { rx: rxTandaIni(net.ble, 'red'), ids: [], nuevos: [] }; }

/** ¿Ya visto? Apunta el evento en la tanda. */
export function tandaVa(net, t, id) {
  if (typeof id !== 'string') return false;
  t.ids.push(id); t.rx.ev = id; // F-125: de qué sobre sale lo que se procesa ahora
  if (net.seen.has(id)) return true;
  if (net._bgSin) net._bgSin.delete(id); // entra otra vez
  t.nuevos.push(id);
  return false;
}

/** En fila: una segunda recogida trae también lo de la primera si aún no se confirmó, y no puede confirmarlo por ella. */
export function tandaFin(net, t, pl, res) {
  var marcas = { red: Number(res && res.red) || 0, trozos: Number(res && res.trozos) || 0 };
  t.rx.abierta = false; // lo que llegue desde aquí ya no es de esta tanda
  if (!marcas.red && !marcas.trozos) return rxTandaFin(t.rx).then(function() { return false; });
  var sin = net._bgSin || (net._bgSin = new Set());
  net._bgFila = (net._bgFila || Promise.resolve()).then(function() { return rxTandaFin(t.rx); }).then(function(ok) {
    if (!ok) {
      t.nuevos.forEach(function(id) { sin.add(id); net.seen.delete(id); });
      console.warn('[NET] Lo recibido en segundo plano no se pudo guardar: el teléfono lo conserva y se vuelve a intentar'); // i18n-ok: registro
      return false;
    }
    if (t.ids.some(function(id) { return sin.has(id); })) return false;
    // F-125: los del medio envío siguen en el nativo y vuelven a entrar la próxima vez que los dé
    if (t.rx.quedan && t.rx.quedan.length) { marcas.quedan = t.rx.quedan; marcas.quedan.forEach(function(id) { net.seen.delete(id); }); }
    rxConfirma(pl, marcas);
    return true;
  }).catch(function() { return false; });
  return net._bgFila;
}
