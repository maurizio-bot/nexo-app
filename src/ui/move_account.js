/**
 * move_account.js v1.0 (ronda 2759, plan del dueño punto 15, opción A) — Pasar la cuenta a un teléfono nuevo.
 * Con los dos teléfonos en el mismo Wi-Fi (o uno haciendo de punto de acceso del otro):
 *  1. Teléfono NUEVO: Perfil → "Traer mi cuenta de otro teléfono": abre un puerto y muestra un QR con su IP, el puerto
 *     y una clave de un solo uso (NEXO-MOVE1|ip|puerto|id|token|clave).
 *  2. Teléfono VIEJO: Perfil → "Pasar mi cuenta a un teléfono nuevo" → lee el QR. La parte nativa (AccountMove.kt)
 *     empaqueta todo lo de NEXO (NEXO ID, identidad y claves, contactos, historial, fotos, grupos, Fénix, archivos
 *     grandes), lo cifra con esa clave y lo manda.
 *  3. El nuevo lo guarda (con su propio cifrado en reposo) y SOLO entonces confirma; los dos se reinician: el nuevo
 *     ya con la cuenta, el viejo vacío (como recién instalado). Para los contactos no cambia nada (mismas claves).
 */
import { qrSvg, openQrScanner } from './qr_verify.js';
import { vaultFlushAll } from '../vault/vault_manager.js';
import { t } from './i18n.js';
import { fenixPuerta } from './fenix_pregunta_ui.js'; // SEG-M2 parte 3

function _plugin() { return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }
function _kb(n) { return n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }

var _listening = false, _screen = null, _contacto = false; // _contacto: sin huella, falta que confirme un contacto (F-224)
function _listen() {
  var pl = _plugin();
  if (_listening || !pl || typeof pl.addListener !== 'function') return;
  _listening = true;
  pl.addListener('onMoveProgress', function(ev) {
    if (!_screen || !ev) return;
    var pct = ev.total ? Math.floor(ev.bytes * 100 / ev.total) : 0;
    _screen.status((ev.dir === 'in' ? t('prof_move_receiving', 'Recibiendo tu cuenta…') + ' ' : t('prof_move_sending', 'Pasando tu cuenta…') + ' ') + pct + ' % (' + _kb(ev.bytes) + ')');
  });
  pl.addListener('onMoveDone', function(ev) {
    if (!ev) return;
    console.log('[MOVE] ' + (ev.dir === 'in' ? 'Recibir' : 'Pasar') + ': ' + (ev.ok ? 'hecho (' + ev.files + ' archivos, ' + _kb(ev.bytes || 0) + ')' : 'fallo: ' + ev.error));
    if (!_screen) _screen = _overlay();
    if (ev.ok) {
      _screen.status(ev.dir === 'in' ? t('prof_move_received', '✅ Cuenta recibida. Nexbeat se reinicia con tu cuenta…')
        : t('prof_move_sent', '✅ Tu cuenta ya está en el teléfono nuevo. Este teléfono queda vacío y Nexbeat se reinicia.'));
      _screen.done();
    } else {
      _screen.status(t('prof_move_fail_pre', 'No se pudo ') + (ev.dir === 'in' ? t('prof_move_verb_recv', 'recibir') : t('prof_move_verb_send', 'pasar')) + t('prof_move_fail_mid', ' la cuenta: ') + (ev.error || t('prof_error', 'error')) + (ev.dir === 'out' ? t('prof_move_nothing_erased', '\nEn este teléfono no se borró nada.') : ''));
      _screen.closable();
    }
  });
}

function _overlay() {
  var old = document.getElementById('nexo-move-screen');
  if (old) old.remove();
  var o = document.createElement('div');
  o.id = 'nexo-move-screen';
  o.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:var(--nx-bg);color:var(--nx-text);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:20px;box-sizing:border-box;text-align:center;font-size:15px;';
  var qr = document.createElement('div'); qr.className = 'move-qr';
  var st = document.createElement('div'); st.className = 'move-status'; st.style.cssText = 'max-width:360px;white-space:pre-line;line-height:1.5;';
  // 3140 (zona hojas): título arriba a la izquierda, como en Contactos (antes no se sabía en qué pantalla se estaba)
  var hd = document.createElement('div'); hd.className = 'nx-page-title move-title'; hd.textContent = t('prof_change_phone', 'Cambiar de teléfono');
  var btn = document.createElement('button'); btn.className = 'move-close'; btn.textContent = t('cancel');
  btn.style.cssText = 'padding:10px 18px;border-radius:10px;border:none;font-size:14px;color:#fff;background:rgba(255,255,255,0.18);';
  btn.onclick = function() { o.remove(); _screen = null; };
  o.appendChild(hd); o.appendChild(qr); o.appendChild(st); o.appendChild(btn);
  document.body.appendChild(o);
  return {
    el: o,
    qr: function(text) {
      qr.style.cssText = 'background:#fff;padding:10px;border-radius:18px;width:min(78vw,320px);height:min(78vw,320px);';
      qr.dataset.payload = text;
      qr.innerHTML = qrSvg(text);
      var svg = qr.querySelector('svg'); if (svg) { svg.style.width = '100%'; svg.style.height = '100%'; }
    },
    status: function(t) { st.textContent = t; },
    done: function() { qr.innerHTML = ''; qr.style.cssText = ''; btn.style.display = 'none'; },
    closable: function() { btn.textContent = t('close'); btn.style.display = ''; }
  };
}

// Teléfono NUEVO
export function startReceiveAccount(como) { // como: qué decir junto al código (F-225: desde la cuenta cerrada, el otro teléfono no es el «anterior»)
  var pl = _plugin();
  _listen();
  _screen = _overlay();
  if (!pl || typeof pl.moveReceive !== 'function') { _screen.status(t('prof_move_cant_receive', 'Esta versión no puede recibir una cuenta.')); _screen.closable(); return Promise.resolve(null); }
  _screen.status(t('prof_move_preparing', 'Preparando…'));
  return pl.moveReceive().then(function(r) {
    var text = ['NEXO-MOVE1', r.ip, r.port, r.id, r.token, r.key].join('|');
    _screen.qr(text);
    _screen.status(typeof como === 'string' ? como : t('prof_move_recv_instr', 'En tu teléfono ANTERIOR: Perfil → "Pasar mi cuenta a un teléfono nuevo" y apunta la cámara a este código.\nLos dos en el mismo Wi-Fi. Todo lo que había en este teléfono se sustituye por tu cuenta.'));
    return text;
  }).catch(function(e) {
    _screen.status((e && e.message) || t('prof_move_prepare_fail', 'No se pudo preparar'));
    _screen.closable();
    return null;
  });
}

// Teléfono VIEJO: con el texto del QR (lo lee la cámara; las pruebas lo pasan directo)
export function sendAccountTo(qrText) {
  var pl = _plugin();
  var p = String(qrText || '').split('|');
  _listen();
  if (p[0] !== 'NEXO-MOVE1' || p.length !== 6) { _screen = _overlay(); _screen.status(t('prof_move_wrong_qr', 'Ese código no es de «Traer mi cuenta».')); _screen.closable(); return Promise.resolve(false); }
  // SEG-M2 parte 3: con pregunta personal puesta, sin haberla contestado no sale nada (venga de donde venga la llamada)
  var fx = window.bleInterface && window.bleInterface.fenix;
  return (fx && fx.puertaPasar ? fx.puertaPasar() : Promise.resolve(false)).catch(function() { return false; }).then(function(ok) {
    // F-224: el aviso grande con «Cancelar» (y, sin huella, el contacto que confirma). Si no se puede enseñar, no se pasa nada
    if (ok) return import(/* webpackChunkName: "pasar" */ './pasar_ui.js').then(function(m) { return m.pasarAntes({ ip: p[1], port: Number(p[2]), id: p[3], token: p[4], key: p[5] }, _contacto); }).then(function(si) { return si ? _manda(pl, p) : false; }, function(e) { console.warn('[MOVE] ' + (e && e.message)); return false; });
    console.log('[MOVE] Pasar la cuenta: falta contestar la pregunta personal, no se sigue');
    _screen = _overlay(); _screen.status(t('fxp_np', 'No se pasó nada')); _screen.closable(); return false;
  });
}
function _manda(pl, p) {
  _screen = _overlay();
  _screen.status(t('prof_move_saving', 'Guardando lo pendiente…'));
  // Auditoría #8c: si NO se pudo volcar todo a disco, no pasar la cuenta (moveSend lee de disco y luego borra lo de
  // este teléfono; migrar con algo sin guardar lo perdería). Antes el error del flush se tragaba y se migraba igual.
  return vaultFlushAll().then(function() {
    _screen.status(t('prof_move_sending', 'Pasando tu cuenta…'));
    return pl.moveSend({ ip: p[1], port: Number(p[2]), id: p[3], token: p[4], key: p[5] });
  }).then(function() { return true; }, function(e) {
    if (e && e.code === 'MOVE_PERMISO') { console.log('[MOVE] El permiso para pasar la cuenta venció o ya se usó'); _screen.status(t('mv_permiso', 'Pasó demasiado tiempo y no se pasó nada. Confirma otra vez que eres tú.')); _screen.closable(); return false; }
    try { _screen.status(t('prof_move_flush_fail', 'No se pudo guardar todo antes de pasar la cuenta. No se pasó nada; tu cuenta sigue aquí. Prueba de nuevo.')); _screen.closable(); } catch (x) {}
    return false;
  });
}

export function startSendAccount() {
  if (!window.confirm(t('prof_move_send_confirm', 'Pasar tu cuenta a un teléfono nuevo: todo (Nexbeat ID, contactos, chats, fotos, grupos) pasa al otro teléfono y ESTE se queda vacío. Los dos deben estar en el mismo Wi-Fi. ¿Seguir?'))) return Promise.resolve(false);
  // C-N6 (23-11) y SEG-C (dueño 22-12): pasar la cuenta pide SIEMPRE la huella o el PIN del teléfono, esté o no puesto el bloqueo de
  // Nexbeat (un «Aceptar» no basta: quien tome el teléfono desbloqueado un momento se llevaría la cuenta entera). Sin bloqueo de
  // pantalla no se pasa: se dice y se pide poner uno.
  // Dueño 27-12: con la huella que ya estaba; una nueva espera 3 días. La pide el nativo, y sin su permiso (un uso, 5 min) moveSend no manda nada.
  var pl = _plugin();
  return Promise.resolve(pl && typeof pl.movePermiso === 'function' ? pl.movePermiso({ title: t('prof_move_auth', 'Pasar tu cuenta a otro teléfono'), cerrar: t('close', 'Cerrar') }) : null).catch(function() { return null; }).then(function(r) {
    if (r && r.huella) {
      console.log('[MOVE] Pasar la cuenta: huella ' + r.huella + ', no se sigue');
      _screen = _overlay();
      _screen.status(r.huella === 'quitada' ? t('mv_huella_quitada', 'La huella de este teléfono se quitó hace poco. Podrás pasar tu cuenta 3 días después de quitarla.')
        : r.huella === 'espera' ? t('mv_huella_nueva', 'Tu huella es nueva. Podrás pasar tu cuenta cuando lleve 3 días en este teléfono.')
          : t('prof_move_prepare_fail', 'No se pudo preparar'));
      _screen.closable();
      return false;
    }
    if (r && r.none) {
      console.log('[MOVE] Pasar la cuenta: el teléfono no tiene huella ni PIN, no se sigue');
      _screen = _overlay();
      _screen.status(t('prof_lock_need_fp', 'Primero pon una huella o un PIN en los ajustes del teléfono'));
      _screen.closable();
      return false;
    }
    if (!r || !r.ok) { console.log('[MOVE] Pasar la cuenta: sin la huella/PIN, no se sigue'); return false; }
    _contacto = !!r.contacto;
    return fenixPuerta('mover').then(function(ok) {
      if (!ok) return false;
      openQrScanner(function(text) { sendAccountTo(text); }, t('prof_move_scan_caption', 'Apunta al código de «Traer mi cuenta» del teléfono nuevo'));
      return true;
    });
  });
}

// Para las pruebas del simulador. C-N6: SOLO en compilaciones de desarrollo (sin número de build: el simulador y las locales); en
// una APK del CI (NEXO_BUILD numérico) no quedan ganchos que pasen o traigan la cuenta sin pasar por la pantalla.
function _devBuild() { var b = typeof window !== 'undefined' ? window.NEXO_BUILD : ''; return !/^\d+$/.test(String(b || '')); }
if (typeof window !== 'undefined' && _devBuild()) { window.NEXO_moveReceive = startReceiveAccount; window.NEXO_moveSendTo = sendAccountTo; }
