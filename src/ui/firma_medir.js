/**
 * firma_medir.js — pantalla de MEDIR la firma hecha con el dedo (Ajustes → Diagnóstico y ayuda; no sale en la versión de tienda).
 * 3 muestras, luego 10 firmas propias y 10 de otra persona que la imita; también en OTRO teléfono, pasando la muestra.
 * Reglas: los trazos y las muestras viven solo en la memoria de esta pantalla y se sueltan al cerrarla; al diagnóstico van solo números
 * (parecido de cada intento, umbral y duración relativa) y el modelo. Pasar la muestra: mensaje oculto cifrado de punta a punta (el
 * mismo carril que nexo_diag), solo con los dos teléfonos unidos por Bluetooth o Wi-Fi, sin guardarlo en el historial, y el otro solo
 * lo acepta con esta pantalla abierta en «Recibir». No protege nada todavía: solo mide.
 */
import { FIRMA_MUESTRAS, firmaMuestra, firmaPerfil, firmaCompara, firmaEmpaca, firmaDesempaca } from '../fenix/firma_trazo.js';
import { _getBLEContacts, _normId, _showToast } from './ble_helpers.js';
import { autoDiagSendSummary } from './autodiag.js';
import { rndId } from '../core/rnd_id.js';
import { isStoreBuild } from './store_flag.js';
import { t } from './i18n.js';

var VECES = 10, ESPERA_MS = 20000, LADO = { bluetooth: 1, wifi: 1 };
var S = null; // lo de esta medida: { pag, ms, de, regs, trazos, … } | null con la pantalla cerrada

function _bi() { return (typeof window !== 'undefined' && window.bleInterface) || null; }
function _modelo() { var m = /Android [^;)]*; ([^;)]+?)(?: Build\/[^;)]*)?(?:; wv)?\)/.exec(navigator.userAgent || ''); return _limpio(m ? m[1] : 'otro'); }
function _limpio(s) { return String(s || '').replace(/[^\w .+-]/g, '').trim().slice(0, 40) || '?'; }
function _n(x) { return (Math.round(x * 1000) / 1000).toFixed(3); }
function _b64(u8) { var s = ''; for (var i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]); return btoa(s); }
function _unb64(s) { try { var b = atob(s), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; } catch (e) { return null; } }
function _el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }

/** La tarjeta de Ajustes; en la versión de tienda, nada */
export function firmaMedirHtml(card) {
  return isStoreBuild() ? '' : card('✍️', t('fmd_t', 'Medir la firma'), '<div class="nx-sub">' + t('fmd_d', 'Prueba técnica: comprueba si la app reconoce tu firma. Solo se envían números; los trazos se borran al salir.') + '</div>' +
    '<button id="nexo-firma-medir" class="nx-btn">' + t('fmd_abrir', 'Empezar a medir') + '</button>');
}

export function firmaMedirAbre() {
  if (S || typeof document === 'undefined') return;
  S = { pag: 'inicio', ms: [], de: '', regs: [], rep: 0, malas: 0, trazos: [] };
  var caja = _el('div'); caja.id = 'nexo-firma-caja'; caja.setAttribute('role', 'dialog'); caja.setAttribute('aria-modal', 'true'); caja.setAttribute('aria-label', t('fmd_t', 'Medir la firma'));
  caja.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#0b0d14;color:#fff;box-sizing:border-box;overflow-y:auto;padding:0 16px calc(16px + env(safe-area-inset-bottom,0px));font-family:inherit;';
  var cab = _el('div', 'nx-page-head'), atras = _el('button', 'nx-round-btn'), lbl = t('nav_back', 'Atrás'); cab.style.margin = '0 -16px';
  atras.id = 'nexo-firma-atras'; atras.setAttribute('aria-label', lbl); atras.title = lbl; atras.innerHTML = '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>'; atras.onclick = _atras;
  cab.appendChild(atras); cab.appendChild(_el('div', 'nx-page-title', t('fmd_t', 'Medir la firma'))); caja.appendChild(cab);
  S.cuerpo = _el('div'); caja.appendChild(S.cuerpo); document.body.appendChild(caja); S.caja = caja;
  // el gesto atrás del teléfono pasa por la hoja de Ajustes (chat_nav.js): mientras esto está abierto, vuelve aquí
  var hoja = document.getElementById('nexo-settings-sheet'); if (hoja) { S.hoja = hoja; S.hojaAtras = hoja.__nexoBack; hoja.__nexoBack = _atras; }
  window.addEventListener('nexo:firma:muestra', _recibe);
  _pinta();
}
function _atras() { if (!S) return; if (S.pag === 'inicio' || (S.pag === 'menu' && !S.enviando)) _cierra(); else { S.trazos = []; S.pag = S.ms.length === FIRMA_MUESTRAS ? 'menu' : 'inicio'; if (S.pag === 'inicio') S.ms = []; _pinta(); } }
function _cierra() {
  if (!S) return; var s = S; _numeros(s); S = null; window.removeEventListener('nexo:firma:muestra', _recibe);
  s.ms = []; s.trazos = []; if (s.hoja) s.hoja.__nexoBack = s.hojaAtras; try { s.caja.remove(); } catch (e) {}
}

// Lo único que sale: números. Ejemplo: «propia, mismo teléfono: 0.214+ r1.02, 0.511- r1.30» (+ la reconoció, - no; r = duración frente a la muestra)
function _numeros(s) {
  if (!s.regs.length || s.dicho) return; s.dicho = 1;
  var p = firmaPerfil(s.ms), l = ['FIRMA v1 · tel ' + _modelo() + ' · muestra de ' + (s.de || 'este') + ' · umbral ' + _n(p.u || 0) + ' · entre muestras ' + (p.ds || []).map(_n).join(', ') + ' · muestras repetidas ' + s.rep + ' · trazos no válidos ' + s.malas]; // i18n-ok: texto del diagnóstico
  ['propia', 'imitada'].forEach(function(q) {
    var r = s.regs.filter(function(x) { return x.q === q; });
    if (r.length) l.push(q + ', ' + (s.de ? 'otro' : 'mismo') + ' teléfono: ' + r.map(function(x) { return _n(x.d) + (x.ok ? '+' : '-') + ' r' + x.r.toFixed(2); }).join(', ')); // i18n-ok: texto del diagnóstico
  });
  console.log('[FIRMA] ' + l.join(' | '));
  var res = 'no'; try { res = autoDiagSendSummary('firma', l.join('\n')); } catch (e) {}
  _aviso(res === 'enviado' || res === 'local' ? t('fmd_enviado', 'Números enviados. Gracias.') : t('fmd_no_enviado', 'Los números no se enviaron: quedan en «Copiar diagnóstico».'));
}
function _aviso(x) { try { _showToast(x, 'info'); } catch (e) {} }

function _btn(id, txt, fn, prin) { var b = _el('button', 'nx-btn' + (prin ? ' nx-btn-primary' : ''), txt); b.id = 'nexo-firma-' + id; b.onclick = fn; return b; }
function _pinta(nota) {
  if (!S) return; var c = S.cuerpo, p = S.pag; c.textContent = '';
  var sub = function(x) { var d = _el('div', 'nx-sub', x); d.style.margin = '12px 0'; c.appendChild(d); return d; };
  if (nota) { var n = sub(nota); n.id = 'nexo-firma-nota'; n.setAttribute('role', 'status'); n.style.color = '#ffd27a'; }
  if (p === 'inicio') {
    sub(t('fmd_d', 'Prueba técnica: comprueba si la app reconoce tu firma. Solo se envían números; los trazos se borran al salir.'));
    c.appendChild(_btn('muestras', t('fmd_ini', 'Hacer 3 muestras'), function() { S.ms = []; S.de = ''; _ve('muestra'); }, true));
    c.appendChild(_btn('recibir', t('fmd_rec', 'Recibir la muestra de otro teléfono'), function() { _ve('recibir'); }));
  } else if (p === 'menu') {
    c.appendChild(_btn('propia', t('fmd_bmia', 'Medir mi firma (10 veces)'), function() { S.n = 0; _ve('propia'); }, true));
    c.appendChild(_btn('imitada', t('fmd_bimi', 'Que la imite otra persona (10 veces)'), function() { S.n = 0; _ve('imitada'); }));
    if (!S.de) c.appendChild(_btn('pasar', t('fmd_pasa', 'Pasar la muestra a otro teléfono'), function() { _ve('pasar'); }));
    c.appendChild(_btn('fin', t('fmd_fin', 'Terminar y enviar los números'), _cierra));
  } else if (p === 'recibir') sub(t('fmd_esper', 'Esperando la muestra… En el otro teléfono, toca «Pasar la muestra».'));
  else if (p === 'pasar') _pintaPasar(c, sub);
  else _pintaLienzo(c, sub);
}
function _ve(p, nota) { if (!S) return; S.pag = p; S.trazos = []; _pinta(nota); }

function _pintaLienzo(c, sub) {
  var p = S.pag, txt = p === 'muestra' ? t('fmd_m', 'Muestra {n} de 3. Firma como siempre.').replace('{n}', S.ms.length + 1) : p === 'propia' ? t('fmd_y', 'Tu firma, {n} de 10. Como siempre.').replace('{n}', S.n + 1) : t('fmd_o', 'Firma la otra persona, imitando: {n} de 10.').replace('{n}', S.n + 1);
  sub(txt).id = 'nexo-firma-paso';
  var cv = _el('canvas'); cv.id = 'nexo-firma-lienzo'; cv.setAttribute('aria-label', txt);
  cv.style.cssText = 'display:block;width:100%;height:240px;box-sizing:border-box;border-radius:16px;background:#fff;touch-action:none;'; c.appendChild(cv);
  var dpr = window.devicePixelRatio || 1; cv.width = Math.round((cv.clientWidth || 340) * dpr); cv.height = Math.round(240 * dpr);
  var g = null; try { g = cv.getContext('2d'); } catch (e) {} if (g) { g.scale(dpr, dpr); g.lineWidth = 3; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = '#111'; }
  var dedo = null, act = null;
  var punto = function(e) {
    var r = cv.getBoundingClientRect(), q = [e.clientX - r.left, e.clientY - r.top, e.timeStamp], u = act[act.length - 1]; act.push(q);
    if (g) { g.beginPath(); g.moveTo(u ? u[0] : q[0], u ? u[1] : q[1]); g.lineTo(q[0] + (u ? 0 : 0.1), q[1]); g.stroke(); }
  };
  cv.addEventListener('pointerdown', function(e) { if (act || !S) return; e.preventDefault(); dedo = e.pointerId; act = []; S.trazos.push(act); try { cv.setPointerCapture(dedo); } catch (er) {} punto(e); });
  cv.addEventListener('pointermove', function(e) { if (!act || e.pointerId !== dedo) return; e.preventDefault(); var l = e.getCoalescedEvents ? e.getCoalescedEvents() : []; (l.length ? l : [e]).forEach(punto); });
  ['pointerup', 'pointercancel'].forEach(function(k) { cv.addEventListener(k, function(e) { if (e.pointerId === dedo) act = null; }); });
  var f = _el('div'); f.style.cssText = 'display:flex;gap:10px;margin-top:12px;'; f.appendChild(_btn('borrar', t('fmd_borrar', 'Borrar'), function() { _ve(p); })); f.appendChild(_btn('listo', t('ad_listo', 'Listo'), _listo, true)); c.appendChild(f);
}
function _listo() {
  if (!S) return; var p = S.pag, m = firmaMuestra(S.trazos); S.trazos = [];
  if (!m) { S.malas++; _ve(p, t('fmd_simple', 'Muy corta o muy simple. Firma otra vez.')); return; }
  if (p === 'muestra') {
    S.ms.push(m); if (S.ms.length < FIRMA_MUESTRAS) { _ve(p); return; }
    if (firmaPerfil(S.ms).err) { S.ms = []; S.rep++; _ve(p, t('fmd_dist', 'Las 3 muestras no se parecen. Empezamos de nuevo.')); return; }
    _ve('menu'); return;
  }
  var r = firmaCompara(S.ms, m), dur = S.ms.map(function(x) { return x.d; }).sort(function(a, b) { return a - b; })[1];
  S.regs.push({ q: p, d: r.d, ok: r.ok, r: m.d / dur }); S.n++; // no se dice si la reconoció: quien imita no aprende de la pantalla
  if (S.n >= VECES) _ve('menu'); else _ve(p);
}

// ---- pasar la muestra a otro teléfono
function _pintaPasar(c, sub) {
  var bi = _bi(), cerca = (_getBLEContacts() || []).filter(function(x) { try { return LADO[bi.linkOf(_normId(x.nexoId || x.deviceUUID))]; } catch (e) { return false; } });
  if (!cerca.length) { sub(t('fmd_nadie', 'Ningún contacto tuyo está conectado por Bluetooth o Wi-Fi ahora.')).id = 'nexo-firma-nadie'; return; }
  sub(t('fmd_cerca', 'En el otro teléfono, abre esta pantalla y toca «Recibir». Luego elígelo aquí:'));
  cerca.forEach(function(x) { var b = _el('button', 'nx-btn nexo-firma-a', x.name || x.nexoId); b.onclick = function() { _pasa(_normId(x.nexoId || x.deviceUUID)); }; c.appendChild(b); });
}
function _pasa(nx) {
  var bi = _bi(), s = S; if (!s || s.enviando || !bi) return; s.enviando = 1;
  var mid = 'fm' + Date.now().toString(36) + rndId(6), fin = false;
  bi._quietOut = bi._quietOut || new Set(); bi._quietOut.add(mid); // sin aviso en el otro teléfono
  var acaba = function(ok) {
    if (fin) return; fin = true; clearTimeout(reloj); s.enviando = 0;
    // que no quede esperando en la cola ni en la copia de respaldo: o sale ahora o no sale
    try { var k = 'nx:' + nx, q = bi._pendingMessageQueue && bi._pendingMessageQueue.get(k); if (q) { q = q.filter(function(z) { return z.messageId !== mid; }); if (q.length) bi._pendingMessageQueue.set(k, q); else bi._pendingMessageQueue.delete(k); } if (bi._respTxt) bi._respTxt.delete(mid); } catch (e) {}
    if (S === s) _ve('menu', ok ? t('fmd_pasada', 'Muestra enviada, cifrada.') : t('fmd_fallo', 'No se pudo enviar. Acerca los teléfonos e inténtalo otra vez.'));
  };
  var reloj = setTimeout(function() { acaba(false); }, ESPERA_MS);
  bi.sendChatMessage(nx, JSON.stringify({ type: 'nexo_diag', v: 1, fm: _b64(firmaEmpaca(s.ms)), tel: _modelo() }), mid).then(function() { acaba(true); }, function() { acaba(false); });
}
// Llega por autodiag.js. Solo vale con la pantalla en «Recibir», de un contacto y cifrada de punta a punta
function _recibe(e) {
  var d = (e && e.detail) || {}, k = d.k || {}; if (!S || S.pag !== 'recibir' || d.e2e !== true || typeof k.fm !== 'string' || k.fm.length > 4000) return;
  if (!(_getBLEContacts() || []).some(function(c) { return _normId(c.nexoId || c.deviceUUID) === d.from; })) return;
  var ms = firmaDesempaca(_unb64(k.fm), FIRMA_MUESTRAS); if (!ms || firmaPerfil(ms).err) return;
  S.ms = ms; S.de = _limpio(k.tel); _ve('menu', t('fmd_llego', 'Llegó la muestra. Firma ahora en este teléfono.'));
}
