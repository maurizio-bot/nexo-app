// net_lento.js — F-102: con internet muy lento, ¿una respuesta que no llega hace cola en la línea del teléfono o la conexión está muerta? Métodos de NetLink.
// El tiempo solo no lo dice a tiempo, así que no se elige: lo urgente sale por OTRA conexión al mismo relé (_alLado) y la de antes se deja terminar.
import { bytesToHex } from '@noble/hashes/utils.js';
import { redRele } from '../core/diag/uso_red.js';
import { _rnd, _relayHost, RELAY_PROBE_ID, BLOB_KIND, KIND, SEND_SILENT_MS } from './net_link_shared.js';
import { repartoDe, REPARTO_HIST_MS } from '../core/ruta/reparto.js';
var OCUPA_B = 2048, OCUPA_MAX_MS = 60000, SUBE_MIN_BPS = 4096, SUBE_TAPA_MS = 30000, TEXTO_B = 8192, TEXTO_TAPA_MS = 12000;
export var SUBE_MAX_MS = 90000;
var LADO_ABRE_MS = 15000, LADO_OYE_MS = 5000, LADO_MIRA_MS = 5000, LADO_MIDE_N = 30, LADO_MIDE_VALE_MS = 10000, LADO_MARGEN = 1.5, LADO_NO_MS = 15000, LADO_SORDO_MS = 3000, LADO_ATRAS_S = 120;
export var LADO_ESPERA_MS = 2000; // lo que un texto espera, tras los 5 s, a que abra la conexión de al lado

// F-243: un relé que ni abre ni falla. Medido en línea simulada, nueve a la vez, el último (p99): 3G 5 s, Tor 13, 2G 23, 2G mala 34. A los 20 s, si otro ya
// abrió, cuenta como caído para la reserva SIN cerrarlo; a los 60 s se suelta y reintenta. Vueltas de 5 s y no reloj: con la app congelada no corren.
var ABRE_CADA_MS = 5000, ABRE_RESERVA_N = 4, ABRE_SUELTA_N = 12, NO_LLEGO_MS = 3000;

export const netLento = {
  _abreTope(url, r, ws) {
    var self = this, n = 0; clearTimeout(r.abreT);
    r.abreT = setTimeout(function mira() {
      if (r.ws !== ws || r.open || self.relays.get(url) !== r) return;
      if (++n >= ABRE_SUELTA_N) {
        console.log('[NET] Relé ' + _relayHost(url) + ': lleva ' + n * ABRE_CADA_MS / 1000 + ' s abriendo, lo suelto y reintento'); // i18n-ok: registro
        var fin = ws.onclose; ws.onopen = ws.onmessage = ws.onclose = null; ws.onerror = function() {}; try { ws.close(); } catch (e) {} if (self._realOpenCount()) r.colgado = true; fin(); self._spareCheck(); return; // su cierre tardío ya no llega
      }
      if (n >= ABRE_RESERVA_N && !r.colgado && self._realOpenCount()) { r.colgado = true; self._spareCheck(); } // sin ninguno abierto es la red, no el relé
      r.abreT = setTimeout(mira, ABRE_CADA_MS);
    }, ABRE_CADA_MS);
  },
  // F-285 (dueño 31-12: tres sacudidas «cargando» 40 s con los dos en línea): un texto espera porque el par de relés de su etiqueta (lee) no abre aquí y
  // él lee otros (lee0) que sí tengo abiertos. Se le decía «no me abre» tras dos fallos, y uno que cuelga tarda 60 s en fallar. Con algo esperando, el que
  // lleva NO_LLEGO_MS abriendo, o ya falló, cuenta desde ya: él pasa a escuchar lo mío en todos los suyos y el texto sale. Si luego abre, se olvida solo.
  _noLlegoYa(nx, lee, lee0) {
    var self = this, now = Date.now(), m = this._naMem || (this._naMem = new Map()), di = false, falta = 0;
    if (!lee0 || lee.length >= lee0.length || this.gwOnly() || !lee0.some(function(u) { var r = self.relays.get(u); return r && r.open && lee.indexOf(u) < 0; })) return;
    lee.forEach(function(u) {
      var r = self.relays.get(u); if (!r || r.open || r.gw || r.fetchOnly) return;
      var va = (r.fails || 0) > 0 ? NO_LLEGO_MS : now - (r.connAt || now);
      if (va < NO_LLEGO_MS) falta = Math.max(falta, NO_LLEGO_MS - va); else { if (!m.has(u)) di = true; m.set(u, now); }
    });
    if (falta) { if (!this._nlEspera) this._nlEspera = setTimeout(function() { self._nlEspera = null; self._noLlegoYa(nx, lee, lee0); }, falta + 50); }
    else if (di) { console.log('[RUTA] ' + nx + ': ' + lee.map(_relayHost).join(' y ') + ' no me abren y espera un texto: se lo digo ya'); Promise.resolve(this.tick()).catch(function() {}).then(function() { self._presTick(); }).catch(function() {}); } // i18n-ok: registro. Primero escuchar, luego decirlo
  },
  // Y la respuesta: lo que él me manda va al par de SU etiqueta, que puede ser el mismo que no me abre (medido: su «te escucho en todos» tardaba 14 s).
  // Quien recibe escucha en todos los suyos las etiquetas cuyo par entero no le abre; quien envía, si el otro le dijo que ese par no le abre, a toda su lista
  _parMudo(tag, u) {
    var m = this._naMem, par = m && m.size ? repartoDe(tag, u) : []; if (!par.length) return false;
    var no = this._noAbren(); return par.every(function(x) { return no.indexOf(x) >= 0; });
  },
  _nlTodos(nx, par) {
    var a = this.state && this.state.peerNl && this.state.peerNl[nx];
    return !!(a && par.length && Date.now() - a.at < REPARTO_HIST_MS && par.every(function(x) { return a.l.indexOf(x) >= 0; }));
  },
  // F-102: con la bajada del teléfono OCUPADA (red muy lenta trayendo lo atrasado) la respuesta de un relé hace cola detrás: no prueba que esté mudo
  // ni que la conexión esté muerta. Mientras sigan entrando OCUPA_B bytes por ventana (de cualquier relé: la línea es una), se vuelve a mirar en
  // la siguiente en vez de decidir. En cuanto deja de entrar, o a OCUPA_MAX_MS del envío, se decide como siempre.
  // Lo mismo con la SUBIDA ocupada por un trozo de archivo: lo corto sale detrás; cortar la conexión tiraba el trozo a medias y se volvía a subir.
  // No está ocupada si OTRO relé contesta algo mandado después de t0 y los que se juzgan (rs) no tienen nada suyo bajando ni subiendo: esos callan.
  _linea(t0, rs) {
    var self = this, b = self._rxB || 0, bs = new Map(), pedido = false;
    self.relays.forEach(function(r) { bs.set(r, r._rxB || 0); });
    return function() {
      var n = self._rxB || 0, si = (n - b >= OCUPA_B || self._subiendo()) && Date.now() - t0 < OCUPA_MAX_MS, propia = false; b = n;
      rs.forEach(function(r) { if ((r._sube && r._sube.n > 0) || self._textoCola([r]).b >= TEXTO_B || (r._rxB || 0) - (bs.get(r) || 0) >= OCUPA_B) propia = true; bs.set(r, r._rxB || 0); });
      if (!si || propia) return si;
      var otros = Array.from(self.relays.values()).filter(function(r) { return r.open && r.ws && !r.gw && !(r._sube && r._sube.n > 0) && self._textoCola([r]).b < TEXTO_B && rs.indexOf(r) < 0; });
      if (otros.some(function(r) { return (r.sacaAt || 0) >= t0; })) return false;
      if (!pedido && otros.length) { pedido = true; self._sendProbe(otros.slice(0, 2), t0, function() {}); }
      return true;
    };
  },
  // Lo que tarda en confirmarse lo siguiente: las copias de UN trozo (los demás van detrás), a la cuarta parte del último ritmo visto (sin ninguno, o si
  // lo último falló, a SUBE_MIN_BPS). Contar todo lo que hay en vuelo tapaba un minuto una conexión muerta con una foto a medias.
  // Con el ritmo medido hace poco por una conexión al lado (_alLado), lo que diga ese si es más.
  _subeTarda() {
    var p = (this._subeP || 0) * 1000, t = p / Math.max(SUBE_MIN_BPS, (this._subeRitmo || 0) / 4);
    if (this._ladoBps && Date.now() - this._ladoBpsAt < SUBE_MAX_MS) t = Math.max(t, LADO_MARGEN * p / this._ladoBps);
    return Math.min(SUBE_MAX_MS, Math.round(t));
  },
  // Los textos largos (una calcomanía propia, un mensaje largo: van en trozos) también llenan la subida sin ningún archivo de por medio: se apunta lo que
  // sale por cada conexión (la de siempre y la de al lado) y se quita al contestarse. Un relé contesta en orden: lo de antes de esa respuesta ya salió.
  _colaPon(r, id, b, w) { var c = r._cola || (r._cola = []); c.push({ id: id, b: b || 0, w: w, t: Date.now() }); if (c.length > 400) c.shift(); },
  _colaSale(r, id) {
    var w = r._oyeLado || r.ws, c = r._cola, i = c ? c.findIndex(function(x) { return x.id === id && x.w === w; }) : -1; if (i < 0) return;
    r._cola = c.filter(function(x, k) { return k > i || x.w !== w; }); r._colaAv = Date.now();
  },
  // b: lo que falta por contestar en las conexiones que siguen vivas; at: desde cuándo no avanza
  _textoCola(rs) {
    var b = 0, at = 0, prim = Infinity;
    rs.forEach(function(r) {
      if (!r._cola || r.gw) return;
      r._cola = r._cola.filter(function(x) { return x.w && (x.w === r.ws || (r.lado && x.w === r.lado.ws)); });
      r._cola.forEach(function(x) { b += x.b; prim = Math.min(prim, x.t); }); if (r._cola.length) at = Math.max(at, r._colaAv || 0);
    });
    return { b: b, at: b ? Math.max(at, prim) : 0 };
  },
  // ¿Hay bastante texto en cola para que tarde en contestarse, y aún va a tiempo? Con menos de TEXTO_B, no: se decide como siempre
  _textoSube(rs) { var c = this._textoCola(rs || Array.from(this.relays.values())); return c.b >= TEXTO_B && Date.now() - c.at < Math.min(TEXTO_TAPA_MS, c.b * 1000 / SUBE_MIN_BPS); },
  // Lo que prueba que la línea SACA esos textos: uno se contestó hace nada. Sin eso y sin poder abrir otra conexión, no va lenta: está muerta
  _textoAvanza() { var self = this, av = 0; this.relays.forEach(function(r) { av = Math.max(av, r._colaAv || 0); }); return Date.now() - av <= SEND_SILENT_MS && self._textoSube(); },
  // La conexión de al lado: una por relé, solo con duda y solo para lo urgente (los sobres; nunca trozos, y no pide lo atrasado: no llega nada repetido).
  // Al abrir manda lo que esperaba y dos preguntas mínimas seguidas, la segunda de unos 2 KB: lo que tarda de más esa es el ritmo de la línea AHORA, y
  // con él se sabe cuánto puede tardar de verdad lo que la vieja tiene a medias. Si la vieja contesta, se cierra la nueva; si no, la nueva ocupa su
  // sitio (_connect la recoge). ev: lo urgente (puede faltar: solo se quiere saber si la vieja vive). Devuelve si hay una.
  _alLado(r, ev) {
    var self = this, L = r.lado, w = null;
    if (!L) {
      if (!r.ws || !r.open || r.gw || r.lo || r.factory || r.nueva || Date.now() - (r.ladoNoAt || 0) < LADO_NO_MS) return false;
      try { w = typeof self._newSocket === 'function' ? self._newSocket(r.url) : new WebSocket(r.url); } catch (e) {}
      if (!w) return false;
      L = r.lado = { ws: w, vieja: r.ws, t0: Date.now(), rx: r._rxB || 0, evs: new Map(), solo: new Set(), ocupa: self._linea(Date.now(), [r]), abierta: false, oyeAt: 0, auth: null };
      L.t = setTimeout(function() { self._ladoFalla(r, L); }, LADO_ABRE_MS);
      w.onerror = function() {}; w.onclose = function() { self._ladoFalla(r, L); };
      w.onmessage = function(m) { self._ladoOye(r, L, m.data); };
      w.onopen = function() {
        L.abierta = true; L.abreAt = Date.now(); clearTimeout(L.t);
        if (!r.open) { // la vieja ya se cerró: esta ocupa su sitio, y si el reintento estaba abriendo otra, esa sobra
          var x = r.ws; r.ws = null; if (x) { x.onopen = x.onmessage = x.onclose = x.onerror = null; try { x.close(); } catch (e) {} }
          self._connect(r.url); return;
        }
        L.evs.forEach(function(e, id) { if (r.waits.has(id)) self._ladoManda(r, L, ['EVENT', e]); });
        L.p = 'pb' + bytesToHex(_rnd(4)); self._ladoManda(r, L, ['REQ', L.p, { ids: [RELAY_PROBE_ID], limit: 1 }]);
        if (!self._ladoBps || Date.now() - self._ladoBpsAt > LADO_MIDE_VALE_MS) {
          var ids = []; while (ids.length < LADO_MIDE_N) ids.push(bytesToHex(_rnd(32)));
          L.pg = 'pb' + bytesToHex(_rnd(4)); L.pgB = LADO_MIDE_N * 67; self._ladoManda(r, L, ['REQ', L.pg, { ids: ids, limit: 1 }]);
        }
        L.t = setTimeout(function() { self._ladoJuzga(r, L); }, LADO_OYE_MS);
      };
      console.log('[NET] Relé ' + _relayHost(r.url) + ': no se sabe si va lento o está muerto; lo urgente, por otra conexión al lado'); // i18n-ok: registro
    }
    if (ev && !L.evs.has(ev.id)) { L.evs.set(ev.id, ev); if (L.abierta) self._ladoManda(r, L, ['EVENT', ev]); }
    return true;
  },
  // Un relé que no contesta la pregunta mínima: con la línea ocupada o algo suyo en plazo de subir no se corta. 'espera': ya hay dos de al lado en
  // total (no se abre una por relé: cada una gasta unos KB en saludar) o el ritmo medido dice que aún va a tiempo; 'lado': lo decide la suya
  _ladoMira(r, ocupada) {
    var n = 0, plazo = this._ladoHasta(r) > Date.now(); if (!ocupada && !plazo) return '';
    this.relays.forEach(function(x) { if (x.lado) n++; });
    if (!r.lado && (plazo || n >= 2)) return 'espera';
    return this._alLado(r) ? 'lado' : '';
  },
  // ¿Alguna abrió (o ya ocupa el sitio)?
  _ladoAbrio(rs, desde) { return rs.some(function(r) { return r.lado ? r.lado.abierta : (r.ladoNoAt || 0) < desde; }); },
  _ladoManda(r, L, arr) { try { var s = JSON.stringify(arr); L.ws.send(s); redRele(r, s, true); if (arr[0] === 'EVENT') this._colaPon(r, arr[1].id, s.length, L.ws); return true; } catch (e) { return false; } },
  // Lo que se manda a un relé con una conexión al lado abierta: los sobres, por ella
  _ladoLleva(r, arr) {
    var L = r.lado; if (!L || !L.abierta || arr[0] !== 'EVENT' || !arr[1] || arr[1].kind === BLOB_KIND) return false;
    if (!this._ladoManda(r, L, arr)) return false;
    if (!L.evs.has(arr[1].id)) L.solo.add(arr[1].id); L.evs.set(arr[1].id, arr[1]); return true;
  },
  _ladoOye(r, L, data) {
    if (r.lado !== L) return;
    var m = null, now = Date.now(); try { m = JSON.parse(data); } catch (e) {} if (!Array.isArray(m)) return;
    redRele(r, data, false);
    if (m[0] === 'AUTH') { L.auth = data; return; } // su reto vale cuando ocupe el sitio de la vieja
    if (m[0] === 'EVENT') { if (L.sub && m[1] === L.sub && m[2]) this._onEvent(m[2]); return; }
    if (m[0] === 'OK') {
      if (!m[2] && /^auth-required/i.test(String(m[3] || ''))) return;
      L.oyeAt = now;
      var a = [r.okAt, r.probeOkAt, r.sacaAt, r.rxAt]; r._oyeLado = L.ws; try { this._onRelayMsg(r.url, r, data); } finally { r._oyeLado = null; } // la respuesta no dice nada de la vieja
      r.okAt = a[0]; r.probeOkAt = a[1]; r.sacaAt = a[2]; r.rxAt = a[3]; r.ladoOkAt = now;
      return;
    }
    if ((m[0] !== 'EOSE' && m[0] !== 'CLOSED') || (m[1] !== L.p && m[1] !== L.pg)) return;
    L.oyeAt = now;
    if (m[1] === L.p) L.pAt = now; else { this._ladoBps = L.pgB * 1000 / Math.max(1, now - (L.pAt || L.abreAt)); this._ladoBpsAt = now; L.pg = null; }
    if (L.pAt && !L.pg) this._ladoJuzga(r, L);
  },
  // La vieja calla y aún tiene plazo para acabar de subir: si está muerta, hasta entonces no se oiría nada (una llamada que entra). La de al lado
  // escucha mientras las mismas etiquetas, solo lo de ahora (30 s de margen). Sin r: la marca de lo oído de este relé no se mueve, así que al ocupar
  // el sitio se pide todo desde donde iba la vieja
  _ladoEscucha(r, L) {
    if (L.sub || !r.sub || !r.subPs || !r.subPs.length) return;
    var now = Date.now(); L.sub = 'nl' + bytesToHex(_rnd(6));
    this._ladoManda(r, L, ['REQ', L.sub, { kinds: [KIND], '#p': r.subPs, since: Math.floor(Math.max(now - LADO_ATRAS_S * 1000, Math.min(L.t0, r.rxAt || L.t0)) / 1000) - 30 }]);
  },
  // Hasta cuándo puede tardar lo que la vieja tiene a medias, con el ritmo medido
  _ladoHasta(r) {
    var s = r._sube, bps = this._ladoBps, h = 0; if (!bps) return 0;
    if (s && s.n > 0) h = Math.min(s.at + LADO_MARGEN * (this._subeB || 0) * 1000 / bps, s.at + SUBE_MAX_MS);
    var suyo = this._textoCola([r]); if (suyo.b < TEXTO_B) return h;
    var c = this._textoCola(Array.from(this.relays.values())); // la línea es una: lo de todos hace la misma cola
    return Math.max(h, suyo.at + Math.min(SUBE_MAX_MS, LADO_MARGEN * c.b * 1000 / bps));
  },
  _ladoJuzga(r, L) {
    if (r.lado !== L) return;
    var self = this, now = Date.now(), otra = function(ms) { clearTimeout(L.t); L.t = setTimeout(function() { self._ladoJuzga(r, L); }, Math.max(200, ms)); };
    if (Math.max(r.okAt || 0, r.probeOkAt || 0) > L.t0) { // vive: se conserva, y la de al lado se va cuando no quede nada suyo por contestar
      if (now - L.abreAt < LADO_OYE_MS * 2 && Array.from(L.evs.keys()).some(function(id) { return r.waits.has(id); })) { otra(1000); return; }
      self._ladoFin(r); return;
    }
    var archivo = r._sube && r._sube.n > 0, tx = self._textoCola([r]), sube = archivo || tx.b >= TEXTO_B, midiendo = L.pg && sube && now - (archivo ? r._sube.at : tx.at) < SUBE_MAX_MS; // la respuesta a los 2 KB aún no llega: la línea va muy lenta
    if (!L.oyeAt) { if ((sube && now - L.abreAt < LADO_OYE_MS * 3) || L.ocupa()) otra(LADO_MIRA_MS); else self._ladoFalla(r, L); return; } // abre y tampoco contesta: con la bajada ocupada, su respuesta también hace cola
    var b = (r._rxB || 0) - L.rx;
    if ((b > 0 || now - (r.rxAt || 0) < 2000) && now - (L.rxAt || L.t0) < LADO_MIRA_MS) { otra(LADO_MIRA_MS - now + (L.rxAt || L.t0)); return; }
    L.rx = r._rxB || 0; L.rxAt = now;
    if (b >= OCUPA_B && now - L.t0 < OCUPA_MAX_MS) { otra(LADO_MIRA_MS); return; } // sigue trayendo lo atrasado: la respuesta hace cola detrás
    var hasta = self._ladoHasta(r);
    if (midiendo || hasta > now + LADO_SORDO_MS) self._ladoEscucha(r, L);
    if (midiendo) { otra(LADO_MIRA_MS); return; }
    if (hasta > now) { otra(Math.min(LADO_MIRA_MS, hasta - now)); return; }
    var otros = []; self.relays.forEach(function(x) { if (x !== r && x.open && x.ws && !x.lado && x._sube && x._sube.n > 0 && self._ladoHasta(x) <= now) otros.push(x); }); // la medida vale para todos
    self._dropDead(r.url, r, 'calla y la de al lado contesta');
    otros.forEach(function(x) { if (x.ws) self._dropDead(x.url, x, 'calla con la línea libre'); });
  },
  // Cierra la de al lado. Lo que solo iba por ella y no contestaron sale por la que queda (si la vieja ya no es la misma, todo lo pendiente); sin
  // ninguna abierta, o si fuera (se cierra todo, cambia la red o el relé sale de la lista), se da por no enviado ya
  _ladoFin(r, fuera) {
    var self = this, L = r.lado, w; if (!L) return; r.lado = null; clearTimeout(L.t);
    w = L.ws; w.onopen = w.onmessage = w.onclose = w.onerror = null; try { w.close(); } catch (e) {}
    L.evs.forEach(function(e, id) {
      var f = r.waits.get(id); if (!f) return;
      if (!fuera && r.open && r.ws && ((r.ws === L.vieja && !L.solo.has(id)) || self._send(r, ['EVENT', e]))) return;
      r.waits.delete(id); try { f(false, 'conexión muerta'); } catch (x) {}
    });
  },
  // La de al lado no abre o se cierra: puede ser la red entera. Con un archivo a medias y a tiempo aún, o la línea ocupada, la vieja sigue (no se prueba otra en
  // LADO_NO_MS); si no, se decide como siempre
  _ladoFalla(r, L) {
    if (r.lado !== L) return;
    var vive = Math.max(r.okAt || 0, r.probeOkAt || 0) > L.t0; this._ladoFin(r); r.ladoNoAt = Date.now();
    if (r.ws && (r._sube && r._sube.n > 0 && r.ladoNoAt < r._sube.at + LADO_ABRE_MS + this._subeTarda())) return;
    if (vive || !r.ws) return;
    var self = this, mira = function() { // con la bajada ocupada se vuelve a mirar: la respuesta de la vieja hace cola
      if (r.ws !== L.vieja || !r.open || r.lado || Math.max(r.okAt || 0, r.probeOkAt || 0) > L.t0) return;
      if (L.ocupa()) setTimeout(mira, LADO_MIRA_MS); else self._dropDead(r.url, r, 'calla y no abre otra');
    }, queda = L.t0 + SEND_SILENT_MS - Date.now(); // antes de una ventana entera no se sabe si está ocupada
    if (queda > 0) setTimeout(mira, queda); else mira();
  },
  // Al cortar la vieja, lo que lleva la de al lado sigue esperando su respuesta por ella
  // y lo urgente que solo iba por la vieja (x.ev, _publish) sale ya por la de al lado: si no, se daba por contestado con un no y esperaba 18 s
  _sueltaWaits(r, msg) {
    var self = this, L = r.lado; Array.from(r.waits).forEach(function(x) { if (L && (L.evs.has(x[0]) || (L.abierta && x[1].ev && self._alLado(r, x[1].ev)))) return; r.waits.delete(x[0]); try { x[1](false, msg); } catch (e) {} });
  },
  // _connect: la de al lado, ya abierta, ocupa el sitio. Devuelve su socket y, luego, su reto de identificación
  _ladoToma(r) {
    var L = r.lado; if (!L || !L.abierta) return null;
    r.lado = null; clearTimeout(L.t); if (L.sub) this._ladoManda(r, L, ['CLOSE', L.sub]); r._ladoReto = L.auth; return L.ws;
  },
  _subiendo() { return this._textoSube() || (this._subeB || 0) > 0 && Date.now() - this._subeAv < Math.min(SUBE_TAPA_MS, this._subeTarda()); },
};
