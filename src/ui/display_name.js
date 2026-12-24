/**
 * display_name.js — #dueño 06-11: el NOMBRE con el que te ven tus contactos se pide UNA sola vez (en la primera
 * descarga/primer arranque) y NO se puede cambiar después, para evitar PERFILES FALSOS / FRAUDES (que alguien se gane
 * la confianza con un nombre y luego lo cambie para hacerse pasar por otro).
 *
 * Antes NEXO mostraba el "nombre del teléfono" (bi.localDeviceName, leído del sistema, que el usuario podía cambiar en
 * Android). Ahora, elegido el nombre en NEXO, ese queda FIJO y es el que se manda a los contactos: todas las vías de
 * propagación (saludo kx `pkt.nm`, solicitudes por ID, senderName, Fénix) usan bi.localDeviceName, así que basta con
 * pisar bi.localDeviceName con el nombre elegido al arrancar.
 *
 * Se guarda cifrado en reposo con el plugin (loadFromFile/saveToFile, igual que la foto y el perfil). Sin dependencias
 * duras: en el simulador el plugin de mentira responde; si no hay plugin, cae a vacío sin romper. La pantalla es
 * OBLIGATORIA (no se puede saltar) y se pre-rellena con el nombre actual del teléfono para que al usuario de siempre le
 * baste confirmar; el usuario nuevo escribe el suyo.
 *
 * D-12 (dueño 22-12): UNA corrección en los primeros 7 días desde que se eligió (corrigeNombre). Los contactos la ven escrita en el chat,
 * con el nombre de antes (nombre_corrige.js). Un nombre elegido antes de esta versión, o que vuelve con Fénix, no trae la hora: queda fijo.
 */

import { t } from './i18n.js';
import { storeGuard } from '../vault/carga_segura.js';

var FILE = 'nexo_display_name.json';
var NAME_MAX = 40;
export var NAME_FIX_MS = 7 * 86400000;
var _state = { name: '', locked: false };
var _loaded = false;

function _pl() { try { return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; } catch (e) { return null; } }
// #dueño 06-11: el nombre son SOLO letras (con acentos/ñ), espacios, guion y apóstrofe (nombres reales tipo «Jean-Pierre»
// u «O'Brien»). NADA de números ni símbolos (para que sea un nombre de verdad, no un alias raro). _stripName quita lo no
// permitido pero DEJA los espacios tal cual (para poder escribir «Juan Pérez» mientras se teclea); _clean además colapsa
// espacios y recorta (al confirmar / guardar).
function _stripName(s) { return String(s == null ? '' : s).replace(/[0-9]/g, '').replace(/[^\p{L}\s'\-]/gu, '').slice(0, NAME_MAX); }
export function limpiaNombre(s) { return _clean(s); }
function _clean(s) { return _stripName(s).replace(/\s+/g, ' ').trim(); }

function _lsGet(k) { try { return (typeof localStorage !== 'undefined') ? localStorage.getItem(k) : null; } catch (e) { return null; } }
function _lsSet(k, v) { try { if (typeof localStorage !== 'undefined') localStorage.setItem(k, v); } catch (e) {} }

/** Carga el nombre guardado (una vez). Devuelve el nombre ('' si no hay). La verdad en producción es el archivo cifrado
 * del plugin; localStorage es una caché rápida (y la vía de siembra en el simulador). */
export function loadDisplayName() {
  var ls = _lsGet('nexo_display_name'); if (ls && !_state.name) _state = { name: _clean(ls), locked: true };
  var pl = _pl();
  if (!pl || typeof pl.loadFromFile !== 'function') { _loaded = true; return Promise.resolve(_state.name); }
  // 07-12 (pérdida de datos): sin poder LEER el archivo ya no se escribe encima (el espejo local sí); se reintenta y, si al leerlo trae un
  // nombre FIJADO y el de ahora se eligió sin haberlo leído, manda el del archivo (el nombre fijado no cambia). carga_segura.js
  return _g.load(pl, function (o) {
    // 05-12: el archivo manda salvo que ya haya un nombre FIJADO por el espejo local (es el mismo; el espejo se escribe a la vez)
    if (o && o.name && (!(ls && _state.locked && _state.name) || (_pickedUnread && o.locked))) {
      _state = _leido(o); _lsSet('nexo_display_name', _state.name);
      if (_pickedUnread) { _pickedUnread = false; applyDisplayName(typeof window !== 'undefined' ? window.bleInterface : null); }
    } else if (o && o.name && _clean(o.name) === _state.name) _state = _leido(o); // D-12: el espejo local no trae cuándo se eligió
    _pickedUnread = false;
  }).then(function () { _loaded = true; return _state.name; });
}
export function myDisplayName() { return _state.name || ''; }
/** ¿Ya está fijado (y por tanto no se puede cambiar)? */
export function displayNameLocked() { return !!(_state.locked && _state.name); }

var _g = storeGuard(FILE, function () { _save(); }), _pickedUnread = false;
function _save() { var pl = _pl(); if (pl && typeof pl.saveToFile === 'function' && !_g.hold()) pl.saveToFile({ filename: FILE, content: JSON.stringify(_state) }).catch(function () {}); _lsSet('nexo_display_name', _state.name || ''); }

/** Al arrancar: si hay nombre elegido, que sea el que ven los contactos (pisa el nombre del teléfono). 3218: avisa (nexo:me) para que
 * la cabecera de Contactos (mi foto y mi nombre) lo muestre al momento, también al elegirlo la primera vez. */
export function applyDisplayName(bi) {
  try { if (bi && _state.name) { bi.localDeviceName = _state.name; window.dispatchEvent(new CustomEvent('nexo:me')); } } catch (e) {}
}

function _leido(o) { var s = { name: _clean(o.name), locked: !!o.locked }; if (o.at > 0) s.at = Number(o.at); if (o.fix) s.fix = 1; return s; }
/** D-12: lo que queda para poder corregirlo (ms); 0 = ya no. Con el reloj del teléfono atrasado respecto a cuando se eligió, tampoco. */
export function nombreQueda(now) {
  var d = (now || Date.now()) - (_state.at || 0);
  return displayNameLocked() && _state.at && !_state.fix && d >= 0 && d < NAME_FIX_MS ? NAME_FIX_MS - d : 0;
}
/** D-12: la única corrección. Devuelve el nombre de antes, o '' si no se pudo. */
export function corrigeNombre(bi, name) {
  var n = _clean(name), antes = _state.name;
  if (!n || n === antes || !nombreQueda()) return '';
  _state = { name: n, locked: true, at: _state.at, fix: 1 };
  _save();
  applyDisplayName(bi);
  return antes;
}

/** Guarda el nombre elegido UNA sola vez y lo bloquea; lo aplica a bi.localDeviceName. Devuelve true si se guardó. */
export function setDisplayNameOnce(bi, name) {
  var n = _clean(name);
  if (!n || displayNameLocked()) return false;   // vacío o ya fijado → no se cambia
  _state = { name: n, locked: true, at: Date.now() };
  if (_g.started && !_g.ok) _pickedUnread = true; // elegido sin haber podido leer el archivo
  _save();
  applyDisplayName(bi);
  return true;
}

// Lógica PURA testeable: ¿hace falta pedir el nombre? Sí salvo que ya esté fijado.
export function nameGateNeeded(locked, force) { return !force && !locked; }

function _injectStyles() {
  if (typeof document === 'undefined' || document.getElementById('nexo-name-styles')) return;
  var s = document.createElement('style');
  s.id = 'nexo-name-styles';
  s.textContent = '#nexo-name-overlay { position: fixed; inset: 0; z-index: 2147483647; display: flex; align-items: center; justify-content: center; padding: 18px; box-sizing: border-box;'
    + ' background: var(--nx-bg,#000); }'
    + ' #nexo-name-overlay .nm-in { width: 100%; max-width: 370px; display: flex; flex-direction: column; color: #fff; text-align: center; box-sizing: border-box; }'
    + ' #nexo-name-overlay .nm-icon { font-size: 54px; line-height: 1; margin: 2px 0 12px; }'
    + ' #nexo-name-overlay .nm-title { font-size: 26px; font-weight: 800; letter-spacing: -0.3px; margin: 0 0 10px; background: linear-gradient(90deg,#fff 30%,#b9c4ff); -webkit-background-clip: text; background-clip: text; color: transparent; }'
    + ' #nexo-name-overlay .nm-body { font-size: 14px; line-height: 1.55; color: var(--nx-muted); margin: 0 auto 14px; max-width: 330px; }'
    + ' #nexo-name-overlay input.nm-input { width: 100%; padding: 14px 14px; border-radius: 14px; border: 1px solid var(--nx-line); background: var(--nx-surface); color: #fff; font-size: 17px; text-align: center; box-sizing: border-box; outline: none; }'
    + ' #nexo-name-overlay input.nm-input:focus { border-color: rgba(255,255,255,0.22); }'
    + ' #nexo-name-overlay .nm-warn { font-size: 13px; line-height: 1.5; color: var(--nx-text); margin: 12px auto 16px; max-width: 330px; padding: 10px 12px; border-radius: 14px; background: var(--nx-surface); border: 1px solid var(--nx-line); box-sizing: border-box; }'
    + ' #nexo-name-overlay .nm-warn b { color: #ff8a80; }'
    + ' #nexo-name-overlay .nm-primary { display: block; width: 100%; padding: 15px; border: none; border-radius: 14px; font-size: 16px; font-weight: 700; color: #fff; cursor: pointer; background: var(--nx-grad); box-shadow: 0 10px 30px rgba(0,200,255,0.35), 0 4px 12px rgba(168,85,247,0.35); }'
    + ' #nexo-name-overlay .nm-primary:disabled { opacity: 0.45; box-shadow: none; cursor: default; }'
    + '';
  document.head.appendChild(s);
}

/**
 * Pantalla OBLIGATORIA de "elegí tu nombre" (una sola vez). opts: { force, prefill, onDone }.
 *  - Si ya está fijado (y no se fuerza), aplica el nombre y llama onDone() directo (no vuelve a salir).
 *  - No tiene "Saltar": el botón Confirmar está deshabilitado hasta que haya un nombre válido.
 *  - force: mostrarla aunque esté fijada (no se usa en producción; el nombre no se cambia). prefill: valor inicial.
 */
export function nameGate(bi, opts) {
  opts = opts || {};
  var done = typeof opts.onDone === 'function' ? opts.onDone : function () {};
  if (typeof document === 'undefined') { try { done(); } catch (e) {} return; }
  if (opts.corrige && !nombreQueda()) return;
  if (!opts.corrige && !nameGateNeeded(displayNameLocked(), opts.force)) { applyDisplayName(bi); try { done(); } catch (e) {} return; }
  if (document.getElementById('nexo-name-overlay')) return;
  _injectStyles();

  var overlay = document.createElement('div');
  overlay.id = 'nexo-name-overlay';
  var box = document.createElement('div'); box.className = 'nm-in'; overlay.appendChild(box);
  var icon = document.createElement('div'); icon.className = 'nm-icon'; icon.textContent = '🪪';
  var title = document.createElement('div'); title.className = 'nm-title'; title.textContent = opts.corrige ? t('name_fix_title', 'Corrige tu nombre') : t('name_gate_title', '¿Cómo te llamas?');
  var body = document.createElement('div'); body.className = 'nm-body'; body.textContent = opts.motivo || t('name_gate_body', 'Este es el nombre con el que te van a ver tus contactos en Nexbeat.');
  var input = document.createElement('input'); input.className = 'nm-input'; input.id = 'nexo-name-input';
  input.type = 'text'; input.maxLength = NAME_MAX; input.autocomplete = 'off'; input.autocapitalize = 'words'; input.spellcheck = false;
  input.placeholder = t('name_gate_ph', 'Tu nombre');
  var pre = _clean(opts.prefill || ''); // DOC2 #5 (29-11): vacío al empezar (antes el nombre del teléfono, p. ej. «Galaxy A54», que muchos aceptaban sin leer)
  if (pre) input.value = pre;
  var warn = document.createElement('div'); warn.className = 'nm-warn';
  if (opts.corrige) warn.textContent = t('name_fix_body', 'Solo puedes corregirlo una vez. Tus contactos verán en el chat tu nombre de antes y el nuevo.');
  else warn.innerHTML = t('name_gate_warn2', '✍️ <b>Tu nombre real, como te conocen.</b> Queda fijo: así tus contactos siempre te reconocen.') + ' ' + t('name_gate_7d', 'Si te equivocas, puedes corregirlo una vez en los primeros 7 días.'); // DOC2 #5: sin el «NO» en rojo
  var primary = document.createElement('button'); primary.className = 'nm-primary'; primary.id = 'nexo-name-ok';
  primary.textContent = t('name_gate_ok', 'Confirmar mi nombre');
  box.append(icon, title, body, input, warn, primary);
  // 05-12 (seguro del dueño): pedido ANTES de invitar o aceptar se puede dejar para luego, pero entonces no se hace lo que pidió
  if (typeof opts.onCancel === 'function') {
    var later = document.createElement('button'); later.id = 'nexo-name-later'; later.textContent = t('pri_ahora_no', 'Ahora no');
    later.style.cssText = 'display:block;width:100%;margin-top:10px;padding:11px;border:none;background:transparent;color:var(--nx-muted,#aab);font-size:14px;cursor:pointer;font-family:inherit;';
    later.onclick = function () { if (overlay.parentNode) overlay.parentNode.removeChild(overlay); try { opts.onCancel(); } catch (e) {} };
    box.appendChild(later);
  }

  function refresh() {
    var live = _stripName(input.value);
    if (input.value !== live) input.value = live;   // #dueño 06-11: quita números/símbolos al instante (deja los espacios)
    primary.disabled = _clean(input.value).length < 1 || !!(opts.corrige && _clean(input.value) === _state.name);
  }
  input.addEventListener('input', refresh);
  function confirm() {
    if (primary.disabled) return;
    var antes = opts.corrige ? corrigeNombre(bi, input.value) : '';
    if (antes || (!opts.corrige && setDisplayNameOnce(bi, input.value))) {
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
      try { done(antes); } catch (e) {}
    }
  }
  primary.onclick = confirm;
  input.addEventListener('keydown', function (e) { if (e.key === 'Enter') confirm(); });

  document.body.appendChild(overlay);
  refresh();
  try { input.focus(); } catch (e) {}
}

/**
 * SEGURO DEL NOMBRE (dueño 05-12: «antes de enviar una invitación o antes de aceptar una invitación debe aparecer el aviso de poner tu
 * nombre… no quiero que se pueda interactuar sin poner un nombre»). La bienvenida ya no lo pide al arrancar (≤ 40 s, §1.9 l), pero
 * nadie recibe nada de ti (invitación, solicitud, aceptar) mientras no lo hayas puesto. Resuelve true si ya está (o se acaba de poner)
 * y false si dijo «Ahora no» (entonces no se hace la acción).
 */
export function conNombre(bi, motivo) {
  if (displayNameLocked() || typeof document === 'undefined') return Promise.resolve(true);
  return new Promise(function (resolve) {
    if (document.getElementById('nexo-name-overlay')) { resolve(false); return; }
    console.log('[NOMBRE] Seguro: falta el nombre antes de hablar con alguien');
    nameGate(bi || (window.bleInterface || null), { motivo: motivo || t('name_gate_antes', 'Antes de hablar con alguien, pon tu nombre: así sabe quién eres.'), onDone: function () { resolve(true); }, onCancel: function () { resolve(false); } });
  });
}

// UMD / global, como el resto de módulos de UI (y ganchos para el simulador)
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { nameGate: nameGate, nameGateNeeded: nameGateNeeded, loadDisplayName: loadDisplayName, applyDisplayName: applyDisplayName, setDisplayNameOnce: setDisplayNameOnce, myDisplayName: myDisplayName, displayNameLocked: displayNameLocked };
} else if (typeof window !== 'undefined') {
  try {
    window.NEXO_nameGate = nameGate;
    window.__nexoNameGateNeeded = nameGateNeeded;
    window.NEXO_myDisplayName = myDisplayName;
    window.NEXO_displayNameLocked = displayNameLocked;
    window.NEXO_conNombre = conNombre;
    window.NEXO_nombreQueda = nombreQueda;
  } catch (e) {}
}
