/**
 * busca_trato.js — F-165/F-166: la solicitud a alguien encontrado y su sí, entre la parte nativa (la guarda, la manda y recibe también con la app cerrada) y
 * la app, que tiene la llave de la cuenta (firma) y la bandeja. Apagado (busca_puerto.js). Sin pantallas: lo carga ble_links.js.
 * Lo que llega espera en el nativo hasta 'recogido', que solo se dice cuando de verdad quedó aquí o no toca que quede: lo frenado por la bandeja vuelve.
 */
import { t } from './i18n.js';
import { buscaOn, buscaPide, buscaOye, buscaAjustes } from './busca_puerto.js';
import { e2eMyPublicKey, e2eSign, initE2E } from '../vault/e2e_crypto.js';
import { _getBLEContacts, _normId, _safeDispatchEvent, _showToast } from './ble_helpers.js';
import { isBlocked } from './bloqueo.js';

var OTRA_MS = 60000; // lo que quedó sin recoger se vuelve a mirar
function _b64(u) { var s = ''; for (var i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s); }
function _de64(s) { return Uint8Array.from(atob(s), function(c) { return c.charCodeAt(0); }); }
async function _llave() { await initE2E(); return e2eMyPublicKey(); }
function _contacto(nx) { return _getBLEContacts().find(function(c) { return _normId(c.nexoId || c.deviceUUID) === nx; }); }

/** Mi foto como la pide el formato: JPEG de 128 px y 8 KB como mucho; '' = sin foto. */
async function _foto() {
  try {
    var img = buscaAjustes().foto ? (await import('./avatar.js')).myAvatar() : null; if (!img) return '';
    var im = new Image(); await new Promise(function(si, no) { im.onload = si; im.onerror = no; im.src = img; });
    var c = document.createElement('canvas'), l = Math.min(im.naturalWidth, im.naturalHeight); c.width = c.height = 128;
    c.getContext('2d').drawImage(im, (im.naturalWidth - l) / 2, (im.naturalHeight - l) / 2, l, l, 0, 0, 128, 128);
    for (var q = 0.85; q > 0.2; q -= 0.15) { var b = c.toDataURL('image/jpeg', q).split(',')[1] || ''; if (b && b.length <= 10920) return b; } // 10.920 en base64 = 8.190 bytes
  } catch (e) {}
  return '';
}
/** El nativo arma lo que hay que firmar, aquí se firma con la cuenta y él lo guarda: desde ahí sale aunque la app se cierre. */
async function _firmado(que, mas) {
  var r = await buscaPide(que, mas); if (!r || !r.ref || !r.dato) return r;
  var sg = await e2eSign(_de64(r.dato)); return sg ? buscaPide('firma', { ref: r.ref, sg: _b64(sg) }) : null;
}
/** Mandar la solicitud a la persona n de esa búsqueda. → { ok } o null. */
export async function buscaManda(ble, rid, n) {
  try { var k = await _llave(); return k ? await _firmado('manda', { rid: rid, n: n, k: k, nombre: ble.localDeviceName || '', foto: await _foto() }) : null; } catch (e) { return null; }
}
/** Mi sí a quien me buscó. 'ok' = guardado y sale solo; 'no está' = esa solicitud ya caducó en el nativo; '' = ahora no se pudo. */
export async function buscaAcepta(ble, suK) {
  try { var k = await _llave(), r = k ? await _firmado('acepta', { suK: suK, k: k, nombre: ble.localDeviceName || '' }) : null; return r && r.ok ? 'ok' : r && r.falta === 'solicitud' ? 'no está' : ''; } catch (e) { return ''; }
}
export function buscaNoAhora() { _showToast(t('bg_no_ahora', 'Ahora no se pudo. Prueba otra vez en un momento.'), 'info'); }

/** ¿Quedó? (el formato va en segundos y la bandeja en milisegundos) true = ya se puede dar por recogida. */
async function _solicitud(ble, x, nx) {
  var c = _contacto(nx), info = { id: nx, pk: x.k, name: String(x.nombre || '').replace(/[<>]/g, '').slice(0, 40), kind: 'req', sgOk: true, sgK: true, idk: true, ts: x.ts * 1000, bc: x.clase };
  if (c && !c.publicKey && c.rejectedKey !== x.k) { ble.addSharedContacts([{ nexoId: nx, name: '', publicKey: x.k, nt: 1 }], null); c = _contacto(nx); } // el ID sale de esa llave
  if (c && c.publicKey === x.k) { var s = await buscaAcepta(ble, x.k); if (!s) return false; ble._onNetRequest(info); return true; } // ya lo tengo: eso es mi sí
  ble._onNetRequest(info);
  return !!c || ble._reqStore('nexo_req_in').some(function(q) { return q.id === nx && q.pk === x.k; });
}
async function _correoVale(x) {
  var C = await import('../core/correo_google.js');
  for (var i = 0; i < 2; i++) {
    var g = await buscaPide('google', { nuevas: i }), p = await C.correoPrueba(x.jwt, { jwks: { keys: (g && g.keys) || [] }, aud: (g && g.aud) || '', pk: x.k, correo: x.valor, ahora: Date.now() });
    if (p.motivo !== 'kid') return p.ok ? 'sí' : 'no';
  }
  return ''; // aún no se tiene esa llave de Google: se vuelve a mirar
}
async function _acepto(ble, x, nx) {
  if (x.clase === 'correo') { var v = await _correoVale(x); if (!v) return false; if (v === 'no') { _showToast(t('bg_correo_no', 'No se pudo comprobar que este correo sea suyo'), 'info'); return true; } }
  if (isBlocked(nx)) return true; // lo bloqueé mientras se comprobaba
  var c = _contacto(nx), nombre = String(x.nombre || '').replace(/[<>]/g, '').slice(0, 40);
  if (c && c.publicKey) { if (c.publicKey !== x.k) ble._onNetRequest({ id: nx, pk: x.k, name: nombre, kind: 'acc', sgOk: true, sgK: true, idk: true, ts: x.ts * 1000 }); return true; } // otra llave: «clave cambiada», nunca se pisa
  ble.addSharedContacts([{ nexoId: nx, name: nombre, publicKey: x.k, nt: 1 }], null); if (!_contacto(nx)) return false;
  ['nexo_req_in', 'nexo_req_out'].forEach(function(q) { ble._reqSave(q, ble._reqStore(q).filter(function(y) { return y.id !== nx; })); });
  if (ble.net) ble.net.greet();
  _safeDispatchEvent('nexo:ble:reqAccepted', { id: nx, name: nombre }); return true;
}

var _va = false, _otra = false, _reloj = null;
/** Trae lo que la parte nativa recibió. Una a la vez. */
export async function buscaRecoge(ble) {
  if (!buscaOn() || !ble || !ble.localNexoId) return; if (_va) { _otra = true; return; }
  _va = true; var queda = false;
  try { do {
    _otra = false; queda = false; var r = await buscaPide('llegadas'), l = (r && Array.isArray(r.l) && r.l) || [];
    for (var i = 0; i < l.length; i++) { var x = l[i], nx = _normId(x.id), bien = false;
      try { bien = nx === _normId(ble.localNexoId) || isBlocked(nx) || await (x.acepta ? _acepto(ble, x, nx) : _solicitud(ble, x, nx)); } catch (e) { console.warn('[BUSCA] sin recoger: ' + ((e && e.name) || 'error')); }
      if (bien) await buscaPide('recogido', { ref: x.ref }); else queda = true; }
  } while (_otra); } finally { _va = false; }
  clearTimeout(_reloj); _reloj = queda ? setTimeout(function() { buscaRecoge(ble); }, OTRA_MS) : null;
}
/** Al arrancar la app, ya con el ID propio y los contactos; luego con cada aviso del nativo y al volver delante. */
export function buscaTratoPon(ble) {
  if (!buscaOn() || !ble || ble._buscaTrato) return; ble._buscaTrato = 1; var f = function() { buscaRecoge(ble); };
  buscaOye(f); document.addEventListener('visibilitychange', function() { if (document.visibilityState === 'visible') f(); }); f();
}
