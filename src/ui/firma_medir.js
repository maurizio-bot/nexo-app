/**
 * firma_medir.js — pantalla de MEDIR la firma hecha con el dedo (Ajustes → Diagnóstico y ayuda; no sale en la versión de tienda).
 * 3 muestras, luego 10 firmas propias y 10 de otra persona que la imita; también en OTRO teléfono, pasando la muestra.
 * Reglas: los trazos y las muestras viven solo en la memoria de esta pantalla y se sueltan al cerrarla; al diagnóstico van solo números
 * (parecido de cada intento, umbral y duración relativa) y el modelo. No protege nada todavía: solo mide.
 * Pasar la muestra a otro teléfono: mensajes ocultos (nexo_diag con `fm`), ya cifrados de punta a punta, y ADEMÁS la muestra va cerrada con
 * una llave de un solo uso (ECDH P-256 → HKDF → AES-256-GCM; AAD = intento y los dos IDs) que solo vive en la memoria de las dos pantallas:
 * los envíos largos pasan por la cola del disco, el buzón o la bandeja nativa, y lo que quede ahí ya no lo abre nadie. Orden:
 *   pide (llave de A) → abre (llave de B, solo si está en «Recibir») → va (muestra cerrada) → ok (llegó y vale). Sin «ok», no se dice «enviada».
 */
import { FIRMA_MUESTRAS, firmaMuestra, firmaPerfil, firmaCompara, firmaEmpaca, firmaDesempaca } from '../fenix/firma_trazo.js';
import { _getBLEContacts, _normId, _showToast } from './ble_helpers.js';
import { autoDiagSendSummary } from './autodiag.js';
import { cortaEnvio } from './ble_borrado.js';
import { vaultRemoveOutgoingTransfer } from '../vault/vault_manager.js';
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
  caja.style.cssText = 'position:fixed;inset:0;z-index:2147483646;background:#0b0d14;color:#fff;box-sizing:border-box;overflow-y:auto;padding:0 16px calc(16px + env(safe-area-inset-bottom,0px));font-family:inherit;';
  var cab = _el('div', 'nx-page-head'), atras = _el('button', 'nx-round-btn'), lbl = t('nav_back', 'Atrás'); cab.style.margin = '0 -16px';
  atras.id = 'nexo-firma-atras'; atras.setAttribute('aria-label', lbl); atras.title = lbl; atras.innerHTML = '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>'; atras.onclick = _atras;
  cab.appendChild(atras); cab.appendChild(_el('div', 'nx-page-title', t('fmd_t', 'Medir la firma'))); caja.appendChild(cab);
  S.cuerpo = _el('div'); caja.appendChild(S.cuerpo); document.body.appendChild(caja); S.caja = caja;
  caja.__nexoBack = _atras; caja.__nexoClose = _cierra; // gesto atrás (chat_nav.js) y abrir un chat desde un aviso o «Compartir»
  window.addEventListener('nexo:firma:muestra', _recibe);
  _pinta();
}
function _atras() {
  if (!S) return; if (S.pag === 'inicio' || S.pag === 'menu') { _cierra(); return; }
  if (S.pasa) S.pasa(false, true); S.rx = null; if (S.ms.length !== FIRMA_MUESTRAS) S.ms = []; _ve(S.ms.length ? 'menu' : 'inicio');
}
function _cierra() {
  if (!S) return; var s = S; if (s.pasa) s.pasa(false, true); _numeros(s); S = null; s.rx = null; window.removeEventListener('nexo:firma:muestra', _recibe);
  s.ms = []; s.trazos = []; try { s.caja.remove(); } catch (e) {}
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
    c.appendChild(_btn('propia', t('fmd_bmia', 'Medir mi firma (10 veces)'), function() { _tanda('propia'); }, true));
    c.appendChild(_btn('imitada', t('fmd_bimi', 'Que la imite otra persona (10 veces)'), function() { _tanda('imitada'); }));
    if (!S.de) c.appendChild(_btn('pasar', t('fmd_pasa', 'Pasar la muestra a otro teléfono'), function() { _ve('pasar'); }));
    c.appendChild(_btn('fin', t('fmd_fin', 'Terminar y enviar los números'), _cierra));
  } else if (p === 'recibir') sub(t('fmd_esper', 'Esperando la muestra… En el otro teléfono, toca «Pasar la muestra».'));
  else if (p === 'pasar') _pintaPasar(c, sub);
  else _pintaLienzo(c, sub);
}
function _tanda(q) { S.n = 0; S.regs = S.regs.filter(function(x) { return x.q !== q; }); _ve(q); } // repetir una tanda la sustituye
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
  if (S.pasa) { sub(t('fmd_pasa', 'Pasar la muestra a otro teléfono') + '…'); return; }
  if (!cerca.length) { sub(t('fmd_nadie', 'Ningún contacto tuyo está conectado por Bluetooth o Wi-Fi ahora.')).id = 'nexo-firma-nadie'; return; }
  sub(t('fmd_cerca', 'En el otro teléfono, abre esta pantalla y toca «Recibir». Luego elígelo aquí:'));
  cerca.forEach(function(x) { var b = _el('button', 'nx-btn nexo-firma-a', x.name || x.nexoId); b.onclick = function() { _pasa(_normId(x.nexoId || x.deviceUUID)); }; c.appendChild(b); });
}
var EC = { name: 'ECDH', namedCurve: 'P-256' };
function _yo() { var b = _bi(); return _normId(b && b.localNexoId); }
function _par() { return crypto.subtle.generateKey(EC, false, ['deriveBits']).then(function(k) { return crypto.subtle.exportKey('raw', k.publicKey).then(function(p) { return { k: k.privateKey, p: _b64(new Uint8Array(p)) }; }); }); }
// La llave de un solo uso de este intento; el intento y los dos teléfonos (a = quien pasa, b = quien recibe) van en ella y en la AAD
function _aad(id, a, b) { return new TextEncoder().encode('nexo-firma-medir|' + id + '|' + a + '|' + b); }
function _llave(priv, pub, id, a, b) {
  var S2 = crypto.subtle;
  return S2.importKey('raw', _unb64(pub), EC, false, []).then(function(q) { return S2.deriveBits({ name: 'ECDH', public: q }, priv, 256); })
    .then(function(z) { return S2.importKey('raw', z, 'HKDF', false, ['deriveKey']); })
    .then(function(h) { return S2.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: _aad(id, a, b) }, h, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']); });
}
function _manda(nx, o) { // → id del mensaje
  var bi = _bi(), mid = 'fm' + Date.now().toString(36) + rndId(6);
  bi._quietOut = bi._quietOut || new Set(); bi._quietOut.add(mid); // sin aviso en el otro teléfono
  var p = bi.sendChatMessage(nx, JSON.stringify(Object.assign({ type: 'nexo_diag', v: 1 }, o)), mid); p.catch(function() {}); return mid;
}
// Que no siga saliendo: fuera del envío en curso, de la cola en memoria y de la del disco (y otra vez al rato, por si se estaba sellando)
function _corta(nx, mids) {
  var bi = _bi(), una = function() { mids.forEach(function(mid) { try {
    cortaEnvio(bi.ackSystem, mid, new Error('medida cerrada')); // i18n-ok: error interno
    var k = 'nx:' + nx, q = bi._pendingMessageQueue && bi._pendingMessageQueue.get(k); if (q) { q = q.filter(function(z) { return z.messageId !== mid; }); if (q.length) bi._pendingMessageQueue.set(k, q); else bi._pendingMessageQueue.delete(k); }
    if (bi._respTxt) bi._respTxt.delete(mid); if (bi._msgDest) bi._msgDest.delete(mid); vaultRemoveOutgoingTransfer(nx, mid).catch(function() {});
  } catch (e) {} }); };
  una(); setTimeout(una, 3000);
}
function _pasa(nx) {
  var bi = _bi(), s = S, via = 'none'; if (!s || s.pasa || !bi) return; try { via = bi.linkOf(nx); } catch (e) {}
  if (!LADO[via]) { _pinta(); return; } // se fue mientras elegía
  var id = rndId(12), mids = [], priv = null, reloj = setTimeout(function() { s.pasa(false); }, ESPERA_MS);
  s.pasa = function(ok, callado) {
    clearTimeout(reloj); s.pasa = s.tx = priv = null; _corta(nx, mids);
    if (!callado && S === s) _ve('menu', ok ? t('fmd_pasada', 'Muestra enviada, cifrada.') : t('fmd_fallo', 'No se pudo enviar. Acerca los teléfonos e inténtalo otra vez.'));
  };
  var mio = s.pasa, sigue = function() { return S === s && s.pasa === mio; }, mal = function() { if (sigue()) mio(false); };
  s.tx = function(from, k) {
    if (from !== nx || k.id !== id) return; if (k.fm === 'ok' && mids.length === 2) { mio(true); return; }
    if (k.fm !== 'abre' || !priv) return; var pk = priv, iv = crypto.getRandomValues(new Uint8Array(12)); priv = null; // una llave, un solo cierre
    _llave(pk, k.p, id, _yo(), nx).then(function(ll) { return sigue() && crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv, additionalData: _aad(id, _yo(), nx) }, ll, firmaEmpaca(s.ms)); })
      .then(function(c) { if (c && sigue()) mids.push(_manda(nx, { fm: 'va', id: id, iv: _b64(iv), c: _b64(new Uint8Array(c)), tel: _modelo() })); }).catch(mal);
  };
  _pinta();
  _par().then(function(q) { if (!sigue()) return; priv = q.k; mids.push(_manda(nx, { fm: 'pide', id: id, p: q.p })); }).catch(mal);
}
// Llega por autodiag.js. Solo de un contacto y cifrado de punta a punta; la muestra, solo con la pantalla en «Recibir» y tras haber contestado a ese intento
function _recibe(e) {
  var d = (e && e.detail) || {}, k = d.k || {}, s = S, nx = d.from; if (!s || d.e2e !== true || typeof k.id !== 'string' || !/^[0-9a-z]{6,24}$/i.test(k.id)) return;
  var c = (_getBLEContacts() || []).find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; }); if (!c) return;
  if (k.fm === 'abre' || k.fm === 'ok') { if (s.tx) s.tx(nx, k); return; }
  if (s.pag !== 'recibir') return;
  if (k.fm === 'pide' && typeof k.p === 'string' && k.p.length < 120) {
    if (s.rx && s.rx.nx !== nx && Date.now() - s.rx.t < ESPERA_MS) return; // otro contacto no pisa el intento en marcha
    var rx = s.rx = { id: k.id, nx: nx, p: k.p, k: null, t: Date.now() };
    _par().then(function(q) { if (S !== s || s.rx !== rx) return; rx.k = q.k; _manda(nx, { fm: 'abre', id: rx.id, p: q.p }); }).catch(function() {});
  } else if (k.fm === 'va' && s.rx && s.rx.k && s.rx.id === k.id && s.rx.nx === nx && typeof k.c === 'string' && k.c.length < 4000 && typeof k.iv === 'string' && k.iv.length === 16) {
    var r = s.rx; s.rx = null; // un intento, una muestra
    _llave(r.k, r.p, r.id, nx, _yo()).then(function(ll) { return crypto.subtle.decrypt({ name: 'AES-GCM', iv: _unb64(k.iv), additionalData: _aad(r.id, nx, _yo()) }, ll, _unb64(k.c)); }).then(function(b) {
      var ms = firmaDesempaca(new Uint8Array(b), FIRMA_MUESTRAS); if (S !== s || s.pag !== 'recibir' || !ms || firmaPerfil(ms).err) return;
      s.ms = ms; s.de = _limpio(k.tel); _manda(nx, { fm: 'ok', id: r.id }); _ve('menu', (c.name || nx) + ' · ' + t('fmd_llego', 'Llegó la muestra. Firma ahora en este teléfono.'));
    }).catch(function() { console.warn('[FIRMA] la muestra no se pudo abrir'); }); // i18n-ok: registro
  }
}
