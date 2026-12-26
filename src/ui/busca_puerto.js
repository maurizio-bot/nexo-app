/**
 * busca_puerto.js — F-165/F-166: el interruptor de código de «buscar por correo o número» y lo que las pantallas le piden a la parte nativa.
 * APAGADO: ninguna pantalla sale, no se carga nada y no se llama al nativo. No se enciende sin el sí del dueño.
 *
 * Contrato con el nativo, un solo método: NexoBLE.buscaGente({ que, … }) →
 *  que:'estado'  → { chip: bool, pais: 'MX', correo: bool, numero: bool }   chip = este teléfono puede buscar (sin él: aún no se sabe); correo/numero = ya se eligió con qué me encuentran
 *  que:'busca', clase, base (64 hex), mes ('AAAA-MM'), valor → { como: 'nueva'|'ya'|'pronto'|'mañana'|'otro mes'|'no aquí'|'no pudo', rid, faltaMs, mes }
 *  que:'lista'   → { l: [{ rid, clase, valor, hay: [{ n, nombre, foto (b64), cm, nm, enviada: bool }] }] }   las búsquedas abiertas
 *  que:'manda', rid, n, k (mi llave), nombre, foto (b64) → { ref, dato (b64, a firmar) } | { ok: true } si ya se mandó | { ok: false }
 *  que:'acepta', suK, k, nombre → { ref, dato } | { ok: false, falta: 'solicitud' (ya caducó) | 'testigo' (aún no se tiene el de Google) }
 *  que:'firma', ref, sg (b64, 64 bytes) → { ok: bool }   ya firmado: guardado, y sale aunque la app se cierre
 *  que:'llegadas' → { l: [{ ref, acepta: bool, clase, valor, id, k, nombre, foto, jwt, ts }] }   solicitudes y síes que la app aún no guardó
 *  que:'recogido', ref → { ok: bool }      ya está en la app
 *  que:'google', nuevas → { aud, keys: [] }   las llaves con que Google firma; nuevas = bajarlas otra vez. PUNTO DE CONEXIÓN: aud, el id de la consola
 *  que:'cierra', rid   → {}                deja de buscar
 *  que:'ajustes', a    → {}                lo elegido en «Que me encuentren»
 *  que:'elige', clase  → { ok: bool }      PUNTO DE CONEXIÓN con Google: la hoja de la cuenta ('correo') y la del número ('numero'). Falta la consola de Google.
 * Cuando llega una respuesta el nativo avisa con el evento 'buscaGente' y aquí se vuelve a pedir la lista.
 */
export var BUSCA_GENTE_ON = false;
export function buscaOn() { return BUSCA_GENTE_ON || (typeof window !== 'undefined' && window.NEXO_BUSCA_GENTE_ON === true); } // (perilla de las pruebas)

function _nativo() { return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }
/** null = no se pudo. Un fallo no va al registro: su texto podría traer el correo o el número. */
export function buscaPide(que, mas) {
  var pl = buscaOn() ? _nativo() : null;
  if (!pl || typeof pl.buscaGente !== 'function') return Promise.resolve(null);
  return Promise.resolve().then(function() { return pl.buscaGente(Object.assign({ que: que }, mas || {})); }).then(function(o) { return o || null; }, function() { return null; });
}
var _oyen = [], _oye = false;
export function buscaOye(f) {
  _oyen.push(f); if (_oye) return; var pl = _nativo(); if (!pl || typeof pl.addListener !== 'function') return; _oye = true;
  try { pl.addListener('buscaGente', function() { _oyen.forEach(function(g) { g(); }); }); } catch (e) { _oye = false; }
}

/** Lo que se teclea: { clase, valor } en su forma única, o null. La tabla de países y el cálculo de la llave se cargan al usarlos. */
export async function buscaLee(texto, pais) {
  var s = String(texto || '').trim(); if (!s) return null;
  if (s.indexOf('@') >= 0) { var c = (await import('../core/correo_google.js')).correoNorm(s); return c ? { clase: 'correo', valor: c } : null; }
  var n = (await import('../core/numero.js')).numeroNorm(s, pais || ''); return n ? { clase: 'numero', valor: n } : null;
}
/** La búsqueda. Si el teléfono corrigió la hora y ya es otro mes, la base se rehace con el suyo. */
export async function buscaHaz(q) {
  var B = await import('../core/busca_datos.js'), mes = new Date().toISOString().slice(0, 7), r = null;
  for (var i = 0; i < 2; i++) {
    var b = await B.buscaBase(q.clase, q.valor, mes + '-01'); // la base solo depende del mes
    r = await buscaPide('busca', { clase: q.clase, base: Array.from(b, function(x) { return ('0' + x.toString(16)).slice(-2); }).join(''), mes: mes, valor: q.valor });
    if (!r || r.como !== 'otro mes' || !/^\d{4}-\d\d$/.test(r.mes || '')) return r;
    mes = r.mes;
  }
  return r;
}

var KEY = 'nexo_busca_ajustes', DE_FABRICA = { porCorreo: 1, porNumero: 1, nombre: 1, foto: 1, correo: 0, numero: 0 }; // decidido por el dueño
export function buscaAjustes() {
  var g = {}; try { g = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) {}
  var o = {}; Object.keys(DE_FABRICA).forEach(function(k) { o[k] = g[k] === 0 || g[k] === 1 ? g[k] : DE_FABRICA[k]; }); return o;
}
export function buscaAjusta(k, v) {
  var o = buscaAjustes(); o[k] = v ? 1 : 0; try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) {}
  return buscaPide('ajustes', { a: o });
}
