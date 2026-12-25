/**
 * F-105 (dueño 24-12): buscar en TODOS los chats a la vez. En la barra de siempre de la pantalla Chats (contacts_search.js): arriba, los
 * chats cuyo nombre coincide (como antes); debajo, «Mensajes»: lo escrito en cualquier chat o grupo, del más nuevo al más viejo. Tocar
 * uno abre su chat en ese mensaje.
 *  · No salen: bloqueados, archivados (con la vista de archivados, solo ellos), quitados de la lista, mensajes eliminados u ocultos, lo
 *    de «ver una vez» ni lo temporal ya vencido.
 *  · No se guarda nada: se leen los historiales uno a uno (vault_busca.js), sin índice en el teléfono. Mientras se escribe, el texto ya
 *    leído se queda en memoria (hasta TOPE_MEM letras) para no leer otra vez con cada letra; al cerrar la búsqueda se suelta.
 */
import { corta } from './corta.js'; // F-167
import { t, getLang } from './i18n.js';
import { vaultLeeParaBuscar, vaultLoadContacts } from '../vault/vault_manager.js';
import { _chatKind, _contactName, _myNexoId, _normId } from './chat_format.js';
import { isBlocked } from './bloqueo.js';
import { seVeEnLista } from './contacts_listview.js';
import { disappearOf } from './chat_disappear.js';
import { jumpToMessage } from './chat_star.js';

var ESPERA_MS = 250, MAX = 60, TOPE_MEM = 4000000, TRABAJO_MS = 12, PINTA_MS = 150;
var _vez = 0, _timer = null, _q = '', _hits = [], _listo = false, _hayMas = false;
var _mem = new Map(), _memN = 0; // chat → { at, l: [{ id, ts, s, own, de }] }
var _destino = null;             // { cid, id }: el mensaje al que saltar cuando su chat termine de cargar

// ---------- decisiones PURAS ----------
// El texto sin acentos ni mayúsculas y, de cada letra de él, de qué posición del original sale (para marcar la palabra)
export function plano(s) {
  var out = '', pos = [], i = 0;
  Array.from(String(s == null ? '' : s)).forEach(function(ch) {
    var f = ch;
    try { f = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '') || (/[\u0300-\u036f]/.test(ch) ? '' : ch); } catch (e) {}
    f = f.toLowerCase();
    for (var k = 0; k < f.length; k++) pos.push(i);
    out += f; i += ch.length;
  });
  pos.push(i);
  return { s: out, pos: pos };
}
function _rapido(s) { try { s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (e) {} return s.toLowerCase(); }
// ¿Se busca ya? Dos letras; en chino, japonés, coreano… una basta (es una palabra)
export function basta(q) { return !!q && (q.length >= 2 || q.charCodeAt(0) > 0x2E7F); }
// Lo que se lee de un mensaje en pantalla ('' = no se busca en él)
export function textoDe(m) {
  if (!m || m.hidden || m.deleted) return '';
  var meta = m.attachmentMeta || {};
  if (meta.once) return '';
  if (m.attachmentType) return [meta.caption, m.attachmentType === 'file' ? (meta.name || meta.fileName) : ''].filter(function(x) { return typeof x === 'string' && x.trim(); }).join(' · ');
  var c = m.content || m.text || '', k = _chatKind(c);
  if (k) return k.type === 'nexo_txt' || k.type === 'nexo_cita' ? String(k.t || '') : '';
  c = String(c);
  if (c.charAt(0) === '{') { try { JSON.parse(c); return ''; } catch (e) {} } // de la app, no escrito por nadie
  return c;
}
// Lo que se ve de un mensaje largo: un trozo con la palabra dentro. Devuelve [antes, palabra, después]
export function trozo(s, q) {
  s = String(s).replace(/\s+/g, ' ');
  var p = plano(s), at = p.s.indexOf(q);
  if (at < 0) return [corta(s, 120), '', ''];
  var a = p.pos[at], b = p.pos[at + q.length], ini = a > 40 ? s.indexOf(' ', a - 32) + 1 : 0;
  if (ini <= 0 || ini > a) ini = a > 40 ? a : 0;
  return [(ini ? '…' : '') + s.slice(ini, a), s.slice(a, b), corta(s.slice(b), 120)];
}

// ---------- la búsqueda ----------
function _bi() { return window.bleInterface; }
function _chats() {
  var gs = _bi() && _bi().groups, visto = {};
  var l = (vaultLoadContacts() || []).map(function(c) { return { id: _normId(c.nexoId || c.deviceUUID), name: c.name, at: c.lastMessageAt || 0 }; })
    .filter(function(c) { if (!c.id || visto[c.id] || isBlocked(c.id)) return false; visto[c.id] = true; return true; });
  if (gs) gs.all().forEach(function(g) { l.push({ id: _normId(g.id), name: g.name, at: g.lastMessageAt || 0, grupo: true }); });
  return l.filter(function(c) { return seVeEnLista(c.id, c.at); }).sort(function(a, b) { return b.at - a.at; });
}
function _respira() { return new Promise(function(r) { setTimeout(r, 0); }); }

async function _leeChat(c, sigue) {
  var ya = _mem.get(c.id);
  if (ya && ya.at === c.at) return ya.l;
  var msgs = await vaultLeeParaBuscar(c.id), l = [], n = 0, t0 = Date.now(), dsp = disappearOf(c.id);
  for (var i = 0; i < msgs.length; i++) {
    var m = msgs[i], s = textoDe(m), ts = Number(m && m.timestamp) || 0;
    if (!s || (dsp && ts >= dsp.ts && Date.now() - ts >= dsp.ttl)) continue;
    l.push({ id: m.msgId || m.messageId, ts: ts, s: s, f: _rapido(s.replace(/\s+/g, ' ')), own: !!m._own, de: _normId(m.senderNexoId || '') });
    n += s.length * 2;
    if (Date.now() - t0 > TRABAJO_MS) { await _respira(); if (!sigue()) return null; t0 = Date.now(); }
  }
  if (!sigue()) return null;
  if (ya) { _memN -= ya.n; _mem.delete(c.id); }
  if (_memN + n <= TOPE_MEM) { _mem.set(c.id, { at: c.at, l: l, n: n }); _memN += n; }
  return l;
}

async function _busca(q) {
  var vez = ++_vez, sigue = function() { return vez === _vez; }, chats = _chats(), pintado = 0, t0 = Date.now();
  _hits = []; _listo = false; _hayMas = false;
  for (var i = 0; i < chats.length; i++) {
    var c = chats[i], l = await _leeChat(c, sigue);
    if (!sigue()) return;
    var antes = _hits.length;
    l.forEach(function(m) { if (m.f.indexOf(q) >= 0) _hits.push({ c: c, m: m }); });
    if (_hits.length > antes) {
      _hits.sort(function(a, b) { return b.m.ts - a.m.ts; });
      if (_hits.length > MAX) { _hits.length = MAX; _hayMas = true; }
      if (Date.now() - pintado > PINTA_MS) { pintaBusca(); pintado = Date.now(); }
    }
    if (Date.now() - t0 > TRABAJO_MS) { await _respira(); if (!sigue()) return; t0 = Date.now(); }
  }
  _listo = true;
  pintaBusca();
}

// Lo llama la barra con lo escrito, ya sin acentos ni mayúsculas ('' = nada escrito)
export function buscaMensajes(q) {
  q = basta(q) ? q : '';
  if (q === _q) return;
  _q = q; _vez++;
  if (_timer) { clearTimeout(_timer); _timer = null; }
  if (!q) { _hits = []; _listo = false; pintaBusca(); return; }
  _listo = false; pintaBusca();
  _timer = setTimeout(function() { _timer = null; _busca(q); }, ESPERA_MS);
}
export function sueltaBusca() { buscaMensajes(''); _mem.clear(); _memN = 0; }

// ---------- la pantalla ----------
function _cuando(ts) {
  var d = new Date(ts), hoy = new Date(), lang = getLang() === 'pt' ? 'pt-BR' : getLang();
  var o = d.toDateString() === hoy.toDateString() ? { hour: '2-digit', minute: '2-digit' } : { day: '2-digit', month: '2-digit', year: d.getFullYear() === hoy.getFullYear() ? undefined : '2-digit' };
  try { return d.toLocaleString(lang, o); } catch (e) { return d.toLocaleString(); }
}
function _div(cls, txt) { var e = document.createElement('div'); e.className = cls; if (txt) e.textContent = txt; return e; }
function _fila(h) {
  var b = document.createElement('button'), top = _div('nx-bus-top'), tx = _div('nx-bus-txt'), gs = _bi() && _bi().groups, p = trozo(h.m.s, _q);
  b.type = 'button'; b.className = 'mm-item nx-bus-row'; b.dataset.msgId = h.m.id;
  var chat = document.createElement('span'), cu = document.createElement('span'), hit = document.createElement('span');
  chat.className = 'nx-bus-chat'; chat.textContent = h.c.name || _contactName(h.c.id);
  cu.className = 'nx-bus-when'; cu.textContent = _cuando(h.m.ts);
  hit.className = 'nx-bus-hit'; hit.textContent = p[1];
  var quien = h.m.own || h.m.de === _myNexoId() ? t('chat_you', 'Tú') : h.c.grupo && h.m.de && gs ? gs.memberName(h.m.de) : '';
  tx.appendChild(document.createTextNode((quien ? quien + ': ' : '') + p[0])); tx.appendChild(hit); tx.appendChild(document.createTextNode(p[2]));
  top.appendChild(chat); top.appendChild(cu); b.appendChild(top); b.appendChild(tx);
  b.addEventListener('click', function(e) { e.stopPropagation(); _abre(h.c.id, h.m.id); });
  return b;
}
// Al final de la lista de chats; la lista la vuelve a llamar cada vez que se redibuja (ble_ui._renderContactsListNow)
export function pintaBusca() {
  var list = document.getElementById('main-contacts-list'), box = document.getElementById('nx-busca');
  if (box) box.remove();
  if (!list) return;
  list.classList.toggle('nx-busca-on', !!_q);
  list.classList.toggle('nx-busca-hay', !!_q && _hits.length > 0);
  if (!_q) return;
  box = _div(''); box.id = 'nx-busca';
  if (_listo) box.dataset.listo = '1';
  if (_hits.length) {
    box.appendChild(_div('nx-bus-tit', t('bus_msgs', 'Mensajes')));
    _hits.forEach(function(h) { box.appendChild(_fila(h)); });
    if (_hayMas) box.appendChild(_div('nx-bus-mas', t('bus_mas', 'Hay más. Escribe algo más para encontrarlo.')));
  }
  list.appendChild(box);
}

function _abre(cid, id) {
  var bi = _bi();
  if (!bi || typeof bi.openChat !== 'function') return;
  _destino = { cid: cid, id: id };
  Promise.resolve(bi.openChat(cid)).catch(function() { _destino = null; });
}

export function installBusca() {
  // el historial entero del chat abierto ya está cargado (render._loadFullHistory): saltar al mensaje elegido
  window.addEventListener('nexo:chat:historial', function(e) {
    var d = _destino;
    if (!d || !e.detail || _normId(e.detail.contactId) !== d.cid) return;
    _destino = null;
    var mc = document.getElementById('messages-container');
    setTimeout(function() { if (mc) mc._nxAway = true; jumpToMessage(d.id); }, 60); // tras el ajuste al final del chat recién pintado
  });
  window.addEventListener('nexo:ble:closeChat', function() { _destino = null; });
  // archivar, quitar, bloquear o cambiar a la vista de archivados con algo escrito: se busca otra vez
  var otra = function() { if (_q) _busca(_q); };
  window.addEventListener('nexo:listview', otra);
  window.addEventListener('nexo:block', otra);
  window.NEXO_buscaMemoria = function() { return _mem.size; }; // pruebas
}
