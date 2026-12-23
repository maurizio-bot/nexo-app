/**
 * Nexbeat — «Crear cuenta» / «Ya tengo cuenta» y la COPIA DE LA CUENTA (Fénix fase 3 puntos 1, 2, 3 y 6; dueño 05-12: «seguro, pero tan
 * rápido e intuitivo como la primera instalación»; docs/FENIX.md §Fase 3).
 *  - En la portada (primeros.js): «Crear cuenta» (el botón de siempre) y «Ya tengo cuenta». «Ya tengo cuenta» busca sola y usa lo
 *    primero que encuentra, sin menús: lo de Google Block Store si trae la cuenta (sin preguntar nada; se mira en silencio al abrir la
 *    portada), si no la copia del teléfono (selector de Android de un toque → contraseña → cuenta en segundos) y, si no hay copia,
 *    Fénix (se lo pide a los contactos cerca al arrancar). La cuenta se escribe ANTES de arrancar la app: arranca ya como el usuario.
 *  - Punto 6: con restos de otra cuenta (Google Block Store de este teléfono), «Crear cuenta» pregunta antes.
 *  - La copia con contraseña en el teléfono: interruptor «Copia en este teléfono» en Ajustes → Copia de seguridad, APAGADO por defecto.
 *    Dueño 07-12: ya no se ofrece sola (antes, con el primer contacto y otra vez a los 7 días). Al encenderlo se pide la contraseña y la
 *    copia se crea sola en Documentos/Nexbeat; al apagarlo deja de actualizarse y se borra el archivo (si no se puede, se dice). El aviso
 *    «ya no se actualiza» solo con el interruptor encendido.
 *  - Seguridad 07-12 (B): si lo de Google va con candado (la cuenta tiene PIN de Fénix o guardianes), «Ya tengo cuenta» pide el PIN de
 *    Fénix o que un contacto confirme en persona (Fénix, tras arrancar) antes de abrir nada. Sin PIN ni guardianes, como antes, y en
 *    Ajustes se dice que lo de Google se abre sin preguntar.
 * Prueba: tests/sim/copiacuenta.js; candado: tests/sim/copiacandado.js.
 */
import { t } from './i18n.js';
import { btOffAviso } from './bt_aviso.js'; // s21: «Recuperar cuenta» con el Bluetooth apagado
import { kwsDeDueno } from '../fenix/copia_kw.js'; // S #6
import { fenixPuerta } from './fenix_pregunta_ui.js'; // SEG-M2 parte 3
import { fenixPinEsperaTexto, fenixPinSetup } from './fenix_aviso_ui.js'; // 07-12: a qué hora se puede volver a probar el PIN
import { copiaNativa, copiaEstado, copiaCrear, copiaApagar, copiaSync, bsMirar, olvidarRestos, restaurarDesdeBS, elegirCopia, restaurarDesdeArchivo, bsAbrirConCandado } from '../fenix/copia_cuenta.js';

var K_FENIX = 'nexbeat_fenix_al_abrir', K_BS = 'nexbeat_bs_candado', PASS_MIN = 8;
function _get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function _set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
function _del(k) { try { localStorage.removeItem(k); } catch (e) {} }
function _el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
function _rm(el) { if (el && el.parentNode) el.parentNode.removeChild(el); }

function _styles() {
  if (document.getElementById('nx-ci-styles')) return;
  var s = document.createElement('style'); s.id = 'nx-ci-styles';
  s.textContent = [
    '.nx-ci-ov{position:fixed;inset:0;z-index:2147483647;background:#000;color:#fff;display:flex;align-items:center;justify-content:center;padding:24px 18px calc(24px + env(safe-area-inset-bottom,0px));box-sizing:border-box;}',
    '.nx-ci-ov.dim{background:rgba(0,0,0,.72);}',
    '.nx-ci-box{width:100%;max-width:380px;text-align:center;}',
    '.nx-ci-ov.dim .nx-ci-box{background:var(--nx-sheet,#141526);border:1px solid var(--nx-line,#2a2b40);border-radius:18px;padding:18px;}',
    '.nx-ci-t{font-size:22px;font-weight:800;margin:0 0 8px;}',
    '.nx-ci-s{font-size:14.5px;line-height:1.5;color:rgba(255,255,255,.75);margin:0 0 16px;}',
    '.nx-ci-m{font-size:13.5px;line-height:1.45;color:#ff8a8a;min-height:18px;margin:0 0 10px;}',
    '.nx-ci-in{display:block;width:100%;box-sizing:border-box;padding:13px 14px;margin:0 0 10px;border-radius:14px;border:1px solid #3a3b55;background:#0d0e1a;color:#fff;font-size:16px;font-family:inherit;}',
    '.nx-ci-btn{display:block;width:100%;padding:15px;border:none;border-radius:16px;font-size:17px;font-weight:700;color:#fff;cursor:pointer;background:linear-gradient(135deg,#00c8ff,#a855f7);font-family:inherit;}',
    '.nx-ci-ghost{display:block;width:100%;margin-top:10px;padding:11px;border:none;background:transparent;color:rgba(255,255,255,.7);font-size:14px;cursor:pointer;font-family:inherit;}',
    '.nx-ci-card{position:fixed;left:12px;right:12px;bottom:calc(14px + env(safe-area-inset-bottom,0px));z-index:2147483646;background:var(--nx-sheet,#141526);border:1px solid var(--nx-line,#2a2b40);border-radius:18px;padding:16px;color:#fff;box-shadow:0 10px 40px rgba(0,0,0,.5);max-width:440px;margin:0 auto;}',
    '.nx-ci-card .nx-ci-t{font-size:16px;margin:0 0 4px;}.nx-ci-card .nx-ci-s{font-size:13.5px;margin:0 0 12px;}'
  ].join('\n');
  document.head.appendChild(s);
}
/** Pantalla completa (o atenuada) al frente: al final de <body>, z-index máximo. */
function _pantalla(id, dim) {
  _styles(); _rm(document.getElementById(id));
  var ov = _el('div', 'nx-ci-ov' + (dim ? ' dim' : '')); ov.id = id; ov.setAttribute('role', 'dialog');
  var box = _el('div', 'nx-ci-box'); ov.appendChild(box);
  document.body.appendChild(ov);
  return { ov: ov, box: box };
}
function _btn(id, cls, txt) { var b = _el('button', cls, txt); b.id = id; b.type = 'button'; return b; }

// ── PORTADA: «Crear cuenta» / «Ya tengo cuenta» ───────────────────────────────────────────────────────────────────────────────
/**
 * Añade «Ya tengo cuenta» a la portada y pone la pregunta de los restos delante de «Crear cuenta».
 * fin(modo): 'nueva' (sigue como siempre), 'recuperada' (la cuenta ya está escrita: arranca como el usuario) o 'fenix'.
 */
export function cuentaPortada(box, go, fin) {
  var nat = copiaNativa();
  if (!nat.abrir && !nat.bs) { go.onclick = function() { fin('nueva'); }; return; } // Kotlin anterior: como antes
  var mira = bsMirar().catch(function() { return { disponible: false, info: null }; }); // en silencio, al abrir la portada
  go.onclick = function() {
    mira.then(function(bs) {
      if (!(bs && bs.info)) { fin('nueva'); return; }
      // Punto 6: restos de otra cuenta en este teléfono
      var p = _pantalla('nx-restos', true);
      p.box.appendChild(_el('div', 'nx-ci-t', t('ci_restos_t', '¿Crear una cuenta nueva?')));
      p.box.appendChild(_el('div', 'nx-ci-s', t('ci_restos_s', 'Había una cuenta en este teléfono; ya no se podrá recuperar desde aquí. ¿Seguir?')));
      var si = _btn('nx-restos-ok', 'nx-ci-btn', t('ci_restos_si', 'Seguir y crear una cuenta nueva'));
      var tengo = _btn('nx-restos-tengo', 'nx-ci-ghost', t('ci_restos_es_mia', 'Es mía: recuperarla'));
      var no = _btn('nx-restos-no', 'nx-ci-ghost', t('ci_volver', 'Volver'));
      p.box.append(si, tengo, no);
      si.onclick = function() { _rm(p.ov); console.log('[COPIA] Crear cuenta: se reemplazan los restos de otra cuenta (' + bs.info.nx + ')'); olvidarRestos().then(function() { fin('nueva'); }); };
      tengo.onclick = function() { _rm(p.ov); yaTengoCuenta(mira, fin); };
      no.onclick = function() { _rm(p.ov); };
    });
  };
  var b = _btn('nx-portada-tengo', 'nx-pri-ghost', t('ci_tengo', 'Ya tengo cuenta'));
  b.onclick = function() { yaTengoCuenta(mira, fin); };
  box.appendChild(b);
}

function _listo(p, n, fin) {
  p.box.textContent = '';
  p.box.appendChild(_el('div', 'nx-ci-t', t('ci_lista_t', '✅ Tu cuenta ya está aquí')));
  p.box.appendChild(_el('div', 'nx-ci-s', t('ci_lista_s', 'Con {n} contacto(s). Tus contactos verán que volviste.').replace('{n}', n)));
  console.log('[COPIA] Cuenta recuperada (' + n + ' contactos): reinicio como el usuario');
  setTimeout(function() { fin('recuperada'); }, 800);
}

/** «Ya tengo cuenta»: Google → copia del teléfono → Fénix, sin menús. */
export function yaTengoCuenta(mira, fin) {
  var p = _pantalla('nx-tengo');
  p.box.appendChild(_el('div', 'nx-ci-t', t('ci_buscando', 'Buscando tu cuenta…')));
  Promise.resolve(mira).then(function(bs) {
    var info = bs && bs.info;
    if (info && info.candado) { console.log('[COPIA] Ya tengo cuenta: la cuenta está en Google con candado (PIN de Fénix o un guardián)'); return _candadoPant(p, info, fin, null); }
    if (info && info.acc) {
      console.log('[COPIA] Ya tengo cuenta: la cuenta estaba en Google Block Store');
      return restaurarDesdeBS(info).then(function(n) { _listo(p, n, fin); });
    }
    return _elegir(p, info, fin);
  }).catch(function(e) { console.warn('[COPIA] Ya tengo cuenta: ' + (e && e.message)); _fenix(p, fin); });
}

function _elegir(p, info, fin) {
  p.box.textContent = '';
  p.box.appendChild(_el('div', 'nx-ci-t', t('ci_elige_t', 'Elige la copia de tu cuenta')));
  p.box.appendChild(_el('div', 'nx-ci-s', t('ci_elige_s', 'Está en Documentos › Nexbeat: «Nexbeat-cuenta». Tócala.')));
  return elegirCopia().then(function(sel) {
    if (sel.cancelado) { console.log('[COPIA] Ya tengo cuenta: sin copia del teléfono → Fénix'); _fenix(p, fin); return; }
    if (sel.error) { _fenix(p, fin, t('ci_no_es_copia', 'Ese archivo no es una copia de Nexbeat.')); return; }
    // Google guardaba solo la llave (la cuenta no cabía): la copia se abre con ella y el PIN de Fénix o un guardián (o su contraseña).
    // 3248 (decisión B del dueño): el «wl» de un archivo de antes ya no se abre con la llave de Google sola: con su contraseña.
    if (info && info.candado && info.nx === sel.o.nx && sel.o.wm) return _candadoPant(p, info, fin, sel); // (o su contraseña: «Elegir otro»)
    _clave(p, sel, info, fin);
  });
}

// Seguridad 07-12 (B): lo de Google con candado → el PIN de Fénix o la confirmación de un contacto (guardián) en persona
function _candadoPant(p, info, fin, sel) {
  var c = info.candado || {};
  p.box.textContent = '';
  p.box.appendChild(_el('div', 'nx-ci-t', t('ci_cand_t', 'Tu cuenta está en Google, protegida')));
  p.box.appendChild(_el('div', 'nx-ci-s', c.pin ? t('ci_cand_s_pin', 'Para abrirla, escribe tu PIN de Fénix o pide a un contacto tuyo que confirme que eres tú.') : t('ci_cand_s_kb', 'Para abrirla, pide a un contacto tuyo que esté cerca con Nexbeat abierto que confirme que eres tú.')));
  var msg = _el('div', 'nx-ci-m'); msg.id = 'nx-cand-msg';
  if (c.pin) {
    var inp = _el('input', 'nx-ci-in'); inp.id = 'nx-cand-pin'; inp.type = 'password'; inp.inputMode = 'numeric'; inp.autocomplete = 'off'; inp.placeholder = t('fx3_pin_ph_rec', 'Tu PIN de Fénix');
    var ok = _btn('nx-cand-abrir', 'nx-ci-btn', t('ci_abrir', 'Abrir mi cuenta'));
    p.box.append(inp, msg, ok);
    var corriendo = false;
    ok.onclick = function() {
      if (corriendo || !inp.value) return;
      corriendo = true; msg.textContent = ''; ok.textContent = t('ci_abriendo', 'Abriendo…');
      var va = sel ? bsAbrirConCandado(info, { pin: inp.value }).then(function(r) { return restaurarDesdeArchivo(sel, { M: r.M }, info.L); }) : restaurarDesdeBS(info, { pin: inp.value });
      va.then(function(n) { _listo(p, n, fin); }).catch(function(e) {
        corriendo = false; ok.textContent = t('ci_abrir', 'Abrir mi cuenta');
        msg.textContent = (e && e.message) === 'danada' ? t('ci_danada', 'La copia está dañada o se modificó: no se puede abrir.') : t('ci_cand_malo', 'Ese PIN no abre tu cuenta. Prueba otra vez.');
        console.warn('[COPIA] Candado de Google: no abrió (' + (e && e.message) + ')');
      });
    };
  } else p.box.appendChild(msg);
  if (c.kb || c.kw) { // S #6: en v4 la vía de los guardianes es g.kw
    var g = _btn('nx-cand-guardian', c.pin ? 'nx-ci-ghost' : 'nx-ci-btn', t('ci_cand_guardian', 'Pedir a un contacto que confirme'));
    g.onclick = function() { _set(K_FENIX, '1'); _set(K_BS, '1'); _rm(p.ov); fin('fenix'); };
    p.box.appendChild(g);
  }
  var otra = _btn('nx-cand-otra', 'nx-ci-ghost', t('ci_buscar_copia', 'Buscar la copia otra vez'));
  otra.onclick = function() { _elegir(p, null, fin); };
  p.box.appendChild(otra);
  try { if (inp) inp.focus(); } catch (e) {}
}

function _clave(p, sel, info, fin) {
  p.box.textContent = '';
  p.box.appendChild(_el('div', 'nx-ci-t', t('ci_clave_t', 'Escribe la contraseña de tu copia')));
  var inp = _el('input', 'nx-ci-in'); inp.id = 'nx-tengo-pass'; inp.type = 'password'; inp.autocomplete = 'current-password';
  var msg = _el('div', 'nx-ci-m'); msg.id = 'nx-tengo-msg';
  var ok = _btn('nx-tengo-abrir', 'nx-ci-btn', t('ci_abrir', 'Abrir mi cuenta'));
  var otra = _btn('nx-tengo-otra', 'nx-ci-ghost', t('ci_otra_copia', 'Elegir otro archivo'));
  p.box.append(inp, msg, ok, otra);
  var corriendo = false;
  ok.onclick = function() {
    if (corriendo || !inp.value) return;
    corriendo = true; msg.textContent = ''; ok.textContent = t('ci_abriendo', 'Abriendo…');
    restaurarDesdeArchivo(sel, { pass: inp.value }, info && info.nx === sel.o.nx ? info.L : null).then(function(n) { _listo(p, n, fin); }).catch(function(e) {
      corriendo = false; ok.textContent = t('ci_abrir', 'Abrir mi cuenta');
      var m = e && e.message;
      msg.textContent = m === 'clave' ? t('ci_clave_mala', 'Contraseña incorrecta. Prueba otra vez.') : t('ci_danada', 'La copia está dañada o se modificó: no se puede abrir.');
      console.warn('[COPIA] La copia no abrió: ' + (m === 'clave' ? 'contraseña incorrecta' : 'dañada o modificada (GCM)'));
    });
  };
  otra.onclick = function() { _elegir(p, info, fin); };
  try { inp.focus(); } catch (e) {}
}

function _fenix(p, fin, aviso) {
  p.box.textContent = '';
  p.box.appendChild(_el('div', 'nx-ci-t', t('ci_fenix_t', 'Tus contactos te la devuelven')));
  if (aviso) { var m = _el('div', 'nx-ci-m', aviso); p.box.appendChild(m); }
  p.box.appendChild(_el('div', 'nx-ci-s', t('ci_fenix_s', 'No hay una copia en este teléfono. Con Fénix, tus contactos que estén cerca con Nexbeat abierto confirman que eres tú y tu cuenta vuelve.')));
  var go = _btn('nx-tengo-fenix', 'nx-ci-btn', t('ci_fenix_go', 'Pedir ayuda a mis contactos'));
  var otra = _btn('nx-tengo-otra', 'nx-ci-ghost', t('ci_buscar_copia', 'Buscar la copia otra vez'));
  p.box.append(go, otra);
  go.onclick = function() { _set(K_FENIX, '1'); _rm(p.ov); fin('fenix'); };
  otra.onclick = function() { _elegir(p, null, fin); };
}

// ── Después de arrancar ───────────────────────────────────────────────────────────────────────────────────────────────────────
/** main_chats.js, tras arrancar: Fénix si se pidió en la portada y el aviso de la copia. La copia ya NO se ofrece sola (dueño 07-12). */
export function cuentaTrasArrancar(bi) {
  var B = function() { return bi || window.bleInterface || null; };
  // s21 (revisora, cond. 3): la marca se queda hasta cancelar o recuperar: si Android mata la app a media recuperación (el usuario sale a
  // avisar a su contacto), al volver a abrir se retoma sola con su tarjeta (antes desaparecía sin decir nada)
  if (_get(K_FENIX) === '1') { setTimeout(function() { _fenixArranca(B()); }, 1500); }
  if (_get(K_BS) === '1') { _del(K_BS); _bsConGuardian(B); }
  window.addEventListener('nexo:copia:perdida', function() { _perdida(); });
}

function _fenixArranca(bi) {
  var fx = bi && bi.fenix; if (!fx || fx.recovery) return;
  console.log('[COPIA] Ya tengo cuenta → Fénix: pido ayuda a los contactos cerca');
  fx.startRecovery(bi.localDeviceName || '');
  _styles();
  var c = _el('div', 'nx-ci-card'); c.id = 'nx-fenix-rec'; c.setAttribute('role', 'dialog');
  var tt = _el('div', 'nx-ci-t', t('ci_fenix_buscando', '🔥 Recuperando tu cuenta con tus contactos'));
  var st = _el('div', 'nx-ci-s', t('ci_fenix_cerca', 'Pide a tus contactos que estén cerca con Nexbeat abierto: les saldrá un aviso para confirmar que eres tú.'));
  var x = _btn('nx-fenix-rec-no', 'nx-ci-ghost', t('ci_cancelar', 'Cancelar'));
  c.append(tt, st, x);
  x.onclick = function() { _del(K_FENIX); try { fx.cancelRecovery(); } catch (e) {} _rm(c); };
  // API de los guardianes (fenix_rec.js): estados searching|asking|progress|need_bt|need_pin|pin_bad|pin_locked|cancelled y nexo:fenix:restored.
  // El PIN lo pide fenix_aviso_ui.js y el reinicio tras recuperar lo hace profile.js: aquí solo se dice en qué va.
  window.addEventListener('nexo:fenix:recovery', function(e) {
    var d = (e && e.detail) || {};
    if (d.state === 'cancelled') { _del(K_FENIX); _rm(c); return; }
    if (d.state === 'need_bt') { st.textContent = t('fx3_need_bt', 'Ya tienes {got} confirmaciones, pero falta una EN PERSONA: acércate a uno de tus contactos con Nexbeat abierto (Bluetooth).').replace('{got}', d.got || 0); return; }
    var espera = fenixPinEsperaTexto(d);
    if (espera) { st.textContent = espera; return; }
    if (d.state === 'need_pin' || d.state === 'pin_bad') { st.textContent = t('fx3_pin_need', 'Esta cuenta tiene un solo contacto: escribe tu PIN de Fénix para terminar.'); return; }
    // s21 (casos reales #40/#41): la tarjeta dice en qué va la búsqueda y por qué no avanza (fenix_rec.js _recBuscar)
    if (d.state === 'bt_off') { st.textContent = t('ci_fenix_btoff', 'El Bluetooth está apagado: enciéndelo para que tus contactos cercanos te vean.'); try { btOffAviso(bi || window.bleInterface); } catch (e2) {} return; }
    if (d.state === 'searching' && !d.got) {
      st.textContent = d.seen > 0 ? t('ci_fenix_veo', 'Veo {n} Nexbeat cerca: les estoy preguntando…').replace('{n}', d.seen)
        : d.lento && !d.net ? t('ci_fenix_nadie', 'Todavía no veo ningún Nexbeat cerca. Pide a tu contacto que abra Nexbeat con el Bluetooth encendido y acércate.')
        : t('ci_fenix_cerca', 'Pide a tus contactos que estén cerca con Nexbeat abierto: les saldrá un aviso para confirmar que eres tú.');
      return;
    }
    if (d.state === 'asking' && !d.got && d.asked > 0) { st.textContent = t('ci_fenix_espera', 'Aviso enviado a {n} cerca: pídeles que abran Nexbeat y confirmen que eres tú.').replace('{n}', d.asked); return; }
    if (d.got) st.textContent = t('ci_fenix_van', 'Confirmaron {got} de {need}.').replace('{got}', d.got).replace('{need}', d.need);
  });
  window.addEventListener('nexo:fenix:restored', function() { _del(K_FENIX); tt.textContent = t('prof_fenix_restored_toast', '✅ Cuenta recuperada. Reiniciando Nexbeat…'); st.textContent = ''; x.style.display = 'none'; });
  document.body.appendChild(c);
}

// Seguridad 07-12 (B): «Pedir a un contacto que confirme» con lo de Google con candado: en cuanto un guardián confirma en persona (su
// respuesta trae K_bt), se abre lo de Google con ella (basta UNO: Google ya pide la cuenta de Google y el bloqueo de pantalla)
function _bsConGuardian(B) {
  var hecho = false;
  var prueba = function() {
    var fx = B() && B().fenix, r = fx && fx.recovery;
    if (hecho || !r || !r.kbs) return;
    var kbs = []; Object.keys(r.kbs).forEach(function(o) { kbs = kbs.concat(Object.keys(r.kbs[o] || {})); });
    var kws = [], gn = 0; // S #6: partes de W de cerca {i, v, ep} y cuántos guardianes dicen las piezas (para no abrir un v3 de un solo kb con ≥ 2)
    try { Object.keys(r.pieces || {}).forEach(function(o) { Object.keys(r.pieces[o] || {}).forEach(function(k) { gn = Math.max(gn, Number(r.pieces[o][k].n) || 0); }); }); } catch (e) {}
    if (!kbs.length && !Object.keys(r.kws || {}).length) return;
    hecho = true;
    bsMirar().then(function(bs) {
      var info = bs && bs.info;
      if (!info || !info.candado || !(info.candado.kb || info.candado.kw)) { hecho = false; return; }
      kws = kwsDeDueno(r.kws, info.nx); // S #6 (revisora 11:28): solo las partes del dueño de la copia (una ajena no tapa la buena)
      return restaurarDesdeBS(info, { kbs: kbs, kws: kws, guardianes: gn }).then(function(n) {
        console.log('[COPIA] Candado de Google abierto con la confirmación de un contacto en persona (' + n + ' contactos)');
        try { fx.cancelRecovery(); } catch (e) {}
        try { window.dispatchEvent(new CustomEvent('nexo:fenix:restored', { detail: { nexoId: info.nx.toUpperCase(), contacts: n } })); } catch (e) {}
      });
    }).catch(function(e) { hecho = false; console.warn('[COPIA] Candado de Google con un guardián: ' + (e && e.message)); });
  };
  window.addEventListener('nexo:fenix:recovery', prueba);
}

function _perdida() {
  if (document.getElementById('nx-copia-perdida') || !copiaEstado().on) return; // solo con el interruptor encendido
  _styles();
  var c = _el('div', 'nx-ci-card'); c.id = 'nx-copia-perdida'; c.setAttribute('role', 'dialog');
  c.appendChild(_el('div', 'nx-ci-t', t('ci_perdida_t', '⚠️ La copia de tu cuenta ya no se actualiza')));
  c.appendChild(_el('div', 'nx-ci-s', t('ci_perdida_s', 'Se borró el archivo o se quitó el permiso. Vuelve a crearla para no perder tus contactos nuevos.')));
  var si = _btn('nx-copia-perdida-ok', 'nx-ci-btn', t('ci_perdida_si', 'Crearla de nuevo'));
  var no = _btn('nx-copia-perdida-no', 'nx-ci-ghost', t('ci_ahora_no', 'Ahora no'));
  c.append(si, no);
  si.onclick = function() { _rm(c); copiaPantallaCrear(); };
  no.onclick = function() { _rm(c); };
  document.body.appendChild(c);
}

/** Elegir la contraseña y crear la copia: se guarda sola en Documentos/Nexbeat. listo(ok) al cerrar (para el interruptor de Ajustes). */
export function copiaPantallaCrear(listo) {
  var hecho = false, cerrar = function(p) { _rm(p.ov); if (typeof listo === 'function') listo(hecho); };
  var p = _pantalla('nx-copia-crear', true);
  p.box.appendChild(_el('div', 'nx-ci-t', t('ci_crear_t', 'Copia de tu cuenta')));
  p.box.appendChild(_el('div', 'nx-ci-s', t('ci_crear_s', 'Elige una contraseña que recuerdes: sin ella nadie puede abrir la copia (tampoco nosotros). Se guarda sola en Documentos › Nexbeat.')));
  var a = _el('input', 'nx-ci-in'); a.id = 'nx-copia-p1'; a.type = 'password'; a.autocomplete = 'new-password'; a.placeholder = t('ci_pass', 'Contraseña (8 o más)');
  var b = _el('input', 'nx-ci-in'); b.id = 'nx-copia-p2'; b.type = 'password'; b.autocomplete = 'new-password'; b.placeholder = t('ci_pass2', 'Repítela');
  var msg = _el('div', 'nx-ci-m'); msg.id = 'nx-copia-msg';
  var ok = _btn('nx-copia-ok', 'nx-ci-btn', t('ci_guardar', 'Guardar la copia'));
  var no = _btn('nx-copia-no', 'nx-ci-ghost', t('ci_ahora_no', 'Ahora no'));
  p.box.append(a, b, msg, ok, no);
  var corriendo = false;
  ok.onclick = function() {
    if (corriendo) return;
    if (String(a.value).length < PASS_MIN) { msg.textContent = t('ci_pass_corta', 'La contraseña necesita 8 caracteres o más.'); return; }
    if (a.value !== b.value) { msg.textContent = t('ci_pass_distinta', 'Las dos contraseñas no coinciden.'); return; }
    corriendo = true; msg.textContent = ''; ok.textContent = t('ci_guardando', 'Guardando…');
    fenixPuerta('copia').then(function(si) { return si ? copiaCrear(a.value) : { puerta: true }; }).then(function(r) {
      corriendo = false; ok.textContent = t('ci_guardar', 'Guardar la copia');
      if (r && r.ok) {
        p.box.textContent = '';
        p.box.appendChild(_el('div', 'nx-ci-t', t('ci_guardada_t', '✅ Copia guardada')));
        p.box.appendChild(_el('div', 'nx-ci-s', t('ci_guardada_s', 'Se actualizará sola cuando cambien tus contactos. Si reinstalas, toca «Ya tengo cuenta».')));
        hecho = true;
        var c = _btn('nx-copia-fin', 'nx-ci-btn', t('ci_entendido', 'Entendido')); c.onclick = function() { cerrar(p); }; p.box.appendChild(c);
        copiaSync().catch(function() {});
      } else if (!r || !r.puerta) msg.textContent = r && r.cancelado ? t('ci_crear_cancelado', 'No se guardó: elige dónde guardarla y toca «Guardar».') : t('ci_crear_error', 'No se pudo guardar la copia.');
    }).catch(function() { corriendo = false; ok.textContent = t('ci_guardar', 'Guardar la copia'); msg.textContent = t('ci_crear_error', 'No se pudo guardar la copia.'); });
  };
  no.onclick = function() { cerrar(p); };
  try { a.focus(); } catch (e) {}
}

/** Ajustes → Copia de seguridad: el interruptor «Copia en este teléfono» (apagado por defecto) y su estado. */
// P-21 D (texto APROBADO por el dueño 13-12): mientras el PIN de Fénix sea del formato anterior, la copia de Google está en pausa
function _pinViejoLinea(st, rehacer) {
  if (!copiaEstado().pinViejo) return;
  var row = document.createElement('div'); row.className = 'nx-sub nexo-copia-pinviejo'; row.style.marginTop = '6px';
  row.textContent = t('ci_aj_pinviejo', 'Copia en Google en pausa: tu PIN de Fénix es de un formato anterior.') + ' ';
  var b = document.createElement('button'); b.className = 'nx-btn'; b.textContent = t('fx3_pinviejo_cambiar', 'Cambiar PIN');
  b.onclick = function() { fenixPinSetup(function(ok) { if (ok) copiaSync().catch(function() {}).then(function() { if (rehacer) rehacer(); }); }); };
  row.appendChild(b); st.appendChild(row);
}
// S #6 opción C (q4): mientras la copia de Google esté congelada, Ajustes lo dice siempre (posponer el aviso no apaga esta línea)
function _kwPendLinea(st, rehacer) {
  if (!copiaEstado().kwPend) return;
  var row = document.createElement('div'); row.className = 'nx-sub nexo-copia-kwpend'; row.style.marginTop = '6px';
  row.textContent = t('copia_kw_aviso', 'Tu copia en Google está sin actualizar y con protección reducida hasta que crees tu PIN de Fénix o reúnas a tus guardianes.') + ' ';
  var b = document.createElement('button'); b.className = 'nx-btn'; b.textContent = t('copia_kw_crear', 'Crear PIN');
  b.onclick = function() { fenixPinSetup(function(ok) { if (ok) copiaSync().catch(function() {}).then(function() { if (rehacer) rehacer(); }); }); };
  row.appendChild(b); st.appendChild(row);
}
export function copiaAjustes(sheet) {
  var st = sheet && sheet.querySelector('#nexo-copia-status'), box = sheet && sheet.querySelector('#nexo-copia-on');
  if (!st || !box) return;
  if (!copiaNativa().guardar) { st.textContent = t('ci_aj_sin', 'Esta versión de Nexbeat aún no permite la copia.') + (copiaEstado().sinCandado ? ' ' + t('ci_aj_google_proteger', 'Para guardar tu cuenta en Google, primero protégela: pon un PIN de Fénix o elige contactos que la cuiden. Así nadie más puede abrirla.') : ''); _pinViejoLinea(st); box.disabled = true; return; }
  var pinta = function(msg) {
    var e = copiaEstado(); box.checked = e.on;
    // 3247 (E): sin PIN de Fénix ni guardianes la cuenta ya no va a Google: se dice cómo hacer que vaya (protegerla primero)
    var gA = e.sinCandado ? ' ' + t('ci_aj_google_proteger', 'Para guardar tu cuenta en Google, primero protégela: pon un PIN de Fénix o elige contactos que la cuiden. Así nadie más puede abrirla.') : '';
    st.textContent = (msg || (e.perdido ? t('ci_perdida_t', '⚠️ La copia de tu cuenta ya no se actualiza') : e.hay ? t('ci_aj_hay', '✅ Tienes una copia con contraseña en este teléfono; se actualiza sola.') : t('ci_aj_no', 'Aún no tienes una copia con contraseña. Con ella, si reinstalas Nexbeat vuelves en segundos.'))) + gA;
    _pinViejoLinea(st, function() { pinta(); });
    _kwPendLinea(st, function() { pinta(); });
  };
  pinta();
  box.onchange = function() {
    if (box.checked) { box.checked = false; copiaPantallaCrear(function() { pinta(); }); return; } // se enciende al guardarla
    box.disabled = true;
    copiaApagar().then(function(r) {
      box.disabled = false;
      pinta(r && r.borrada ? t('ci_aj_borrada', 'Copia apagada y borrada de este teléfono.') : t('ci_aj_no_borrada', 'Copia apagada: ya no se actualiza, pero no se pudo borrar el archivo. Bórralo tú en Documentos › Nexbeat.'));
    }).catch(function() { box.disabled = false; pinta(); });
  };
}
