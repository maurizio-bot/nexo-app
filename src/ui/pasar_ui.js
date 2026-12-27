/**
 * pasar_ui.js (F-224, dueño 27-12) — lo que se ve al pasar la cuenta:
 *  - en el teléfono de siempre, el aviso en grande con «Cancelar» desde que se lee el código hasta que empieza a salir; si nunca hubo huella, antes se
 *    elige al contacto de confianza que lo confirma;
 *  - en el del contacto, la pregunta. Se carga al usarse. Las reglas: src/fenix/fenix_pasar.js y PasoContacto.kt.
 */
import { t, nombreO } from './i18n.js';
import { pasarQuienes, pasarPide, pasarCancela, pasarMia, pasarContesta, pasarLlega, PASAR_MS } from '../fenix/fenix_pasar.js';

export var CUENTA_S = 10;
function _ent() { var f = window.bleInterface && window.bleInterface.fenix; return f && f.ent; }
function _el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
function _nombre(nx) { var e = _ent(), c = e && e._find(e._contacts(), nx); return nombreO(c && c.name); }
function _pon(x, n) { return x.split('{name}').join(n || ''); }
function _reloj(ms) { var s = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); }

// ---------- el teléfono de siempre ----------
function _pantalla() {
  var o = document.getElementById('nx-pasar'); if (o) o.remove();
  o = _el('div'); o.id = 'nx-pasar'; o.setAttribute('role', 'alertdialog'); o.setAttribute('aria-modal', 'true');
  o.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:var(--nx-bg);color:var(--nx-text);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;padding:24px;box-sizing:border-box;text-align:center;overflow-y:auto;';
  var g = _el('div', 'nx-pasar-num'), h = _el('div', 'nx-pasar-t'), p = _el('div', 'nx-pasar-p'), l = _el('div', 'nx-pasar-l'), b = _el('button', 'nx-btn nx-pasar-no', t('fx3_cancel', 'Cancelar'));
  g.style.cssText = 'font-size:64px;font-weight:800;line-height:1;font-variant-numeric:tabular-nums;'; g.setAttribute('aria-live', 'off');
  h.style.cssText = 'font-size:24px;font-weight:800;letter-spacing:-0.3px;line-height:1.25;max-width:330px;';
  p.style.cssText = 'font-size:15px;line-height:1.5;color:var(--nx-muted);max-width:330px;'; l.style.cssText = 'width:100%;max-width:330px;';
  b.style.cssText = 'max-width:330px;min-height:56px;font-size:17px;margin:0;';
  [g, h, p, l, b].forEach(function(x) { o.appendChild(x); }); document.body.appendChild(o);
  return { o: o, b: b, l: l, dice: function(num, ti, te) { g.textContent = num; g.style.display = num ? '' : 'none'; h.textContent = ti; p.textContent = te; } };
}
function _rojo(b) { b.style.background = 'var(--nx-btn-d-bg)'; b.style.color = '#fff'; b.style.border = '1px solid transparent'; }

/** Antes de mandar nada: → true (sigue) o false (se canceló, el contacto dijo que no, o nadie puede confirmar) */
export function pasarAntes(codigo, contacto) {
  return new Promise(function(fin) {
    var s = _pantalla(), ent = _ent(), reloj = null, dado = null, fuera = false;
    var cierra = function(si) { fuera = true; clearInterval(reloj); s.o.remove(); fin(si); };
    var acaba = function(ti, te) { clearInterval(reloj); reloj = null; s.l.textContent = ''; s.dice('', ti, te); s.b.textContent = t('close', 'Cerrar'); s.b.style.background = ''; s.b.style.border = ''; s.b.onclick = function() { cierra(false); }; };
    var cuenta = function() {
      var hasta = Date.now() + CUENTA_S * 1000; _rojo(s.b); s.l.textContent = '';
      var pinta = function() {
        var q = Math.ceil((hasta - Date.now()) / 1000);
        if (q <= 0) { cierra(true); return; }
        s.dice(String(q), t('mv_va', 'Tu cuenta va a pasar a otro teléfono'), t('mv_va_p', 'Se van tus contactos, chats, fotos y grupos, y este teléfono se queda vacío. Si no fuiste tú, cancela.'));
      };
      s.b.onclick = function() { console.log('[MOVE] Cancelado antes de mandar nada'); if (ent) pasarCancela(ent, dado && dado.g, dado && dado.n, dado && dado.h); cierra(false); };
      pinta(); if (!fuera) reloj = setInterval(pinta, 250);
    };
    if (!contacto) { cuenta(); return; }
    var elige = function() {
      s.dice('', t('mv_quien', '¿Quién confirma que eres tú?'), t('mv_quien_p', 'Este teléfono no tiene huella. Elige a un contacto de confianza: lo confirma en su teléfono.'));
      s.b.onclick = function() { if (ent) pasarCancela(ent); cierra(false); };
      (ent ? pasarQuienes(ent) : Promise.resolve([])).catch(function() { return []; }).then(function(l) {
        if (fuera) return;
        if (!l.length) { acaba(t('mv_nadie', 'Falta un contacto de confianza'), t('mv_nadie_p', 'Sin huella, tu cuenta solo pasa si un contacto lo confirma. Agrega a alguien de confianza o pon una huella en los ajustes del teléfono: a los 3 días podrás pasarla.')); return; }
        s.l.textContent = '';
        l.forEach(function(x) {
          var b = _el('button', 'nx-btn nx-pasar-q', _nombre(x.g)); b.dataset.g = x.g;
          if (x.falta > 0) {
            b.disabled = true; b.style.opacity = '0.5';
            var d = isFinite(x.falta) ? Math.max(1, Math.ceil(x.falta / 86400000)) : 3;
            b.appendChild(_el('div', '', d === 1 ? t('mv_falta_1', 'Podrá confirmar en 1 día') : t('mv_falta_n', 'Podrá confirmar en {n} días').replace('{n}', d))).style.cssText = 'font-size:12px;font-weight:400;margin-top:2px;';
          } else b.onclick = function() { pide(x.g); };
          s.l.appendChild(b);
        });
      });
    };
    var pide = function(g) {
      var quien = _nombre(g), hasta = Date.now() + PASAR_MS; s.l.textContent = ''; _rojo(s.b);
      var pinta = function() { s.dice(_reloj(hasta - Date.now()), t('mv_va', 'Tu cuenta va a pasar a otro teléfono'), _pon(t('mv_espera', 'Falta que {name} lo confirme. Pídele que abra Nexbeat.'), quien)); };
      s.b.onclick = function() { if (ent) pasarCancela(ent); cierra(false); };
      pinta(); reloj = setInterval(pinta, 1000);
      pasarPide(ent, g, codigo, function(que) {
        if (fuera) return;
        clearInterval(reloj); reloj = null;
        if (que === 'si') { dado = mia; cuenta(); return; }
        acaba(t('fxp_np', 'No se pasó nada'), que === 'no' ? _pon(t('mv_dijo_no', '{name} dijo que no.'), quien) : _pon(t('mv_vencio', '{name} no contestó a tiempo.'), quien));
      }).then(function(ok) { mia = pasarMia() || mia; if (!ok && !fuera) acaba(t('fxp_np', 'No se pasó nada'), t('mv_permiso', 'Pasó demasiado tiempo y no se pasó nada. Confirma otra vez que eres tú.')); });
    };
    var mia = null;
    elige();
  });
}

// ---------- el contacto ----------
var _abierta = {};
function _tarjeta(id) {
  var v = document.getElementById(id); if (v) v.remove();
  var box = _el('div', 'nx-ask'), card = _el('div', 'nx-ask-card'); box.id = id; box.style.zIndex = '2147483000'; box.setAttribute('role', 'alertdialog'); box.appendChild(card); return { box: box, card: card };
}
function _avisa(nx, titulo, texto) {
  var a = _tarjeta('nx-pasar-dice'); if (titulo) a.card.appendChild(_el('div', 'nx-ask-title', titulo)); a.card.appendChild(_el('div', 'nx-ask-text', texto));
  var b = _el('button', 'nx-btn', t('fx3_ok_seen', 'Entendido')); b.onclick = function() { a.box.remove(); }; a.card.appendChild(b); document.body.appendChild(a.box);
}
export function pasarPregunta(d) {
  if (Date.now() > d.hasta) return;
  _abierta[d.n] = 1;
  if (document.getElementById('nexo-lock')) { setTimeout(function() { if (_abierta[d.n]) pasarPregunta(d); }, 1000); return; } // con el bloqueo de Nexbeat puesto, manda él
  var q = _nombre(d.nx), a = _tarjeta('nx-pasar-q'), fila = _el('div', 'nx-ask-actions'), no = _el('button', 'nx-btn nx-pasar-q-no', t('mv_c_no', 'No')), si = _el('button', 'nx-btn nx-btn-primary nx-pasar-q-si', t('mv_c_si', 'Sí, confirmo'));
  a.box.dataset.n = d.n;
  a.card.appendChild(_el('div', 'nx-ask-title', _pon(t('mv_c_t', '{name} quiere pasar su cuenta a otro teléfono'), q)));
  a.card.appendChild(_el('div', 'nx-ask-text', _pon(t('mv_c_p', '¿Estás con {name} o acabas de hablar por teléfono? Confirma solo si lo sabes seguro: quien tenga su teléfono sin permiso se llevaría su cuenta y sus chats.'), q)));
  var va = function(x) { return function() { si.disabled = no.disabled = true; pasarContesta(_ent(), d.n, x).then(function(r) { delete _abierta[d.n]; a.box.remove(); if (r === 'vencio') _avisa(d.nx, '', t('mv_c_tarde', 'Esta petición ya venció.')); else if (r === 'si') _avisa(d.nx, '', _pon(t('mv_c_listo', 'Listo. {name} ya puede seguir en su teléfono.'), q)); }, function() { a.box.remove(); }); }; };
  no.onclick = va(false); si.onclick = va(true); fila.appendChild(no); fila.appendChild(si); a.card.appendChild(fila); document.body.appendChild(a.box);
  setTimeout(function() { if (a.box.isConnected && _abierta[d.n]) { delete _abierta[d.n]; a.box.remove(); } }, Math.max(0, d.hasta - Date.now()));
}
function _quita(n, dilo, nx) {
  delete _abierta[n];
  var b = document.getElementById('nx-pasar-q'); if (b && b.dataset.n === n) b.remove();
  if (dilo) _avisa(nx, '', _pon(t('mv_c_cancela', '{name} canceló: su cuenta no va a pasar a otro teléfono.'), _nombre(nx)));
}
function _notifica(d) { // con la app detrás no se ve la tarjeta
  var pl = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE;
  if (document.visibilityState !== 'hidden' || !pl || typeof pl.notifyMessage !== 'function') return;
  try { Promise.resolve(pl.notifyMessage({ chatId: 'nexo_fenix', name: 'Nexbeat', msgId: 'pasar_' + d.n.slice(0, 8), text: _pon(t('mv_c_t', '{name} quiere pasar su cuenta a otro teléfono'), _nombre(d.nx)), count: 1 })).catch(function() {}); } catch (e) {}
}
/** Lo que llega por el carril de Fénix ('ft') */
export function pasarEntra(ent, r) {
  return pasarLlega(ent, r, { pregunta: function(d) { _notifica(d); pasarPregunta(d); }, quita: function(n, dilo) { _quita(n, dilo, String(r.nx || '').toLowerCase()); } })
    .then(function(q) { if (!/^(pide|si|no|cancela|repetida)$/.test(q)) console.warn('[MOVE] Aviso de pasar la cuenta descartado: ' + q); return q; });
}
