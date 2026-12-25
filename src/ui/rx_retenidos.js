// F-73b (22-12): un mensaje RETENIDO (la clave de su autor cambió y la persona aún no la aceptó) ya está descifrado y su clave de mensaje se
// gastó: no se puede abrir otra vez. Solo en memoria, si la app moría se perdía aunque el otro tuviera su ✓✓ (la da el nativo con la app
// dormida). Ahora queda en disco (cifrado en reposo, como el chat) hasta que la acepta (se guarda en su chat) o la rechaza (se borra).
import { _chatKind, _getBLEContacts, _normId, rxSavesPending } from './ble_helpers.js';
import { rxClave, idxDe } from '../core/id_autor.js';
import { vaultFlushAll } from '../vault/vault_manager.js';
import { rxFallo } from './rx_disco.js';

var FILE = 'nexo_retenidos.json', MAX = 200, MAX_CHARS = 8000000, ASIENTA_MS = 3000, RECHAZO_MS = 7 * 86400000;
function _pl() { return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }
function _de(bi) { return bi._retDisco || (bi._retDisco = { m: null, cola: Promise.resolve() }); }
function _claves(bi) { return bi._heldDisco || (bi._heldDisco = new Set()); }

function _lee(d) {
  if (d.m) return Promise.resolve(d.m);
  var pl = _pl();
  if (!pl || typeof pl.loadFromFile !== 'function' || typeof pl.saveToFile !== 'function') return Promise.reject(new Error('sin disco'));
  return Promise.resolve(pl.loadFromFile({ filename: FILE })).then(function(r) {
    var o = null;
    if (r && r.exists && r.content) { try { o = JSON.parse(r.content); } catch (e) {} } // roto: se empieza de nuevo
    d.m = (o && typeof o === 'object' && !Array.isArray(o)) ? o : {};
    return d.m;
  });
}
// fn trabaja sobre una copia: si no se pudo escribir, lo que se cree guardado sigue siendo lo que hay en el disco
function _cambia(bi, fn) {
  var d = _de(bi);
  var p = d.cola.then(function() { return _lee(d); }).then(function(m) {
    var n = Object.assign({}, m);
    if (fn(n) === false) return false;
    var s = JSON.stringify(n);
    if (s.length > MAX_CHARS && Object.keys(n).length > Object.keys(m).length) return false; // no cabe uno más: solo en memoria, como antes
    return Promise.resolve(_pl().saveToFile({ filename: FILE, content: s })).then(function() { d.m = n; bi._heldDisco = new Set(Object.keys(n)); return true; });
  }).catch(function(e) { console.warn('[E2E] Retenidos sin guardar: ' + ((e && e.message) || e)); return false; }); // i18n-ok: registro
  d.cola = p;
  return p;
}
/** T-MEDIO: ¿es una acción sin nada que leer (sincronía, renovación de clave, reacción, diagnóstico)? Se retiene igual, pero no es un mensaje:
 *  el aviso del chat no la cuenta. */
export function retCallado(rec) {
  var tx = '';
  try { tx = rec.t === 'm' ? JSON.parse(rec.a[0].content).payload.text : rec.t === 'c' ? rec.a[1] : ''; } catch (e) {}
  var k = _chatKind(tx);
  return !!k && ((k.type === 'nexo_act' && k.act !== 'sc') || k.type === 'nexo_diag'); // sc: comentario a un estado, sí se lee
}
/** rec = { t: 'm' (paquete corto) | 'c' (texto largo) | 'f' (archivo), a: argumentos ya descifrados, sk: la clave que lo cifró } → true: en disco. */
export function retGuarda(bi, nx, id, rec) {
  if (!id || !rec || !rec.sk) return Promise.resolve(false);
  var k = rxClave(nx, id);
  return _cambia(bi, function(m) {
    if (!m[k] && Object.keys(m).length >= MAX) return false;
    m[k] = JSON.parse(JSON.stringify({ nx: nx, id: id, t: rec.t, a: rec.a, sk: rec.sk, at: Date.now() }));
  });
}
function _quita(bi, ks) { return ks.length ? _cambia(bi, function(m) { var n = 0; ks.forEach(function(k) { if (m[k]) { delete m[k]; n++; } }); return n > 0; }) : Promise.resolve(false); }
function _suyos(bi, nx) { return _de(bi).cola.then(function() { return _lee(_de(bi)); }).then(function(m) { return Object.keys(m).filter(function(k) { return m[k] && m[k].nx === nx; }); }); }

/** Apunta que se soltó (release): solo lo soltado se quita del disco. */
export function retSuelto(bi, nx, id) { if (id) (bi._retIdos || (bi._retIdos = new Set())).add(rxClave(nx, id)); }
/** Se soltaron los de nx: fuera del disco cuando estén en el suyo (el chat). Antes salen los que solo estaban en disco (en memoria caben 50, o
 *  no se había podido leer el archivo). Los que el disco no pudo guardar se quedan. */
export function retSueltos(bi, nx) {
  return _suyos(bi, nx).then(function(ks) {
    if (!ks.length) return false;
    var m = _de(bi).m, idos = bi._retIdos || (bi._retIdos = new Set()), ret = new Set((bi._held || []).map(function(h) { return rxClave(h.nx, h.id); }));
    ks = ks.filter(function(k) { return !ret.has(k); });
    ks.forEach(function(k) { if (!idos.has(k)) _suelta(bi, m[k]); });
    return new Promise(function(r) { setTimeout(r, ASIENTA_MS); }).then(rxSavesPending).then(async function() {
      while (bi._rxDurable && bi._rxDurable.size) await Promise.all(Array.from(bi._rxDurable.values()));
      await vaultFlushAll();
      return _quita(bi, ks.filter(function(k) { return m[k] && !rxFallo(m[k].id, bi, nx); }));
    });
  }).catch(function() { return false; });
}
function _contacto(nx) { return _getBLEContacts().find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; }); }
function _suelta(bi, e) {
  var c = _contacto(e.nx), ack = bi.ackSystem;
  retSuelto(bi, e.nx, e.id);
  if (bi._heldFuera) bi._heldFuera.delete(rxClave(e.nx, e.id));
  if (!c || c.publicKey !== e.sk) { console.warn('[E2E] Retenido de ' + e.nx + ' con una clave que no es la aceptada: descartado'); _quita(bi, [rxClave(e.nx, e.id)]); return; } // i18n-ok: registro
  if (e.t === 'm') bi._handlePayload(e.a[0]);
  else if (e.t === 'c') ack._dispatchChunkedMessageComplete(e.a[0], e.a[1], e.a[2], e.a[3], e.id, null, true);
  else if (e.t === 'f') ack._dispatchFileComplete(e.id, e.a[0], e.a[1], null, true);
}
// ¿Ya está en su chat (o en un grupo que compartimos)? La app murió tras aceptar y antes de quitarlo de aquí
/** T-MEDIO 2: también uno que el otro repite porque no le llegó mi ✓✓: se retiene (al aceptar, se le confirma), pero no es un mensaje nuevo */
export function retYaEsta(bi, nx, id) { return id ? _enChat(bi, { nx: nx, id: id }).catch(function() { return false; }) : Promise.resolve(false); }
function _enChat(bi, e) {
  var chats = [e.nx], gs = bi.groups;
  if (gs && typeof gs.all === 'function') gs.all().forEach(function(g) { if (g && (g.members || []).indexOf(e.nx) >= 0) chats.push(g.id); });
  return Promise.all(chats.map(function(cid) {
    return window.vaultLoadMessages(cid).then(function(l) { var x = (l || [])[idxDe(l || [], e.id, e.nx)]; return !!(x && !x._own && (cid === e.nx || !x.senderNexoId || _normId(x.senderNexoId) === e.nx)); }, function() { return false; });
  })).then(function(l) { return l.some(Boolean); });
}
/** Al arrancar: los que quedaron vuelven a estar retenidos; con su clave ya aceptada, al chat; de una clave rechazada o de quien ya no es contacto, se borran. */
export function retVuelve(bi) {
  if (bi._retOido) return;
  bi._retOido = true;
  window.addEventListener('nexo:e2e:key', function(ev) {
    var d = (ev && ev.detail) || {}, nx = _normId(d.nexoId);
    if (d.accepted) retSueltos(bi, nx);
    else if (d.rejected) _suyos(bi, nx).then(function(ks) { return _quita(bi, ks); }).catch(function() {});
  });
  window.addEventListener('nexo:ble:contactRemoved', function(ev) { // lo que no llegó a aceptar de quien ya no es contacto
    var nx = _normId((ev && ev.detail && ev.detail.nexoId) || '');
    bi._held = (bi._held || []).filter(function(h) { return h.nx !== nx || h.req; });
    _suyos(bi, nx).then(function(ks) { return _quita(bi, ks); }).catch(function() {});
  });
  var n = 0, fallos = 0;
  (function listo() {
    var gs = bi.groups; // (un sobre de grupo se atiende con la lista de grupos ya leída)
    if (!_getBLEContacts().length || !bi.localNexoId || (gs && gs.loaded === false && n < 150)) { if (++n < 600) setTimeout(listo, 200); return; } // sin contactos leídos no se decide nada
    var d = _de(bi);
    d.cola.then(function() { return _lee(d); }).then(function(m) {
      var ks = Object.keys(m), fuera = [], sueltos = new Set();
      ks.forEach(function(k) { _claves(bi).add(k); });
      return Promise.all(ks.map(function(k) {
        var e = m[k], c = e && _contacto(e.nx);
        if (!c || (c.publicKey && c.publicKey !== e.sk && !c.pendingKey) || (c.rejectedKey === e.sk && Date.now() - e.at > RECHAZO_MS)) { fuera.push(k); return null; }
        if (c.publicKey === e.sk) return _enChat(bi, e).then(function(ya) { if (ya) fuera.push(k); else { _suelta(bi, e); sueltos.add(e.nx); } });
        return retYaEsta(bi, e.nx, e.id).then(function(ya) {
          var c2 = _contacto(e.nx); if (!c2 || c2.publicKey === e.sk) return; // aceptada (o borrado) mientras se miraba el chat: ya lo suelta retSueltos
          bi._held = bi._held || [];
          if (!bi._held.some(function(h) { return h.id === e.id && h.nx === e.nx; })) bi._held.push({ nx: e.nx, release: function() { _suelta(bi, e); }, id: e.id, ts: e.at, callado: ya || retCallado(e) });
        });
      })).then(function() {
        if (ks.length) { console.log('[E2E] Retenidos en disco: ' + ks.length + ', fuera ' + fuera.length); } // i18n-ok: registro
        new Set((bi._held || []).map(function(h) { return h.nx; })).forEach(function(nx) { try { window.dispatchEvent(new CustomEvent('nexo:e2e:key', { detail: { nexoId: nx, changed: false } })); } catch (e) {} }); // el aviso de su chat, si ya está abierto
        sueltos.forEach(function(nx) { retSueltos(bi, nx); });
        return _quita(bi, fuera);
      });
    }).catch(function(e) { console.warn('[E2E] Retenidos sin leer: ' + ((e && e.message) || e)); if (++fallos < 20) setTimeout(listo, 3000); }); // i18n-ok: registro
  })();
}
