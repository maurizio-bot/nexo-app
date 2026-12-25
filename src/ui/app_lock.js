/**
 * NEXO - Seguridad fase 3: bloqueo con huella y capturas de pantalla (docs/SEGURIDAD.md)
 *
 * - Bloqueo opcional (Perfil → Seguridad): al abrir NEXO y al volver tras el tiempo elegido (inmediatamente,
 *   1 min, 30 min) se pide la huella / cara / PIN del teléfono (BiometricPrompt). Mientras está bloqueada la
 *   app sigue funcionando por debajo: los mensajes llegan y se guardan; solo se tapa la pantalla.
 * - Capturas (Perfil → Seguridad): permitidas por defecto; al bloquearlas (FLAG_SECURE) tampoco se ven en
 *   "recientes" ni en grabaciones de pantalla.
 * - Estado del cifrado en reposo (los archivos de NEXO cifrados con una clave del Android Keystore; Kotlin).
 *
 * Preferencias en nexo_security.json (cifrado en reposo como todo lo demás). En localStorage solo una pista
 * "hay bloqueo" para tapar la pantalla desde el primer instante, antes de leer el archivo.
 */

import { t } from './i18n.js';
import { storeGuard } from '../vault/carga_segura.js';

var PREFS_FILE = 'nexo_security.json';
var HINT_KEY = 'nexo_lock_hint';
var AFTER_OPTIONS = [
  { ms: 0, label: t('prof_lock_immediately', 'Inmediatamente') },
  { ms: 60000, label: t('prof_lock_1min', 'Tras 1 minuto') },
  { ms: 1800000, label: t('prof_lock_30min', 'Tras 30 minutos') }
];
// Tras pedir la huella con el PIN del teléfono (otra pantalla de Android) la app "vuelve": no volver a bloquear
var AUTH_SETTLE_MS = 2500;

var _prefs = { lock: false, lockAfterMs: 0, secure: false, faceFast: false };
var _locked = false;
var _authing = false;
var _lastAuthEnd = 0;
var _hiddenAt = null;
var _toast = function() {};
var _atRest = null;

function _pl() { return window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE; }
function _call(name, args) {
  var pl = _pl();
  if (!pl || typeof pl[name] !== 'function') return Promise.resolve(null);
  return pl[name](args || {}).catch(function(e) { console.warn('[LOCK] ' + name + ': ' + (e && e.message)); return null; });
}
function _hint(on) { try { if (on) localStorage.setItem(HINT_KEY, '1'); else localStorage.removeItem(HINT_KEY); } catch (e) {}
  // F-72: ya se sabe (leído o cambiado por el usuario) si hay bloqueo: chat_hide_preview.js se lo dice a la parte nativa
  if (_guard.ok || on || _mios.lock != null) try { window.dispatchEvent(new CustomEvent('nexo:lock:prefs')); } catch (e) {} }
function _hinted() { try { return localStorage.getItem(HINT_KEY) === '1'; } catch (e) { return false; } }

// S-28: sin poder leer los ajustes no se escribe encima; se reintenta y manda lo que el usuario cambió entretanto (_mios)
var _guard = storeGuard(PREFS_FILE, function() { _save(); }), _mios = {};
function _save(k) {
  _hint(_prefs.lock);
  if (k && !_guard.ok) _mios[k] = _prefs[k];
  if (_guard.hold()) return Promise.resolve(null);
  return _call('saveToFile', { filename: PREFS_FILE, content: JSON.stringify({ v: 1, lock: _prefs.lock, lockAfterMs: _prefs.lockAfterMs, secure: _prefs.secure, faceFast: _prefs.faceFast }) });
}

// ---------- Capturas automáticas (decisión 16A, I-L2, auditoría 23-11) ----------
// FLAG_SECURE va puesto si el usuario lo pidió (Perfil → Seguridad), mientras la app está BLOQUEADA y mientras se ve un «ver una
// vez» (once_bubble.js). Al acabar lo automático vuelve a lo que el usuario tenga: si él lo tenía puesto, se queda.
var _secHolds = {};
var _secApplied = false;   // el nativo arranca sin FLAG_SECURE
function _secWanted() { return !!_prefs.secure || _locked || Object.keys(_secHolds).length > 0; }
/** D-18: ¿están bloqueadas ahora las capturas? (lo pidió el usuario, app bloqueada o un «ver una vez» a la vista) */
export function capturasBloqueadas() { return _secWanted(); }
function _applySecure() {
  var w = _secWanted();
  if (w === _secApplied) return Promise.resolve(null);
  var pl = _pl();
  if (!pl || typeof pl.setSecureScreen !== 'function') return Promise.resolve(null);   // sin nativo aún: se aplica al cargar
  _secApplied = w;
  return _call('setSecureScreen', { on: w });
}
/** Pide (on) o suelta (off) FLAG_SECURE por un motivo (p. ej. 'once'); con varios motivos, se quita al soltar el último. */
export function secureHold(key, on) {
  if (on) _secHolds[key] = 1; else delete _secHolds[key];
  return _applySecure();
}

// ---------- Pantalla de bloqueo ----------
function _overlay() { return document.getElementById('nexo-lock'); }
// I-L2: los avisos y hojas usan también el z-index máximo y, añadidos DESPUÉS, se pintaban encima del bloqueo. Mientras está
// bloqueada, la tapa se mantiene la ÚLTIMA del <body> (a igual z-index gana la última).
var _lockObs = null;
function _keepLockOnTop() {
  var o = _overlay();
  if (_locked && o && o.parentNode && o.parentNode.lastElementChild !== o) o.parentNode.appendChild(o);
}
function _showLock() {
  _locked = true;
  _applySecure();
  if (!_lockObs && typeof MutationObserver === 'function') {
    try { _lockObs = new MutationObserver(_keepLockOnTop); _lockObs.observe(document.body || document.documentElement, { childList: true }); } catch (e) { _lockObs = null; }
  }
  if (_overlay()) { _keepLockOnTop(); return; }
  var o = document.createElement('div');
  o.id = 'nexo-lock';
  o.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:var(--nx-bg,#000);color:var(--nx-text,#f4f5fb);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;font-family:inherit;padding:24px;box-sizing:border-box;text-align:center;';
  o.innerHTML = '<div style="font-size:56px;">🔒</div>' +
    '<div style="font-size:22px;font-weight:800;letter-spacing:-0.3px;">' + t('prof_lock_locked', 'Nexbeat está bloqueado') + '</div>' +
    '<div id="nexo-lock-msg" style="font-size:14px;color:var(--nx-muted);min-height:20px;">' + t('prof_lock_use_fp', 'Usa tu huella o el PIN del teléfono') + '</div>' +
    '<button id="nexo-lock-btn" style="background:var(--nx-grad,linear-gradient(135deg,#00c8ff,#a855f7));color:#fff;border:none;border-radius:14px;padding:14px 28px;font-size:16px;font-weight:600;box-shadow:0 10px 30px rgba(0,200,255,0.35),0 4px 12px rgba(168,85,247,0.35);">' + t('prof_unlock', 'Desbloquear') + '</button>';
  (document.body || document.documentElement).appendChild(o);
  o.querySelector('#nexo-lock-btn').onclick = function() { _unlock(); };
}
function _hideLock() {
  _locked = false;
  if (_lockObs) { try { _lockObs.disconnect(); } catch (e) {} _lockObs = null; }
  var o = _overlay();
  if (o) o.remove();
  _applySecure();
}
function _lockMsg(t) { var m = document.getElementById('nexo-lock-msg'); if (m) m.textContent = t; }

async function _auth(title, subtitle) {
  _authing = true;
  try {
    var r = await _call('biometricAuth', { title: title, subtitle: subtitle || '', allowWeak: _prefs.faceFast });
    return !!(r && r.ok);
  } finally {
    _authing = false;
    _lastAuthEnd = Date.now();
  }
}

async function _unlock() {
  if (_authing) return;
  var pl = _pl();
  // Revisión 24-11: el bloqueo NUNCA se abre por un fallo. Solo sin plugin nativo de ningún tipo (navegador) no hay con qué
  // comprobar; en el teléfono, un error al preguntar el estado (antes devolvía null → se desbloqueaba) deja la app bloqueada.
  if (!pl || typeof pl.biometricStatus !== 'function') { _hideLock(); return; }
  var st = await _call('biometricStatus', { allowWeak: _prefs.faceFast });
  if (!st) { _lockMsg(t('prof_lock_check_fail', 'No se pudo comprobar. Toca Desbloquear para intentarlo otra vez.')); return; }
  // Solo «el teléfono no tiene huella ni PIN» (11 NONE_ENROLLED, 12 NO_HARDWARE) quita el bloqueo; lo pasajero (sensor ocupado,
  // actualización de seguridad pendiente, estado desconocido…) deja la app bloqueada y se puede reintentar.
  if (!st.available && st.code !== 11 && st.code !== 12) { _lockMsg(t('prof_lock_check_fail', 'No se pudo comprobar. Toca Desbloquear para intentarlo otra vez.')); return; }
  if (!st.available) {
    // El teléfono ya no tiene huella ni PIN: no dejar al usuario fuera de su cuenta para siempre
    _prefs.lock = false;
    await _save('lock');
    _hideLock();
    _toast(t('prof_lock_disabled_nopin', '🔓 Bloqueo desactivado: el teléfono ya no tiene huella ni PIN'), 4000);
    console.warn('[LOCK] Sin huella ni PIN en el teléfono: bloqueo desactivado');
    return;
  }
  _lockMsg(t('prof_lock_waiting_fp', 'Esperando la huella…'));
  var ok = await _auth(t('prof_lock_auth_unlock', 'Desbloquear Nexbeat'), '');
  if (ok) { _hideLock(); _hiddenAt = null; console.log('[LOCK] Desbloqueado'); }
  else _lockMsg(t('prof_lock_check_fail', 'No se pudo comprobar. Toca Desbloquear para intentarlo otra vez.'));
}

function _onVisibility() {
  if (!_prefs.lock) return;
  if (document.visibilityState === 'hidden') {
    if (_authing || _locked) return;
    _hiddenAt = Date.now();
    // Con "inmediatamente" se tapa ya: en "recientes" no se ve el chat
    if (_prefs.lockAfterMs === 0) _showLock();
    return;
  }
  if (_authing || Date.now() - _lastAuthEnd < AUTH_SETTLE_MS) { _hiddenAt = null; return; }
  if (_locked) { _unlock(); return; }
  if (_hiddenAt != null && Date.now() - _hiddenAt >= _prefs.lockAfterMs) { _showLock(); _unlock(); }
  _hiddenAt = null;
}

// ---------- Arranque ----------
export function initAppLock(opts) {
  if (opts && typeof opts.toast === 'function') _toast = opts.toast;
  if (_hinted()) _showLock(); // tapar desde el primer instante
  document.addEventListener('visibilitychange', _onVisibility);
  var load = function() {
    var pl = _pl();
    if (!pl || typeof pl.loadFromFile !== 'function') { _hideLock(); return; }
    var primera = true, tapado = false;
    _guard.load(pl, function(p) {
      if (p) {
        _prefs.lock = !!p.lock;
        _prefs.lockAfterMs = AFTER_OPTIONS.some(function(o) { return o.ms === p.lockAfterMs; }) ? p.lockAfterMs : 0;
        _prefs.secure = !!p.secure;
        _prefs.faceFast = !!p.faceFast;
        Object.assign(_prefs, _mios);
      }
      if (primera) return;
      // leído tarde: lo que protege, puesto ya (si al abrir no se supo que había bloqueo, se pide ahora)
      _hint(_prefs.lock); _applySecure(); renderSecuritySection();
      if (_prefs.lock && !tapado && _mios.lock == null) { _showLock(); if (document.visibilityState !== 'hidden') _unlock(); }
    }).then(function() {
      primera = false;
      // Si no se puede leer (p. ej. cifrado no disponible) y había bloqueo, se deja bloqueado
      if (!_guard.ok && _hinted()) _prefs.lock = true;
      tapado = _prefs.lock;
      _hint(_prefs.lock);
      _applySecure();
      if (_prefs.lock) { _showLock(); if (document.visibilityState !== 'hidden') _unlock(); }
      else _hideLock();
      console.log('[LOCK] Seguridad: bloqueo ' + (_prefs.lock ? 'sí (' + _prefs.lockAfterMs / 1000 + ' s)' : 'no') + ', capturas ' + (_prefs.secure ? 'bloqueadas' : 'permitidas'));
    });
    _call('atRestStatus').then(function(r) {
      _atRest = r ? !!r.active : null;
      if (r && r.perdida) _avisoPerdida(); // P7·S-4 a2: «DEK perdida» al abrir la app
      console.log('[LOCK] Cifrado en reposo: ' + (_atRest === null ? 'sin datos' : _atRest ? 'activo' : 'NO disponible') + (r && r.migration ? '; migración: ' + r.migration : ''));
      // La migración de los archivos de antes va en segundo plano: su resultado, un poco después
      if (r && r.migration === 'en curso') setTimeout(function() { _call('atRestStatus').then(function(r2) { if (r2) console.log('[LOCK] Cifrado en reposo; migración: ' + r2.migration); }); }, 20000);
      renderSecuritySection();
    });
  };
  // El plugin nativo puede tardar un instante en estar disponible
  if (_pl()) load(); else setTimeout(load, 300);
  // Seguridad 07-12: el nativo NO guarda en claro si la clave del cifrado falla (antes sí); avisa con onAtRestError. Se pinta en
  // Seguridad y se avisa una vez por sesión (lo que no se guardó sigue en memoria y se reintenta: vault_messages).
  var listen = function() {
    var pl = _pl();
    if (!pl || typeof pl.addListener !== 'function') return;
    try {
      pl.addListener('onAtRestError', function(ev) {
        console.warn('[LOCK] Cifrado en reposo no disponible: no se guardó ' + ((ev && ev.file) || '?') + ' en claro; se reintenta');
        var first = _atRest !== false; _atRest = false; renderSecuritySection();
        if (ev && ev.perdida) { _avisoPerdida(); return; } // P7·S-4 a2: no es pasajero, el usuario elige
        if (first && _toast) _toast(t('prof_lock_atrest_off', '⚠️ El cifrado de los datos en este teléfono no está disponible.'));
      });
    } catch (e) {}
  };
  if (_pl()) listen(); else setTimeout(listen, 300);
}


// P7·S-4 a2 (A38, 21-12; diseño APR b2066ca + CONF 277b8d17 v1, FOCO 0): «DEK perdida» (falta la clave guardada y hay datos cifrados,
// o la llave del teléfono quedó invalidada). El nativo sigue cerrado (nada en claro ni clave nueva) hasta que el usuario elige; la
// mensajería sigue (lo nuevo se ve; no se guarda hasta elegir). Aviso que se queda (no toast) con la causa en texto llano: «Reintentar» o «Empezar de nuevo» (con confirmación:
// lo de antes queda ilegible; se aparta, no se borra). Uno a la vez; se cierra solo al elegir.
// w3: lo que llegó mientras tanto (en memoria) se guarda ya (vault_messages escucha 'nexo:atrest:back')
function _atRestBack() { try { window.dispatchEvent(new CustomEvent('nexo:atrest:back')); } catch (e) {} }
function _avisoPerdida() {
  if (typeof document === 'undefined' || document.getElementById('nexo-atrest-lost')) return;
  console.warn('[LOCK] Cifrado en reposo: DEK perdida; aviso con elección del usuario'); // i18n-ok: registro
  var o = document.createElement('div'); o.id = 'nexo-atrest-lost'; o.className = 'nx-ask-overlay'; o.setAttribute('role', 'alertdialog');
  o.style.cssText = 'position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;padding:16px';
  var c = document.createElement('div'); c.className = 'nx-ask-card';
  c.style.cssText = 'background:var(--bg-panel,#1e1e1e);color:var(--text,#fff);border-radius:14px;padding:18px;max-width:420px;width:100%';
  var h = document.createElement('h3'); h.textContent = t('lock_atrest_lost_title', 'No se pueden leer tus datos guardados');
  var p = document.createElement('p'); p.textContent = t('lock_atrest_lost_body', 'Se perdió la clave que cifra los datos guardados en este teléfono. Hasta que elijas, los mensajes nuevos se ven pero no se guardan en el teléfono. Puedes reintentar o empezar de nuevo; si empiezas de nuevo, lo guardado antes quedará ilegible.');
  var row = document.createElement('div'); row.className = 'nx-ask-actions';
  var bR = document.createElement('button'); bR.className = 'nx-btn'; bR.id = 'nexo-atrest-retry'; bR.textContent = t('lock_atrest_lost_retry', 'Reintentar');
  var bE = document.createElement('button'); bE.className = 'nx-btn nx-btn-primary'; bE.id = 'nexo-atrest-reset'; bE.textContent = t('lock_atrest_lost_reset', 'Empezar de nuevo');
  var close = function() { try { o.remove(); } catch (e) {} };
  bR.addEventListener('click', function() {
    _call('atRestReintentar').then(function(r) {
      if (r && r.ok) { _atRest = true; close(); renderSecuritySection(); _atRestBack(); }
      else if (_toast) _toast(t('prof_lock_atrest_off', '⚠️ El cifrado de los datos en este teléfono no está disponible.'));
    });
  });
  bE.addEventListener('click', function() {
    var ok = false; try { ok = window.confirm(t('lock_atrest_lost_confirm', 'Lo guardado antes en este teléfono quedará ilegible para siempre (se guarda aparte y no se borra solo). ¿Empezar de nuevo?')) === true; } catch (e) { ok = false; }
    if (!ok) return;
    _call('atRestEmpezarDeNuevo').then(function(r) {
      _atRest = !!(r && r.ok); close(); renderSecuritySection(); if (_atRest) _atRestBack();
    });
  });
  row.appendChild(bR); row.appendChild(bE); c.appendChild(h); c.appendChild(p); c.appendChild(row); o.appendChild(c);
  (document.body || document.documentElement).appendChild(o);
}

// 3148/3150 (Fénix Entorno, oculto): vetar una recuperación exige un desbloqueo de verdad. Dueño 16-11 (opción 1): el de NEXO si
// está activado y, si no, el bloqueo de pantalla del teléfono (huella, cara, patrón o PIN del sistema: biometricAuth ya admite el
// del teléfono). Sin ninguno en el teléfono (none) no se puede vetar: un ladrón con el teléfono sin bloqueo no frena al dueño.
export async function appLockConfirm(title) {
  var st = await _call('biometricStatus', { allowWeak: _prefs.faceFast });
  if (!st || !st.available) return { need: true, ok: false, none: true };
  return { need: true, ok: await _auth(title, '') };
}
// Bloqueo activado: las notificaciones no llevan el texto del mensaje
export function lockEnabled() { return !!_prefs.lock; }

// ---------- Perfil → Seguridad ----------
export function securitySectionHtml() {
  var opts = AFTER_OPTIONS.map(function(o) { return '<option value="' + o.ms + '">' + o.label + '</option>'; }).join('');
  var row = 'display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:8px;font-size:14px;';
  return '<div class="nx-h"><span class="nx-ico">🔐</span>' + t('security') + '</div>' +
    '<div id="nexo-sec-atrest" style="font-size:12px;color:var(--nx-muted);margin-bottom:8px;"></div>' +
    '<label style="' + row + '"><span>' + t('prof_lock_toggle', 'Bloquear Nexbeat con huella o PIN') + '</span><input type="checkbox" id="nexo-sec-lock"></label>' +
    '<label id="nexo-sec-after-row" style="' + row + '"><span>' + t('prof_lock_askwhen', 'Pedirla') + '</span><select id="nexo-sec-after" style="padding:7px 10px;">' + opts + '</select></label>' +
    '<label id="nexo-sec-facefast-row" style="' + row + '"><span>' + t('prof_lock_facefast', 'Desbloqueo rápido por rostro') + ' <span style="color:var(--nx-muted);font-size:12px;">' + t('prof_lock_less_secure', '(menos seguro)') + '</span></span><input type="checkbox" id="nexo-sec-facefast"></label>' +
    '<label style="' + row + '"><span>' + t('prof_lock_screenshots', 'Bloquear capturas de pantalla') + '</span><input type="checkbox" id="nexo-sec-secure"></label>' +
    '<div id="nexo-sec-msg" style="font-size:13px;color:var(--nx-cyan);min-height:0;margin-bottom:4px;"></div>' +
    '<div style="font-size:12px;color:var(--nx-muted);margin-bottom:2px;">' + t('prof_lock_sec_note', 'Con las capturas bloqueadas Nexbeat tampoco se ve en «recientes» ni en grabaciones. Con el bloqueo los mensajes siguen llegando.') + '</div>';
}

// Aviso dentro de Perfil (la hoja tapa los avisos normales) o, si no está abierto, aviso normal
function _say(t, ms) {
  var m = document.getElementById('nexo-sec-msg');
  if (m) { m.textContent = t; return; }
  _toast(t, ms);
}

export function renderSecuritySection() {
  var at = document.getElementById('nexo-sec-atrest');
  if (!at) return;
  at.textContent = _atRest === true ? t('prof_lock_atrest_on', '🔐 Tus datos están cifrados en este teléfono (clave del chip de seguridad de Android).')
    : _atRest === false ? t('prof_lock_atrest_off', '⚠️ El cifrado de los datos en este teléfono no está disponible.') : '';
  var lock = document.getElementById('nexo-sec-lock');
  var after = document.getElementById('nexo-sec-after');
  var afterRow = document.getElementById('nexo-sec-after-row');
  var secure = document.getElementById('nexo-sec-secure');
  var facefast = document.getElementById('nexo-sec-facefast');
  var facefastRow = document.getElementById('nexo-sec-facefast-row');
  lock.checked = _prefs.lock;
  after.value = String(_prefs.lockAfterMs);
  afterRow.style.display = _prefs.lock ? 'flex' : 'none';
  if (facefastRow) facefastRow.style.display = _prefs.lock ? 'flex' : 'none';
  if (facefast) facefast.checked = _prefs.faceFast;
  secure.checked = _prefs.secure;
  lock.onchange = async function() {
    var want = lock.checked;
    lock.disabled = true;
    try {
      var st = await _call('biometricStatus', { allowWeak: _prefs.faceFast });
      if (want && !(st && st.available)) {
        _say(t('prof_lock_need_fp', 'Primero pon una huella o un PIN en los ajustes del teléfono'), 3500);
      } else if (!st || !st.available || await _auth(want ? t('prof_lock_auth_on', 'Activar el bloqueo de Nexbeat') : t('prof_lock_auth_off', 'Quitar el bloqueo de Nexbeat'), '')) {
        _prefs.lock = want;
        await _save('lock');
        _say(want ? t('prof_lock_on_msg', '🔒 Nexbeat pedirá tu huella') : t('prof_lock_off_msg', '🔓 Bloqueo quitado'), 2500);
        console.log('[LOCK] Bloqueo ' + (want ? 'activado' : 'desactivado'));
      }
    } finally {
      lock.disabled = false;
      renderSecuritySection();
    }
  };
  after.onchange = function() {
    _prefs.lockAfterMs = Number(after.value) || 0;
    _save('lockAfterMs');
  };
  if (facefast) facefast.onchange = async function() {
    // #103: el usuario decide activar el rostro rápido (menos seguro: Clase 2 se puede engañar con una foto).
    _prefs.faceFast = facefast.checked;
    await _save('faceFast');
    _say(_prefs.faceFast ? t('prof_lock_facefast_on', '🙂 Desbloqueo por rostro activado (menos seguro que la huella)') : t('prof_lock_facefast_off', 'Solo biometría fuerte (huella/rostro seguro)'), 3000);
    console.log('[LOCK] Rostro rápido ' + (_prefs.faceFast ? 'activado' : 'desactivado'));
  };
  secure.onchange = async function() {
    _prefs.secure = secure.checked;
    await _applySecure();   // 16A: si ahora hay un bloqueo o un «ver una vez», sigue puesto hasta que acaben
    await _save('secure');
    _say(_prefs.secure ? t('prof_lock_shots_on', '🛡️ Capturas de pantalla bloqueadas') : t('prof_lock_shots_off', 'Capturas de pantalla permitidas'), 2500);
    console.log('[LOCK] Capturas ' + (_prefs.secure ? 'bloqueadas' : 'permitidas'));
  };
}
