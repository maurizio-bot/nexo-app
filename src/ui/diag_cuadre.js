/**
 * NEXO — CUADRE DE TRANSPORTE por contacto (dueño 01-12: «que revisar los diagnósticos sea aburrido porque no pasa nada»;
 * plan docs/DIAG_TRANSPORTE_PLAN.md §1, §2, §5 y §7). PORQUÉ: el diagnóstico tiene que DECIR, arriba y en una línea por contacto,
 * si algo se perdió, se repitió, tardó o quedó sin salir, sin leer 40 KB de registro.
 * Por contacto y por día (hora local): salieron (textos/archivos) · con ✓✓ · pendientes (el más viejo) · fallidos · llegaron
 * (textos/archivos) · repetidos descartados · por camino (salida/llegada) · PERDIDOS comprobados por la sincronía S1 (ble_sync.js:
 * un mensaje que el otro tenía con ✓✓ y ya no tiene). Lo que no cuadra lleva ⚠.
 * Una pérdida comprobada es el síntoma «perdido_recuperado» (lo dispara el AUTOR, que es quien lo reenvía: una vez por pérdida).
 * Sin contenido ni nombres más allá de los del diagnóstico: solo ids cortos y cuentas. Se guarda en localStorage (sobrevive al
 * reinicio de la app); lo abierto de otros días se arrastra hasta OPEN_DAYS.
 */
import * as etapas from '../core/ruta/etapas_archivo.js'; // M1 (paquete multimedia): tiempos y causas por etapa de cada archivo
var KEY = 'nexo_cuadre', OPEN_MAX = 300, OPEN_DAYS = 3, OLD_MS = 30 * 60 * 1000, LOST_EV = 5, WF_MAX = 500, DIF_MAX = 20, DIF_MS = 3 * 86400000;
var _naci = Date.now(); // F-245: cuándo se abrió la app (esta página)
var _s = null, _fileIds = new Set(), _sentIds = new Set(), _dirty = false;
var FX_MAX = 15, FX_STUCK_MS = 10 * 60 * 1000, _ctx = { nxOf: null, via: null };
/** diag_state da cómo saber a quién va un id y por dónde se llega ahora a un contacto (sin importar ble_interface aquí). */
export function cuadreSetCtx(nxOf, via) { _ctx.nxOf = nxOf; _ctx.via = via; }
function _ctxNx(id) { try { return _ctx.nxOf ? String(_ctx.nxOf(id) || '') : ''; } catch (e) { return ''; } }
function _ctxVia(nx) { try { return nx && _ctx.via ? String(_ctx.via(nx) || '?') : '?'; } catch (e) { return '?'; } }
// Archivos (plan §3): cada envío con su camino al empezar y al terminar, reanudaciones, fallos y si quedó a medias
function _fx(id, create) {
  var s = _today(); s.fx = s.fx || [];
  for (var i = 0; i < s.fx.length; i++) if (s.fx[i].id === id) return s.fx[i];
  if (!create) return null;
  var o = s.open[id], nx = (o && o[0]) || _ctxNx(id), r = { id: id, nx: nx, t0: Date.now(), v0: _ctxVia(nx), st: 'sending', fails: 0, res: 0, pct: 0 };
  s.fx.push(r); if (s.fx.length > FX_MAX) s.fx.shift();
  return r;
}
function _fxEvent(id, status, pct) {
  var r = _fx(id, status === 'sending');
  // 14-12 (c): el ✓/✓✓ que llega por cuadreStatus o por el almacén (no por fileProgress) también cierra la etapa (líneas ARCH);
  // si no, la etapa seguía «se quedó en N % por sin avanzar» con el archivo ya entregado. Si ya cerró, etapas no repite.
  if (status === 'sent' || status === 'delivered' || status === 'read') { try { etapas.progreso(id, { status: status, nx: (r && r.nx) || _ctxNx(id) }); } catch (eE) {} }
  if (!r) return;
  if (!r.nx) r.nx = _ctxNx(id);
  if (typeof pct === 'number' && pct > r.pct) r.pct = pct;
  if (status === 'failed') { if (r.st !== 'failed') r.fails++; r.st = 'failed'; }
  else if (status === 'sending') { if (r.st === 'failed') r.res++; if (r.st !== 'delivered' && r.st !== 'read') r.st = 'sending'; }
  else if ((status === 'delivered' || status === 'read' || status === 'sent') && !r.t1) { r.t1 = Date.now(); r.v1 = _ctxVia(r.nx); r.st = status; }
  else if ((status === 'delivered' || status === 'read') && r.st === 'sent' && !r.t2) { r.t2 = Date.now(); r.st = status; } // ✓✓ tras el buzón
  else return;
  _save();
}

function _dayKey(ms) { var d = new Date(ms); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
function _hhmm(ts) { var d = new Date(ts); return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); }
function _load() {
  if (_s) return _s;
  try { _s = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { _s = null; }
  if (!_s || typeof _s !== 'object' || !_s.c || !_s.open) _s = { day: _dayKey(Date.now()), c: {}, open: {} };
  return _s;
}
function _save() {
  if (_dirty) return; _dirty = true;
  setTimeout(function() { _dirty = false; try { localStorage.setItem(KEY, JSON.stringify(_s)); } catch (e) {} }, 2000);
}
// Cambio de día: las cuentas empiezan de cero; lo abierto (sin ✓✓) sigue contando como pendiente hasta OPEN_DAYS
function _today() {
  var s = _load(), now = Date.now(), d = _dayKey(now);
  if (s.day !== d) {
    s.day = d; s.c = {};
    [s.open, s.openO || {}].forEach(function(o) { Object.keys(o).forEach(function(id) { if (now - o[id][1] > OPEN_DAYS * 86400000) delete o[id]; }); });
  }
  return s;
}
function _row(nx) {
  var s = _today(), r = s.c[nx];
  if (!r) r = s.c[nx] = { tt: 0, tf: 0, ok: 0, rt: 0, rf: 0, dup: 0, vo: {}, vi: {}, lost: 0, want: 0, ev: [] };
  return r;
}
function _isNx(nx) { return /^(nx|gr)[0-9a-z]{8}$/.test(String(nx || '')); }

/** Salió un mensaje propio (primera vez que se ve su estado). via = camino al mandarlo. */
export function cuadreSent(nx, id, via, t0) {
  if (!_isNx(nx) || !id) return;
  var fr = _fx(id, false); if (fr && !fr.nx) { fr.nx = nx; if (fr.v0 === '?') fr.v0 = via || '?'; } // el progreso del archivo llegó antes (también si ya estaba contado)
  var s = _today(); if (s.open[id] || _sentIds.has(id)) return;
  _sentIds.add(id); if (_sentIds.size > 1000) _sentIds.delete(_sentIds.values().next().value); // la línea de tiempo tiene tope: no contar dos veces
  var f = _fileIds.has(id) ? 1 : 0, r = _row(nx);
  if (f) r.tf++; else r.tt++;
  var v = via || '?'; r.vo[v] = (r.vo[v] || 0) + 1;
  s.open[id] = [nx, t0 || Date.now(), f, 0, String(via || '?').slice(0, 12)];
  var ks = Object.keys(s.open); if (ks.length > OPEN_MAX) delete s.open[ks[0]];
  _save();
}
/** Cambio de estado de un mensaje propio: ✓✓/leído cierra; «failed» lo marca fallido (si después llega, se cierra igual). */
// 04-12 (CALIDAD_CAMINOS §6 hueco 3: «calidad por contacto»): con la ✓✓ de un TEXTO se apunta cuánto tardó, por contacto y por el
// camino de salida, salvo que la app haya estado atrás mientras esperaba (backAt > salida: ese tiempo no es de la red).
// F-245 (diag. 27-12, «Wi-Fi máx 2798 s»; por camino, ese día, 12 s): tampoco si salió antes de abrir la app: estuvo cerrada y nadie podía ver la ✓✓
export function cuadreStatus(id, status, backAt) {
  // 04-12 (diag. 14:21, «A MEDIAS 95 %» con los 3 archivos YA en el buzón): el ✓ del buzón/puente (custodia, «sent») de un archivo solo
  // llega por aquí —fileProgress del buzón se queda en 95 %—: lo cierra como «en el buzón, esperando al contacto», no atascado
  if (status === 'sent' && _fileIds.has(id)) _fxEvent(id, 'sent');
  var s = _today(), o = s.open[id]; if (!o) return;
  if (status === 'delivered' || status === 'read') {
    delete s.open[id]; var r0 = _row(o[0]); r0.ok++;
    var ms = Date.now() - o[1];
    if (!o[2] && ms >= 0 && o[1] >= _naci && !(backAt > o[1]) && !(typeof document !== 'undefined' && document && document.visibilityState === 'hidden')) {
      var tv = r0.tv = r0.tv || {}, k = o[4] || '?', e = tv[k] = tv[k] || [0, 0, 0, 0];
      e[0]++; e[1] += ms; if (ms > e[2]) e[2] = ms; if (ms > 30000) e[3]++;
    }
    if (o[2]) _fxEvent(id, 'delivered'); _save();
  }
  else if (status === 'failed') { o[3] = 1; _save(); }
  else if (o[3] && (status === 'sending' || status === 'sent')) { o[3] = 0; _save(); }
}
export function cuadreAbierto(id) { return !!_today().open[id]; }
// F-142: reacciones y demás acciones ocultas (no son mensajes del usuario): su propio libro. r.on salieron, r.ok2 con ✓✓; s.openO sin ✓✓: [nx, cuándo]
export function cuadreOculto(nx, id, status) {
  if (!id) return;
  var s = _today(), oo = s.openO || (s.openO = {}), o = oo[id];
  if (status === 'delivered' || status === 'read') { if (o) { delete oo[id]; var r = _row(o[0]); r.ok2 = (r.ok2 || 0) + 1; _save(); } return; }
  if (o || !_isNx(nx) || _sentIds.has(id)) return;
  _sentIds.add(id); if (_sentIds.size > 1000) _sentIds.delete(_sentIds.values().next().value);
  oo[id] = [nx, Date.now()]; var r1 = _row(nx); r1.on = (r1.on || 0) + 1;
  var ks = Object.keys(oo); if (ks.length > OPEN_MAX) delete oo[ks[0]];
  _save();
}
// F-142: lo abierto desde hace rato se cuadra con el chat guardado (como los archivos): si ya tiene ✓✓ (llegó con la app cerrada) o ya no está, no
// es un pendiente; si era una acción oculta, a su línea. De lo que sí lo es se apunta qué dice el almacén. Solo lee.
var CUADRA_MS = 5 * 60000, _cuadradoAt = {};
export async function cuadreCuadrarAbiertos() {
  var s = _today(), load = typeof window !== 'undefined' && window.vaultLoadMessages, now = Date.now(), by = {}, n = 0;
  if (typeof load !== 'function') return 0;
  [s.open, s.openO || {}].forEach(function(o) { Object.keys(o).forEach(function(id) { var nx = o[id][0]; if (/^nx/.test(nx) && now - o[id][1] > CUADRA_MS && now - (_cuadradoAt[nx] || 0) > CUADRA_MS) by[nx] = 1; }); });
  var nxs = Object.keys(by);
  for (var i = 0; i < nxs.length; i++) {
    var nx = nxs[i], msgs = null; _cuadradoAt[nx] = now;
    try { msgs = await load(nx); } catch (e) { msgs = null; }
    if (!Array.isArray(msgs)) continue; // sin almacén legible: queda como estaba
    var m = {}; msgs.forEach(function(x) { var id = x && (x.msgId || x.messageId); if (id) m[id] = x; });
    var oo = s.openO || (s.openO = {});
    Object.keys(s.open).forEach(function(id) {
      var o = s.open[id], x = m[id]; if (o[0] !== nx || now - o[1] <= CUADRA_MS) return;
      if (!x || x.deleted) delete s.open[id];
      else if (x.hidden) { // se contó como mensaje al salir: se pasa a las ocultas
        var r = _row(nx); if (r.tt > 0 && _dayKey(o[1]) === s.day) { r.tt--; r.on = (r.on || 0) + 1; }
        delete s.open[id]; if (x.status !== 'delivered' && x.status !== 'read') oo[id] = [nx, o[1]];
      } else if (x.status === 'delivered' || x.status === 'read') cuadreStatus(id, x.status, Infinity);
      else { o[5] = String(x.status || '?'); return; }
      n++;
    });
    Object.keys(oo).forEach(function(id) {
      var x = m[id]; if (oo[id][0] !== nx || now - oo[id][1] <= CUADRA_MS) return;
      if (!x || x.deleted) { delete oo[id]; n++; } else if (x.status === 'delivered' || x.status === 'read') { cuadreOculto(nx, id, x.status); n++; }
    });
  }
  if (n) _save();
  return n;
}
var _EST = { pending: 'pendiente', queued: 'en cola', sending: 'enviando', sent: 'enviado', failed: 'fallido' }; // i18n-ok: texto del diagnóstico
/** Un envío es de archivo (lo dice nexo:ble:fileProgress de salida). */
export function cuadreMarkFile(id) {
  if (!id) return; _fileIds.add(id); if (_fileIds.size > 200) _fileIds.delete(_fileIds.values().next().value);
  var s = _today(), o = s.open[id];
  if (o && !o[2]) { o[2] = 1; var r = _row(o[0]); if (r.tt > 0) r.tt--; r.tf++; _save(); }
}
/** Llegó un mensaje (dup = ya estaba: se confirmó de nuevo y se descartó). */
export function cuadreRx(nx, via, dup, isFile) {
  if (!_isNx(nx)) return;
  var r = _row(nx);
  if (dup) { r.dup++; var dvk = via || '?'; r.dv = r.dv || {}; r.dv[dvk] = (r.dv[dvk] || 0) + 1; } // 06-12: por qué camino llegó el repetido
  else { if (isFile) r.rf++; else r.rt++; var v = via || '?'; r.vi[v] = (r.vi[v] || 0) + 1; }
  _save();
}
/** La sincronía S1 comparó el chat: lost = míos con ✓✓ que el otro ya no tenía (pérdida comprobada); want = suyos que me faltaban.
 *  F-80: wantFps = sus huellas; cada una cuenta UNA vez al día (antes, en memoria de la sincronía: 34 más en cada apertura, 170 → 340). */
export function cuadreSync(nx, lost, want, via, lostIds, lostOld, wantFps) {
  if (!_isNx(nx) || (!lost && !want && !lostOld && !(wantFps && wantFps.length))) return;
  var r = _row(nx), now = Date.now();
  if (Array.isArray(wantFps)) {
    var wf = r.wf || (r.wf = []); want = 0;
    wantFps.forEach(function(f) { if (wf.length < WF_MAX && wf.indexOf(f) < 0) { wf.push(f); want++; } });
  }
  r.lost += lost || 0; r.want += want || 0; r.old = (r.old || 0) + (lostOld || 0);
  if (lostOld) console.log('[CUADRE] ' + nx + ': ' + lostOld + ' mensaje(s) míos de hace días (versiones anteriores) que no tenía: se los reenvío sin alarma');
  if (lost) { r.ev.push([now, lost, via || '?']); if (r.ev.length > LOST_EV) r.ev.shift(); }
  _save();
  if (lost) {
    console.warn('[CUADRE] PÉRDIDA comprobada: ' + nx + ' no tenía ' + lost + ' mensaje(s) míos que ya habían llegado (✓✓)' + (lostIds && lostIds.length ? ': ' + lostIds.slice(0, 5).join(', ') : '') + '; se los reenvío');
    try { window.dispatchEvent(new CustomEvent('nexo:diag:symptom', { detail: { kind: 'perdido_recuperado', info: nx + ' ' + lost + ' con ✓✓ que no tenía, camino ' + (via || '?') } })); } catch (e) {} // i18n-ok: texto del diagnóstico
  }
}

/** F-80: qué difiere con ese contacto y por qué (sync_dif.js), de la última comparación; null = iguales. Se guarda: sobrevive al reinicio. */
export function cuadreDif(nx, lineas) {
  if (!_isNx(nx)) return;
  var s = _today(), d = s.dif || (s.dif = {});
  if (!lineas || !lineas.length) { if (d[nx]) { delete d[nx]; _save(); } return; }
  delete d[nx]; d[nx] = { at: Date.now(), l: lineas };
  var ks = Object.keys(d); if (ks.length > DIF_MAX) delete d[ks[0]];
  _save();
}

// (con su día: quien solo contesta la comparación no se entera de que ya quedaron iguales; caduca a los 3 días)
function _difLineas(d, now) {
  if (!d || now - d.at > DIF_MS) return '';
  var f = _dayKey(d.at).split('-');
  return d.l.map(function(l) { return '\n     ≠ ' + f[2] + '-' + f[1] + ' ' + _hhmm(d.at) + ' ' + l; }).join('');
}
function _s1(ms) { return String(Math.round(ms / 100) / 10).replace('.', ','); }
var _VIA = { bluetooth: 'BT', jump: 'puente BT', wifi: 'Wi-Fi', 'wifi-direct': 'WD', internet: 'internet', gw: 'puente internet', none: 'sin camino', '?': '?' };
function _vias(r) {
  var ks = {}; Object.keys(r.vo).concat(Object.keys(r.vi)).forEach(function(k) { ks[k] = 1; });
  return Object.keys(ks).map(function(k) { return (_VIA[k] || k) + ' ' + (r.vo[k] || 0) + '/' + (r.vi[k] || 0); }).join(', ');
}
/**
 * Líneas del cuadre (arriba del diagnóstico). name(nx) da «…1234 (Nombre)». Devuelve { lines, bad } (bad = hay ⚠).
 */
export function cuadreLines(name) {
  var s = _today(), now = Date.now(), pend = {};
  Object.keys(s.open).forEach(function(id) {
    var o = s.open[id], p = pend[o[0]] = pend[o[0]] || { n: 0, f: 0, old: now };
    if (o[3]) p.f++; else p.n++;
    if (o[1] < p.old) p.old = o[1];
    if (now - o[1] >= OLD_MS) (p.ids = p.ids || []).push([o[1], '…' + String(id).slice(-8) + ' ' + (o[2] ? 'archivo' : 'texto') + ', almacén: ' + (o[5] ? _EST[o[5]] || o[5] : '?')]); // F-142: cuál es
  });
  var ocu = {}; Object.keys(s.openO || {}).forEach(function(id) { var o = s.openO[id], q = ocu[o[0]] = ocu[o[0]] || { n: 0, old: now }; q.n++; if (o[1] < q.old) q.old = o[1]; });
  var hace = function(t) { var m = Math.round((now - t) / 60000); return m >= 120 ? Math.round(m / 60) + ' h' : m + ' min'; };
  var nxs = {}; Object.keys(s.c).concat(Object.keys(pend), Object.keys(ocu), Object.keys(s.dif || {})).forEach(function(k) { nxs[k] = 1; });
  var bad = false, lines = Object.keys(nxs).map(function(nx) {
    var r = s.c[nx] || { tt: 0, tf: 0, ok: 0, rt: 0, rf: 0, dup: 0, vo: {}, vi: {}, lost: 0, want: 0, ev: [] }, p = pend[nx] || { n: 0, f: 0, old: now }, x = [];
    var tx = r.tt + r.tf, rx = r.rt + r.rf;
    x.push('salieron ' + tx + (r.tf ? ' (' + r.tf + ' archivo' + (r.tf > 1 ? 's' : '') + ')' : '') + ' · ✓✓ ' + r.ok);
    if (p.n) { var om = Math.round((now - p.old) / 60000), w = om * 60000 >= OLD_MS; if (w) bad = true; x.push('pendientes ' + p.n + ' (el más viejo ' + (om >= 120 ? Math.round(om / 60) + ' h' : om + ' min') + ')' + (w ? ' ⚠' : '')); } // i18n-ok: texto del diagnóstico
    if (p.f) { bad = true; x.push('FALLIDOS ' + p.f + ' ⚠'); }
    x.push('llegaron ' + rx + (r.rf ? ' (' + r.rf + ' archivo' + (r.rf > 1 ? 's' : '') + ')' : ''));
    // 06-12 (diag. manual S24 3226 19:05: «repetidos descartados 16» de un contacto sin decir más): por qué camino llegaron. Todos por el
    // mismo camino = el otro los REENVÍA (no le llegan mis ✓✓); por caminos distintos = el mismo mensaje por dos caminos (normal)
    if (r.dup) x.push('repetidos descartados ' + r.dup + (r.dv ? ' (' + Object.keys(r.dv).map(function(k) { return (_VIA[k] || k) + ' ' + r.dv[k]; }).join(', ') + ')' : '')); // i18n-ok: texto del diagnóstico
    var v = _vias(r); if (v) x.push('por camino (salida/llegada): ' + v);
    var tvs = r.tv && Object.keys(r.tv).map(function(k) { var e = r.tv[k]; return (_VIA[k] || k) + ' ' + _s1(e[1] / e[0]) + ' s (máx ' + _s1(e[2]) + (e[3] ? ', >30 s ×' + e[3] : '') + ')'; }); // i18n-ok
    if (tvs && tvs.length) x.push('texto hasta ✓✓ (media): ' + tvs.join(', ')); // i18n-ok: texto del diagnóstico
    if (r.lost) { bad = true; x.push('PERDIDOS comprobados ' + r.lost + ' ⚠ (' + r.ev.map(function(e) { return _hhmm(e[0]) + ' ×' + e[1] + ' ' + (_VIA[e[2]] || e[2]); }).join(', ') + '; reenviados)'); }
    if (r.old) x.push('viejos recuperados ' + r.old + ' (de hace días; sin alarma)'); // i18n-ok: texto del diagnóstico
    if (r.want) x.push('me faltaban ' + r.want + ' (no se piden: los manda quien los escribió)'); // i18n-ok: texto del diagnóstico
    var q = ocu[nx], ab = (p.ids || []).sort(function(a, b) { return a[0] - b[0]; }).slice(0, 3).map(function(z) { return '\n     ⏳ ' + z[1] + ', desde hace ' + hace(z[0]); }).join('');
    if (q || r.on || r.ok2) ab += '\n     acciones ocultas (reacciones y demás): salieron ' + (r.on || 0) + ' · ✓✓ ' + (r.ok2 || 0) + (q ? ' · pendientes ' + q.n + ' (la más vieja ' + hace(q.old) + ')' : ''); // i18n-ok: texto del diagnóstico
    return { k: (r.lost ? 0 : p.f ? 1 : 2), t: '  ⇄ ' + (name ? name(nx) : nx) + ': ' + x.join(' · ') + ab + _difLineas(s.dif && s.dif[nx], now) };
  }).sort(function(a, b) { return a.k - b.k; }).map(function(o) { return o.t; });
  return { lines: lines, bad: bad };
}

/**
 * 13-12 (diag. 13:46 nx1e50c95d: 9 archivos «A MEDIAS ⚠» de 8–64 h; diseño APROBADO 15:33 + CONFIRMADO 15:40, prueba amedias.js).
 * PORQUÉ: la fila de archivo solo se cerraba por EVENTOS sueltos (fileProgress, cuadreStatus): `_fileIds` vive en memoria (tras reiniciar
 * la app el ✓ del buzón ya no la cerraba), `open` se poda (OPEN_MAX/OPEN_DAYS) y entonces la ✓✓ tampoco, borrar o cancelar nunca la
 * cerraba y la fila no envejecía. Como los libros de envío (Signal outbox, Briar), el estado sale del mensaje GUARDADO: cada fila sin
 * cierre se cuadra con el almacén. SOLO LEE (condición 3 de la revisora): no reanuda ni manda nada; la reanudación es de la capa de
 * envío al quedar listo el enlace (ble_messages._resendPendingMessages → ackSystem._syncReofrecer, relebt.js R4).
 */
export async function cuadreCuadrarArchivos() {
  var s = _today(), load = typeof window !== 'undefined' && window.vaultLoadMessages, byNx = {}, n = 0;
  if (typeof load !== 'function') return 0;
  (s.fx || []).forEach(function(r) {
    if (r.cx || r.hu || r.t2 || (r.t1 && r.st !== 'sent')) return; // ya cerrada
    if (!r.nx) r.nx = (s.open[r.id] && s.open[r.id][0]) || _ctxNx(r.id);
    // 14-12 (b): sin chat conocido pasado FX_STUCK_MS (progreso sin cuadreSent ni contexto) no hay almacén con qué cuadrarla:
    // era una «A MEDIAS 1 %» huérfana para siempre. Se marca aparte (no es «cancelado» ni atasco de un envío real).
    if (!r.nx && !r.t1 && Date.now() - r.t0 > FX_STUCK_MS) { r.hu = 1; n++; return; }
    if (_isNx(r.nx) && !/^gr/.test(r.nx)) (byNx[r.nx] = byNx[r.nx] || []).push(r);
  });
  var nxs = Object.keys(byNx);
  for (var i = 0; i < nxs.length; i++) {
    var msgs = null; try { msgs = await load(nxs[i]); } catch (e) { msgs = null; }
    if (!Array.isArray(msgs)) continue; // sin almacén legible: la fila queda como estaba
    var by = {}; msgs.forEach(function(m) { var id = m && (m.msgId || m.messageId); if (id) by[id] = m; });
    byNx[nxs[i]].forEach(function(r) {
      var m = by[r.id], st = m && m.status;
      if (!m || m.deleted) { r.cx = 1; r.wt = 0; n++; return; } // borrado o cancelado: ya no se manda
      if (st === 'delivered' || st === 'read' || st === 'sent') { _fxEvent(r.id, st); r.wt = 0; n++; return; }
      if (st === 'pending' || st === 'queued' || st === 'failed') { if (!r.wt) { r.wt = 1; n++; } }
    });
  }
  if (n) _save();
  return n;
}

/** Líneas de los archivos de hoy (los últimos FX_MAX), lo atascado primero. */
export function cuadreFileLines(name) {
  var s = _today(), now = Date.now(), dur = function(ms) { var sg = Math.round(ms / 1000); return sg < 120 ? sg + ' s' : Math.round(sg / 60) + ' min'; };
  return (s.fx || []).map(function(r) {
    if (!r.nx) r.nx = (s.open[r.id] && s.open[r.id][0]) || _ctxNx(r.id);
    var v0 = _VIA[r.v0] || r.v0, x = [_hhmm(r.t0) + ' por ' + v0];
    if (r.hu && r.nx) r.hu = 0; // apareció su chat: vuelve a contar como envío
    var stuck = !r.t1 && !r.cx && !r.hu && !r.wt && now - r.t0 > FX_STUCK_MS;
    if (r.cx) x.push('cancelado (ya no está en el chat)'); // i18n-ok: texto del diagnóstico
    else if (r.hu && !r.t1) x.push('sin chat conocido (' + (r.pct || 0) + ' %): no se puede cuadrar'); // i18n-ok: texto del diagnóstico
    else if (r.wt && !r.t1) { var vw = _ctxVia(r.nx); x.push('pendiente ' + (r.pct || 0) + ' %, espera camino' + (vw !== '?' && vw !== 'none' ? ' (ahora ' + (_VIA[vw] || vw) + ')' : '') + ' desde hace ' + dur(now - r.t0)); } // i18n-ok: texto del diagnóstico
    else if (r.t1) {
      var v1 = _VIA[r.v1] || r.v1, bz = r.st === 'sent' || r.t2;
      x.push((bz ? '✓ en el buzón/puente ' : '✓✓ ') + _hhmm(r.t1) + ' (' + dur(r.t1 - r.t0) + ')' + (r.v1 && r.v1 !== r.v0 ? ' · CAMBIÓ de camino → ' + v1 : ''));
      if (r.t2) x.push('✓✓ ' + _hhmm(r.t2) + ' (' + dur(r.t2 - r.t0) + ')'); else if (bz) x.push('esperando al contacto ' + dur(now - r.t1)); // i18n-ok: texto del diagnóstico
    }
    else x.push((stuck ? 'A MEDIAS ⚠ ' : 'en curso ') + (r.pct || 0) + ' % hace ' + dur(now - r.t0) + (r.st === 'failed' ? ' (fallado)' : ''));
    try { var et = etapas.resumen(r.id, now); if (et && et.texto) x.push(et.texto); } catch (eE) {} // M1: dónde y por qué se paró
    if (r.gm) x.push('✓✓ de ' + r.gm[0] + '/' + r.gm[1] + ' miembros'); // i18n-ok: texto del diagnóstico (06-12: adjunto de grupo)
    if (r.res) x.push(r.res + ' reanudación' + (r.res > 1 ? 'es' : ''));
    if (r.fails) x.push(r.fails + ' fallo' + (r.fails > 1 ? 's' : ''));
    return { k: stuck ? 0 : (r.t1 || r.cx) ? 2 : 1, t: '  ' + String(r.id).slice(-8) + ' → ' + (name ? name(r.nx) : r.nx || '?') + ': ' + x.join(' · ') }; // i18n-ok: texto del diagnóstico
  }).sort(function(a, b) { return a.k - b.k; }).map(function(o) { return o.t; });
}

/**
 * Categoría sugerida del diagnóstico (plan §7) para diag_stats.js: «app» si hay pérdida, fallido o pendiente viejo con camino;
 * «version_vieja» / «externa» / «ajuste» las pone el que llama (autodiag) según el síntoma. Aquí solo la parte del cuadre.
 */

function _cuadrar() { return cuadreCuadrarArchivos().then(function(a) { return cuadreCuadrarAbiertos().then(function(b) { return a + b; }); }).catch(function() { return 0; }); }
export function cuadreInit() {
  if (typeof window === 'undefined' || window.__nexoCuadre) return;
  window.__nexoCuadre = { lines: cuadreLines, files: cuadreFileLines, state: function() { return _today(); } };
  window.NEXO_cuadreRx = cuadreRx;
  window.NEXO_cuadreSync = cuadreSync;
  window.NEXO_cuadreDif = cuadreDif;
  try { setInterval(function() { try { etapas.revisar(); } catch (e) {} }, 30000); } catch (e) {} // M1: un archivo quieto sin causa conocida → «sin_avance»
  // 13-12: cuadrar con el almacén al arrancar y cada minuto (el informe se arma síncrono: así sale con lo guardado, como mucho 1 min atrás)
  try { setTimeout(_cuadrar, 5000); setInterval(_cuadrar, 60000); } catch (e) {}
  window.NEXO_cuadreCuadrar = _cuadrar;
  window.addEventListener('nexo:ble:fileProgress', function(e) {
    var d = e && e.detail; if (!d || d.direction !== 'out' || !d.fileId) return;
    if (d.kind === 'fenix') return; // 03-12 (diag. Roberto 09:16: «fea_56cd → ? por ?»): las copias de Fénix no son archivos del usuario ni van al cuadre
    cuadreMarkFile(String(d.fileId));
    _fxEvent(String(d.fileId), d.status, d.percent);
    try { var frE = _fx(String(d.fileId), false); etapas.progreso(String(d.fileId), { status: d.status, pct: d.percent, cam: d.cam || '', nx: (frE && frE.nx) || _ctxNx(String(d.fileId)) }); } catch (eE) {} // M1: líneas ARCH del diagnóstico v2
    if (d.status === 'delivered') cuadreStatus(String(d.fileId), 'delivered');
  });
  // 06-12 (diag. manual S24 3226 19:05: «… → grupo (26 miembros) · A MEDIAS ⚠ 95 % hace 264 min» con «[BLOB] gm… confirmado por …;
  // faltan 20»): un adjunto de GRUPO sube UNA vez al buzón (su progreso se queda en 95 %) y su estado no pasa por cuadreStatus
  // (diag_state descarta los «gm…»): sale por nexo:groups:status, el mejor progreso común de los miembros (groups.js). Sin oírlo, el
  // cuadre lo daba por atascado para siempre. Ahora: ✓ (salió para alguien: en el buzón) y ✓✓ (todos) se apuntan, con «k/n miembros».
  window.addEventListener('nexo:groups:status', function(e) {
    var d = e && e.detail, id = d && String(d.msgId || ''); if (!id || !_fileIds.has(id)) return;
    var r = _fx(id, false); if (!r) return;
    if (d.per && typeof d.per === 'object') {
      var ks = Object.keys(d.per), ok = ks.filter(function(k) { return d.per[k] === 'delivered' || d.per[k] === 'read'; }).length;
      if (!r.gm || r.gm[0] !== ok || r.gm[1] !== ks.length) { r.gm = [ok, ks.length]; _save(); }
    }
    if (d.status === 'sent' || d.status === 'delivered' || d.status === 'read') _fxEvent(id, d.status);
  });
}

/** Solo para las pruebas: empezar de cero. */
export function _cuadreReset() { _s = { day: _dayKey(Date.now()), c: {}, open: {} }; _fileIds = new Set(); _sentIds = new Set(); try { localStorage.removeItem(KEY); } catch (e) {} }
