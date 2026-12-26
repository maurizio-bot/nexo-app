/**
 * busca_mio.js — F-165/F-166: lo mío que la parte nativa necesita para que me encuentren, también con la app cerrada: si aparezco, mi nombre, mi foto y las
 * bases de mi correo y mi número. Apagado (busca_puerto.js, que tiene el contrato de 'ajustes'). Sin pantallas.
 * Un solo ajuste, aparezco o no, para el correo y el número a la vez; de fábrica, todos aparecen (dueño 26-12).
 */
import { buscaOn, buscaPide } from './busca_puerto.js';
import { presenciaOn } from './presencia_viva.js';
import { myAvatar } from './avatar.js';

var KEY = 'nexo_busca_aparezco'; // '0' = no aparezco
var HECHAS = 'nexo_busca_bases'; // el mes y las clases cuyas bases ya tiene el nativo; nunca el correo, el número ni la base
var F8 = 10920, F4 = 5460; // en base64: 8.190 y 4.095 bytes

export function buscaAparezco() { try { return localStorage.getItem(KEY) !== '0'; } catch (e) { return true; } }
function _hechas(v) { try { if (v === undefined) return localStorage.getItem(HECHAS) || ''; if (v) localStorage.setItem(HECHAS, v); else localStorage.removeItem(HECHAS); } catch (e) {} return ''; }

/** Mi foto como la pide el formato: JPEG de 128 px que quepa en `max` (base64); '' = sin foto. */
export async function buscaFoto(max) {
  try {
    var img = myAvatar(); if (!img) return '';
    var im = new Image(); await new Promise(function(si, no) { im.onload = si; im.onerror = no; im.src = img; });
    var c = document.createElement('canvas'), l = Math.min(im.naturalWidth, im.naturalHeight); c.width = c.height = 128;
    c.getContext('2d').drawImage(im, (im.naturalWidth - l) / 2, (im.naturalHeight - l) / 2, l, l, 0, 0, 128, 128);
    for (var q = 0.85; q > 0.05; q -= 0.1) { var b = c.toDataURL('image/jpeg', q).split(',')[1] || ''; if (b && b.length <= (max || F8)) return b; }
  } catch (e) {}
  return '';
}

// De uno en uno, y cada envío lee el ajuste al salir: si no, uno empezado antes de «Dejar de aparecer» llegaría después y me volvería a encender
var _cola = Promise.resolve();
function _enCola(f) { var r = _cola.then(f); _cola = r.catch(function() {}); return r; }
function _manda(si, mas) { return buscaPide('ajustes', Object.assign({ a: si ? 1 : 0, en: presenciaOn() ? 1 : 0 }, mas || {})).then(function(r) { return !!r && r.ok === true; }); }

/** Aparecer o dejar de aparecer. Primero el nativo, que es quien contesta: decir «Nadie puede encontrarte» sin que lo haya guardado sería mentira. → ¿quedó? */
export function buscaAparecer(si) {
  return _enCola(async function() {
    if (!(await _manda(si))) return false;
    try { localStorage.setItem(KEY, si ? '1' : '0'); } catch (e) { return false; }
    _ultimo = ''; if (si) buscaMioPronto(); return true;
  });
}

function _mes() { return new Date().toISOString().slice(0, 7); }
/** Las del mes anterior (se escuchan los días de atrás), este y los 3 siguientes: con la app cerrada el nativo no puede calcularlas. */
async function _bases(mio) {
  var B = await import('../core/busca_datos.js'), h = new Date(), o = {};
  for (var c of ['correo', 'numero']) { if (!mio[c]) continue; o[c] = {};
    for (var i = -1; i < 4; i++) {
      var m = new Date(Date.UTC(h.getUTCFullYear(), h.getUTCMonth() + i, 1)).toISOString().slice(0, 10), b = await B.buscaBase(c, mio[c], m);
      o[c][m.slice(0, 7)] = Array.from(b, function(x) { return ('0' + x.toString(16)).slice(-2); }).join('');
      await new Promise(function(s) { setTimeout(s, 30); }); // cada una es pesada: que la pantalla respire
    } }
  return o;
}
var _ultimo = '', _reloj = null, _va = false, _otra = false;
async function _todo() {
  if (!buscaOn()) return; if (_va) { _otra = true; return; }
  _va = true;
  try { do {
    _otra = false; var ficha = null, bases = null, marca = '', mio = {};
    if (buscaAparezco()) {
      var e = await buscaPide('estado'); mio = (e && e.mio) || {};
      var cl = ['correo', 'numero'].filter(function(c) { return mio[c]; }); marca = cl.length ? _mes() + '|' + cl.join() : ''; if (!cl.length) _hechas('');
      if (marca && _hechas() !== marca) bases = await _bases(mio); // solo si faltan: son caras
      ficha = { nombre: (window.bleInterface || {}).localDeviceName || '', fotos: [] };
      for (var max of [F8, F4]) { var f = await buscaFoto(max); if (f && ficha.fotos.indexOf(f) < 0) ficha.fotos.push(f); }
    }
    await _enCola(async function() {
      var si = buscaAparezco(), mas = {};
      if (si && ficha) mas.ficha = ficha;
      if (si && bases) { var e2 = await buscaPide('estado'), m2 = (e2 && e2.mio) || {}; if (m2.correo !== mio.correo || m2.numero !== mio.numero) { _otra = true; return; } mas.bases = bases; } // eligió otro mientras se calculaban
      var s = JSON.stringify([si, presenciaOn(), mas]); if (s === _ultimo) return;
      if (await _manda(si, mas)) { _ultimo = bases ? JSON.stringify([si, presenciaOn(), { ficha: ficha }]) : s; if (mas.bases) _hechas(marca); } else _ultimo = '';
    });
  } while (_otra); } catch (x) { console.warn('[BUSCA] sin mandar lo mío: ' + ((x && x.name) || 'error')); } finally { _va = false; }
}
/** Todo lo mío, en un momento: al arrancar y con cada cambio (varios seguidos = un envío; sin nada nuevo, ninguno). */
export function buscaMioPronto() { if (!buscaOn()) return; clearTimeout(_reloj); _reloj = setTimeout(_todo, 400); }
/** Tras elegir la cuenta o el número: el nativo tiró las bases de lo anterior. */
export function buscaMioElegido() { _hechas(''); _ultimo = ''; buscaMioPronto(); }

var _puesto = false;
export function buscaMioPon() {
  if (!buscaOn() || _puesto) return; _puesto = true;
  ['nexo:me', 'nexo:presencia'].forEach(function(n) { window.addEventListener(n, buscaMioPronto); });
  window.addEventListener('nexo:avatar', function(e) { if (e && e.detail && e.detail.nx === 'me') buscaMioPronto(); });
  document.addEventListener('visibilitychange', function() { if (document.visibilityState === 'visible' && (!_ultimo || _hechas().slice(0, 7) !== _mes())) buscaMioPronto(); }); // no quedó, o cambió el mes
  buscaMioPronto();
}
