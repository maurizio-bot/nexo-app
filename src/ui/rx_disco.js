// S-29 (22-12): el ✓✓ de lo recibido sale cuando está en el disco, venga por el camino que venga. Lo que se guarda al dibujarlo (render.js: textos por
// trozos y archivos) se apunta aquí, en el mismo registro que usa ble_receive (_rxDurable: id → promesa de true/false), y quien confirma espera.

import { rxClave, idxDe } from '../core/id_autor.js'; import { rxTelefono } from '../core/late_ts.js'; // F-201
import { vaultSyncTombs, vaultFlushAll } from '../vault/vault_manager.js';
import { rxSavesPending } from './ble_helpers.js';

// Lo atendido que no se guarda en ningún chat (acciones, control de grupo): sus ids, para confirmarlo si vuelve a llegar tras reiniciar la app.
// F-180 (S24 25-12, «Desatasco repetido 3 veces»): en un archivo y no en localStorage, que se escribe al rato: si Android mataba la app en ese
// momento, el cifrado sí recordaba la clave gastada y esta lista no; el mismo aviso volvía, y se pedía otra vez algo que ya se había atendido.
var KEY = 'nexo_rx_prot', FILE_A = 'nexo_rx_atendidos.json', ATEND_MAX = 1000;
var SENAL = /^g?cs[0-9a-f]{12}$/; // señal de llamada (calls.js, group_call.js)
var _prot = new Set(), _protLee = null, _protCola = null;
function _pl() { return (typeof window !== 'undefined' && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }
function _protCarga() {
  if (_protLee) return _protLee;
  var pl = _pl(), suma = function(txt) { var l = null; try { l = JSON.parse(txt); } catch (e) {} if (Array.isArray(l)) _prot = new Set(l.concat(Array.from(_prot))); };
  try { suma(localStorage.getItem(KEY)); } catch (e) {} // la lista de la versión anterior
  if (!pl || typeof pl.loadFromFile !== 'function') return (_protLee = Promise.resolve());
  return (_protLee = Promise.resolve(pl.loadFromFile({ filename: FILE_A })).then(function(r) { if (r && r.exists) suma(r.content); }).catch(function() { _protLee = null; })); // sin poder leerlo no se escribe encima
}
function _protGuarda() {
  if (_protCola) { _protCola.otra = true; return; }
  var c = _protCola = { otra: false };
  _protCarga().then(function() {
    c.otra = false;
    while (_prot.size > ATEND_MAX) _prot.delete(_prot.values().next().value);
    var pl = _pl(), s = JSON.stringify(Array.from(_prot));
    if (_protLee && pl && typeof pl.saveToFile === 'function') return Promise.resolve(pl.saveToFile({ filename: FILE_A, content: s })).then(function() { try { localStorage.removeItem(KEY); } catch (e) {} });
    try { localStorage.setItem(KEY, s); } catch (e) {}
  }).catch(function() {}).then(function() { _protCola = null; if (c.otra) _protGuarda(); });
}
function _protNota(id) { if (!id || _prot.has(id)) return; _prot.add(id); _protGuarda(); }
/** F-180: el otro dice que esos ids suyos no los va a mandar otra vez (son avisos suyos, o ya no los tiene): si vuelven, se confirman y no se piden. */
export function rxNoVuelve(nx, ids) { (ids || []).slice(0, 100).forEach(function(id) { if (typeof id === 'string' && id && id.length <= 80) _protNota(rxClave(nx, id)); }); }
/** F-230: algo de nx que no se guarda en ningún chat ya se atendió: si vuelve, se confirma sin pedirlo. */
export function rxHecho(nx, id) { if (id) _protNota(rxClave(nx, id)); }
function _durable(cid, id) { return typeof window.vaultMessagesDurable === 'function' ? window.vaultMessagesDurable(cid, id) : true; }

function _pide(nx, id) { return typeof window.NEXO_resyncNote === 'function' ? window.NEXO_resyncNote(nx, id, 'DUP') : null; }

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
 *  (o en un grupo que compartimos); si no, sin ✓✓ y se le pide otra vez con clave nueva: done(false, promesa de que el pedido está en el disco). */
export function rxSiLoTengo(bi, from, id, done) {
  _atendido(bi, id);
  if (typeof done !== 'function') return;
  var rk = rxClave(from, id);
  if (bi && ((bi._rxDurable && bi._rxDurable.has(rk)) || (bi._blobIn && bi._blobIn.has(rk)) || _retenido(bi, id, rk))) { rxTrasGuardar(bi, id, done, from); return; }
  _protCarga().then(function() {
    // F-230 (28-12): una señal de llamada no se guarda en ningún chat, tampoco en el de quien la mandó: pedirla no la trae. Se confirma y ya
    if (SENAL.test(String(id))) { _protNota(rk); done(true); return; }
    if (_prot.has(rk) || _prot.has(id)) done(true); else _enChat(bi, from, id, done);
  });
}
function _enChat(bi, from, id, done) {
  var pedido = null; // F-230
  var nx = String(from || '').toLowerCase().trim(), chats = [nx], gs = bi && bi.groups;
  var hd = /_hd$/.test(String(id)), mid = hd ? String(id).slice(0, -3) : id; // el vídeo en HD mejora el mensaje de su previa: no tiene uno suyo
  if (/^gm/.test(String(id)) && gs && typeof gs.all === 'function') gs.all().forEach(function(g) { if (g && (g.members || []).indexOf(nx) >= 0) chats.push(g.id); });
  chats.reduce(function(p, cid) {
    return p.then(function(en) {
      return en || window.vaultLoadMessages(cid).then(function(l) { var m = (l || [])[idxDe(l || [], mid, nx)]; if (m && (m._own || (cid !== nx && m.senderNexoId && String(m.senderNexoId).toLowerCase() !== nx && !m.hist))) m = null; // SEG-M5b: uno de otro con su id no es el suyo
      if (m && !m.attachmentRef && !m.attachmentPayload && !m.deleted && !m.attQuitado && String(m.content).indexOf('"payload":"cita"') >= 0) m = null; return m ? { cid: cid, m: m } : null; }, function() { return null; });
    });
  }, Promise.resolve(null)).then(function(en) {
    if (en && (!hd || en.m.onceSeen || en.m.attQuitado || en.m.deleted || (en.m.attachmentMeta || {}).hd)) return Promise.resolve(_durable(en.cid, en.m.msgId || mid)).then(function(ok) { if (!ok && !hd) pedido = _pide(nx, id); return ok; });
    if (hd) return !en; // sin su previa: se borró, no hay qué mejorar; con ella y sin el HD: que lo mande otra vez
    // lo borré yo (o caducó): lo tuve; pedirlo otra vez lo haría volver al chat
    return Promise.all(chats.map(vaultSyncTombs)).then(function(l) {
      if (l.some(function(t) { return t.some(function(x) { return x === id || x === id + '|' + nx || (String(x).indexOf(id + '|') === 0 && !/\|(~|nx[0-9a-z]{8})$/.test(x)); }); })) return true;
      console.warn('[ACK] ' + id + ' llega repetido y no está guardado: no se confirma y se pide otra vez'); // i18n-ok: registro
      pedido = _pide(nx, id);
      return false;
    });
  }).then(function(ok) { done(ok === true, pedido); }, function() { done(false); });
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
/** Un paquete de internet que da el nativo (tn = { t: su tanda, ev: su sobre, at: cuándo se mandó }). Un mensaje que llegó entero en trozos se
 *  guarda después de juntarlo: se cuentan, para esperarlo (los ocultos, q:1, no se guardan en un chat). true: es un trozo y espera a que la tanda
 *  esté recogida (rxTandaTrozos). F-168: entrando de uno en uno, medio intento viejo tapaba al nuevo entero, o al revés. Lo que llega en vivo de un
 *  envío que está esperando, espera con él. */
export function rxTandaRed(bi, tn, nx, p) {
  var t = (tn && tn.t) || _abierta(bi, 'red'), o = t && t.abierta ? _trozo(p) : null;
  if (!o || (!(tn && tn.t) && !t.trozos.has(nx + '|' + o.m))) return false;
  var at = (tn && tn.at) || Date.now();
  _apunta(t, o, nx, tn && tn.ev, at).items.push({ i: o.i, nx: nx, p: p, at: at, ts: rxTelefono(tn) || Date.now() });
  return true;
}
/** Recogida la tanda: de cada envío entra UN intento, el último que esté entero o, si no hay, el más nuevo (y antes, aquel del que sigue: ra). */
export function rxTandaTrozos(t) {
  t.trozos.forEach(function(x) {
    var l = Array.from(x.ints.values()), nuevo = function(m, y) { return !m || y.at >= m.at ? y : m; };
    var ent = l.filter(_lleno).reduce(nuevo, null), y = ent || l.reduce(nuevo, null), fila = [];
    while (y && fila.indexOf(y) < 0) { fila.unshift(y); var ra = y.ra; y = ra === null ? null : l.filter(function(z) { return z.a === ra; }).reduce(nuevo, null); }
    fila.forEach(function(z) { z.items.sort(function(a, b) { return a.i - b.i; }).forEach(function(it) {
      try { t.bi._onNetPayload(it.nx, it.p, false, null, { guardado: !!ent, at: it.at, ts: it.ts }); } catch (e) { console.warn('[NET] Trozo guardado por el teléfono sin procesar: ' + ((e && e.message) || e)); } // i18n-ok: registro
    }); z.items = []; });
    l.forEach(function(z) { z.items = []; });
  });
}
function _trozo(p) {
  if (typeof p !== 'string' || !/"t":"[cf]"/.test(p)) return null;
  try { var o = JSON.parse(p); return (o.t === 'c' || o.t === 'f') && typeof o.m === 'string' && o.n > 0 ? o : null; } catch (e) { return null; }
}
// Por quien lo manda y su id: otro con el mismo id no tapa ni completa el suyo
function _apunta(t, o, nx, ev, at) {
  var kx = (nx || '') + '|' + o.m, x = t.trozos.get(kx) || { id: o.m, ints: new Map(), q: false, evs: new Set() }, k = (o.a || '') + '/' + o.n; // F-168: cada intento por su cuenta
  var y = x.ints.get(k) || { a: o.a || '', n: o.n, i: new Set(), ra: null, at: Infinity, items: [] };
  y.i.add(o.i); y.at = Math.min(y.at, at || 0); if (o.i === 0 && o.ro !== undefined) y.ra = String(o.ra || '');
  x.ints.set(k, y); if (ev) x.evs.add(ev); if (o.q === 1) x.q = true;
  t.trozos.set(kx, x);
  return y;
}
/** Un paquete del buzón del nativo (source closed/frozen): su tanda empieza en el primero y acaba en el que trae la marca (caja). */
export function rxTandaCaja(bi, data) {
  if (!data || (data.source !== 'closed' && data.source !== 'frozen')) return null;
  var t = _abierta(bi, 'caja') || rxTandaIni(bi, 'caja');
  var o = data.entero === true ? _trozo(data.content) : null; if (o) _apunta(t, o); return t; // F-37: un archivo que el nativo tenía entero (con su ✓✓): hasta tenerlo guardado no se confirma
}
function _lleno(y) { return y.i.size >= y.n; }
function _entero(x) { return Array.from(x.ints.values()).some(_lleno); }
// Envíos de la tanda a los que les faltan trozos, con menos de un día desde la primera vez que se dieron (en disco: la cuenta sigue al reabrir)
var KEY_M = 'nexo_rx_medias', MEDIAS_MS = 24 * 3600 * 1000;
function _medias(t) {
  var v = {}, now = Date.now(), l = [];
  try { v = JSON.parse(localStorage.getItem(KEY_M)) || {}; } catch (e) {}
  var s0 = JSON.stringify(v);
  Object.keys(v).forEach(function(id) { if (!(now - v[id] < 3 * MEDIAS_MS)) delete v[id]; });
  t.trozos.forEach(function(x, id) {
    if (x.q || _entero(x) || t.atendidos.has(x.id) || t.fallidos.has(x.id)) { delete v[id]; return; }
    if (!v[id] || v[id] > now) v[id] = now;
    if (now - v[id] < MEDIAS_MS) l.push(x);
  });
  if (JSON.stringify(v) !== s0) { try { localStorage.setItem(KEY_M, JSON.stringify(v)); } catch (e) {} }
  return l;
}
// F-168: envíos enteros sin noticia de si se guardaron (o que no se pudieron abrir). Los que vinieron por internet se quedan ellos solos en el
// nativo; a la 3.ª vez se sueltan. Devuelve si hay alguno que no se sabe de qué sobre salió (entonces espera toda la tanda, como antes)
var KEY_D = 'nexo_rx_dudas';
function _dudas(t) {
  var v = {}, now = Date.now(), sin = false;
  try { v = JSON.parse(localStorage.getItem(KEY_D)) || {}; } catch (e) {}
  var s0 = JSON.stringify(v);
  Object.keys(v).forEach(function(id) { if (!(Array.isArray(v[id]) && now - v[id][1] < 3 * MEDIAS_MS)) delete v[id]; });
  t.trozos.forEach(function(x, id) {
    if (t.atendidos.has(x.id) || !(t.fallidos.has(x.id) || (!x.q && _entero(x)))) { delete v[id]; return; }
    if (!x.evs.size) { sin = true; return; }
    var n = ((v[id] || [])[0] || 0) + 1;
    if (n >= VUELTAS) { delete v[id]; console.warn('[NET] ' + x.id + ': ' + n + ' veces sin poder guardarlo: el teléfono ya no lo conserva'); return; } // i18n-ok: registro
    v[id] = [n, now]; x.evs.forEach(function(e) { t.quedan.push(e); });
  });
  if (JSON.stringify(v) !== s0) { try { localStorage.setItem(KEY_D, JSON.stringify(v)); } catch (e) {} }
  return sin;
}
async function _asentada(t) {
  var bi = t.bi;
  for (var ch = null; bi._payloadChain && ch !== bi._payloadChain;) { ch = bi._payloadChain; await ch; }
  var t0 = Date.now(), falta = function() { return Array.from(t.trozos).some(function(e) { return !e[1].q && _entero(e[1]) && !t.atendidos.has(e[1].id) && !t.fallidos.has(e[1].id); }); };
  while (falta() && Date.now() - t0 < TROZOS_MS) await new Promise(function(r) { setTimeout(r, 100); });
  var duda = false;
  if ((await Promise.all(t.esperas)).some(function(ok) { return ok !== true; })) duda = true;
  await rxSavesPending();
  while (bi._rxDurable && bi._rxDurable.size) await Promise.all(Array.from(bi._rxDurable.values()));
  await vaultFlushAll(); // estados y contactos, que se agrupan 300 ms
  if ((bi._rxFallos || 0) !== t.fallos) { t.por = 'el disco no guardó'; return false; } // el disco falló: nunca se confirma; i18n-ok: registro
  // F-73b: medio envío en trozos (el resto no ha llegado) está solo en la memoria de la app: el nativo conserva su parte, como mucho un día
  // F-125: por internet se confirma lo demás de la tanda y se dice qué sobres siguen (los de ese medio envío). Antes no se confirmaba nada en
  // 24 h: lo guardado llegaba a su tope y, lleno, el nativo ya no guardaba ni confirmaba lo que llegaba con la app cerrada
  var medias = _medias(t);
  if (medias.some(function(x) { return !x.evs.size; })) { t.por = 'medio envío'; return false; } // i18n-ok: registro
  t.quedan = []; medias.forEach(function(x) { x.evs.forEach(function(e) { t.quedan.push(e); }); });
  if (_dudas(t)) duda = true;
  // Sin noticia de si algo se guardó, se vuelve a mirar en la próxima tanda; a la 3.ª se confirma, para que algo
  // que no va a llegar nunca no llene el disco del nativo (lleno, deja de recibir)
  var solo = Array.from(t.puntos).some(function(id) { return _retenido(bi, id, null, true); }), una = bi._rxUna || (bi._rxUna = {});
  if (!duda && !solo) { _vueltas(t.via, 0); return true; }
  t.por = duda ? 'no se sabe si algo se guardó' : 'algo está solo en memoria'; // i18n-ok: registro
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
  return Promise.race([_asentada(t).catch(function() { return false; }), new Promise(function(r) { tope = setTimeout(function() { t.por = 'el disco no contesta'; r(false); }, TANDA_MS); })]) // i18n-ok: registro
    .then(function(ok) { clearTimeout(tope); _tandas.delete(t); return ok; });
}
/** La app guardó lo que el nativo le dio hasta esas marcas. */
export function rxConfirma(pl, marcas) {
  if (!pl || typeof pl.rxGuardado !== 'function') return;
  try { Promise.resolve(pl.rxGuardado(marcas)).catch(function() {}); } catch (e) {}
}
