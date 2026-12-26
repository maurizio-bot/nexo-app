/**
 * ble_relay_seen.js (07-12, seguridad) — qué cuenta como «el mismo» paquete en el puente Jump (ble_relay.js) y cuándo un ack libera un
 * salto. Aparte de ble_relay.js por su tope de 1000 líneas.
 *
 * Envenenamiento de la caché del puente: la clave de «ya visto» era tipo + msgId (el msgId va en claro). Un vecino que lo viera en el
 * aire adelantaba un paquete FALSO con ese msgId: el real se tomaba por repetido, se le daba custodia ('rk' o el ack final del flujo) al
 * que lo mandó —que dejaba de reintentar— y el mensaje se perdía. Ahora la clave lleva el destino y la huella (SHA-256) del contenido:
 *  - un repetido (mismo contenido) recibe custodia solo si es idéntico a lo guardado;
 *  - un falso con el mismo msgId y otro contenido NO bloquea al real: los dos entran en la cola como variantes (el destino descarta el
 *    falso al no poder descifrarlo) y ninguno sustituye al otro, salvo que lo traiga el MISMO vecino (su reintento, otro cifrado).
 * Ack que pasa por el puente: un 'ack' de extremo a extremo no lleva firma que el puente pueda comprobar (es de la pareja). Antes
 * cualquiera cerca liberaba el salto con él; ahora solo si llega por el enlace al que se entregó ese salto (o la custodia 'rk' de ese
 * mismo enlace, como ya era).
 */
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';

function _fp(str) { return bytesToHex(sha256(new TextEncoder().encode(String(str)))).slice(0, 32); }

// Huella de un paquete de paso: todo menos 'hp' (los saltos cambian en cada puente)
export function pktFp(p) {
  var c = Object.assign({}, p);
  delete c.hp;
  return _fp(JSON.stringify(c));
}
// Huella de un flujo de paso (texto largo o archivo): lo que el puente guarda y reenvía (meta sin 'hp' + datos)
export function streamFp(m, data) {
  var c = Object.assign({}, m);
  delete c.hp;
  return _fp(JSON.stringify(c) + '|' + data);
}
// ¿q ocupa el sitio de item en la cola? Mismo id, tipo y destino, y además el mismo contenido o lo trajo el mismo vecino (su reintento).
// Lo propio (prev '') y lo guardado por builds anteriores (sin huella) se comportan como antes.
export function sameSlot(q, item) {
  return q.id === item.id && q.kind === item.kind && q.dst === item.dst && ((q.h || '') === (item.h || '') || (q.prev || '') === (item.prev || ''));
}
// Tras un intento fallido de una variante, otra variante del mismo envío pasa delante (si no, una falsa que nadie confirma acaparaba
// el turno —el envío de un mismo msgId va de uno en uno— y la real no salía nunca)
export function yieldVariant(queue, item) {
  var other = queue.some(function(q) { return q !== item && q.id === item.id && q.kind === item.kind && q.dst === item.dst; });
  var i = queue.indexOf(item);
  if (!other || i < 0) return false;
  queue.splice(i, 1); queue.push(item);
  return true;
}
// ¿Este ack que pasa libera el salto que este puente tiene pendiente? Solo si llega por el enlace al que se entregó.
export function hopAckOk(relay, msgId, deviceId) {
  var ackS = relay.ble && relay.ble.ackSystem, pe = ackS && ackS.pendingAcks && ackS.pendingAcks.get(msgId);
  return !!(pe && pe.quiet && relay._sameLink(pe.deviceId, deviceId));
}
// F-194 (dueño 25-12: 156 «no llegó la confirmación» en un día): la espera por salto es corta (3 u 8 s) y la confirmación que llegaba después se
// tiraba: el puente repetía hasta 24 h lo que el otro ya tenía. Se apunta a qué teléfonos se dio cada paquete (los últimos 4)…
export function dadoA(item, deviceId) {
  if (item.kind !== 'pkt' || !item.reliable) return;
  item.dados = (item.dados || []).filter(function(d) { return d !== deviceId; }).concat(deviceId).slice(-4);
}
// …y su confirmación ('rk'), aunque llegue tarde, lo saca de la cola. Solo si viene de uno de ellos y no hay ni hubo otra variante con ese id
// (la confirmación no dice cuál es: la de una falsa no puede sacar a la real). Un 'ack' tardío no vale: cualquiera lo escribe y un vecino
// honrado lo reenvía sin poder comprobarlo. true = salió
export function confirmaTarde(relay, id, deviceId) {
  var l = id ? relay.queue.filter(function(q) { return q.kind === 'pkt' && q.reliable && q.id === id; }) : [];
  if (l.length !== 1) return false;
  var ini = ':' + id + ':' + l[0].dst + ':', n = 0;
  relay.seen.forEach(function(v, k) { if (k.indexOf(ini) > 0) n++; });
  if (n > 1 || !(l[0].dados || []).some(function(d) { return relay._sameLink(d, deviceId); })) return false;
  console.log('[JUMP] Confirmación tardía de ' + id + ' (' + Math.round((Date.now() - l[0].ts) / 1000) + ' s en la cola): ya lo tiene, no se manda más'); // i18n-ok: registro
  relay._remove(l[0]);
  return true;
}
// F-41 (dueño 22-12): por dónde empieza a vaciarse la cola del puente: lo que cabe en un paquete, textos largos y al final fotos y archivos; dentro
// de cada clase, el orden de llegada
export function textosPrimero(queue) {
  var c = function(q) { return q.kind === 'pkt' ? 0 : q.kind === 'file' ? 2 : 1; };
  return queue.slice().sort(function(a, b) { return c(a) - c(b); });
}
// F-114 (dueño 23-12): la cola del puente está llena y entra `item`: ¿qué sale? De lo ajeno, primero lo que no es un mensaje (avisos), luego
// archivos y al final mensajes; de cada clase, lo más viejo. Lo propio (prev '') solo si no queda nada ajeno: entonces no entra lo ajeno.
export function aTirar(queue, item) {
  var otros = queue.filter(function(q) { return q !== item && q.prev; });
  return otros.find(function(q) { return q.kind === 'pkt' && !q.reliable; }) || otros.find(function(q) { return q.kind === 'file'; }) || otros[0] ||
    (item.prev ? item : queue[0]);
}
// Sacar algo de la cola SIN haberlo entregado: se olvida también que se vio. Si no, a quien lo repite se le contestaba «lo guardo yo» (custodia)
// de algo que ya no está, durante una hora (SEEN_TTL_MS)
export function tirar(relay, q) {
  var i = relay.queue.indexOf(q), tipo = q.kind;
  if (i >= 0) relay.queue.splice(i, 1);
  if (q.kind === 'pkt') { try { tipo = JSON.parse(q.data).type; } catch (e) {} }
  relay.seen.delete(tipo + ':' + q.id + ':' + q.dst + ':' + (q.h || ''));
  relay._drop(q);
}
// Con más de `max` en la cola sale uno. false: el que sale es el que acaba de llegar (todo lo demás es propio)
export function hacerSitio(relay, item, max) {
  if (relay.queue.length <= max) return true;
  var sale = aTirar(relay.queue, item);
  tirar(relay, sale);
  return sale !== item;
}
