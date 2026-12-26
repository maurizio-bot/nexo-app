/**
 * D-5 (dueño 22-12): PROGRAMAR un mensaje de texto. Se queda en este teléfono (nexo_programados.json y su .bak, cifrados en reposo) y a su
 * hora sale como cualquier otro mensaje, con su cifrado y sus caminos. Nunca se pierde ni pasa en silencio:
 *  - la app abierta o en segundo plano lo manda ella (reloj propio y, si el teléfono dormía, el despertador del nativo: onProgramado);
 *  - cerrada o congelada, el nativo avisa (ProgramadosHome.kt) y al abrirla sale solo; si ya pasó mucho (TARDE_MS), o a su hora no podía
 *    salir (contacto bloqueado, grupo donde no puedo escribir), no se manda sin preguntar: se queda en la barra con «No salió a su hora»;
 *  - el id del mensaje (sid) lleva la hora en que sale de verdad y se guarda ANTES de mandarlo: si la app muere entre mandarlo y quitarlo de
 *    la lista, el reintento es el mismo mensaje, no otro. Solo se quita de la lista cuando su chat ya está en el disco.
 * Se programa manteniendo pulsado el botón de enviar o desde el clip (programados_ui.js).
 */
import { rndId } from '../core/rnd_id.js';
import { _normId } from './chat_format.js';
import { storeGuard } from '../vault/carga_segura.js';
import { vaultLoadMessages, vaultFindContactByNexoId, vaultMessagesDurable } from '../vault/vault_manager.js';
import { _sendTextTo } from './send.js';
import { isBlocked } from './bloqueo.js';
import { corta } from './corta.js'; // F-167

export var PROG_FILE = 'nexo_programados.json';
export var TARDE_MS = 12 * 3600000, PROG_MAX = 100;
var _l = [], _borrados = {}, _guard = storeGuard(PROG_FILE, function() { _guarda().catch(function() {}); });
var _t = null, _corre = false, _listo = false, _leido = false;
var CID_RE = /^(nx|gr)[0-9a-z]{8}$/, ID_RE = /^p[0-9a-z]{10,40}$/i, SID_RE = /^(msg|gm)[0-9a-z]{10,40}$/i;

function _bi() { return window.bleInterface || null; }
function _pl() { return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }
function _grupo(cid) { var b = _bi(), gs = b && b.groups; return gs && gs.isGroup(cid) ? gs : null; }
function _nombre(cid) { var gs = _grupo(cid), c = gs ? gs.get(cid) : vaultFindContactByNexoId(cid); return String((c && c.name) || ''); }
function _vale(x) { return !!x && CID_RE.test(x.cid) && ID_RE.test(x.id) && typeof x.t === 'string' && !!x.t && x.at > 0; }
function _uno(id) { return _l.filter(function(y) { return y.id === id; })[0]; }

/** Los de un chat (o todos), por hora. */
export function programadosDe(cid) { var c = cid ? _normId(cid) : ''; return _l.filter(function(x) { return !c || x.cid === c; }).sort(function(a, b) { return a.at - b.at; }); }
/** ¿Se le pasó la hora (hace mucho, o sin poder salir) y ya no debe salir solo? */
export function programadoTarde(x) { return !!x.no || Date.now() - x.at > TARDE_MS; }
/** ¿Se puede escribir ahora en ese chat? (contacto que sigue y no está bloqueado; grupo donde puedo escribir) */
export function programadoPuede(cid) {
  if (/^gr/.test(cid)) { var gs = _grupo(cid), g = gs && gs.get(cid); return !!g && !g.left && !g.kicked && !(g.s && typeof gs.canWrite === 'function' && !gs.canWrite(cid)); }
  return !!vaultFindContactByNexoId(cid) && !isBlocked(cid);
}

// Guarda la lista (y su copia). Rechaza si no se pudo, o si aún no se ha podido leer lo de antes (carga_segura.js)
function _guarda() {
  var p = _pl(), c = JSON.stringify({ v: 1, l: _l.map(function(x) { return { id: x.id, cid: x.cid, t: x.t, p: x.p, at: x.at, sid: x.sid, no: x.no }; }) });
  if (!p || typeof p.saveToFile !== 'function') return Promise.resolve();
  if (_guard.hold()) return Promise.reject(new Error('sin leer'));
  return Promise.resolve(p.saveToFile({ filename: PROG_FILE, content: c })).then(function() { Promise.resolve(p.saveToFile({ filename: PROG_FILE.replace('.json', '.bak.json'), content: c })).catch(function() {}); });
}
// Al nativo solo le va para quién y cuándo, nunca el texto; y nada hasta haber leído la lista (una vacía le quitaría su despertador). Lo que no
// podría salir no se le da: su aviso diría «toca para mandarlo». fuera = chats sin ninguno vencido: su aviso, si lo hay, ya no hace falta
var _dados = {}, _reN = null;
function _alNativo() {
  var p = _pl(), ahora = Date.now(), venc = {}, sale = _l.filter(function(x) { return !x.no && programadoPuede(x.cid); });
  if (!p || typeof p.setProgramados !== 'function' || !_listo || !_leido) return;
  sale.forEach(function(x) { if (x.at <= ahora) venc[x.cid] = 1; });
  var fuera = Object.keys(_dados).filter(function(c) { return !venc[c]; });
  _l.forEach(function(x) { _dados[x.cid] = 1; });
  var otra = function() { clearTimeout(_reN); _reN = setTimeout(_alNativo, 30000); };
  try { Promise.resolve(p.setProgramados({ lista: sale.map(function(x) { return { id: x.id, chat: x.cid, name: _nombre(x.cid), at: x.at }; }), fuera: fuera })).then(function(r) { if (r && r.ok === false) otra(); }, otra); } catch (e) { otra(); }
}
function _avisa() { _alNativo(); _reloj(); try { window.dispatchEvent(new CustomEvent('nexo:programados')); } catch (e) {} }
function _cambio() { var g = _guarda(); _avisa(); return g; }

/** Programa un texto. wire = lo que saldrá (texto, o envuelto con su cita). Promesa: el elemento, o null si no vale o no se pudo guardar. */
export function programar(cid, wire, plain, at) {
  cid = _normId(cid);
  var x = { id: 'p' + Date.now().toString(36) + rndId(9), cid: cid, t: String(wire || ''), p: corta(plain, 200), at: at };
  if (!_vale(x) || at <= Date.now() || _l.length >= PROG_MAX || !programadoPuede(cid)) return Promise.resolve(null);
  _l.push(x);
  return _cambio().then(function() { console.log('[PROG] Mensaje programado para ' + new Date(at).toISOString()); return x; }, function() { // i18n-ok: registro
    _l = _l.filter(function(y) { return y !== x; }); _avisa(); return null;
  });
}
function _quita(id) { _borrados[id] = 1; _l = _l.filter(function(x) { return x.id !== id; }); return _cambio().catch(function() {}); }
/** false = ya está saliendo: no se puede borrar ni mover. */
export function quitarProgramado(id) { var x = _uno(id); if (!x || x.va) return false; _quita(id); return true; }
export function moverProgramado(id, at) {
  var x = _uno(id);
  if (!x || x.va || x.sid || at <= Date.now()) return Promise.resolve(null);
  var de = x.at, no = x.no; x.at = at; delete x.no;
  return _cambio().then(function() { return x; }, function() { x.at = de; if (no) x.no = no; _avisa(); return null; });
}

function _guardado(x) { return vaultLoadMessages(x.cid).then(function(l) { return (l || []).some(function(m) { return (m.msgId || m.messageId) === x.sid; }); }); }
/** Manda x ({ cid, t, p, sid }) una sola vez: con ese id ya en su chat no sale otra. true = su chat ya está en el disco: desde ahí lo cuida lo
 *  de siempre (⏳, reenvíos, ✓✓) y quien lo guardaba lo puede quitar. También lo contestado en un aviso (aviso_botones.js). */
export async function mandaUna(x) {
  if (!(await _guardado(x))) {
    if (_grupo(x.cid)) window.NEXO_sendGroupText(x.cid, x.t, x.p, x.sid);
    else _sendTextTo(x.cid, x.t, x.p, false, x.sid);
    for (var i = 0; i < 40 && !(await _guardado(x)); i++) await new Promise(function(r) { setTimeout(r, 150); });
  }
  return (await _guardado(x)) && !!(await vaultMessagesDurable(x.cid, x.sid));
}
/** F-196: una respuesta del aviso que no puede salir (bloqueado, grupo donde no puedo escribir): se queda en la barra del chat, que dice
 *  «No se envió» (no: 2). true = guardada. */
export function programadoSinSalir(cid, t, p, sid) {
  if (!_leido) return Promise.resolve(false);
  var id = 'p' + sid.replace(/^(msg|gm)/, '');
  if (!_uno(id)) { var x = { id: id, cid: cid, t: t, p: corta(p, 200), at: Date.now(), no: 2 }; if (!_vale(x)) return Promise.resolve(false); _l.push(x); }
  return _cambio().then(function() { return true; }, function() { return false; });
}
async function _manda(x) {
  if (!x.sid) { x.sid = (_grupo(x.cid) ? 'gm' : 'msg') + Date.now() + rndId(9); try { await _guarda(); } catch (e) { delete x.sid; return false; } }
  if (!(await mandaUna(x))) { console.warn('[PROG] ' + x.sid + ' aún sin guardar en su chat: se reintenta'); return false; } // i18n-ok: registro
  console.log('[PROG] ' + x.sid + ' sale (' + Math.round((Date.now() - x.at) / 1000) + ' s después de su hora)'); // i18n-ok: registro
  await _quita(x.id);
  return true;
}
export async function enviarProgramadoYa(id) {
  var x = _uno(id);
  if (!x || x.va || !programadoPuede(x.cid)) return false;
  x.va = 1; try { return await _manda(x); } catch (e) { return false; } finally { delete x.va; }
}

/** Los que ya toca. Se llama con el reloj, al volver a la app y cuando despierta el nativo. */
export async function repasaProgramados() {
  if (_corre || !_listo || !_leido) return;
  _corre = true;
  try {
    var toca = programadosDe().filter(function(x) { return x.at <= Date.now() && (x.sid || !programadoTarde(x)); }), cambia = false;
    for (var i = 0; i < toca.length; i++) {
      if (programadoPuede(toca[i].cid)) await enviarProgramadoYa(toca[i].id);
      else if (!toca[i].no) { toca[i].no = 1; cambia = true; }
    }
    if (cambia) await _cambio().catch(function() {});
  } catch (e) { console.warn('[PROG] ' + (e && e.message)); } finally { _corre = false; _reloj(); }
}
function _reloj() {
  clearTimeout(_t); _t = null;
  if (!_l.length) return;
  var ahora = Date.now(), prox = Math.min.apply(null, _l.map(function(x) { return x.at > ahora ? x.at - ahora : 60000; }));
  _t = setTimeout(function() { repasaProgramados(); }, Math.max(250, Math.min(prox, 60000))); // cada minuto como mucho: el reloj del teléfono puede cambiar
}

// Un contacto que reinstaló y se unió a su NEXO ID nuevo: los suyos pasan al nuevo. Un contacto borrado o un grupo del que salí: fuera con su chat
function _une(de, a) { var n = 0; _l.forEach(function(x) { if (x.cid === de) { x.cid = a; n++; } }); if (n) _cambio().catch(function() {}); }
function _sinChat(ids) { var l = _l.filter(function(x) { return ids.indexOf(x.cid) >= 0 && !x.va; }); if (!l.length) return; l.forEach(function(x) { _borrados[x.id] = 1; }); _l = _l.filter(function(x) { return l.indexOf(x) < 0; }); _cambio().catch(function() {}); }

/** Al arrancar, con los contactos leídos: listo = promesa de que ya sé quién soy y qué grupos hay. */
export function programadosInstala(listo) {
  var p = _pl(), pon = function(o) {
    ((o && Array.isArray(o.l)) ? o.l : []).forEach(function(x) {
      if (_vale(x) && !_borrados[x.id] && !_uno(x.id)) _l.push({ id: x.id, cid: x.cid, t: x.t, p: String(x.p || ''), at: x.at, sid: SID_RE.test(x.sid || '') ? x.sid : undefined, no: x.no === 2 ? 2 : x.no ? 1 : undefined });
    });
    _leido = true;
    if (_listo) { _avisa(); repasaProgramados(); }
  };
  var lee = !p || typeof p.loadFromFile !== 'function' ? Promise.resolve(pon(null)) : _guard.load(p, function(o) {
    if (o) { pon(o); return; }
    // no hay, o no servía (carga_segura lo apartó): la copia de la última vez que se guardó bien
    return Promise.resolve(p.loadFromFile({ filename: PROG_FILE.replace('.json', '.bak.json') })).then(function(r) { var c = null; try { c = r && r.exists && r.content ? JSON.parse(r.content) : null; } catch (e) {} pon(c); }, function() { pon(null); });
  });
  window.addEventListener('nexo:contacto:unido', function(e) { var d = (e && e.detail) || {}; _une(_normId(d.de), _normId(d.a)); });
  window.addEventListener('nexo:ble:contactRemoved', function(e) { _sinChat([_normId(e && e.detail && e.detail.nexoId)]); });
  window.addEventListener('nexo:groups', function() {
    var b = _bi(), gs = b && b.groups; if (!_listo || !gs || gs.loaded === false) return;
    _sinChat(_l.map(function(x) { return x.cid; }).filter(function(c) { var g = /^gr/.test(c) ? gs.get(c) : 1; return !g || g.left; }));
  });
  document.addEventListener('visibilitychange', function() { if (document.visibilityState === 'visible') repasaProgramados(); });
  try { if (p && typeof p.addListener === 'function') p.addListener('onProgramado', function() { repasaProgramados(); }); } catch (e) {}
  return Promise.all([lee, Promise.resolve(listo).catch(function() {})]).then(function() { _listo = true; if (_leido) _avisa(); return repasaProgramados(); });
}
