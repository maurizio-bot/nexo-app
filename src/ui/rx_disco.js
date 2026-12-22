// S-29 (22-12): el ✓✓ de lo recibido sale cuando está en el disco, venga por el camino que venga. Lo que se guarda al dibujarlo (render.js: textos por
// trozos y archivos) se apunta aquí, en el mismo registro que usa ble_receive (_rxDurable: id → promesa de true/false), y quien confirma espera.

import { rxClave, idxDe } from '../core/id_autor.js';
import { vaultSyncTombs } from '../vault/vault_manager.js';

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
  var de = msg.senderNexoId || msg.from || msg.sender || cid;
  if (bi._rxDurable && bi._rxDurable.has(rxClave(de, id))) { p.catch(function() {}); return; }
  rxApunta(bi, id, p.then(function(saved) {
    return saved == null ? true : _durable(cid, saved.msgId || id); // null: rechazado a propósito (forma de protocolo): se confirma como siempre
  }), de);
}
/** p: promesa de true cuando id esté en el disco. */
export function rxApunta(bi, id, p, de) {
  var m = bi._rxDurable || (bi._rxDurable = new Map()), k = rxClave(de, id);
  if (bi._rxFallo) bi._rxFallo.delete(k); // se está guardando otra vez
  var q = p.then(function(ok) { return ok === true; }, function() { return false; });
  m.set(k, q);
  q.then(function(ok) { if (m.get(k) === q) m.delete(k); rxMarca(bi, id, ok, de); });
}
/** Resultado de guardar id. Si falló: el reenvío entra como nuevo, y se guarda aunque su burbuja ya esté dibujada (render.js mira rxFallo). */
export function rxMarca(bi, id, ok, de) {
  var k = rxClave(de, id);
  if (ok) { if (bi._rxFallo) bi._rxFallo.delete(k); return; }
  (bi._rxFallo || (bi._rxFallo = new Set())).add(k);
  if (bi._receivedMessageIds) bi._receivedMessageIds.delete(k);
  console.warn('[ACK] ' + id + ' sin guardar en el disco: no se confirma (el reenvío lo guarda)'); // i18n-ok: registro
}
export function rxFallo(id, bi, de) {
  bi = bi || (typeof window !== 'undefined' ? window.bleInterface : null);
  return !!(id && bi && bi._rxFallo && bi._rxFallo.has(rxClave(de, id)));
}
/** done(true) cuando id esté en el disco (o ya, si no es algo que se guarde); done(false) si no se pudo: sin ✓✓, y el reenvío entra como nuevo. */
export function rxTrasGuardar(bi, id, done, de) {
  if (typeof done !== 'function') return;
  var k = rxClave(de, id), w = bi && bi._rxDurable && bi._rxDurable.get(k);
  if (!w) {
    var j = bi && bi._blobIn && bi._blobIn.get(k);
    if (j) { j.hechos.push(done); return; } // solo llegó el puntero: cuando su archivo esté bajado y guardado
    if (bi && (bi._held || []).some(function(h) { return h.id === id && h.nx === k.split('|')[0]; })) { done(false); return; } // retenido (su clave cambió): solo en memoria
    if (bi && bi._heldFuera && bi._heldFuera.has(k)) { done(false); return; } // …y ya ni eso (había más de 50)
    if (rxFallo(id, bi, de)) { done(false); return; }
    _protNota(k); done(true); return;
  }
  w.then(done);
}
/** Llega repetido (su clave ya se gastó) y no se sabe si se guardó: la app pudo morir entre abrirlo y guardarlo. Solo se confirma si está en el chat
 *  (o en un grupo que compartimos); si no, sin ✓✓ y se le pide otra vez con clave nueva. */
export function rxSiLoTengo(bi, from, id, done) {
  if (typeof done !== 'function') return;
  if (bi && bi._rxDurable && bi._rxDurable.has(rxClave(from, id))) { rxTrasGuardar(bi, id, done, from); return; }
  if (_protL().indexOf(rxClave(from, id)) >= 0 || _protL().indexOf(id) >= 0) { done(true); return; }
  var nx = String(from || '').toLowerCase().trim(), chats = [nx], gs = bi && bi.groups;
  var hd = /_hd$/.test(String(id)), mid = hd ? String(id).slice(0, -3) : id; // el vídeo en HD mejora el mensaje de su previa: no tiene uno suyo
  if (/^gm/.test(String(id)) && gs && typeof gs.all === 'function') gs.all().forEach(function(g) { if (g && (g.members || []).indexOf(nx) >= 0) chats.push(g.id); });
  chats.reduce(function(p, cid) {
    return p.then(function(en) {
      return en || window.vaultLoadMessages(cid).then(function(l) { var m = (l || [])[idxDe(l || [], mid, nx)]; if (m && (m._own || (cid !== nx && m.senderNexoId && String(m.senderNexoId).toLowerCase() !== nx && !m.hist))) m = null; // SEG-M5b: uno de otro con su id no es el suyo
      if (m && !m.attachmentRef && !m.attachmentPayload && !m.deleted && String(m.content).indexOf('"payload":"cita"') >= 0) m = null; return m ? { cid: cid, m: m } : null; }, function() { return null; });
    });
  }, Promise.resolve(null)).then(function(en) {
    if (en && (!hd || en.m.onceSeen || en.m.deleted || (en.m.attachmentMeta || {}).hd)) return Promise.resolve(_durable(en.cid, en.m.msgId || mid)).then(function(ok) { if (!ok && !hd) _pide(nx, id); return ok; });
    if (hd) return !en; // sin su previa: se borró, no hay qué mejorar; con ella y sin el HD: que lo mande otra vez
    // lo borré yo (o caducó): lo tuve; pedirlo otra vez lo haría volver al chat
    return Promise.all(chats.map(vaultSyncTombs)).then(function(l) {
      if (l.some(function(t) { return t.some(function(x) { return x === id || x === id + '|' + nx || (String(x).indexOf(id + '|') === 0 && !/\|(~|nx[0-9a-z]{8})$/.test(x)); }); })) return true;
      console.warn('[ACK] ' + id + ' llega repetido y no está guardado: no se confirma y se pide otra vez'); // i18n-ok: registro
      _pide(nx, id);
      return false;
    });
  }).then(function(ok) { done(ok === true); }, function() { done(false); });
}
