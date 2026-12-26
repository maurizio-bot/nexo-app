/**
 * F-196 (dueño 26-12): «Responder» y «Silenciar» en el aviso de un mensaje, sin abrir la app. El teléfono guarda lo tocado (cifrado y con el
 * id del mensaje ya fijado: AvisoBotones.kt) y avisa; aquí se cifra y sale como cualquier mensaje. Con la app cerrada del todo espera a que se
 * abra. Una sola vez: el teléfono lo borra cuando su chat ya está en el disco (mandaUna), y si la app muere antes, el mismo id no sale otra vez.
 */
import { mandaUna, programadoPuede, programadoSinSalir } from './programados.js';
import { textoDeGrupo } from './menciones.js';
import { setMutedHasta } from './chat_mute.js';

var _corre = false, _otra = false, _listo = false, _t = null, _leidos = {};
function _pl() { var p = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE; return p && typeof p.avisoBotones === 'function' ? p : null; }

async function _responde(x) {
  if (!_leidos[x.id] && window.NEXO_notifier) { _leidos[x.id] = 1; window.NEXO_notifier.contestado(x.chat, x.vistos, x.at); } // como al abrir el chat
  var t = /^gr/.test(x.chat) ? textoDeGrupo(x.chat, x.t, null, true) : x.t;
  if (!programadoPuede(x.chat)) return programadoSinSalir(x.chat, t, x.t, x.id);
  return mandaUna({ cid: x.chat, t: t, p: x.t, sid: x.id });
}

/** Recoge lo tocado y lo atiende en orden. Lo que falle sigue en el teléfono y se vuelve a intentar. */
export async function repasaAvisoBotones() {
  var p = _pl();
  if (!p || !_listo) return;
  if (_corre) { _otra = true; return; }
  _corre = true; _otra = false; clearTimeout(_t); _t = null;
  var falta = false;
  try {
    var l = await p.avisoBotones({}), hechas = [], mudos = [];
    for (var m of (l && l.mudos) || []) { if (await setMutedHasta(m.chat, m.until)) mudos.push(m.id); else falta = true; }
    if (mudos.length) await p.avisoBotones({ mudosHechos: mudos });
    for (var x of (l && l.resp) || []) {
      var ok = false; hechas = [];
      try { ok = await _responde(x); } catch (e) { console.warn('[AVISO] ' + x.id + ': ' + (e && e.name)); } // i18n-ok: registro, sin el texto
      if (!ok) { falta = true; continue; }
      hechas.push(x.id); await p.avisoBotones({ hechas: hechas });
      console.log('[AVISO] ' + x.id + ' contestado desde el aviso'); // i18n-ok: registro
    }
  } catch (e) { falta = true; console.warn('[AVISO] sin recoger: ' + (e && e.name)); } finally { _corre = false; } // i18n-ok: registro
  if (_otra) { repasaAvisoBotones(); return; }
  if (falta) _t = setTimeout(repasaAvisoBotones, 5000);
}

/** listo = promesa: contactos, grupos y programados leídos. */
export function avisoBotonesInstala(listo) {
  var p = _pl();
  if (!p) return;
  try { p.addListener('onAvisoBoton', function() { repasaAvisoBotones(); }); } catch (e) {}
  document.addEventListener('visibilitychange', function() { if (document.visibilityState === 'visible') repasaAvisoBotones(); });
  Promise.resolve(listo).catch(function() {}).then(function() { _listo = true; repasaAvisoBotones(); });
}
