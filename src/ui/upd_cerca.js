/**
 * NEXO — F-109, parte 3: actualizar Nexbeat desde el teléfono de un contacto cercano, sin internet. Solo desde Ajustes.
 * La página pide, pregunta y muestra; quién, qué archivo y si vale lo decide el nativo (PluginUpdCerca.kt, UpdCaja.kt, UpdCerca.kt).
 *
 * Acción oculta cifrada { type:'nexo_act', act:'uc', op, … }:
 *   v  ¿qué versión tienes?   →  va { b, s } solo si puedo pasarla. Quien pregunta NO dice la suya.
 *   p  { id } pásamela        →  o { id, s, h, k } dijo que sí (tamaño, hash y clave) · n { id, w } no · x { id } cancelada (cualquiera de los dos)
 * El archivo va por big_file (Wi-Fi, Wi-Fi Direct o Bluetooth), nunca al chat. Solo entre contactos con la clave comprobada, sin bloquear y con
 * camino directo, y solo si el mensaje llegó cifrado. La app de tienda ni lo enseña, ni lo ofrece, ni contesta.
 */
import { t } from './i18n.js';
import { _getBLEContacts, _normId, _showToast } from './ble_helpers.js';
import { _sendTextTo } from './send.js';
import { isBlocked } from './bloqueo.js';
import { openSheet } from './chat_sheet.js';
import { isStoreBuild } from './store_flag.js';
import { updaterBuildNum, updaterEnLlamada } from './updater.js';
import { bigUpd, bigEsUpd } from './big_file.js';
import { vaultDeleteMessage } from '../vault/vault_manager.js';

var ID_RE = /^upd-[A-Za-z0-9_-]{1,60}$/, HEX64 = /^[0-9a-f]{64}$/i;
var PREGUNTA_MS = 120000;                 // sin respuesta de quien la tiene en 2 min, se cancela
var ESPERA_MS = 180000;                   // y quien la pide deja de esperar en 3 min (su pregunta, más lo que tarda en prepararse)
var QUIETO_MS = 600000;                   // ya aceptada: sin moverse nada en 10 min, se suelta
var OTRA_MS = 15000;                      // cortada o sin noticias: quien la recibe la pide otra vez y sigue desde lo que tiene
var VERSION_GAP_MS = 5000;                // a la misma persona no se le contesta la versión más seguido que esto
var _outIds = new Map(), _vistos = new Map(), _dichas = new Map();
var _pido = null;                         // lo mío: { nx, id, key, fase:'espera'|'baja'|'abre', timer, movio, bytes }
var _paso = null;                         // lo que paso: { nx, id, fase:'pregunta'|'prepara'|'manda', timer, hoja }
var _lista = 0;                           // versión recibida, comprobada y lista para instalar

function _pl() { var p = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE; return p && typeof p.updCerca === 'function' ? p : null; }
function _bigs() { return window.bleInterface && window.bleInterface.bigFiles; }
function _nat(o) { var p = _pl(); return p ? Promise.resolve(p.updCerca(o)).then(function(r) { return r || { ok: false }; }, function(e) { return { ok: false, reason: String(e && e.message) }; }) : Promise.resolve({ ok: false, reason: 'unavailable' }); }
export function updCercaDisponible() { return !isStoreBuild() && !!_pl() && updaterBuildNum() != null; }

function _contacto(nx) { return _getBLEContacts().find(function(c) { return _normId(c.nexoId || c.deviceUUID) === nx; }) || null; }
/** Contacto con la clave comprobada y sin bloquear. */
function _deFiar(nx) { var c = _contacto(nx); return !!(c && c.publicKey && !c.pkHearsay && !c.pkNoSig && !c.pendingKey && !isBlocked(nx)); }
function _cerca(nx) { var b = _bigs(); return !!(b && b.route(nx)); }
function _nombre(nx) { var c = _contacto(nx); return (c && c.name) || nx.toUpperCase(); }
function _ms(k, v) { var o = typeof window !== 'undefined' && window.NEXO_UPDC_MS; return o && o[k] > 0 ? o[k] : v; } // solo pruebas
function _corta(id) { var p = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE; if (p && typeof p.bigCancel === 'function') Promise.resolve(p.bigCancel({ id: id })).catch(function() {}); }
function _mb(n) { return Math.max(1, Math.round((Number(n) || 0) / 1048576)) + ' MB'; }
function _manda(nx, o) {
  var id = _sendTextTo(nx, JSON.stringify(Object.assign({ type: 'nexo_act', act: 'uc' }, o)), '', true);
  if (id) _outIds.set(id, nx);
  return id;
}

// ---- Quien la tiene ----
function _pasoFuera(borra) {
  var p = _paso; if (!p) return;
  _paso = null; clearTimeout(p.timer);
  if (p.hoja) p.hoja.remove();
  if (borra) { _corta(p.id); _nat({ mode: 'quitar', id: p.id }); }
}
// Ya aceptada: cada movimiento (la pide, avanza) da otros 10 min; pasados, se suelta y se borra la copia
function _pasoVive(p) { clearTimeout(p.timer); p.timer = setTimeout(function() { if (_paso === p) { _pasoFuera(true); _manda(p.nx, { op: 'x', id: p.id }); } }, _ms('quieto', QUIETO_MS)); }
function _preguntan(nx, id, size) {
  var hoja = openSheet('nexo-updcerca-dar', t('updc_ask_title', 'Pasar tu versión de Nexbeat'), t('updc_ask', '{n} quiere tu versión de Nexbeat ({m}). Se manda de teléfono a teléfono, sin internet.').replace('{m}', _mb(size)).replace('{n}', function() { return _nombre(nx); }), [
    { cls: 'updc-si', icon: 'nx-share', label: t('updc_give', 'Pasársela'), fn: function() { _doy(nx, id); } },
    { cls: 'updc-no', icon: 'mute-8h', label: t('upd_later', 'Ahora no'), fn: function() { _niego(nx, id); } }
  ]);
  hoja.onclick = function(e) { if (e.target === hoja) _niego(nx, id); };
  _paso = { nx: nx, id: id, fase: 'pregunta', hoja: hoja, timer: setTimeout(function() { _niego(nx, id); }, _ms('pregunta', PREGUNTA_MS)) };
}
function _niego(nx, id) { if (_paso && _paso.id === id && _paso.fase === 'pregunta') { _pasoFuera(false); _manda(nx, { op: 'n', id: id }); } }
function _doy(nx, id) {
  var p = _paso;
  if (!p || p.id !== id || p.fase !== 'pregunta') return;
  clearTimeout(p.timer); p.hoja = null; p.fase = 'prepara';
  _nat({ mode: 'preparar', id: id }).then(function(r) {
    if (_paso !== p) { if (r.ok) _nat({ mode: 'quitar', id: id }); return; } // cancelada mientras se preparaba
    if (!r.ok) { _pasoFuera(true); _manda(nx, { op: 'n', id: id, w: r.reason === 'espacio' ? 'espacio' : 'fallo' }); _showToast(t('updc_prep_fail', 'No se pudo preparar tu versión para pasarla'), 'error'); return; }
    p.fase = 'manda'; _pasoVive(p);
    _manda(nx, { op: 'o', id: id, s: r.size, h: r.sha, k: r.key }); // el archivo sale cuando él dice que lo apuntó (gr)
    _showToast(t('updc_sending', 'Pasando tu versión de Nexbeat…'), 'info');
  });
}
/** big_file: ¿puede `nx` pedir (gr) este archivo? Solo aquel a quien dije que sí, y mientras dure. */
export function updCercaPuedePedir(nx, id) { return !!(_paso && _paso.fase === 'manda' && _paso.id === id && _paso.nx === _normId(nx)); }

// ---- Quien la quiere ----
/** big_file: la oferta sellada de un id de actualización (null = no la pedí a ese contacto o aún no contestó). */
export function updCercaOferta(from, id) { return _pido && _pido.id === id && _pido.nx === _normId(from) && _pido.sha ? { h: _pido.sha } : null; }
function _pidoFuera(avisa) {
  var p = _pido; if (!p) return;
  _pido = null; clearTimeout(p.timer);
  if (p.id) { _nat({ mode: 'quitar', from: p.nx, id: p.id }); if (avisa) _manda(p.nx, { op: 'x', id: p.id }); }
  _pinta();
}
function _pide(nx) {
  if (_pido || !_deFiar(nx) || !_cerca(nx)) { _pinta(); return; }
  var p = _pido = { nx: nx, id: '', fase: 'espera' };
  p.timer = setTimeout(function() { if (_pido === p) { _pidoFuera(true); _falla('no'); } }, _ms('espera', ESPERA_MS));
  _pinta();
  _nat({ mode: 'pedir', from: nx }).then(function(r) {
    if (_pido !== p) return;
    if (!r.ok || !ID_RE.test(String(r.id))) { _pidoFuera(false); _falla(''); return; }
    p.id = r.id; _manda(nx, { op: 'p', id: r.id });
  });
}
function _falla(why) {
  _showToast(why === 'espacio' ? t('updc_no_space', 'No hay espacio suficiente en el teléfono') : why === 'no' ? t('updc_denied', 'No la pasó esta vez') : t('updc_bad', 'No se pudo recibir la actualización'), 'warn');
  _pinta();
}
function _contesto(p, act) {
  var size = Number(act.s), sha = String(act.h || ''), key = String(act.k || '');
  if (p.sha || !(size > 0) || !HEX64.test(sha) || !HEX64.test(key)) return;
  _nat({ mode: 'oferta', from: p.nx, id: p.id, size: size, sha: sha }).then(function(r) {
    if (_pido !== p) return;
    if (!r.ok) { _pidoFuera(true); _falla(r.reason); return; }
    p.sha = sha.toLowerCase(); p.key = key; p.fase = 'baja';
    clearTimeout(p.timer); p.movio = Date.now();
    _pideArchivo(p); _pinta();
  });
}
// Pide el archivo y vigila: si se corta o nadie contesta, lo pide otra vez en cuanto hay por dónde. Diez minutos sin que llegue nada: se deja.
function _pideArchivo(p) {
  if (_pido !== p || p.fase !== 'baja') return;
  var b = _bigs(), s = b && b.state(p.id), otra = _ms('otra', OTRA_MS), va = !!(s && s.state === 'receiving');
  if (va && (Number(s.bytes) || 0) > (p.bytes || 0)) { p.bytes = Number(s.bytes); p.movio = Date.now(); }
  if (Date.now() - p.movio > _ms('quieto', QUIETO_MS)) { _pidoFuera(true); _falla(''); return; }
  if (b && !va) b.request(p.nx, p.id);
  p.timer = setTimeout(function() { _pideArchivo(p); }, otra);
}
function _llego(p) {
  clearTimeout(p.timer); p.fase = 'abre'; _pinta();
  _nat({ mode: 'recibida', from: p.nx, id: p.id, key: p.key }).then(function(r) {
    if (_pido === p) _pido = null;
    if (r.ok) { _lista = Number(r.version) || 0; _showToast(t('updc_ready', 'Actualización recibida: lista para instalar'), 'success'); _pinta(); } else _falla(r.reason);
  });
}
function _instala() {
  _nat({ mode: 'instalar' }).then(function(r) {
    if (r.ok) return;
    if (r.reason === 'install_permission') _showToast(t('upd_need_permission_install', 'Permite a Nexbeat instalar aplicaciones y vuelve a tocar «Instalar».'), 'warn');
    else { _lista = 0; _falla(r.reason); }
  });
}

/** Llegó una acción «uc» (chat_actions). cifrada = llegó cifrada de punta a punta. */
export function updCercaAccion(sender, act, cifrada) {
  var nx = _normId(sender), id = String(act.id || ''), op = act.op;
  if (!cifrada || !updCercaDisponible() || !_deFiar(nx)) return;
  if (op === 'v') {
    if (!_cerca(nx) || Date.now() - (_dichas.get(nx) || 0) < VERSION_GAP_MS) return;
    _dichas.set(nx, Date.now());
    _nat({ mode: 'estado' }).then(function(r) { if (r.ok && r.puedoPasar) _manda(nx, { op: 'va', b: updaterBuildNum(), s: r.size }); });
    return;
  }
  if (op === 'va') { if (_vistos.has(nx) && Number(act.b) > 0) { _vistos.set(nx, { b: Math.floor(Number(act.b)), s: Number(act.s) || 0 }); _pinta(); } return; }
  if (!ID_RE.test(id)) return;
  if (op === 'p') {
    if (_paso) { if (_paso.id !== id) _manda(nx, { op: 'n', id: id, w: 'ocupado' }); return; }
    if (!_cerca(nx)) { _manda(nx, { op: 'n', id: id }); return; }
    if (updaterEnLlamada()) { _manda(nx, { op: 'n', id: id, w: 'ocupado' }); return; } // en una llamada no se le pregunta
    _paso = { nx: nx, id: id, fase: 'mira' }; var yo = _paso;
    _nat({ mode: 'estado' }).then(function(r) {
      if (_paso !== yo) return;
      _paso = null;
      if (r.ok && r.puedoPasar) _preguntan(nx, id, r.size); else _manda(nx, { op: 'n', id: id });
    });
    return;
  }
  if (op === 'x') { if (_paso && _paso.nx === nx && _paso.id === id) _pasoFuera(_paso.fase !== 'pregunta'); if (_pido && _pido.nx === nx && _pido.id === id) { _pidoFuera(false); _falla('no'); } return; }
  if (!_pido || _pido.nx !== nx || _pido.id !== id) return;
  if (op === 'o') _contesto(_pido, act);
  else if (op === 'n') { _pidoFuera(false); _falla(act.w === 'espacio' || act.w === 'fallo' ? '' : 'no'); }
}

// ---- Ajustes ----
function _estadoTexto() {
  if (!_pido) return '';
  var s = _bigs() && _pido.id ? _bigs().state(_pido.id) : null;
  if (_pido.fase === 'espera') return t('updc_waiting', 'Esperando a que acepte…');
  if (_pido.fase === 'abre') return t('updc_checking', 'Comprobando…');
  return t('upd_downloading', 'Descargando…') + (s && s.total > 0 && s.bytes > 0 ? ' ' + Math.min(99, Math.floor(s.bytes * 100 / s.total)) + ' %' : '');
}
function _pinta() {
  var box = document.getElementById('nexo-updcerca-lista'); if (!box) return;
  box.textContent = '';
  var fila = function(txt, btn, fn, cls) {
    var d = document.createElement('div'); d.className = 'nx-updc-fila'; d.style.cssText = 'display:flex;align-items:center;gap:10px;margin:8px 0;';
    var s = document.createElement('span'); s.style.cssText = 'flex:1;min-width:0;font-size:14px;'; s.textContent = txt; d.appendChild(s);
    if (btn) { var b = document.createElement('button'); b.className = 'nx-btn ' + cls; b.textContent = btn; b.onclick = fn; d.appendChild(b); }
    box.appendChild(d);
  };
  if (_lista) fila(t('upd_ready_status', 'Descargada: lista para instalar') + ' (' + _lista + ')', t('upd_install', 'Instalar'), _instala, 'nx-btn-primary');
  if (_pido) { fila(_nombre(_pido.nx) + ' · ' + _estadoTexto(), t('chat_cancel', 'Cancelar'), function() { _pidoFuera(true); }, ''); return; }
  var me = updaterBuildNum(), hay = 0;
  _vistos.forEach(function(v, nx) { if (v && v.b > me && v.b > _lista) { hay++; fila(_nombre(nx) + ' · ' + t('updc_has', 'versión {v}').replace('{v}', v.b) + (v.s ? ' (' + _mb(v.s) + ')' : ''), t('updc_request', 'Pedírsela'), function() { _pide(nx); }, 'nx-btn-primary'); } });
  if (!hay && !_lista && _vistos.size) fila(t('updc_none', 'Ningún contacto cercano ha dicho que tenga una versión más nueva.'));
}
function _busca() {
  _vistos.clear();
  _getBLEContacts().forEach(function(c) { var nx = _normId(c.nexoId || c.deviceUUID); if (_deFiar(nx) && _cerca(nx)) { _vistos.set(nx, null); _manda(nx, { op: 'v' }); } });
  if (!_vistos.size) _showToast(t('updc_nobody', 'No hay contactos cerca ahora. Acerca los teléfonos y abre Nexbeat en los dos.'), 'info');
  _pinta();
}
export function updCercaInnerHtml() {
  if (!updCercaDisponible()) return '';
  return '<div id="nexo-updcerca" style="margin-top:14px;"><div class="nx-sub" style="margin-bottom:8px;">' + t('updc_sub', 'Sin internet: un contacto cercano con una versión más nueva te la puede pasar de teléfono a teléfono.') + '</div>' +
    '<button id="nexo-updcerca-busca" class="nx-btn">' + t('updc_find', 'Buscar en contactos cercanos') + '</button><div id="nexo-updcerca-lista"></div></div>';
}
export function renderUpdCerca(sheet) {
  var b = sheet && sheet.querySelector('#nexo-updcerca-busca'); if (!b) return;
  b.onclick = _busca;
  _nat({ mode: 'estado' }).then(function(r) { if (r.ok) { _lista = Number(r.lista) || 0; _pinta(); } });
  _pinta();
}

bigUpd.oferta = updCercaOferta; bigUpd.puedePedir = updCercaPuedePedir;
if (typeof window !== 'undefined') {
  window.addEventListener('nexo:ble:ackStatus', function(e) {
    var d = e && e.detail, nx = d && _outIds.get(d.msgId);
    if (nx && (d.status === 'delivered' || d.status === 'read')) { _outIds.delete(d.msgId); vaultDeleteMessage(nx, d.msgId).catch(function() {}); }
  });
  window.addEventListener('nexo:big', function(e) {
    var d = e && e.detail, id = d && d.id; if (!id || !bigEsUpd(id)) return;
    if (_pido && _pido.id === id) { if (d.state === 'done' && _pido.fase === 'baja') _llego(_pido); else _pinta(); }
    if (!_paso || _paso.id !== id || _paso.fase !== 'manda') return;
    if (d.state === 'done') _pasoFuera(true); // el otro la tiene entera: fuera la copia cifrada
    else if (d.state === 'sending' && Number(d.bytes) > (_paso.bytes || 0)) { _paso.bytes = Number(d.bytes); _pasoVive(_paso); } // cortada: él la pide otra vez
  });
}
