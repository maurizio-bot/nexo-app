/**
 * D-1 (dueño 22-12): menciones con @ en grupos, lo que se ve: la lista de miembros al escribir @ y el nombre resaltado que abre su
 * ficha. Qué es una mención y cómo viaja: menciones_texto.js. El aviso con el grupo silenciado: main_chats.js, notify.js y, con la app
 * cerrada o congelada, la parte nativa (AvisoLector.mencion); se apaga por grupo (chat_mute.js, mencionesOn).
 */
import { t } from './i18n.js';
import { _getCurrentContactId, _myNexoId, _normId } from './chat_format.js';
import { menciones, trozos, buscaMenciones, enCurso } from './menciones_texto.js';
import { alTocar } from './ui_bits.js';
import { personAvatar } from './person_avatar.js';
import { isSelecting } from './msg_select.js';
import { myDisplayName } from './display_name.js';

var _elegidos = [], _de = ''; // los tocados en la lista para el mensaje que se está escribiendo, y en qué grupo

function _grupo(cid) {
  var gs = window.bleInterface && window.bleInterface.groups;
  return gs && gs.isGroup(cid) ? gs : null;
}
function _miembros(cid) {
  var gs = _grupo(cid), g = gs && gs.get(cid), yo = _myNexoId();
  if (!g) return [];
  // el mismo nombre en la lista, en el texto que viaja y en todos los teléfonos: el que esa persona dice (F-221)
  return gs.conNombre((g.s && g.s.m) || g.members || []).filter(function(nx) { return nx !== yo; }).map(function(nx) { return [nx, gs.memberName(nx), gs.nombreQueDice(nx)]; });
}
/** Lo que se manda a un grupo: el texto suelto, o envuelto si responde a algo o menciona a alguien. */
export function textoDeGrupo(cid, texto, rp, soloMira) { // soloMira (D-5): lo escrito sigue en la caja
  var b = buscaMenciones(texto, _miembros(cid), _de === _normId(cid) ? _elegidos : []), mn = b.mn;
  if (!soloMira) { _elegidos = []; _cierra(); }
  if (!rp && !mn.length) return texto;
  var o = { type: 'nexo_txt', t: b.t };
  if (rp) o.rp = rp;
  if (mn.length) o.mn = mn;
  return JSON.stringify(o);
}

/** En una burbuja ya pintada (texto y enlaces), resalta las menciones. Solo toca nodos de texto: nada se interpreta como HTML. */
export function pintaMenciones(el, content) {
  var mn = menciones(content);
  if (!mn.length) return;
  var yo = _myNexoId(), nodos = [], usados = {}, w = document.createTreeWalker(el, 4 /* texto */), n;
  while ((n = w.nextNode())) if (!(n.parentNode && n.parentNode.closest && n.parentNode.closest('a, .msg-quote, .msg-forwarded'))) nodos.push(n);
  nodos.forEach(function(nodo) {
    var z = trozos(nodo.nodeValue, mn, usados);
    if (!z.some(function(x) { return x.nx; })) return;
    var f = document.createDocumentFragment();
    z.forEach(function(x) {
      if (!x.nx) { f.appendChild(document.createTextNode(x.t)); return; }
      var s = document.createElement('span');
      s.className = 'nx-mn' + (x.nx === yo ? ' nx-mn-yo' : '');
      var gsM = _grupo(_normId(_getCurrentContactId())), dice = x.nx === yo ? myDisplayName() : gsM && gsM.nombreQueDice(x.nx) ? gsM.memberName(x.nx) : ''; // F-221: quien lo escribió pudo no saberlo
      s.textContent = dice ? '@' + dice : x.t;
      s.dataset.t = x.t; // lo que dice el mensaje (una cita no lleva el nombre de mi libreta)
      if (x.nx !== yo) {
        s.setAttribute('role', 'button');
        s.addEventListener('click', function(e) { if (isSelecting()) return; e.stopPropagation(); openMemberCard(x.nx, s.textContent.slice(1)); });
      }
      f.appendChild(s);
    });
    nodo.parentNode.replaceChild(f, nodo);
  });
}

function _cierra() { var l = document.getElementById('nx-mn-lista'); if (l) l.remove(); }

var _tras = 0; // dónde quedó el cursor tras poner un nombre: si lo siguiente es un signo (al final del texto), el espacio que puse sobra («@Beto, …»)
function _alEscribir(input, editando) {
  var p = input.selectionStart || 0;
  if (_tras && p === _tras + 1 && p === input.value.length && /[,.;:!?…)،؟、。，！？]/.test(input.value.charAt(p - 1)) && input.value.charAt(p - 2) === ' ') {
    input.value = input.value.slice(0, p - 2) + input.value.slice(p - 1);
    try { input.setSelectionRange(p - 1, p - 1); } catch (x) {}
  }
  if (p !== _tras) _tras = 0;
  var cid = _normId(_getCurrentContactId());
  if (cid !== _de) { _de = cid; _elegidos = []; }
  var en = !editando() && _grupo(cid) ? enCurso(input.value, input.selectionStart == null ? input.value.length : input.selectionStart) : null;
  if (!en) { _cierra(); return; }
  var q = en.q.toLocaleLowerCase();
  var los = _miembros(cid).filter(function(m) { return m[1].toLocaleLowerCase().split(/\s+/).some(function(p, i, a) { return a.slice(i).join(' ').indexOf(q) === 0; }); })
    .sort(function(a, b) { return a[1].localeCompare(b[1]); });
  var area = document.getElementById('input-area');
  if (!los.length || !area) { _cierra(); return; }
  var l = document.getElementById('nx-mn-lista');
  if (!l) { l = document.createElement('div'); l.id = 'nx-mn-lista'; l.setAttribute('role', 'listbox'); l.setAttribute('aria-label', t('mn_lista', 'Mencionar a alguien')); area.appendChild(l); }
  l.textContent = '';
  los.forEach(function(m) {
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'nx-mn-item nx-person-row'; b.setAttribute('role', 'option');
    b.appendChild(personAvatar(m[0], m[1], 32));
    var nm = document.createElement('span'); nm.className = 'nx-pick-name'; nm.textContent = m[1];
    b.appendChild(nm);
    b.addEventListener('mousedown', function(e) { e.preventDefault(); }); // el teclado no se cierra
    b.addEventListener('click', function(e) {
      e.preventDefault(); e.stopPropagation();
      var v = input.value, hasta = en.desde + 1 + en.q.length, antes = v.slice(0, en.desde) + '@' + m[1] + ' ';
      input.value = antes + v.slice(hasta).replace(/^ /, '');
      _elegidos.push(m[0]);
      try { input.setSelectionRange(antes.length, antes.length); } catch (x) {}
      _tras = antes.length; input.focus();
      input.dispatchEvent(new Event('input', { bubbles: true }));
      _cierra();
    });
    l.appendChild(b);
  });
}

/** Lo instala app_setup.js con la caja de escribir. editando = () => ¿se está editando un mensaje? (la edición viaja solo con su texto) */
export function instalaMenciones(input, editando) {
  if (!input || input._nxMn) return;
  input._nxMn = true;
  input.addEventListener('input', function() { try { _alEscribir(input, editando); } catch (e) { console.warn('[MENCION] ' + (e && e.message)); } });
  ['nexo:ble:openChat', 'nexo:ble:closeChat'].forEach(function(ev) { window.addEventListener(ev, function() { _elegidos = []; _cierra(); }); });
}

// F-237: la tarjeta de un miembro se lee al tocarlo
function openMemberCard(nx, name) { return alTocar('member_card', function() { return import('./member_card.js'); }, function(m) { return m.openMemberCard(nx, name); }); }
// Tocar el nombre (o el círculo) de quien escribió un mensaje en un grupo
export function installMemberCard() {
  var mc = document.getElementById('messages-container');
  if (!mc || mc._nxMcard) return;
  mc._nxMcard = true;
  mc.addEventListener('click', function(e) {
    var f = e.target && e.target.closest && e.target.closest('.msg-group-from');
    if (!f || !f.dataset || !f.dataset.nx) return;
    if (isSelecting()) return; // seleccionando mensajes: el toque marca la burbuja
    e.stopPropagation(); e.preventDefault();
    var w = f.querySelector('.msg-group-sender');
    openMemberCard(f.dataset.nx, w ? w.textContent : '');
  }, true);
}
