import { schnorr } from '@noble/curves/secp256k1.js';
import { _event, BLOB_KIND, KIND, _relaySafe, _relayHost, _rnd, SEND_SILENT_MS, MAX_RELAY_FRAME, RELAY_DEAD_FAILS, RELAY_PROBE_ID } from './net_link_shared.js';
import { redRele } from '../core/diag/uso_red.js'; import { admiteSonda } from './net_sonda.js'; // F-162
import { sinPaso } from './gw_paso.js'; import { SUBE_MAX_MS, LADO_ESPERA_MS } from './net_lento.js'; // F-124, F-102
var NO_SEGUIDOS = 10, NO_PAUSA_MS = 60000, NO_PAUSA_MAX_MS = 600000; // F-76: relé que dice que no a TODO (con un «no» que no es un límite)
var SENAL_PAUSA_N = 12, SENAL_PAUSA_MS = 60000; // F-76: señales de llamada que pueden salir por minuto por un relé en pausa
var SIN_OK_SEGUIDOS = 3, SIN_OK_PAUSA_MS = 60000, MUDO_MS = 1500; // (b)9: relé que no confirma lo que publico
import { bytesToHex } from '@noble/hashes/utils.js';
import { tipoLimite, pausaMs, anotarLimite, juntarPausas, lecturasDe, destinos, soloDelEvento, esperaPedida, cupoRele, aprenderCupo, topeDeRitmo, cabePrio, limitePrio } from '../core/ruta/politica_reles.js';
import { huellaUniverso, escuchaEn, destinosReparto, repartoDe, urgeDecirlo, REPARTO_HIST_MS } from '../core/ruta/reparto.js';
import { cupoPorMin, anotar as anotarPuntos, puntuar, ordenar as ordenarReles, COPIAS, cercaDelTope, elegirCopias } from '../core/ruta/reles_puntos.js';
function _nidLc(x) { return String(x || '').toLowerCase(); }
function soloP(ev) { var t = (ev && ev.tags || []).find(function(x) { return x && x[0] === 'p'; }); return t ? String(t[1] || '') : ''; }
// Métodos de NetLink: PUBLICAR y BAJAR: eventos en los relés, buzón de archivos, publicar en varios y bajar por id.
// Reestructuración 15-11: movidos TAL CUAL desde net_link.js, que los une a la clase (como métodos normales).

// 3348 (diag. del dueño 26-11 14:47–17:11, builds 3156/3159: «rate-limited: too many gift wraps from this address» → «banned: too many
// rate-limit violations»; otro relé: «Policy violated and pubkey is not in our web of trust»). Cada sobre más a un relé que ya limita
// es otra infracción y lleva al castigo (y con 3 teléfonos en la misma Wi-Fi, la misma dirección: castigo para todos). Un relé que dice
// que limita, castiga o no nos deja publicar queda EN PAUSA para publicar (se sigue leyendo de él) y lo que salga va a los demás; si
// todos están en pausa, el envío queda pendiente al momento SIN mandar nada (no cuenta como otra infracción). En pausa cuenta como caído
// para la reserva (_spareCheck): entra otro relé. Tras la pausa, el siguiente envío lo prueba otra vez; si vuelve a decir que no, la
// pausa se dobla. Y mientras dure la calma tras un límite, lo PESADO (trozos de un mensaje grande, historial de grupo, respaldos) sale
// con un respiro entre evento y evento; lo pequeño (textos, confirmaciones, saludos) sale sin esperar.
// Fase 1 (28-11): las pausas y el tipo de «no» vienen de la política común app/nativo (src/core/ruta/politica_reles.js; mismos vectores
// que RelayPolicy.kt). Los valores no cambian: 20 s→10 min por límite, 10 min→2 h por castigo, 6 h por política, se olvida a los 30 min.
var LIMIT_CALM_MS = 300000, BULK_EV_CHARS = 4000, BULK_GAP_MS = 1200; // tras un límite, 5 min con un respiro de 1,2 s entre eventos pesados
// 3357 (dueño 27-11, docs/ENRUTADO_27-11.md §4: «cupo por relé: contar sobres/min y no acercarse al límite; lo pesado repartido»): diag. S24
// 21:53 y 23:33, Fénix y archivos subían decenas de sobres de golpe y los relés limitaban/castigaban. Se cuentan los sobres que salen
// (cada uno va a todos los relés abiertos: es la cuenta de cada relé); con QUOTA_PER_MIN en el último minuto, lo PESADO espera su turno
// repartido (uno cada 60/cupo s). Los textos y señales nunca esperan (cuentan, pero salen ya). Tras un límite (5 min) el cupo baja a
// QUOTA_CALM_PER_MIN; sin límites, QUOTA_PER_MIN (≈ el ritmo que ya tenía un archivo grande: no se frena lo normal).
// CI 3164: con 90/min un archivo de 12 MB por internet (~300 trozos) tardaba minutos y se iba por Bluetooth: sin límites recientes el cupo
// solo frena una ráfaga desbocada (600/min = 10 por segundo); tras un límite, 30/min (lo que de verdad cuida a los relés).
var QUOTA_PER_MIN = 600, QUOTA_CALM_PER_MIN = 30, QUOTA_WIN_MS = 60000;
var LEE_ASIENTA_MS = 300000; // _readsChanged: si no urge, dónde leo se dice cuando lleva esto sin cambiar
var LEE_CAIDO_MS = 30000; // myReads: un relé caído más que esto no se anuncia (si hay otros abiertos)
export { tipoLimite as relayLimitKind, pausaMs as relayCoolMs };
var SLOT_WAIT_MAX_MS = 20000, PUB_STATS_MS = 3600000; // 02-12: espera máx. a que un relé lleno tenga sitio; ventana de la cuenta del diagnóstico
const TE_REPITE_MS = [10000, 30000, 120000], TE_RENUEVA_MS = 6 * 3600000; // F-121
export const netPublish = {
  // ---------- 02-12: TOPE POR RELÉ (politica_reles.cupoRele; diag. S24 02-12: damus 39 castigos en 24 h, «you are noting too much») ----------
  // Sobres que le mandé a ese relé en el último minuto
  _relaySent(r, now) {
    var t = r._sentT || (r._sentT = []);
    // 10-12 ((b)8): lo que la parte nativa le mandó a este relé con la app oculta (netBgDrain → _mergeBgSent) también cuenta: el relé
    // cuenta por dirección IP, no por quién de los dos lo mandó
    var ext = this._extSent && r.url && this._extSent[r.url];
    if (ext) { delete this._extSent[r.url]; ext.forEach(function(x) { if (t.indexOf(x) < 0) t.push(x); }); t.sort(function(a, b) { return a - b; }); }
    while (t.length && now - t[0] > QUOTA_WIN_MS) t.shift();
    return t.length;
  },
  // 10-12 ((b)8, diag. 3264: damus «noting too much» al PRIMER sobre al volver a la app): con la app oculta publica la parte nativa y lleva
  // SU cuenta por relé del último minuto y SU tope aprendido. Al volver, la app empezaba en cero y el relé ya tenía lo del nativo. Ahora
  // netBgDrain los trae: sent (url → [ms]) se suma a la cuenta de la app; cupo (url → {cap, at}) se queda si es MÁS BAJO que el de la app.
  _mergeBgSent(sent, cupo) {
    var now = Date.now(), self = this;
    if (sent && typeof sent === 'object') Object.keys(sent).forEach(function(u) {
      var a = Array.isArray(sent[u]) ? sent[u].map(Number).filter(function(x) { return x > 0 && x <= now + 1000 && now - x < QUOTA_WIN_MS; }) : [];
      if (!a.length) return;
      var ext = self._extSent || (self._extSent = {});
      ext[u] = (ext[u] || []).concat(a);
    });
    if (cupo && typeof cupo === 'object') {
      var m = null;
      Object.keys(cupo).forEach(function(u) {
        var c = cupo[u], cap = c && Number(c.cap), at = c && Number(c.at);
        if (!(cap >= 1) || !(at > 0) || at > now + 1000) return;
        var nuevo = cupoRele({ cap: cap, at: at }, _relayHost(u), now), actual = self._relayCap(u, now);
        if (!nuevo || (actual && nuevo >= actual)) return;
        m = self.state.relayCupo || (self.state.relayCupo = {});
        m[u] = { cap: cap, at: at };
      });
      if (m) try { self._saveState(); } catch (e) {}
    }
  },
  _relayCap(u, now) { var m = this.state && this.state.relayCupo; return cupoRele(m && m[u], _relayHost(u), now); },
  // ¿Este relé está lleno este minuto para este sobre? prio: 'alta' (o nada), 'estado' o 'sincro' (politica_reles.CUPO_PARTE)
  _relayFull(r, u, now, prio) { return !!r && !r.gw && !cabePrio(this._relaySent(r, now), this._relayCap(u || r.url, now), prio); },
  // ms hasta que alguno de esos relés tenga sitio (0 = ya hay sitio en alguno)
  _relaySlotIn(list, now, prio) {
    var self = this, best = Infinity;
    list.forEach(function(o) {
      if (!self._relayFull(o.r, o.u, now, prio)) { best = 0; return; }
      var t = o.r._sentT || [], cap = self._relayCap(o.u, now), lim = limitePrio(cap, prio);
      var at = t.length >= lim ? t[t.length - lim] + QUOTA_WIN_MS + 50 : now;
      best = Math.min(best, Math.max(0, at - now));
    });
    return best;
  },
  _relayCount(r, ev, now) {
    if (!r || r.gw) return;
    (r._sentT || (r._sentT = [])).push(now);
    var ps = this._pubStats || (this._pubStats = { t: [], porRele: {} }), cl = (this._evClase && this._evClase.get(ev)) || (ev && ev.kind === BLOB_KIND ? 'archivo (trozo)' : 'otro');
    ps.t.push([now, cl, _relayHost(r.url || ''), (ev && ev.id) || '']);
    if (ps.t.length > 6000) ps.t.splice(0, ps.t.length - 6000);
    // Dueño 06-12 («contar los mensajes que se mandan al relé, un conteo real»): desde que abrió la app, por clase, cada sobre UNA vez
    // (aunque vaya a varios relés) y luego cuántos quedaron guardados en al menos un relé (_relayResult)
    var id = (ev && ev.id) || '';
    if (id) {
      var ids = ps.ids || (ps.ids = new Map()), tot = ps.tot || (ps.tot = {});
      if (!ids.has(id)) { ids.set(id, { cl: cl, ok: false, lig: ev.kind === KIND && this._prioOf(ev) === 'alta' && !this._isBulkEv(ev) }); (tot[cl] || (tot[cl] = { n: 0, ok: 0 })).n++; if (ids.size > 6000) ids.delete(ids.keys().next().value); }
    }
    var h = _relayHost(r.url || ''), n = this._relaySent(r, now), pr = ps.porRele[h] || (ps.porRele[h] = { pico: 0, picoAt: 0 });
    if (n > pr.pico || now - pr.picoAt > PUB_STATS_MS) { pr.pico = n; pr.picoAt = now; }
  },
  // Dueño 06-12: la respuesta de un relé a un sobre mío (OK sí/no): guardado, limitado (ritmo/castigo/política) u otro «no»
  _relayResult(url, id, ok, msg) {
    var ps = this._pubStats, info = ps && ps.ids && ps.ids.get(id);
    if (!info) return; // no es un sobre contado (identificación, buzón de otro…)
    var k = ok ? 'ok' : (tipoLimite(msg) ? 'lim' : 'no');
    (ps.res || (ps.res = [])).push([Date.now(), _relayHost(url || ''), k]);
    if (ps.res.length > 6000) ps.res.splice(0, ps.res.length - 6000);
    if (tipoLimite(ok ? '' : msg) === 'rate') this._limCuenta('no', info.cl);
    if (ok && info.lig) this._limCuenta('sale');
    if (ok && !info.ok) { info.ok = true; ps.tot[info.cl].ok++; }
  },
  // De qué clase es un sobre (para la cuenta del diagnóstico) y su PRIORIDAD en el cupo de cada relé (06-12, condición 5): 'alta' (mensaje,
  // saludo/presencia, ✓✓: nunca se recorta), 'estado' (solo si es grave) o 'sincro' (lo primero que se recorta). true = 'sincro' (la mitad,
  // lo que era el saludo antes del 06-12).
  _marcar(ev, clase, prio) {
    if (!ev) return ev;
    (this._evClase || (this._evClase = new WeakMap())).set(ev, clase);
    if (prio && prio !== 'alta') (this._evPrio || (this._evPrio = new WeakMap())).set(ev, prio === true ? 'sincro' : prio);
    return ev;
  },
  _prioOf(ev) { return (this._evPrio && this._evPrio.get(ev)) || 'alta'; },
  // La prioridad de un paquete que sale por net.send (condición 5): el saludo, los mensajes y las ✓✓ son 'alta'; un mensaje de un ESTADO
  // (ble._estadoOut, estados.js) es 'estado'; la sincronía (sus paquetes «sd» y el reenvío de lo que la sincronía vio que falta) es 'sincro'.
  _prioPaquete(nx, content, opts, calId) {
    if (opts && opts.hello) return 'alta';
    // F-76: la señal de una llamada (calls._signal, id «cs…»; también sus trozos y sus ✓) no se queda en la pausa ni en el tope de un relé
    if (typeof content === 'string' && content.slice(0, 11) !== '{"type":"vf' && /"g?cs[0-9a-f]{12}"/.test(content.slice(0, 300))) return 'llamada';
    // 09-12 ((b)8): un trozo de archivo (chat_stream «t":"f"») es lo PESADO: la mitad del tope del relé, que no gaste el de los textos
    if (typeof content === 'string' && /^\{"v":\d+,"t":"f"/.test(content.slice(0, 20))) return 'pesado';
    if (calId) {
      if (this.ble && this.ble._estadoOut && this.ble._estadoOut.has(calId)) return 'estado';
      var tS = this._calSinc && this._calSinc.get(this._calKey(nx, calId));
      if ((opts && opts.calCausa === 'SINCRO') || (tS && Date.now() - tS < 600000 && !(opts && opts.calCausa))) return 'sincro'; // lo que la sincronía vio que falta (10 min)
      return 'alta';
    }
    var c = typeof content === 'string' ? content.slice(0, 120) : '';
    return /"t":"sd"/.test(c) ? 'sincro' : 'alta';
  },
  _claseDe(content) {
    var c = typeof content === 'string' ? content.slice(0, 300) : '', m = /"type":"([A-Za-z0-9_-]{1,24})"/.exec(c) || /"t":"([A-Za-z0-9_-]{1,24})"/.exec(c) || /"op":"([A-Za-z0-9_-]{1,24})"/.exec(c);
    return m ? m[1] : (c ? 'otro' : 'vacío');
  },
  // Para el diagnóstico: sobres publicados en la última hora por clase y por relé, el pico por minuto y el tope de cada uno
  pubLine() {
    var ps = this._pubStats, now = Date.now(), self = this;
    if (!ps || !ps.t.length) return '';
    var cl = {}, rel = {};
    var vistos = new Set(); // por clase cuenta cada sobre una vez (aunque haya ido a varios relés); por relé, cada envío
    ps.t.forEach(function(a) { if (now - a[0] > PUB_STATS_MS) return; if (!a[3] || !vistos.has(a[3])) { vistos.add(a[3]); cl[a[1]] = (cl[a[1]] || 0) + 1; } rel[a[2]] = (rel[a[2]] || 0) + 1; });
    var cs = Object.keys(cl).sort(function(a, b) { return cl[b] - cl[a]; }).map(function(k) { return k + ' ×' + cl[k]; }).join(', ');
    var rs = Object.keys(rel).map(function(h) {
      var u = ''; self.relays.forEach(function(r, uu) { if (_relayHost(uu) === h) u = uu; });
      var cap = u ? self._relayCap(u, now) : 0, pr = ps.porRele[h];
      return h + ' ' + rel[h] + ' (pico ' + ((pr && now - pr.picoAt < PUB_STATS_MS) ? pr.pico : '?') + '/min' + (cap ? ', tope ' + cap + '/min' : '') + ')';
    }).join(' · ');
    return 'Sobres a los relés (última hora): ' + (cs || 'ninguno') + ' · por relé: ' + rs + (this._fullSkips ? ' · sobres que no fueron a un relé lleno: ' + this._fullSkips : '') + this._resLine(rel, now); // i18n-ok: diagnóstico
  },
  // Dueño 06-12: qué contestó cada relé (última hora; «sin respuesta» = enviados que no contestó o aún no) y el total desde que abrió
  // la app por clase: sobres y cuántos quedaron guardados en al menos un relé
  _resLine(rel, now) {
    var ps = this._pubStats, by = {};
    (ps.res || []).forEach(function(a) { if (now - a[0] > PUB_STATS_MS) return; var o = by[a[1]] || (by[a[1]] = { ok: 0, lim: 0, no: 0 }); o[a[2]]++; });
    var rr = Object.keys(rel).map(function(h) {
      var o = by[h] || { ok: 0, lim: 0, no: 0 }, sin = Math.max(0, rel[h] - o.ok - o.lim - o.no);
      return h + ' guardó ' + o.ok + (o.lim ? ', limitó ' + o.lim : '') + (o.no ? ', rechazó ' + o.no : '') + (sin ? ', sin respuesta ' + sin : '');
    }).join(' · ');
    var tot = {}; // las tandas («juntos (ack+ack)»…), en una sola cuenta: ya salen una a una en la última hora
    Object.keys(ps.tot || {}).forEach(function(k) { var j = k.replace(/^juntos \(.*$/, 'juntos'), o = tot[j] || (tot[j] = { ok: 0, n: 0 }); o.ok += ps.tot[k].ok; o.n += ps.tot[k].n; });
    var ts = Object.keys(tot).sort(function(a, b) { return tot[b].n - tot[a].n; }).map(function(k) { return k + ' ' + tot[k].ok + '/' + tot[k].n; }).join(', ');
    return (rr ? '\n  Respuesta de los relés (última hora): ' + rr : '') + (ts ? '\n  Desde que abrió la app (guardados/enviados): ' + ts : '') + this._limLinea(); // i18n-ok: diagnóstico
  },
  // F-163 (coordinación 24-12: con datos reales se decide si la primera pausa sobra): a qué clase de sobre fue cada «no» de ritmo, cómo salió el
  // mensaje de prueba (F-162) y cuánto estuvieron frenados los mensajes: del primero que no pudo salir al siguiente aceptado
  _limCuenta(que, cl) {
    var ps = this._pubStats, now = Date.now(); if (!ps) return;
    var c = ps.lim || (ps.lim = { cl: {}, si: 0, no: 0, desde: 0, t: [] });
    if (que === 'no') c.cl[cl || 'otro'] = (c.cl[cl || 'otro'] || 0) + 1;
    else if (que === 'frena') { if (!c.desde) c.desde = now; }
    else if (que === 'sale') { if (c.desde) { c.t.push(now - c.desde); c.desde = 0; if (c.t.length > 200) c.t.shift(); } }
    else c[que === 'prueba_si' ? 'si' : 'no']++;
  },
  _limLinea() {
    var c = this._pubStats && this._pubStats.lim; if (!c || !(Object.keys(c.cl).length + c.si + c.no + c.t.length + c.desde)) return ''; // sin ningún «no», sin línea
    var k = Object.keys(c.cl).sort(function(a, b) { return c.cl[b] - c.cl[a]; }).map(function(x) { return x + ' ' + c.cl[x]; }).join(', '), t = c.t.slice().sort(function(a, b) { return a - b; }), s = function(x) { return Math.round(x / 1000) + ' s'; };
    return '\n  Límites de ritmo desde que abrió la app: ' + (k || 'ninguno') + (c.si + c.no ? ' (prueba con un mensaje: ' + c.si + ' sí, ' + c.no + ' no)' : '') +
      (t.length ? ' · mensajes frenados ' + t.length + (t.length === 1 ? ' vez' : ' veces') + ': mediana ' + s(t[Math.floor(t.length / 2)]) + ', peor ' + s(t[t.length - 1]) : '') + (c.desde ? ' · frenados ahora' : ''); // i18n-ok: diagnóstico
  },
  // Un relé limitó por ritmo: aprende su tope con lo que le mandé en el último minuto (sobrevive al reinicio)
  _relayLearnCap(u, r, now) {
    if (!this.state) return;
    var okT = (r._okT || []).filter(function(t) { return now - t <= QUOTA_WIN_MS; }), n = okT.length;
    if (!n) return; // rechazó todo: no hay ritmo que aprender (lo cubre la pausa)
    var m = this.state.relayCupo || (this.state.relayCupo = {}), prev = this._relayCap(u, now);
    m[u] = aprenderCupo(m[u], _relayHost(u), n, now);
    console.log('[NET] Relé ' + _relayHost(u) + ' limitó tras aceptarme ' + n + ' sobre(s) en el último minuto: tope ' + (prev ? prev + ' → ' : '') + m[u].cap + ' por minuto; lo que no quepa va a los demás relés'); // i18n-ok: registro
    try { this._saveState(); } catch (e) {}
  },
  // 3350: ¿algún relé limitó o castigó hace poco? (lo de fondo, como Fénix, cede internet mientras tanto)
  // ¿Todos los relés por los que publico han limitado hace menos de ms? Un «no» más a algo prescindible alarga el freno del aviso de presencia
  todosLimitan(ms) { var now = Date.now(), n = 0, l = 0; this.relays.forEach(function(r) { if (!r.open || r.lo || r.fetchOnly) return; n++; if (r.limitKind === 'rate' && now - (r.limitAt || 0) < ms) l++; }); return n > 0 && l === n; },
  relayLimitedRecently(ms) { return !!this._limitAt && Date.now() - this._limitAt < (ms || LIMIT_CALM_MS); },
  // ---------- Fase 1 (28-11, contrato B.5): «dónde leo» ----------
  // Los relés donde escucho de verdad (la app y, desde la fase 1, también la parte nativa: la misma lista). Va en mi saludo cifrado.
  // 07-12 (revisión «APK release delay», SEG-3): sin un relé que lleva > LEE_CAIDO_MS caído (con otros abiertos). Antes seguía en el
  // anuncio: si eran los dos del par de una etiqueta, quien me escribe publicaba solo ahí y no me llegaba. Ahora el anuncio nuevo (el
  // latido lo manda: _readsChanged) le hace publicar donde leo de verdad y subir allí lo que dejó en el par (LISTA_NUEVA). Sin ninguno
  // abierto (sin internet) la lista no cambia. El freno: 30 s caído y el mismo conjunto dos latidos seguidos.
  myReads() {
    var self = this, out = [], now = Date.now(), dn = this._leeDown || (this._leeDown = new Map()), alguno = false;
    if (!this._oida && !this._oidaVuelve) this.relays.forEach(function(r) { if (r.open) alguno = true; }); // F-226: sueltos no son caídos: lo que anuncio no cambia
    if (!alguno) dn.clear();
    this.relays.forEach(function(r, u) {
      if (r.gw || r.fetchOnly || !(typeof self._subWanted !== 'function' || self._subWanted(r))) return;
      if (r.open) dn.delete(u); else if (!dn.has(u)) dn.set(u, now);
      if (alguno && !r.open && now - dn.get(u) > LEE_CAIDO_MS) return;
      out.push(u);
    });
    return out.slice(0, 12);
  },
  // 29-11 (contrato G.2): la versión de mi anuncio; sube cuando cambia el conjunto de relés donde leo (se guarda: sobrevive al reinicio)
  _readsVersion(list) {
    var k = (list || []).join(','), st = this.state;
    if (!st) return 0;
    this._repNote(list);
    if (!st.myLee || st.myLee.k !== k) { st.myLee = { k: k, v: ((st.myLee && st.myLee.v) || 0) + 1 }; try { this._saveState(); } catch (e) {} }
    return st.myLee.v;
  },
  // 29-11 (diag. Redmi 28-11 16:36: pasó a datos, escuchaba 1–3 relés y el S24 le seguía publicando en los 4 de su anuncio viejo): si
  // cambió el conjunto donde leo y sigue igual un latido después (15 s: que no baile mientras abren los relés), se lo digo a TODOS mis
  // contactos, no solo a los que están en línea (al dormido le queda en su buzón). Lo llama el latido (tick).
  _readsChanged() {
    if (typeof this.online === 'function' && !this.online()) return false;
    var k = this.myReads().join(',');
    if (this._leeSaid === undefined) { this._leeSaid = k; return false; }
    if (!k || k === this._leeSaid) { this._leeCand = null; return false; }
    if (this._leeCand !== k) { this._leeCand = k; this._leeCandAt = Date.now(); return false; }
    if (Date.now() - this._leeCandAt < LEE_ASIENTA_MS && !this._leeUrge(k.split(','))) return false;
    this._leeSaid = k; this._leeCand = null;
    console.log('[RUTA] Cambió dónde leo (' + this.myReads().map(_relayHost).join(', ') + '): se lo digo a todos mis contactos'); // i18n-ok: registro
    this._helloAll(true);
    return true;
  },
  // F-143 (diagnóstico de un S24: 6 avisos a los 35 contactos en 22 min, y un relé nos frenó por ello): un relé que cae o vuelve no es una
  // noticia mientras cada contacto conserve alguno donde escribirme (lo que deja en el caído se le pide al volver). reparto.js, urgeDecirlo
  _leeUrge(leo) {
    var self = this, u = this._repU(), pares = [], ya = new Set();
    this.inTags.forEach(function(nx, tag) { if (ya.has(nx)) return; ya.add(nx); /* la de hoy va primero */ if (!(self.ble && typeof self.ble.miembroDe === 'function' && self.ble.miembroDe(nx))) pares.push(self._repFromV(nx) ? repartoDe(tag, u) : []); });
    var gf = this.grpTagFrom || new Map(); // y las de sus sobres de grupo, que van a su propio par
    (this.grpTags || new Map()).forEach(function(gid, tag) { var de = gid + '|' + gf.get(tag); if (ya.has(de)) return; ya.add(de); if (self._repFrom(_nidLc(gf.get(tag)))) pares.push(repartoDe(tag, u)); });
    return urgeDecirlo(this._leeSaid.split(','), leo, pares);
  },
  // Los relés que conozco (los de siempre, los de reserva y el propio): solo de esos se acepta un anuncio (politica_reles.lecturasDe)
  _relayPool() {
    var out = [];
    [this._pubRelayUrls(), this._ownList(), this._sparePool(), this.relayUrls()].forEach(function(l) { (l || []).forEach(function(u) { if (out.indexOf(u) < 0) out.push(u); }); });
    return out;
  },
  // ===== SEG-3 (07-12): reparto de etiquetas entre relés (src/core/ruta/reparto.js) =====
  _repU() { try { return this._pubRelayUrls() || []; } catch (e) { return []; } },
  _repH() { // NEXO_SIN_REPARTO: contraprueba (sin reparto)
    if (typeof window !== 'undefined' && window.NEXO_SIN_REPARTO) return '';
    var u = this._repU(); if (this._repHk !== u.join(',')) { this._repHk = u.join(','); this._repHv = huellaUniverso(u); } return this._repHv; },
  // Una lista de «dónde leo» que anuncié (o que leerá mi parte nativa): se recuerda 24 h (alguien puede tener esa)
  _repNote(list) {
    var st = this.state; if (!st || !Array.isArray(list) || !list.length) return;
    var now = Date.now(), k = list.join(','), h = (st.myLeeHist || []).filter(function(x) { return x && now - x.at < REPARTO_HIST_MS && x.k !== k; });
    h.push({ k: k, at: now }); st.myLeeHist = h.slice(-8);
  },
  _repHist() { var now = Date.now(); return ((this.state && this.state.myLeeHist) || []).filter(function(x) { return x && now - x.at < REPARTO_HIST_MS; }).map(function(x) { return x.k.split(','); }); },
  // ¿Este contacto publica lo mío repartido (me lo confirmó con mi misma huella)? → puedo escuchar sus etiquetas solo en su par
  _repFrom(nx) { var t = this.state && this.state.peerTk; return !!(t && nx && t[nx] && t[nx] === this._repH()); },
  // ¿Este contacto escucha repartido con mi misma lista común? → le publico solo en el par de la etiqueta
  _repTo(nx) { var t = this.state && this.state.peerTs; return !!(t && nx && t[nx] && t[nx] === this._repH()); },
  // Lo que viaja en un sobre de pareja: «te publico repartido» (tk)
  _repFields(nx, body) { if (this._repTo(nx)) body.tk = this._repH(); },
  // Lo que llega (de _deliver): ts (en saludo/aviso) = él escucha repartido; tk (solo en sobre de pareja de su app) = me publica repartido
  _repRx(nx, o) {
    var st = this.state, ch = false;
    if (typeof o.ts === 'string' && /^[0-9a-f]{8}$/.test(o.ts)) { var ts = st.peerTs || (st.peerTs = {}); if (ts[nx] !== o.ts) { ts[nx] = o.ts; ch = true; } }
    if (o.pv === 1 && !o.ps && !o.r) {
      var tk = st.peerTk || (st.peerTk = {}), v = (typeof o.tk === 'string' && /^[0-9a-f]{8}$/.test(o.tk)) ? o.tk : '';
      if ((tk[nx] || '') !== v) { if (v) tk[nx] = v; else delete tk[nx]; ch = true; this._tagSig = ''; console.log('[NET] ' + nx + (v ? ': publica lo mío en el par de relés de cada etiqueta (reparto)' : ': publica lo mío como siempre (sin reparto)')); } // i18n-ok: registro
    }
    if (ch) this._saveState();
  },
  // (b)7 (09-12, diag. S24 c283 3251: nos.lol y nostr.mom no abrían desde el Wi-Fi del dueño y sí desde fuera): «a tu relé X no llego».
  // Con el par de la etiqueta en relés que desde MI red no abren, lo mío no salía (pendiente sin ✓) aunque él leyera otros que sí me
  // abren. Ahora: (1) digo qué relés no me abren (nl) en mi aviso de presencia (él lo escucha por autor, en todos sus relés: mi saludo a
  // él iría justo al par que no me abre) y en mis saludos; (2) él, si alguno es de los que lee, escucha MIS etiquetas en TODOS los suyos
  // (como sin reparto; su parte nativa igual: rf = 0) y me lo confirma en su saludo (te = 1); (3) con su te, le publico en toda su lista
  // (rep = 0 para mi nativo). Sin su te, como antes: solo el par (un común fuera del par daría un ✓ falso).
  // «No me abre»: un relé que intenté y no llegó a abrir ≥ RELAY_DEAD_FAILS veces seguidas, con otros abiertos (sin internet no es el relé).
  // Se recuerda 30 min (o hasta cambiar de red): el que no abre sale de mi lista (entra uno de reserva) y sin memoria lo olvidaría.
  _noAbren() {
    var m = this._naMem || (this._naMem = new Map()), now = Date.now(), cambio = this._netChangeAt || 0;
    if (!this._realOpenCount() || this.gwOnly()) return [];
    this.relays.forEach(function(r, u) { if (r.gw || r.fetchOnly) return; if (r.open) m.delete(u); else if ((r.fails || 0) >= RELAY_DEAD_FAILS) m.set(u, now); });
    m.forEach(function(t, u) { if (now - t > 1800000 || t < cambio) m.delete(u); });
    return Array.from(m.keys()).sort().slice(0, 12);
  },
  // ¿Me dijo que no le abren relés de los que leo? (su aviso o saludo de las últimas 24 h)
  _nlToca(nx) {
    var a = this.state && this.state.peerNl && this.state.peerNl[nx];
    if (!a || !(Date.now() - a.at < REPARTO_HIST_MS)) return false;
    var leo = []; try { leo = this.myReads(); } catch (e) {}
    return a.l.some(function(u) { return leo.indexOf(u) >= 0; });
  },
  // Receptor: lo suyo se escucha solo en el par (reparto) salvo que me haya dicho que alguno de los que leo no le abre
  _repFromV(nx) { return this._repFrom(nx) && !this._nlToca(nx); },
  // Emisor: le publico solo en el par salvo que me confirme que lo mío lo escucha en todos los suyos (te, 24 h)
  _repToV(nx) { var e = this.state && this.state.peerTe && this.state.peerTe[nx]; return this._repTo(nx) && !(e && Date.now() - e < REPARTO_HIST_MS); },
  // Lo que llega de su APP (aviso de presencia o saludo; no el de su parte nativa): nl siempre; te solo en el saludo a mí
  _nlRx(nx, o) {
    if (!o.h || o.r) return;
    var st = this.state, self = this, ch = false, antes = this._nlToca(nx);
    var l = Array.isArray(o.nl) ? o.nl.filter(function(u) { return typeof u === 'string' && u.length < 200; }).slice(0, 12) : [];
    var nl = st.peerNl || (st.peerNl = {}), prev = nl[nx];
    if (l.length) { if (!prev || prev.l.join() !== l.join()) ch = true; nl[nx] = { l: l, at: Date.now() }; } else if (prev) { delete nl[nx]; ch = true; }
    if (!o.ps) {
      var te = st.peerTe || (st.peerTe = {}), v = o.te === 1;
      if (v !== !!te[nx]) { console.log('[RUTA] ' + nx + (v ? ' escucha lo mío en todos sus relés (a alguno no llego): le publico en todos los suyos' : ' vuelve a escuchar lo mío solo en el par de cada etiqueta')); ch = true; } // i18n-ok: registro
      if (v && !te[nx]) setTimeout(function() { var b = self.ble; if (!b || typeof b._avisar !== 'function') return; if (b._resendBackoff) b._resendBackoff.delete(nx); b._avisar(nx, 'ya_en_todos'); }, 300); // F-285: lo que esperaba por ese par sale ya; los textos de antes se quedaban «cargando» otros 10 s
      if (v) te[nx] = Date.now(); else delete te[nx];
    }
    var ahora = this._nlToca(nx), di = st.teDi || (st.teDi = {});
    if (ahora !== antes || (ahora && !di[nx])) { di[nx] = { n: 0, at: Date.now() }; ch = true; } // F-121: se le repite (_teTick)
    if (!ch) return;
    this._saveState();
    if (ahora === antes) return;
    var leo = []; try { leo = this.myReads(); } catch (e) {}
    console.log('[RUTA] ' + nx + (ahora ? ' no llega a ' + l.filter(function(u) { return leo.indexOf(u) >= 0; }).map(_relayHost).join(', ') + ': escucho lo suyo en todos mis relés y se lo digo' : ' ya llega a mis relés: lo suyo, otra vez solo en su par')); // i18n-ok: registro
    setTimeout(function() { Promise.resolve(self.tick()).catch(function() {}).then(function() { self._hello(nx); }); }, 0); // primero escuchar en todos, luego decírselo
  },
  // F-121 (nollego --pierde): «lo tuyo lo escucho en todos» (te), o que ya no, se decía UNA vez y a quien sabe de presencia no se le vuelve
  // a saludar: perdido ese saludo, él seguía publicando en el par que no le abre. Se repite a los 10 s, 30 s y 2 min (en el latido) y,
  // mientras siga haciendo falta, cada 6 h (él lo olvida a las 24 h). En disco: reiniciar no lo pierde ni lo empieza de nuevo.
  _teTick() {
    var self = this, d = this.state && this.state.teDi, now = Date.now(), ch = false;
    if (!d || !this._realOpenCount()) return;
    Object.keys(d).forEach(function(nx) {
      var x = d[nx], w = x.n < TE_REPITE_MS.length ? TE_REPITE_MS[x.n] : (self._nlToca(nx) ? TE_RENUEVA_MS : 0);
      if (!w) { delete d[nx]; ch = true; return; }
      if (!self.pairs.has(nx) || (now >= x.at && now - x.at < w)) return;
      x.n++; x.at = now; ch = true;
      self._hello(nx);
    });
    if (ch) this._saveState();
  },
  // Receptor: las etiquetas (#p) y claves NIP-42 que van en el relé r. Las de quien publica repartido, solo en su par; el resto, en todos
  // 07-12 (CI datosmoviles F6): para repartir cuenta dónde leo DE VERDAD (abiertos). Antes, la lista que anuncio: con los dos relés del
  // par de una etiqueta caídos (o soltados) esa etiqueta no se escuchaba en ningún lado hasta que volvieran; ahora va a los abiertos.
  // Dónde leo ahora. F-85: un relé que está abriendo o se acaba de caer sigue contando LEE_CAIDO_MS (quien me escribe publica en el par de mi
  // etiqueta, y al volver se le pide lo suyo): si no, los demás recibían todas mis etiquetas y a los segundos había que rehacer sus conexiones
  _leoAbiertos() {
    var self = this, now = Date.now(), f = this._leoFuera || (this._leoFuera = new Map());
    return this.myReads().filter(function(u) {
      var r = self.relays.get(u);
      if (r && (r.open || (self._oida && self._oida.sueltos.has(u)) || self._vuelveYa(r))) { f.delete(u); return true; } // F-33: el que se reabre por el reparto sigue contando
      if (!f.has(u)) f.set(u, now);
      return now - f.get(u) < LEE_CAIDO_MS;
    });
  },
  _tagsOn(r) {
    var self = this, u = this._repU(), leo = this._leoAbiertos(), hist = this._repHist(), url = r && r.url, p = [], keys = [], sk = this.tagSk || new Map();
    var add = function(tag, split) { if (split && !self._parMudo(tag, u) && !escuchaEn(tag, u, leo, hist, url)) return; p.push(tag); var k = sk.get(tag); if (k) keys.push(k); };
    (this.inTags || new Map()).forEach(function(nx, tag) { if (self._ayerSobra(r, tag)) return; /* F-152 */ add(tag, self._repFromV(nx)); }); // (b)7: salvo que me diga que no llega
    if (!(r && r.paso)) (this.reqTags || new Map()).forEach(function(k0, tag) { add(tag, false); }); // solicitudes: quien manda no sabe dónde leo. F-124: por el internet de un desconocido no se piden
    if (this._viejasTocan(r)) this.reqViejas.forEach(function(k0, tag) { add(tag, false); }); // F-176
    var gf = this.grpTagFrom || new Map();
    (this.grpTags || new Map()).forEach(function(gid, tag) { add(tag, self._repFrom(_nidLc(gf.get(tag)))); });
    return { p: p, keys: keys };
  },
  // F-290: está con internet prestado: oye UN relé, el que le abre quien se lo presta, y no el que anunció: se le publica en todos los míos. Antes, solo en
  // dos de los que anunció: si no era uno de esos, el texto quedaba «guardado donde lee» y no le llegaba hasta tener internet propio (o > 3 min)
  _porPrestado(nx) { var p = this.peers && this.peers.get(_nidLc(nx)); return !!(p && p.gw); },
  // Dónde lee este contacto (su último anuncio, si sigue vigente y cruza con lo mío) o null (= no lo sé: a todos los míos, como hasta la 3167)
  peerReads(nx) {
    var a = this.state && this.state.peerLee && this.state.peerLee[nx];
    return a ? lecturasDe(a, this._relayPool(), Date.now()) : null;
  },
  // Llegó su anuncio (saludo de su app o de su parte nativa): se guarda (sobrevive al reinicio; caduca a las 24 h)
  // v (29-11, contrato G.2): el número de versión de su anuncio (sube cada vez que cambia su conjunto). Una versión MAYOR gana siempre,
  // aunque su hora sea anterior (su reloj se corrigió hacia atrás: antes el anuncio viejo quedaba congelado); sin versión (su parte nativa,
  // o una app anterior) o con la misma, gana la hora más nueva. La hora se guarda como mucho «ahora» (un reloj adelantado ya no lo anula).
  _notePeerReads(nx, lee, t, v) {
    if (!Array.isArray(lee) || !(t > 0)) return;
    var list = lee.filter(function(u) { return typeof u === 'string' && u.length < 200; }).slice(0, 12);
    if (!this.state.peerLee) this.state.peerLee = {};
    var prev = this.state.peerLee[nx], hasV = typeof v === 'number' && v > 0 && v < 1e9;
    t = Math.min(t, Date.now());
    if (prev && !(hasV && typeof prev.v === 'number' && v > prev.v) && prev.at >= t) return;
    var same = prev && prev.lee.join() === list.join();
    this.state.peerLee[nx] = { lee: list, at: t };
    if (hasV) this.state.peerLee[nx].v = v; else if (prev && typeof prev.v === 'number') this.state.peerLee[nx].v = prev.v;
    if (!same) {
      var mine = lecturasDe({ lee: list, at: t }, this._relayPool(), Date.now());
      try { if (mine && typeof this.calListaNueva === 'function') this.calListaNueva(nx, mine, Date.now()); } catch (e) {} // fase 1b: lo guardado donde ya no lee
      console.log('[RUTA] ' + nx + ' lee en ' + list.length + ' relé(s)' + (mine ? ' (' + mine.map(_relayHost).join(', ') + '): le publico solo ahí' : ' que no son de los míos: le publico en los míos')); // i18n-ok: registro
      this._saveState();
    }
  },
  _openTheirs(nx, lee) {
    var self = this, now = Date.now(), m = this._theirsAt || (this._theirsAt = new Map()), n = 0;
    if (typeof this.ensureRelay !== 'function' || (typeof this.gwOnly === 'function' && this.gwOnly())) return 0;
    (lee || []).forEach(function(u) {
      if (n >= 2 || now - (m.get(u) || 0) < 60000) return;
      var r = self.relays.get(u);
      if (r && r.open && r.ws) return;
      m.set(u, now); n++;
      console.log('[RUTA] ' + nx + ' lee en ' + _relayHost(u) + ' y no lo tengo abierto: lo abro'); // i18n-ok: registro
      try { self.ensureRelay(u, 6000, true).catch(function() {}); } catch (e) {}
    });
    return n;
  },
  // Una línea [RUTA] (con freno: una por contacto y motivo cada 60 s) cuando no se publica por no tener libre ninguno de sus relés
  _routeNote(nx, motivo, lee) {
    var k = nx + '|' + motivo, now = Date.now(), m = this._routeSaid || (this._routeSaid = new Map());
    if (now - (m.get(k) || 0) < 60000) return;
    m.set(k, now);
    console.log('[RUTA] ' + nx + ': ' + (motivo === 'en_pausa' ? 'sus relés (' + lee.map(_relayHost).join(', ') + ') están en pausa' : 'ninguno de sus relés (' + lee.map(_relayHost).join(', ') + ') está abierto') + ': queda pendiente sin mandar (sin ✓ en uno que no lee)'); // i18n-ok: registro
  },
  // Pausas compartidas con la parte nativa: las mías ({url: {kind,n,at,hasta}}) y juntar las que trae el nativo al volver la app
  relayPauses() {
    var out = {}, now = Date.now();
    this.relays.forEach(function(r, u) { if (!r.gw && r.limitKind && r.coolUntil) out[u] = { kind: r.limitKind, n: r.limitN || 1, at: r.limitAt || 0, hasta: r.coolUntil }; });
    return juntarPausas(out, {}, now);
  },
  mergeRelayPauses(theirs) {
    var self = this, now = Date.now(), j = juntarPausas(this.relayPauses(), theirs || {}, now), n = 0;
    Object.keys(j).forEach(function(u) {
      var r = self.relays.get(u), x = j[u]; if (!r || r.gw) return;
      if ((r.coolUntil || 0) < x.hasta) { r.coolUntil = x.hasta; r.limitKind = x.kind; r.limitN = x.n; r.limitAt = x.at; if (x.hasta > now) n++; }
    });
    if (n) { this._limitAt = Math.max(this._limitAt || 0, now); console.log('[NET] La parte nativa dejó ' + n + ' relé(s) en pausa para publicar: los respeto'); } // i18n-ok: registro
    return n;
  },
  // Fase 1 (contrato B.5.3): PUNTUAR los relés con lo que contestan a lo que publicamos (aceptación, tiempo hasta el OK, castigos en 24 h).
  // Ordena los destinos y sale en el diagnóstico cada 10 min («[NET] Puntos de los relés»).
  _relayScore(url, r, ok, msg) {
    if (!r || r.gw) return;
    var now = Date.now(), ms = r._evAt ? now - r._evAt : 0, castigo = !ok && !!tipoLimite(msg);
    if (ok) { var okT = r._okT || (r._okT = []); okT.push(now); while (okT.length && now - okT[0] > QUOTA_WIN_MS) okT.shift(); } // 02-12: aceptados en el último minuto (tope por relé)
    var m = this._puntos || (this._puntos = {});
    m[url] = anotarPuntos(m[url], ok, ms, castigo, now);
    if (now - (this._puntosSaid || 0) > 600000) {
      this._puntosSaid = now;
      var self = this, txt = Object.keys(m).map(function(u) { var s = m[u]; return _relayHost(u) + ' ' + puntuar(s, now) + ' (' + s.ok + '/' + s.pub + ' OK, ' + s.tOk + ' ms' + (s.castigos.length ? ', ' + s.castigos.length + ' castigos 24 h' : '') + ')'; });
      console.log('[NET] Puntos de los relés: ' + txt.join(' · ')); // i18n-ok: registro
    }
  },
  // (b)9 «relé mudo para escribir» (dueño 09-12: «Conectando…» y mensajes que tardan): un relé que manda lo que leo pero NO contesta OK a lo
  // que publico no bajaba de puntos (solo se anotaba al llegar un OK/no) y seguía entrando en las 2 copias; cada envío esperaba por él.
  // Ahora el OK que no llega en COPIAS.OK_MS cuenta como publicado sin OK, y SIN_OK_SEGUIDOS seguidos lo ponen en pausa corta para
  // publicar (entra otro de su lectura o de reserva). Un OK que llega tarde no se cuenta dos veces y quita la racha.
  _sinOk(r, id) {
    if (!r || r.gw) return;
    var ids = r._sinOkIds || (r._sinOkIds = new Set()); ids.add(id); if (ids.size > 200) ids.delete(ids.values().next().value);
    this._relayScore(r.url, r, false, 'sin OK');
    r._sinOkN = (r._sinOkN || 0) + 1;
    var self = this, now = Date.now();
    // que llegue manda: si es el ÚLTIMO relé abierto sin pausa, no se le pausa (la conexión del teléfono se revisa por _dropSilent)
    var otros = Array.from(this.relays.values()).some(function(x) { return x !== r && !x.gw && x.open && !self.relayCooling(x, now); });
    if (r._sinOkN >= SIN_OK_SEGUIDOS && otros) {
      r._sinOkN = 0;
      if ((r.coolUntil || 0) < now + SIN_OK_PAUSA_MS) { r.coolUntil = now + SIN_OK_PAUSA_MS; r.limitKind = 'no-confirma'; r.limitAt = now; }
      console.log('[NET] ' + _relayHost(r.url || '') + ' no confirma lo que publico (' + SIN_OK_SEGUIDOS + ' sin OK seguidos): pausa de ' + Math.round(SIN_OK_PAUSA_MS / 1000) + ' s para publicar'); // i18n-ok: registro
    }
  },
  _ordenReles(urls) { return ordenarReles(urls, this._puntos || {}, Date.now()); },
  // 06-12 (condición 8): los relés de un envío (objetos) en el orden en que se usan: las COPIAS.N primeras son las copias; el resto, reserva.
  // Por puntuación, sin los que están cerca de su tope este minuto (se desvía antes del castigo), con más hueco libre y rotando.
  _copiasOrden(list, now, prio) {
    var self = this, m = this._puntos || {};
    var cand = list.map(function(r) {
      var u = r.url, sent = self._relaySent(r, now), lim = limitePrio(self._relayCap(u, now), prio);
      return { u: u, p: puntuar(m[u], now), cerca: cercaDelTope(sent, lim), libre: lim ? lim - sent : Infinity };
    });
    this._copiaRot = (this._copiaRot || 0) + 1;
    var byU = new Map(list.map(function(r) { return [r.url, r]; }));
    return elegirCopias(cand, this._copiaRot).map(function(u) { return byU.get(u); });
  },
  // 3348: ¿este relé está en pausa para publicar?
  // 29-11 (contrato G.1): bulk = el sobre es PESADO: además de la pausa general cuenta la pausa de lo pesado (r.bulkLim)
  relayCooling(r, now, bulk) { now = now || Date.now(); return !!(r && !r.gw && ((r.coolUntil && r.coolUntil > now && (bulk || !this._sondaVale(r, true))) || (bulk && r.bulkLim && r.bulkLim.hasta > now))); },
  // F-162 (cargarele.js con archivos: textos de 0,4 s a 26–42 s): el «no» de ritmo fue a lo PESADO y la pausa callaba también los textos. En esa pausa
  // sale UN mensaje de prueba por relé, si no hay otro relé libre: si lo acepta, los textos siguen y lo pesado espera; si no, pausa entera, sin alargarla.
  // r.sonda = { hasta: la pausa a la que pertenece, id: el mensaje de prueba, ok: lo aceptó }. Si la pausa cambia, no vale.
  _sondaVale(r, ok) { var s = r && r.sonda; return !!(s && s.hasta === r.coolUntil && (ok ? s.ok : !s.id)); },
  _sondaPasa(r, ev, prio, now) { return !!(r && r.open && r.ws && !r.gw && ev.kind === KIND && prio === 'alta' && !this._isBulkEv(ev) && r.coolUntil > now && this._sondaVale(r) && this._sondaToca(r, now)); },
  _sondaOk(r, id) { var s = r && r.sonda; if (s && s.id === id && s.hasta === r.coolUntil && !s.ok) { s.ok = true; this._limCuenta('prueba_si'); this._frenaArma(); console.log('[NET] ' + _relayHost(r.url || '') + ' sí acepta mensajes: en pausa solo lo pesado'); } }, // i18n-ok: registro
  // F-76 (dueño 22-12: videollamada sin conexión directa; con los relés en pausa por la voz, la oferta y los candidatos se perdían): ¿puede
  // salir esta señal de llamada por un relé en pausa? Por límite de ritmo o «no confirma», sí (pocas por minuto); castigado o por política, no.
  _senalPasa(r, now) {
    if (!r || !r.open || !r.ws || r.gw || /^(ban|policy|rechaza)$/.test(r.limitKind || '')) return false;
    var t = r._senT = (r._senT || []).filter(function(x) { return now - x < SENAL_PAUSA_MS; });
    return t.length < SENAL_PAUSA_N;
  },
  // F-76 (c): ¿aguantan los relés de ese contacto imágenes más seguidas? Uno abierto de los que lee, sin pausa ni tope por minuto conocido,
  // y ningún límite en los últimos 5 min (la voz va primero)
  relesHolgados(nx) {
    var self = this, now = Date.now(), lee = this.peerReads(nx), si = false;
    if (now - (this._limitAt || 0) < LIMIT_CALM_MS || this.gwOnly()) return false;
    this.relays.forEach(function(r, u) { if (r.open && r.ws && !r.gw && (lee ? lee.indexOf(u) >= 0 : !r.lo) && !self.relayCooling(r, now) && !self._relayCap(u, now)) si = true; });
    return si;
  },
  // F-76 (oxtr rechazó 2871 de 2871 en una llamada): NO_SEGUIDOS «no» seguidos sin ningún OK → pausa para publicar (1 min, se dobla hasta
  // 10; al vencer se prueba otra vez). Si es el único relé libre, no. Un OK o identificarse bien (NIP-42) quita la racha.
  _relayNoSeguido(url, r, msg, id) {
    if (!r || r.gw || (id && !(r._msgIds && r._msgIds.has(id)))) return; // solo los «no» a un mensaje ligero (ni a lo pesado ni a la presencia)
    r._noN = (r._noN || 0) + 1;
    var self = this, now = Date.now();
    if (r._noN < NO_SEGUIDOS || this.relayCooling(r, now)) return;
    if (!Array.from(this.relays.values()).some(function(x) { return x !== r && !x.gw && !x.lo && x.open && !self.relayCooling(x, now); })) return;
    var ms = Math.min(NO_PAUSA_MS * Math.pow(2, r._noVez || 0), NO_PAUSA_MAX_MS);
    r._noVez = (r._noVez || 0) + 1; r._noN = NO_SEGUIDOS - 1; // al vencer la pausa, un «no» más basta
    r.coolUntil = now + ms; r.limitKind = 'rechaza'; r.limitN = r._noVez; r.limitAt = now; r.limitMsg = String(msg || '').substring(0, 120);
    console.log('[NET] ' + _relayHost(url) + ' rechaza todo lo que publico («' + r.limitMsg.substring(0, 90) + '»): pausa de ' + Math.round(ms / 1000) + ' s para publicar'); // i18n-ok: registro
    try { if (typeof this._spareCheck === 'function') this._spareCheck(); } catch (e) {}
  },
  _relayNoFin(r) { if (!r || !(r._noN || r._noVez)) return; r._noN = 0; r._noVez = 0; if (r.limitKind === 'rechaza') r.coolUntil = 0; },
  _coolEnd(r, bulk) { return Math.max((r && r.coolUntil) || 0, (bulk && r && r.bulkLim && r.bulkLim.hasta) || 0); },
  // 29-11: apuntar qué eventos pesados salieron por este relé (para saber, cuando diga «no», si el rechazado era pesado)
  _markBulk(r, ev) {
    if (!r || !ev || !ev.id || !this._isBulkEv(ev)) return;
    var m = r.bulkIds || (r.bulkIds = new Map());
    m.set(ev.id, 1);
    if (m.size > 400) m.delete(m.keys().next().value);
  },
  // 29-11 (dueño 28-11: «el diagnóstico debe salir completo»; el 28-11 no se pudo saber por qué el S24 tuvo los relés 4 h en pausa):
  // una línea por relé con su pausa: tipo, a qué afecta, el TEXTO del «no», desde cuándo y hasta cuándo (también las que ya terminaron hoy)
  relayLines() {
    var self = this, out = [], now = Date.now(), hh = function(t) { var d = new Date(t), z = function(n) { return ('0' + n).slice(-2); }; return (d.toDateString() === new Date().toDateString() ? '' : z(d.getDate()) + '-' + z(d.getMonth() + 1) + ' ') + z(d.getHours()) + ':' + z(d.getMinutes()) + ':' + z(d.getSeconds()); };
    var tipo = { rate: 'límite de ritmo', ban: 'castigo', policy: 'política del relé', rechaza: 'rechaza todo' };
    var una = function(x, que) { return (x.hasta > now ? 'EN PAUSA para ' : 'estuvo en pausa para ') + que + ': ' + (tipo[x.kind] || x.kind || '?') + ' (' + (x.n || 1) + '.ª vez), desde ' + hh(x.at || now) + ' hasta ' + hh(x.hasta) + (x.msg ? ', dijo «' + x.msg + '»' : ', puesta por la parte nativa (el texto está en su registro)'); };
    this.relays.forEach(function(r, u) {
      if (r.gw || r.fetchOnly) return;
      var p = [r.open && r.ws ? 'abierto' : 'cerrado'];
      // 01-12: un relé cerrado dice desde cuándo, cuántos intentos sin abrir y cuándo se reintenta (antes solo «cerrado»)
      if (!(r.open && r.ws)) {
        if (r.closedAt) p[0] += ' desde ' + hh(r.closedAt);
        if (r.fails) p[0] += ', ' + r.fails + ' intento(s) sin abrir';
        if (r._sidelined && r.retryAt > now) p[0] += ', apartado por inestable hasta ' + hh(r.retryAt);
        else if (r.ws) p[0] += ', abriendo';
        else if (r.retryAt > now) p[0] += ', reintento a las ' + hh(r.retryAt);
      }
      if (r.lo) p.push('solo escucha');
      if (r.limitKind && r.coolUntil && now - r.coolUntil < 6 * 3600000) p.push(una({ kind: r.limitKind, n: r.limitN, at: r.limitAt, hasta: r.coolUntil, msg: r.limitMsg }, self._sondaVale(r, true) ? 'lo PESADO (los textos pasaron la prueba y siguen saliendo)' : 'publicar TODO'));
      if (r.bulkLim && now - r.bulkLim.hasta < 6 * 3600000) p.push(una(r.bulkLim, 'lo PESADO (archivos y sobres grandes; los textos y ✓✓ siguen saliendo)'));
      out.push('  ' + _relayHost(u) + ': ' + p.join(' · '));
    });
    return out;
  },
  // 3348: un relé dijo que no: si es por límite o castigo, en pausa (y quizá entra uno de reserva)
  // id (29-11, contrato G.1; diag. S24 28-11 15:24 «todos en pausa 14959 s» con internet bueno): el evento al que le dijo que no. Si era
  // PESADO (trozo de archivo, sobre grande) y el «no» habla del evento (política, blocked:), solo se pausa lo pesado: los textos, los ✓✓ y
  // el saludo siguen saliendo por ese relé. Antes cualquier «no» callaba al relé para todo.
  _relayLimitNote(url, r, msg, id) {
    if (!r || r.gw) return;
    var now = Date.now(), txt = String(msg || '').substring(0, 120);
    if (id && r.bulkIds && r.bulkIds.has(id) && soloDelEvento(msg)) {
      var sb = anotarLimite(r.bulkLim || null, msg, now, true);
      if (!sb || sb.rafaga) return;
      r.bulkLim = { kind: sb.kind, n: sb.n, at: sb.at, hasta: sb.hasta, msg: txt }; this._limitAt = now;
      console.log('[NET] Relé ' + _relayHost(url) + ' no acepta un sobre PESADO («' + txt.substring(0, 90) + '»): en pausa ' + Math.round((sb.hasta - now) / 1000) + ' s solo para lo pesado (' + sb.n + '.ª vez); los textos y las confirmaciones siguen saliendo por él'); // i18n-ok: registro
      try { if (typeof this._spareCheck === 'function') this._spareCheck(); } catch (e) {} // que entre una reserva para lo pesado
      return;
    }
    if (id && r._senIds && r._senIds.has(id) && tipoLimite(msg) === 'rate' && this.relayCooling(r, now)) return; // F-76: el «no» a una señal que salió en plena pausa no la alarga
    var pes = !!(id && r.bulkIds && r.bulkIds.has(id)), ritmo = tipoLimite(msg) === 'rate';
    if (!pes && r.sonda && r.sonda.hasta === r.coolUntil && r.coolUntil > now) { // F-162: tampoco acepta mensajes: la pausa vuelve a ser para todo
      if (ritmo && r.sonda.lig) { this._sondaNo(r, url, msg, id, now); return; } // net_sonda.js
      if (ritmo && r.sonda.id) this._limCuenta('prueba_no');
      r.sonda = ritmo ? this._sondaLig(r, msg, now, 1) : null;
      if (ritmo) { console.log('[NET] ' + _relayHost(url) + ' tampoco acepta mensajes: en pausa para todo ' + Math.round((r.coolUntil - now) / 1000) + ' s más'); return; } // i18n-ok: registro
    }
    var st = anotarLimite(r.limitKind ? { kind: r.limitKind, n: r.limitN, at: r.limitAt, hasta: r.coolUntil } : null, msg, now);
    if (!st) return;
    if (st.rafaga) return; // 28-11: otro «no» de la misma ráfaga: ya está en pausa, sin doblarla ni otra línea al registro
    r.limitN = st.n; r.limitKind = st.kind; r.limitAt = st.at; r.limitMsg = txt; this._limitAt = now;
    if (topeDeRitmo(msg)) this._relayLearnCap(url, r, now); // 02-12: que no vuelva a pasar (tope por relé; solo el «no» de ritmo por minuto)
    var pide = ritmo ? esperaPedida(msg) : 0; // F-162: si el relé dice cuánto esperar, se espera eso, y sin prueba
    r.coolUntil = Math.max(st.hasta, now + pide); r.sonda = !ritmo || pide ? null : pes && admiteSonda(msg) ? { hasta: r.coolUntil, id: '', ok: false } : this._sondaLig(r, msg, now);
    var ms = r.coolUntil - now;
    console.log('[NET] Relé ' + _relayHost(url) + ' limita («' + String(msg || '').substring(0, 90) + '», a ' + (pes ? 'lo pesado' : 'lo ligero') + '): en pausa ' + Math.round(ms / 1000) + ' s para publicar (' + r.limitN + '.ª vez); lo de ahora va a los demás'); // i18n-ok: registro
    try { if (typeof this._spareCheck === 'function') this._spareCheck(); } catch (e) {}
  },
  // 3348: tras un límite, cuánto debe esperar este evento PESADO (0: sale ya). Reserva su turno.
  _isBulkEv(ev) { return !!ev && (ev.kind === BLOB_KIND || (typeof ev.content === 'string' && ev.content.length >= BULK_EV_CHARS)); },
  // Diag. S24 3165 05:07 (audio de 69 KB al S23 tardó 94 s: «45 sobres en el último minuto»): se contaban TODOS los sobres (saludos a 27
  // contactos al volver a la app, acuses, textos) y lo pesado esperaba casi un minuto. Solo cuenta lo PESADO: el cupo es para no tirar
  // ráfagas de trozos, no para frenar el audio del usuario detrás de los saludos.
  _quotaNote(ev) {
    if (ev && !this._isBulkEv(ev)) return;
    var now = Date.now(), t = this._pubTimes || (this._pubTimes = []);
    t.push(now);
    while (t.length && now - t[0] > QUOTA_WIN_MS) t.shift();
  },
  // 3357: cuánto debe esperar un sobre PESADO para no pasar de QUOTA_PER_MIN por minuto (0 = sale ya)
  _quotaWait(ev) {
    if (!this._isBulkEv(ev)) return 0;
    var now = Date.now(), t = this._pubTimes || [];
    while (t.length && now - t[0] > QUOTA_WIN_MS) t.shift();
    // Fase 1 (contrato B.5.4): tras un límite, 30/min los 5 primeros min (como antes), luego la MITAD 1 h y vuelve despacio en otra hora
    // (reles_puntos.cupoPorMin; la misma cuenta en RutaCalendario.kt). Antes volvía a 600/min a los 5 min y el mismo relé volvía a limitar.
    var cap = cupoPorMin(this._limitAt || 0, now), gap = QUOTA_WIN_MS / cap;
    if (t.length < cap && now >= (this._quotaNextAt || 0)) return 0;
    var at = Math.max(now, this._quotaNextAt || 0, t.length >= cap ? t[t.length - cap] + QUOTA_WIN_MS : 0);
    this._quotaNextAt = at + gap;
    if (!this._quotaSaid || now - this._quotaSaid > 30000) { this._quotaSaid = now; console.log('[NET] Cupo de los relés: ' + t.length + ' sobres en el último minuto; lo pesado sale repartido (uno cada ' + Math.round(gap / 100) / 10 + ' s)'); } // i18n-ok: registro
    return at - now;
  },
  _bulkWait(ev) {
    if (!ev || typeof ev.content !== 'string' || ev.content.length < BULK_EV_CHARS) return 0;
    var now = Date.now();
    if (now - (this._limitAt || 0) > LIMIT_CALM_MS) return 0;
    var at = Math.max(now, this._bulkNextAt || 0);
    this._bulkNextAt = at + BULK_GAP_MS;
    return at - now;
  },
  // 3348: el motivo para dejar pendiente un envío con todos los relés en pausa (lo reconoce ble_ack _relayLimited)
  _allCoolingErr(open, bulk) {
    var self = this, now = Date.now(), soon = Math.min.apply(null, open.map(function(r) { return self._coolEnd(r, bulk) || now; }));
    return Object.assign(new Error('Rechazado por los relés: rate-limited (todos en pausa ' + Math.max(1, Math.round((soon - now) / 1000)) + ' s más)'), { code: 'NET_REJECTED' }); // i18n-ok: error interno
  },

  // ---------- Fase B (build 2969): BUZÓN DE ARCHIVOS (src/net/blob_mailbox.js) ----------
  // Los trozos de un archivo cifrado van como eventos BLOB_KIND SIN etiqueta p (se bajan por id: el relé no correlaciona
  // quién baja qué), con caducidad; se publican en TODOS los relés abiertos (réplica) y se piden a UN relé por id.
  randomKey() { return schnorr.utils.randomSecretKey(); },
  // Sin relés propios, los relés de verdad a los que llego por los puentes (parte 3: fotos pequeñas por el puente)
  openRelayUrls() {
    var out = [];
    this.relays.forEach(function(r, u) { if (r.open && !r.gw) out.push(u); });
    if (!out.length) this.relays.forEach(function(r) { if (r.open && r.gw && r.realUrl && out.indexOf(r.realUrl) < 0) out.push(r.realUrl); });
    return out;
  },
  // El relé (propio o por un puente) con el que hablar para esta URL de relé de verdad
  _relayFor(url) {
    var r = this.relays.get(url);
    if (r && r.open) return r;
    var g = null;
    this.relays.forEach(function(x) { if (!g && x.gw && x.open && x.realUrl === url) g = x; });
    var f = this.fetchRelays && this.fetchRelays.get(url); // T-R1: relé de un puntero, «solo bajar por id»
    return g || (f && f.open ? f : null) || r || null;
  },
  // ---------- Auditoría 23-11 (T-R1): relés de un PUNTERO de archivo, «solo bajar por id» ----------
  // Un contacto pone en su puntero los relés que quiera. Antes se abrían como uno más de los míos (ensureRelay → _connect): se
  // quedaban en mi lista y recibían mi suscripción con TODAS mis etiquetas de buzón, mi AUTH (NIP-42) y lo que publico, además de
  // mi IP de forma duradera. Ahora un relé que NO es de los míos se abre aparte, solo para pedir esos trozos por id (sin
  // suscripción, sin AUTH, sin publicar nada; lo demás que diga se ignora) y se cierra al terminar la bajada.
  isMyRelay(url) { return this.relays.has(url) || (this.gwOnly() && this.openRelayUrls().indexOf(url) >= 0); },
  fetchOnlyOpen(url, waitMs) {
    var self = this;
    if (!_relaySafe(url) || self.gwOnly()) return Promise.resolve(false);
    if (!self.fetchRelays) self.fetchRelays = new Map();
    var f = self.fetchRelays.get(url);
    if (f && f.open) return Promise.resolve(true);
    if (!f) {
      f = { url: url, fetchOnly: true, open: false, fetches: new Map(), waits: new Map(), ws: null };
      var ws;
      try { ws = typeof self._newSocket === 'function' ? self._newSocket(url) : new WebSocket(url); } catch (e) { return Promise.resolve(false); }
      if (!ws) return Promise.resolve(false);
      f.ws = ws;
      self.fetchRelays.set(url, f);
      ws.onopen = function() { f.open = true; f.rxAt = Date.now(); };
      ws.onmessage = function(ev) { f.rxAt = Date.now(); redRele(f, ev.data, false); self._onFetchOnlyMsg(f, ev.data); };
      ws.onclose = function() { f.open = false; f.ws = null; if (self.fetchRelays.get(url) === f) self.fetchRelays.delete(url); f.fetches.forEach(function(x) { try { x.done(); } catch (e) {} }); };
      ws.onerror = function() {};
      console.log('[NET] Relé ' + _relayHost(url) + ' (de un puntero de archivo, no es de los míos): lo abro solo para bajar por id'); // i18n-ok: registro
    }
    return new Promise(function(resolve) {
      var t0 = Date.now(), iv = setInterval(function() {
        if (f.open) { clearInterval(iv); resolve(true); }
        else if (!f.ws || Date.now() - t0 > (waitMs || 6000)) { clearInterval(iv); self.fetchOnlyClose(url); resolve(false); }
      }, 100);
    });
  },
  fetchOnlyClose(url) {
    var f = this.fetchRelays && this.fetchRelays.get(url);
    if (!f) return;
    this.fetchRelays.delete(url);
    var ws = f.ws; f.open = false; f.ws = null;
    if (ws) { ws.onopen = null; ws.onmessage = null; ws.onclose = null; try { ws.close(); } catch (e) {} }
    f.fetches.forEach(function(x) { try { x.done(); } catch (e) {} });
  },
  // Lo que dice un relé «solo bajar por id»: solo las respuestas a una bajada; nada de AUTH, sobres ni nada más
  _onFetchOnlyMsg(f, data) {
    if (typeof data !== 'string' || data.length > MAX_RELAY_FRAME) return;
    var m; try { m = JSON.parse(data); } catch (e) { return; }
    if (!Array.isArray(m) || typeof m[1] !== 'string' || !f.fetches.has(m[1])) return;
    var fj = f.fetches.get(m[1]);
    if (m[0] === 'EVENT' && m[2]) fj.onEvent(m[2]);
    else if (m[0] === 'EOSE' || m[0] === 'CLOSED') fj.done();
  },
  // at (F-36): la hora fija del archivo: el mismo trozo es siempre el mismo evento (mismo id), lo suba la app o el teléfono
  blobEvent(sk, contentB64, expiresSec, at) { return _event(sk, BLOB_KIND, [['expiration', String(expiresSec)]], contentB64, at); },
  // NIP-09: pedir el borrado de los trozos (firmado con la clave del blob) al confirmar; best-effort (la caducidad es la garantía)
  blobDeleteEvent(sk, ids) { return _event(sk, 5, (ids || []).map(function(id) { return ['e', id]; }), ''); },
  // Conectar a demanda a un relé del puntero que no tengamos (solo wss:// o localhost); resuelve true si quedó abierto
  // force (3073, diagnóstico S24 14-11 18:41: un audio del S23 «faltan 5 de 5 trozos» una y otra vez): para bajar un archivo cuyo
  // único relé está apartado por inestable o esperando su reintento, se intenta igual una vez (si no, el archivo no baja nunca
  // mientras dure el apartado: 5 min)
  ensureRelay(url, waitMs, force) {
    var self = this;
    if (!_relaySafe(url)) return Promise.resolve(false);
    var r = self._relayFor(url);
    if (r && r.open) return Promise.resolve(true);
    if (self.gwOnly()) return Promise.resolve(false); // sin internet propio no se puede abrir otro relé (solo los de los puentes)
    r = self.relays.get(url);
    if (force && r && !r.ws && r.retryAt > Date.now()) { console.log('[NET] Relé ' + _relayHost(url) + ' apartado, pero tiene un archivo que hace falta: lo abro igual'); r.retryAt = 0; } // i18n-ok
    if (!r || (!r.ws && (!r.retryAt || r.retryAt <= Date.now()))) { try { self._connect(url); } catch (e) { return Promise.resolve(false); } }
    return new Promise(function(resolve) {
      var t0 = Date.now(), iv = setInterval(function() {
        var rr = self.relays.get(url);
        if (rr && rr.open) { clearInterval(iv); resolve(true); }
        else if (Date.now() - t0 > (waitMs || 6000)) { clearInterval(iv); resolve(false); }
      }, 100);
    });
  },
  // Publica en TODOS los relés abiertos y devuelve los que dijeron OK (acá importa la RÉPLICA, no «al menos uno»)
  // opts (3042, dueño 13-11: un GIF de 4,6 MB tardaba ~6 min en subir al buzón de archivos): { enough, graceMs } — con
  // `enough` relés que ya dijeron OK se espera como mucho graceMs más a los demás y se sigue (antes, un relé abierto pero
  // muerto hacía esperar el tope entero, 10 s, a CADA tanda de trozos). only (3151): solo a esos relés (el propio)
  // graceX (3193, datos móviles: 2 copias): el margen para los demás es al menos lo que tardó el primero (× graceX); con la subida lenta
  // de los datos las dos copias tardan parecido y un margen fijo de 1,5 s daba por perdida la segunda y subía una tercera
  publishEach(ev, timeoutMs, opts) {
    var self = this, qw = (opts && opts.only && self._ownList && self._ownList().length && opts.only.every(function(u) { return self._isOwn && self._isOwn(u); })) ? 0 : self._quotaWait(ev); // 3357: al relé propio no
    qw = Math.max(qw, self._slotWait(opts && opts.only, 'alta')); // 02-12: si todos están llenos este minuto, espera su sitio (máx. 20 s)
    if (qw > 0) return new Promise(function(res) { setTimeout(res, qw); }).then(function() { return self._publishEachNow(ev, timeoutMs, opts); });
    return self._publishEachNow(ev, timeoutMs, opts);
  },
  _gwVuelta(id) { var m = this._gwVu || (this._gwVu = new Map()), n = m.get(id) || 0; m.delete(id); m.set(id, n + 1); if (m.size > 200) m.delete(m.keys().next().value); return n; },
  _publishEachNow(ev, timeoutMs, opts) {
    var self = this, only = opts && opts.only, t0 = Date.now();
    return new Promise(function(resolve) {
      var open = [], now0 = Date.now(), bulk0 = self._isBulkEv(ev);
      self.relays.forEach(function(r, u) { if (r.open && !r.gw && !r.lo && (!only || only.indexOf(u) >= 0) && !self.relayCooling(r, now0, bulk0)) open.push({ r: r, u: u }); }); // 3348: no a los que están en pausa; 3355: ni a los de solo escucha
      open = self._dropFull(open, now0, 'alta'); // 02-12: ni a los llenos este minuto
      // Sin relés propios: un trozo del buzón de archivos sale por los puentes (parte 3; el puente lo acota por bytes). Lo demás
      // (borrados, el canal de diagnósticos…) no pasa por un puente. Se informa la URL del relé de verdad (va en el puntero).
      var viaGw = false;
      if (!open.length && ev && ev.kind === BLOB_KIND && !only) {
        viaGw = true;
        self.relays.forEach(function(r) { if (r.open && r.gw && r.realUrl && !open.some(function(o) { return o.u === r.realUrl; }) && (!self.gw || typeof self.gw.blobRelayOk !== 'function' || self.gw.blobRelayOk(r))) open.push({ r: r, u: r.realUrl }); });
      }
      if (viaGw && open.length > 1) open = [open[self._gwVuelta(ev.id) % open.length]]; // F-178: cada trozo por UN puente (por tres, tres cobraban lo que uno pagó); si falla, el reintento va por el siguiente
      if (!open.length) { resolve([]); return; }
      self._quotaNote(ev);
      var oks = [], left = open.length, done = false, grace = null;
      var enough = opts && opts.enough ? Math.min(opts.enough, open.length) : open.length;
      if (viaGw && opts && opts.enough) enough = 1; // puente parte 4: un relé (por cualquier puente) ya lo tiene; los demás, con margen
      var finish = function() { if (done) return; done = true; clearTimeout(timer); clearTimeout(grace); suma(-1); if (pesa && !oks.length) self._subeRitmo = 0; open.forEach(function(o) { o.r.waits.delete(ev.id); }); resolve(oks); };
      // F-102: vencido el tope, lo pesado puede seguir SALIENDO (2G: dos copias de un trozo son 18 s): darlo por perdido era subir otras dos a otros
      // relés por la misma línea. Se pregunta lo mínimo por la misma conexión, que hace cola detrás del trozo: si contesta, el trozo ya salió y ese
      // relé calla (no se le espera más); mientras no conteste, se espera hasta lo que tardaría lo que está subiendo a SUBE_MIN_BPS.
      var pesa = bulk0 && !viaGw ? JSON.stringify(ev).length : 0, pedido = false, vuelo = 0;
      var suma = function(n) { // _subeAv: cuándo avanzó la subida (un trozo confirmado, o uno que empieza por conexiones sin nada pendiente)
        if (!pesa) return;
        var sola = !(n > 0) || !open.some(function(o) { return o.r._sube && o.r._sube.n > 0; }), copias = open.length * pesa;
        if (n > 0) { self._subeP = self._subeB > 0 ? Math.max(self._subeP || 0, copias) : copias; if (sola) self._subeAv = t0; }
        self._subeB = Math.max(0, (self._subeB || 0) + n * copias); open.forEach(function(o) { if (n > 0) { o.s = o.r._sube || (o.r._sube = { n: 0, at: t0 }); if (!o.s.n) o.s.at = t0; } o.s.n = Math.max(0, o.s.n + n); });
        if (n > 0) vuelo = self._subeB;
      };
      var vence = function() {
        if (done || (grace && pesa)) return; // con copias de sobra ya manda su margen
        if (!pesa) { finish(); return; }
        var faltan = open.filter(function(o) { return o.r.open && o.r.waits.has(ev.id) && !o.mudo; });
        if (!pedido) {
          pedido = true;
          if (faltan.length && !faltan.some(function(o) { return o.r.lado; })) self._alLado(faltan[0].r); // ¿lentos o muertos? con una de al lado se sabe de todos
          faltan.forEach(function(o) { self.fetchEvents(o.u, [RELAY_PROBE_ID], SUBE_MAX_MS).then(function() { setTimeout(function() { o.mudo = true; vence(); }, MUDO_MS); }); });
        }
        var desde = faltan.reduce(function(a, o) { return Math.max(a, o.s.at); }, t0); // un trozo de antes por la misma conexión: avanza
        var queda = Math.min(desde + self._subeTarda(), t0 + SUBE_MAX_MS) + (timeoutMs || 10000) - Date.now();
        if (!faltan.length || queda <= 0) { finish(); return; }
        clearTimeout(timer); timer = setTimeout(vence, queda);
      };
      var timer = setTimeout(vence, timeoutMs || 10000); suma(1);
      open.forEach(function(o) {
        o.r.waits.set(ev.id, function(ok, msg) {
          if (ok && oks.indexOf(o.u) < 0) { oks.push(o.u); if (pesa) { o.s.at = self._subeAv = Date.now(); self._subeRitmo = vuelo * 1000 / Math.max(1, self._subeAv - t0); } }
          if (--left === 0) { finish(); return; }
          if (oks.length >= enough && !grace) grace = setTimeout(finish, Math.max((opts && opts.graceMs) || 1500, opts && opts.graceX ? (Date.now() - t0) * opts.graceX : 0));
        });
        self._markBulk(o.r, ev);
        if (!self._send(o.r, ['EVENT', ev])) { o.r.waits.delete(ev.id); if (--left === 0) finish(); } else self._relayCount(o.r, ev, Date.now());
      });
    });
  },
  // Pide eventos por id a UN relé (REQ con filtro ids) y devuelve los que llegaron hasta el EOSE o el tope de tiempo
  fetchEvents(url, ids, timeoutMs) {
    var self = this, r = self._relayFor(url);
    if (!r || !r.open || !ids || !ids.length) return Promise.resolve([]);
    return new Promise(function(resolve) {
      var sub = 'bf' + bytesToHex(_rnd(6)), got = [], done = false;
      if (!r.fetches) r.fetches = new Map();
      var finish = function() { if (done) return; done = true; clearTimeout(timer); r.fetches.delete(sub); try { self._send(r, ['CLOSE', sub]); } catch (e) {} resolve(got); };
      var timer = setTimeout(finish, timeoutMs || 15000);
      // Por un puente (parte 4) el tope es SIN PROGRESO: por Bluetooth cada trozo tarda segundos en llegar y no hay que cortar
      // una bajada que avanza
      r.fetches.set(sub, { onEvent: function(ev) {
        if (ev && typeof ev.id === 'string' && ids.indexOf(ev.id) >= 0) { got.push(ev); if (got.length >= ids.length) { finish(); return; } }
        if (r.gw && !done) { clearTimeout(timer); timer = setTimeout(finish, timeoutMs || 15000); }
      }, done: finish });
      if (!self._send(r, ['REQ', sub, { ids: ids }])) finish();
    });
  },

  // 02-12: candidatos de un envío (los abiertos que publican; con nx y su anuncio, los que él lee) → ms hasta que alguno tenga sitio
  _slotWait(only, prio, nx) {
    var self = this, now = Date.now(), lee = (nx && !only && !self.gwOnly() && !self._porPrestado(nx)) ? self.peerReads(nx) : null, list = [];
    self.relays.forEach(function(r, u) { if (r.open && r.ws && !r.gw && (lee ? lee.indexOf(u) >= 0 : !r.lo) && (!only || only.indexOf(u) >= 0) && !self.relayCooling(r, now)) list.push({ r: r, u: u }); });
    if (!list.length) return 0;
    var w = self._relaySlotIn(list, now, prio);
    if (w > 0 && w <= SLOT_WAIT_MAX_MS && (!self._slotSaid || now - self._slotSaid > 30000)) { self._slotSaid = now; console.log('[NET] Todos los relés de este envío están llenos este minuto (tope por relé): espera ' + Math.round(w / 1000) + ' s a tener sitio'); } // i18n-ok: registro
    return w > SLOT_WAIT_MAX_MS ? 0 : w;
  },
  // Quita los relés llenos este minuto (lista de { r, u } o de relés); los cuenta para el diagnóstico
  _dropFull(list, now, prio) {
    var self = this, out = list.filter(function(o) { var r = o.r || o; return !self._relayFull(r, o.u || r.url, now, prio); });
    if (prio === 'llamada' && !out.length) return list.filter(function(o) { return self._senalPasa(o.r || o, now); }); // F-76: todos llenos: la señal sale igual (pocas por minuto)
    if (out.length < list.length) this._fullSkips = (this._fullSkips || 0) + (list.length - out.length);
    return out;
  },
  // only (3151): solo a esos relés (lo pesado al relé propio, net_own.js); sin only, a todos los abiertos como siempre
  // 3348: tras un límite, lo pesado espera su turno (lo pequeño sale ya)
  // nx (fase 1, 28-11): el sobre es para ese contacto: va solo a los relés que él lee (si los anunció; política común destinos())
  _publish(ev, only, nx) {
    var self = this, wait = only ? 0 : Math.max(self._bulkWait(ev), self._quotaWait(ev)); // al relé propio (only) no: no limita; 3357: cupo
    // 02-12: todos sus relés llenos este minuto → el texto espera su sitio (≤ 20 s). 06-12 (condición 5): lo de prioridad alta (mensaje,
    // saludo/presencia, ✓✓) espera su sitio; un estado o la sincronía no esperan: salen por los que tengan sitio o se recortan (se rehacen)
    // 09-12 ((b)8): un trozo de archivo también espera su sitio (dentro de su mitad del tope) en vez de rechazarse y reenviar la ventana entera
    var pr0 = self._prioOf(ev);
    if (pr0 === 'alta' || pr0 === 'pesado') wait = Math.max(wait, self._slotWait(only, pr0, nx));
    if (wait > 0) return new Promise(function(res) { setTimeout(res, wait); }).then(function() { return self._publishNow(ev, only, nx); });
    return self._publishNow(ev, only, nx);
  },
  _publishNow(ev, only, nx) {
    var self = this, noPaso = sinPaso(ev); // F-124
    var rec = this.gw && this.gw.rec, noGw = !!rec && !rec.deja(ev); // F-150: recortado, lo suyo no sale por el internet de otro
    if (noGw && this.gwOnly()) return Promise.reject(Object.assign(new Error('Rechazado por los relés: en espera (internet prestado recortado)'), { code: 'NET_REJECTED' })); // i18n-ok: error interno
    return new Promise(function(resolve, reject) {
      var open = [], cooling = [], reserva = [], capB = false, now0 = Date.now(), bulk0 = self._isBulkEv(ev), prio = self._prioOf(ev), senal = prio === 'llamada', pausadosS = []; // F-76: relés en pausa por los que una señal de llamada puede salir
      var lee = (nx && !only && !self.gwOnly() && !self._porPrestado(nx)) ? self.peerReads(nx) : null;
      var lee0 = lee;
      if (lee && self._repToV(nx) && !(self._sinRep && self._sinRep.has(ev))) { var pt = soloP(ev); if (pt) lee = destinosReparto(pt, self._repU(), lee); if (self._nlTodos(nx, lee)) lee = lee0; } // SEG-3: el par de relés de la etiqueta (el último recurso, net_cal.calReparto: todos los suyos)
      if (lee0 && ev.id) { var re = self._repEvs || (self._repEvs = new Set()); re.delete(ev.id); if (lee && lee.length < lee0.length) { re.add(ev.id); if (re.size > 500) re.delete(re.values().next().value); } } // ¿quedó solo en el par? (net_cal.calGuardado)
      if (lee) {
        // Fase 1 (contrato B.5.2, caso S24→S23 27-11 21:53): con su anuncio de «dónde leo», solo a los suyos que tengo abiertos (también una
        // reserva que yo solo escucho) y el ✓ sale solo de ellos. Ninguno suyo libre: pendiente sin mandar (un ✓ en otro relé mentiría).
        var vista = [];
        self.relays.forEach(function(r, u) { if (!r.fetchOnly && !(noPaso && r.paso) && !(noGw && r.gw)) vista.push({ url: u, abierto: !!(r.open && r.ws), hasta: self.relayCooling(r, now0, bulk0) ? r.coolUntil || 0 : 0, soloLeer: !!r.lo, puente: !!r.gw, hastaPesado: (r.bulkLim && r.bulkLim.hasta) || 0 }); });
        var d = destinos(vista, lee, now0, bulk0);
        if (senal) { var enP = d.pausados.filter(function(u) { return self._senalPasa(self.relays.get(u), now0); }); if (!d.publicar.length && enP.length) { d.publicar = enP; enP = []; } pausadosS = enP.map(function(u) { return self.relays.get(u); }); } // F-76
        if (!d.publicar.length) d.publicar = self._sondaElige(d.pausados.map(function(u) { return self.relays.get(u); }).filter(function(r) { return self._sondaPasa(r, ev, prio, now0); })).map(function(r) { return r.url; }); // F-162
        self._ordenReles(d.publicar).forEach(function(u) { open.push(self.relays.get(u)); }); // fase 1 B.5.3: los mejor puntuados primero
        var open0 = open.length; open = self._dropFull(open, now0, prio); // 02-12: ni a los llenos este minuto (tope por relé)
        if (open0 && !open.length) { reject(Object.assign(new Error('Rechazado por los relés: en espera (los relés que lee ' + nx + ' están llenos este minuto)'), { code: 'NET_REJECTED' })); return; } // i18n-ok: error interno
        if (!open.length) {
          self._routeNote(nx, d.motivo, lee);
          // Fase 1b (29-11, análisis §3.4): ninguno de los relés que él lee está abierto aquí. Antes quedaba pendiente y NADIE abría uno
          // de los suyos (están en mi lista conocida): se intenta abrir hasta 2, como mucho una vez por minuto cada uno; el reintento
          // del mensaje ya lo encuentra abierto.
          if (d.motivo === 'ninguno_suyo') { self._openTheirs(nx, lee); self._noLlegoYa(nx, lee, lee0); }
          if (d.motivo === 'en_pausa' && ev.kind === KIND && prio === 'alta' && !bulk0) { self._limCuenta('frena'); self._frenaPon(nx, d.pausados); }
          if (d.motivo === 'en_pausa') { reject(self._allCoolingErr(d.pausados.map(function(u) { return self.relays.get(u); }), bulk0)); return; }
          reject(Object.assign(new Error('Rechazado por los relés: en espera (ninguno de los relés que lee ' + nx + ' está abierto ahora)'), { code: 'NET_REJECTED' })); // i18n-ok: error interno
          return;
        }
        // 06-12 (docs/PRESENCIA_RELES.md condición 8): hasta 2 copias aceptadas, no a todos sus relés: los 2 mejores (rotando) y el resto de
        // reserva, por si uno no da OK a tiempo o dice que no
        var orden = self._copiasOrden(open, now0, prio);
        open = orden.slice(0, COPIAS.N); reserva = orden.slice(COPIAS.N).concat(pausadosS);
      } else {
        self.relays.forEach(function(r, u) { if (r.open && !r.lo && !(noPaso && r.paso) && !(noGw && r.gw) && (!only || only.indexOf(u) >= 0)) { if (self.relayCooling(r, now0, bulk0)) cooling.push(r); else open.push(r); } }); // 3355: los de solo escucha no publican
        if (senal) { pausadosS = cooling.filter(function(r) { return self._senalPasa(r, now0); }); if (!open.length) open = pausadosS; else reserva = pausadosS; } // F-76
        if (!open.length) open = self._sondaElige(cooling.filter(function(r) { return self._sondaPasa(r, ev, prio, now0); })); // F-162
        var open1 = open.length; open = self._dropFull(open, now0, prio); // 02-12: ni a los llenos este minuto (tope por relé)
        if (open1 && !open.length) { reject(Object.assign(new Error('Rechazado por los relés: en espera (todos llenos este minuto)'), { code: 'NET_REJECTED' })); return; } // i18n-ok: error interno
        // F14 (CONF f1): lo PESADO (trozos de archivo) sin anuncio de «dónde lee» y sin `only` no inunda a todos los relés: los 2 mejores (rotando) y el resto de
        // reserva de 1 en 1 si uno dice no o no da OK en COPIAS.OK_MS; el que limita queda en pausa él solo. Texto y lo ligero siguen a todos.
        if (bulk0 && !only && open.length > COPIAS.N) { var ordenB = self._copiasOrden(open, now0, prio); open = ordenB.slice(0, COPIAS.N); reserva = ordenB.slice(COPIAS.N); capB = true; }
      }
      // 3348: todos los abiertos en pausa → pendiente ya, sin mandarles nada (cada sobre más sería otra infracción)
      if (!open.length && cooling.length && ev.kind === KIND && prio === 'alta' && !bulk0) { self._limCuenta('frena'); self._frenaPon(nx, cooling.map(function(r) { return r.url; })); }
      if (!open.length && cooling.length) { reject(self._allCoolingErr(cooling, bulk0)); return; }
      if (!open.length) { reject(Object.assign(new Error('Sin relés'), { code: 'NET_DOWN' })); return; }
      // 06-12 (condición 8): con su anuncio, `need` copias aceptadas (2; o las que haya si lee menos). El ✓ sale con la PRIMERA (de uno que lee);
      // las demás siguen en segundo plano: si una copia no da OK en COPIAS.OK_MS o dice que no, sale a la siguiente de la reserva (una
      // copia tardía que luego dice OK también cuenta). Sin anuncio (o a todos los míos): como siempre, a todos y basta un OK.
      var need = (lee || capB) ? Math.max(1, Math.min(COPIAS.N, open.length + reserva.length - (open === pausadosS ? 0 : pausadosS.length))) : 1; // F-76: los que están en pausa, solo si los libres dicen que no
      var done = false, fin = false, why = '', oks = 0, vivos = 0, esperan = 0, alguno = false, copiaT = [];
      var enviados = [], sentTo = [], contestaron = 0; // (b)9: relés que dijeron OK o no a ESTE sobre
      // L3 (auditoría 28-10): al terminar (OK, rechazo o timeout) se quita ev.id de TODOS los relés a los que se mandó;
      // antes solo lo borraba el que contestaba OK, y con un relé que acepta pero nunca manda OK, r.waits crecía toda la
      // conexión (fuga lenta).
      var cleanup = function() { enviados.forEach(function(r) { r.waits.delete(ev.id); }); copiaT.forEach(clearTimeout); };
      var tSent = Date.now(), early = null, timer = null;
      var terminar = function() {
        if (fin) return; fin = true; clearTimeout(timer); clearTimeout(early); cleanup();
        if (done) return; done = true;
        if (!alguno) reject(Object.assign(new Error('Sin relés'), { code: 'NET_DOWN' }));
        else { if (ev.kind === KIND && prio === 'alta' && !bulk0 && tipoLimite(why) === 'rate') self._frenaPon(nx, sentTo); reject(Object.assign(new Error('Rechazado por los relés: ' + why), { code: 'NET_REJECTED' })); }
      };
      // ¿Hace falta otra copia? (las aceptadas + las que aún pueden dar OK a tiempo no llegan a `need`): la siguiente de la reserva que siga
      // abierta, sin pausa y con sitio este minuto; si no queda nada en camino ni reserva, se acabó
      var siguiente = function() {
        if (fin) return;
        while (oks + vivos < need && reserva.length) {
          var r = reserva.shift(), now = Date.now();
          if (!r || !r.open || !r.ws || (self.relayCooling(r, now, bulk0) && !(senal && self._senalPasa(r, now)) && !self._sondaPasa(r, ev, prio, now)) || self._relayFull(r, r.url, now, prio)) continue;
          lanzar(r, true);
        }
        if (oks >= need || (!esperan && !reserva.length)) terminar();
      };
      var lanzar = function(r, deReserva) {
        var tarde = false, contesto = false;
        enviados.push(r); sentTo.push(r.url);
        vivos++; esperan++;
        r.waits.set(ev.id, function(ok, msg) {
          if (fin || contesto) return;
          contesto = true; contestaron++; esperan--; if (!tarde) vivos--;
          if (ok) {
            oks++;
            if (!done) {
              // fase 1b: qué relé lo guardó (el calendario lo apunta para pedirlo por id y saber si el otro sigue leyendo ahí)
              var ob = self._okBy || (self._okBy = new Map()); ob.set(ev.id, r.url || ''); if (ob.size > 300) ob.delete(ob.keys().next().value);
              done = true; clearTimeout(early); resolve(true);
            }
          } else why = msg || why;
          siguiente();
        });
        if (!bulk0) r.waits.get(ev.id).ev = ev; // F-102: _sueltaWaits
        self._markBulk(r, ev);
        if (self._sondaPasa(r, ev, prio, Date.now())) self._sondaSale(r, ev.id, Date.now());
        if (!bulk0 && ev.kind !== 30078) { var mI = r._msgIds || (r._msgIds = new Set()); mI.add(ev.id); if (mI.size > 300) mI.delete(mI.values().next().value); }
        if (senal && (self.relayCooling(r) || self._relayFull(r, r.url, Date.now(), prio))) { (r._senT || (r._senT = [])).push(Date.now()); var sI = r._senIds || (r._senIds = new Set()); sI.add(ev.id); if (sI.size > 100) sI.delete(sI.values().next().value); }
        if (self._send(r, ['EVENT', ev])) {
          alguno = true; if (r.gw && rec) rec.salio(ev); self._relayCount(r, ev, Date.now());
          if (deReserva) console.log('[RUTA] Otra copia de un sobre' + (nx ? ' a ' + nx : '') + ' por ' + _relayHost(r.url || '') + ' (la de otro relé no dio OK a tiempo o dijo que no)'); // i18n-ok: registro
          if ((lee || capB) && reserva.length) copiaT.push(setTimeout(function() { if (fin || contesto || tarde) return; tarde = true; vivos--; siguiente(); }, COPIAS.OK_MS));
          // (b)9: sin OK de ESTE relé en COPIAS.OK_MS cuenta como publicado SIN OK (baja puntos; N seguidos → pausa «no confirma»). Aparte de
          // copiaT, que se borra al terminar: si otros confirmaron antes, el mudo también tiene que contar (si no, nunca bajaba).
          var tEnvio = Date.now();
          var ocupada = self._linea(tEnvio, [r]), mira = function() { if (Math.max(r.okAt || 0, r.ladoOkAt || 0) >= tEnvio) return; if (ocupada()) setTimeout(mira, COPIAS.OK_MS); else self._sinOk(r, ev.id); };
          setTimeout(mira, COPIAS.OK_MS);
        } else { if (r.sonda && r.sonda.id === ev.id) r.sonda.id = ''; r.waits.delete(ev.id); contesto = true; vivos--; esperan--; }
      };
      // 3011: sin respuesta de NINGÚN relé → los que no dijeron nada desde el envío están muertos: se reconectan (el reintento va por una conexión nueva)
      // (06-12: con el ✓ ya dado, a los 12 s solo se deja de esperar a las copias que falten)
      var ocupadaT = self._linea(tSent, enviados), ocupadaE = self._linea(tSent, enviados), lados = []; // F-102: relés con una conexión al lado para este sobre
      timer = setTimeout(function vence() {
        if (fin) return;
        if (done) { terminar(); return; }
        if (ocupadaT()) { timer = setTimeout(vence, SEND_SILENT_MS); return; } // F-102
        // F-20: un aviso de presencia (kind 30078) sin respuesta por un PUENTE no prueba que el puente esté muerto (uno de una build
        // anterior lo tira callado: no lo admite): no se reabre su sesión por eso. Los relés propios, como siempre
        var mudos = ev.kind === 30078 ? sentTo.filter(function(u) { var x = self.relays.get(u); return !(x && x.gw); }) : sentTo;
        done = true; terminar(); self._dropSilent(tSent, 'sin respuesta a un envío', mudos); reject(Object.assign(new Error('Los relés no respondieron'), { code: 'NET_DOWN' }));
      }, 12000);
      // 01-12 (diagnóstico S24 05:38): solo se dan por muertos los relés a los que SE MANDÓ este sobre (sentTo). Antes se miraban todos los
      // abiertos y un relé de solo escucha sano (snort, 390/390) callado 12 s —normal: no le llega nada nuevo— se reconectaba cada
      // ~13 s junto al que sí falló: 43 de 47 KB bajados de él eran repetidos y la presencia de todos se caía a la vez.
      // 3174 (dueño 17-11, diagnóstico S24 19:49:38: datos móviles trabados, «Texto entregado en 14085 ms»): si en SEND_SILENT_MS no
      // dijo NADA ningún relé (ni su OK ni otra cosa) se les pregunta lo mínimo; si tampoco contestan, el problema es la conexión
      // del teléfono: se reconectan ya (≈5 s, antes 12) y el envío se reintenta por las conexiones nuevas. Con que uno conteste algo
      // (van lentos), se espera como siempre. No por un puente Bluetooth (sus tiempos son otros).
      if (!open.some(function(r) { return r.gw; })) early = setTimeout(function pronto() {
        // (b)9: «dijo algo» = contestó ESTE sobre; que llegue otra cosa (rxAt) no prueba que lo que mando le llegue
        if (done || contestaron) return;
        var preguntados = enviados.slice(); // el de reserva que salga después (a los 4 s) no tuvo la pregunta: no se corta por no contestarla
        var duda = false, dudar = function() { duda = ocupadaE(); if (duda) lados = preguntados.filter(function(r) { return !self._saca(r, tSent); }).slice(0, COPIAS.N).filter(function(r) { return self._alLado(r, ev); }); }; dudar(); // F-102: con duda, por otra conexión; la vieja no se corta
        var abierta = function() { return self._ladoAbrio(lados, tSent); }, rx0 = self._rxB || 0, sube = function() { return self._textoAvanza() || preguntados.some(function(r) { return r._sube && r._sube.n > 0; }); };
        self._sendProbe(preguntados, tSent, function(alive) {
          if (done || alive) return;
          if (!duda && self._textoSube()) dudar(); // los textos que llenan la subida salieron después de este
          var cae = function(corta) {
            done = true; terminar();
            if (corta) self._dropSilent(tSent, 'sin respuesta a un envío ni a una comprobación en ' + Math.round((Date.now() - tSent) / 1000) + ' s', preguntados.map(function(r) { return r.url; }), true);
            reject(Object.assign(new Error('Los relés no respondieron'), { code: 'NET_DOWN' }));
          };
          // F-102: con duda no se corta aún; si no hay otra por donde salga y la línea ya no va ocupada (o la ocupa un archivo), que salga por otro camino
          if (!duda) cae(true); else if (!abierta()) early = setTimeout(function() { var s = sube(), quieta = self._textoSube() && (self._rxB || 0) - rx0 < 2048; if (!done && !abierta() && (s || quieta || !ocupadaE())) cae(!s); }, LADO_ESPERA_MS); // quieta: textos en cola, nada sale, nada entra y no abre otra
        });
      }, SEND_SILENT_MS);
      self._quotaNote(ev);
      open.forEach(function(r) { lanzar(r, false); });
      siguiente(); // si alguna no se pudo mandar, la siguiente; si no se mandó ninguna ni queda reserva: «Sin relés»
    });
  },
};
