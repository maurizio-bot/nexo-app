/**
 * NEXO — Diagnóstico AUTOMÁTICO al desarrollador (build 2974; pedido del dueño 09-11: «que el diagnóstico se haga solo y
 * que me llegue»). Sus probadores casi nunca mandan el diagnóstico a mano. Ahora, cuando la app detecta un SÍNTOMA
 * (enlace Bluetooth zombi, un envío que agota sus reintentos, un pendiente viejo con el contacto alcanzable, un error de
 * código), arma el mismo texto de Perfil → Copiar diagnóstico (recortado a DIAG_MAX_CHARS, lo más reciente) y lo manda
 * CIFRADO de extremo a extremo al NEXO ID del desarrollador como mensaje OCULTO de protocolo ({type:'nexo_diag'}): no
 * aparece en ningún chat (ni en el del que manda ni en el del que recibe), viaja por el camino que haya (Bluetooth,
 * Wi-Fi, buzón de relés) y, sin camino, queda pendiente y sale solo al volver (misma cola que cualquier mensaje). Nunca
 * sale del teléfono hacia un servicio externo: el repositorio es público y el diagnóstico lleva IDs y direcciones de
 * terceros. Sin contenido de mensajes (el diagnóstico nunca lo tuvo).
 * Límites (patrón Signal/ACRA, investigación 09-11): uno cada GAP_MS, MAX_PER_DAY por día, el mismo síntoma una vez cada
 * SAME_MS; interruptor en Perfil (encendido por defecto en estas builds de prueba, aviso la primera vez que se manda);
 * «últimos envíos» a la vista con ✓ cuando el desarrollador lo confirma. El desarrollador ve «Diagnósticos recibidos (N)»
 * en su Perfil y los copia de una vez (sus propios síntomas van directo a esa lista, sin viajar).
 * Perillas de prueba (tests/sim): window.NEXO_DIAG_DEV, NEXO_AUTODIAG_GAP_MS, NEXO_AUTODIAG_MAX_DAY, NEXO_AUTODIAG_OLD_MS,
 * NEXO_AUTODIAG_SCAN_MS, NEXO_AUTODIAG_PAIR_MS (3020), NEXO_DIAG_SLOW_MS (3020, diag_state.js).
 */
import { _diagnosticText, diagRegistrosListos } from './diag.js';
import { _getBLEContacts, _isResendable, _normId, _showToast, _tooBigForBt } from './ble_helpers.js';
import { _sendTextTo } from './send.js';
import { t } from './i18n.js';
import { diagChannelAvailable, diagChannelInit, diagChannelSend } from './diag_channel.js'; // 2992: canal directo a Claude
import { updaterAvailable } from './updater.js';
import { isStoreBuild } from './store_flag.js';
import { diagPeerBuild, diagPeerBuildChangedAt } from './diag_state.js'; // 01-12: build del contacto implicado
import { cuadreLines } from './diag_cuadre.js'; // 01-12: ¿cuadra el transporte?
import { anonimizarDiag } from './diag_anon.js'; // DECISIÓN 1 (01-12): en la tienda, sin nombres ni IDs de contactos y grupos
import { armarDiag, firmaDe } from '../core/diag/compose.js'; // D1b (13-12): diagnóstico en 3 capas y firmas abiertas (foco.js)
import { agruparPorFirma } from '../core/diag/agrupar.js'; // D1b resto: «Copiar los nuevos» agrupado por firma

export var DIAG_DEV_NX = 'nx1n36c283'; // el S24 del dueño (Fénix conserva el NEXO ID al cambiar de teléfono)
// 3020 (dueño 12-11, «más diagnósticos = más arreglos»): antes 2 h / 3 por día / el mismo síntoma 24 h; se perdían casi
// todos los síntomas de un día malo. Ahora la recogida es cada hora y los límites dejan pasar lo que hace falta.
var GAP_MS = 10 * 60 * 1000;           // como mucho un diagnóstico automático cada 10 min
var MAX_PER_DAY = 12;                  // y 12 completos por día (D1b, plan de diagnóstico 13-12: antes 30; lo de firmas abiertas va al resumen)
var SAME_MS = 2 * 60 * 60 * 1000;      // el mismo síntoma (tipo + detalle) una vez cada 2 h
var DIAG_MAX_CHARS = 40000;            // ~40 KB por envío (cabecera + lo más reciente)
var INBOX_MAX = 20, SENT_MAX = 10;
// 02-12 (dueño: «que lleguen solos los diagnósticos cuando hay un cambio de conexión», para afinar el cambio de caminos con datos reales):
// carril aparte para «cambio_camino» (calidad_live.js lo dispara ~45 s DESPUÉS del cambio, para que traiga cómo terminó): uno cada
// 3 min, 40 por día, el mismo contacto y la misma secuencia una vez cada 20 min.
// D1b (13-12): 10 por día (antes 40); los que pasan del tope cuentan en el resumen diario («silenciados: cambio_camino×N»).
var CAM_GAP_MS = 3 * 60 * 1000, CAM_MAX_DAY = 10, CAM_SAME_MS = 20 * 60 * 1000;
var OLD_PENDING_MS = 30 * 60 * 1000;   // un pendiente de más de 30 min con el contacto ALCANZABLE es un síntoma
var SCAN_MS = 5 * 60 * 1000;           // barrido de pendientes viejos
var KEY_ON = 'nexo_autodiag', KEY_NO = 'nexo_autodiag_no', KEY_STATE = 'nexo_autodiag_state', KEY_INBOX = 'nexo_diag_in';
var _inbox = null, _reportedPending = {}, _errSeen = {}, _ackIds = {};

function _knob(name, def) { try { var v = (typeof window !== 'undefined') ? window[name] : undefined; return (typeof v === 'number' && v >= 0) ? v : def; } catch (e) { return def; } }
function _lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function _lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
function _emit() { try { window.dispatchEvent(new CustomEvent('nexo:autodiag:changed')); } catch (e) {} }
function _me() { var bi = (typeof window !== 'undefined') ? window.bleInterface : null; return _normId(bi && (bi.localNexoId || bi.localDeviceUUID)); }
function _isContact(nx) { return (_getBLEContacts() || []).some(function(c) { return _normId(c.nexoId || c.deviceUUID) === nx; }); }
function _state() { try { var s = JSON.parse(_lsGet(KEY_STATE) || '{}'); return (s && typeof s === 'object') ? s : {}; } catch (e) { return {}; } }
function _saveState(s) { _lsSet(KEY_STATE, JSON.stringify(s)); }
function _dayKey(now) { return new Date(now).toISOString().substring(0, 10); }
function _kb(n) { return Math.max(1, Math.round(n / 1024)); }

// Número de build (lo inyecta el workflow en dist/index.html: window.NEXO_BUILD); en el simulador y en local, «dev».
export function autoDiagBuild() { var b = (typeof window !== 'undefined' && window.NEXO_BUILD) || ''; return /^\d+$/.test(String(b)) ? String(b) : 'dev'; }
// 3253 (dueño 19-11: «que lleguen solo diagnósticos de la última versión»): un teléfono que ya sabe (por el actualizador) que hay una
// versión más nueva no manda diagnósticos: se arreglan los fallos de la última y los de antes ya no se revisan.
function _outdated() { try { return !!updaterAvailable(); } catch (e) { return false; } }
// …y el desarrollador no guarda los que llegan de una build anterior a la suya (también los de teléfonos que aún no tienen este cambio)
function _olderThanMine(build) { var me = autoDiagBuild(); return /^\d+$/.test(String(build || '')) && me !== 'dev' && parseInt(build, 10) < parseInt(me, 10); }
// 2991 (B, dueño 10-11: «el sentido por defecto»): en estas builds de prueba va ENCENDIDO por defecto. Para probadores externos / Google Play
// la compilación fija window.NEXO_DIAG_DEFAULT = 'ask': apagado hasta que la persona conteste una pregunta única («Aceptar» / «Ahora no»).
// Lo que la persona eligió (nexo_autodiag 1/0) manda siempre. El resumen diario de uso (usage_stats.js) usa este mismo interruptor.
// S6 P-31 (dueño 13-12): la APK de GitHub (build numérica) también pregunta antes de mandar nada; solo el simulador («dev») va encendido.
function _defaultAsk() { return (typeof window !== 'undefined') && (window.NEXO_DIAG_DEFAULT === 'ask' || isStoreBuild() || autoDiagBuild() !== 'dev'); } // 25-11: la versión de tienda siempre pregunta
// S6 CAMBIOS (revisora 06:35, b): que la APK de GitHub ahora pregunte (P-31) no cambia cómo se tapa: sigue con colas «…1234»; alias solo
// en la de tienda o con NEXO_DIAG_DEFAULT = 'ask' (como antes de P-31)
function _modoAlias() { return (typeof window !== 'undefined') && (window.NEXO_DIAG_DEFAULT === 'ask' || isStoreBuild()); }
export function autoDiagEnabled() { var v = _lsGet(KEY_ON); if (v === '1') return true; if (v === '0') return false; return !_defaultAsk(); }
/** ¿Falta contestar la pregunta única? (solo con NEXO_DIAG_DEFAULT = 'ask' y sin elección previa) */
// S6 P-31 (texto del dueño 13-12): «Ahora no» vuelve a preguntar UNA sola vez a los 7 días y después nunca (KEY_NO: hora del 1.er «Ahora no»;
// 'nunca' tras el 2.º o si la persona lo cambió a mano en Perfil).
export function autoDiagNeedsAsk() {
  if (!_defaultAsk()) return false; var v = _lsGet(KEY_ON); if (v == null) return true; var no = _lsGet(KEY_NO);
  return v === '0' && /^\d+$/.test(String(no || '')) && Date.now() - Number(no) >= _knob('NEXO_AUTODIAG_REASK_MS', 7 * 86400000);
}
/** Muestra la pregunta única (una vez). Devuelve true si la mostró. */
// DECISIÓN 1 (01-12): onDone sigue con lo demás al contestar. 05-12 (bienvenida ≤ 40 s, ESTANDAR §1.9 l): ya no se pregunta en el arranque
// de una instalación nueva, sino después del primer chat (primeros.js `nexbeat_bienvenida`: la fecha de la portada, '0' al terminar).
function _bienvenidaEnCurso() { var v = Number(_lsGet('nexbeat_bienvenida') || 0); return v > 0 && Date.now() - v < 3 * 86400000; }
// ¿Hay algo a pantalla completa por encima de la pregunta (z 9500, .nx-ask)? Las de arranque (portada, nombre, bloqueo) no cuentan: al quitarse, la
// pregunta queda a la vista, como hasta ahora
function _tapada() {
  var W = window.innerWidth || 0, H = window.innerHeight || 0;
  var hay = Array.prototype.find.call(document.body.children, function(e) {
    var c = window.getComputedStyle(e);
    if (/^(nexo-diag-ask|splash-native|nexo-name-overlay|nexo-lock|ble-panel|ble-overlay|ble-fab-btn|estados-screen|nexo-est-edge)$/.test(e.id) || c.position !== 'fixed' || c.display === 'none' || c.visibility === 'hidden' || c.opacity === '0' || c.pointerEvents === 'none' || !(parseInt(c.zIndex, 10) > 9500)) return false;
    var r = e.getBoundingClientRect();
    if (!r.width && !r.height) return !/translate/.test(c.transform || ''); // (sin medidas: el simulador)
    return r.left <= W * 0.05 && r.top <= H * 0.1 && r.right >= W * 0.95 && r.bottom >= H * 0.9;
  });
  if (hay && _tapaId !== hay.id) { _tapaId = hay.id; console.log('[DIAG] La pregunta espera a que se cierre #' + (hay.id || hay.className)); } // i18n-ok: registro
  return !!hay;
}
var _tapaId = '';
var _tras = []; // lo que sigue a la pregunta, mientras espera
export function autoDiagAskOnce(onDone) {
  try {
    if (!autoDiagNeedsAsk() || _bienvenidaEnCurso() || document.getElementById('nexo-diag-ask')) return false;
    // 22-12 (rojo rev/903497d): con otra pantalla completa por encima (Ajustes, el lector QR…) saldría debajo, sin verse: espera
    if (_tapada()) {
      _tras.push(onDone);
      if (_tras.length === 1) { var iv = setInterval(function() {
        if (_tapada()) return;
        clearInterval(iv); var l = _tras.filter(function(f) { return typeof f === 'function'; }); _tras = [];
        var sigue = function(on) { l.forEach(function(f) { try { f(on); } catch (e) {} }); };
        if (!autoDiagAskOnce(sigue)) sigue();
      }, 500); }
      return true;
    }
    var ov = document.createElement('div'); ov.id = 'nexo-diag-ask';
    ov.className = 'nx-ask'; // B-EST (26-11): el aviso común (nexo_theme.css): tarjeta, título, texto y dos botones parejos
    var box = document.createElement('div');
    box.className = 'nx-ask-card';
    var h = document.createElement('div'); h.className = 'nx-ask-title'; h.textContent = t('diag_ask_title', 'Ayúdanos a mejorar Nexbeat');
    var p = document.createElement('div'); p.className = 'nx-ask-text'; p.textContent = t('diag_ask_text', 'Si aceptas, Nexbeat enviará al equipo de desarrollo solo información técnica sobre el funcionamiento de la app: errores, por qué camino viajó cada envío (Bluetooth, Wi-Fi o internet), si llegó y cuánto tardó, el modelo de tu teléfono, la versión de la app y tu Nexbeat ID (para poder borrar estos datos si lo pides). Nunca se envían tus mensajes, fotos, archivos, audios ni llamadas, ni los nombres o datos de tus contactos y grupos. Todo viaja cifrado. Puedes cambiarlo cuando quieras en Ajustes.');
    var row = document.createElement('div'); row.className = 'nx-ask-actions';
    var no = document.createElement('button'); no.id = 'nexo-diag-ask-no'; no.textContent = t('diag_ask_no', 'Ahora no'); no.className = 'nx-btn';
    var yes = document.createElement('button'); yes.id = 'nexo-diag-ask-yes'; yes.textContent = t('diag_ask_yes', 'Aceptar'); yes.className = 'nx-btn nx-btn-primary';
    var no1 = _lsGet(KEY_NO), done = function(on) { setAutoDiagEnabled(on); if (!on && no1 == null) _lsSet(KEY_NO, String(Date.now())); if (ov.parentNode) ov.parentNode.removeChild(ov); if (typeof onDone === 'function') { try { onDone(on); } catch (e) {} } };
    no.onclick = function() { done(false); }; yes.onclick = function() { done(true); };
    row.appendChild(no); row.appendChild(yes); box.appendChild(h); box.appendChild(p); box.appendChild(row); ov.appendChild(box); document.body.appendChild(ov);
    return true;
  } catch (e) { return false; }
}
export function setAutoDiagEnabled(on) { _lsSet(KEY_ON, on ? '1' : '0'); _lsSet(KEY_NO, 'nunca'); console.log('[AUTODIAG] ' + (on ? 'encendido' : 'apagado') + ' por el usuario'); _emit(); }
// S6 P-31 (cond. 2 revisora/validador 13-12): en una build real el desarrollador es la constante de la build; window.NEXO_DIAG_DEV solo en el simulador
export function autoDiagDevNx() { return _normId((typeof window !== 'undefined' && autoDiagBuild() === 'dev' && window.NEXO_DIAG_DEV) || DIAG_DEV_NX); }

// D1b (plan de diagnóstico 13-12 §3): ficha + eventos v2 + crudo solo alrededor de cada anomalía, tope 16 KB (core/diag/compose.js);
// el texto completo de 40 KB solo con `crudo` (pedido del desarrollador). Devuelve { text, firma }.
function _fullText() { try { return _diagnosticText(); } catch (e) { return 'NEXO diagnóstico (no se pudo armar: ' + (e && e.message) + ')'; } }
function _compose(kind, info, full, firma, crudo) {
  var cq = ''; try { var cl = cuadreLines(); cq = ' · cuadre: ' + (cl.bad ? '⚠ algo no cuadra' : 'todo cuadra'); } catch (e) {} // i18n-ok: 01-12, plan de transporte §7
  return armarDiag(full, { kind: kind, info: info, build: autoDiagBuild(), cuadre: cq, iso: new Date().toISOString(), firma: firma, par: /^par:/.test(kind), crudo: !!crudo });
}
// D1b: lo que no se manda entero (firma abierta, tope de cambios de camino) se cuenta y va en el resumen diario
function _silenciar(all, k) { all.silenciados = all.silenciados || {}; all.silenciados[k] = (all.silenciados[k] || 0) + 1; }

// DECISIÓN 1 del dueño (01-12): lo que SALE en la versión de tienda va sin nombres ni IDs de contactos/grupos (diag_anon.js, alias).
// Dueño 13-12 (PLAN_DIAGNOSTICO §6): las APK de GitHub también salen anonimizadas, con los 4 últimos del ID y sin nombres (modo
// 'cola'; antes iban con nombres por el pedido del 15-11). La detección (contacto viejo, pedido emparejado) usa el original.
// 03-12: la condición es la MISMA que muestra la pregunta («ni los nombres…»): quien vio esa promesa, la tiene (también NEXO_DIAG_DEFAULT='ask').
function _salida(x) {
  var contactos = [], grupos = [];
  try { (_getBLEContacts() || []).forEach(function(c) { contactos.push({ nx: _normId(c.nexoId || c.deviceUUID), name: c.name || c.displayName || '' }); }); } catch (e) {}
  try { var gs = window.bleInterface && window.bleInterface.groups; if (gs && gs.list) Object.keys(gs.list).forEach(function(id) { grupos.push({ gr: id, name: (gs.list[id] && gs.list[id].name) || '' }); }); } catch (e) {}
  return anonimizarDiag(x, { me: _me(), contactos: contactos, grupos: grupos, modo: _modoAlias() ? 'alias' : 'cola' });
}

// Síntoma → diagnóstico al desarrollador. Devuelve por qué NO se mandó, o 'enviado' / 'local' (soy el desarrollador).
// op.crudo (D1b resto): lo pidió el desarrollador con {req:1, crudo:1} → texto completo hasta 40 KB y sin silenciar por firma abierta
export function autoDiagReport(kind, info, op) {
  kind = String(kind || 'sintoma').substring(0, 40); info = String(info == null ? '' : info).substring(0, 120); var crudo = !!(op && op.crudo);
  // F-92: la cuenta «síntomas de hoy» se hace aquí, por donde pasan todos; antes faltaban los que llaman directo (cambio_camino, pendiente_viejo, error y promesa)
  if (!/^par:/.test(kind)) { try { window.dispatchEvent(new CustomEvent('nexo:diag:reporte', { detail: { kind: kind } })); } catch (e) {} }
  if (!autoDiagEnabled()) return 'apagado';
  if (_outdated()) return 'version_vieja';
  // 01-12 (plan de transporte §5; diagnóstico del 01-12 15:47 disparado por un contacto con la 3172): si el síntoma nombra a un
  // contacto con una build MÁS VIEJA que la mía, el fallo puede ser de su versión (que ya no se arregla): se anota aquí y no se manda
  var mp = /^(nx[0-9a-z]{8})\b/.exec(info);
  if (mp && !/^par:/.test(kind) && _olderThanMine(diagPeerBuild(mp[1]))) { console.log('[AUTODIAG] síntoma «' + kind + '» (' + info + '): ese contacto tiene la build ' + diagPeerBuild(mp[1]) + ', anterior a la mía → no se manda'); return 'contacto_viejo'; }
  // 03-12 (diag. automático 3211 del Motorola 09:16, Alex «net→ninguno», build nunca dicha, sin escribir hace 21 días): igual que el
  // «congelado» (02-12), un CAMBIO DE CAMINO de un contacto sin versión conocida casi siempre es una versión vieja que se fue: se
  // apunta aquí y no se manda (con versión conocida y no más vieja, sí)
  if (mp && /^(cambio_camino|perdido_recuperado)/.test(kind) && !diagPeerBuild(mp[1])) { console.log('[AUTODIAG] síntoma «' + kind + '» (' + info + '): sin versión conocida de ese contacto → no se manda'); return 'contacto_sin_version'; } // 03-12: también «perdido_recuperado» (diag. S24 09:26: Alex, sin versión desde el saludo de internet del 02-12 = build vieja; el reenvío ya lo arregla)
  // 07-12 (diag. automático 3239 08:03, Vivo «ble→net→lan · ventana 45 s»: dijo 3232 al empezar y 3239 al final): el contacto se
  // ACTUALIZÓ en ese rato (su app se cerró y volvió: cae su Bluetooth y su Wi-Fi y vuelven). No es un fallo de camino: no se manda
  var vw = /ventana (\d+) s/.exec(info), ch = mp ? diagPeerBuildChangedAt(mp[1]) : 0;
  if (mp && /^cambio_camino/.test(kind) && ch && Date.now() - ch <= ((vw ? +vw[1] : 45) + 60) * 1000) { console.log('[AUTODIAG] síntoma «' + kind + '» (' + info + '): ese contacto se actualizó en ese rato (build ' + diagPeerBuild(mp[1]) + ') → no se manda'); return 'contacto_actualizado'; } // i18n-ok: registro
  var now = Date.now(), all = _state(), dev = autoDiagDevNx(), me = _me(), id = null;
  // 02-12 (dueño): los de CAMBIO DE CAMINO llevan su propio carril de límites (CAM_*): no gastan el cupo de los fallos ni al revés
  var cam = /^(par:)?cambio_camino/.test(kind), s = cam ? (all.cam = all.cam || {}) : all;
  var key = kind + '|' + info;
  if (!crudo && s.same && s.same[key] && now - s.same[key] < (cam ? CAM_SAME_MS : SAME_MS)) return 'repetido'; // D1b resto: el pedido del desarrollador no espera (ya lo limita el emparejado: 1 cada 30 min)
  if (!crudo && s.lastAt && now - s.lastAt < _knob(cam ? 'NEXO_AUTODIAG_CAM_GAP_MS' : 'NEXO_AUTODIAG_GAP_MS', cam ? CAM_GAP_MS : GAP_MS)) return 'espera';
  var day = _dayKey(now); if (s.day !== day) { s.day = day; s.count = 0; }
  if ((s.count || 0) >= (cam ? CAM_MAX_DAY : _knob('NEXO_AUTODIAG_MAX_DAY', MAX_PER_DAY))) { if (cam) { _silenciar(all, kind.replace(/^par:/, '')); _saveState(all); } return 'tope'; }
  var isDev = !!me && me === dev;
  var viaCh = diagChannelAvailable();            // 2992: canal directo a Claude (relés, llave de diagnóstico aparte)
  var devOk = isDev || (!!dev && _isContact(dev));
  if (!devOk && !viaCh) { console.log('[AUTODIAG] síntoma «' + kind + '»: el desarrollador no está entre los contactos → no se manda'); return 'sin_contacto'; }
  // D1b: una firma conocida y abierta (foco.js) con la build de antes de su arreglo no se manda: suma al resumen diario
  var full = _fullText(), fm = firmaDe(full, autoDiagBuild());
  if (fm && fm.estado === 'silenciar' && !crudo) {
    _silenciar(all, kind); s.same = s.same || {}; s.same[key] = now; _saveState(all);
    console.log('[AUTODIAG] síntoma «' + kind + '»: firma conocida y abierta ' + fm.id + ' → no se manda (va al resumen diario)'); // i18n-ok: registro
    return 'silenciado';
  }
  // S6 (E-6, hermano de autodiag.js:157): el TIPO de síntoma también sale por la red de salida (p. ej. «zombi_nx…» llevaba el ID entero)
  var text = _salida(_compose(kind, info, full, fm, crudo)), infoOut = _salida(info), symOut = _salida(kind);
  if (viaCh) { try { diagChannelSend(symOut, infoOut, text, autoDiagBuild()); } catch (e) {} }
  if (isDev) {
    _store({ from: me, at: now, sym: symOut, info: infoOut, build: autoDiagBuild(), text: text, seen: false, local: true });
  } else if (devOk) {
    var wire = JSON.stringify({ type: 'nexo_diag', v: 1, sym: symOut, info: infoOut, build: autoDiagBuild(), at: now, text: text });
    id = _sendTextTo(dev, wire, '', true);
    if (!id) { if (!viaCh) return 'no_envio'; }
    else _ackIds[id] = now;
  }
  s.lastAt = now; s.count = (s.count || 0) + 1;
  s.same = s.same || {}; s.same[key] = now;
  Object.keys(s.same).forEach(function(k) { if (now - s.same[k] > (cam ? CAM_SAME_MS : SAME_MS)) delete s.same[k]; });
  all.sent = all.sent || []; all.sent.unshift({ at: now, sym: kind, info: info, kb: _kb(text.length), id: id, ok: isDev || !devOk });
  if (all.sent.length > SENT_MAX) all.sent.length = SENT_MAX;
  var first = !all.first; if (first) all.first = now;
  _saveState(all);
  console.log('[AUTODIAG] síntoma «' + kind + '»' + (info ? ' (' + info + ')' : '') + ' → diagnóstico ' + (isDev ? 'guardado en este teléfono (soy el desarrollador)' : 'al desarrollador ' + dev + ' (' + id + ')') + ', ' + _kb(text.length) + ' KB');
  if (!cam && !(fm && fm.abierta)) _askPeer(kind, info, now); // D1b (revisora 13-12): sin emparejado solo con firma ABIERTA en FOCO; una solo «conocida» no cambia nada // 3020 (B): el otro teléfono implicado manda el suyo (si lo tiene encendido). Un cambio de camino
  // lo ve también el otro teléfono (pierde o gana el mismo camino conmigo) y manda el suyo solo: pedírselo sería un duplicado
  if (first && !isDev) { try { _showToast(t('autodiag_first_toast', 'Se mandó un diagnóstico técnico al desarrollador (sin tus mensajes). Puedes apagarlo en Perfil.'), 'info'); } catch (e) {} }
  _emit();
  return isDev ? 'local' : 'enviado';
}

// 2989: resumen diario de uso (usage_stats.js): mismo canal cifrado y mismo interruptor; no gasta el cupo de síntomas (2 h / 3 por día).
// Devuelve 'enviado' | 'local' (soy el desarrollador) | 'apagado' | 'sin_contacto' | 'no_envio'.
export function autoDiagSendSummary(day, text) {
  if (!autoDiagEnabled()) return 'apagado';
  if (_outdated()) return 'version_vieja';
  var now = Date.now(), dev = autoDiagDevNx(), me = _me(), isDev = !!me && me === dev;
  var viaCh = diagChannelAvailable(), devOk = isDev || (!!dev && _isContact(dev));
  if (!devOk && !viaCh) return 'sin_contacto';
  // D1b: los silenciados del día (firmas abiertas, cambios de camino sobre el tope) van aquí como conteo y se reinician
  var sl = Object.assign({}, _state().silenciados || {}), slTxt = Object.keys(sl).map(function(k) { return k + '×' + sl[k]; }).join(', ');
  var full = _salida('NEXO RESUMEN DIARIO de uso · ' + day + ' · build ' + autoDiagBuild() + '\n' + (slTxt ? 'silenciados: ' + slTxt + '\n' : '') + String(text || '').substring(0, 4000));
  var sym = 'resumen_diario';
  if (viaCh) { try { diagChannelSend(sym, day, full, autoDiagBuild()); } catch (e) {} }
  if (isDev) { _store({ from: me, at: now, sym: sym, info: day, build: autoDiagBuild(), text: full, seen: false, local: true }); }
  else if (devOk) {
    var wire = JSON.stringify({ type: 'nexo_diag', v: 1, sym: sym, info: day, build: autoDiagBuild(), at: now, text: full });
    var id = _sendTextTo(dev, wire, '', true);
    if (!id) { if (!viaCh) return 'no_envio'; }
    else _ackIds[id] = now;
  }
  // revisora 13-12: los silenciados se descuentan SOLO cuando el resumen salió (si no salió, siguen para el siguiente); lo que se
  // silenció mientras tanto se queda
  if (slTxt) { var st = _state(), cur = st.silenciados || {}; Object.keys(sl).forEach(function(k) { cur[k] = (cur[k] || 0) - sl[k]; if (cur[k] <= 0) delete cur[k]; }); if (Object.keys(cur).length) st.silenciados = cur; else delete st.silenciados; _saveState(st); }
  _emit();
  return isDev ? 'local' : 'enviado';
}

// 3020 (B, plan de diagnóstico del dueño 12-11): DIAGNÓSTICO EMPAREJADO. Un fallo entre dos teléfonos se entiende con los
// DOS registros (quién mandó, quién no confirmó). Si el síntoma nombra a un contacto (su NEXO ID va al principio del
// detalle) y hay camino con él ahora, se le pide —con un mensaje oculto cifrado, sin texto— que mande el suyo. Él lo manda
// SOLO si tiene el diagnóstico automático encendido (su interruptor manda) y con sus propios límites. Un pedido por contacto
// cada PAIR_ASK_MS; un diagnóstico pedido no pide a su vez (sin ping-pong). Una build anterior ignora el pedido (sin «text»).
var PAIR_ASK_MS = 30 * 60 * 1000, _pairAsked = {}, _pairGot = {};
var BOOT_WAIT_MS = 15000, BOOT_MIN_MS = 3000, _bootAt = Date.now(); // 3172/3173: un pedido con la app recién abierta espera a los registros del disco (tope 15 s) y a 3 s de sesión
function _askPeer(kind, info, now) {
  if (/^par:/.test(kind)) return;
  var m = /^(nx[0-9a-z]{8})\b/.exec(String(info || '')); if (!m) return;
  var nx = m[1], bi = (typeof window !== 'undefined') ? window.bleInterface : null;
  if (nx === _me() || !_isContact(nx) || now - (_pairAsked[nx] || 0) < _knob('NEXO_AUTODIAG_PAIR_MS', PAIR_ASK_MS)) return;
  var via = 'none'; try { via = bi && typeof bi.linkOf === 'function' ? bi.linkOf(nx) : 'none'; } catch (e) {}
  if (via === 'none') return; // sin camino ahora: no se deja un pedido pendiente que llegaría tarde
  _pairAsked[nx] = now;
  var id = _sendTextTo(nx, JSON.stringify({ type: 'nexo_diag', v: 1, req: 1, sym: _salida(kind), at: now }), '', true);
  // su confirmación no cuenta como «el contacto ya confirma» para la espera de reenvíos (ble_ack._applyAck)
  if (id && bi) { bi._noBackoffAckIds = bi._noBackoffAckIds || new Set(); bi._noBackoffAckIds.add(id); if (bi._noBackoffAckIds.size > 50) bi._noBackoffAckIds.delete(bi._noBackoffAckIds.values().next().value); }
  console.log('[AUTODIAG] pido a ' + nx + ' su diagnóstico (síntoma «' + kind + '», camino ' + via + ')' + (id ? '' : ': no salió'));
}
function _pairRequest(from, k, e2e) {
  var now = Date.now(), sym = String(k.sym || 'sintoma').replace(/[^a-z_]/gi, '').substring(0, 30) || 'sintoma';
  if (!_isContact(from)) return 'no_contacto';
  if (now - (_pairGot[from] || 0) < _knob('NEXO_AUTODIAG_PAIR_MS', PAIR_ASK_MS)) return 'reciente';
  _pairGot[from] = now;
  // S6 P-31 (cond. 2): el completo solo si lo pide el desarrollador (constante de la build) por E2E Y el probador dice «Aceptar» en ese
  // pedido; sin «Aceptar» va el de 16 KB. La pregunta espera el texto del dueño: hasta entonces no hay «Aceptar» y siempre va el de 16 KB.
  var op = (k.crudo === 1 && e2e === true && from === autoDiagDevNx() && _crudoConsentido(from)) ? { crudo: true } : null;
  if (k.crudo === 1 && !op) console.log('[AUTODIAG] ' + from + ' pidió el diagnóstico completo: sin consentimiento en este pedido, va el de 16 KB');
  // 3172 (diag. automático del Motorola nx0x4029e6 3170 27-11 16:54, «par:zombi» pedido por el S24): el pedido llegó con la app recién
  // abierta (entre los 97 sobres guardados en segundo plano) y el diagnóstico se armó a los 0,6 s de arrancar: sin REGISTRO NATIVO ni
  // SESIÓN ANTERIOR (se leen del disco a los 0,5 s, en segundo plano) y con medio segundo de registro: no explicaba nada del zombi.
  // Recién abierta, se espera a tener esos registros (y unos segundos de la sesión) antes de armarlo.
  // 3173 (dueño 28-11): ya no 15 s fijos: en cuanto diag.js tenga leídos la sesión anterior y el registro nativo (y haya 3 s de esta
  // sesión); 15 s es solo el tope por si el disco no contesta.
  var since = now - _bootAt, tope = _knob('NEXO_AUTODIAG_BOOT_MS', BOOT_WAIT_MS), minimo = Math.min(_knob('NEXO_AUTODIAG_MIN_MS', BOOT_MIN_MS), tope);
  if (since < tope && autoDiagEnabled() && (!diagRegistrosListos() || since < minimo)) {
    console.log('[AUTODIAG] ' + from + ' pidió mi diagnóstico (su síntoma «' + sym + '»): la app acaba de abrirse, lo armo en cuanto estén los registros (máx. ' + Math.round((tope - since) / 1000) + ' s)');
    var hecho = false, armar = function() { if (hecho) return; hecho = true; clearTimeout(tt); var r2 = autoDiagReport('par:' + sym, 'pedido por ' + from, op); console.log('[AUTODIAG] ' + from + ' pidió mi diagnóstico (su síntoma «' + sym + '»): ' + r2); };
    var tt = setTimeout(armar, tope - since);
    diagRegistrosListos(function() { setTimeout(armar, Math.max(0, minimo - (Date.now() - _bootAt))); });
    return 'espera_arranque';
  }
  var r = autoDiagReport('par:' + sym, 'pedido por ' + from, op);
  console.log('[AUTODIAG] ' + from + ' pidió mi diagnóstico (su síntoma «' + sym + '»): ' + r);
  return r;
}

// D1b resto: el DESARROLLADOR pide a un probador su diagnóstico COMPLETO (40 KB, con el registro crudo entero) cuando el de 16 KB no
// basta. Mismo mensaje oculto cifrado que el emparejado, con crudo:1; el probador lo atiende solo si viene del desarrollador y con su
// interruptor encendido (y sus límites del emparejado). Devuelve el id del mensaje o null.
export function autoDiagPedirCrudo(nx) {
  nx = _normId(nx); if (!/^nx[0-9a-z]{8}$/.test(nx) || _me() !== autoDiagDevNx() || !_isContact(nx)) return null;
  var id = _sendTextTo(nx, JSON.stringify({ type: 'nexo_diag', v: 1, req: 1, crudo: 1, sym: 'pedido_crudo', at: Date.now() }), '', true);
  console.log('[AUTODIAG] pido a ' + nx + ' su diagnóstico completo (crudo)' + (id ? '' : ': no salió')); // i18n-ok: registro
  return id || null;
}

// Lo que llega de un probador (main.js, mensaje oculto nexo_diag ya descifrado): a la bandeja, nunca al chat
function _crudoConsentido() { return false; } // S6: pregunta al probador en cada pedido completo (texto pendiente del dueño)
export function autoDiagReceived(fromNx, k, e2e) {
  if (k && k.v === 1 && typeof k.fm === 'string') { try { window.dispatchEvent(new CustomEvent('nexo:firma:muestra', { detail: { from: _normId(fromNx), k: k, e2e: e2e === true } })); } catch (e) {} return true; } // la muestra para medir la firma (firma_medir.js): si nadie la espera, se pierde
  if (k && k.v === 1 && k.req === 1) { var fr = _normId(fromNx); if (/^nx[0-9a-z]{8}$/.test(fr)) _pairRequest(fr, k, e2e); return true; } // 3020 (B)
  if (!k || k.v !== 1 || typeof k.text !== 'string') return false;
  var from = _normId(fromNx);
  if (!/^nx[0-9a-z]{8}$/.test(from)) return false;
  if (_olderThanMine(k.build)) { console.log('[AUTODIAG] diagnóstico de ' + from + ' con la build ' + k.build + ' (anterior a la mía): no se guarda'); return true; } // i18n-ok: registro
  var text = k.text.substring(0, DIAG_MAX_CHARS + 2000);
  // 3240 (diagnósticos de Marcos 17-11: el MISMO diagnóstico llegó 3 veces): el mismo contacto con la misma hora de salida y el mismo
  // síntoma ya está en la bandeja → no se guarda otra copia ni se avisa otra vez (llega repetido si el envío se reintentó o fue por dos caminos)
  var sentAt0 = Number(k.at) || 0, sym0 = String(k.sym || '').substring(0, 40);
  if (sentAt0 && autoDiagInbox().some(function(e) { return e.from === from && e.sentAt === sentAt0 && e.sym === sym0; })) {
    console.log('[AUTODIAG] diagnóstico repetido de ' + from + ' (' + (sym0 || '?') + '): ya estaba en la bandeja'); // i18n-ok: registro
    return true;
  }
  _store({ from: from, at: Date.now(), sentAt: Number(k.at) || 0, sym: String(k.sym || '').substring(0, 40), info: String(k.info || '').substring(0, 120), build: String(k.build || '').substring(0, 12), text: text, seen: false });
  console.log('[AUTODIAG] llegó un diagnóstico automático de ' + from + ' (' + (k.sym || '?') + ', build ' + (k.build || '?') + ', ' + _kb(text.length) + ' KB)');
  try { _showToast(t('autodiag_received_toast', 'Llegó un diagnóstico automático de ') + from, 'info'); } catch (e) {}
  return true;
}

function _store(entry) { var list = autoDiagInbox(); list.unshift(entry); if (list.length > INBOX_MAX) list.length = INBOX_MAX; _inbox = list; _saveInbox(); _emit(); }
function _saveInbox() { _lsSet(KEY_INBOX, JSON.stringify(_inbox || [])); }
export function autoDiagInbox() {
  if (_inbox) return _inbox;
  try { _inbox = JSON.parse(_lsGet(KEY_INBOX) || '[]'); } catch (e) { _inbox = []; }
  if (!Array.isArray(_inbox)) _inbox = [];
  return _inbox;
}
export function autoDiagNewCount() { return autoDiagInbox().filter(function(e) { return !e.seen; }).length; }
export function autoDiagInboxText(onlyNew) {
  return agruparPorFirma(autoDiagInbox().filter(function(e) { return !onlyNew || !e.seen; })); // D1b resto: la misma firma, entera una vez
}
export function autoDiagMarkSeen() { autoDiagInbox().forEach(function(e) { e.seen = true; }); _saveInbox(); _emit(); }
export function autoDiagClearInbox() { _inbox = []; _saveInbox(); _emit(); }
export function autoDiagSentList() { return _state().sent || []; }

// Pendientes VIEJOS con el contacto alcanzable (texto o archivo que lleva > OLD_PENDING_MS ⏳ aunque hay camino): un síntoma
// por barrido, cada mensaje una sola vez. Mensajes ocultos (acciones, los propios diagnósticos) no cuentan.
export function autoDiagScanPending() {
  var bi = (typeof window !== 'undefined') ? window.bleInterface : null;
  if (!bi || typeof bi.linkOf !== 'function' || typeof window.vaultLoadMessages !== 'function') return Promise.resolve(null);
  // Pendientes del contacto: la API del vault si está expuesta; si no, el historial filtrado como hace el reenvío de pendientes
  var pend = function(nx) { return (typeof window.vaultGetPendingMessages === 'function') ? window.vaultGetPendingMessages(nx) : window.vaultLoadMessages(nx).then(function(l) { return (l || []).filter(function(m) { return _isResendable(m, nx); }); }); };
  var oldMs = _knob('NEXO_AUTODIAG_OLD_MS', OLD_PENDING_MS), now = Date.now(), found = null;
  var reach = (_getBLEContacts() || []).map(function(c) { return _normId(c.nexoId || c.deviceUUID); }).filter(function(nx) { try { return !!nx && bi.linkOf(nx) !== 'none' && !(bi._e1Wait && bi._e1Wait.has(nx)) && !(bi._kxWait && bi._kxWait.has(nx)); } catch (e) { return false; } }); // P6: esperar su paquete del protocolo 2 no es un fallo de camino; P6c: tampoco esperar su clave pedida
  return reach.reduce(function(p, nx) {
    return p.then(function() {
      if (found) return;
      return pend(nx).then(function(list) {
        (list || []).some(function(m) {
          var id = m.msgId || m.messageId || m.id;
          if (!id || m.hidden || _reportedPending[id] || now - (m.timestamp || now) < oldMs) return false;
          // 2999 (diagnóstico real leído por el canal, 11-11): un archivo grande que NO cabe por Bluetooth espera Wi-Fi/internet a propósito (la app del otro
          // dormida, p. ej.): no es un fallo y llenaba el diagnóstico con «pendiente viejo» de 34 h. Solo cuenta si el enlace de ahora ya serviría.
          var via0 = ''; try { via0 = bi.linkOf(nx); } catch (e0) {}
          // 3032 (diagnóstico S24 3025 12-11 14:20: «pendiente viejo» de 428 min de un APK de 25 MB al vivo con enlace «jump»): un puente
          // Jump también va por Bluetooth, así que tampoco sirve para un archivo que no cabe por Bluetooth.
          if ((via0 === 'bluetooth' || via0 === 'jump') && _tooBigForBt(m)) return false;
          _reportedPending[id] = now;
          found = { nx: nx, id: id, min: Math.round((now - m.timestamp) / 60000), via: bi.linkOf(nx) };
          return true;
        });
      }).catch(function() {});
    });
  }, Promise.resolve()).then(function() {
    if (found) autoDiagReport('pendiente_viejo', found.nx + ' ' + found.id + ' ' + found.min + ' min, enlace ' + found.via);
    return found;
  });
}

export function autoDiagInit() {
  if (typeof window === 'undefined' || window.__nexoAutoDiag) return;
  setTimeout(function() { autoDiagAskOnce(); }, 6000);
  diagChannelInit();   // 2992: canal directo a Claude (cola de reintentos)   // 2991: pregunta única (solo con NEXO_DIAG_DEFAULT = 'ask')
  window.addEventListener('nexo:diag:symptom', function(e) { var d = (e && e.detail) || {}; try { autoDiagReport(d.kind || 'sintoma', d.info || ''); } catch (err) {} });
  // Errores de código: un rato después, para que la línea [ERROR] ya esté en el registro; cada mensaje una sola vez por sesión
  window.addEventListener('error', function(e) {
    var msg = String((e && e.message) || ''); if (!msg || /Script error|ResizeObserver/i.test(msg) || _errSeen[msg]) return;
    _errSeen[msg] = 1; setTimeout(function() { try { autoDiagReport('error', msg.substring(0, 100)); } catch (err) {} }, 1500);
  });
  window.addEventListener('unhandledrejection', function(e) {
    var msg = String((e && e.reason && (e.reason.message || e.reason)) || ''); if (!msg || _errSeen['p:' + msg]) return;
    _errSeen['p:' + msg] = 1; setTimeout(function() { try { autoDiagReport('promesa', msg.substring(0, 100)); } catch (err) {} }, 1500);
  });
  // ✓ en «últimos envíos» cuando el desarrollador confirma el mensaje oculto
  window.addEventListener('nexo:ble:ackStatus', function(e) {
    var d = e && e.detail; if (!d || !d.msgId || !_ackIds[d.msgId] || (d.status !== 'delivered' && d.status !== 'read')) return;
    var s = _state(); (s.sent || []).forEach(function(x) { if (x.id === d.msgId) x.ok = true; }); _saveState(s); delete _ackIds[d.msgId]; _emit();
  });
  var scanMs = _knob('NEXO_AUTODIAG_SCAN_MS', SCAN_MS);
  setTimeout(function() { autoDiagScanPending(); setInterval(autoDiagScanPending, scanMs); }, Math.min(scanMs, 60000));
  window.__nexoAutoDiag = { ask: autoDiagAskOnce, needsAsk: autoDiagNeedsAsk, report: autoDiagReport, inbox: autoDiagInbox, text: autoDiagInboxText, state: _state, enabled: autoDiagEnabled, setEnabled: setAutoDiagEnabled, clear: autoDiagClearInbox, markSeen: autoDiagMarkSeen, scan: autoDiagScanPending, newCount: autoDiagNewCount, dev: autoDiagDevNx, pedirCrudo: autoDiagPedirCrudo };
  console.log('[AUTODIAG] activo (' + (autoDiagEnabled() ? 'encendido' : 'apagado') + '); desarrollador ' + autoDiagDevNx() + '; build ' + autoDiagBuild());
}

// ---- Perfil → Ajustes (profile.js): interruptor, últimos envíos y la bandeja del desarrollador ----
function _fmtTime(ts) { try { var d = new Date(ts); return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); } catch (e) { return '?'; } }
function _fmtDate(ts) { try { var d = new Date(ts); return ('0' + d.getDate()).slice(-2) + '/' + ('0' + (d.getMonth() + 1)).slice(-2) + ' ' + _fmtTime(ts); } catch (e) { return '?'; } }
function _esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function(c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
export function autoDiagInnerHtml() {
  var on = autoDiagEnabled(), isDev = !!_me() && _me() === autoDiagDevNx();
  var sent = autoDiagSentList(), inbox = autoDiagInbox(), nuevos = autoDiagNewCount();
  var h = '<label style="display:flex;align-items:center;gap:10px;font-size:14px;"><input type="checkbox" id="nexo-autodiag-on"' + (on ? ' checked' : '') + '> ' + t('autodiag_toggle', 'Mandar un diagnóstico técnico al desarrollador cuando la app detecta un fallo') + '</label>' +
    '<div class="nx-sub" style="margin-top:6px;">' + t('autodiag_sub', 'Se manda solo (enlace Bluetooth muerto, un envío que no sale, un error). Va cifrado de extremo a extremo al desarrollador, sin el contenido de tus mensajes; como mucho uno cada 2 horas y 3 por día. Además, una vez al día se manda un resumen de uso: solo números (cuántos mensajes y de qué tipo), sin contenido ni nombres.') + '</div>' +
    '<div class="nx-sub" id="nexo-autodiag-sent" style="margin-top:6px;">' + (sent.length
      ? _esc(t('autodiag_sent_last', 'Últimos envíos:') + ' ' + sent.slice(0, 3).map(function(x) { return _fmtDate(x.at) + ' ' + x.sym + ' ' + x.kb + ' KB' + (x.ok ? ' ✓' : ' ⏳'); }).join(' · '))
      : _esc(t('autodiag_sent_none', 'Todavía no se mandó ninguno'))) + '</div>';
  if (isDev || inbox.length) {
    h += '<div style="margin-top:10px;font-weight:600;">' + t('autodiag_inbox_title', 'Diagnósticos recibidos') + ' (' + inbox.length + (nuevos ? ', ' + nuevos + ' ' + t('autodiag_new', 'nuevos') : '') + ')</div>' +
      '<div class="nx-sub" id="nexo-autodiag-list" style="font-family:monospace;font-size:11px;">' + (inbox.length
        ? inbox.slice(0, 8).map(function(e) { return _esc((e.seen ? '  ' : '● ') + e.from + ' · ' + _fmtDate(e.at) + ' · ' + e.sym + ' · build ' + (e.build || '?') + ' · ' + _kb(e.text.length) + ' KB'); }).join('<br>')
        : _esc(t('autodiag_none', 'Ninguno todavía'))) + '</div>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px;">' +
      '<button id="nexo-autodiag-copy-new" class="nx-btn nx-btn-primary">' + t('autodiag_copy_new', 'Copiar los nuevos') + '</button>' +
      '<button id="nexo-autodiag-copy-all" class="nx-btn">' + t('autodiag_copy_all', 'Copiar todos') + '</button>' +
      '<button id="nexo-autodiag-clear" class="nx-btn">' + t('autodiag_clear', 'Borrar') + '</button></div>';
  }
  return h;
}
function _copy(text, btn, label) {
  var ok = function() { btn.textContent = t('autodiag_copied', 'Copiado ✓'); setTimeout(function() { btn.textContent = label; }, 2000); };
  var fb = function() { try { var ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.parentNode.removeChild(ta); ok(); } catch (e) { btn.textContent = t('autodiag_copy_fail', 'No se pudo copiar'); } };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(ok).catch(fb); else fb();
}
export function renderAutoDiagSection(sheet) {
  if (!sheet) return;
  var box = sheet.querySelector('#nexo-autodiag-on');
  if (box) box.onchange = function() { setAutoDiagEnabled(box.checked); };
  var bNew = sheet.querySelector('#nexo-autodiag-copy-new'), bAll = sheet.querySelector('#nexo-autodiag-copy-all'), bClr = sheet.querySelector('#nexo-autodiag-clear');
  if (bNew) bNew.onclick = function() { var txt = autoDiagInboxText(true); if (!txt) { bNew.textContent = t('autodiag_none', 'Ninguno todavía'); setTimeout(function() { bNew.textContent = t('autodiag_copy_new', 'Copiar los nuevos'); }, 1500); return; } _copy(txt, bNew, t('autodiag_copy_new', 'Copiar los nuevos')); autoDiagMarkSeen(); };
  if (bAll) bAll.onclick = function() { var txt = autoDiagInboxText(false); if (!txt) return; _copy(txt, bAll, t('autodiag_copy_all', 'Copiar todos')); autoDiagMarkSeen(); };
  if (bClr) bClr.onclick = function() { if (!window.confirm(t('autodiag_clear_confirm', '¿Borrar los diagnósticos recibidos?'))) return; autoDiagClearInbox(); var l = sheet.querySelector('#nexo-autodiag-list'); if (l) l.textContent = t('autodiag_none', 'Ninguno todavía'); };
}
