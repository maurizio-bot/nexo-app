/**
 * F-196 (dueño 26-12): «Responder» y «Silenciar» en el aviso de un mensaje, sin abrir la app. El teléfono guarda lo tocado (cifrado y con el
 * id del mensaje ya fijado: AvisoBotones.kt) y avisa; aquí se cifra y sale como cualquier mensaje. Con la app cerrada o dormida lo manda el
 * teléfono en el momento (F-233, aviso_llaves.js) y aquí solo queda ponerlo en su chat, con el mismo id. Una sola vez: el teléfono lo borra cuando su chat ya está en el disco (mandaUna), y si la app muere antes, el mismo id no sale otra vez.
 */
import { mandaUna, programadoPuede, programadoSinSalir } from './programados.js';
import { textoDeGrupo } from './menciones.js';
import { setMutedHasta } from './chat_mute.js';
import { vaultLoadContacts, vaultFindContactByNexoId } from '../vault/vault_manager.js';

var _corre = false, _otra = false, _listo = false, _t = null, _leidos = {}, _fallos = 0;
function _pl() { var p = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE; return p && typeof p.avisoBotones === 'function' ? p : null; }

/** El chat de ahora: un contacto que reinstaló y se unió a su NEXO ID nuevo sigue siendo él, y su aviso podía ser del viejo. */
function _chat(id) {
  if (/^gr/.test(id) || vaultFindContactByNexoId(id)) return id;
  var c = vaultLoadContacts().filter(function(x) { return (x.antes || []).indexOf(id) >= 0; })[0];
  return c ? String(c.nexoId || c.deviceUUID).toLowerCase() : id;
}
function _hayChat(cid) {
  if (!/^gr/.test(cid)) return !!vaultFindContactByNexoId(cid);
  var b = window.bleInterface, g = b && b.groups && b.groups.get(cid); return !!g && !g.left;
}

/** true = ya la cuida su chat; 'no' = no puede salir: queda en la barra de su chat y el aviso lo dice; 'sin' = ni sale ni hay chat donde dejarla: la
 *  guarda el teléfono, que lo dice en el aviso; false = se vuelve a intentar. */
async function _responde(x) {
  var cid = _chat(x.chat);
  if (!_hayChat(cid)) return 'sin';
  if (!x.no && !_leidos[x.id] && window.NEXO_notifier) { _leidos[x.id] = 1; window.NEXO_notifier.contestado(cid, x.vistos, x.at); } // como al abrir el chat
  var t = /^gr/.test(cid) ? textoDeGrupo(cid, x.t, null, true) : x.t;
  if (x.no || !programadoPuede(cid)) return (await programadoSinSalir(cid, t, x.t, x.id)) && 'no'; // x.no: escrita con el teléfono bloqueado
  return mandaUna({ cid: cid, t: t, p: x.t, sid: x.id });
}

// F-233: en su trozo aparte, después de abrir: no hace falta para ver la lista (tope de 600 módulos al abrir, abreligero.js). Sin él, lo contestado sale al abrir la app
function _llaves(que) { import(/* webpackChunkName: "aviso-llaves" */ './aviso_llaves.js').then(function(m) { m[que](); }).catch(function(e) { console.warn('[AVISO] Llaves para contestar sin la app: ' + (e && e.name)); }); } // i18n-ok: registro

/** Recoge lo tocado y lo atiende en orden. Lo que falle sigue en el teléfono y se vuelve a intentar. */
export async function repasaAvisoBotones() {
  var p = _pl();
  if (!p || !_listo) return;
  if (_corre) { _otra = true; return; }
  _corre = true; _otra = false; clearTimeout(_t); _t = null;
  var falta = false;
  try {
    var l = await p.avisoBotones({}), mudos = [], espera = {};
    for (var m of (l && l.mudos) || []) { if (await setMutedHasta(_chat(m.chat), m.until)) mudos.push(m.id); else falta = true; }
    if (mudos.length) await p.avisoBotones({ mudosHechos: mudos });
    var sola = ((l && l.resp) || []).some(function(y) { return y.sale; });
    for (var x of (l && l.resp) || []) {
      if (x.di && !_hayChat(_chat(x.chat))) continue; // ya se dijo; espera por si el chat vuelve
      if (espera[x.chat]) continue; // la de antes de este chat no salió: esta no se le adelanta
      var ok = false;
      try { ok = await _responde(x); } catch (e) { console.warn('[AVISO] ' + x.id + ': ' + (e && e.name)); } // i18n-ok: registro, sin el texto
      if (!ok) { falta = espera[x.chat] = true; continue; }
      await p.avisoBotones(ok === 'sin' ? { sinChat: [x.id] } : ok === 'no' ? { noSalen: [x.id] } : { hechas: [x.id] });
      console.log('[AVISO] ' + x.id + (ok !== true ? ' escrito en el aviso no puede salir' : ' contestado desde el aviso')); // i18n-ok: registro
    }
    if (sola) _llaves('reponeLlaves'); // el teléfono gastó llaves
  } catch (e) { falta = true; console.warn('[AVISO] sin recoger: ' + (e && e.name)); } finally { _corre = false; } // i18n-ok: registro
  if (_otra) { repasaAvisoBotones(); return; }
  _fallos = falta ? _fallos + 1 : 0;
  if (falta) _t = setTimeout(repasaAvisoBotones, Math.min(60000, 5000 * _fallos));
}

/** listo = promesa: contactos, grupos y programados leídos. */
export function avisoBotonesInstala(listo) {
  var p = _pl();
  if (!p) return;
  try { p.addListener('onAvisoBoton', function() { repasaAvisoBotones(); }); } catch (e) {}
  document.addEventListener('visibilitychange', function() { if (document.visibilityState === 'visible') repasaAvisoBotones(); });
  Promise.resolve(listo).catch(function() {}).then(function() { _listo = true; repasaAvisoBotones(); setTimeout(function() { _llaves('avisoLlavesInstala'); }, 3000); });
}
