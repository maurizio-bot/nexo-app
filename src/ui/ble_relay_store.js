/**
 * ble_relay_store.js (07-12) — la cola persistente del puente Jump (ble_relay.js): guardar, cargar y leer lo guardado de un flujo.
 * Sacado de ble_relay.js (tope de 1000 líneas) al hacer que la custodia dependa de la escritura.
 *
 * 07-12 (verificación): el puente daba la custodia («lo guardo yo»: 'rk' o el ack final del flujo) ANTES de guardar en disco, y la
 * escritura iba sin esperar ni mirar si fallaba. El que lo mandó queda en ✓ y deja de reintentar: si el puente se apagaba o la
 * escritura fallaba, el mensaje se perdía en silencio. Ahora saveQueue devuelve una promesa (true = escrito) y la custodia sale
 * solo con true. Además una escritura no sale antes de terminar la carga de la cola: si no, pisaba en disco lo que el puente ya
 * tenía guardado de antes (con custodia dada) con una cola casi vacía.
 */
import { QUEUE_FILE } from './ble_relay_conf.js';

function _plugin() { return (typeof window !== 'undefined' && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }

// Una sola escritura por vuelta (lo que se pida mientras tanto va en la misma: se toma la cola al escribir). → Promise<boolean>
export function saveQueue(rel) {
  var pl = _plugin();
  if (!pl || typeof pl.saveToFile !== 'function') return Promise.resolve(false);
  loadQueue(rel);
  if (rel._savePend) return rel._savePend;
  var p = rel._savePend = Promise.resolve(rel._loadP).then(function() {
    rel._savePend = null;
    var list = rel.queue.map(function(q) {
      var c = Object.assign({}, q);
      delete c._data; delete c._saved;
      return c;
    });
    return pl.saveToFile({ filename: QUEUE_FILE, content: JSON.stringify({ v: 1, queue: list }) }).then(function() { return true; }, function(e) {
      console.warn('[JUMP] No se pudo guardar la cola del puente: ' + ((e && e.message) || e));
      return false;
    });
  });
  return p;
}

export function loadQueue(rel) {
  var pl = _plugin();
  if (rel._loaded || !pl || typeof pl.loadFromFile !== 'function') return;
  rel._loaded = true;
  rel._loadP = pl.loadFromFile({ filename: QUEUE_FILE }).then(function(r) {
    if (!r || !r.exists || !r.content) return;
    var data = JSON.parse(r.content);
    var list = (data && Array.isArray(data.queue)) ? data.queue : [];
    var n = 0;
    list.forEach(function(q) {
      if (!q || !q.id || !q.dst) return;
      // lo que entró mientras se cargaba ya está (y es más nuevo)
      if (rel.queue.some(function(x) { return x.id === q.id && x.kind === q.kind && x.dst === q.dst && (x.h || '') === (q.h || ''); })) return; // 07-12: variantes con otra huella, aparte
      q.tries = 0; rel.queue.push(q); n++;
    });
    if (n) console.log('[JUMP] Cola de puente cargada: ' + n);
  }).catch(function() {});
}

export function loadData(item) {
  if (item._data) return Promise.resolve(item._data);
  var pl = _plugin();
  if (!pl || typeof pl.loadFromFile !== 'function') return Promise.resolve(null);
  return pl.loadFromFile({ filename: item.ref }).then(function(r) { return (r && r.exists && r.content) || null; }).catch(function() { return null; });
}

// El archivo de un flujo de paso (.dat). → Promise<boolean>
export function saveData(item, data) {
  var pl = _plugin();
  if (!pl || typeof pl.saveToFile !== 'function') return Promise.resolve(false);
  return pl.saveToFile({ filename: item.ref, content: data }).then(function() { return true; }, function(e) {
    console.warn('[JUMP] No se pudo guardar ' + item.id + ' para reenviarlo: ' + ((e && e.message) || e));
    return false;
  });
}
