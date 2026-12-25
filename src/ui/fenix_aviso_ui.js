/**
 * fenix_aviso_ui.js — Fénix fase 3 (06-12, docs/FENIX.md puntos 4 y 5), lo que se ve:
 *  - «X recuperó su cuenta en otro teléfono» con «No fue él» (guardianes) y «No fui yo» (el teléfono anterior);
 *  - «Ya no se confía en el teléfono nuevo de X» tras un «No fue él»;
 *  - el PIN de Fénix (ponerlo con 1 contacto, de 8 a 12 cifras; pedirlo al recuperar si la cuenta lo usa y, tras uno equivocado, decir
 *    a qué hora se puede volver a probar: 15 min, 30, 1 h, 2 h…, dueño 07-12);
 *  - S7a (seguridad 3341, fq/H4; texto APROBADO por el dueño): en el guardián, una tarjeta POR petición con su código de 6 cifras
 *    que el guardián ESCRIBE (SEG-M2, dueño 23-12: ni se le enseña ni hay botón que lo dé por bueno; solo el nombre que él guardó, nunca
 *    el de quien pide); en el teléfono nuevo, el código a enseñar.
 * Lo usa la primera pantalla «Ya tengo cuenta» igual que Ajustes: escucha los eventos de fenix.js (no hace falta llamarlo).
 */
import { t } from './i18n.js';
import { fxPinOk, fxPinTrivial, fxPinAdivinable, fxPinCorto } from '../fenix/fenix_regla.js';
import { _showInfoToast } from './ui_bits.js';
import { fenixReqNotify } from '../fenix/fenix_notif.js';
import { fenixPreguntaGuardian, fenixPuerta } from './fenix_pregunta_ui.js';

function _fx() { return (typeof window !== 'undefined' && window.bleInterface && window.bleInterface.fenix) || null; }
export function fenixHora(ms) { return _hora(ms); }
function _hora(ms) { try { var d = new Date(ms); return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2) + ' (' + d.getDate() + '/' + (d.getMonth() + 1) + ')'; } catch (e) { return ''; } }
function _el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }

// El aviso común (nexo_theme.css .nx-ask): al final del body y por encima de todo (ESTANDAR §5.6)
// S #6 CI #3545: un aviso que la app saca SOLA (sin que el usuario toque nada) no va encima de lo que esté a la vista: espera a que no
// haya otra capa fija en pantalla (llamada, «Nuevo grupo», un menú…) y se pone por debajo de las pantallas (z 1000 < 2300…2147483647),
// así la llamada que entre después queda delante y se puede contestar. Reintenta cada 20 s; uno solo por id.
// CAMBIOS 14:05: (1) un solo timer por id, cancelado al mostrarse (si no, tras «Ahora no» el timer viejo lo volvía a sacar);
// (2) capas invisibles o sin toques (opacity 0, pointer-events none) no cuentan, y tras CALMA_TOPE intentos sale igual: va a
// z 1000, debajo de toda pantalla, así que nunca tapa la llamada; (3) el reintento usa los argumentos de la última llamada.
var CALMA_MS = 20000, CALMA_TOPE = 6, _calmaPend = {};
function _otraCapa() {
  var hs = document.body ? document.body.children : [];
  for (var i = 0; i < hs.length; i++) {
    var el = hs[i], st = el.style || {}, cs = null;
    try { cs = window.getComputedStyle ? window.getComputedStyle(el) : null; } catch (e) { cs = null; }
    var pos = st.position || (cs && cs.position);
    if (pos !== 'fixed' || el.hidden || st.display === 'none' || (cs && cs.display === 'none') || st.visibility === 'hidden') continue;
    if (String(st.opacity || (cs && cs.opacity) || '') === '0' || (st.pointerEvents || (cs && cs.pointerEvents)) === 'none') continue;
    if (cs && cs.visibility === 'hidden') continue;
    if (/translate[XY]?\(\s*-?100%/.test(String(st.transform || (cs && cs.transform) || ''))) continue;
    if (el.getAttribute && el.getAttribute('data-nx-calmo') === '1') continue;
    // solo capas de pantalla completa (una barra o un botón fijo no tapan nada); sin medidas (jsdom) cuenta como completa
    var r = el.getBoundingClientRect ? el.getBoundingClientRect() : null, W = window.innerWidth || 0, H = window.innerHeight || 0;
    if (r && r.width > 0 && W > 0 && (r.width < W * 0.9 || r.height < H * 0.9)) continue;
    return true;
  }
  return false;
}
function _askCalmo(id, title, text, buttons) {
  var p = _calmaPend[id] || (_calmaPend[id] = { t: null, n: 0 });
  p.args = [title, text, buttons];
  if (p.n < CALMA_TOPE && _otraCapa()) {
    if (p.t == null) p.t = setTimeout(function() { p.t = null; p.n++; _askCalmo.apply(null, [id].concat(p.args)); }, CALMA_MS);
    return null;
  }
  if (p.t != null) clearTimeout(p.t);
  delete _calmaPend[id];
  var box = _ask(id, title, text, buttons); box.style.zIndex = '1000'; box.setAttribute('data-nx-calmo', '1');
  return box;
}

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
  // dueño 20-12 (APROBACIONES 9e188b6): el PIN de Nexbeat recupera la cuenta junto con Google: que no sea el del teléfono
  if (!ph) { var dist = _el('div', 'nx-ask-text fenix-pin-distinto', t('fx3_pin_distinto', 'Usa un PIN distinto al de desbloqueo de tu teléfono.')); dist.style.fontSize = '13px'; inp.after(dist); }
  try { inp.focus(); } catch (e) {}
}

function _poner(fx, pin, o, done) {
  fenixPuerta('pin').then(function(si) { return si ? fx.setPin(pin, o) : null; }).then(function(ok) {
    if (ok === null) { if (done) done(false); return; } // SEG-M2: no contestó su pregunta (ya se le dijo)
    _showInfoToast(ok ? t('fx3_pin_ok', '🔑 PIN de Fénix puesto') : (fxPinOk(pin) && fxPinTrivial(pin) ? t('fx3_pin_weak', 'Elige un PIN más difícil de adivinar (no secuencias ni cifras repetidas)') : t('fx3_pin_bad', 'El PIN debe tener de 8 a 12 cifras')), 3000);
    if (done) done(ok);
  });
}
// Guardianes de la cuenta: los de la regla activa o, sin activar, los contactos que valen; 0 = no se sabe
function _guardianes(fx) {
  try { var st = fx.status(); return Math.max(0, Math.floor(Number(st && (st.active ? st.n : st.eligible)) || 0)); } catch (e) { return 0; }
}
// Ajustes → Fénix: poner o cambiar el PIN (solo cuenta con 1 contacto; se puede dejar puesto antes)
export function fenixPinSetup(done) {
  var fx = _fx();
  if (!fx) return;
  fenixPinAsk(t('fx3_pin_title', '🔑 PIN de Fénix'), t('fx3_pin_body', 'Con un solo contacto, para recuperar tu cuenta hará falta ese contacto en persona Y este PIN. Elige uno que recuerdes (8 a 12 cifras); Nexbeat no lo guarda.'), function(pin) {
    if (pin == null) return;
    if (fxPinOk(pin) && !fxPinTrivial(pin) && fxPinAdivinable(pin)) { // P-21: aviso visible; la persona decide
      _ask('nexo-fenix-pin-guess', t('fx3_pin_title', '🔑 PIN de Fénix'), t('fx3_pin_guess', 'Ese PIN parece una fecha o una combinación muy común: es fácil de adivinar. Te recomendamos cambiarlo, pero tú decides.'), [
        { label: t('fx3_pin_guess_change', 'Cambiar PIN'), primary: true, go: function() { fenixPinSetup(done); } },
        { label: t('fx3_pin_use', 'Usar de todos modos'), cls: 'fenix-pin-use', go: function() { _poner(fx, pin, { ok: true }, done); } },
      ]);
      return;
    }
    // s21-fx-pincorto (resto de S-12/P-21): con un solo guardián (o si aún no se sabe cuántos habrá) un PIN de menos de 10 cifras se
    // avisa y la persona decide; con 2 o más el PIN no es el único factor y no se avisa. Nada del PIN va al registro
    var cuantos = _guardianes(fx);
    if (cuantos < 2 && fxPinOk(pin) && !fxPinTrivial(pin) && fxPinCorto(pin)) {
      _ask('nexo-fenix-pin-short', t('fx3_pin_title', '🔑 PIN de Fénix'), cuantos === 1 ? t('fx3_pin_short', 'Con un solo contacto, un PIN de 10 cifras o más protege mucho mejor tu cuenta: si alguien consigue lo que guarda tu contacto, adivinarlo le costaría 100 veces más. Te recomendamos alargarlo, pero tú decides.') : t('fx3_pin_short_g', 'Un PIN de 10 cifras o más protege mucho mejor tu cuenta: a quien intente adivinarlo le costaría 100 veces más. Te recomendamos alargarlo, pero tú decides.'), [
        { label: t('fx3_pin_guess_change', 'Cambiar PIN'), primary: true, go: function() { fenixPinSetup(done); } },
        { label: t('fx3_pin_use', 'Usar de todos modos'), cls: 'fenix-pin-use', go: function() { _poner(fx, pin, null, done); } },
      ]);
      return;
    }
    _poner(fx, pin, null, done);
  });
}

// P-21 D (tarjeta APROBADA por el dueño 13-12): el PIN de Fénix es del formato anterior (PBKDF2) y la copia de Google se quitó (se
// probaría fuera de línea en horas). Se dice y se ofrece cambiarlo: con el PIN nuevo la copia vuelve sola (copia_cuenta.copiaSync).
// «Ahora no» = hasta mañana (copiaSync avisa como mucho 1 vez cada 24 h)
export function copiaPinViejoAviso(d) {
  var fin = (d && d.guardianes) ? t('fx3_pinviejo_g', 'Mientras, puedes recuperar tu cuenta con tus guardianes.')
    : t('fx3_pinviejo_sing', 'Mientras, si cambias de teléfono no podrás recuperar tu cuenta con el PIN.');
  return _askCalmo('nexo-copia-pinviejo', t('fx3_pinviejo_title', 'Cambia tu PIN de Fénix'),
    t('fx3_pinviejo_body', 'Tu PIN es de un formato anterior y ya no protege la copia de tu cuenta en Google, así que la hemos quitado de ahí. Pon un PIN nuevo (8 cifras o más) y la copia vuelve sola.') + ' ' + fin, [
      { label: t('fx3_pinviejo_cambiar', 'Cambiar PIN'), primary: true, go: function() { fenixPinSetup(function(ok) { if (ok) try { window.dispatchEvent(new CustomEvent('nexo:copia:cambio')); } catch (e) {} }); } },
      { label: t('fx3_pinviejo_luego', 'Ahora no') },
    ]);
}

// S #6 opción C (APR + CONF q1–q5): con guardianes que aún no tienen su parte y sin PIN, la copia de Google queda congelada: se pide el PIN
export function copiaKwPendAviso() {
  return _askCalmo('nexo-copia-kwpend', t('copia_kw_aviso_t', 'Crea tu PIN de Fénix'),
    t('copia_kw_aviso', 'Tu copia en Google está sin actualizar y con protección reducida hasta que crees tu PIN de Fénix o reúnas a tus guardianes.'), [
      { label: t('copia_kw_crear', 'Crear PIN'), primary: true, cls: 'copia-kw-crear', go: function() { fenixPinSetup(function(ok) { if (ok) try { window.dispatchEvent(new CustomEvent('nexo:copia:cambio')); } catch (e) {} }); } },
      { label: t('fx3_pinviejo_luego', 'Ahora no'), cls: 'copia-kw-luego' },
    ]);
}

// SEG-M2 (dueño 23-12): el botón dice el nombre de la persona; sin nombre guardado, «esta persona»
function _noFue(d) {
  var n = String(d.name || '').trim();
  if (!n || n.toLowerCase() === String(d.nx || '').toLowerCase()) return t('fx3_nofue_anon', 'No fue esta persona');
  var l = Array.from(n);
  return t('fx3_nofue', 'No fue {name}').replace('{name}', function() { return l.length > 20 ? l.slice(0, 19).join('') + '…' : n; });
}
function _cuando(d) { return d.rs > 0 ? t('fx3_cuando', 'Fue a las {h}.').replace('{h}', _hora(d.rs)) + ' ' : ''; }
function _onAviso(d) {
  var fx = _fx();
  if (!fx || !d || !d.rd) return;
  var until = _hora(d.until);
  if (d.self) {
    _ask('nexo-fenix-aviso', t('fx3_self_title', '🔥 Tu cuenta se recuperó en otro teléfono'),
      _cuando(d) + t('fx3_self_body', 'Si NO fuiste tú, toca «No fui yo» (te pedirá el desbloqueo): tus contactos dejarán de confiar en ese teléfono. Tienes hasta las {h}.').replace('{h}', until), [
        { label: t('fx3_self_yes', 'Fui yo') },
        { label: t('fx3_self_no', 'No fui yo'), primary: true, cls: 'fenix-nofue', go: function() { _veto(d.nx, d.rd); } },
      ]);
    return;
  }
  var name = d.name || d.nx;
  var btns = [{ label: t('fx3_ok_seen', 'Entendido') }];
  if (d.canVeto) btns.push({ label: _noFue(d), primary: true, cls: 'fenix-nofue', go: function() { _veto(d.nx, d.rd); } });
  _ask('nexo-fenix-aviso', t('fx3_aviso_title', '🔥 {name} recuperó su cuenta en otro teléfono').replace('{name}', name),
    _cuando(d) + (d.canVeto ? t('fx3_aviso_body_g', 'Ya la está usando. Eres uno de sus guardianes: si NO fue {name}, toca «{btn}» y Nexbeat dejará de confiar en ese teléfono. Puedes hacerlo hasta las {h} (también desde Ajustes → Fénix).')
      : t('fx3_aviso_body', 'Ya la está usando. Si crees que no fue {name}, avisa a sus contactos cercanos: sus guardianes pueden frenarlo hasta las {h}.')).replace('{btn}', function() { return _noFue(d); }).replace(/\{name\}/g, function() { return name; }).replace('{h}', until), btns);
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
    row.textContent = (a.self ? t('fx3_self_title', '🔥 Tu cuenta se recuperó en otro teléfono') : t('fx3_aviso_title', '🔥 {name} recuperó su cuenta en otro teléfono').replace('{name}', a.name)) + '. ' + _cuando(a);
    el.appendChild(row);
    if (a.canVeto) {
      var b = _el('button', 'nx-btn fenix-nofue', a.self ? t('fx3_self_no', 'No fui yo') : _noFue(a));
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


// ---------- S7a: peticiones de recuperación con código (guardián) ----------
// Antes salía UN aviso y ganaba la primera petición: ahora se ven todas, cada una con su código, y solo la que la persona confirma
// escribiendo su código recibe el trozo (fenix_rec.js). Sin código aún: «esperando» (un teléfono sin esta versión no lo manda nunca).
var _reqs = {}, _codes = {};
function _fmtSas(s) { s = String(s || ''); return s.slice(0, 3) + ' ' + s.slice(3); }
function _onRequest(d) {
  if (!d || !d.rid || !Array.isArray(d.choices)) return;
  if (d.done) delete _reqs[d.rid];
  else { var ant = _reqs[d.rid] || {}; _reqs[d.rid] = Object.assign({ pick: ant.pick || (d.choices.length === 1 ? d.choices[0] : null), val: ant.val, mal: ant.mal }, d); } // lo que está escribiendo no se pierde
  _renderReqs();
}
function _renderReqs() {
  var fx = _fx(), old = document.getElementById('nexo-fenix-ask'), ids = Object.keys(_reqs);
  var foco = document.activeElement, enR = foco && old && old.contains(foco) && foco.classList.contains('fenix-codigo') ? foco.closest('.fenix-req').getAttribute('data-rid') : null, cur = enR ? foco.selectionStart : null;
  if (old) old.remove();
  if (!fx || !ids.length) return;
  var box = _el('div', 'nx-ask'); box.id = 'nexo-fenix-ask'; box.style.zIndex = '2147483647'; box.style.overflowY = 'auto';
  ids.forEach(function(rid) {
    var d = _reqs[rid], c = d.pick;
    var card = _el('div', 'nx-fenix-card nx-ask-card fenix-req');
    card.setAttribute('data-rid', rid);
    card.appendChild(_el('div', 'nx-ask-title', t('prof_fenix_req_title', '🔥 Recuperar una cuenta') + (d.net ? ' · ' + t('fxq_net', 'POR INTERNET') : '')));
    var lab = function(x, i) { return x.name || t('fxq_person', 'Persona {n}').replace('{n}', i + 1); }; // S18 (s2): solo SU nombre guardado; sin él, etiqueta neutra (nunca texto de quien pide ni el id)
    // S18 c2 (revisora 06:40): con ≥2 cuentas guardadas, aunque ninguna tenga nombre, la tarjeta las distingue «Persona 1 / Persona 2» desde la espera; «Alguien…» solo con UNA sin nombre
    var ci = c ? Math.max(0, d.choices.findIndex(function(x) { return x.nx === c.nx; })) : -1;
    var varias = d.choices.length > 1;
    var nm = c ? (c.name || (varias ? lab(c, ci) : '')) : ((varias || d.choices.some(function(x) { return !!x.name; })) ? d.choices.map(lab).join(' / ') : '');
    card.appendChild(_el('div', 'nx-ask-text', nm ? t('fxq_req', 'Un teléfono nuevo pide recuperar la cuenta de {name}').replace('{name}', nm) : t('fxq_req_anon', 'Alguien pide recuperar una cuenta que guardas')));
    var row = _el('div', 'nx-ask-actions');
    var drop = function() { delete _reqs[rid]; _renderReqs(); };
    if (d.void) {
      card.appendChild(_el('div', 'nx-ask-text fenix-req-dup', t('fxq_dup', 'Hay dos peticiones con el mismo código: por seguridad no se envía nada')));
      var ok = _el('button', 'nx-btn', t('fx3_ok_seen', 'Entendido')); ok.onclick = drop; row.appendChild(ok);
    } else if (!d.code) {
      card.appendChild(_el('div', 'nx-ask-text', t('fxq_wait', 'Esperando su código… (si no aparece, el otro teléfono debe actualizar Nexbeat)')));
      var no0 = _el('button', 'fenix-no nx-btn', t('chat_reject', 'Rechazar')); no0.onclick = function() { drop(); fx.answerRecovery(rid, null); }; row.appendChild(no0);
    } else {
      card.appendChild(_el('div', 'nx-ask-text', d.net ? t('fxq_llama', 'No confíes en quien te llamó: llámale tú a su número de siempre. Escribe aquí el código que te diga.')
        : t('fxq_mira', 'Escribe el código que ves en la pantalla del teléfono nuevo. Si alguien te lo dicta por teléfono, no sigas.')));
      // Con varias cuentas guardadas (de cerca), primero de quién es: el código ata la petición, no la cuenta
      if (d.choices.length > 1) {
        var pick = _el('div', 'nx-ask-actions');
        d.choices.forEach(function(x, i) {
          var b = _el('button', 'nx-btn' + (c && c.nx === x.nx ? ' nx-btn-primary' : ''), t('prof_fenix_is', 'Es ') + lab(x, i));
          b.onclick = function() { d.pick = x; _renderReqs(); };
          pick.appendChild(b);
        });
        card.appendChild(pick);
      }
      var inp = _el('input', 'nx-input fenix-codigo');
      inp.type = 'text'; inp.setAttribute('inputmode', 'numeric'); inp.setAttribute('autocomplete', 'off'); inp.maxLength = 7;
      inp.placeholder = t('fxq_ph', '6 cifras'); inp.setAttribute('aria-label', inp.placeholder); inp.value = d.val || '';
      inp.style.cssText = 'width:100%;box-sizing:border-box;margin:0 0 12px;padding:10px;font-size:22px;letter-spacing:4px;text-align:center;';
      card.appendChild(inp);
      if (d.mal) card.appendChild(_el('div', 'nx-ask-text fenix-req-mal', t('fxq_mal', 'Ese código no es. Vuelve a mirarlo; a la tercera se cierra la petición.')));
      var no = _el('button', 'fenix-no nx-btn', t('chat_reject', 'Rechazar')); no.onclick = function() { drop(); fx.answerRecovery(rid, null); };
      var yes = _el('button', 'fenix-yes nx-btn nx-btn-primary', t('req_btn_confirm', 'Confirmar'));
      var listo = function() { yes.disabled = !d.pick || String(d.val || '').replace(/\D/g, '').length !== 6; };
      inp.oninput = function() { d.val = inp.value; listo(); };
      listo();
      yes.onclick = function() {
        if (yes.disabled) return;
        yes.disabled = true;
        fx.answerRecovery(rid, d.pick.nx, d.val).then(function(r) {
          if (r === 'pregunta') { drop(); fenixPreguntaGuardian(rid, d.pick.name || lab(d.pick, Math.max(0, d.choices.indexOf(d.pick)))); return; } // falta su respuesta
          if (r !== 'mal') { drop(); return; }
          if (_reqs[rid]) { _reqs[rid].val = ''; _reqs[rid].mal = true; _renderReqs(); }
        }).catch(function() { drop(); });
      };
      row.appendChild(no); row.appendChild(yes);
    }
    card.appendChild(row);
    box.appendChild(card);
  });
  document.body.appendChild(box);
  // otra petición que llega no le cierra el teclado a quien está escribiendo
  if (enR) box.querySelectorAll('.fenix-req').forEach(function(x) { var i = x.getAttribute('data-rid') === enR && x.querySelector('.fenix-codigo'); if (i) try { i.focus(); i.setSelectionRange(cur, cur); } catch (e) {} });
}

// Teléfono nuevo: el código que enseña (o dicta) a cada guardián
function _onCode(d) {
  if (!d) return;
  if (d.state === 'cancelled') { _codes = {}; var b = document.getElementById('nexo-fenix-sas'); if (b) b.remove(); return; }
  if (d.state !== 'code' || !d.sas || !d.g) return;
  _codes[d.g + (d.gnet ? ':n' : '')] = d;
  var txt = Object.keys(_codes).map(function(k) {
    var x = _codes[k];
    return t('fxq_mine', 'Enséñale a {g} este código: {code} (o díctaselo si es por internet)').replace('{g}', String(x.g).toUpperCase()).replace('{code}', _fmtSas(x.sas));
  }).join('\n');
  var box = _ask('nexo-fenix-sas', t('prof_fenix_req_title', '🔥 Recuperar una cuenta'), txt, [{ label: t('fx3_ok_seen', 'Entendido') }]);
  var tx = box.querySelector('.nx-ask-text'); if (tx) tx.style.whiteSpace = 'pre-line';
}

if (typeof window !== 'undefined' && !window.__nexoFx3Ui) {
  window.__nexoFx3Ui = true;
  window.addEventListener('nexo:fenix:aviso', function(e) { _onAviso(e && e.detail); });
  window.addEventListener('nexo:fenix:vetoed', function(e) { _onVetoed(e && e.detail); });
  window.addEventListener('nexo:fenix:recovery', function(e) { _onRecovery(e && e.detail); _onCode(e && e.detail); });
  window.addEventListener('nexo:fenix:abrir', function() { _renderReqs(); }); // #41: tocar el aviso del sistema trae la tarjeta al frente
  window.addEventListener('nexo:fenix:request', function(e) {
    _onRequest(e && e.detail);
    // #41: con la app en segundo plano el guardián no ve la tarjeta: aviso del sistema (sin secretos, una vez por petición)
    var pl = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE;
    var hid = typeof document !== 'undefined' && document.visibilityState === 'hidden';
    fenixReqNotify(e && e.detail, pl, hid, t('fenix_req_notif', '🔐 Alguien pide recuperar una cuenta que proteges: abre Nexbeat y compara el código'));
  });
  window.addEventListener('nexo:copia:pinviejo', function(e) { copiaPinViejoAviso(e && e.detail); });
  window.addEventListener('nexo:copia:kwpend', function() { copiaKwPendAviso(); });
}
