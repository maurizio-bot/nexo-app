/**
 * S3 — SINCRONÍA DE LOS CHATS DE GRUPO con el mismo comparador que los textos (dueño 02-12; la comparación está en ble_sync.js).
 * Aquí: qué entra en la comparación de un grupo, desde cuándo, y cómo viaja lo que al otro le falta.
 * - Entra todo mensaje del grupo con id «gm<13 cifras>…» que no sea oculto, desde `since` (el mayor de los dos «desde»: lo de antes de
 *   que entrara el último no se compara; el grupo puede tener cerrado el historial para los nuevos). La huella va sobre el id BASE (el
 *   que recibe lo guarda con sus 8 letras al final: «gm…_xxxxxxxx»), así es el mismo en todos los teléfonos. Lo que borré «para mí»
 *   cuenta como «lo tengo» (marcas de la sincronía, vault_messages.js).
 * - Lo que falta viaja por el chat 1 a 1 (cifrado de punta a punta, por cualquier camino) en una acción oculta
 *   { type:'nexo_act', act:'gsy', g, it:[{ i, f, ts, c, at, ap, am }] } en partes de ~250 KB (como el historial para los nuevos,
 *   group_history.js). Un adjunto de más de GSY_ATT_MAX no viaja así (sigue en el plan).
 * - Quien lo recibe (solo de un miembro, para un grupo en el que estamos los dos) lo guarda con el id que tendría, su autor y la hora
 *   de su id (la del autor), sin avisos ni «no leídos». Lo que ya tengo (por su id base) no se toca: sin duplicados. Lo de un tercero
 *   queda marcado syncBy (de quién vino), como el historial: no hay firma por mensaje (aviso de seguridad, igual que group_history.js).
 */
// [pegamento] el envío oculto 1 a 1 llega desde chat_actions.js (sin importar send.js: ble_sync.js lo usa y las pruebas sueltas lo cargan)
var _sendTextTo = null;
export function groupSyncUse(fn) { _sendTextTo = fn; }

export var GSY_ATT_MAX = 200 * 1024, GSY_PART = 250 * 1024, GSY_MAX = 500;
var NX_RE = /^nx[0-9a-z]{8}$/, GID_RE = /^gr[0-9a-z]{8}$/, GM_RE = /^gm(\d{13})[0-9a-z]{0,12}$/;

function _n(x) { return (x || '').toString().toLowerCase().trim(); }
function _base(id) { return String(id || '').replace(/_[0-9a-z]{8}$/, ''); }
function _ts(id) { var m = GM_RE.exec(_base(id)); return m ? Number(m[1]) : 0; }
function _me() { var b = typeof window !== 'undefined' ? window.bleInterface : null; return _n(b && b.localNexoId); }
function _emit(n, d) { try { window.dispatchEvent(new CustomEvent(n, { detail: d })); } catch (e) {} }

// Grupos en los que estamos los dos (sin invitaciones por aceptar, ni grupos que dejé o de los que me sacaron)
export function groupSyncShared(gs, nx) {
  var me = _me(); nx = _n(nx);
  if (!gs || typeof gs.all !== 'function' || !me || !NX_RE.test(nx)) return [];
  return gs.all().filter(function(g) { var m = (g && g.members) || []; return g && GID_RE.test(g.id) && !g.left && !g.kicked && !g.inv && m.indexOf(me) >= 0 && m.indexOf(nx) >= 0; });
}
// Desde cuándo estoy en el grupo (0 = desde que se creó: lo creé yo o estaba desde el principio)
export function groupSyncSince(g) { return Number(g && g.joinedAt) || 0; }

// Avisos del propio grupo (entrar «gj», salir «gl», cambios firmados «gs»): cada teléfono los pone o los calla a su manera (el que entra
// no guarda su «Se unió», el que ya vio «Nuevo en el grupo: X» lo calla…): no se comparan, si no nunca coincidirían
function _notice(m) {
  var c = m && m.content;
  if (typeof c !== 'string' || c.charAt(0) !== '{' || !/"g[sjl]"\s*:/.test(c)) return false;
  try { var o = JSON.parse(c); return !!(o && o.type === 'nexo_txt' && (o.gs || o.gj || o.gl)); } catch (e) { return false; }
}
// Lo que entra en la comparación de un grupo (las mismas reglas en los dos teléfonos)
export function groupItems(msgs, tombs, since) {
  var out = [], seen = {};
  (msgs || []).forEach(function(m) {
    var id = _base(m && (m.msgId || m.messageId)), ts = _ts(id);
    if (!ts || ts < (since || 0) || seen[id] || m.hidden || _notice(m)) return;
    seen[id] = 1; out.push({ id: id, ts: ts, m: m });
  });
  (tombs || []).forEach(function(t) { var id = _base(t), ts = _ts(id); if (ts && ts >= (since || 0) && !seen[id]) { seen[id] = 1; out.push({ id: id, ts: ts, m: null }); } });
  return out;
}

// Manda a `nx` los mensajes del grupo que le faltan (items: { id, m } de groupItems). Devuelve cuántos salieron.
export function groupSyncSend(nx, gid, items) {
  var me = _me(), list = (items || []).filter(function(x) { return x && x.m && !x.m.deleted && !(x.m.attachmentMeta && x.m.attachmentMeta.once); }).slice(0, GSY_MAX);
  if (!list.length || !me || typeof _sendTextTo !== 'function') return Promise.resolve(0);
  var msgs = list.map(function(x) { return x.m; });
  var hyd = typeof window.vaultHydrateAttachments === 'function' ? window.vaultHydrateAttachments(msgs) : Promise.resolve(msgs);
  return Promise.resolve(hyd).catch(function() { return msgs; }).then(function(full) {
    var big = 0, it = [];
    (full || []).forEach(function(m) {
      var id = _base(m.msgId || m.messageId), o = { i: id, f: m._own ? me : _n(m.senderNexoId), ts: _ts(id), c: String(m.content || m.text || '') };
      if (!NX_RE.test(o.f)) return;
      if (m.attachmentType) {
        var pl = typeof m.attachmentPayload === 'string' ? m.attachmentPayload : '';
        if (!pl || pl === 'big' || pl.length > GSY_ATT_MAX * 4 / 3) { big++; return; } // (sigue en el plan: adjuntos de grupo grandes)
        o.at = m.attachmentType; o.ap = pl;
        var am = Object.assign({}, m.attachmentMeta || {});
        ['thumbOnly', 'fullRef', 'lazyRef', 'blobPtr', 'ptr', 'cita', 'to'].forEach(function(k) { delete am[k]; });
        o.am = am;
      } else if (!o.c) return;
      if (o.c.length > GSY_PART) return;
      it.push(o);
    });
    var parts = [], cur = [], size = 0;
    it.forEach(function(o) { var l = JSON.stringify(o).length; if (cur.length && size + l > GSY_PART) { parts.push(cur); cur = []; size = 0; } cur.push(o); size += l; });
    if (cur.length) parts.push(cur);
    parts.forEach(function(p) { _sendTextTo(nx, JSON.stringify({ type: 'nexo_act', act: 'gsy', g: gid, it: p }), '', true); });
    console.log('[SYNC] grupo ' + gid + ': le mando a ' + nx + ' ' + it.length + ' mensaje(s) que le faltan' + (big ? ' (' + big + ' adjunto(s) grande(s) no van por aquí)' : ''));
    return it.length;
  });
}

// Llegan mensajes de un grupo que me faltaban (de un miembro, por el chat 1 a 1)
export function onGroupSyncItems(from, act) {
  var bi = typeof window !== 'undefined' ? window.bleInterface : null, gs = bi && bi.groups, nx = _n(from), gid = _n(act && act.g), me = _me();
  var g = gs && GID_RE.test(gid) ? gs.get(gid) : null;
  if (!g || g.left || g.kicked || g.inv || !me || (g.members || []).indexOf(nx) < 0 || (g.members || []).indexOf(me) < 0 || !Array.isArray(act.it)) { console.warn('[SYNC] Mensajes del grupo ' + gid + ' de ' + nx + ' descartados (no es miembro o el grupo no está)'); return Promise.resolve(0); } // i18n-ok: registro
  var now = Date.now(), mine8 = '_' + me.substring(2), since = groupSyncSince(g);
  return Promise.resolve(window.vaultLoadMessages ? window.vaultLoadMessages(gid) : []).then(function(list) {
    var have = {};
    (list || []).forEach(function(m) { have[_base(m.msgId || m.messageId)] = 1; });
    var add = act.it.filter(function(o) {
      var ts = o && _ts(o.i);
      return ts && ts >= since && ts <= now + 60000 && NX_RE.test(_n(o.f)) && typeof o.c === 'string' && o.c.length <= GSY_PART && !have[_base(o.i)] && !_notice({ content: o.c });
    }).slice(0, GSY_MAX);
    var chain = Promise.resolve();
    add.forEach(function(o) {
      var f = _n(o.f), own = f === me, id = _base(o.i);
      var vm = { messageId: own ? id : id + mine8, msgId: own ? id : id + mine8, content: o.c, _own: own, status: own ? 'delivered' : 'read', timestamp: _ts(id),
        senderName: own ? '' : gs.memberName(f), senderNexoId: own ? me : f, seq: 0, groupId: gid,
        attachmentType: typeof o.at === 'string' ? o.at : null, attachmentPayload: typeof o.ap === 'string' ? o.ap : null, attachmentMeta: (o.am && typeof o.am === 'object') ? o.am : null };
      if (f !== nx) vm.syncBy = nx;
      have[id] = 1;
      chain = chain.then(function() { return window.vaultAppendMessage ? window.vaultAppendMessage(gid, vm) : null; }).catch(function() {});
    });
    return chain.then(function() {
      console.log('[SYNC] grupo ' + gid + ': ' + add.length + ' mensaje(s) que me faltaban, de ' + nx + ' (en su lugar, sin avisos)');
      if (add.length) { _emit('nexo:vault:messagesLoaded', { contactId: gid, history: 1 }); _emit('nexo:groups', { id: gid }); }
      return add.length;
    });
  });
}
