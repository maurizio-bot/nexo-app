/**
 * F-233 (dueño 27-12: lo contestado desde la notificación «se tiene que enviar en el mismo momento y no hasta que se abra la app»): LO QUE EL TELÉFONO
 * NECESITA PARA CONTESTAR SIN LA APP (RespLlaves.kt).
 * De cada chat reciente se apartan unas pocas llaves de mensaje de UN solo uso (ratchetReserva: la cadena avanza y se guarda antes de darlas, así
 * que aquí ya no se pueden volver a usar) y se dan con lo que no cambia del sobre. El teléfono dice cuántas le quedan; solo se repone lo que falta.
 * No se le da ninguna sesión ni la clave de identidad: con esto solo puede cifrar esos pocos mensajes.
 * De quien ya no se le puede escribir (bloqueado, eliminado, clave sin aceptar, sesión nueva) no se nombra nada, y el teléfono borra las suyas.
 */
import { _getBLEContacts, _netHeld, _normId } from './ble_helpers.js';
import { isBlocked, puedeSalir } from './bloqueo.js';
import { sinMi } from './sin_mi.js';
import { readReceiptsOn } from './chat_state.js';
import { ratchetInit, ratchetReserva, ratchetSesionDe } from '../vault/e2e_ratchet.js';

var CADA = 6, MINIMO = 3;                         // por contacto: se llena hasta 6 cuando bajan de 3 (no en cada mensaje)
var VIEJA_MS = 3 * 86400000;                      // las de hace más de 3 días se cambian por otras (en el teléfono caducan a los 7)
var CHATS = 40, GRUPOS = 15, TOTAL = 150, RECIENTE = 30 * 86400000;
var _corre = false, _otra = false, _t = null;
function _pl() { var p = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE; return p && typeof p.avisoBotones === 'function' ? p : null; }
function _vivo(t) { return Date.now() - (Number(t) || 0) < RECIENTE; }

/** A quién se le podría contestar: { nx: su ficha } y los grupos con a quién va cada copia. */
function _quienes(b) {
  var c = {}, g = {}, n = 0, gs = b.groups;
  var pon = function(x) { var nx = _normId(x.nexoId || x.deviceUUID); if (c[nx]) return true; if (n >= TOTAL) return false; c[nx] = x; n++; return true; };
  var sirve = function(x) { return !!x && !!x.publicKey && x.proto === 2 && !x.pendingKey && !_netHeld(x) && !isBlocked(_normId(x.nexoId || x.deviceUUID)) && !!ratchetSesionDe(x.nexoId || x.deviceUUID, x.publicKey); };
  var todos = _getBLEContacts() || [];
  todos.filter(function(x) { var nx = _normId(x.nexoId || x.deviceUUID); return _vivo(x.lastMessageAt) && sirve(x) && !sinMi(nx) && puedeSalir(nx, ''); })
    .sort(function(x, y) { return y.lastMessageAt - x.lastMessageAt; }).slice(0, CHATS).forEach(pon);
  var solos = Object.assign({}, c);
  (gs && typeof gs.all === 'function' ? gs.all() : []).filter(function(x) { return _vivo(x.lastMessageAt) && gs.canWrite(x.id); })
    .sort(function(x, y) { return y.lastMessageAt - x.lastMessageAt; }).slice(0, GRUPOS).forEach(function(x) {
      var yo = _normId(b.localNexoId), otros = (x.members || []).map(_normId).filter(function(nx) { return nx !== yo; });
      otros.forEach(function(nx) { var f = todos.find(function(y) { return _normId(y.nexoId || y.deviceUUID) === nx; }) || gs.miembroDe(nx); if (sirve(f)) pon(f); });
      var e = gs._sobreTexto(x, '', '', { n: x.name, m: x.members.slice() }, null, null); delete e.c; delete e.i; // lo escrito y su id los pone el teléfono
      g[x.id] = { e: e, to: otros }; // todos: si a alguno no se le puede cifrar aquí, el aviso no dice que ya salió
    });
  return { c: c, g: g, solos: solos };
}

/** Repone lo que falte. Nunca falla hacia fuera: sin esto, lo contestado sale al abrir la app, como antes. */
export async function reponeLlaves() {
  var p = _pl(), b = window.bleInterface;
  if (!p || !b || !b.localNexoId) return;
  if (_corre) { _otra = true; return; }
  _corre = true; _otra = false;
  try {
    await ratchetInit();
    var st = await p.avisoBotones({}), quedan = st && st.quedan;
    if (!quedan) return; // versión anterior de la parte nativa
    var q = _quienes(b), pide = [], c = {}, cambia = {}, net = b.net, ahora = Date.now();
    Object.keys(q.c).forEach(function(nx) {
      var ik = q.c[nx].publicKey, y = quedan[nx], n = y && y.ik === ik && y.sid === ratchetSesionDe(nx, ik) ? Number(y.n) || 0 : 0;
      if (n && !(Date.now() - Number(y.t) < VIEJA_MS)) { n = 0; cambia[nx] = 1; }
      if (n < MINIMO) pide.push({ nx: nx, ik: ik, n: CADA - n });
    });
    var nuevas = pide.length ? await ratchetReserva(pide) : {};
    Object.keys(q.c).forEach(function(nx) {
      var x = q.c[nx], r = nuevas[nx], y = quedan[nx], peer = net && net.peers && net.peers.get(nx), mf = '';
      if (!r && !y) return;
      try { mf = (q.solos[nx] || !b.miembroDe(nx)) && net && typeof net._myWakeFor === 'function' ? net._myWakeFor(nx) || '' : ''; } catch (e) {}
      c[nx] = { ik: x.publicKey, sid: r ? r.sid : y.sid, wk: (peer && peer.fcmToken) || '', mf: mf.indexOf('s2.') === 0 ? mf : '',
        mas: r ? r.es.map(function(e) { return { h: e.h, k: e.k, q: b.getNextSeq(), t: ahora }; }) : [] };
      if (r) { c[nx].ad = r.ad; if (cambia[nx]) c[nx].nuevo = 1; }
    });
    await p.avisoBotones({ llaves: { yo: b.localNexoId, nom: b.localDeviceName || 'Nexo Device', leer: readReceiptsOn() ? 1 : 0, c: c, g: q.g } });
    if (pide.length) console.log('[AVISO] Llaves para contestar sin la app: ' + Object.keys(nuevas).length + ' contacto(s) repuestos de ' + Object.keys(c).length); // i18n-ok: registro
  } catch (e) { console.warn('[AVISO] Llaves para contestar sin la app: ' + (e && (e.code || e.name))); } // i18n-ok: registro
  finally { _corre = false; if (_otra) reponeLlaves(); }
}

/** Un poco después de arrancar (lo llama aviso_botones.js) y cada vez que la app se oculta, que es cuando pueden hacer falta. */
export function avisoLlavesInstala() {
  document.addEventListener('visibilitychange', function() { if (document.visibilityState === 'hidden') reponeLlaves(); });
  // bloqueado, eliminado o con otra clave: las suyas se borran del teléfono ya, no la próxima vez que la app se oculte
  ['nexo:block', 'nexo:ble:contactRemoved', 'nexo:e2e:key'].forEach(function(n) { window.addEventListener(n, function() { if (!_t) _t = setTimeout(function() { _t = null; reponeLlaves(); }, 400); }); });
  reponeLlaves();
}
