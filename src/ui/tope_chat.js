/**
 * D-13 (dueño 22-12: «tope de espacio por contacto: borra primero archivos viejos ya vistos, nunca textos»). Información del chat → «Espacio de
 * este chat»: lo que ocupa y un tope que pone la persona (de fábrica, ninguno). Al pasarlo se quitan los archivos más viejos ya vistos hasta
 * volver a caber; el mensaje queda, con su nombre y su texto (vault_quita.js). Solo de este teléfono: al otro no se le quita nada.
 * NUNCA se quita: texto; lo recibido que no conste que se vio en este teléfono (visto_archivo.js: la foto estuvo a la vista, el vídeo se reprodujo, el
 * documento se abrió, el audio sonó), ni nada recibido con algo sin leer en el chat; lo mío sin entregar o con su HD por mandar; «ver una vez»; lo destacado o fijado; lo de las últimas 24 h (recibido: desde que se vio); Notas para ti; la evidencia de un bloqueo (va en su almacén).
 * Los topes se guardan en nexo_topes.json. Se mira al ponerlo, un minuto después de abrir la app y cada hora.
 */
import { t } from './i18n.js';
import { openSheet } from './chat_sheet.js';
import { _showInfoToast } from './ui_bits.js';
import { _fmtSize } from './file_tools.js';
import { _getBLEContacts } from './ble_helpers.js';
import { esNotas } from './notas.js';
import { isPinned, pinsListos } from './chat_pin.js';
import { storeGuard } from '../vault/carga_segura.js';
import { vaultLoadMessages, vaultChatUnreadable, vaultMessagesDurable, vaultHdFileName, vaultThumbFileName } from '../vault/vault_manager.js';
import { _attFileName as vaultAttFileName } from '../vault/vault_messages.js';
import { vaultQuitaAdjunto, vaultQuitaArchivos, conMeta } from '../vault/vault_quita.js';
import { idArchivo } from '../core/id_autor.js';

export var TOPE_FILE = 'nexo_topes.json';
var MB = 1024 * 1024, OPCIONES = [100 * MB, 250 * MB, 500 * MB, 1024 * MB, 2048 * MB], RECIENTE_MS = 24 * 3600000;
var ID_RE = /^(nx|gr)[0-9a-z]{8}$/;
var _guard = storeGuard(TOPE_FILE, function() { _save(); }), _m = {}, _tocado = {}, _enMarcha = {};

function _n(id) { return String(id || '').toLowerCase().trim(); }
function _pl() { return (typeof window !== 'undefined' && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }
function _id(m) { return m && (m.msgId || m.messageId); }
function _save() {
  var p = _pl();
  if (p && typeof p.saveToFile === 'function' && !_guard.hold()) { try { Promise.resolve(p.saveToFile({ filename: TOPE_FILE, content: JSON.stringify({ topes: _m, savedAt: Date.now() }) })).catch(function() {}); } catch (e) {} }
}
/** El tope del chat en bytes; 0 = sin tope. */
export function topeDe(cid) { return _m[_n(cid)] || 0; }
export function ponTope(cid, bytes) {
  cid = _n(cid);
  if (!ID_RE.test(cid) || esNotas(cid)) return;
  _tocado[cid] = 1;
  if (bytes > 0) _m[cid] = bytes; else delete _m[cid];
  _save();
}
export function olvidaTope(cid) { cid = _n(cid); if (!_m[cid] && _guard.ok) return; _tocado[cid] = 1; delete _m[cid]; _save(); } // (sin leer aún: que lo leído no lo devuelva)
// El contacto estrenó NEXO ID: su chat pasó entero al nuevo, y su tope también (si el nuevo no tiene ya el suyo)
var _unidos = [];
function _une(de, a) {
  de = _n(de); a = _n(a);
  if (!_guard.ok) _unidos.push([de, a]);
  if (_m[de] && !_m[a] && ID_RE.test(a) && !esNotas(a)) { _m[a] = _m[de]; _tocado[a] = 1; }
  if (_guard.ok) olvidaTope(de);
}
export function loadTopes() {
  var p = _pl();
  if (!p || typeof p.loadFromFile !== 'function') return Promise.resolve();
  return _guard.load(p, function(d) {
    var src = (d && d.topes) || {};
    Object.keys(src).forEach(function(k) { var v = Number(src[k]); if (ID_RE.test(k) && v > 0 && isFinite(v) && !_tocado[k]) _m[k] = v; });
    var u = _unidos; _unidos = []; u.forEach(function(x) { _une(x[0], x[1]); });
  }).catch(function() {});
}

// Lo que ocupa cada archivo del teléfono: nombre → bytes. null si no se puede saber (entonces no se quita nada)
function _pesos() {
  var p = _pl();
  if (!p || typeof p.listFiles !== 'function') return Promise.resolve(null);
  return Promise.resolve(p.listFiles({})).then(function(r) {
    if (!r || !Array.isArray(r.files) || !Array.isArray(r.sizes) || r.sizes.length !== r.files.length) return null;
    var o = Object.create(null); r.files.forEach(function(f, i) { o[f] = Number(r.sizes[i]) || 0; }); return o;
  }, function() { return null; });
}
function _refs(m) { return [m.attachmentRef, m.hdRef, vaultThumbFileName(idArchivo(m))].filter(function(x, i, l) { return x && l.indexOf(x) === i; }); }
// Un archivo grande va aparte de su mensaje: solo está aquí si el que recibí se bajó entero ('got') o el mío ya salió ('sent')
function _grande(m) { var b = m.attachmentMeta && m.attachmentMeta.big, f = window.bleInterface && window.bleInterface.bigFiles; return b && b.id && f && f.saved ? f.saved[b.id] || '' : ''; }
/** Lo que ocupan los archivos de un mensaje. */
export function pesoDe(m, pesos) {
  return _refs(m).reduce(function(s, f) { return s + (pesos[f] || 0); }, 0) + (_grande(m) ? Number(m.attachmentMeta.size) || 0 : 0);
}
/** ¿Se puede quitar su archivo? c = { now, leido: nada sin leer en el chat, fijado(id) } */
export function quitable(m, lista, c) {
  var meta = (m && m.attachmentMeta) || {}, id = _id(m);
  if (!id || m.attQuitado || m.deleted || m.hidden || m.onceSeen || meta.once || m.starred || c.fijado(id)) return false;
  if (meta.big && (m._own || _grande(m) !== 'got')) return false; // el mío puede que aún me lo pidan (su ✓✓ es de la tarjeta); el que no bajé, aún se puede pedir
  if (!m.attachmentRef && !meta.big) return false;
  if (!(c.now - Math.max(Number(m.timestamp) || 0, Number(m.rxTs) || 0, Number(m.attCambio) || 0) >= RECIENTE_MS)) return false;
  if (m.attachmentRef && lista.some(function(x) { return _id(x) !== id && (x.attachmentRef === m.attachmentRef || x.hdRef === m.attachmentRef); })) return false;
  if (m._own) return (m.status === 'delivered' || m.status === 'read') && (!m.hdStatus || m.hdStatus === 'sent');
  return !!c.leido && Number(m.attVisto) > 0 && c.now - Number(m.attVisto) >= RECIENTE_MS; // (la marca solo existe con el archivo ya aquí)
}
/** Los archivos que hay que quitar para caber en el tope, del más viejo al más nuevo. → { ocupa, quita: [m…], libera } */
export function planTope(msgs, tope, pesos, c) {
  var l = (msgs || []).map(conMeta), ocupa = l.reduce(function(s, m) { return s + pesoDe(m, pesos); }, 0), queda = ocupa, quita = [];
  if (tope > 0) l.filter(function(m) { return quitable(m, l, c); }).sort(function(a, b) { return (a.timestamp || 0) - (b.timestamp || 0); }).forEach(function(m) {
    var p = pesoDe(m, pesos);
    if (queda > tope && p > 0) { quita.push(m); queda -= p; }
  });
  return { ocupa: ocupa, quita: quita, libera: ocupa - queda };
}
// ¿Nada sin leer en este chat? Si aún no se cargó lo guardado, no se sabe: no
function _leido(cid) {
  var bi = window.bleInterface, n = window.NEXO_notifier, g = bi && bi.groups && bi.groups.isGroup && bi.groups.isGroup(cid) ? bi.groups.get(cid) : null;
  var c = g || _getBLEContacts().find(function(x) { return _n(x.nexoId || x.deviceUUID) === cid; });
  return !!(c && !c.unreadCount && n && !n._seenWait && n._gUnread && n._gUnread.ok && !(n.unreadIds.get(cid) || []).length);
}
async function _mira(cid, tope) {
  if (esNotas(cid) || vaultChatUnreadable(cid)) return null;
  var pesos = await _pesos(), msgs = await vaultLoadMessages(cid);
  if (!pesos || !msgs || vaultChatUnreadable(cid)) return null;
  var c = { now: Date.now(), leido: _leido(cid), fijado: function(id) { return !pinsListos() || isPinned(cid, id); } };
  return Object.assign(planTope(msgs, tope, pesos, c), { c: c, msgs: msgs, pesos: pesos });
}
/** Aplica el tope del chat. → cuántos archivos quitó */
export async function aplicaTope(cid) {
  cid = _n(cid);
  if (!topeDe(cid) || _enMarcha[cid]) return 0;
  _enMarcha[cid] = 1;
  var n = 0, tope = topeDe(cid);
  try {
    var r = await _mira(cid, tope);
    if (!r) return 0;
    // la app murió entre marcar y borrar: su archivo sigue ahí
    var sueltos = r.msgs.filter(function(m) { return m.attQuitado && (m.attQuitado.big || (m.attQuitado.f || []).some(function(f) { return f in r.pesos; }) || _refs(Object.assign({}, m, { attachmentRef: vaultAttFileName(idArchivo(m)), hdRef: vaultHdFileName(idArchivo(m)) })).some(function(f) { return f in r.pesos; })); });
    for (var k = 0; k < sueltos.length; k++) if (await vaultMessagesDurable(cid, _id(sueltos[k]))) vaultQuitaArchivos(cid, sueltos[k]); // (con la marca ya en el disco)
    for (var i = 0; i < r.quita.length && topeDe(cid) === tope; i++) {
      var id = _id(r.quita[i]);
      if (await vaultQuitaAdjunto(cid, id, function(m, l) { r.c.leido = _leido(cid); return topeDe(cid) === tope && quitable(conMeta(m), l, r.c); })) { n++; _repinta(id, r.quita[i]); }
    }
    if (n) console.log('[TOPE] ' + cid + ': ' + n + ' archivo(s) quitados para caber en ' + Math.round(topeDe(cid) / MB) + ' MB'); // i18n-ok: registro
  } catch (e) { console.warn('[TOPE] ' + cid + ': ' + ((e && e.message) || e)); } finally { delete _enMarcha[cid]; }
  if (topeDe(cid) && topeDe(cid) !== tope) return n + await aplicaTope(cid); // cambió entretanto: se mira con el de ahora
  return n;
}
function _repinta(id, m) {
  var el = document.querySelector('.message[data-msg-id="' + id + '"] .msg-content');
  if (!el) return;
  var cap = el.querySelector('.msg-caption'), cita = el.querySelector('.msg-quote'); el.textContent = ''; if (cita) el.appendChild(cita); pintaQuitado(el, m); if (cap) el.appendChild(cap);
}
/** La burbuja de un mensaje con el archivo quitado: su nombre (si lo tenía) y por qué ya no está. */
export function pintaQuitado(host, m) {
  var meta = (m && m.attachmentMeta) || {}, b = document.createElement('div'), tx = document.createElement('span');
  b.className = 'nx-quitado';
  if (meta.name && m.attachmentType !== 'image' && m.attachmentType !== 'audio') { var nm = document.createElement('b'); nm.textContent = String(meta.name).slice(0, 80); b.appendChild(nm); }
  tx.textContent = t('tope_gone', 'Se quitó para liberar espacio');
  b.appendChild(tx);
  if (Number(meta.size) > 0) { var sz = document.createElement('span'); sz.textContent = _fmtSize(Number(meta.size)); b.appendChild(sz); }
  host.appendChild(b);
}

function _nombre(b) { return b >= 1024 * MB ? (b / 1024 / MB) + ' GB' : (b / MB) + ' MB'; }
/** La fila de Información del chat. */
export function topeFila(cid) {
  return { label: t('tope_title', 'Espacio de este chat'), sub: topeDe(cid) ? t('tope_upto', 'Hasta {n}').replace('{n}', _nombre(topeDe(cid))) : '', cls: 'chat-tope', fn: function() { abreTope(cid); } };
}
export async function abreTope(cid) {
  cid = _n(cid);
  var r = await _mira(cid, 0), cur = topeDe(cid);
  var elige = function(b) { return function() { _elige(cid, b); }; };
  return openSheet('nexo-tope-sheet', t('tope_title', 'Espacio de este chat'),
    (r ? t('tope_now', 'Fotos, vídeos, audios y archivos: {n}.').replace('{n}', _fmtSize(r.ocupa)) + ' ' : '') +
      t('tope_note', 'Al pasar del tope se quitan de este teléfono los archivos más viejos que ya viste. Nunca los textos, lo destacado, lo fijado ni lo de las últimas 24 horas.'),
    [{ label: (cur ? '' : '✓ ') + t('tope_none', 'Sin tope'), cls: 'tope-0', fn: elige(0) }].concat(OPCIONES.map(function(b) {
      return { label: (b === cur ? '✓ ' : '') + _nombre(b), cls: 'tope-' + b / MB, fn: elige(b) };
    }), [{ label: t('chat_cancel', 'Cancelar'), cls: 'mm-cancel', fn: function() {} }]));
}
async function _elige(cid, b) {
  var pon = function() { ponTope(cid, b); _showInfoToast(b ? t('tope_set', 'Tope puesto: {n}').replace('{n}', _nombre(b)) : t('tope_none', 'Sin tope'), 1800); if (b) aplicaTope(cid); };
  var r = b ? await _mira(cid, b) : null;
  if (!r || !r.quita.length) { pon(); return; }
  openSheet('nexo-tope-ok', t('tope_ask', 'Archivos que se quitarán: {n}').replace('{n}', r.quita.length),
    t('tope_ask_note', 'Son los más viejos que ya viste ({s}). Se quitan de este teléfono y no se pueden recuperar.').replace('{s}', _fmtSize(r.libera)), [
      { label: t('tope_ask_ok', 'Quitar y poner el tope'), cls: 'tope-ok', icon: 'nx-trash', danger: true, fn: pon },
      { label: t('chat_cancel', 'Cancelar'), cls: 'mm-cancel', fn: function() {} }]);
}
if (typeof window !== 'undefined') {
  var todos = function() { Object.keys(_m).reduce(function(p, c) { return p.then(function() { return aplicaTope(c); }); }, Promise.resolve()); };
  setTimeout(todos, 60000); setInterval(todos, 3600000); // lo de las últimas 24 h no se toca: basta mirar cada hora
  window.addEventListener('nexo:contacto:unido', function(e) { var d = (e && e.detail) || {}; _une(d.de, d.a); });
  window.NEXO_tope = { pon: ponTope, de: topeDe, aplica: aplicaTope, abre: abreTope };
}
