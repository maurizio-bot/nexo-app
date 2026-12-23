// Reacciones con un emoji (sale de chat_actions.js, F-23)
import { idCable } from '../core/id_autor.js';
import { _findMessage, _getCurrentContactId, _myNexoId, _normId, _peerUnderstands } from './chat_format.js';
import { chatLayoutSchedule } from './chat_layout.js';
import { guiaAviso } from './guia_chat.js';
import { vaultReactMessage } from '../vault/vault_manager.js';

var _sendTextTo;
export function chatReactUse(d) { _sendTextTo = d._sendTextTo; }

// ===================== Ronda 2783: reaccionar con un emoji =====================
// Doble toque en un mensaje = ❤️ (QUICK_REACTION). El menú "Reaccionar" permite elegir otro. Se guarda en el vault
// (reactions: { NEXO ID de quien reacciona: emoji }) y, si el contacto lo entiende, se le manda la acción oculta
// {type:'nexo_act',act:'react',id,e} (en un grupo, a cada miembro y con su id: g). Volver a tocar el mismo emoji lo quita (e:''). Igual por Bluetooth/Wi-Fi/internet.
export function _reactTo(cid, msgId, emoji) {
  cid = _normId(cid);
  if (!cid || !msgId) return;
  _findMessage(cid, msgId).then(function(m) {
    if (!m || m.deleted) return;
    var me = _myNexoId();
    var cur = (m.reactions && m.reactions[me]) || '';
    var next = (cur === emoji) ? '' : emoji;            // el mismo otra vez = quitar
    // F-23b: con su hora, siempre mayor que la de la anterior mía en este mensaje: poner y quitar que llegan al revés dejan la última
    var ts = Math.max(Date.now(), ((m.reactTs && m.reactTs[me]) || 0) + 1);
    var gs = window.bleInterface && window.bleInterface.groups, g = gs && gs.isGroup(cid) ? gs.get(cid) : null;
    if (g) { // F-23: en un GRUPO, a cada miembro con el id del mensaje sin las letras de mi copia (como editar, fijar y eliminar para todos)
      var gm = /^(gm[0-9a-z]+)(?:_[0-9a-z]{8})?$/.exec(idCable(msgId));
      if (gm && !g.left) {
        var wire = JSON.stringify({ type: 'nexo_act', act: 'react', id: gm[1], e: next, ts: ts, g: g.id });
        (g.members || []).forEach(function(nx) { if (_normId(nx) && _normId(nx) !== me) _sendTextTo(_normId(nx), wire, '', true); });
      }
    } else if (_peerUnderstands(cid)) _sendTextTo(cid, JSON.stringify({ type: 'nexo_act', act: 'react', id: idCable(msgId), e: next, ts: ts }), '', true);
    vaultReactMessage(cid, msgId, me, next, false, ts).then(function() { _rerenderReactions(cid, msgId); });
    if (next) guiaAviso('reaccionar'); // ya sabe reaccionar: la guía se salta ese paso
  });
}

export function _rerenderReactions(cid, msgId) {
  _findMessage(_normId(cid), msgId).then(function(m) {
    var el = document.querySelector('.message[data-msg-id="' + msgId + '"]');
    if (el && m) _renderReactions(el, m.reactions, !!m._own);
  });
}

// Dibuja (o actualiza) la fila de reacciones de una burbuja. Agrupa por emoji con su cuenta y resalta el mío.
export function _renderReactions(msgEl, reactions, isOwn) {
  if (!msgEl) return;
  var old = msgEl.querySelector('.msg-reactions');
  if (old) { old.remove(); chatLayoutSchedule(); }
  var keys = reactions ? Object.keys(reactions) : [];
  if (!keys.length) return;
  var counts = {};
  keys.forEach(function(k) { var e = reactions[k]; if (e) counts[e] = (counts[e] || 0) + 1; });
  var emojis = Object.keys(counts);
  if (!emojis.length) return;
  var mine = (reactions[_myNexoId()]) || '';
  var row = document.createElement('div');
  row.className = 'msg-reactions';
  row.style.cssText = 'display:flex;flex-wrap:wrap;gap:4px;margin-top:3px;' + (isOwn ? 'justify-content:flex-end;' : '');
  emojis.forEach(function(e) {
    var pill = document.createElement('span');
    pill.className = 'reaction-pill' + (e === mine ? ' mine' : '');
    pill.style.cssText = 'background:' + (e === mine ? 'rgba(0,200,255,0.28)' : 'rgba(255,255,255,0.12)') + ';border-radius:12px;padding:1px 7px;font-size:13px;line-height:1.5;';
    pill.textContent = counts[e] > 1 ? (e + ' ' + counts[e]) : e;
    row.appendChild(pill);
  });
  msgEl.appendChild(row);
  chatLayoutSchedule(); // 28-11: un mensaje con reacciones no se junta con los de al lado
}

// Recibido: reaccionó a un mensaje (de un chat o, con g, de un grupo)
export function reactOnAction(senderId, act) {
  var ts = (typeof act.ts === 'number' && isFinite(act.ts) && act.ts > 0) ? act.ts : 0; // F-23b: gana la más nueva
  var cidr = _normId(senderId), whor = cidr, midr = String(act.id), esta = Promise.resolve(midr);
  // F-23: la de un GRUPO: solo de un miembro; a mi mensaje (id tal cual) o a mi copia del de otro (id + mis 8 letras, groups.js)
  if (act.g) {
    var gsr = window.bleInterface && window.bleInterface.groups, gr = gsr ? gsr.get(act.g) : null, mer = _myNexoId();
    if (!gr || gr.left || (gr.members || []).indexOf(whor) < 0 || !/^gm[0-9a-z]+$/.test(midr) || !mer) { console.warn('[CHAT] Reacción de grupo descartada (de ' + whor + ': no es miembro o el grupo no está)'); return; }
    cidr = _normId(gr.id);
    esta = _findMessage(cidr, midr).then(function(m) { return m ? midr : midr + '_' + mer.substring(2); });
  }
  esta.then(function(mid) {
    return vaultReactMessage(cidr, mid, whor, act.e, true, ts).then(function(ok) {
      if (ok === 'stale') { console.log('[CHAT] Reacción de ' + whor + ' más vieja o repetida: se queda la más nueva'); return; }
      if (ok === 'queued') { console.log('[CHAT] ' + whor + ' reaccionó a un mensaje que aún no llegó: se aplicará al llegar'); return; }
      if (ok === true && _normId(_getCurrentContactId()) === cidr) _rerenderReactions(cidr, mid);
    });
  }).catch(function() {});
}
