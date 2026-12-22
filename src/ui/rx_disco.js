// S-29 (22-12): el ✓✓ de lo recibido sale cuando está en el disco, venga por el camino que venga. Lo que se guarda al dibujarlo (render.js: textos por
// trozos y archivos) se apunta aquí, en el mismo registro que usa ble_receive (_rxDurable: id → promesa de true/false), y quien confirma espera.

import { vaultSyncTombs, vaultFlushAll } from '../vault/vault_manager.js';
import { rxSavesPending } from './ble_helpers.js';

// Lo atendido que no se guarda en ningún chat (acciones, control de grupo): sus ids, para confirmarlo si vuelve a llegar tras reiniciar la app
var KEY = 'nexo_rx_prot', _prot = null;
function _protL() { if (!_prot) { try { _prot = JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { _prot = []; } if (!Array.isArray(_prot)) _prot = []; } return _prot; }
function _protNota(id) { var l = _protL(); if (!id || l.indexOf(id) >= 0) return; l.push(id); if (l.length > 300) l.shift(); try { localStorage.setItem(KEY, JSON.stringify(l)); } catch (e) {} }
function _durable(cid, id) { return typeof window.vaultMessagesDurable === 'function' ? window.vaultMessagesDurable(cid, id) : true; }

function _pide(nx, id) { if (typeof window.NEXO_resyncNote === 'function') window.NEXO_resyncNote(nx, id, 'DUP'); }

/** msg se está guardando en el chat cid (p = vaultAppendMessage). */
export function rxGuarda(cid, msg, p) {
  p = Promise.resolve(p);
  var bi = typeof window !== 'undefined' ? window.bleInterface : null, id = msg && (msg.msgId || msg.messageId);
  if (!bi || !id || msg._own) { p.catch(function() {}); return; }
  if (bi._rxDurable && bi._rxDurable.has(id)) { p.catch(function() {}); return; }
  rxApunta(bi, id, p.then(function(saved) {
    return saved == null ? true : _durable(cid, id); // null: rechazado a propósito (forma de protocolo): se confirma como siempre
  }));
}
/** p: promesa de true cuando id esté en el disco. */
export function rxApunta(bi, id, p) {
  var m = bi._rxDurable || (bi._rxDurable = new Map());
  if (bi._rxFallo) bi._rxFallo.delete(id); // se está guardando otra vez
  var q = p.then(function(ok) { return ok === true; }, function() { return false; });
  m.set(id, q);
  q.then(function(ok) { if (m.get(id) === q) m.delete(id); rxMarca(bi, id, ok); });
}
/** Resultado de guardar id. Si falló: el reenvío entra como nuevo, y se guarda aunque su burbuja ya esté dibujada (render.js mira rxFallo). */
export function rxMarca(bi, id, ok) {
  if (ok) { if (bi._rxFallo) bi._rxFallo.delete(id); return; }
  (bi._rxFallo || (bi._rxFallo = new Set())).add(id); bi._rxFallos = (bi._rxFallos || 0) + 1;
  if (bi._receivedMessageIds) bi._receivedMessageIds.delete(id);
  console.warn('[ACK] ' + id + ' sin guardar en el disco: no se confirma (el reenvío lo guarda)'); // i18n-ok: registro
}
export function rxFallo(id, bi) {
  bi = bi || (typeof window !== 'undefined' ? window.bleInterface : null);
  return !!(id && bi && bi._rxFallo && bi._rxFallo.has(id));
}
/** done(true) cuando id esté en el disco (o ya, si no es algo que se guarde); done(false) si no se pudo: sin ✓✓, y el reenvío entra como nuevo. */
export function rxTrasGuardar(bi, id, done) {
  _atendido(bi, id);
  if (typeof done !== 'function') return;
  var w = bi && bi._rxDurable && bi._rxDurable.get(id);
  if (!w) {
    var j = bi && bi._blobIn && bi._blobIn.get(id);
    if (j) { j.hechos.push(done); return; } // solo llegó el puntero: cuando su archivo esté bajado y guardado
    if (bi && (bi._held || []).some(function(h) { return h.id === id; })) { done(false); return; } // retenido (su clave cambió): solo en memoria
    if (bi && bi._heldFuera && bi._heldFuera.has(id)) { done(false); return; } // …y ya ni eso (había más de 50)
    if (rxFallo(id, bi)) { done(false); return; }
    _protNota(id); done(true); return;
  }
  w.then(done);
}
/** Llega repetido (su clave ya se gastó) y no se sabe si se guardó: la app pudo morir entre abrirlo y guardarlo. Solo se confirma si está en el chat
 *  (o en un grupo que compartimos); si no, sin ✓✓ y se le pide otra vez con clave nueva. */
export function rxSiLoTengo(bi, from, id, done) {
  _atendido(bi, id);
  if (typeof done !== 'function') return;
  if (bi && bi._rxDurable && bi._rxDurable.has(id)) { rxTrasGuardar(bi, id, done); return; }
  if (_protL().indexOf(id) >= 0) { done(true); return; }
  var nx = String(from || '').toLowerCase().trim(), chats = [nx], gs = bi && bi.groups;
  var hd = /_hd$/.test(String(id)), mid = hd ? String(id).slice(0, -3) : id; // el vídeo en HD mejora el mensaje de su previa: no tiene uno suyo
  if (/^gm/.test(String(id)) && gs && typeof gs.all === 'function') gs.all().forEach(function(g) { if (g && (g.members || []).indexOf(nx) >= 0) chats.push(g.id); });
  chats.reduce(function(p, cid) {
    return p.then(function(en) {
      return en || window.vaultLoadMessages(cid).then(function(l) { var m = (l || []).find(function(x) { return (x.msgId || x.messageId || x.id) === mid; }); if (m && !m.attachmentRef && !m.attachmentPayload && !m.deleted && String(m.content).indexOf('"payload":"cita"') >= 0) m = null; return m ? { cid: cid, m: m } : null; }, function() { return null; });
    });
  }, Promise.resolve(null)).then(function(en) {
    if (en && (!hd || en.m.onceSeen || en.m.deleted || (en.m.attachmentMeta || {}).hd)) return Promise.resolve(_durable(en.cid, mid)).then(function(ok) { if (!ok && !hd) _pide(nx, id); return ok; });
    if (hd) return !en; // sin su previa: se borró, no hay qué mejorar; con ella y sin el HD: que lo mande otra vez
    // lo borré yo (o caducó): lo tuve; pedirlo otra vez lo haría volver al chat
    return Promise.all(chats.map(vaultSyncTombs)).then(function(l) {
      if (l.some(function(t) { return t.some(function(x) { return x === id || String(x).indexOf(id + '|') === 0; }); })) return true;
      console.warn('[ACK] ' + id + ' llega repetido y no está guardado: no se confirma y se pide otra vez'); // i18n-ok: registro
      _pide(nx, id);
      return false;
    });
  }).then(function(ok) { done(ok === true); }, function() { done(false); });
}

// F-73 (22-12): lo que el nativo recibió por la app (con su ✓✓ dada) sigue en SU disco hasta que la app diga que ya está en el de ella
// (rxGuardado). Antes lo borraba al dárselo: si la app moría en ese momento, se perdía. rxTandaIni antes de procesar lo que dio;
// rxTandaFin → true cuando todo está guardado (false: no se confirma y el nativo lo vuelve a dar; lo repetido se descarta por su id).
var TROZOS_MS = 20000, TANDA_MS = 60000;
function _atendido(bi, id) { var t = bi && bi._rxTanda; if (t && id) t.atendidos.add(id); }
export function rxTandaIni(bi) {
  var t = { trozos: new Map(), atendidos: new Set(), fallos: (bi && bi._rxFallos) || 0 };
  if (bi) bi._rxTanda = t;
  return t;
}
/** Un paquete de la tanda: si es un trozo, se cuenta (un mensaje que llegó entero en trozos se guarda después de juntarlo: hay que esperarlo). */
export function rxTandaTrozo(bi, p) {
  var t = bi && bi._rxTanda;
  if (!t || typeof p !== 'string' || !/"t":"[cf]"/.test(p)) return;
  try {
    var o = JSON.parse(p);
    if ((o.t !== 'c' && o.t !== 'f') || typeof o.m !== 'string' || !(o.n > 0)) return;
    var x = t.trozos.get(o.m) || { n: o.n, i: new Set() }; x.i.add(o.i); t.trozos.set(o.m, x);
  } catch (e) {}
}
async function _asentada(bi, t) {
  for (var ch = null; bi._payloadChain && ch !== bi._payloadChain;) { ch = bi._payloadChain; await ch; }
  var t0 = Date.now(), falta = function() { return Array.from(t.trozos).some(function(e) { return e[1].i.size >= e[1].n && !t.atendidos.has(e[0]); }); };
  while (falta() && Date.now() - t0 < TROZOS_MS) await new Promise(function(r) { setTimeout(r, 100); }); // (lo oculto no pasa por ahí: tope)
  await rxSavesPending();
  while (bi._rxDurable && bi._rxDurable.size) await Promise.all(Array.from(bi._rxDurable.values()));
  await vaultFlushAll(); // estados y contactos, que se agrupan 300 ms
  return (bi._rxFallos || 0) === t.fallos;
}
export function rxTandaFin(bi, t) {
  if (!bi) return Promise.resolve(false);
  var tope; // un guardado que no contesta: sin confirmar
  return Promise.race([_asentada(bi, t).catch(function() { return false; }), new Promise(function(r) { tope = setTimeout(function() { r(false); }, TANDA_MS); })])
    .then(function(ok) { clearTimeout(tope); if (bi._rxTanda === t) bi._rxTanda = null; return ok; });
}
/** La app guardó lo que el nativo le dio hasta esas marcas. */
export function rxConfirma(pl, marcas) {
  if (!pl || typeof pl.rxGuardado !== 'function') return;
  try { Promise.resolve(pl.rxGuardado(marcas)).catch(function() {}); } catch (e) {}
}
