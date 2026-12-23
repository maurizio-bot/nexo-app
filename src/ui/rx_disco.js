// S-29 (22-12): el ✓✓ de lo recibido sale cuando está en el disco, venga por el camino que venga. Lo que se guarda al dibujarlo (render.js: textos por
// trozos y archivos) se apunta aquí, en el mismo registro que usa ble_receive (_rxDurable: id → promesa de true/false), y quien confirma espera.

import { rxClave, idxDe } from '../core/id_autor.js';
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
  (bi._rxFallo || (bi._rxFallo = new Set())).add(k); bi._rxFallos = (bi._rxFallos || 0) + 1;
  if (bi._receivedMessageIds) bi._receivedMessageIds.delete(k);
  console.warn('[ACK] ' + id + ' sin guardar en el disco: no se confirma (el reenvío lo guarda)'); // i18n-ok: registro
}
export function rxFallo(id, bi, de) {
  bi = bi || (typeof window !== 'undefined' ? window.bleInterface : null);
  return !!(id && bi && bi._rxFallo && bi._rxFallo.has(rxClave(de, id)));
}
/** done(true) cuando id esté en el disco (o ya, si no es algo que se guarde); done(false) si no se pudo: sin ✓✓, y el reenvío entra como nuevo. */
export function rxTrasGuardar(bi, id, done, de) {
  _atendido(bi, id);
  if (typeof done !== 'function') return;
  var k = rxClave(de, id), w = bi && bi._rxDurable && bi._rxDurable.get(k);
  if (!w) {
    var j = bi && bi._blobIn && bi._blobIn.get(k);
    if (j) { rxTandaEspera(bi, j.enDisco); j.hechos.push(done); return; } // solo llegó el puntero: cuando su archivo esté bajado y guardado
    if (_retenido(bi, id, k)) { rxTandaPunto(bi, id); done(false); return; } // retenido (su clave cambió): solo en memoria, o ya ni eso (había más de 50)
    if (rxFallo(id, bi, de)) { done(false); return; }
    _protNota(k); done(true); return;
  }
  w.then(done);
}
/** Llega repetido (su clave ya se gastó) y no se sabe si se guardó: la app pudo morir entre abrirlo y guardarlo. Solo se confirma si está en el chat
 *  (o en un grupo que compartimos); si no, sin ✓✓ y se le pide otra vez con clave nueva. */
export function rxSiLoTengo(bi, from, id, done) {
  _atendido(bi, id);
  if (typeof done !== 'function') return;
  var rk = rxClave(from, id);
  if (bi && ((bi._rxDurable && bi._rxDurable.has(rk)) || (bi._blobIn && bi._blobIn.has(rk)) || _retenido(bi, id, rk))) { rxTrasGuardar(bi, id, done, from); return; }
  if (_protL().indexOf(rk) >= 0 || _protL().indexOf(id) >= 0) { done(true); return; }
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

// F-73 (22-12): lo que el nativo recibió por la app (con su ✓✓ dada) sigue en SU disco hasta que la app diga que ya está en el de ella
// (rxGuardado). Antes lo borraba al dárselo: si la app moría en ese momento, se perdía. Una TANDA es lo que dio de una vez (via 'red' =
// internet, 'caja' = buzón de Bluetooth/Wi-Fi): rxTandaIni antes de procesarla; rxTandaFin → true cuando todo está guardado (false: no se
// confirma y el nativo lo vuelve a dar; lo repetido se descarta por su id).
var TROZOS_MS = 20000, TANDA_MS = 60000, VUELTAS = 3;
var _tandas = new Set();
function _atendido(bi, id) { if (id) _tandas.forEach(function(t) { if (t.bi === bi) t.atendidos.add(id); }); }
/** El envío id (en trozos) ya se procesó: ok = guardado o no hay nada que guardar; si no, no se pudo abrir (no se espera más, pero no se confirma aún). */
export function rxTandaListo(bi, id, ok) { if (ok) _atendido(bi, id); else if (id) _tandas.forEach(function(t) { if (t.bi === bi) t.fallidos.add(id); }); }
/** La tanda no se confirma sin esto (p: promesa de true) en el disco: el puntero de un archivo por bajar. */
export function rxTandaEspera(bi, p) { if (p) _tandas.forEach(function(t) { if (t.bi === bi) t.esperas.push(p); }); }
/** De id solo hay algo en memoria (retenido: su clave cambió): si la app muere, se pierde. */
export function rxTandaPunto(bi, id) { if (id) _tandas.forEach(function(t) { if (t.bi === bi) t.puntos.add(id); }); }
// k: de su autor (rxClave); sin ella, de quien sea
// sinDisco: solo los que no están guardados en rx_retenidos.js (F-73b)
function _retenido(bi, id, k, sinDisco) {
  if (!bi) return false;
  var disco = (sinDisco && bi._heldDisco) || new Set();
  var es = function(x) { return !disco.has(x) && (k ? x === k : x.slice(x.indexOf('|') + 1) === id); };
  return (bi._held || []).some(function(h) { return es(rxClave(h.nx, h.id)); }) || Array.from(bi._heldFuera || []).some(es);
}
// Vueltas sin confirmar, por vía. En disco: el buzón de la app cerrada se da una sola vez por arranque, y en memoria nunca llegaba a la 3.ª
var KEY_V = 'nexo_rx_vueltas';
function _vueltas(via, n) {
  var v = {}; try { v = JSON.parse(localStorage.getItem(KEY_V)) || {}; } catch (e) {}
  if (n !== undefined && (v[via] || 0) !== n) { v[via] = n; try { localStorage.setItem(KEY_V, JSON.stringify(v)); } catch (e) {} }
  return v[via] || 0;
}
export function rxTandaIni(bi, via) {
  var t = { bi: bi, via: via, abierta: true, trozos: new Map(), atendidos: new Set(), fallidos: new Set(), puntos: new Set(), esperas: [], fallos: (bi && bi._rxFallos) || 0 };
  _tandas.add(t);
  return t;
}
function _abierta(bi, via) { var x = null; _tandas.forEach(function(t) { if (t.bi === bi && t.via === via && t.abierta) x = t; }); return x; }
/** Un paquete de internet: la tanda que se está recogiendo, o null. Un mensaje que llegó entero en trozos se guarda después de juntarlo: se
 *  cuentan, para esperarlo (los ocultos, q:1, no se guardan en un chat). */
export function rxTandaRed(bi, p) {
  return _cuenta(_abierta(bi, 'red'), p);
}
function _cuenta(t, p) {
  if (!t || typeof p !== 'string' || !/"t":"[cf]"/.test(p)) return t;
  try {
    var o = JSON.parse(p);
    if ((o.t !== 'c' && o.t !== 'f') || typeof o.m !== 'string' || !(o.n > 0)) return t;
    var x = t.trozos.get(o.m) || { n: o.n, i: new Set(), q: false, evs: new Set() };
    x.i.add(o.i); if (t.ev) x.evs.add(t.ev); if (o.q === 1) x.q = true; t.trozos.set(o.m, x);
  } catch (e) {}
  return t;
}
/** Un paquete del buzón del nativo (source closed/frozen): su tanda empieza en el primero y acaba en el que trae la marca (caja). */
export function rxTandaCaja(bi, data) {
  if (!data || (data.source !== 'closed' && data.source !== 'frozen')) return null;
  var t = _abierta(bi, 'caja') || rxTandaIni(bi, 'caja');
  return data.entero === true ? _cuenta(t, data.content) : t; // F-37: un archivo que el nativo tenía entero (con su ✓✓): hasta tenerlo guardado no se confirma
}
// Envíos de la tanda a los que les faltan trozos, con menos de un día desde la primera vez que se dieron (en disco: la cuenta sigue al reabrir)
var KEY_M = 'nexo_rx_medias', MEDIAS_MS = 24 * 3600 * 1000;
function _medias(t) {
  var v = {}, now = Date.now(), l = [];
  try { v = JSON.parse(localStorage.getItem(KEY_M)) || {}; } catch (e) {}
  var s0 = JSON.stringify(v);
  Object.keys(v).forEach(function(id) { if (!(now - v[id] < 3 * MEDIAS_MS)) delete v[id]; });
  t.trozos.forEach(function(x, id) {
    if (x.q || x.i.size >= x.n || t.atendidos.has(id) || t.fallidos.has(id)) { delete v[id]; return; }
    if (!v[id] || v[id] > now) v[id] = now;
    if (now - v[id] < MEDIAS_MS) l.push(x);
  });
  if (JSON.stringify(v) !== s0) { try { localStorage.setItem(KEY_M, JSON.stringify(v)); } catch (e) {} }
  return l;
}
async function _asentada(t) {
  var bi = t.bi;
  for (var ch = null; bi._payloadChain && ch !== bi._payloadChain;) { ch = bi._payloadChain; await ch; }
  var t0 = Date.now(), falta = function() { return Array.from(t.trozos).some(function(e) { return !e[1].q && e[1].i.size >= e[1].n && !t.atendidos.has(e[0]) && !t.fallidos.has(e[0]); }); };
  while (falta() && Date.now() - t0 < TROZOS_MS) await new Promise(function(r) { setTimeout(r, 100); });
  var duda = falta() || Array.from(t.fallidos).some(function(id) { return t.trozos.has(id) && !t.atendidos.has(id); });
  if ((await Promise.all(t.esperas)).some(function(ok) { return ok !== true; })) duda = true;
  await rxSavesPending();
  while (bi._rxDurable && bi._rxDurable.size) await Promise.all(Array.from(bi._rxDurable.values()));
  await vaultFlushAll(); // estados y contactos, que se agrupan 300 ms
  if ((bi._rxFallos || 0) !== t.fallos) return false; // el disco falló: nunca se confirma
  // F-73b: medio envío en trozos (el resto no ha llegado) está solo en la memoria de la app: el nativo conserva su parte, como mucho un día
  // F-125: por internet se confirma lo demás de la tanda y se dice qué sobres siguen (los de ese medio envío). Antes no se confirmaba nada en
  // 24 h: lo guardado llegaba a su tope y, lleno, el nativo ya no guardaba ni confirmaba lo que llegaba con la app cerrada
  var medias = _medias(t);
  if (medias.some(function(x) { return !x.evs.size; })) return false;
  t.quedan = []; medias.forEach(function(x) { x.evs.forEach(function(e) { t.quedan.push(e); }); });
  // Sin noticia de si algo se guardó, se vuelve a mirar en la próxima tanda; a la 3.ª se confirma, para que algo
  // que no va a llegar nunca no llene el disco del nativo (lleno, deja de recibir)
  var solo = Array.from(t.puntos).some(function(id) { return _retenido(bi, id, null, true); }), una = bi._rxUna || (bi._rxUna = {});
  if (!duda && !solo) { _vueltas(t.via, 0); return true; }
  // lo que solo está en memoria cuenta una vez por arranque: mientras la app vive, sigue ahí
  if (!duda && una[t.via]) return false;
  una[t.via] = true;
  var v = _vueltas(t.via) + 1;
  _vueltas(t.via, v < VUELTAS ? v : 0);
  return v >= VUELTAS;
}
export function rxTandaFin(t) {
  t.abierta = false;
  if (!t.bi) { _tandas.delete(t); return Promise.resolve(false); }
  var tope; // un guardado que no contesta: sin confirmar
  return Promise.race([_asentada(t).catch(function() { return false; }), new Promise(function(r) { tope = setTimeout(function() { r(false); }, TANDA_MS); })])
    .then(function(ok) { clearTimeout(tope); _tandas.delete(t); return ok; });
}
/** La app guardó lo que el nativo le dio hasta esas marcas. */
export function rxConfirma(pl, marcas) {
  if (!pl || typeof pl.rxGuardado !== 'function') return;
  try { Promise.resolve(pl.rxGuardado(marcas)).catch(function() {}); } catch (e) {}
}
