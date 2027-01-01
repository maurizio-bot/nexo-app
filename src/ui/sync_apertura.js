/**
 * sync_apertura.js (F-80b, dueño 23-12) — CUÁNDO se comparan los chats, CUÁNTO se recupera y QUÉ no cuenta como diferencia. Se mezcla en BleAckSystem.
 * PORQUÉ (diagnóstico 3706): con una diferencia que nadie podía cubrir (30 borrados y 5 vídeos sin original) la comparación se repetía cada
 * 10–25 s con el chat abierto, varios sobres por vuelta y por datos móviles.
 *  1. Sola, solo al abrir la app o volver a ella: una vez por contacto y apertura, en cuanto tenga su primer camino (el que sea).
 *  2. A mano (actualizar en la lista o deslizar en un chat), otra vez.
 *  3. Lo que ninguno de los dos tiene y puede mandar no es una diferencia: los dos apuntan las mismas huellas (se confirman con un resumen
 *     firmado) y las siguientes comparaciones no las cuentan. Si uno vuelve a tener algo de eso, se olvida la lista y se compara todo.
 *  4. CUPO de texto recuperado por apertura, entre todos los contactos y los dos sentidos, lo más reciente primero; otro por cada
 *     actualización a mano. Quien pide dice cuánto le queda (mx) y quien contesta, cuánto le manda (nb).
 *  5. Un archivo solo si quedó a medias y es de las últimas 24 h (F-282: también el que tiene ✓✓ por su aviso y no se ha bajado).
 */
import { syncFp } from '../core/sync_fp.js';
import { sinAcuseVencido, vencido } from '../core/late_ts.js';

export var CUPO = 100 * 1024;
var DIA = 86400000, INTENTOS = 3, SEGUIDAS_MS = 2000, CUPO_ESPERA_MS = 20000;
// Sin respuesta (su app duerme, el camino se cayó): se vuelve a pedir a 1, 1 y 10 min y luego cada hora. A MEDIAS: contestó, pero un paso se perdió
var ESPERAS_MS = [60000, 60000, 600000, 3600000], MEDIAS_MS = 120000, ACUSE_MS = 600000;
var SC_KEY = 'nexo_sync_sincubrir', SC_FPS = 2000, SC_CONT = 100;
function _nid(x) { return (x || '').toString().toLowerCase().trim(); }
/** Bytes en UTF-8 de un texto */
export function pesoTxt(s) { var n = 0; s = String(s || ''); for (var i = 0; i < s.length; i++) { var c = s.charCodeAt(i); n += c < 128 ? 1 : c < 2048 ? 2 : (c >= 0xD800 && c < 0xE000) ? 2 : 3; } return n; }
/** ¿Se puede volver a mandar un archivo por la sincronía? Solo lo que quedó a medias (sin ✓✓, o F-282: con la ✓✓ de su aviso y sin bajar) y es de las últimas 24 h */
export function archivoAMedias(m, ts, now, sinBajar) { return ((m.status !== 'delivered' && m.status !== 'read') || !!sinBajar) && now - ts < DIA; }
/** Lo más reciente primero, hasta `cupo` bytes de texto (los archivos no gastan de él). → { send, nb } */
export function eligeCupo(list, cupo, esArchivo) {
  var nb = 0, send = list.slice().sort(function(a, b) { return b.ts - a.ts; }).filter(function(x) {
    if (esArchivo(x.m)) return true;
    var p = pesoTxt(x.m.content || x.m.text);
    if (nb + p > cupo) return false;
    nb += p; return true;
  });
  return { send: send, nb: nb };
}
function _hash(fps) { return fps.length + ':' + syncFp(fps.slice().sort().join('')); }

export const syncApertura = {
  _apEstado() { return this._ap || (this._ap = { at: Date.now(), por: {} }); },
  // La app se abrió, volvió a primer plano o la persona pidió actualizar: todos los contactos quedan por comparar y el cupo, entero
  aperturaNueva(aMano) {
    var now = Date.now(), a = this._apEstado();
    if (!aMano && a.oida && now >= a.at && now - a.at < SEGUIDAS_MS) return false; // el aviso nativo y el de la vista web, juntos
    this._ap = { at: now, por: {}, oida: 1 };
    this._cupoPon(CUPO);
    return true;
  },
  // ¿Le toca compararse solo? No con la app oculta, ni si ya se comparó en esta apertura. Lo que se cortó a medias se repite, hasta INTENTOS en total
  leToca(nexoId) {
    if (typeof document !== 'undefined' && document.hidden) return false;
    var e = this._apEstado().por[_nid(nexoId)];
    if (!e) return true;
    var va = Math.abs(Date.now() - (e.medias || e.at)); // (abs: un reloj atrasado no lo deja esperando para siempre)
    if (e.ok) return !!e.medias && e.n < INTENTOS && va >= MEDIAS_MS;
    return va >= ESPERAS_MS[Math.min(Math.max(e.n, 1), ESPERAS_MS.length) - 1];
  },
  // Aún no se ha comparado en esta apertura (la respuesta llegó vencida: se puede volver a pedir)
  apFalta(nexoId) { var e = this._apEstado().por[_nid(nexoId)]; return !e || !e.ok || !!e.medias; },
  // Contestó y los chats difieren: hasta que acaben los pasos, a medias
  _apMedias(nexoId) { var e = this._apEstado().por[_nid(nexoId)]; if (e) e.medias = Date.now(); },
  _apFin(nexoId) { var e = this._apEstado().por[_nid(nexoId)]; if (e) delete e.medias; },
  // Cuántos míos con ✓ y sin ✓✓ pasaron su plazo (se ven como no enviados): una línea por contacto y arranque, sin avisos
  apViejos(nexoId, msgs) {
    var d = this._apDicho || (this._apDicho = {}), nx = _nid(nexoId), n = 0;
    if (d[nx]) return;
    d[nx] = 1; (msgs || []).forEach(function(m) { if (sinAcuseVencido(m)) n++; });
    if (n) console.log('[SYNC] ' + nx + ': ' + n + ' mío(s) con ✓ y sin ✓✓ de más de 3 días: se ven como no enviados y ya no se reintentan solos'); // i18n-ok: registro
  },
  // La persona deslizó en este chat: se compara ya (o en cuanto tenga camino), con su propio cupo
  apManual(nexoId, hayCamino) { delete this._apEstado().por[_nid(nexoId)]; if (hayCamino) this._apPide(nexoId); this._cupoPool(nexoId); this._cupoDe[_nid(nexoId)] = { queda: CUPO, cola: null }; },
  _apPide(nexoId) { var p = this._apEstado().por, nx = _nid(nexoId), e = p[nx] || (p[nx] = { n: 0 }); e.n++; e.at = Date.now(); if (e.medias) e.medias = e.at; },
  _apHecha(nexoId) { var p = this._apEstado().por, nx = _nid(nexoId), e = p[nx] || (p[nx] = { n: 1, at: Date.now() }); e.ok = 1; },
  /** La comparación automática. → true si salió */
  comparaSiToca(deviceId, nexoId) {
    if (!deviceId || !this.leToca(nexoId)) return false;
    this._apPide(nexoId);
    this.sendSessionSync(deviceId, nexoId);
    return true;
  },

  // El otro abrió su app y se comparó conmigo: solo él sabe si los chats son iguales. Si a mí me queda algo con ✓ y sin ✓✓ (y dentro de su plazo),
  // pregunto yo también, una vez: es lo que le da el ✓✓ a un texto que ya tiene, o le vuelve a ofrecer una foto cuyo archivo perdió (F-80)
  apSinAcuse(deviceId, nexoId, items) {
    var nx = _nid(nexoId), now = Date.now(), e = this._apEstado().por[nx], d = this._apAcu || (this._apAcu = {});
    if (d[nx] && Math.abs(now - d[nx]) < ACUSE_MS) return false;
    // F-183: si acabo de comparar, quizá aún llegue su ✓✓: se mira al cumplirse el minuto. Antes se descartaba, y si su app se había muerto en medio
    // la foto no volvía a pedirse hasta otra apertura
    var hace = e ? Math.abs(now - e.at) : 60000;
    var self = this, falta = function(m) { return m && m._own === true && m.status === 'sent' && !m.hidden && !m.deleted && !vencido(m, Date.now()); };
    var mios = (items || []).filter(function(x) { return x && falta(x.m); });
    if (!mios.length) return false;
    d[nx] = now;
    // lo recién salido puede tener su ✓✓ en camino: se espera a que cumpla 10 s y solo se pregunta si para entonces algo sigue igual
    var joven = Math.max.apply(null, mios.map(function(x) { return Math.min(10000, Math.max(0, 10000 - (now - x.ts))); }).concat(Math.max(0, 60000 - hace))), ids = {};
    mios.forEach(function(x) { ids[x.id] = 1; });
    setTimeout(function() {
      Promise.resolve(window.vaultLoadMessages(nx)).then(function(l) {
        if (!(l || []).some(function(m) { return m && ids[m.msgId || m.messageId] && falta(m); })) { delete d[nx]; return; }
        var b = self.ble, dev = (b && typeof b._resolveDeviceIdForNexoId === 'function' && b._resolveDeviceIdForNexoId(nx)) || deviceId; // en un minuto pudo cambiar de enlace
        self._apPide(nx); self._syncLater(dev, nx, 0);
      }).catch(function() { delete d[nx]; });
    }, joven + 500);
    return true;
  },

  // ---- cupo ---- Un contacto a la vez: el que compara lo toma entero y devuelve lo que no se usó. Cada apertura tiene el suyo, con su propia
  // cola (una comparación cortada de antes no la frena); deslizar en un chat le da otro SOLO a ese chat (no se lo quita a los que esperan)
  _cupoPon(n) { this._cupoGral = { queda: n, cola: null }; this._cupoDe = {}; },
  _cupoPool(nexoId) { if (!this._cupoGral) this._cupoPon(CUPO); return this._cupoDe[_nid(nexoId)] || this._cupoGral; },
  _cupoToma(sess, nexoId) {
    if (sess.toma) return sess.toma;
    var p = sess.pool = this._cupoPool(nexoId);
    sess.toma = (p.cola || Promise.resolve()).then(function() { sess.cupo = p.queda; p.queda = 0; return sess.cupo; });
    p.cola = sess.toma.then(function() {
      return new Promise(function(res) { sess.suelta = res; setTimeout(res, CUPO_ESPERA_MS); });
    }).then(function() { p.queda += Math.max(0, sess.cupo); sess.vuelto = 1; });
    return sess.toma;
  },
  // Gasta del cupo de esa comparación (si ya se devolvió por tardar, de lo que quede)
  _cupoGasta(sess, n) {
    if (!(n > 0)) return;
    sess.cupo = Math.max(0, (sess.cupo || 0) - n);
    if (sess.vuelto && sess.pool) sess.pool.queda = Math.max(0, sess.pool.queda - n);
  },

  // ---- lo que nadie puede cubrir ----
  _scTodo() { if (!this._sc) { this._sc = {}; try { var o = JSON.parse(window.localStorage.getItem(SC_KEY) || '{}'); if (o && typeof o === 'object') this._sc = o; } catch (e) {} } return this._sc; },
  _scGuarda(nexoId, fps) {
    var t = this._scTodo(), nx = _nid(nexoId);
    delete t[nx]; if (fps && fps.length && fps.length <= SC_FPS) t[nx] = fps.slice().sort();
    Object.keys(t).slice(0, -SC_CONT).forEach(function(k) { delete t[k]; });
    try { window.localStorage.setItem(SC_KEY, JSON.stringify(t)); } catch (e) {}
  },
  // Con lo guardado hoy: { h, set } o null. Si algo de la lista se puede mandar otra vez, ya no vale
  sinCubrir(nexoId, items, puede) {
    var l = this._scTodo()[_nid(nexoId)], set = {};
    if (!Array.isArray(l) || !l.length) return null;
    l.forEach(function(fp) { set[fp] = 1; });
    if ((items || []).some(function(x) { return set[x.fp] === 1 && puede(x); })) { this._scGuarda(nexoId, null); return null; }
    return { h: _hash(l), set: set, l: l };
  },
  // Al acabar una comparación en la que ESTE lado no tenía nada que mandar ni que pedir: su propuesta (lo que difirió + lo de antes)
  _scPropon(sess, dayList, theirs, S) {
    var a = {}, b = {}, dias = {}, out = (sess.sc0 && sess.sc0.l || []).slice();
    dayList.forEach(function(d) { dias[d] = 1; (theirs[d] || []).forEach(function(fp) { b[fp] = 1; }); });
    S.items.forEach(function(x) { if (dias[Math.floor(x.ts / DIA)]) a[x.fp] = 1; });
    Object.keys(a).forEach(function(fp) { if (!b[fp]) out.push(fp); });
    Object.keys(b).forEach(function(fp) { if (!a[fp] && /^[0-9a-f]{8}$/.test(fp)) out.push(fp); });
    sess.prop = { h: _hash(out), l: out };
    return sess.prop;
  }
};
