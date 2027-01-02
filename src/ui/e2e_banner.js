/**
 * NEXO — Aviso de cifrado del chat (sacado de main.js en la ronda 2752, sin cambios): estado del cifrado (poscuántico,
 * número de seguridad, clave cambiada) y verificación con QR.
 */
import { nombreO } from './i18n.js'; // F-222
import { isGroupId } from './groups.js';
import { _getCurrentContactId, _normId } from './chat_format.js';
import { _showInfoToast } from './ui_bits.js';
import { safetyQrPayload, checkSafetyQr, showSafetyQr, openQrScanner } from './qr_verify.js';
import { ratchetSafetyNumber, ratchetSessionPq } from '../vault/e2e_ratchet.js';
import { vaultLoadContacts } from '../vault/vault_manager.js';
import { t } from './i18n.js'; import { esNotas } from './notas.js';
import { _netHeld, _netRejected, _getBLEContacts, _saveBLEContacts, _vaultLoadMessages } from './ble_helpers.js';
import { cuentaVieja, cuentaViejaYa } from './cuenta_vieja.js'; // F-79
import { sinPruebaCerca, sinComprobar, yaHablaron } from './near_proof.js'; // S9
import { e1SendRetired, e1SendCutoffMs } from '../vault/e2e_proto.js';


// S-7: «Aceptar y enviar» / «Rechazar» para la 1.ª clave de un contacto que llegó por internet
function _filaEspera(bi, nx, rechazada) {
  var fila = document.createElement('div');
  fila.style.cssText = 'display:flex;gap:8px;justify-content:center;margin-top:8px;';
  var boton = function(texto, cls, css, fn) {
    var x = document.createElement('button');
    x.className = cls;
    x.textContent = texto;
    x.style.cssText = 'padding:7px 12px;border-radius:14px;font-size:12px;cursor:pointer;color:#fff;' + css;
    x.onclick = function(ev) { ev.stopPropagation(); fn(nx); _renderE2EBanner(); };
    fila.appendChild(x);
  };
  boton(t('chat_accept_net_key', 'Aceptar y enviar'), 'e2e-accept', 'background:var(--nx-grad);border:none;box-shadow:0 3px 10px rgba(0,200,255,0.35);', function(n) { bi.acceptNetKey(n); });
  if (!rechazada) boton(t('chat_reject', 'Rechazar'), 'e2e-reject', 'background:var(--nx-surface-2);border:1px solid var(--nx-line);', function(n) { bi.rejectNetKey(n); });
  return fila;
}

// S-7: en un grupo, cada miembro cuya clave espera (sin esto lo suyo se quedaba ⏳ sin decir por qué ni dónde aceptarla)
function _esperanGrupo(b, gid) {
  var bi = window.bleInterface, g = bi && bi.groups && typeof bi.groups.get === 'function' ? bi.groups.get(gid) : null;
  if (!g || !Array.isArray(g.members) || typeof bi.acceptNetKey !== 'function') return;
  var cs = vaultLoadContacts() || [];
  g.members.forEach(function(m) {
    var nx = _normId(m), c = cs.find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; });
    if ((!_netHeld(c) || c.pendingKey) && !_netRejected(c)) return;
    var d = document.createElement('div');
    d.style.cssText = 'margin-top:10px;';
    d.textContent = t('chat_e2e_net_1', '⚠️ La clave de ') + nombreO(c.name) + t('chat_e2e_net_2', ' llegó por internet, SIN verificar (su Nexbeat ID la respalda solo en parte). Toca y comparen el número de seguridad en persona para confirmar que es de verdad quien dice ser.');
    d.appendChild(_filaEspera(bi, nx, _netRejected(c)));
    b.appendChild(d);
  });
}

// Dueño 2-01: pasado un día y con mensajes de los dos, el aviso de «sin comprobar en persona» se quita solo (near_proof.js)
function _miraHablado(cid) {
  Promise.resolve(_vaultLoadMessages(cid)).then(function(ms) {
    var cs = _getBLEContacts(), c = cs.find(function(x) { return _normId(x.nexoId || x.deviceUUID) === cid; });
    if (!yaHablaron(c, ms, Date.now())) return;
    c.habladoPk = c.publicKey; _saveBLEContacts(cs); if (_normId(_getCurrentContactId()) === cid) _renderE2EBanner();
  }).catch(function() {});
}

// v9.9.36: aviso de cifrado al principio del chat (pulsar: huellas para comparar en persona)
export function _renderE2EBanner() {
  var mc = document.getElementById('messages-container');
  var cid = _normId(_getCurrentContactId());
  if (!mc || !cid) return;
  var c = (vaultLoadContacts() || []).find(function(x) { return _normId(x.nexoId || x.deviceUUID) === cid; }) || {};
  var name = nombreO(c.name);
  var b = document.getElementById('e2e-banner');
  if (!b) {
    b = document.createElement('div');
    b.id = 'e2e-banner';
    mc.insertBefore(b, mc.firstChild);
  }
  b.innerHTML = '';
  if (esNotas(cid)) { // D-2
    b.style.cssText = 'margin:8px auto 12px;max-width:300px;padding:8px 12px;border-radius:10px;font-size:12px;text-align:center;';
    b.onclick = null; b.removeAttribute('role'); b.classList.remove('e2e-warn');
    b.textContent = t('notas_d', 'Guarda aquí ideas, listas, fotos o archivos. No se mandan a nadie.');
    return;
  }
  // Ronda 2763: en un grupo no hay "clave del contacto" (cada mensaje va cifrado para cada persona); antes decía
  // "Esperando la clave de cifrado de GR…"
  if (isGroupId(cid)) {
    b.style.cssText = 'margin:8px auto 12px;max-width:300px;padding:8px 12px;border-radius:10px;font-size:12px;text-align:center;white-space:pre-line;';
    b.onclick = null; b.removeAttribute('role');
    b.classList.remove('e2e-warn');
    b.textContent = t('chat_e2e_group', '🔒 Mensajes del grupo cifrados de extremo a extremo: cada mensaje va cifrado para cada persona del grupo.');
    _esperanGrupo(b, cid);
    return;
  }
  // 3148 (Fénix Entorno, oculto): cuenta recuperada sin verificar, veto del teléfono de siempre o las dos llaves hablando → rojo
  var feRed = !!(c.feConflict || c.feWarn || (c.recoveredAt && c.verified !== c.publicKey));
  b.style.cssText = 'margin:8px auto 12px;max-width:300px;padding:8px 12px;border-radius:10px;font-size:12px;text-align:center;cursor:pointer;white-space:pre-line;' +
    (c.pendingKey || feRed || (c.mergeUnverified && c.verified !== c.publicKey) ? 'background:rgba(255,59,48,0.15);color:#ff8a80;' : 'background:rgba(255,200,0,0.12);color:#ffd76a;');
  // 3140: el tema iguala la tarjeta a la paleta NEXO; con e2e-warn el aviso de clave cambiada / chat unido sigue en rojo
  b.classList.toggle('e2e-warn', !!(c.pendingKey || feRed || (c.mergeUnverified && c.verified !== c.publicKey)));
  b.setAttribute('role', 'button'); // 3181: se toca (verificar): la misma respuesta al dedo que cualquier botón (press.js)
  var bi = window.bleInterface;
  var miId = bi && bi.localNexoId, vieja = c.publicKey ? false : cuentaViejaYa(miId);
  if (vieja === null && miId) cuentaVieja(miId).then(function(v) { if (v && _normId(_getCurrentContactId()) === cid) _renderE2EBanner(); });
  if (sinPruebaCerca(c) && yaHablaron(c, [{ _own: true }, {}], Date.now())) _miraHablado(cid);
  var txt;
  if (c.pendingKey) {
    // v9.9.40 (seguridad): clave nueva sin aceptar: puede ser un reinstalación o un impostor
    var held = (bi && typeof bi.heldCount === 'function') ? bi.heldCount(cid) : 0;
    txt = t('chat_e2e_key_changed_1', '⚠️ La clave de seguridad de ') + name + t('chat_e2e_key_changed_2', ' cambió (') + new Date(c.keyChangedAt || Date.now()).toLocaleString() + ').' +
      (held ? ' ' + held + (held === 1 ? t('chat_e2e_held_sing', ' mensaje retenido.') : t('chat_e2e_held_plur', ' mensajes retenidos.')) : '') +
      t('chat_e2e_until_accept', ' Hasta que la aceptes no se muestran sus mensajes nuevos; lo que escribas se le sigue enviando con la clave de siempre (si de verdad reinstaló, al aceptarla se le reenvía).') +
      t('chat_e2e_impostor', ' Si no reinstaló Nexbeat, puede ser un impostor: comparad las huellas en persona.');
  } else if (c.feConflict) txt = t('chat_fe_conflict', '⚠️ El teléfono anterior de {name} sigue hablando después de recuperar su cuenta en otro: uno de los dos puede ser un impostor. Comparen el número de seguridad en persona antes de mandar nada importante.').replace('{name}', name);
  else if (c.feWarn && !(c.fe && c.fe.st === 'vetoed')) txt = t('chat_fe_disputed', '⚠️ El teléfono de siempre de {name} dijo «no soy yo», pero la recuperación traía una prueba más fuerte. Comparen el número de seguridad en persona.').replace('{name}', name);
  else if (c.feWarn) txt = t('chat_fe_vetoed', '⚠️ Alguien intentó recuperar la cuenta de {name} en otro teléfono y su teléfono de siempre dijo «no soy yo». Se mantiene la clave de siempre.').replace('{name}', name);
  else if (c.recoveredAt && c.verified !== c.publicKey) txt = t('chat_fe_recovered', '⚠️ {name} recuperó su cuenta en un teléfono nuevo (lo confirmaron sus guardianes) y NO está verificado. Toca y comparen el número de seguridad en persona.').replace('{name}', name);
  else if (c.mergeUnverified && c.verified !== c.publicKey) txt = t('chat_e2e_merged', '⚠️ Este chat se unió con el de {name} anterior (otro Nexbeat ID) y NO está verificado: un impostor puede usar el mismo nombre. Toca y comparen el número de seguridad en persona.').replace('{name}', name); // 3135
  else if (_netHeld(c) || _netRejected(c)) txt = t('chat_e2e_net_1', '⚠️ La clave de ') + name + t('chat_e2e_net_2', ' llegó por internet, SIN verificar (su Nexbeat ID la respalda solo en parte). Toca y comparen el número de seguridad en persona para confirmar que es de verdad quien dice ser.'); // S-7: antes que «usa una versión vieja»: esta clave llega sin su paquete
  // SEG-4: sigue en el protocolo 1 (su app es vieja o aún no me dio su paquete del 2): que actualice Nexbeat antes del corte
  else if (c.publicKey && c.proto !== 2) txt = (e1SendRetired() ? t('chat_e2e_proto1_off', '⚠️ {name} usa una versión vieja de Nexbeat. Desde el {fecha} su cifrado anterior ya no se acepta: lo que le escribas espera hasta que actualice Nexbeat.') : t('chat_e2e_proto1', '⚠️ {name} usa una versión vieja de Nexbeat con un cifrado anterior. Pídele que actualice Nexbeat: desde el {fecha} no podrán escribirse hasta que lo haga.')).replace('{name}', name).replace('{fecha}', new Date(e1SendCutoffMs()).toLocaleDateString()); // 3248 (A): la fecha en que se dejó de cifrar con el 1
  else if (c.publicKey && c.verified === c.publicKey) txt = t('chat_e2e_verified', '🔒✔ Cifrado de extremo a extremo. Verificaste el número de seguridad de ') + name + '.';
  else if (c.publicKey && c.pkHearsay && c.kv === 'net') txt = t('chat_e2e_net_1', '⚠️ La clave de ') + name + t('chat_e2e_net_2', ' llegó por internet, SIN verificar (su Nexbeat ID la respalda solo en parte). Toca y comparen el número de seguridad en persona para confirmar que es de verdad quien dice ser.');
  else if (c.publicKey && c.pkHearsay) txt = t('chat_e2e_hearsay_1', '⚠️ La clave de ') + name + t('chat_e2e_hearsay_2', ' llegó en una tarjeta compartida o por un grupo, SIN verificar. Toca y comparen el número de seguridad en persona para confirmar que es de verdad quien dice ser (se confirma sola cuando conecten directo).');
  // 3247: la clave llegó en un kx SIN firma (pkNoSig): no se pudo atar a su Nexbeat ID; se pide verificar en persona (tocando el aviso)
  else if (c.publicKey && c.pkNoSig) txt = t('chat_e2e_nosig', '⚠️ No se pudo comprobar la llave de este contacto. Toca este aviso y verifíquenla en persona antes de contarle algo delicado.');
  else if (sinPruebaCerca(c)) txt = t('chat_e2e_nonear', '🔒 Solo {name} y tú pueden leer estos mensajes. Cuando se vean, se comprueba solo.').replace('{name}', name); // S9; el texto, dueño 2-01
  else if (c.publicKey && c.keyAcceptedAt) txt = t('chat_e2e_accepted', '🔒 Cifrado de extremo a extremo. Aceptaste una clave nueva de ') + name + ' (' + new Date(c.keyAcceptedAt).toLocaleString() + t('chat_e2e_accepted_tail', '). Toca para verificar.');
  // DOC2 #10 (29-11): sin palabras técnicas en lo que ve un usuario nuevo («clave de cifrado», «poscuántica»): lo técnico, al tocar
  else if (c.publicKey) txt = t('chat_e2e_encrypted2', '🔒 Solo {name} y tú pueden leer estos mensajes. Toca para verificar.').replace('{name}', name);
  // F-79: con una cuenta vieja su clave no llega por internet (el otro no puede comprobar quién soy): solo de cerca
  else if (vieja === true) txt = t('vieja_chat', '⏳ Aún no se puede conectar con {name}. Acércate a esa persona y abran «Agregar» en los dos teléfonos: lo que escribas espera y saldrá protegido.').replace('{name}', name);
  else txt = t('chat_e2e_waiting2', '⏳ Conectando con {name}… tus mensajes saldrán protegidos en cuanto conecte.').replace('{name}', name);
  // v9.9.49: sesión empezada con el acuerdo poscuántico (ML-KEM): protegida también ante ordenadores cuánticos
  var _pq = !!(c.publicKey && !c.pendingKey && ratchetSessionPq(cid, c.publicKey)); // DOC2 #10: se dice al tocar (con el número de seguridad), no en el aviso
  var te = document.createElement('div');
  te.className = 'e2e-text';
  te.textContent = txt;
  b.appendChild(te);
  var fp = document.createElement('div');
  fp.className = 'e2e-fp';
  fp.style.cssText = 'margin-top:6px;font-family:monospace;';
  b.appendChild(fp);
  // v9.9.41: número de seguridad de 60 cifras (como Signal): el mismo en los dos teléfonos; comparadlo en persona
  var me = _normId(window.bleInterface && window.bleInterface.localNexoId);
  var showFp = function() {
    if (fp.dataset.shown) return;
    fp.dataset.shown = '1';
    fp.textContent = t('chat_calculating', 'Calculando…');
    Promise.all([c.publicKey ? ratchetSafetyNumber(me, cid, c.publicKey) : Promise.resolve(''), c.pendingKey ? ratchetSafetyNumber(me, cid, c.pendingKey) : Promise.resolve('')]).then(function(n) {
      var fmt = function(x) { var g = x.split(' '); return g.slice(0, 4).join(' ') + '\n' + g.slice(4, 8).join(' ') + '\n' + g.slice(8).join(' '); };
      fp.textContent = c.pendingKey
        ? t('chat_safety_prev', 'Número de seguridad con la clave anterior:\n') + (n[0] ? fmt(n[0]) : '—') + t('chat_safety_new', '\nCon la clave NUEVA:\n') + fmt(n[1])
        : (n[0] ? t('chat_safety_same', 'Número de seguridad (debe ser idéntico en el teléfono de ') + name + '):\n' + fmt(n[0]) : t('chat_safety_nokey', 'Sin clave aún')) + (sinComprobar(c) ? '\n' + t('chat_sin_ver', 'Todavía no se comprueba en persona.') : '') + (_pq ? '\n' + t('chat_e2e_pq', ' Protección poscuántica activa.').trim() : '');
      if (!c.pendingKey && c.publicKey && bi && typeof bi.setContactVerified === 'function') {
        var on = c.verified === c.publicKey;
        var vb = document.createElement('button');
        vb.className = 'e2e-verify';
        vb.textContent = on ? t('chat_unverify', 'Quitar verificado') : t('chat_mark_verified', 'Marcar como verificado');
        // 3140: la acción principal con el degradado NEXO y su sombra (antes celeste liso); «Quitar verificado», neutro
        vb.style.cssText = 'display:block;margin:8px auto 0;padding:7px 14px;border-radius:14px;font-size:12px;cursor:pointer;color:#fff;' +
          (on ? 'background:var(--nx-surface-2);border:1px solid var(--nx-line);' : 'background:var(--nx-grad);border:none;box-shadow:0 3px 10px rgba(0,200,255,0.35);');
        vb.onclick = function(ev) { ev.stopPropagation(); bi.setContactVerified(cid, !on); };
        fp.appendChild(vb);
        // v9.9.49: o por QR (como Signal): uno lo muestra y el otro lo escanea desde este mismo chat
        var qrow = document.createElement('div');
        qrow.style.cssText = 'display:flex;gap:8px;justify-content:center;margin-top:8px;';
        var qb = function(label, cls, fn) {
          var x = document.createElement('button');
          x.className = cls;
          x.textContent = label;
          x.style.cssText = 'padding:7px 12px;border-radius:14px;border:1px solid var(--nx-line);font-size:12px;cursor:pointer;background:var(--nx-surface-2);color:#fff;'; // 3140: botón redondeado neutro
          x.onclick = function(ev) { ev.stopPropagation(); fn(); };
          qrow.appendChild(x);
        };
        qb(t('chat_show_qr', 'Mostrar mi QR'), 'e2e-qr-show', function() {
          showSafetyQr(safetyQrPayload(me, cid, n[0]), t('chat_qr_show_1', 'Que ') + name + t('chat_qr_show_2', ' lo escanee desde su chat contigo\n(Escanear su QR)'));
        });
        qb(t('chat_scan_qr', 'Escanear su QR'), 'e2e-qr-scan', function() { openQrScanner(function(text) { _onSafetyQr(cid, name, text); }, t('chat_qr_scan_hint', 'Apunta al QR que muestra ') + name); });
        fp.appendChild(qrow);
      }
    }).catch(function() { fp.textContent = ''; delete fp.dataset.shown; });
  };
  b.onclick = showFp;
  // S-7: su 1.ª clave llegó por internet y lo pendiente espera: «Aceptar y enviar» (sigue sin verificar) o tocar y comparar el número
  if ((!c.pendingKey && _netHeld(c) || _netRejected(c)) && bi && typeof bi.acceptNetKey === 'function') {
    b.appendChild(_filaEspera(bi, cid, _netRejected(c)));
  }
  if (c.pendingKey) {
    showFp();
    var row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:8px;justify-content:center;margin-top:8px;';
    var mk = function(label, cls, fn) {
      var btn = document.createElement('button');
      btn.className = cls;
      btn.textContent = label;
      btn.style.cssText = 'padding:7px 12px;border-radius:14px;font-size:12px;cursor:pointer;color:#fff;' + (cls === 'e2e-accept' ? 'background:var(--nx-grad);border:none;box-shadow:0 3px 10px rgba(0,200,255,0.35);' : 'background:var(--nx-surface-2);border:1px solid var(--nx-line);'); // 3140
      btn.onclick = function(ev) { ev.stopPropagation(); fn(); };
      return btn;
    };
    row.appendChild(mk(t('chat_accept_key', 'Aceptar clave nueva'), 'e2e-accept', function() { if (bi && bi.acceptContactKey) bi.acceptContactKey(cid); }));
    row.appendChild(mk(t('chat_reject', 'Rechazar'), 'e2e-reject', function() { if (bi && bi.rejectContactKey) bi.rejectContactKey(cid); }));
    b.appendChild(row);
  }
}

// Lo escaneado se compara con el número que calcula ESTE teléfono ahora (con la clave guardada en este momento)
export function _onSafetyQr(cid, name, text) {
  var bi = window.bleInterface;
  var me = _normId(bi && bi.localNexoId);
  var c = (vaultLoadContacts() || []).find(function(x) { return _normId(x.nexoId || x.deviceUUID) === cid; });
  if (!c || !c.publicKey || c.pendingKey) { _showInfoToast(t('chat_first_accept_reject', 'Primero acepta o rechaza la clave nueva de ') + name, 3500); return; }
  ratchetSafetyNumber(me, cid, c.publicKey).then(function(num) {
    var r = checkSafetyQr(text, me, cid, num);
    console.log('[E2E] QR del número de seguridad de ' + cid + ': ' + r);
    if (r === 'ok') {
      if (bi && typeof bi.setContactVerified === 'function') bi.setContactVerified(cid, true);
      _showInfoToast(t('chat_safety_ok_1', '✔ Número de seguridad verificado: ') + name + t('chat_safety_ok_2', ' es quien dice ser'), 3500);
    } else if (r === 'mismatch') {
      _showInfoToast(t('chat_safety_mismatch_1', '⚠️ El número NO coincide: la clave de ') + name + t('chat_safety_mismatch_2', ' no es la que tienes guardada. Puede haber un impostor: no lo marques como verificado.'), 7000);
    } else if (r === 'other') _showInfoToast(t('chat_safety_other', 'Ese QR es de otro contacto, no de ') + name, 3500);
    else if (r === 'notme') _showInfoToast(t('chat_safety_notme_1', 'Ese QR es para otra persona: pide a ') + name + t('chat_safety_notme_2', ' que lo abra en su chat contigo'), 4000);
    else _showInfoToast(t('chat_safety_notqr', 'No es un QR de número de seguridad de Nexbeat'), 3000);
  }).catch(function() { _showInfoToast(t('chat_safety_calc_fail', 'No se pudo calcular el número de seguridad'), 3000); });
}
