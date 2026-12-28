/**
 * apoyo.js — D-20 (dueño 26-12, «Solo app»): Ajustes → «Apoya a Nexbeat». Apagado (store_flag.js) y solo en la versión de tienda.
 * Tres montos que paga Google Play: el precio es SIEMPRE el que dice Google (moneda y monto de cada país), nunca uno escrito aquí; los montos se ponen
 * en la consola de Google para los productos apoyo_1, apoyo_2 y apoyo_3. No se da nada a cambio, no se recuerda ni se avisa, y no se guarda quién
 * apoyó ni cuánto: solo una marca de «hay un pago a medias», que se quita al confirmarlo. Se dice «apoyo», nunca «donación».
 */
import { t } from './i18n.js';

// (ninguna clase con «log», «rem-», «debug» o «toast» dentro: el estilo general las oculta)
var MEDIAS = 'nexo_apoyo_medias', ESPERA_MS = 15000, _pagos = 0; // (la marca la mira también profile.js al arrancar)
function _pl() { return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }
function _pide(o, ms) {
  var pl = _pl(); if (!pl || typeof pl.apoyo !== 'function') return Promise.resolve({ estado: 'sin_tienda' });
  var p = Promise.resolve(pl.apoyo(o)).then(function(r) { return r || { estado: 'error' }; }, function() { return { estado: 'error' }; });
  return !ms ? p : Promise.race([p, new Promise(function(ok) { setTimeout(function() { ok({ estado: 'red' }); }, ms); })]);
}
function _marca(si) { try { if (si) localStorage.setItem(MEDIAS, '1'); else localStorage.removeItem(MEDIAS); } catch (e) {} }

/** Al abrir la app: si un pago quedó a medias, se confirma (nativo: consumeAsync de lo ya pagado). */
export function apoyoRecoge() {
  var hay = false; try { hay = localStorage.getItem(MEDIAS) === '1'; } catch (e) {}
  if (!hay) return Promise.resolve(false);
  var antes = _pagos; // si entretanto empieza otro pago, su marca se queda
  return _pide({ que: 'recoge' }, ESPERA_MS).then(function(r) { if ((r.estado === 'nada' || r.estado === 'hecho') && antes === _pagos) _marca(false); return r.estado; });
}

function _el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
function _estilo() {
  if (document.getElementById('nexo-apoyo-style')) return;
  var s = document.createElement('style'); s.id = 'nexo-apoyo-style';
  s.textContent = '.nx-apoyo{display:flex;flex-direction:column;align-items:center;text-align:center;padding:28px 2px;gap:14px}' +
    '.nx-apoyo-pulpo{flex:none;width:84px;height:84px;box-sizing:border-box;padding:9px;border-radius:22px;background:#fff;object-fit:contain}' +
    '.nx-apoyo h2{margin:0;font-size:23px;line-height:1.25}.nx-apoyo p{margin:0;font-size:15px;line-height:1.45;color:var(--nx-muted);max-width:340px}.nx-apoyo .nx-apoyo-ch{font-size:13px}' +
    '.nx-apoyo-l{display:flex;gap:10px;width:100%;margin-top:6px}' +
    '.nx-apoyo-m{flex:1 1 0;min-width:0;min-height:56px;padding:8px 4px;border-radius:16px;border:1px solid var(--nx-line);background:transparent;color:var(--nx-text);font:inherit;font-size:clamp(13px,4.6vw,19px);font-weight:700;overflow-wrap:anywhere}' +
    '.nx-apoyo-m[aria-checked="true"]{border-color:var(--nx-cyan,#00c8ff);background:rgba(0,200,255,.12)}' +
    '.nx-apoyo-b{width:100%;min-height:48px;padding:12px 16px;border:none;border-radius:24px;background:var(--nx-grad);color:#fff;font:inherit;font-size:16px;font-weight:700}.nx-apoyo-b:disabled{opacity:.55}' +
    '.nx-apoyo-aviso:empty{display:none}.nx-apoyo-aviso{color:var(--nx-text)!important}';
  document.head.appendChild(s);
}
function _dice(estado) {
  return estado === 'red' ? t('ap_red', 'No se pudo conectar con Google Play. Revisa tu internet e inténtalo de nuevo.')
    : estado === 'sin_tienda' ? t('ap_no', 'En este teléfono no se puede pagar con Google Play.')
    : t('ap_err', 'No se pudo hacer el pago. Inténtalo más tarde.');
}

/** La pantalla dentro de su sección de Ajustes. vuelve(): cierra la sección. */
export function apoyoPon(host, vuelve) {
  if (!host) return;
  _estilo();
  var caja = function() { host.textContent = ''; var c = _el('div', 'nx-apoyo'), l = _el('img', 'nx-apoyo-pulpo'); l.alt = ''; l.src = './assets/nexo_logo.png'; c.append(l); host.append(c); return c; };
  var fin = function(titulo, texto) { var c = caja(), b = _el('button', 'nx-apoyo-b nx-apoyo-cierra', t('close', 'Cerrar')); b.onclick = vuelve; c.setAttribute('role', 'status'); c.append(_el('h2', '', titulo), _el('p', '', texto), b); };
  var c = caja(), lista = _el('div', 'nx-apoyo-l'), pagar = _el('button', 'nx-apoyo-b nx-apoyo-paga'), aviso = _el('p', 'nx-apoyo-aviso'), elegido = null;
  lista.setAttribute('role', 'radiogroup'); lista.setAttribute('aria-label', t('ap_t', 'Apoya a Nexbeat')); aviso.setAttribute('role', 'status');
  c.append(_el('p', '', t('ap_que', 'Nexbeat es gratis y no tiene anuncios. Si te gusta, puedes ayudar a mantenerla. La app funciona igual si apoyas o no.')),
    lista, aviso, pagar, _el('p', 'nx-apoyo-ch', t('ap_nota', 'Un solo pago, con Google Play. Google se queda una parte.')), _el('p', 'nx-apoyo-ch', t('ap_imp', 'No es deducible de impuestos.')));

  var elige = function(m, b) { elegido = m; Array.prototype.forEach.call(lista.children, function(x) { x.setAttribute('aria-checked', String(x === b)); }); pagar.textContent = t('ap_con', 'Apoyar con {p}').split('{p}').join(m.precio); };
  var ocupa = function(si) { pagar.disabled = si; Array.prototype.forEach.call(lista.children, function(x) { x.disabled = si; }); };
  var paga = function() {
    var m = elegido; if (!m || pagar.disabled) return;
    ocupa(true); aviso.textContent = ''; _pagos++; _marca(true); // antes de abrir Google: si queda a medias se confirma al volver. La marca la quita solo apoyoRecoge(), cuando Google dice que no queda nada: otro pago pendiente puede seguir vivo
    _pide({ que: 'paga', id: m.id }).then(function(r) {
      if (!host.contains(c)) return;
      if (r.estado === 'hecho' || r.estado === 'pagado') { fin(t('ap_gr', 'Gracias'), t('ap_gr_d', 'Tu apoyo ayuda a que Nexbeat siga gratis para todos.')); return; }
      if (r.estado === 'pendiente') { fin(t('ap_pe', 'Pago pendiente'), t('ap_pe_d', 'Google Play lo completará cuando reciba tu pago. No tienes que hacer nada más en Nexbeat.')); return; }
      ocupa(false); if (r.estado !== 'cancelado') aviso.textContent = _dice(r.estado);
    });
  };
  var carga = function() {
    lista.textContent = ''; lista.style.display = 'none'; elegido = null; aviso.textContent = ''; pagar.disabled = true; pagar.style.display = ''; pagar.textContent = t('ap_carga', 'Consultando a Google Play…');
    _pide({ que: 'precios' }, ESPERA_MS).then(function(r) {
      if (!host.contains(c)) return;
      var ms = r.estado === 'ok' ? (r.montos || []).filter(function(m) { return m && m.id && m.precio; }).sort(function(a, b) { return a.micros - b.micros; }) : [];
      if (!ms.length) {
        aviso.textContent = r.estado === 'ok' ? t('ap_vacio', 'Todavía no está disponible. Inténtalo más tarde.') : r.estado === 'error' ? _dice('red') : _dice(r.estado);
        if (r.estado === 'sin_tienda') { pagar.style.display = 'none'; return; }
        pagar.disabled = false; pagar.textContent = t('add_empty_retry', 'Reintentar'); pagar.onclick = carga; return;
      }
      lista.style.display = '';
      ms.forEach(function(m) { var b = _el('button', 'nx-apoyo-m', m.precio); b.setAttribute('role', 'radio'); b.onclick = function() { elige(m, b); }; lista.append(b); });
      var i = ms.length >> 1; elige(ms[i], lista.children[i]); pagar.disabled = false; pagar.onclick = paga;
    });
  };
  carga();
}
