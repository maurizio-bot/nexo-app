/**
 * fenix_aviso_ui.js — Fénix fase 3 (06-12, docs/FENIX.md puntos 4 y 5), lo que se ve:
 *  - «X recuperó su cuenta en otro teléfono» con «No fue él» (guardianes) y «No fui yo» (el teléfono anterior);
 *  - «Ya no se confía en el teléfono nuevo de X» tras un «No fue él»;
 *  - el PIN de Fénix (ponerlo con 1 contacto, de 8 a 12 cifras; pedirlo al recuperar si la cuenta lo usa y, tras uno equivocado, decir
 *    a qué hora se puede volver a probar: 15 min, 30, 1 h, 2 h…, dueño 07-12).
 * Lo usa la primera pantalla «Ya tengo cuenta» igual que Ajustes: escucha los eventos de fenix.js (no hace falta llamarlo).
 */
import { t } from './i18n.js';
import { _showInfoToast } from './ui_bits.js';

function _fx() { return (typeof window !== 'undefined' && window.bleInterface && window.bleInterface.fenix) || null; }
export function fenixHora(ms) { return _hora(ms); }
function _hora(ms) { try { var d = new Date(ms); return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2) + ' (' + d.getDate() + '/' + (d.getMonth() + 1) + ')'; } catch (e) { return ''; } }
function _el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }

// El aviso común (nexo_theme.css .nx-ask): al final del body y por encima de todo (ESTANDAR §5.6)
function _ask(id, title, text, buttons) {
  var old = document.getElementById(id);
  if (old) old.remove();
  var box = _el('div', 'nx-ask'); box.id = id; box.style.zIndex = '2147483647';
  var card = _el('div', 'nx-fenix-card nx-ask-card');
  card.appendChild(_el('div', 'nx-ask-title', title));
  card.appendChild(_el('div', 'nx-ask-text', text));
  var row = _el('div', 'nx-ask-actions');
  buttons.forEach(function(b) {
    var btn = _el('button', 'nx-btn' + (b.primary ? ' nx-btn-primary' : '') + (b.cls ? ' ' + b.cls : ''), b.label);
    btn.onclick = function() { if (b.keep !== true) box.remove(); b.go && b.go(box); };
    row.appendChild(btn);
  });
  card.appendChild(row); box.appendChild(card);
  document.body.appendChild(box);
  return box;
}

// Pedir un PIN; cb(pin) o cb(null). ph: el texto de ayuda del campo (por defecto, el de un PIN nuevo: 8 a 12 cifras)
export function fenixPinAsk(title, text, cb, ph) {
  var box = _ask('nexo-fenix-pin-ask', title, text, [
    { label: t('fx3_cancel', 'Cancelar'), go: function() { cb(null); } },
    { label: t('fx3_ok', 'Aceptar'), primary: true, cls: 'fenix-pin-ok', keep: true, go: function(b) { var v = b.querySelector('input').value; b.remove(); cb(v); } },
  ]);
  var inp = _el('input', 'nx-input');
  inp.type = 'password'; inp.setAttribute('inputmode', 'numeric'); inp.setAttribute('autocomplete', 'off'); inp.maxLength = 12;
  inp.placeholder = ph || t('fx3_pin_ph', '8 a 12 cifras');
  inp.style.cssText = 'width:100%;box-sizing:border-box;margin:10px 0;padding:10px;font-size:18px;letter-spacing:4px;text-align:center;';
  box.querySelector('.nx-ask-text').after(inp);
  try { inp.focus(); } catch (e) {}
}

// Ajustes → Fénix: poner o cambiar el PIN (solo cuenta con 1 contacto; se puede dejar puesto antes)
export function fenixPinSetup(done) {
  var fx = _fx();
  if (!fx) return;
  fenixPinAsk(t('fx3_pin_title', '🔑 PIN de Fénix'), t('fx3_pin_body', 'Con un solo contacto, para recuperar tu cuenta hará falta ese contacto en persona Y este PIN. Elige uno que recuerdes (8 a 12 cifras); Nexbeat no lo guarda.'), function(pin) {
    if (pin == null) return;
    fx.setPin(pin).then(function(ok) {
      _showInfoToast(ok ? t('fx3_pin_ok', '🔑 PIN de Fénix puesto') : t('fx3_pin_bad', 'El PIN debe tener de 8 a 12 cifras'), 3000);
      if (done) done(ok);
    });
  });
}

// P-21 D (tarjeta APROBADA por el dueño 13-12): el PIN de Fénix es del formato anterior (PBKDF2) y la copia de Google se quitó (se
// probaría fuera de línea en horas). Se dice y se ofrece cambiarlo: con el PIN nuevo la copia vuelve sola (copia_cuenta.copiaSync).
// «Ahora no» = hasta mañana (copiaSync avisa como mucho 1 vez cada 24 h)
export function copiaPinViejoAviso(d) {
  var fin = (d && d.guardianes) ? t('fx3_pinviejo_g', 'Mientras, puedes recuperar tu cuenta con tus guardianes.')
    : t('fx3_pinviejo_sing', 'Mientras, si cambias de teléfono no podrás recuperar tu cuenta con el PIN.');
  return _ask('nexo-copia-pinviejo', t('fx3_pinviejo_title', 'Cambia tu PIN de Fénix'),
    t('fx3_pinviejo_body', 'Tu PIN es de un formato anterior y ya no protege la copia de tu cuenta en Google, así que la hemos quitado de ahí. Pon un PIN nuevo (8 cifras o más) y la copia vuelve sola.') + ' ' + fin, [
      { label: t('fx3_pinviejo_cambiar', 'Cambiar PIN'), primary: true, go: function() { fenixPinSetup(function(ok) { if (ok) try { window.dispatchEvent(new CustomEvent('nexo:copia:cambio')); } catch (e) {} }); } },
      { label: t('fx3_pinviejo_luego', 'Ahora no') },
    ]);
}

function _onAviso(d) {
  var fx = _fx();
  if (!fx || !d || !d.rd) return;
  var until = _hora(d.until);
  if (d.self) {
    _ask('nexo-fenix-aviso', t('fx3_self_title', '🔥 Tu cuenta se recuperó en otro teléfono'),
      t('fx3_self_body', 'Si NO fuiste tú, toca «No fui yo» (te pedirá el desbloqueo): tus contactos dejarán de confiar en ese teléfono. Tienes hasta las {h}.').replace('{h}', until), [
        { label: t('fx3_self_yes', 'Fui yo') },
        { label: t('fx3_self_no', 'No fui yo'), primary: true, cls: 'fenix-nofue', go: function() { _veto(d.nx, d.rd); } },
      ]);
    return;
  }
  var name = d.name || d.nx;
  var btns = [{ label: t('fx3_ok_seen', 'Entendido') }];
  if (d.canVeto) btns.push({ label: t('fx3_nofue', 'No fue él'), primary: true, cls: 'fenix-nofue', go: function() { _veto(d.nx, d.rd); } });
  _ask('nexo-fenix-aviso', t('fx3_aviso_title', '🔥 {name} recuperó su cuenta en otro teléfono').replace('{name}', name),
    (d.canVeto ? t('fx3_aviso_body_g', 'Ya la está usando. Eres uno de sus guardianes: si NO fue {name}, toca «No fue él» y Nexbeat dejará de confiar en ese teléfono. Puedes hacerlo hasta las {h} (también desde Ajustes → Fénix).')
      : t('fx3_aviso_body', 'Ya la está usando. Si crees que no fue {name}, avisa a sus contactos cercanos: sus guardianes pueden frenarlo hasta las {h}.')).replace(/\{name\}/g, name).replace('{h}', until), btns);
}

function _veto(nx, rd) {
  var fx = _fx();
  if (!fx || !fx.aviso) return;
  fx.aviso.veto(nx, rd).then(function(r) {
    var msg = r === 'sent' ? t('fx3_veto_sent', '✋ Hecho: tus contactos dejarán de confiar en ese teléfono.')
      : r === 'no_lock' ? t('fx3_veto_nolock', 'Para impedirlo, tu teléfono necesita un bloqueo de pantalla (huella, cara, patrón o PIN). Ponlo en los ajustes del teléfono.')
      : t('fx3_veto_fail', 'No se pudo: el aviso ya terminó o no eres su guardián.');
    _showInfoToast(msg, 4500);
  });
}

// Ajustes → Fénix: los avisos activos, con su «No fue él» mientras dure (el de la pantalla se puede cerrar)
export function fenixAvisosRender(list) {
  var el = document.getElementById('nexo-fenix-avisos');
  if (!el) return;
  el.textContent = '';
  (list || []).forEach(function(a) {
    var row = _el('div', 'nx-sub');
    row.textContent = (a.self ? t('fx3_self_title', '🔥 Tu cuenta se recuperó en otro teléfono') : t('fx3_aviso_title', '🔥 {name} recuperó su cuenta en otro teléfono').replace('{name}', a.name)) + ' · ' + _hora(a.until);
    el.appendChild(row);
    if (a.canVeto) {
      var b = _el('button', 'nx-btn fenix-nofue', a.self ? t('fx3_self_no', 'No fui yo') : t('fx3_nofue', 'No fue él'));
      b.onclick = function() { _veto(a.nx, a.rd); };
      el.appendChild(b);
    }
  });
}

function _onVetoed(d) {
  if (!d) return;
  if (d.self) {
    _ask('nexo-fenix-vetoed', t('fx3_rev_self_title', '⚠️ Recuperación rechazada'), t('fx3_rev_self_body', 'Alguien de confianza dijo que no eras tú. Tus contactos ya no aceptan mensajes de este teléfono. Si eres tú, habla con ellos en persona.'), [{ label: t('fx3_ok_seen', 'Entendido') }]);
    return;
  }
  var name = d.name || d.nx;
  _ask('nexo-fenix-vetoed', t('fx3_rev_title', '⚠️ Ya no se confía en el teléfono nuevo de {name}').replace('{name}', name),
    t('fx3_rev_body', '{by} dijo que no fue {name} quien recuperó la cuenta. Nexbeat no le entrega ni le acepta mensajes a ese teléfono; por internet, en pausa con {name}. Habla con {name} en persona.')
      .replace('{by}', d.byName || t('fx3_you', 'Tú')).replace(/\{name\}/g, name), [{ label: t('fx3_ok_seen', 'Entendido') }]);
}

// Texto de la espera tras un PIN equivocado (07-12); null si no toca esperar
export function fenixPinEsperaTexto(d) {
  // Seguridad 07-12: el guardián bloqueó el PIN de esa cuenta tras muchos intentos (fenix_oprf.js); lo desbloquea el dueño en persona
  if (d && d.state === 'pin_blocked') return t('fx3_pin_blocked', 'Tu contacto bloqueó el PIN de esta cuenta tras muchos intentos fallidos. Se desbloquea cuando el teléfono de la cuenta vuelva a estar con él en persona.');
  if (!d || (d.state !== 'pin_bad' && d.state !== 'pin_locked') || !(d.until > Date.now())) return null;
  return (d.state === 'pin_bad' ? t('fx3_pin_wrong_wait', 'Ese PIN no abre la cuenta. Por seguridad, podrás probar otra vez a las {h}.')
    : t('fx3_pin_locked', 'Por seguridad, espera: podrás volver a probar tu PIN a las {h}.')).replace('{h}', _hora(d.until));
}

function _onRecovery(d) {
  var fx = _fx();
  if (!fx || !d) return;
  var espera = fenixPinEsperaTexto(d);
  if (espera) {
    var ask = document.getElementById('nexo-fenix-pin-ask');
    if (ask) ask.remove();
    _ask('nexo-fenix-pin-wait', t('fx3_pin_need_title', '🔑 PIN de Fénix'), espera, [{ label: t('fx3_ok_seen', 'Entendido') }]);
    return;
  }
  if (d.state !== 'need_pin' && d.state !== 'pin_bad') return;
  var w = document.getElementById('nexo-fenix-pin-wait');
  if (w) w.remove();
  if (document.getElementById('nexo-fenix-pin-ask')) return;
  fenixPinAsk(t('fx3_pin_need_title', '🔑 PIN de Fénix'), d.state === 'pin_bad' ? t('fx3_pin_wrong', 'Ese PIN no abre la cuenta. Prueba otra vez.') : t('fx3_pin_need', 'Esta cuenta tiene un solo contacto: escribe tu PIN de Fénix para terminar.'), function(pin) {
    if (pin != null) fx.recoveryPin(pin);
  }, t('fx3_pin_ph_rec', 'Tu PIN de Fénix'));
}

if (typeof window !== 'undefined' && !window.__nexoFx3Ui) {
  window.__nexoFx3Ui = true;
  window.addEventListener('nexo:fenix:aviso', function(e) { _onAviso(e && e.detail); });
  window.addEventListener('nexo:fenix:vetoed', function(e) { _onVetoed(e && e.detail); });
  window.addEventListener('nexo:fenix:recovery', function(e) { _onRecovery(e && e.detail); });
  window.addEventListener('nexo:copia:pinviejo', function(e) { copiaPinViejoAviso(e && e.detail); });
}
