/**
 * wifi_tarjeta.js — F-140 (dueño 24-12: «que nos diga el otro teléfono tiene Wi-Fi apagado, pídele que lo prenda»).
 * Al mandar (o ir a adjuntar) un archivo a alguien que está cerca por Bluetooth, si el camino rápido no se puede, una tarjeta en ESE chat
 * dice por qué y da cómo resolverlo. Se queda mientras dure y se quita sola. Una sola para Wi-Fi Direct y Wi-Fi Aware, sin nombrarlos.
 *   yo        mi Wi-Fi está apagado          → «Encender» (panel de Wi-Fi de Android: una app no puede encenderlo sola desde Android 10)
 *   otro      el suyo está apagado           → «Pedirle que lo encienda»
 *   mudo      no contestó                    → «Reintentar»
 *   permiso   aquí falta «Dispositivos cercanos» → «Dar permiso» · permiso_otro: le falta a él
 *   pide      (en el otro teléfono) quiere mandarte un archivo y tu Wi-Fi está apagado → «Encender»
 * Pedirlo va por Bluetooth en el aviso «ws» de siempre (una versión anterior solo lee cómo está mi Wi-Fi):
 *   { type:'ws', on, pe:1 } ¿lo enciendes? · { on, pd:1 } se lo he enseñado
 * Solo se pide a quien dice entenderlo (kx «wp»). Quien lo recibe lo enseña solo si es un contacto suyo, no bloqueado, con enlace directo, y
 * como mucho una vez cada PIDE_CADA_MS por contacto. El texto lo pone cada teléfono: por el aire no viaja ninguno.
 */
import { nombreO } from './i18n.js'; // F-222
import { ocultoMudo } from './chats_ocultos.js'; // D-11
import { t } from './i18n.js';
import { isBlocked } from './bloqueo.js';
import { vaultLoadContacts } from '../vault/vault_manager.js';
import { subeArchivos } from './wd_sube.js';

export var PIDE_CADA_MS = 10 * 60000; // quien recibe: entre una tarjeta y la siguiente del mismo contacto
var PEDIR_MS = 60000;                 // quien pide: entre un pedido y el siguiente
var RESPUESTA_MS = 8000;              // lo que se espera a que el otro diga que lo enseñó
var ICONO = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M2 9a14.5 14.5 0 0 1 20 0"/><circle cx="12" cy="19.5" r=".6"/>';
var TACHA = '<path d="M3 3l18 18"/>';

// ¿Chat silenciado? Lo pone main.js: importarlo aquí hacía que el transporte (wifi_direct.js) cargara la interfaz entera (calidad.js)
var _callado = function() { return false; };
export function fijaCallado(fn) { _callado = fn; }
function _nid(id) { return (id || '').toString().toLowerCase().trim(); }
function _plugin() { return (typeof window !== 'undefined' && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }
function _nombre(nx) {
  var c = (vaultLoadContacts() || []).find(function(x) { return _nid(x.nexoId || x.deviceUUID) === nx; });
  return nombreO(c && c.name);
}
// La barra de escribir es fija y tapa lo que haya detrás: la tarjeta va dentro, encima de ella, y el chat le deja sitio (chat_actions.js)
function _sitio() { try { window.dispatchEvent(new CustomEvent('nexo:barras')); } catch (e) {} }
function _el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }

export class WifiTarjeta {
  constructor(wd) {
    this.wd = wd;
    this.chat = '';           // contacto del chat abierto
    this.hoy = new Map();     // nexoId → { m: motivo, grande, pedido: ''|'va'|'si'|'no' }
    this.sabe = new Set();    // nexoIds que entienden el pedido (kx wp)
    this.pedidoAt = {};       // nexoId → cuándo se lo pedí
    this.vistoAt = {};        // nexoId → cuándo enseñé su pedido aquí
    var self = this;
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
    window.addEventListener('nexo:ble:openChat', function(e) {
      var d = (e && e.detail) || {}, c = d.contact || {};
      self._salir();
      self.chat = d.transport === 'group' ? '' : _nid(d.contactId || c.nexoId || c.deviceUUID);
      self.pinta();
    });
    window.addEventListener('nexo:ble:closeChat', function() { self._salir(); self.pinta(); });
    window.addEventListener('nexo:adjuntar', function() { self._alAdjuntar(); });
    window.addEventListener('nexo:ble:fileComplete', function(e) { var nx = _nid(e && e.detail && e.detail.senderNexoId), o = self.hoy.get(nx); if (o && o.m === 'pide') { self.quita(nx); self._quitaAviso(nx); } });
    if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('visibilitychange', function() { if (document.visibilityState !== 'hidden') self._alVolver(); });
    window.addEventListener('nexo:block', function(e) { var nx = _nid(e && e.detail && e.detail.id); if (nx && isBlocked(nx)) self.quita(nx); });
  }

  // Al salir del chat se olvida lo que decía (solo sale al adjuntar o mandar); lo que me pidieron sigue hasta que lo vea
  _salir() { var o = this.hoy.get(this.chat); if (o && o.m !== 'pide') this.hoy.delete(this.chat); this.chat = ''; }

  // «Adjuntar» con alguien cerca, sin otro camino rápido y con uno de los dos Wi-Fi apagado
  _alAdjuntar() {
    var self = this, nx = this.chat, wd = this.wd;
    if (!nx || !wd.supported() || !wd.peers.has(nx)) return;
    wd._refreshStatus().then(function() {
      var dev = wd._btDev(nx);
      if (self.chat !== nx || !dev || !wd._directReady(dev) || wd.listo._otroCamino(nx)) return;
      if (wd.status && wd.status.wifiOn === false) self.noPudo(nx, 'yo'); else if (wd._peerOff(nx)) self.noPudo(nx, 'otro');
    }).catch(function() {});
  }

  // Un archivo no pudo ir por el camino rápido con nx. Devuelve si lo dice la tarjeta (solo con su chat abierto)
  noPudo(nx, motivo, grande) {
    nx = _nid(nx);
    if (!nx || nx !== this.chat || isBlocked(nx)) return false;
    var o = this.hoy.get(nx);
    if (o && o.m === motivo) { if (!!grande === !!o.grande) return true; o.grande = !!grande; }
    else this.hoy.set(nx, { m: motivo, grande: !!grande, pedido: '' });
    this.pinta();
    return true;
  }
  entiende(nx, si) { nx = _nid(nx); if (si) this.sabe.add(nx); else this.sabe.delete(nx); }
  quita(nx, motivos) {
    var o = this.hoy.get(_nid(nx));
    if (!o || (motivos && motivos.indexOf(o.m) < 0)) return;
    this.hoy.delete(_nid(nx)); this.pinta();
  }
  // Un archivo sí salió por el camino rápido
  bien(nx) { this.quita(nx, ['yo', 'otro', 'mudo', 'permiso', 'permiso_otro']); }

  // Al volver a la app Android entrega juntos los avisos atrasados («apagado» y «encendido» en el mismo ms, diagnóstico 24-12): un «apagado» se
  // comprueba antes de creerlo y de decírselo a los de cerca
  avisoMiWifi(on) {
    var wd = this.wd;
    if (on) { wd._onMyWifi(true); return; }
    _plugin().wifiDirectStatus().catch(function() { return null; }).then(function(st) { if (st && st.wifiOn === true) console.log('[WIFI-DIRECT] Aviso atrasado de Wi-Fi apagado: está encendido'); else wd._onMyWifi(false); }); // i18n-ok: registro
  }
  // Mi Wi-Fi o el suyo cambió: la tarjeta sobra y lo que va por Bluetooth, haya tarjeta o no, pasa al camino rápido si aún compensa
  miWifi(on, cambio) {
    var self = this;
    if (cambio) this._enlace(on); // F-255
    if (!on) return;
    Array.from(this.hoy.keys()).forEach(function(nx) {
      var m = self.hoy.get(nx).m;
      if (m === 'yo' || m === 'pide') self.quita(nx);
      if (m === 'pide') self._quitaAviso(nx);
    });
    if (cambio) this.wd.peers.forEach(function(nx) { subeArchivos(self.wd, nx); });
  }
  suWifi(nx, on, estaba) { if (!on) return; this.quita(nx, ['otro']); if (estaba) { this._enlace(true); subeArchivos(this.wd, nx); } }
  _enlace(on) { var b = this.wd.ble, k = b && b.caminos; if (k && k.enlace) k.enlace.wifiListo(on); } // en una llamada, el enlace sube solo
  // De vuelta en la app: ¿ya dio el permiso?
  _alVolver() {
    var self = this, wd = this.wd, hay = Array.from(this.hoy.keys()).filter(function(k) { return self.hoy.get(k).m === 'permiso'; });
    if (!hay.length) return;
    wd._statusAt = 0;
    wd._refreshStatus().then(function(st) { if (st && st.granted) hay.forEach(function(nx) { self.quita(nx, ['permiso']); subeArchivos(wd, nx); }); });
  }

  // ----- pedírselo -----
  pedir(nx) {
    var self = this, o = this.hoy.get(nx), dev = this.wd._btDev(nx);
    if (!o || o.m !== 'otro' || o.pedido === 'va') return;
    if (Date.now() - (this.pedidoAt[nx] || 0) < PEDIR_MS) { o.pedido = 'si'; this.pinta(); return; }
    var no = function() { if (o.pedido === 'va') { o.pedido = 'no'; self.pinta(); } };
    o.pedido = 'va'; this.pinta();
    if (!dev || !this.wd._directReady(dev)) { no(); return; }
    setTimeout(no, RESPUESTA_MS);
    this.wd.listo._ws(dev, { pe: 1 });
  }
  // Lo que trae un «ws» sobre esto. nx = el contacto del ENLACE por el que llegó, no el que diga el paquete
  recibe(p, deviceId, nx) {
    var self = this, wd = this.wd, b = wd.ble;
    nx = _nid(nx);
    if (!nx || (p.pe !== 1 && p.pd !== 1)) return;
    if (p.pd === 1) { var o = this.hoy.get(nx); if (o && o.pedido) { o.pedido = 'si'; this.pedidoAt[nx] = Date.now(); this.pinta(); } return; }
    if (wd._notDirect(deviceId) || !(typeof b._contactKey === 'function' && b._contactKey(nx)) || isBlocked(nx)) return;
    wd._statusAt = 0; // cómo está de verdad ahora: si ya está encendido, el aviso de vuelta se lo dice y no se enseña nada
    wd._refreshStatus().then(function(st) {
      if (st && st.wifiOn === false && Date.now() - (self.vistoAt[nx] || 0) >= PIDE_CADA_MS) {
        self.vistoAt[nx] = Date.now();
        var mia = { m: 'pide', pedido: '' };
        self.hoy.set(nx, mia); setTimeout(function() { if (self.hoy.get(nx) === mia) self.quita(nx); }, PIDE_CADA_MS);
        self.pinta(); self._aviso(nx);
      }
      wd.listo._ws(deviceId, { pd: 1 });
    }).catch(function() {});
  }
  // Con la app fuera de la pantalla, el aviso del teléfono: abre ese chat, donde está la tarjeta con «Encender»
  _aviso(nx) {
    var pl = _plugin();
    if (typeof document === 'undefined' || document.visibilityState !== 'hidden' || !pl || typeof pl.notifyMessage !== 'function' || _callado(nx) || ocultoMudo(nx)) return;
    try { pl.notifyMessage({ chatId: nx, name: _nombre(nx), msgId: 'wifi_' + nx, text: t('wt_pide_aviso', 'Quiere mandarte un archivo. Enciende tu Wi-Fi para recibirlo más rápido.'), count: 1 }).catch(function() {}); } catch (e) {}
  }
  _quitaAviso(nx) { var pl = _plugin(); if (pl && typeof pl.dropMsgNotification === 'function') try { pl.dropMsgNotification({ msgId: 'wifi_' + nx, from: nx }).catch(function() {}); } catch (e) {} }

  reintentar(nx) {
    var wd = this.wd, b = wd.ble, bf = b && b.bigFiles;
    this.quita(nx);
    wd._perdona(nx);
    if (b && b.caminos && b.caminos.aw) b.caminos.aw.perdona(nx);
    if (bf && bf._wait) Object.keys(bf._wait).forEach(function(id) { var c = bf.st && bf.st[id]; if (c && c.state === 'waitwifi' && _nid(c.nx) === nx) bf.retryNow(nx, id); });
    subeArchivos(wd, nx, true);
  }
  _abre(que) { var pl = _plugin(); if (pl && typeof pl.openAlertSetting === 'function') try { pl.openAlertSetting({ what: que }).catch(function() {}); } catch (e) {} }

  // ----- la tarjeta -----
  _textos(nx, o) {
    var self = this, n = _nombre(nx), con = function(k, d) { return t(k, d).replace('{name}', function() { return n; }); };
    var espera = o.grande ? t('wt_espera', 'El archivo espera y sale solo cuando se encienda. No hace falta internet.') : '';
    if (o.m === 'yo') return { t: t('wt_yo_t', 'Tu Wi-Fi está apagado'), s: espera || t('wt_yo_s', 'Enciéndelo y los archivos saldrán más rápido. No hace falta internet.'), b: t('wt_encender', 'Encender'), go: function() { self._abre('wifi'); } };
    if (o.m === 'pide') return { t: con('wt_pide_t', '{name} quiere mandarte un archivo'), s: t('wt_pide_s', 'Tu Wi-Fi está apagado. Enciéndelo para recibirlo más rápido; no hace falta internet.'), b: t('wt_encender', 'Encender'), go: function() { self._abre('wifi'); } };
    if (o.m === 'permiso') return { t: t('wt_perm_t', 'Falta un permiso para mandar rápido'), s: t('wt_perm_s', 'Permite «Dispositivos cercanos» a Nexbeat.'), b: t('wt_perm_b', 'Dar permiso'), go: function() { self._abre('app'); } };
    if (o.m === 'permiso_otro') return { t: con('wt_permo_t', 'A {name} le falta dar un permiso'), s: t('wt_permo_s', 'Pídele que permita «Dispositivos cercanos» a Nexbeat en los ajustes de su teléfono.') };
    if (o.m === 'mudo') return { t: con('wt_mudo_t', 'El teléfono de {name} no contestó'), s: t('wt_mudo_s', 'Acerquen los teléfonos y prueba otra vez. El archivo no se pierde.'), b: t('wt_reintentar', 'Reintentar'), go: function() { self.reintentar(nx); } };
    var r = { t: con('wt_otro_t', 'El Wi-Fi de {name} está apagado'), s: espera || t('wt_otro_s', 'Si lo enciende, los archivos llegarán más rápido. No hace falta internet.') };
    if (!this.sabe.has(nx)) return r;
    if (o.pedido === 'si') { r.s = t('wt_pedido', 'Ya se lo pedimos. En cuanto lo encienda, sigue solo.'); return r; }
    if (o.pedido === 'no') r.s = t('wt_no_llego', 'No le llegó el aviso. Prueba otra vez.');
    r.b = o.pedido === 'va' ? t('wt_pidiendo', 'Pidiendo…') : t('wt_pedir', 'Pedirle que lo encienda'); r.off = o.pedido === 'va';
    r.go = function() { self.pedir(nx); };
    return r;
  }
  pinta() {
    if (typeof document === 'undefined') return;
    var self = this, viejo = document.getElementById('nx-wifi-card'), nx = this.chat && this.hoy.has(this.chat) ? this.chat : '';
    if (!nx) this.hoy.forEach(function(o, k) { if (o.m === 'pide') nx = k; }); // lo que me piden se ve también fuera de su chat
    var dentro = viejo && !viejo.classList.contains('flota');
    if (viejo) viejo.remove();
    var o = nx && this.hoy.get(nx), ia = document.getElementById('input-area');
    if (!o) { if (dentro) _sitio(); return; }
    var x = this._textos(nx, o), c = _el('div', nx === this.chat ? '' : 'flota'); c.id = 'nx-wifi-card'; c.dataset.m = o.m;
    c.setAttribute('role', 'status');
    var ic = _el('span', 'ic'); ic.innerHTML = ICONO + (o.m === 'yo' || o.m === 'otro' || o.m === 'pide' ? TACHA : '') + '</svg>';
    var tx = _el('div', 'tx'); tx.append(_el('div', 'tt', x.t), _el('div', 'ts', x.s));
    var no = _el('button', 'no', '×'); no.type = 'button'; no.setAttribute('aria-label', t('wt_cerrar', 'Cerrar'));
    no.onclick = function() { self.quita(nx); };
    c.append(ic, tx, no);
    if (x.b) { var b = _el('button', 'si', x.b); b.type = 'button'; b.disabled = !!x.off; b.onclick = x.go; c.appendChild(b); }
    if (nx === this.chat && ia) ia.appendChild(c); else document.body.appendChild(c);
    _sitio();
  }
}
