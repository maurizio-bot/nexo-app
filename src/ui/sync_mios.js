/**
 * F-24 (#46) — LO MÍO QUE PERDÍ YO en un chat 1 a 1 y el otro sí tiene. La sincronía (ble_sync.js) solo manda cada quien lo SUYO, así que un
 * texto mío que se perdió en mi teléfono no volvía nunca, y nadie lo decía.
 *  1. Mi teléfono guarda aparte la huella de cada texto que escribí (vault_mios.js), al comparar los chats.
 *  2. Si el otro tiene un mensaje que yo no, y su huella es de uno mío, se lo pido: «sd» de etapa q, firmado como los demás ({ q: [huellas] }).
 *  3. Él devuelve SOLO textos que le escribí yo, por el chat (cifrado de punta a punta, oculto): { type:'nexo_act', act:'mio', it:[{ i, c }] }.
 *  4. Entra únicamente si coincide con mi huella: nadie puede ponerme en la boca algo que no escribí (ni cambiar una letra). Queda como mío, con ✓✓
 *     y con su hora. Lo que borré no se pide ni entra.
 * Una versión anterior ignora la etapa q: con ella todo sigue como antes. Fuera: archivos, y lo que se perdió antes de tener huellas.
 */
import { _normId } from './ble_ack_shared.js';
import { syncFp } from '../core/sync_fp.js';
import { miosApunta, miosPerdidos, miosEsMio } from '../vault/vault_mios.js';
import { vaultSyncTombs } from '../vault/vault_manager.js';
// [pegamento] el envío oculto y el aviso llegan desde chat_actions.js (sin importar send.js: ble_sync.js carga esto y las pruebas sueltas a él)
var _sendTextTo = null, _avisa = null;
export function miosUse(envia, avisa) { _sendTextTo = envia; _avisa = avisa; }

var PIDE_MAX = 50, PIDE_GAP_MS = 10 * 60000, PIDE_CAP_MS = 24 * 3600000, NO_MS = 30 * 86400000, PED_KEY = 'nexo_mios_pedido', PED_MAX = 1000, DA_GAP_MS = 5 * 60000, TXT_MAX = 100 * 1024, PARTE = 200 * 1024, NX_RE = /^nx[0-9a-z]{8}$/, ID_RE = /^msg_?(\d{13})/;
var _pedido = null, _dado = new Map(); // nx|huella → { at, w } de lo pedido (en el teléfono, sin nada del contenido) · → cuándo se devolvió (en memoria)

// Lo pedido espera 10 min, 20, 40… hasta 24 h antes de pedirse otra vez; lo que vino y no coincide, 30 días (un texto editado que el otro no
// llegó a cambiar volvería igual cada vez). Se guarda: al reiniciar la app no se empieza de nuevo.
function _ped() {
  if (_pedido) return _pedido;
  _pedido = new Map();
  try { (JSON.parse(window.localStorage.getItem(PED_KEY) || '[]') || []).forEach(function(x) { if (Array.isArray(x) && typeof x[0] === 'string' && x[1] > 0 && x[2] > 0) _pedido.set(x[0], { at: Number(x[1]), w: Math.min(Number(x[2]), NO_MS) }); }); } catch (e) {}
  return _pedido;
}
function _pedGuarda() {
  var out = []; while (_pedido.size > PED_MAX) _pedido.delete(_pedido.keys().next().value);
  _pedido.forEach(function(p, k) { out.push([k, p.at, p.w]); });
  try { window.localStorage.setItem(PED_KEY, JSON.stringify(out)); } catch (e) {}
}
function _pedPon(k, now, w) { _ped().delete(k); _pedido.set(k, { at: now, w: w }); }

function _toca(map, k, gap, now) {
  if (now - (map.get(k) || 0) < gap) return false;
  map.delete(k); map.set(k, now); if (map.size > 2000) map.delete(map.keys().next().value);
  return true;
}
// El texto que lleva huella (null: archivo, oculto, vacío o eliminado)
function _texto(m, isAtt) { var c = m && !m.hidden && !m.deleted && !m.onceSeen && !isAtt(m) ? (m.content || m.text || '') : ''; return typeof c === 'string' && c && c.length <= TXT_MAX ? c : null; }

export function miosAnota(nx, items, isAtt) {
  return miosApunta(nx, items.map(function(x) { return { fp: x.fp, id: x.id, ts: x.ts, m: x.m, txt: x.m && x.m._own === true ? _texto(x.m, isAtt) : null }; }));
}
/** Tras comparar: de lo que el otro tiene y yo no, pide lo que es mío. */
export function miosPide(ack, deviceId, nx, sess, S, dayList, theirs) {
  if (S.raw && S.raw._nxPend) return Promise.resolve(0); // el chat no se pudo leer ahora: nada está «perdido»
  var tengo = {}, faltan = [];
  (S.items || []).forEach(function(x) { tengo[x.fp] = 1; });
  (S.raw || []).forEach(function(m) { var id = m && (m.msgId || m.messageId); if (id) tengo[syncFp(id)] = 1; });
  dayList.forEach(function(d) { (theirs[d] || []).forEach(function(fp) { if (typeof fp === 'string' && !tengo[fp]) faltan.push(fp); }); });
  if (!faltan.length) return Promise.resolve(0);
  return miosPerdidos(nx, faltan).then(function(l) {
    sess.mios = l.length; // F-80b: él puede cubrir esto (aunque ahora no toque pedirlo)
    var now = Date.now(), q = l.filter(function(fp) { var p = _ped().get(nx + '|' + fp); return !p || now - p.at >= p.w || p.at > now + 60000; }).slice(0, PIDE_MAX);
    if (!q.length) return 0;
    console.log('[SYNC] ' + nx + ': perdí ' + l.length + ' texto(s) míos que él sí tiene: le pido ' + q.length); // i18n-ok: registro
    return ack._syncSend(deviceId, nx, sess, 'q', sess.role === 'A' ? 0 : 1, { q: q }).then(function(ok) {
      if (ok) { q.forEach(function(fp) { var k = nx + '|' + fp, p = _ped().get(k); _pedPon(k, now, p ? Math.min(p.w * 2, PIDE_CAP_MS) : PIDE_GAP_MS); }); _pedGuarda(); }
      return ok ? q.length : 0;
    });
  });
}
/** El otro perdió textos SUYOS que yo recibí: se los devuelvo (solo lo que escribió él, y solo a él). */
export function miosDa(nx, body, isAtt) {
  var q = {}, now = Date.now(), n = 0;
  (Array.isArray(body && body.q) ? body.q.slice(0, PIDE_MAX) : []).forEach(function(fp) { if (/^[0-9a-f]{8}$/.test(fp)) { q[fp] = 1; n++; } });
  if (!n || typeof _sendTextTo !== 'function' || typeof window.vaultLoadMessages !== 'function') return Promise.resolve(0);
  return window.vaultLoadMessages(nx).then(function(msgs) {
    var partes = [], cur = [], size = 0, total = 0;
    (msgs || []).forEach(function(m) {
      var id = m && (m.msgId || m.messageId), fp = id ? syncFp(id) : '';
      if (!q[fp] || m._own || (m.senderNexoId && _normId(m.senderNexoId) !== nx)) return;
      var c = _texto(m, isAtt);
      if (!c || !_toca(_dado, nx + '|' + fp, DA_GAP_MS, now)) return;
      delete q[fp]; total++;
      if (cur.length && size + c.length > PARTE) { partes.push(cur); cur = []; size = 0; }
      cur.push({ i: id, c: c }); size += c.length;
    });
    if (cur.length) partes.push(cur);
    partes.forEach(function(it) { _sendTextTo(nx, JSON.stringify({ type: 'nexo_act', act: 'mio', it: it }), '', true); });
    if (total) console.log('[SYNC] ' + nx + ': perdió ' + total + ' texto(s) suyos que yo tengo: se los devuelvo'); // i18n-ok: registro
    return total;
  });
}
/** Llega lo que pedí: entra solo lo que de verdad escribí yo. */
export function miosLlega(from, act) {
  var nx = _normId(from), it = Array.isArray(act && act.it) ? act.it.slice(0, PIDE_MAX) : [], now = Date.now();
  if (!NX_RE.test(nx) || !it.length || typeof window.vaultAppendMessage !== 'function') return Promise.resolve(0);
  return Promise.all([window.vaultLoadMessages(nx), vaultSyncTombs(nx)]).then(function(r) {
    var tengo = {}, no = 0, n = 0, dsp = null, p = Promise.resolve();
    if (r[0] && r[0]._nxPend) return 0; // el chat no se pudo leer ahora: puede que lo tenga
    try { dsp = typeof window.NEXO_disappearOf === 'function' ? window.NEXO_disappearOf(nx) : null; } catch (e) {}
    (r[0] || []).forEach(function(m) { var id = m && (m.msgId || m.messageId); if (id) tengo[id] = 1; });
    (r[1] || []).forEach(function(id) { tengo[id] = 1; });
    it.forEach(function(o) {
      var id = o && typeof o.i === 'string' && o.i.length <= 60 ? o.i : '', ts = Number((ID_RE.exec(id) || [])[1]) || 0;
      if (!ts || typeof o.c !== 'string' || !o.c || o.c.length > TXT_MAX || tengo[id]) return;
      if (dsp && ts >= dsp.ts && now - ts >= dsp.ttl) return; // temporal vencido
      tengo[id] = 1;
      p = p.then(function() { return miosEsMio(nx, syncFp(id), id, o.c); }).then(function(ok) {
        if (!ok) { no++; _pedPon(nx + '|' + syncFp(id), now, NO_MS); return; }
        return window.vaultAppendMessage(nx, { msgId: id, messageId: id, contactNexoId: nx, content: o.c, _own: true, status: 'delivered', timestamp: ts, seq: 0, recuperado: 1 }).then(function(g) { if (g) n++; });
      }).catch(function(e) { console.warn('[SYNC] ' + nx + ': ' + id + ' recuperado, sin guardar: ' + (e && e.message)); }); // i18n-ok: registro
    });
    return p.then(function() {
      if (no) _pedGuarda();
      if (no) console.warn('[SYNC] ' + nx + ': ' + no + ' texto(s) que dice que son míos no coinciden con lo que escribí: descartados'); // i18n-ok: registro
      if (!n) return 0;
      console.log('[SYNC] ' + nx + ': recuperé ' + n + ' mensaje(s) míos que había perdido (él los tenía)'); // i18n-ok: registro
      try { window.dispatchEvent(new CustomEvent('nexo:vault:messagesLoaded', { detail: { contactId: nx, history: 1 } })); } catch (e) {}
      if (typeof _avisa === 'function') _avisa(n);
      return n;
    });
  }).catch(function(e) { console.warn('[SYNC] ' + nx + ' (lo mío): ' + (e && e.message)); return 0; });
}
