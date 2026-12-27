/**
 * fenix_pregunta_ui.js — SEG-M2 parte 2 (dueño 23-12): lo que se ve de la pregunta personal (el motor: fenix/fenix_pregunta.js).
 *  - Ajustes → Fénix: crearla o cambiarla (pide antes la huella o el PIN del teléfono) y si ya protege o a quién le falta actualizar;
 *  - teléfono nuevo, al recuperar: enseñar la pregunta y contestarla; tras una respuesta mala, a qué hora se puede volver a probar;
 *  - guardián, con el código ya escrito: falta la respuesta, y puede rechazar.
 * La respuesta solo vive en el campo mientras se escribe: ni se guarda ni va al registro.
 */
import { nombreO } from './sin_nombre.js'; // F-222
import { t, getLang } from './i18n.js';
import { appLockConfirm } from './app_lock.js';
import { _showInfoToast } from './ui_bits.js';
import { fenixGuardaAjustes } from './fenix_guarda_ui.js';

function _fx() { return (typeof window !== 'undefined' && window.bleInterface && window.bleInterface.fenix) || null; }
export function _el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
function _quita(id) { var e = document.getElementById(id); if (e) e.remove(); }
function _hora(ms) { var d = new Date(ms); return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2) + ' (' + d.getDate() + '/' + (d.getMonth() + 1) + ')'; }
// Cuánto falta, no qué día: la espera la cuenta el teléfono encendido y puede alargarse
function _dia(ms) { var n = Math.max(1, Math.min(7, Math.ceil(((ms > 0 ? ms : Infinity) - Date.now() - 60000) / 86400000))); try { return new Intl.RelativeTimeFormat(getLang()).format(n, 'day'); } catch (e) { return n + ' d'; } }
var _titulo = function() { return t('fxp_t', '💬 Tu pregunta personal'); };

// Tarjeta centrada (.nx-ask). partes: elementos ya hechos; botones: { label, cls, primary, go(btn) } (go cierra si hace falta)
export function _tarjeta(id, titulo, partes, botones) {
  _quita(id);
  var box = _el('div', 'nx-ask'), card = _el('div', 'nx-fenix-card nx-ask-card'), row = _el('div', 'nx-ask-actions');
  box.id = id; box.style.zIndex = '2147483647'; box.style.overflowY = 'auto';
  card.appendChild(_el('div', 'nx-ask-title', titulo));
  partes.forEach(function(p) { card.appendChild(typeof p === 'string' ? _el('div', 'nx-ask-text', p) : p); });
  botones.forEach(function(b) {
    var e = _el('button', 'nx-btn' + (b.primary ? ' nx-btn-primary' : '') + (b.cls ? ' ' + b.cls : ''), b.label);
    e.onclick = function() { b.go ? b.go(e) : box.remove(); };
    row.appendChild(e);
  });
  card.appendChild(row); box.appendChild(card); document.body.appendChild(box);
  return box;
}
function _campo(cls, ph, max) {
  var i = _el('input', 'nx-input ' + cls); i.type = 'text'; i.maxLength = max; i.placeholder = ph; i.setAttribute('aria-label', ph);
  i.setAttribute('autocomplete', 'off'); i.setAttribute('autocapitalize', 'sentences'); i.setAttribute('spellcheck', 'false');
  i.style.cssText = 'width:100%;box-sizing:border-box;margin:0 0 12px;padding:12px;font-size:16px;';
  return i;
}

// ---------- Ajustes → Fénix ----------
export function _nombre(g) {
  var l = []; try { l = window.bleInterface.getBLEContacts() || []; } catch (e) {}
  var c = l.find(function(x) { return String(x.nexoId || x.deviceUUID || '').toLowerCase() === g; });
  return nombreO(c && c.name);
}
export function fenixPreguntaAjustes(cont) {
  var fx = _fx(); if (!cont) return;
  cont.textContent = '';
  if (!fx || typeof fx.preguntaEstado !== 'function') return;
  if (fx.recovery) { _boton(); return; }
  var e = fx.preguntaEstado();
  if (!e.posible || (!e.puesta && e.total < 2)) return; // con un solo guardián manda el PIN, y él confirma en persona
  var txt = !e.puesta ? t('fxp_inv', '💬 Añade una pregunta personal: quien pida tu cuenta por internet tendrá que contestarla.')
    : e.activa ? t('fxp_activa', '💬 Tu pregunta personal protege tu cuenta: se le pedirá a quien la recupere por internet.')
      : e.faltan.length ? t('fxp_falta', '⚠️ Tu pregunta personal todavía NO protege tu cuenta. Empezará a pedirse cuando la tengan todos tus guardianes (ahora {a} de {b}).').replace('{a}', e.total - e.faltan.length).replace('{b}', e.total) +
          ' ' + t('fxp_falta_q', 'Sin Nexbeat actualizado: {names}.').replace('{names}', e.faltan.map(_nombre).join(', '))
        : t('fxp_reparte', '⚠️ Tu pregunta personal todavía NO protege tu cuenta: se está repartiendo a tus guardianes.');
  cont.appendChild(_el('div', 'nx-sub', txt));
  var b = _el('button', 'nx-btn' + (e.puesta ? '' : ' nx-btn-primary'), e.puesta ? t('fxp_cambiar', 'Cambiar mi pregunta personal') : t('fxp_crear', 'Crear mi pregunta personal'));
  var otra = function() { fenixPreguntaAjustes(cont); };
  b.id = 'nexo-fenix-preg'; b.onclick = function() { _crear(otra); };
  cont.appendChild(b);
  if (!e.puesta) return;
  var x = _el('button', 'nx-btn', t('fxp_quitar', 'Quitar mi pregunta personal')); x.id = 'nexo-fenix-preg-quita';
  x.onclick = function() {
    _desbloquea().then(function(ok) { return ok && fenixPuerta('quitar'); }).then(function(ok) {
      var f = _fx(); return ok && f ? f.quitarPregunta() : 'no';
    }).then(function(m) { if (!m) { _showInfoToast(t('fxp_quitada', '💬 Pregunta personal quitada'), 3000); otra(); } });
  };
  cont.appendChild(x);
  fenixGuardaAjustes(cont, otra);
}
function _desbloquea() {
  return appLockConfirm(_titulo()).then(function(r) {
    if (r && r.none) _showInfoToast(t('prof_lock_need_fp', 'Primero pon una huella o un PIN en los ajustes del teléfono'), 3500);
    return !!(r && r.ok);
  });
}
// La puerta (parte 3): contestar la pregunta de AHORA antes de cambiarla, quitarla o pasar la cuenta. → true: se puede seguir (sin pregunta puesta, enseguida)
var PUERTA = 'nexo-fenix-preg-puerta';
// Cuántos contactos hacen falta en persona: aquí, los de mi reparto; en el teléfono nuevo, los de la copia que se está juntando
function _cuantosAqui() { var fx = _fx(), s = fx && fx.state; return (s && Number(s.t)) || 0; }
function _cuantosNuevo() { var fx = _fx(), r = fx && fx.recovery && fx.recoveryState ? fx.recoveryState() : null; return (r && r.need) || (fx && fx.cfg && fx.cfg.t) || 4; }
function _persona(n) { return n ? t('fxp_pers', 'Si no la recuerdas, {n} contactos tienen que confirmarte en persona.').replace('{n}', n) : ''; }
// «No la recuerdo» en mi propio teléfono: recuperar la cuenta aquí mismo, en persona (la recuperación de siempre)
function _olvido(n, porque) {
  var ps = [t('fxp_ol', 'Puedes recuperar tu cuenta en este mismo teléfono con {n} contactos en persona. Vuelve con tus chats y sin la pregunta; después pones otra.').replace('{n}', n)]; if (porque) ps.unshift(porque);
  var box = _tarjeta(PUERTA, t('fxp_ol_t', '¿No recuerdas la respuesta?'), ps, [
    { label: t('ci_ahora_no', 'Ahora no'), cls: 'preg-luego' },
    { label: t('fxp_ol_si', 'Recuperar mi cuenta'), primary: true, cls: 'preg-rec', go: function() {
      var fx = _fx(); box.remove(); if (!fx) return;
      if (!document.getElementById('nexo-fenix-status') && window.__nexoOpenSettings) { // allí se ve cómo va y se cancela
        window.__nexoOpenSettings(); var fila = document.querySelector('.nx-set-row[data-sec="backup"]'); if (fila) fila.click();
      }
      if (!fx.recovery) fx.startRecovery(window.bleInterface.localDeviceName || '');
    } }]);
}
export function fenixPuerta(para) {
  var fx = _fx(), mover = para === 'mover', aqui = _cuantosAqui();
  var no = function(e, until, fin) {
    var h = until > Date.now() && _hora(until), porque = e === 'bloq' ? t('fxp_pu_bloq', 'Demasiados intentos en este teléfono. Podrás contestar otra vez {f}, más o menos.').replace('{f}', _dia(until)) : e === 'roto' ? t('fxp_pu_roto', 'No se pudo comprobar si tienes una pregunta personal. Cierra y abre Nexbeat, y prueba otra vez.')
      : e === 'mal' ? (h ? t('fxp_mal', 'Esa respuesta no es. Podrás probar otra vez a las {h}.').replace('{h}', h) : t('fxp_mal_otra', 'Esa respuesta no es. Puedes probar otra vez.'))
        : e === 'espera' && h ? t('fxp_espera', 'Por seguridad, espera: podrás contestar otra vez a las {h}.').replace('{h}', h) : e === 'olvido' ? '' : t('fxp_fallo', 'No se pudo guardar. Prueba otra vez.');
    var ps = mover ? [t('fxp_np1', 'Tu cuenta sigue en este teléfono, completa.'), t('fxp_np2', 'Para llevarla al nuevo sin la pregunta, recupérala en el teléfono nuevo con tus contactos, en persona.')] : [_persona(aqui)];
    if (!mover && aqui && (e === 'olvido' || e === 'bloq')) { _olvido(aqui, porque); fin(false); return; }
    if (porque) ps.unshift(porque);
    _tarjeta(PUERTA, mover ? '📱 ' + t('fxp_np', 'No se pasó nada') : _titulo(), ps, [{ label: t('fx3_ok_seen', 'Entendido'), primary: true }]);
    fin(false);
  };
  return new Promise(function(fin) {
    if (!fx || !fx.puertaEstado) return no('roto', 0, fin);
    if (para === 'pin' && fx._gdPinLibre && fx._gdPinLibre()) return fin(true); // queda uno y ya pasaron los 7 días (fenix_guarda.js)
    fx.puertaEstado().then(function(e) {
      if (!e.pide) return fin(true);
      if (e.roto) return no('roto', 0, fin);
      var q = _el('div', 'nx-ask-text preg-la', e.q), a = _campo('preg-a', t('fxp_ph_act', 'Tu respuesta actual'), 120);
      q.style.color = 'var(--nx-text)'; q.style.fontSize = '16px'; q.style.overflowWrap = 'anywhere';
      var nota = mover ? t('fxp_tomar', 'Así, a quien tome tu teléfono desbloqueado no le basta con su PIN.') : _persona(aqui);
      var box = _tarjeta(PUERTA, _titulo(), (mover || para === 'guarda' ? [] : [t('fxp_prim', 'Primero contesta la que tienes ahora.')]).concat([q, a, nota]), [
        { label: t('fxp_no', 'No la recuerdo'), cls: 'preg-no', go: function() { no('olvido', 0, fin); } },
        { label: t('fxp_seguir', 'Seguir'), primary: true, cls: 'preg-ok', go: function(b) {
          b.disabled = a.disabled = true; box.querySelector('.preg-no').disabled = true;
          fx.puertaPregunta(a.value).catch(function() { return { err: 'no' }; }).then(function(x) { a.value = ''; if (x.ok) { box.remove(); fin(true); } else no(x.err, x.until, fin); });
        } }]);
      var ok = box.querySelector('.preg-ok'); ok.disabled = true; a.oninput = function() { ok.disabled = !a.value.trim(); };
      try { a.focus(); } catch (e2) {}
    }).catch(function() { no('roto', 0, fin); });
  });
}
function _crear(hecho, sigue) {
  var fx0 = _fx(), habia = !!(fx0 && fx0.preguntaEstado().puesta);
  return (sigue ? Promise.resolve(true) : _desbloquea()).then(function(ok) { return ok && (!habia || fenixPuerta('cambiar')); }).then(function(ok) {
    var fx = _fx(); if (!ok || !fx) return;
    var q = _campo('preg-q', t('fxp_ph_q', 'Tu pregunta'), 120), a = _campo('preg-a', t('fxp_ph_a', 'Tu respuesta'), 120), mal = _el('div', 'nx-ask-text preg-mal');
    q.value = fx.preguntaEstado().q || ''; mal.style.color = 'var(--nx-text)'; mal.setAttribute('role', 'alert'); mal.style.margin = '0';
    var box = _tarjeta('nexo-fenix-preg-crear', _titulo(), [t('fxp_cuerpo', 'Escribe algo que solo tú sepas contestar. Evita lo que se ve en tus redes o sabe tu familia.'), q, a, mal,
      t('fxp_nota', 'Nadie puede ver tu respuesta, tampoco Nexbeat. No importan mayúsculas ni acentos.')], [
      { label: t('cancel', 'Cancelar') },
      { label: t('fxp_guardar', 'Guardar'), primary: true, cls: 'preg-ok', go: function(b) {
        b.disabled = true; mal.textContent = ''; mal.style.margin = '0';
        fx.setPregunta(q.value, a.value).catch(function() { return 'fallo'; }).then(function(e) {
          if (e === 'puerta') { box.remove(); _crear(hecho, true); return; } // tardó más de lo que dura el permiso: otra vez la de ahora
          if (!e) { box.remove(); _showInfoToast(t('fxp_puesta', '💬 Pregunta personal guardada'), 3000); if (hecho) hecho(); return; }
          mal.textContent = e === 'corta' ? t('fxp_corta', 'La respuesta es demasiado corta: usa 3 letras o más.') : e === 'dentro' ? t('fxp_dentro', 'La respuesta no puede estar en la pregunta.')
            : e === 'pregunta' ? t('fxp_mal_q', 'Escribe una pregunta de 3 a 120 letras.') : t('fxp_fallo', 'No se pudo guardar. Prueba otra vez.');
          mal.style.margin = ''; listo();
        });
      } },
    ]);
    var ok = box.querySelector('.preg-ok'), listo = function() { ok.disabled = !q.value.trim() || !a.value.trim(); };
    q.oninput = a.oninput = function() { mal.textContent = ''; mal.style.margin = '0'; listo(); }; listo();
    try { (q.value ? a : q).focus(); } catch (e) {}
  });
}

// ---------- Teléfono nuevo ----------
var ASK = 'nexo-fenix-preg-ask', SALE = 'nexo-fenix-preg-sale', OTRA = 'nexo-fenix-preg-otra', _q = '', _callada = false;
function _limpia() { _q = ''; _callada = false; _quita(ASK); _quita(SALE); _quita(OTRA); }
// «No la recuerdo»: ya no salta sola, pero se puede contestar cuando se quiera (en la tarjeta de la recuperación o en Ajustes)
function _boton() {
  _quita(OTRA); if (!_q || !_callada) return;
  var b = _el('button', 'nx-btn', t('fxp_otra', 'Contestar mi pregunta personal')); b.id = OTRA; b.onclick = function() { _callada = false; b.remove(); _pide(); };
  var c = document.getElementById('nx-fenix-rec'), s = document.getElementById('nexo-fenix-status');
  if (c) c.insertBefore(b, c.lastChild); else if (s) s.after(b);
}
function _pide(aviso) {
  if (!_q || document.getElementById(ASK)) return;
  _quita(SALE);
  var q = _el('div', 'nx-ask-text preg-la', _q), a = _campo('preg-a', t('fxp_ph_a', 'Tu respuesta'), 120), partes = [q, a, t('fxp_rec', 'Tus contactos que confirman por internet la necesitan.') + ' ' + _persona(_cuantosNuevo())];
  q.style.color = 'var(--nx-text)'; q.style.fontSize = '16px'; q.style.overflowWrap = 'anywhere';
  if (aviso) { var m = _el('div', 'nx-ask-text preg-mal', aviso); m.style.color = 'var(--nx-text)'; m.setAttribute('role', 'alert'); partes.splice(1, 0, m); }
  var box = _tarjeta(ASK, _titulo(), partes, [
    { label: t('fxp_no', 'No la recuerdo'), cls: 'preg-no', go: function() {
      box.remove(); _callada = true; _boton();
      _tarjeta(SALE, t('fxp_ol_t', '¿No recuerdas la respuesta?'), [t('fxp_ol_n', 'Tienen que confirmarte en persona {n} contactos.').replace('{n}', _cuantosNuevo())], [{ label: t('fx3_ok_seen', 'Entendido'), primary: true }]);
    } },
    { label: t('fxp_contestar', 'Contestar'), primary: true, cls: 'preg-ok', go: function(b) {
      var fx = _fx(); if (!fx || !fx.recovery) { _limpia(); return; }
      b.disabled = true; a.disabled = true;
      fx.recoveryPregunta(a.value).catch(function() { return 'no'; }).then(function(e) {
        if (e === 'ok') { _limpia(); return; }
        if (box.isConnected) _sale({ state: 'pregunta_' + e }); // (casi siempre lo dijo ya su aviso, con la hora)
      });
    } },
  ]);
  var ok = box.querySelector('.preg-ok'); ok.disabled = true; a.oninput = function() { ok.disabled = !a.value.trim(); };
  try { a.focus(); } catch (e) {}
}
function _sale(d) {
  var e = d.state.slice(9), h = d.until > Date.now() && _hora(d.until), txt, persona = _persona(_cuantosNuevo());
  _quita(ASK);
  if (e === 'mal' && d.otra) { _pide(t('fxp_mal_otra', 'Esa respuesta no es. Puedes probar otra vez.')); return; }
  if (e === 'bloq') txt = !(d.until > 0) ? t('fxp_bloq_sin', 'Demasiados intentos: por internet ya no se puede contestar.') : t('fxp_bloq', 'Demasiados intentos: por internet podrás contestar otra vez {f}, más o menos.').replace('{f}', _dia(d.until));
  else if (e === 'mal') txt = h ? t('fxp_mal', 'Esa respuesta no es. Podrás probar otra vez a las {h}.').replace('{h}', h) : t('fxp_mal_otra', 'Esa respuesta no es. Puedes probar otra vez.');
  else if (e === 'espera' && h) txt = t('fxp_espera', 'Por seguridad, espera: podrás contestar otra vez a las {h}.').replace('{h}', h);
  else if (e === 'tarda') txt = t('fxp_tarda', 'Tu contacto tarda en responder. Sigue solo en cuanto conteste; deja Nexbeat abierto.');
  else txt = t('fxp_nada', 'No se pudo comprobar tu respuesta. Prueba otra vez.');
  _tarjeta(SALE, _titulo(), persona ? [txt, persona] : [txt], [{ label: t('fx3_ok_seen', 'Entendido'), go: function() { _quita(SALE); if (e !== 'bloq' && !h) { _callada = true; _boton(); } } }]);
}
function _onRecovery(d) {
  if (!d || !d.state) return;
  if (d.state === 'cancelled') { _limpia(); return; }
  if (d.state === 'need_pregunta') { if (d.q !== _q) { _q = String(d.q || ''); _callada = false; } if (!_callada) _pide(); return; }
  if (/^pregunta_/.test(d.state)) _sale(d);
}

// ---------- Guardián ----------
export function fenixPreguntaGuardian(rid, name) {
  var id = 'nexo-fenix-preg-guarda';
  _tarjeta(id, t('prof_fenix_req_title', '🔥 Recuperar una cuenta') + ' · ' + t('fxq_net', 'POR INTERNET'), [
    t('fxp_g1', 'Código correcto. Falta que {name} conteste su pregunta personal en el teléfono nuevo.').replace('{name}', name),
    t('fxp_g2', 'No tienes que hacer nada más: si contesta bien, se envía solo. Si alguien te pide que le des la respuesta o que insistas, desconfía.')], [
    { label: t('chat_reject', 'Rechazar'), cls: 'fenix-no', go: function() { _quita(id); var fx = _fx(); if (fx) fx.rechazaPregunta(rid); } },
    { label: t('fx3_ok_seen', 'Entendido'), primary: true }]);
}

if (typeof window !== 'undefined' && !window.__nexoFxpUi) {
  window.__nexoFxpUi = true;
  window.addEventListener('nexo:fenix:recovery', function(e) { _onRecovery(e && e.detail); });
  window.addEventListener('nexo:fenix:restored', _limpia);
}
