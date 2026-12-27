/**
 * fenix_rec.js — la RECUPERACIÓN de Fénix (antes dentro de fenix.js; aparte por el tope de 1000 líneas). Se mezcla en Fenix.prototype.
 *
 * Fase 3 (dueño 06-12, docs/FENIX.md puntos 4 y 5):
 *  - Guardián: una petición ('fq') puede llegar por Bluetooth (de cerca) o por INTERNET (buzón por NEXO ID de net_link: el teléfono
 *    nuevo aún no es contacto de nadie, así que no hay canal de pareja). En las dos sale el mismo aviso y se confirma con un toque.
 *    Lo que se entrega va cifrado de extremo a extremo para la clave del teléfono nuevo (S2: sobre de control C1, e2e_ctl.js). K_bt SOLO si la petición
 *    llegó por un enlace Bluetooth directo (fxDirect): sin una confirmación en persona la copia no se abre.
 *  - Teléfono nuevo: primero un contacto en persona (Bluetooth); su respuesta trae la lista de guardianes (gs) y entonces se pide
 *    a los demás por internet, a la vez que se sigue buscando de cerca. Con t trozos + K_bt (+ PIN si la regla lo pide) → la cuenta.
 *  - Trozos de la regla vieja (sin K_bt) siguen sirviendo (fxKeyCandidates).
 * API para «Ya tengo cuenta» (primera pantalla): startRecovery(nombre), recoveryState(), recoveryPin(pin), cancelRecovery() y el
 * evento 'nexo:fenix:recovery' { state: searching|asking|progress|need_bt|need_pin|pin_bad|pin_locked|cancelled, got, need, bt, asked, net,
 * until }. Dueño 07-12: tras cada PIN equivocado se espera 15 min, 30, 1 h, 2 h… (pin_bad/pin_locked traen `until`; el contador va en
 * PINLOCK_FILE y sobrevive a reiniciar la app); el PIN de una copia nueva va con Argon2id (las de PBKDF2 se siguen abriendo).
 */
import { kwReparto } from './copia_cripto.js';
import { ShardCrypto } from './shard_crypto.js';
import { _nextComboIdx, _recWindowOk, fxSas, fxCommit, fxNonceOk } from './fenix_pure.js';
import { e2eMyPublicKey } from '../vault/e2e_crypto.js';
import { e2eSealControl, e2eOpenControl } from '../vault/e2e_proto.js'; // S2: el trozo va en C1 (atado a guardián, teléfono nuevo y hora)
import { ctlIs } from '../vault/e2e_ctl.js';
import { nexoIdMatchesPk } from '../ui/ble_helpers.js'; // SEG-M3
import { _nid, _isNx, _subtle, _rand, _hex, _unhex, _b64, _unb64, _jsonB64, _b64Json, _aad, _save } from './fenix_util.js';
import { fxDirect, fxKeyCandidates, fxKbGuardian, fxPinKey, fxAvisoMs, fxPinA2, fxPinEspera, fxPinFalta, FX_RULE } from './fenix_regla.js';
import { fxLeerJson, fxGuardarJson } from './fenix_archivo.js'; import { pgEnPersona, PG_VIVE_MS } from './fenix_pregunta.js'; import { recDieron, recCalla, recOrden } from './fenix_plazo.js';
import { scanPedir, scanSoltar } from '../core/scan_usuario.js'; // s21-fx-dueños: el escaneo del usuario se comparte con «Agregar» y «Buscar a…»
import { cuentaEscribirLlaves, cuentaContactosRecuperados } from './cuenta_datos.js'; // 06-12: una sola fuente con la copia

var NET_BLOB_MAX = 20000;   // por el buzón de internet (eventos de ~60 KB) la copia solo va si es pequeña; la trae el de en persona
var NET_RETRY_MS = 30000;   // una petición por internet que no salió (sin red) se reintenta
// S2 (CAMBIOS de la revisora 13-12 16:23): candidatos por número y clave. Un extraño solo necesita el NEXO ID del guardián y la pública
// del teléfono nuevo (las dos van en el 'fq') para sellar un trozo «del guardián»: si la primera clave ganara, llegando antes bloquearía
// la recuperación. Se guardan los de cada clave y se prueban combinaciones (AES-GCM y la pública de identidad descartan lo que no
// reconstruye). Topes chicos para que un extraño no infle las combinaciones: claves distintas por número y números por clave.
// CAMBIOS del validador 13-12 17:50: con el tope lleno, el que LLEGA no se tira (tirarlo era «el primero gana» con 3 extraños en vez de
// 1, y al guardián no se le volvía a preguntar). Entra siempre; sale el candidato de ese número que más combinaciones fallidas lleva
// (empate: el más nuevo, que es el de la ráfaga; el más viejo ya estaba antes que ella) y, si dice ser de un guardián de la lista, se le
// vuelve a preguntar. _tryRestore1 prueba primero lo que menos ha fallado. Inundar sin parar solo retrasa (INVESTIGACION).
var REC_MAX_POR_NUM = 20;  // claves distintas para el mismo número de trozo (espera acotada)
var REC_MAX_POR_CLAVE = 3; // números distintos que trae una misma clave para una cuenta (un guardián tiene uno; uno más por copia nueva)
// CAMBIOS del validador 13-12 21:55 (F3f/F3g): (1) `t`, `n` y `ep` los declara el trozo: se agrupan los candidatos por (ep, t, n) con
// 1 ≤ t ≤ n ≤ 255 y cada grupo se prueba con SUS trozos (antes el `t` del trozo de `ep` más alto mandaba sobre todos: uno extraño con
// ep enorme y t = 200 bloqueaba la recuperación para siempre); la cuenta abierta debe decir el mismo n y t que su grupo. (2) La parte en
// persona (kb) solo vale de cerca (el que manda solo la pone por Bluetooth directo): por internet se ignora. Topes por cuenta de grupos,
// de kb y de copias por grupo; con el tope lleno entra el que llega y sale el de más fallos (empate: el más nuevo), como con los trozos.
var REC_SCAN_MS = 10000, REC_LENTO_MS = 20000; // s21: la búsqueda del usuario se renueva cada 10 s (dura 15); 20 s sin ver a nadie → se dice
var REC_MAX_GRUPOS = 4, REC_MAX_KB = 12, REC_MAX_BLOBS = 3;
// R-10 (PAREJAS P1·S1; revisora 08:09 cond. 1, validador 08:15 r1): «≥2 claves distintas» se compra con claves baratas (Sybil), la cercanía
// no. Tope GLOBAL por cuenta para lo que llega por red de claves nunca vistas de cerca: piezas nuevas por minuto y candidatos vivos; lo de
// cerca (Bluetooth directo) entra siempre (si el tope está lleno sale el candidato por red más nuevo de una clave no vista de cerca)
var REC_NET_MIN = 30, REC_VIVOS = 64, REC_GS_MAX = 64, REC_ANCLAS = 4, REC_SIN_RESP = 3;
// CAMBIOS revisora 08:53: (2) como mucho REC_DUENOS cuentas a la vez; (3) cuota por clave y copia cifrada (blob) con tope y base64 válido
var REC_DUENOS = 4, REC_POR_CLAVE_MIN = 10, REC_BLOB_MAX = 131072, REC_RATEQ_MAX = 256; // 96 KB en base64 = 4·⌈98304/3⌉
function _blobOk(b) { return b == null || b === '' || (typeof b === 'string' && b.length <= REC_BLOB_MAX && /^[A-Za-z0-9+/]*={0,2}$/.test(b)); }
function _pzSig(pz) { return pz ? pz.s + '|' + pz.i : ''; }
// R-10 w1: qué candidato por red sale con el tope de candidatos lleno (null = ninguno; el que llega no entra). Puro, probado en recsalida.js.
// Con ancla (la parte en persona: kb de cerca, su pz): solo salen los de red y de clave nunca vista de cerca cuya pz NO es la del ancla (la sal
// ajena no se puede usar con el PIN real); sin ancla: los de red repetidos en (g, idx). Siempre el más nuevo (la pieza real suele ser la
// más antigua; f lo mueve el atacante); empate, más fallos.
export function recElegirSalida(pcs, deCerca, ancla) {
  var ks = Object.keys(pcs), porNum = {}, sal = null, asg = [].concat(ancla || []).filter(function(a) { return a && a.pz; }).map(function(a) { return _pzSig(a.pz); }); // SEG-M3: una o varias anclas
  ks.forEach(function(k) { var c = pcs[k]; porNum[c.g + '#' + c.idx] = (porNum[c.g + '#' + c.idx] || 0) + 1; });
  ks.forEach(function(k) {
    var c = pcs[k]; if (!c.net || deCerca[c.q]) return;
    if (asg.length ? (c.pz && asg.indexOf(_pzSig(c.pz)) >= 0) : porNum[c.g + '#' + c.idx] < 2) return;
    var b = sal && pcs[sal];
    if (!b || (c.at || 0) > (b.at || 0) || ((c.at || 0) === (b.at || 0) && (c.f || 0) > (b.f || 0))) sal = k;
  });
  // SEG-M3: todo lo de red cita la sal de alguna ancla (una puede ser falsa): sale lo más nuevo de la que llena más de medio tope
  if (!sal && asg.length > 1) {
    var red = ks.filter(function(k) { return pcs[k].net && !deCerca[pcs[k].q] && pcs[k].pz; }), n = {}, mas = '';
    red.forEach(function(k) { var s = _pzSig(pcs[k].pz); n[s] = (n[s] || 0) + 1; if (!mas || n[s] > n[mas]) mas = s; });
    if (mas && n[mas] > REC_VIVOS / 2) red.forEach(function(k) { if (_pzSig(pcs[k].pz) === mas && (!sal || (pcs[k].at || 0) > (pcs[sal].at || 0))) sal = k; });
  }
  return sal;
}
function _recGrupo(p) { return p.ep + '|' + p.t + '|' + p.n; }
// Los grupos (ep, t, n) de una cuenta: { g: { ep, t, n, pcs: [candidatos], nums, f } }
function _recGrupos(pcs) {
  var gs = {};
  Object.keys(pcs || {}).forEach(function(k) {
    var c = pcs[k], g = c.g || _recGrupo(c), x = gs[g] || (gs[g] = { g: g, ep: c.ep, t: c.t, n: c.n, pcs: [], v: {}, f: 0, at: 0 });
    x.pcs.push(c); x.v[c.idx] = 1; x.f = Math.max(x.f, c.gf || 0); x.at = Math.max(x.at, c.at || 0);
  });
  Object.keys(gs).forEach(function(g) { gs[g].nums = Object.keys(gs[g].v).length; });
  return gs;
}
// Números distintos entre los candidatos de una cuenta (lo que cuenta para llegar a t)
function _recNums(pcs) { var v = {}; Object.keys(pcs || {}).forEach(function(k) { v[pcs[k].idx] = 1; }); return Object.keys(v).length; }
var FQ_COMMIT_TRIES = 3, FQ_COMMIT_WAIT = 1000; // 14-12: el compromiso (fqc) que no sale se reintenta (1 s, 2 s) antes de olvidar la petición
// #41 (+ g2 del validador): el 'fq' sin compromiso (fqc) de vuelta se reenvía (mismo rid y pk): 6 veces cada 30 s, luego cada 2 min, hasta
// 30 min desde la primera; un enlace NUEVO con ese guardián reenvía al instante. Un enlace BT que se cae no deja al guardián sin enterarse
var FQ_RESEND_MS = 30000, FQ_RESEND_N = 6, FQ_RESEND_LENTO = 120000, FQ_RESEND_TOPE = 1800000;
var REC_WIN_TOTAL = 30; // g3: el anti-spam (5/h) es por remitente; este tope global solo frena NEXO ID inventados a montones
var FQ_MALOS = 3;            // SEG-M2: códigos equivocados antes de cerrar la petición
var FQ_TTL = 600000;        // S7a: una petición sin contestar vale 10 min (comparar el código, o dictarlo por teléfono)
var PINLOCK_FILE = 'nexo_fenix_pinlock.json'; // 07-12: PIN equivocados seguidos y hasta cuándo esperar { n, until, seen }

export var fenixRecMixin = {
  // ---------- recuperación: lado del contacto (guardián) ----------
  // S7a (seguridad 3341, fq/H4): antes ganaba la PRIMERA petición («una a la vez»), su pk no se ataba a nadie y el trozo iba cifrado a
  // esa pk: un atacante cerca que pedía 1 s antes que la víctima se lo llevaba. Ahora cada petición se ata a quien está delante con un
  // código de 6 cifras que el guardián escribe leyéndolo del teléfono nuevo, en el orden de Bluetooth SSP «Numeric Comparison» / ZRTP:
  // (1) fq {rid, pk} → la pk queda FIJA; (2) fqc {rid, c}: solo el compromiso de Ng (16 bytes al azar POR petición); (3) el teléfono
  // nuevo manda su azar fqr {rid, nn}; (4) fqn {rid, ng} revela Ng; (5) SAS = fxSas(Ng, Nn, rid, pk, guardián) en las dos puntas.
  // Nadie elige su azar después de ver el del otro: quien se pone en medio solo acierta el código por azar (1 en 10^6, tope 5/hora).
  // Varias peticiones a la vez se ven todas, cada una con su código; el trozo solo sale si el guardián escribe ese código, y a ESA pk.
  _onRecoveryRequest(p, from, deviceId, info) {
    var owners = this.store.owners, list = Object.keys(owners);
    var net = !!(info && info.net), rid0 = String(p.rid || '');
    // #41: cada descarte deja registro (antes mudos: no se podía saber por qué un guardián no vio nada)
    if (!list.length) { console.log('[FENIX] Petición de recuperación de ' + from + ' ignorada: no guardo ninguna cuenta'); return; }
    if (!/^[0-9a-z]{1,32}$/i.test(rid0) || typeof p.pk !== 'string' || !/^[A-Za-z0-9+/=]{80,100}$/.test(p.pk)) { console.warn('[FENIX] Petición de recuperación de ' + from + ' con formato inválido: ignorada'); return; }
    var only = net ? _nid(p.o) : '';
    if (net && !owners[only]) { console.log('[FENIX] Petición por internet de ' + from + ' por una cuenta que no guardo: ignorada'); return; } // por internet solo se pregunta por una cuenta concreta que yo guarde
    var now = Date.now();
    this._fqPrune(now);
    // La misma petición puede llegarme por internet y luego de cerca (para dar K_bt): cada camino es una petición aparte. Mismo rid con
    // la misma pk = repetida (nada); con OTRA pk = otra petición con su propio código, nunca reemplazo de la guardada
    var same = this._fqFind(rid0, net), rid = rid0 + (net ? ':n' : '');
    var rep = same.filter(function(q) { return q.pk === p.pk; })[0]; if (rep && this._pgRepite && this._pgRepite(rep)) return;
    if (rep || same.length >= 3) { console.log('[FENIX] Petición de recuperación ' + rid0 + ' repetida: ya está en pantalla'); return; }
    if (same.length) rid += '.' + (same.length + 1);
    // Anti-abuso / anti-IA (07-11): tope por ventana (cada aviso engañado filtraba un fragmento — H4; ahora además hace falta el código)
    // g3: por remitente (un extraño no agota el cupo del dueño de verdad) y la misma petición repetida no gasta (sale arriba)
    var wins = this._recWins = this._recWins || new Map(), wf = wins.get(from) || [];
    if (!wins.has(from)) { wins.set(from, wf); if (wins.size > 256) wins.delete(wins.keys().next().value); }
    this._recWin = this._recWin || [];
    var winMs = this.cfg.recWinMs || 3600000;
    if (!_recWindowOk(wf, now, this.cfg.recMax || 5, winMs) || !_recWindowOk(this._recWin, now, REC_WIN_TOTAL, winMs)) { console.warn('[FENIX] Demasiadas peticiones de recuperación en poco tiempo: ignoro (anti-spam)'); return; }
    var contacts = this._contacts();
    var choices = (only ? [only] : list).map(function(nx) {
      var c = contacts.find(function(x) { return _nid(x.nexoId || x.deviceUUID) === nx; });
      return { nx: nx, name: (c && c.name) || owners[nx].name || '' }; // S18 (s2): solo SU nombre guardado (contacto o el que mandó el dueño al depositar); sin nombre, '' (la tarjeta dice «alguien»), nunca el id
    });
    var direct = fxDirect(deviceId, info);
    var req = { key: rid, rid0: rid0, from: from, deviceId: deviceId, pk: p.pk, ts: now, answered: false, net: net, direct: direct, // S18 (P-23): el nombre que escribe quien pide no se guarda ni se muestra (suplantación «Mamá»): la tarjeta dice «teléfono nuevo» y el SAS ata a la persona
      choices: choices, fe: this.ent ? this.ent.reqExtra(p) : null };
    this.requests.set(rid, req);
    console.log('[FENIX] Un teléfono nuevo (' + from + ') pide recuperar una cuenta ' + (net ? 'por internet' : direct ? 'en persona (Bluetooth directo)' : 'de cerca, sin enlace directo') + ': le mando el compromiso del código');
    this._fqEvent(req); // la tarjeta sale ya, «esperando su código» (un teléfono sin esta versión no lo manda nunca: debe actualizar)
    req.cP = this._fqCommitSeguro(req);
  },

  // 14-12 (CAMBIOS de la revisora): antes la promesa del compromiso podía rechazarse suelta y la petición quedaba atascada (el mismo 'fq' se
  // ignora por repetido) hasta caducar. Ahora nunca se rechaza: se reintenta y, si no sale, la petición se olvida (la tarjeta se cierra)
  // para que el mismo 'fq' vuelva a entrar con un compromiso nuevo
  async _fqCommitSeguro(req) {
    for (var i = 0; i < FQ_COMMIT_TRIES; i++) {
      try { await this._fqCommit(req); return; } catch (e) {
        console.warn('[FENIX] El compromiso de la petición ' + req.key + ' no salió (' + (e && e.message) + ')' + (i + 1 < FQ_COMMIT_TRIES ? ': reintento' : ''));
      }
      if (i + 1 < FQ_COMMIT_TRIES) await new Promise(function(r) { setTimeout(r, FQ_COMMIT_WAIT * (i + 1)); });
      if (req.answered || this.requests.get(req.key) !== req) return; // contestada u olvidada mientras tanto
    }
    req.c = null; req.answered = true;
    if (this.requests.get(req.key) === req) this.requests.delete(req.key);
    this._fqEvent(req);
  },

  // (2) Ng nuevo para ESTA petición (nunca reusado) y solo su compromiso, atado a su rid, su pk y a mí
  async _fqCommit(req) {
    // (si ya estaba comprometido y solo falló el envío, se reenvía el MISMO: el teléfono nuevo se queda con el primer compromiso)
    if (!req.c) { req.ng = _b64(_rand(16)); req.c = await fxCommit(req.ng, req.rid0, req.pk, this.me()); }
    await this._fqSend(req, { type: 'fqc', rid: req.rid0, c: req.c });
  },

  // Por el mismo camino por el que llegó la petición: Bluetooth (control) o el buzón sellado con su pk (nunca la clave del ID)
  _fqSend(req, o) {
    if (!req.net) return this._ctl(req.deviceId, o);
    var net = this.ble && this.ble.net, body = Object.assign({ k: o.type }, o);
    delete body.type;
    if (!net || typeof net.sendFenix !== 'function') return Promise.resolve();
    return net.sendFenix(req.from, body, req.pk).catch(function(e) { console.warn('[FENIX] «' + o.type + '» por internet no salió: ' + (e && e.message)); });
  },

  // (3)→(4) fqr del teléfono nuevo: me quedo con el PRIMER azar de cada petición; solo entonces revelo Ng y calculo el código
  async _onRecoveryCommitReply(p, from, deviceId, info) {
    var net = !!(info && info.net), f = _nid(from);
    if (!fxNonceOk(p && p.nn)) return;
    var cands = this._fqFind(String(p.rid || ''), net).filter(function(q) {
      return _nid(q.from) === f && (net ? (!p.pk || q.pk === p.pk) : q.deviceId === deviceId);
    });
    if (cands.length !== 1) return; // (ninguna, o dos del mismo enlace: no sé de cuál es → nada)
    var q = cands[0];
    if (q.answered || q.nn) return;
    q.nn = p.nn; // fijado ANTES de esperar nada: un segundo fqr ya no cambia el código
    await q.cP;
    if (!q.c) return;
    q.sas = await this._sasFor(q.ng, q.nn, q.rid0, q.pk);
    await this._fqSend(q, { type: 'fqn', rid: q.rid0, ng: q.ng });
    console.log('[FENIX] Código de la petición ' + q.key + ' listo: el usuario lo compara con el del teléfono nuevo');
    this._fqDup();
    this._fqEvent(q);
  },

  // Gancho del código (la prueba lo fuerza para el caso «dos peticiones con el mismo código»)
  _sasFor(ng, nn, rid, pk) { return fxSas(ng, nn, rid, pk, this.me()); },

  // Dos peticiones pendientes con el MISMO código: el usuario no puede saber cuál tiene delante → se anulan las dos (no sale nada)
  _fqDup() {
    var now = Date.now(), by = {}, self = this;
    this.requests.forEach(function(q) { if (q.sas && !q.answered && now - q.ts < FQ_TTL) (by[q.sas] = by[q.sas] || []).push(q); });
    Object.keys(by).forEach(function(s) {
      if (by[s].length < 2) return;
      by[s].forEach(function(q) {
        if (q.void) return;
        q.void = true;
        console.warn('[FENIX] Dos peticiones con el mismo código (' + q.key + '): por seguridad no se envía nada');
        self._fqEvent(q);
      });
    });
  },

  _fqFind(rid0, net) {
    var out = [];
    this.requests.forEach(function(q) { if (q.rid0 === rid0 && !!q.net === !!net) out.push(q); });
    return out;
  },
  // Las de hace más de 1 h se olvidan (el tope ya las contó); las respondidas se quedan ese rato para el PIN con el guardián ('fe')
  _fqPrune(now) {
    var self = this;
    Array.from(this.requests.keys()).forEach(function(k) { var q = self.requests.get(k); if (q && now - q.ts > (q.pgEsp ? PG_VIVE_MS : 3600000)) self.requests.delete(k); });
  },
  _fqEvent(q) {
    try {
      window.dispatchEvent(new CustomEvent('nexo:fenix:request', { detail: { rid: q.key, from: q.from, choices: q.choices, net: q.net, direct: q.direct,
        code: !!q.sas, void: !!q.void, done: !!q.answered } })); // SEG-M2: el código no sale de aquí; el guardián lo escribe
    } catch (e) {}
  },

  // El usuario ESCRIBIÓ el código del teléfono nuevo para la cuenta ownerNx (SEG-M2, dueño 23-12: un botón se toca sin mirar), o la
  // rechazó (ownerNx null). → true | false | 'mal' (código equivocado: puede reintentar; a la FQ_MALOS.ª la petición se cierra)
  async answerRecovery(rid, ownerNx, codigo) {
    var req = this.requests.get(rid);
    if (!req || req.answered) return false;
    var o = _nid(ownerNx), rec = o && this.store.owners[o];
    if (!rec) {
      req.answered = true; req.o = '';
      console.log('[FENIX] Petición de recuperación rechazada por el usuario');
      this._fqEvent(req);
      return false;
    }
    // Sin código escrito no sale nada; tampoco si caducó o si otra pendiente tiene el mismo código
    this._fqDup();
    if (!req.sas || req.void || Date.now() - req.ts > FQ_TTL) { console.warn('[FENIX] Petición ' + rid + ' sin código válido: no se envía nada'); return false; }
    if (typeof codigo !== 'string' || codigo.replace(/\D/g, '') !== req.sas) {
      req.malos = (req.malos || 0) + 1;
      console.warn('[FENIX] Petición ' + rid + ': el código escrito no es (' + req.malos + ' de ' + FQ_MALOS + ')');
      if (req.malos < FQ_MALOS) return 'mal';
      req.answered = true; req.o = '';
      this._fqEvent(req);
      return false;
    }
    req.answered = true;
    this._fqEvent(req); // la tarjeta se cierra ya (el envío puede tardar)
    req.o = o; // seguridad 07-12: solo para esta cuenta se evalúa luego el PIN con mi Keystore ('fe', fenix_oprf.js)
    this._fqMain(req); try { var falta = await this._pgPide(req, rec); if (falta) return falta === true ? 'pregunta' : falta; } catch (e) { req.answered = false; console.warn('[FENIX] La pregunta personal no salió: ' + (e && e.message)); return false; }
    return this._fqEntrega(req); },
  // Código escrito (y su pregunta contestada, si la tiene y es a distancia): sale el trozo
  async _fqEntrega(req) {
    var o = req.o, rec = this.store.owners[o], rid = req.key; if (!rec) return false;
    var payload = { v: 1, k: 'rec', o: o, ep: rec.ep, n: rec.n, t: rec.t, idx: rec.idx, share: rec.share, bh: rec.bh, by: this.me() };
    ['r', 'gs', 'pz'].forEach(function(k) { if (rec[k]) payload[k] = rec[k]; });
    // Fase 3: la parte «en persona» de la llave, SOLO por un enlace Bluetooth directo (la decisión es de este teléfono, no del que pide)
    if (rec.kb && req.direct && !req.net) payload.kb = rec.kb;
    if (rec.kw && req.direct && !req.net) payload.kw = rec.kw; if (req.direct && !req.net) { payload.pgp = pgEnPersona(rec); payload.fmp = rec.fm && rec.fm.p; } if (req.pgC) payload.pgc = req.pgC; // S #6: su parte de W, igual que la kb: solo de cerca
    if (!req.net || (rec.blob && rec.blob.length <= NET_BLOB_MAX)) payload.blob = rec.blob;
    if (req.fe && this.ent) {
      var fa = await this.ent.attest(o, req); // 3148: atestación firmada
      if (fa) { payload.fa = fa; this.ent.ask(o, req, fa).catch(function() {}); } // fase 2 (07-12): «¿eres tú?» al teléfono de siempre (ya con código)
    }
    // S2 (seguridad 3341, E-2): antes en el protocolo 1 (cualquiera que supiera la pública del teléfono nuevo le metía trozos, o le
    // devolvía uno suyo). Ahora en C1: solo lo abre ese teléfono, prueba qué clave lo selló y no se repite
    var sealed = await e2eSealControl('rec', this.me(), _nid(req.from), req.pk, payload);
    if (req.net) {
      try {
        await this.ble.net.sendFenix(req.from, { k: 'rec', d: sealed }, req.pk); // 3247: sellado con la clave del teléfono nuevo
        console.log('[FENIX] Fragmento ' + rec.idx + ' de ' + o + ' enviado al teléfono nuevo por internet (sin la parte en persona)');
        return true;
      } catch (e) { req.answered = false; console.warn('[FENIX] Envío por internet al teléfono nuevo fallido: ' + (e && e.message)); return false; }
    }
    var dev = await this._ensureLink(req.from, req.deviceId);
    if (!dev) { console.warn('[FENIX] No llego al teléfono nuevo para enviarle el fragmento'); req.answered = false; return false; }
    try {
      // (por Bluetooth, el sobre C1 dentro de un archivo base64; ya va sellado para el teléfono nuevo, que aún no es contacto: sin la capa
      // de cifrado de contacto de sendFile, que pediría su clave de contacto)
      var ack = this.ble.ackSystem, fxId = 'fxr_' + rid.replace(/[^0-9a-z]/gi, '') + '_' + this.me(), fxData = _jsonB64({ c1: sealed });
      if (typeof ack._sendFileBest === 'function') await ack._sendFileBest(dev, fxId, fxData, { type: 'fenix', fx: 'rec' });
      else await ack.sendFile(dev, fxId, fxData, { type: 'fenix', fx: 'rec' });
      console.log('[FENIX] Fragmento ' + rec.idx + ' de ' + o + ' enviado al teléfono nuevo' + (payload.kb ? ' (con la parte en persona)' : ''));
      return true;
    } catch (e) { req.answered = false; console.warn('[FENIX] Envío al teléfono nuevo fallido: ' + (e && e.message)); return false; }
  },

  // La confirmada pasa a la clave de su rid (el PIN con el guardián, 'fe' en fenix_oprf.js, la busca por rid); las otras con su mismo
  // rid quedan rechazadas: el usuario ya dijo cuál tiene delante
  _fqMain(req) {
    var base = req.rid0 + (req.net ? ':n' : ''), self = this;
    this._fqFind(req.rid0, req.net).forEach(function(q) { if (q !== req && !q.answered) { q.answered = true; self._fqEvent(q); } });
    if (req.key === base) return base;
    var other = this.requests.get(base);
    this.requests.set(base, req);
    if (other) { other.key = req.key; this.requests.set(req.key, other); } else this.requests.delete(req.key);
    req.key = base;
    return base;
  },

  // Conexión directa (de paso si no es contacto), esperando hasta 20 s
  async _ensureLink(nx, deviceId) {
    var ble = this.ble, relay = ble.relay;
    var ready = function() { var st = deviceId && ble._getDeviceState(deviceId); return st && (st.state === 'ready_to_chat' || st.state === 'notifications_ready'); };
    if (ready()) return deviceId;
    if (relay && typeof relay._connect === 'function') relay._connect(nx, deviceId);
    for (var i = 0; i < 40; i++) {
      await new Promise(function(r) { setTimeout(r, 500); });
      if (ready()) return deviceId;
    }
    return null;
  },

  // Lo que llega por el buzón de internet (net_link._onReq, t:'fx'): peticiones, fragmentos, avisos y «No fue él»
  onNet(o) {
    var self = this, from = _nid(o && o.from);
    if (!o || !_isNx(from) || (from === self.me() && o.k !== 'fa' && o.k !== 'fn' && o.k !== 'fs')) return; // (el aviso y el «No fue él» de mi otro teléfono llegan con mi mismo NEXO ID)
    self.init().then(function() {
      if (o.k === 'fq') return self._onRecoveryRequest(o, from, 'net:' + from, { net: true });
      // S7a: el código de la petición por internet, en el mismo orden que de cerca (llegan sellados: net_req descarta lo demás)
      if (o.k === 'fqp') return self._onPregunta(o, from, 'net:' + from, { net: true }); if (o.k === 'fqc') return self._onRecoveryCommit(o, from, 'net:' + from, { net: true });
      if (o.k === 'fqr') return self._onRecoveryCommitReply(o, from, 'net:' + from, { net: true });
      if (o.k === 'fqn') return self._onRecoveryNonce(o, from, { net: true });
      if (o.k === 'rec' && typeof o.d === 'string' && o.d.length < 120000 && self.recovery) {
        return self._openRec(o.d, from).then(function(r) { return r && self._onRecoveryPiece(r.obj, from, { net: true, s: r.s }); });
      }
      // Fénix Entorno fase 2 (07-12): pregunta al teléfono de siempre, su «sí»/veto y el anuncio de su llave del veto
      if (/^f[scyvwt]$/.test(o.k || '') && self.ent && o.p && typeof o.p === 'object') return self.ent.handle({ type: o.k, r: o.p }, 'net:' + from);
      if ((o.k === 'fa' || o.k === 'fn') && self.aviso && o.p && typeof o.p === 'object') return self.aviso.handle(Object.assign({}, o.p, { type: o.k }), 'net:' + from, { net: true, mailbox: true });
    }).catch(function(e) { console.warn('[FENIX] Buzón: ' + (e && e.message)); });
  },

  // ---------- recuperación: teléfono nuevo ----------
  startRecovery(name) {
    var self = this;
    if (self.recovery) return;
    self.recovery = { rid: _hex(_rand(8)), name: String(name || '').substring(0, 40), asked: {}, askedNet: {}, pieces: {}, kbs: {}, kws: {}, gs: {}, pz: {}, pin: null,
      startedAt: Date.now(), done: false };
    console.log('[FENIX] Recuperación iniciada: busco contactos cerca');
    self._recoveryEvent('searching');
    var relay = self.ble.relay;
    var loop = function() {
      if (!self.recovery || self.recovery.done) { self._recSoltar(self.recovery); return; }
      var dio = recDieron(self.recovery, self._recBest(), _recGrupos), calla = recCalla(self.recovery); self._recBuscar(); // s21: escaneo del usuario con la app a la vista (antes siempre 'puente': 4 s cada 30 s)
      // Conectar de paso con los NEXO vistos (de 3 en 3; la relay cierra los que no se usan)
      var visto = function(n, nx) {
        if (Date.now() - n.ts > 120000) return; // #41: el ya preguntado también (_askForRecovery decide si toca reenviar)
        if (self._readyDevice(nx) || (relay._isReady && relay._isReady(n.deviceId))) {
          if (self.peers.has(nx)) self._askForRecovery(nx, n.deviceId);
        } else if (!dio(nx)) relay._connect(nx, n.deviceId);
      }, cerca = (relay && relay.nearby) || new Map(); cerca.forEach(function(n, nx) { if (!calla(nx)) visto(n, nx); });
      // Ronda 2755: los contactos ya no anuncian su NEXO ID (código rotativo): se conecta de paso con los NEXO anónimos
      // 06-12: conectar SOLO no basta: sin «quién eres» (kx) el anónimo nunca se identificaba y no se le pedía nada (la conexión
      // se cerraba «sin uso» a los 30 s). _identifyNearby conecta y, al quedar lista, pregunta (ble_privacy.js, como «Agregar»).
      if (relay && relay.anon && typeof relay._connectAnon === 'function') relay.anon.forEach(function(a) {
        if (Date.now() - a.ts > 120000) return;
        if (typeof self.ble._identifyNearby === 'function') self.ble._identifyNearby(a.deviceId, a.tok);
        else relay._connectAnon(a.deviceId);
      });
      recOrden(cerca, calla).forEach(function(e) { visto(e[1], e[0]); });
      // Mantener abiertas las conexiones con quien ya preguntamos (le toca confirmar a una persona)
      Object.keys(self.recovery.asked).forEach(function(nx) { if (dio(nx) || calla(nx)) return; var t = relay && relay.transient && relay.transient.get(nx); if (t) t.lastUse = Date.now(); });
      self._askNetPending(); // fase 3: los guardianes que ya conozco (lista del primero en persona), por internet
      self.recovery.timer = setTimeout(loop, 4000);
    };
    loop();
  },

  // s21 (casos reales #40/#41, dueño 17-12: la tablet reinstalada «no ve a nadie» y la tarjeta no decía nada). La recuperación la pidió
  // el usuario y tiene la app a la vista: busca como «Agregar» (who 'usuario': ScanPlan lo arranca ya y lo alarga; mismo cupo de
  // Android), no como el puente (4 s cada 30 s). Con la app oculta, el puente de siempre. Bluetooth apagado → no se pide nada y se
  // dice ('bt_off'); al encenderse sigue sola. Mientras no se ha preguntado a nadie, 'searching' lleva cuántos Nexbeat se ven cerca
  // (seen) y, tras REC_LENTO_MS sin ver ninguno, lento: la tarjeta dice qué hacer (cuenta_inicio.js). Prueba: tests/sim/fenixbusca.js
  _recBuscar() {
    var self = this, r = self.recovery, ble = self.ble, relay = ble && ble.relay, pl = ble && ble.nativePlugin;
    if (!r) return;
    if (r.done) { self._recSoltar(r); return; }
    var oculta = typeof document !== 'undefined' && document.visibilityState === 'hidden';
    if (oculta) self._recSoltar(r);
    if (oculta || !pl || typeof pl.startScan !== 'function') { if (relay && typeof relay._scan === 'function') relay._scan(); return; }
    var mira = typeof pl.isBluetoothEnabled === 'function' ? Promise.resolve().then(function() { return pl.isBluetoothEnabled({}); }).catch(function() { return null; }) : Promise.resolve(null);
    mira.then(function(st) {
      if (self.recovery !== r || r.done) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return; // se ocultó mientras se preguntaba: la siguiente vuelta va por el puente
      var now = Date.now();
      if (st && st.enabled === false) {
        r.scanAt = 0;
        if (!r.btOff) { r.btOff = true; console.warn('[FENIX] Recuperación: el Bluetooth está apagado; no se puede buscar a los contactos cerca'); self._recoveryEvent('bt_off'); }
        return;
      }
      var volvio = !!r.btOff; r.btOff = false;
      if (now - (r.scanAt || 0) >= REC_SCAN_MS) {
        r.scanAt = now;
        scanPedir('recuperar', 0, function() { return pl.startScan({ filtered: true, who: 'usuario' }); })
          .then(function(x) { if (x && x.started === false) console.log('[FENIX] Recuperación: la búsqueda espera (' + (x.motivo || 'turno') + '); el nativo la arranca sola'); })
          .catch(function(e) { console.warn('[FENIX] Recuperación: no se pudo buscar por Bluetooth (' + ((e && e.message) || e) + ')'); });
      }
      var seen = 0;
      [relay && relay.nearby, relay && relay.anon].forEach(function(m) { if (m && m.forEach) m.forEach(function(n) { if (n && now - n.ts <= 120000) seen++; }); });
      var lento = !seen && now - r.startedAt >= REC_LENTO_MS;
      if (!volvio && seen === r.seen && lento === !!r.lento) return;
      if (lento && !r.lento) console.warn('[FENIX] Recuperación: ' + Math.round((now - r.startedAt) / 1000) + ' s buscando y no se ve ningún Nexbeat cerca');
      r.seen = seen; r.lento = lento;
      if (!Object.keys(r.asked).length) self._recoveryEvent('searching', lento ? { seen: seen, lento: true } : { seen: seen });
      else if (volvio) self._recoveryEvent('asking'); // la tarjeta sale de «Bluetooth apagado»
    });
  },

  // s21 (revisora, cond. 1): el escaneo que pidió la recuperación se suelta al cancelar, al terminar y al ocultarse la app (ScanPlan
  // deja de contarlo como petición del usuario). Solo si lo pidió ella (scanAt): no se le corta una búsqueda a «Agregar»
  // El único cierre de una recuperación lograda: fin del bucle y escaneo suelto en ese momento (revisora 21-12: sin esperar otra vuelta)
  _recFin(r) { r.done = true; clearTimeout(r.timer); this._recSoltar(r); },
  _recSoltar(r) {
    var pl = this.ble && this.ble.nativePlugin;
    if (!r || !r.scanAt) return;
    r.scanAt = 0;
    if (!pl || typeof pl.stopScan !== 'function') return;
    scanSoltar('recuperar', function() { return pl.stopScan({ who: 'usuario' }); }).catch(function() {}); // solo para si no lo tiene pedido otro (s21-fx-dueños)
  },

  cancelRecovery() {
    if (!this.recovery) return;
    this._recSoltar(this.recovery);
    clearTimeout(this.recovery.timer);
    clearTimeout(this._plT);
    this.recovery = null;
    this._recoveryEvent('cancelled');
  },

  // Foto de la recuperación en curso (para la primera pantalla «Ya tengo cuenta» y Ajustes)
  recoveryState() {
    var r = this._recNorm();
    if (!r) return { active: false };
    var o = this._recBest();
    var pcs = o ? r.pieces[o] : {};
    // F3f: lo que se enseña es la copia (ep, t, n) más cerca de completarse, no el t del primer trozo (lo puede declarar un extraño)
    var gsx = _recGrupos(pcs), mejor = Object.keys(gsx).map(function(g) { return gsx[g]; }).sort(function(x, y) { return (y.nums / y.t - x.nums / x.t) || (y.ep - x.ep); })[0];
    return { active: true, done: !!r.done, owner: o || '', got: mejor ? Math.min(mejor.nums, mejor.t) : 0, need: mejor ? mejor.t : 0, bt: !!(o && r.kbs[o] && Object.keys(r.kbs[o]).length),
      needPin: !!(o && r.pz[o] && !r.pin), asked: Object.keys(r.asked).length, net: Object.keys(r.askedNet).filter(function(k) { return r.askedNet[k] > 0; }).length };
  },

  // El PIN de Fénix (regla de 1 contacto): se prueba al momento, salvo que toque esperar por los equivocados de antes
  async recoveryPin(pin) {
    var r = this.recovery;
    if (!r || r.done) return false;
    if (await this._pinEsperando()) return false;
    r.pin = String(pin == null ? '' : pin);
    var o = this._recBest();
    if (o) await this._tryRestore(o);
    return !!(this.recovery && this.recovery.done);
  },

  // (una recuperación hecha a mano —pruebas, versiones anteriores— puede no traer los campos nuevos)
  _recNorm() {
    var r = this.recovery;
    if (r) ['asked', 'askedNet', 'pieces', 'kbs', 'kws', 'gs', 'pz', 'fq', 'sas', 'rate'].forEach(function(k) { if (!r[k]) r[k] = {}; });
    // (F3f: candidatos de antes, sin grupo ni «quién»)
    if (r) Object.keys(r.pieces).forEach(function(o) { var pcs = r.pieces[o] || {}; Object.keys(pcs).forEach(function(k) { var c = pcs[k]; if (!c.g) c.g = _recGrupo(c); if (!c.q) c.q = c.sk || ('@' + _nid(c.by)); }); });
    return r;
  },

  _recBest() {
    var r = this.recovery;
    if (!r) return '';
    return Object.keys(r.pieces).sort(function(a, b) { return _recNums(r.pieces[b]) - _recNums(r.pieces[a]); })[0] || '';
  },

  _askForRecovery(nx, deviceId, fresh) {
    var r = this.recovery;
    if (!r || r.done || !deviceId) return;
    var now = Date.now(), n = (r.askN = r.askN || {})[nx] || 0, a0 = (r.ask0 = r.ask0 || {})[nx];
    // #41: antes una sola vez por guardián (r.asked para siempre); ahora se reenvía hasta su compromiso (fqc) o el tope de 30 min
    if (r.asked[nx]) {
      if ((r.fq && (r.fq[_nid(nx)] || r.fq[nx])) || now - a0 >= FQ_RESEND_TOPE) return;
      // enlace nuevo con ese guardián (otro MAC, o un kx recién llegado aunque sea el mismo MAC: c1 del validador): al instante, con 10 s
      // entre reenvíos para que varios kx seguidos del mismo enlace no lo martillen
      var nuevo = ((r.askedDev && r.askedDev[nx] && r.askedDev[nx] !== deviceId) || fresh) && now - r.asked[nx] >= 10000;
      if (!nuevo && now - r.asked[nx] < (n < FQ_RESEND_N ? FQ_RESEND_MS : FQ_RESEND_LENTO)) return;
    }
    var pk = e2eMyPublicKey();
    if (!pk) { console.warn('[FENIX] Sin mi clave pública aún: no puedo pedir ayuda a ' + nx); return; }
    r.asked[nx] = now; r.askN[nx] = n + 1; if (!a0) r.ask0[nx] = now;
    r.pk = pk; // S7a: la pk que va en la petición es la que entra en el código
    (r.askedDev = r.askedDev || {})[nx] = deviceId; // seguridad 07-12: a ese enlace se le pide luego evaluar el PIN ('fe')
    this._ctl(deviceId, Object.assign({ type: 'fq', rid: r.rid, pk: pk }, this.ent ? this.ent.askExtra(r) : null)); // 3148
    console.log('[FENIX] Pido ayuda para recuperar a ' + nx + (n ? ' (reenvío ' + n + ')' : ''));
    this._recoveryEvent('asking');
  },

  // Fase 3: a cada guardián de la lista (que no haya dado ya su trozo) se le pide por internet; si no salió, se reintenta
  _askNetPending() {
    var r = this.recovery, self = this, net = self.ble && self.ble.net, pk = e2eMyPublicKey(), now = Date.now();
    if (!r || r.done || !net || typeof net.sendFenix !== 'function' || !pk) return;
    Object.keys(r.gs).forEach(function(o) {
      var given = {};
      // (S2: un trozo por internet que nadie pidió, de un extraño con el NEXO ID del guardián, no evita preguntarle al guardián de verdad)
      Object.keys(r.pieces[o] || {}).forEach(function(i) { if (!r.pieces[o][i].net) given[r.pieces[o][i].by] = 1; });
      Object.keys(r.gs[o]).forEach(function(g) {
        var a = r.askedNet[g];
        if (given[g] || g === self.me() || a > 0 || (a < 0 && now + a < NET_RETRY_MS)) return;
        r.askedNet[g] = now;
        r.pk = pk;
        net.sendFenix(g, Object.assign({ k: 'fq', rid: r.rid, pk: pk, o: o }, self.ent ? self.ent.askExtra(r) : null)).then( // SEG-0: con lo del registro, como de cerca (sin eso el guardián no daba fe)
          function() {
          console.log('[FENIX] Pido por internet a ' + g + ' que confirme la cuenta ' + o);
          self._recoveryEvent('asking');
        }, function(e) { if (r.askedNet[g] === now) r.askedNet[g] = -now; console.warn('[FENIX] Petición por internet a ' + g + ' no salió: ' + (e && e.message) + ' (reintento)'); });
      });
    });
  },

  // ---------- S7a: el código, lado del teléfono nuevo ----------
  // (2) fqc del guardián: me quedo con su PRIMER compromiso (otro después no se acepta) y solo entonces mando mi azar Nn: lo elijo sin
  // saber su Ng, y él ya no puede cambiar Ng porque lo comprometió. Cada camino (de cerca / por internet) es una petición aparte.
  async _onRecoveryCommit(p, from, deviceId, info) {
    var r = this._recNorm(), g = _nid(from), net = !!(info && info.net), key = g + (net ? ':n' : '');
    if (!r || r.done || !p || String(p.rid || '') !== r.rid || !_isNx(g) || typeof p.c !== 'string' || !/^[A-Za-z0-9+/]{43}=$/.test(p.c)) return;
    if (!(r.asked[g] || (r.askedDev && r.askedDev[g]) || r.askedNet[g])) return; // solo de a quien le pedí
    if (r.fq[key]) return;
    var pk = r.pk || e2eMyPublicKey();
    if (!pk) return;
    var st = r.fq[key] = { c: p.c, nn: _b64(_rand(16)), pk: pk, net: net };
    if (!net) return this._ctl(deviceId, { type: 'fqr', rid: r.rid, nn: st.nn });
    // por internet, sellado con la clave con que vino su compromiso (si alguien en medio la cambia, el código no coincide)
    var nt = this.ble && this.ble.net;
    if (!nt || typeof nt.sendFenix !== 'function' || typeof p.pk !== 'string' || !/^[A-Za-z0-9+/=]{80,100}$/.test(p.pk)) return;
    return nt.sendFenix(g, { k: 'fqr', rid: r.rid, nn: st.nn }, p.pk).catch(function(e) { console.warn('[FENIX] Mi azar por internet a ' + g + ' no salió: ' + (e && e.message)); });
  },

  // (4) fqn: el Ng revelado tiene que casar con SU compromiso (con mi rid y mi pk); si no, sin código (el bueno, si llega, aún vale)
  async _onRecoveryNonce(p, from, info) {
    var r = this._recNorm(), g = _nid(from), net = !!(info && info.net), key = g + (net ? ':n' : '');
    var st = r && r.fq && r.fq[key];
    if (!st || st.sas || r.done || String(p.rid || '') !== r.rid || !fxNonceOk(p.ng)) return;
    if ((await fxCommit(p.ng, r.rid, st.pk, g)) !== st.c) { console.warn('[FENIX] El azar de ' + g + ' no casa con su compromiso: sin código'); return; }
    st.sas = await fxSas(p.ng, st.nn, r.rid, st.pk, g);
    r.sas[key] = st.sas;
    console.log('[FENIX] Código para ' + g + ' listo: enséñaselo' + (net ? ' (o díctaselo, va por internet)' : ''));
    this._recoveryEvent('code', { sas: st.sas, g: g, gnet: net });
  },

  _recoveryEvent(state, extra) {
    var s = this.recoveryState();
    try { window.dispatchEvent(new CustomEvent('nexo:fenix:recovery', { detail: Object.assign({ state: state, asked: s.asked || 0, net: s.net || 0,
      got: s.got || 0, need: s.need || this.cfg.t, bt: !!s.bt }, extra || {}) })); } catch (e) {}
  },

  // S2: un trozo de C1 abierto (o null): Fénix por internet NUNCA acepta el protocolo 1 (no hay clave del guardián con que comprobarlo)
  _openRec(d, from) {
    if (typeof d !== 'string' || !ctlIs(d)) { console.warn('[FENIX] Trozo de ' + from + ' sin sobre C1: descartado'); return Promise.resolve(null); }
    return e2eOpenControl('rec', from, this.me(), d, { noE1: true }).catch(function(e) { console.warn('[FENIX] Trozo de ' + from + ' que no se abre (' + ((e && e.code) || '?') + '): descartado'); return null; });
  },

  async _onRecoveryPiece(p, from, info) {
    var r = this._recNorm();
    if (!r || r.done || !p || !_isNx(_nid(p.o)) || !/^[0-9a-f]{64}$/.test(p.share || '') || !(p.idx >= 1 && p.idx <= 255)) return;
    // F3f: n, t y ep enteros y con sentido (1 ≤ t ≤ n ≤ 255, idx ≤ n); el grupo (ep, t, n) es lo que se prueba junto
    if (!(Number.isSafeInteger(p.n) && Number.isSafeInteger(p.t) && Number.isSafeInteger(p.ep) && p.t >= 1 && p.t <= p.n && p.n <= 255 && p.idx <= p.n && p.ep >= 0)) return;
    // S2 (condición 1 de la revisora; CAMBIOS 13-12 16:23): cada trozo trae la clave que lo selló (C1). Sin la lista de guardianes firmada
    // (aún no hay cuenta) no se sabe cuál es la buena: NO gana la primera. Se guarda un candidato por número Y clave (la misma clave con el
    // mismo número renueva el suyo; otra clave no lo pisa) y _tryRestore1 prueba combinaciones; lo que no reconstruye lo descartan AES-GCM
    // y la pública de identidad. (Lo de fuera solo entra por onNet / onFile, que abren el sobre y pasan la clave; sin ella es interna.)
    var sk = (info && typeof info.s === 'string' && info.s) || null;
    var by = _nid(from), o = _nid(p.o);
    var net = !!(info && info.net);
    var idOk = !net && !!sk && (await nexoIdMatchesPk(by, sk)); // SEG-M3: su NEXO ID sale de la clave que selló la pieza
    if (this.recovery !== r || r.done) return;
    // CAMBIOS 08:53 (3): copia cifrada (blob) con tope de tamaño y base64 válido, antes de guardar nada
    if (!_blobOk(p.blob)) { this._recOmitido(o, p.idx, 'copia cifrada inválida o de más de 96 KB', 'fx_blob'); return; }
    // (2): como mucho REC_DUENOS cuentas con candidatos; una nueva por red no entra, una de cerca saca la cuenta que solo tiene red
    if (!r.pieces[o] && Object.keys(r.pieces).length >= REC_DUENOS && !this._recSaleDueno(r, net)) { this._recOmitido(o, p.idx, 'ya hay ' + REC_DUENOS + ' cuentas en recuperación', 'fx_tope_duenos'); return; }
    // CAMBIOS 09:03 (b): la cuenta solo se crea si el candidato entra (antes una pieza rechazada dejaba un dueño vacío que gastaba cupo)
    var pcs = r.pieces[o] || {};
    // Quién lo trae: la clave que selló el sobre; lo interno (de cerca, sin sobre) no trae clave y cuenta como el contacto que lo dio
    // (antes todos los «sin clave» eran una sola: el 4.º guardián de cerca no entraba por REC_MAX_POR_CLAVE; rojo de fenixpiezas en CI)
    var quien = sk || ('@' + by);
    var grupo = _recGrupo(p);
    var key = grupo + '|' + p.idx + '|' + quien;
    if (!pcs[key] && !this._recTope(r, o, pcs, net, quien, p.idx)) return;
    if (!pcs[key]) {
      var mismoNum = 0, numsClave = {}, grupos = _recGrupos(pcs);
      if (!grupos[grupo] && Object.keys(grupos).length >= REC_MAX_GRUPOS) this._recSaleGrupo(r, o, grupos, by);
      Object.keys(pcs).forEach(function(k) { if (pcs[k].idx === p.idx && pcs[k].g === grupo) mismoNum++; if (pcs[k].q === quien) numsClave[pcs[k].g + '#' + pcs[k].idx] = 1; });
      if (Object.keys(numsClave).length >= REC_MAX_POR_CLAVE) { console.warn('[FENIX] La clave que dice ser de ' + by + ' ya trajo ' + REC_MAX_POR_CLAVE + ' fragmentos de ' + o + ': el ' + p.idx + ' no entra'); return; }
      if (mismoNum >= REC_MAX_POR_NUM) {
        var sale = null;
        Object.keys(pcs).forEach(function(k) { var c = pcs[k]; if (c.idx !== p.idx || c.g !== grupo) return; if (!sale || (c.f || 0) > (pcs[sale].f || 0) || ((c.f || 0) === (pcs[sale].f || 0) && (c.at || 0) > (pcs[sale].at || 0))) sale = k; });
        var out = pcs[sale], gOut = _nid(out.by);
        delete pcs[sale];
        console.warn('[FENIX] Ya tengo ' + mismoNum + ' candidatos del fragmento ' + p.idx + ' de ' + o + ' (de claves distintas): sale el de ' + gOut + ' (' + (out.f || 0) + ' combinaciones fallidas) y entra el que dice ser de ' + by);
        if (r.gs[o] && r.gs[o][gOut] && r.askedNet[gOut] > 0) r.askedNet[gOut] = 0; // se le vuelve a pedir su trozo
      } else if (mismoNum) console.warn('[FENIX] Fragmento ' + p.idx + ' de ' + o + ' con otra clave (dice ser de ' + by + '): queda como candidato más; se prueban las combinaciones');
    }
    r.pieces[o] = pcs;
    r._at = (r._at || 0) + 1;
    // F3g: la parte en persona solo de cerca; por internet se ignora (no quita el aviso need_bt ni multiplica las llaves a probar)
    var kb = !net && /^[0-9a-f]{64}$/.test(p.kb || '') ? p.kb : '';
    if (p.kb && net) console.warn('[FENIX] Un fragmento de ' + o + ' por internet trae «la parte en persona»: no cuenta (solo vale de cerca)');
    pcs[key] = { idx: p.idx, share: p.share, blob: p.blob || null, ep: p.ep, n: p.n, t: p.t, g: grupo, by: from, sk: sk, q: quien, fa: p.fa || null, r: p.r || 1, net: net, kb: !!kb, idOk: idOk, at: r._at, f: (pcs[key] && pcs[key].f) || 0, gf: (pcs[key] && pcs[key].gf) || 0, pf: (pcs[key] && pcs[key].pf) || 0 };
    if (kb) {
      // S7b · P-25: desde ahora cada guardián tiene su kb (fxKbGuardian, atada a su trozo); un guardián con copia de antes, la común
      var kbG = await fxKbGuardian(kb, o, p.idx, p.share);
      if (kbG) this._recKb(r, o, kbG);
      this._recKb(r, o, kb);
    }
    if (!net && p.kw && /^[0-9a-f]{64}$/.test(p.kw.v || '') && p.kw.i >= 1 && p.kw.i <= 255 && p.kw.ep >= 1) {
      var mw = r.kws[o] = r.kws[o] || {}, kk = p.kw.ep + '|' + p.kw.i; // S #6: partes de W de cerca (índice y época: la prueba exige tw distintas de la vigente)
      if (Object.keys(mw).length < 40 || kk in mw) mw[kk] = p.kw.v;
    }
    // R-10: la sal del PIN (pz) y la lista de guardianes (gs) van ATADAS a su pieza (antes eran globales por cuenta: la última pisaba, y
    // una sal ajena gastaba intentos de PIN y la llamada OPRF del guardián; gs sin tope mandaba 'fq' a extraños). _recPzGs elige.
    var c0 = pcs[key];
    c0.pz = (p.pz && /^[0-9a-f]{32}$/.test(p.pz.s || '') && p.pz.i > 0) ? { s: p.pz.s, i: Number(p.pz.i), op: /^[0-9a-f]{16}$/.test(p.pz.op || '') ? p.pz.op : undefined } : null;
    c0.gs = Array.isArray(p.gs) ? p.gs.slice(0, 20).map(_nid).filter(_isNx) : [];
    this._recPzGs(r, o);
    var got = _recGrupos(pcs)[grupo].nums;
    console.log('[FENIX] Recibido el fragmento ' + p.idx + ' de la cuenta ' + o + ' (' + got + ' de ' + p.t + (net ? ', por internet' : '') + (kb ? ', con la parte en persona' : '') + ')');
    this._pgLlego(r, by, sk, p.pgc); this._fmLlego(r, by, sk, net); if (!net) { this._pgPimientas(r, o, p.pgp); if (p.fmp) { r.fmHubo = 1; this._pgPimientas(r, o, p.fmp); } }
    this._recoveryEvent('progress');
    this._askNetPending();
    if (got >= p.t) await this._tryRestore(o);
  },
  // R-10 (cond. 1 y 3): ¿entra un candidato NUEVO? Lo de cerca siempre (si no cabe, sale el más nuevo por red de una clave nunca vista de
  // cerca); por red, solo dentro del tope por minuto y de vivos, salvo claves ya vistas de cerca. Lo descartado deja _omitido(motivo).
  _recTope(r, o, pcs, net, quien, idx) {
    var ks = Object.keys(pcs), deCerca = {};
    ks.forEach(function(k) { if (!pcs[k].net) deCerca[pcs[k].q] = 1; });
    if (!net) {
      if (ks.length >= REC_VIVOS) {
        var sale = null;
        ks.forEach(function(k) { var c = pcs[k]; if (c.net && !deCerca[c.q] && (!sale || (c.at || 0) > (pcs[sale].at || 0))) sale = k; });
        if (sale) { delete pcs[sale]; this._recOmitido(o, idx, 'tope de candidatos lleno: sale el más nuevo por internet para el de cerca', 'fx_tope_vivos'); }
      }
      return true;
    }
    if (deCerca[quien]) return true;
    var now = Date.now(), rt = r.rate[o], rq = (r.rateQ = r.rateQ || {})[quien];
    // APROBADO 10:50 (menor 1): la cuota de la cuenta se GUARDA solo al aceptar (un rechazo no deja una entrada huérfana en r.rate)
    if (!rt || now - rt.t0 >= 60000) rt = { t0: now, n: 0 };
    if (!rq || now - rq.t0 >= 60000) {
      // CAMBIOS 09:03 (c): r.rateQ no crece con las claves que elige el atacante: se podan las de minuto vencido y, si aún pasa del tope, la más vieja
      Object.keys(r.rateQ).forEach(function(q) { if (now - r.rateQ[q].t0 >= 60000) delete r.rateQ[q]; });
      var qs = Object.keys(r.rateQ);
      if (qs.length >= REC_RATEQ_MAX) { qs.sort(function(a, b) { return r.rateQ[a].t0 - r.rateQ[b].t0; }); delete r.rateQ[qs[0]]; }
      rq = r.rateQ[quien] = { t0: now, n: 0 };
    }
    if (rq.n >= REC_POR_CLAVE_MIN) { this._recOmitido(o, idx, 'más de ' + REC_POR_CLAVE_MIN + ' fragmentos de la misma clave en un minuto', 'fx_tope_clave'); return false; }
    if (rt.n >= REC_NET_MIN) { this._recOmitido(o, idx, 'más de ' + REC_NET_MIN + ' fragmentos por internet en un minuto', 'fx_tope_min'); return false; }
    rq.n++; rt.n++; r.rate[o] = rt;
    Object.keys(r.rate).forEach(function(k) { if (k !== o && !r.pieces[k]) delete r.rate[k]; });
    if (ks.length >= REC_VIVOS) {
      // CAMBIOS 08:53 (1): con el tope lleno el que llega por red NO se tira (un guardián lejano real quedaría fuera para siempre): sale el
      // candidato por red de clave nunca vista de cerca con más combinaciones fallidas (empate: el más nuevo, el de la ráfaga)
      // CAMBIOS 09:03 (a): f lo sube el atacante (sus trozos falsos hacen fallar las combinaciones con la pieza real): solo sale un candidato
      // cuyo (grupo, número) tiene otro candidato (y con ancla, el de pz ajena: ver w1)
      // validador w1 (12:35): NO se protege por lo que el atacante fabrica gratis (nº de claves que citan una pz): con ancla en persona sale primero
      // el candidato por red de pz ajena al ancla y los de su pz nunca salen por red; sin ancla, sale el más nuevo de un (g, idx) repetido
      var sal = recElegirSalida(pcs, deCerca, this._recAnclas(o));
      if (!sal) { this._recOmitido(o, idx, 'ya hay ' + REC_VIVOS + ' candidatos', 'fx_tope_vivos'); return false; }
      delete pcs[sal]; this._recOmitido(o, idx, 'tope de candidatos lleno: sale el más nuevo por internet', 'fx_tope_vivos');
    }
    return true;
  },
  // CAMBIOS 08:53 (2): con el tope de cuentas lleno, una pieza de cerca saca la cuenta (la más nueva) que solo tiene candidatos por red
  _recSaleDueno(r, net) {
    if (net) return false;
    var sale = null, at = -1;
    Object.keys(r.pieces).forEach(function(o) { var pcs = r.pieces[o] || {}, ks = Object.keys(pcs), m = 0;
      if (ks.some(function(k) { return !pcs[k].net; })) return;
      ks.forEach(function(k) { m = Math.max(m, pcs[k].at || 0); }); if (m > at) { at = m; sale = o; } });
    if (!sale) return false;
    delete r.pieces[sale]; delete r.rate[sale]; delete r.gs[sale]; delete r.pz[sale];
    return true;
  },
  // CAMBIOS 09:03 (d): solo piezas en persona CON sal (pz): la misma ancla para la sal y para la OPRF (antes una kb nueva sin pz
  // dejaba la sal a los votos y la OPRF a otro guardián)
  // SEG-M3 (22-12): antes mandaba UNA, la más reciente: una falsa de cerca llegada después gastaba el PIN bueno y las evaluaciones del
  // guardián. Ahora son varias (tope REC_ANCLAS, sobre las que pueden llegar a t) y _tryRestore1 las prueba en el mismo intento. Orden: primero la
  // que menos veces falló, luego la de quien prueba su NEXO ID (la clave que la selló), luego la que llegó antes. Un guardián de los de antes
  // (ID al azar) no lo puede probar: con el tope lleno se le guarda un sitio (_recTopeAnclas). Quien dice ser un guardián que ya lo probó, con otra
  // clave, no cuenta.
  _recAnclas(o) {
    var pcs = (this.recovery && this.recovery.pieces[o]) || {}, probado = {}, vistas = {};
    var l = Object.keys(pcs).map(function(k) { return pcs[k]; }).filter(function(c) { return c.kb && !c.net && c.pz; });
    l.forEach(function(c) { if (c.idOk) probado[_nid(c.by)] = 1; });
    return l.filter(function(c) { return c.idOk || !probado[_nid(c.by)]; })
      .sort(function(a, b) { return ((a.pf || 0) - (b.pf || 0)) || ((b.idOk ? 1 : 0) - (a.idOk ? 1 : 0)) || ((a.at || 0) - (b.at || 0)); })
      .filter(function(c) { var s = _pzSig(c.pz) + (c.pz.op ? '|' + _nid(c.by) : ''); if (vistas[s]) return false; vistas[s] = 1; return true; });
  },
  _recTopeAnclas(l) {
    var top = l.slice(0, REC_ANCLAS), otra = l.slice(REC_ANCLAS).find(function(v) { return !v.a.idOk; });
    if (otra && top.every(function(v) { return v.a.idOk; })) top[REC_ANCLAS - 1] = otra;
    return top;
  },
  _recAncla(o) { return this._recAnclas(o)[0] || null; },
  _recOmitido(o, idx, motivo, clave) {
    console.warn('[FENIX] Fragmento ' + idx + ' de ' + o + ' por internet no entra: ' + motivo); // i18n-ok: registro
    try { if (this.ble && typeof this.ble._omitido === 'function') this.ble._omitido(o, 'fx' + idx, motivo, clave); } catch (e) {}
  },
  // R-10: qué sal (pz) y qué guardianes (gs) valen para la cuenta o. r1 (validador): si hay pieza CON la parte en persona (kb, solo de
  // cerca), su pz manda. Si no (copias de antes de FX_RULE): la que trae alguien de cerca, o la citada por ≥ 2 claves distintas; empate,
  // la más reciente. gs solo de piezas de cerca o con esa misma pz (y con tope); sin pz elegida, solo de cerca.
  _recPzGs(r, o) {
    var pcs = r.pieces[o] || {}, ancla = this._recAncla(o), votos = {};
    if (ancla && !ancla.pz) ancla = null;
    Object.keys(pcs).forEach(function(k) {
      var c = pcs[k]; if (!c.pz) return;
      var sg = _pzSig(c.pz), v = votos[sg] = votos[sg] || { pz: c.pz, q: {}, bt: false, at: 0 };
      v.q[c.q] = 1; if (!c.net) v.bt = true; v.at = Math.max(v.at, c.at || 0);
    });
    var pz = ancla ? ancla.pz : null;
    if (!pz) {
      var best = null;
      Object.keys(votos).forEach(function(sg) {
        var v = votos[sg], n = Object.keys(v.q).length; if (!v.bt && n < 2) return;
        var b = best && votos[best], nb = b && Object.keys(b.q).length;
        if (!b || (v.bt && !b.bt) || (v.bt === b.bt && (n > nb || (n === nb && v.at > b.at)))) best = sg;
      });
      pz = best ? votos[best].pz : null;
    }
    if (pz) r.pz[o] = pz; else delete r.pz[o];
    var sig = _pzSig(pz), gs = {}, ng = 0;
    // P1 S1 e2 (validador 20-12): la lista de un trozo por internet no manda 'fq' a nadie (claves gratis: fuga y amplificación); solo la de cerca
    // SEG-M3: por turnos, uno de cada lista: una falsa no llena el tope y deja fuera a los guardianes de la buena
    var listas = Object.keys(pcs).map(function(k) { return pcs[k]; }).filter(function(c) { return !c.net && c.gs && c.gs.length; }).sort(function(a, b) { return (a.at || 0) - (b.at || 0); });
    for (var j = 0; j < 20 && ng < REC_GS_MAX; j++) listas.forEach(function(c) { var g = c.gs[j]; if (g && !gs[g] && ng < REC_GS_MAX) { gs[g] = 1; ng++; } });
    if (ng) r.gs[o] = gs; else delete r.gs[o];
    return pz;
  },
  // F3f: con el tope de grupos lleno sale el de más pasadas fallidas (empate: el más lejos de completarse; luego el más nuevo); si sus
  // trozos decían ser de guardianes de la lista, se les vuelve a pedir
  _recSaleGrupo(r, o, grupos, by) {
    var pcs = r.pieces[o], sale = null;
    Object.keys(grupos).forEach(function(g) {
      var a = grupos[g], b = sale && grupos[sale];
      if (!b || a.f > b.f || (a.f === b.f && ((a.t - a.nums) > (b.t - b.nums) || ((a.t - a.nums) === (b.t - b.nums) && a.at > b.at)))) sale = g;
    });
    if (!sale) return;
    Object.keys(pcs).forEach(function(k) {
      if (pcs[k].g !== sale) return;
      var gOut = _nid(pcs[k].by); delete pcs[k];
      if (r.gs[o] && r.gs[o][gOut] && r.askedNet[gOut] > 0) r.askedNet[gOut] = 0;
    });
    console.warn('[FENIX] Ya hay ' + REC_MAX_GRUPOS + ' copias distintas (ep, t, n) para ' + o + ': sale ' + sale + ' (' + grupos[sale].f + ' pasadas fallidas) y entra la que trae ' + by);
  },
  // S #6/S-2 (o1′): estado de antes sin W: se crea y los guardianes la reciben en su siguiente depósito; hasta que ≥ tw la tengan, lo de Google no usa kb
  _kwMigrar() {
    var s = this.state;
    if (!s || s.r !== FX_RULE || !s.kb || s.kw || !s.n) return;
    var W = _hex(_rand(32));
    s.kw = W; s.kws = kwReparto(W, s.n, s.t).map(function(x) { return x.v; }); s.kwEp = (s.kwEp || 0) + 1;
    Object.keys(s.nodes || {}).forEach(function(g) { s.nodes[g].ep = -1; });
    console.log('[FENIX] Candado de Google: ' + s.n + ' partes de la llave nueva repartidas entre los guardianes');
    try { window.dispatchEvent(new CustomEvent('nexo:copia:cambio', { detail: { fenix: 1 } })); } catch (e) {}
    try { var p = this._saveState(); if (p && p.catch) p.catch(function() {}); } catch (e) {}
  },
  // F3g: kb distintas por cuenta con tope; el valor es cuántas pasadas fallaron con ella (sale la de más; empate: la más nueva)
  _recKb(r, o, kb) {
    var m = r.kbs[o] = r.kbs[o] || {};
    if (!(kb in m)) {
      var ks = Object.keys(m);
      if (ks.length >= REC_MAX_KB) {
        var sale = ks.reduce(function(a, b) { return (m[b] || 0) >= (m[a] || 0) ? b : a; });
        delete m[sale];
        console.warn('[FENIX] Ya hay ' + REC_MAX_KB + ' «partes en persona» distintas para ' + o + ': sale la de más fallos');
      }
      m[kb] = 0;
    }
  },

  // 03-12: se prueban combinaciones de t trozos (de la copia más nueva primero) hasta que una descifra (AES-GCM comprueba trozos y
  // copia), con un tope. Fase 3: cada combinación con cada llave posible (⊕ K_bt recibida, ⊕ K_pin; y la regla vieja sin K_bt).
  // 07-12: de UNO en uno (un trozo que llega mientras se prueba un PIN, o dos toques en «Aceptar», no prueban dos a la vez: la espera
  // por PIN equivocado cuenta cada intento) y nada si ya se recuperó
  _tryRestore(o) {
    var self = this, run = function() { var r = self.recovery; return (r && !r.done) ? self._tryRestore1(o) : null; };
    self._trq = (self._trq || Promise.resolve()).then(run, run);
    return self._trq;
  },
  async _tryRestore1(o) {
    var r = this.recovery, pieces = r.pieces[o] || {}, sc = new ShardCrypto();
    // F3f: cada grupo (ep, t, n) con sus trozos; primero el de menos pasadas fallidas y, a igualdad, la copia más nueva
    var grupos = _recGrupos(pieces), orden = Object.keys(grupos).map(function(g) { return grupos[g]; }).filter(function(x) { return x.nums >= x.t; });
    if (!orden.length) return;
    orden.sort(function(a, b) { return (a.f - b.f) || (b.ep - a.ep); });
    var kbm = r.kbs[o] || {}, kbsH = Object.keys(kbm).sort(function(a, b) { return (kbm[a] || 0) - (kbm[b] || 0); });
    // S7b · P-25: cada kb es la de UN guardián (atada a su trozo): se prueba quitándola con cada trozo DE LA COMBINACIÓN (y tal cual:
    // copias de antes). Antes del merge con S2 se derivaba con TODOS los trozos recibidos: 40 extraños = ~80 kb por combinación (F3g_40 > 5 s)
    var kcache = {};
    var kbs = kbsH.map(_unhex), pz = this._recPzGs(r, o), pzS = '', kp = null, a2 = null, opEv = null;
    // SEG-M3: cada sal traída en persona (o, sin ninguna, la elegida por _recPzGs), con los grupos que llegan a t con ella
    var todos = orden, vias = this._recAnclas(o).map(function(a) { return { pz: a.pz, a: a }; });
    if (!vias.length) vias = [{ pz: pz, a: null }];
    vias = vias.filter(function(v) {
      // R-10: solo los grupos que llegan a t con piezas de ESA sal (o sin sal); si ninguno, se espera sin gastar PIN ni OPRF
      var sg = _pzSig(v.pz);
      v.orden = !sg ? todos : todos.filter(function(x) { var n = {}; x.pcs.forEach(function(p) { if (!(p.pz && _pzSig(p.pz) !== sg)) n[p.idx] = 1; }); return Object.keys(n).length >= x.t; });
      return v.orden.length > 0;
    });
    var antes = vias; if (vias.length > REC_ANCLAS) vias = this._recTopeAnclas(vias);
    // SEG-M3b: ¿alguien trajo de cerca OTRA sal que aún no llega a t? Entonces un fallo no dice que el PIN sea malo (la buena puede ser esa)
    var aMedias = this._recAnclas(o).some(function(a) { var s = _pzSig(a.pz); return !antes.some(function(v) { return _pzSig(v.pz) === s; }); });
    if (!vias.length) { console.log('[FENIX] Aún faltan fragmentos con la sal del PIN buena'); return; } // i18n-ok: registro
    var v2 = orden.some(function(x) { return x.pcs.some(function(p) { return p.r >= 2; }); });
    if (!kbs.length) { console.log('[FENIX] Hay fragmentos suficientes pero falta la confirmación EN PERSONA (Bluetooth): sin ella la cuenta no se abre' + (v2 ? '' : ' (copia de la regla vieja: desde la 3247 tampoco sin ella)')); this._recoveryEvent('need_bt'); return; } // 3247 (D)
    pz = vias[0].pz;
    if (pz) {
      if (await this._pinEsperando()) return;
      if (!r.pin) { console.log('[FENIX] Esta cuenta pide además su PIN de Fénix'); this._recoveryEvent('need_pin'); return; }
    }
    var open = async function(K, blobs, gr) {
      var key = await _subtle().importKey('raw', K, 'AES-GCM', false, ['decrypt']);
      for (var i = 0; i < blobs.length; i++) {
        try {
          var raw = _unb64(blobs[i]);
          var pt = await _subtle().decrypt({ name: 'AES-GCM', iv: raw.subarray(0, 12), additionalData: _aad(o, gr.ep) }, key, raw.subarray(12));
          var acc = JSON.parse(new TextDecoder().decode(new Uint8Array(pt)));
          // F3f: la cuenta abierta dice el mismo reparto que su grupo
          if (acc && _nid(acc.nexoId) === o && acc.n === gr.n && acc.t === gr.t) return { acc: acc, ep: gr.ep };
        } catch (e) {}
      }
      return null;
    };
    var tries = 0, MAX_TRIES = 300, got = null, pts = null, K = null, cand = null, list = null, pick = null, sinCopia = 0, pinTxt = r.pin, opMal = null, sinResp = null, probadas = 0, hasta = 0, nOrden = 0;
    for (var vi = 0; vi < vias.length && !got; vi++) {
    var via = vias[vi]; pz = via.pz; pzS = _pzSig(pz); orden = via.orden; kp = a2 = opEv = null; tries = 0;
    if (pz) {
      kp = await fxPinKey(pinTxt, pz.s, pz.i, { oprf: !!pz.op }); // Argon2id si pz.i es su perfil; PBKDF2 (copias de antes del 07-12) si no
      if (!kp) { opMal = opMal || { err: 'pin_bad' }; continue; }
      a2 = kp;
      if (pz.op) {
        // Seguridad 07-12: el PIN pasa por el Keystore del guardián, que cuenta el intento (fenix_oprf.js)
        opEv = await this._opRecuperar(o, a2, via.a);
        if (this.recovery !== r || r.done) return;
        if (!opEv.kp) { console.warn('[FENIX] PIN con el guardián: no evaluó (' + opEv.err + ')'); if (!opMal || opMal.err === 'pin_bad') opMal = opEv; if (via.a && via.a.idOk && opEv.err !== 'bloq') sinResp = opEv; continue; }
        kp = opEv.kp; hasta = Math.max(hasta, opEv.until || 0);
      }
      probadas++;
    }
    nOrden += orden.length;
    for (var gi = 0; gi < orden.length && !got && tries < MAX_TRIES; gi++) {
      var gr = orden[gi], t = gr.t;
      // S2 (validador 17:50): primero lo que menos combinaciones fallidas lleva (lo recién llegado se prueba dentro del tope de 300)
      // R-10: con una sal elegida, la pieza que trae OTRA sal no entra en la combinación (ni gasta el PIN ni la OPRF del guardián)
      list = gr.pcs.filter(function(p) { return !(pzS && p.pz && _pzSig(p.pz) !== pzS); }).sort(function(a, b) { return ((a.f || 0) - (b.f || 0)) || (a.idx - b.idx) || ((a.at || 0) - (b.at || 0)); });
      // F3g: solo las copias de ESTE grupo y con tope: primero la que trajo alguien de cerca, luego la de menos fallos
      var seen = {}, blobs = list.slice().sort(function(a, b) { return ((a.net ? 1 : 0) - (b.net ? 1 : 0)) || ((a.f || 0) - (b.f || 0)) || ((a.at || 0) - (b.at || 0)); })
        .filter(function(p) { if (!p.blob || seen[p.blob]) return false; seen[p.blob] = 1; return true; }).slice(0, REC_MAX_BLOBS).map(function(p) { return p.blob; });
      if (!blobs.length) { sinCopia++; continue; }
      var idxs = list.map(function(p) { return p.idx; });
      pick = _nextComboIdx(null, idxs, t); // S2: sin dos candidatos del mismo número en la misma combinación
      while (pick && tries < MAX_TRIES && !got) {
        tries++;
        pts = pick.map(function(k) { return { x: list[k].idx, y: _unhex(list[k].share) }; });
        var kbsC = kbs.slice(), hexC = kbsH.slice();
        for (var q = 0; q < kbsH.length; q++) for (var w = 0; w < pick.length; w++) {
          var ck = kbsH[q] + '|' + list[pick[w]].idx + '|' + list[pick[w]].share;
          if (!(ck in kcache)) kcache[ck] = await fxKbGuardian(kbsH[q], o, list[pick[w]].idx, list[pick[w]].share);
          var kq = kcache[ck]; if (kq && hexC.indexOf(kq) < 0) { hexC.push(kq); kbsC.push(_unhex(kq)); }
        }
        var cs = fxKeyCandidates(sc.interpAt(pts, 0), kbsC, kp);
        for (var c = 0; c < cs.length && !got; c++) { got = await open(cs[c].k, blobs, gr); if (got) { K = cs[c].k; cand = cs[c]; } }
        if (got) break;
        pick.forEach(function(k) { list[k].f = (list[k].f || 0) + 1; }); // combinación fallida: cuenta para cada candidato que la formó
        pick = _nextComboIdx(pick, idxs, t); // siguiente combinación válida (orden lexicográfico)
      }
      if (!got) gr.pcs.forEach(function(p) { p.gf = (p.gf || 0) + 1; }); // pasada fallida del grupo (para el tope de grupos)
    }
    if (!got && via.a) via.a.pf = (via.a.pf || 0) + 1; // la próxima vez, primero las que menos han fallado
    }
    pz = got ? pz : vias[0].pz;
    if (!got && pz && !probadas) { // ninguna sal se pudo probar: no gasta el intento de aquí
      r.pin = null; opMal = opMal || {};
      this._recoveryEvent(opMal.err === 'pin_bad' ? 'pin_bad' : opMal.err === 'bloq' ? 'pin_blocked' : opMal.err === 'espera' ? 'pin_locked' : 'need_bt', opMal.until ? { until: opMal.until } : null);
      return;
    }
    // SEG-M3: el guardián de una pieza buena no contestó (o pide esperar): no se sabe si el PIN era malo → no cuenta. Con tope guardado en el
    // disco (REC_SIN_RESP hasta que uno abra), para que nadie evite así la espera por PIN equivocado
    if (!got && pz && (sinResp || aMedias) && (await this._pinGratis())) {
      r.pin = null; sinResp = sinResp || {};
      this._recoveryEvent(sinResp.err === 'espera' ? 'pin_locked' : 'need_bt', sinResp.until ? { until: sinResp.until } : null);
      return;
    }
    if (!got && sinCopia === nOrden) { console.log('[FENIX] Aún no tengo la copia cifrada (la trae un contacto en persona)'); return; }
    if (!got) {
      kbsH.forEach(function(h) { if (h in kbm) kbm[h] = (kbm[h] || 0) + 1; }); // (solo las guardadas: las derivadas por guardián no se agregan fuera del tope)
      if (pz) {
        r.pin = null;
        var until = Math.max(await this._pinFallo(), hasta); // (con el guardián manda la espera más larga)
        console.warn('[FENIX] La cuenta no se abre: PIN equivocado (o faltan fragmentos); el siguiente intento, en ' + Math.round((until - Date.now()) / 60000) + ' min');
        this._recoveryEvent('pin_bad', { until: until });
        return;
      }
      console.warn('[FENIX] Con estos fragmentos la cuenta no se descifra (' + tries + ' combinaciones en ' + orden.length + ' copia(s)); espero más');
      return;
    }
    if (tries > 1) console.warn('[FENIX] Recuperada con otra combinación de fragmentos (' + tries + ' intentos): alguno venía dañado o era de una copia anterior');
    if (pz) await this._pinBien();
    if (opEv) this._opExito(o, K, opEv); // el guardián pone sus intentos a cero
    this._recFin(r);
    // Todos los trozos del mismo polinomio (para seguir cuidando la cuenta)
    var shares = [];
    for (var x = 1; x <= got.acc.n; x++) shares.push(_hex(sc.interpAt(pts, x)));
    var pzN = pz ? { s: pz.s, i: pz.i, kp: _hex(a2 || kp) } : null; // (kp = Argon2id del PIN; lo del guardián se vuelve a dar de alta)
    if (pzN && fxPinA2(pz.i)) { pzN.kdf = 'argon2id'; pzN.v = 2; }
    // (S2: a _restore no van los candidatos que perdieron frente al de su número que sí reconstruyó)
    var usados = pick.map(function(k) { return list[k]; }), numUsado = {};
    usados.forEach(function(p) { numUsado[p.idx] = p; });
    var quedan = list.filter(function(p) { return !numUsado[p.idx] || numUsado[p.idx] === p; });
    await this._restore(got.acc, K, shares, got.ep, quedan, { kb: cand.kb ? _hex(cand.kb) : null, pz: pzN });
  },

  // ---------- 07-12: espera tras PIN equivocados (sobrevive a reiniciar la app) ----------
  async _pinCandado() {
    if (!this._pl) {
      var x = await fxLeerJson(PINLOCK_FILE), v = x.v && typeof x.v === 'object' ? x.v : { n: 0, until: 0 };
      if (x.st === 'fallo') return v; // (no se pudo leer: se vuelve a leer la próxima vez)
      this._pl = v;
    }
    return this._pl;
  },
  // true (y avisa con la hora) si todavía toca esperar
  async _pinEsperando() {
    var lk = await this._pinCandado(), falta = fxPinFalta(lk, Date.now());
    if (!(falta > 0)) return false;
    if (this.recovery) this.recovery.pin = null;
    console.log('[FENIX] PIN de Fénix: espera ' + Math.ceil(falta / 60000) + ' min antes de probar otro');
    this._recoveryEvent('pin_locked', { until: Date.now() + falta });
    this._pinLuego(Date.now() + falta);
    return true;
  },
  async _pinFallo() {
    var lk = await this._pinCandado(), now = Math.max(Date.now(), Number(lk.seen) || 0);
    lk.n = (Number(lk.n) || 0) + 1; lk.seen = now; lk.until = now + fxPinEspera(lk.n);
    this._pl = lk;
    await fxGuardarJson(PINLOCK_FILE, lk, String(lk.n));
    this._pinLuego(lk.until);
    return lk.until - now + Date.now();
  },
  async _pinGratis() {
    var lk = await this._pinCandado();
    if ((Number(lk.g) || 0) >= REC_SIN_RESP) return false;
    lk.g = (Number(lk.g) || 0) + 1; this._pl = lk;
    await fxGuardarJson(PINLOCK_FILE, lk, String(lk.n || 0));
    return true;
  },
  async _pinBien() {
    var lk = await this._pinCandado();
    if (!lk.n && !lk.until && !lk.g) return;
    this._pl = { n: 0, until: 0, seen: Math.max(Date.now(), Number(lk.seen) || 0) };
    await fxGuardarJson(PINLOCK_FILE, this._pl, '0');
  },
  // Al terminar la espera se vuelve a pedir el PIN (si la recuperación sigue)
  _pinLuego(until) {
    var self = this, ms = until - Date.now();
    clearTimeout(this._plT);
    if (ms > 0 && ms < 0x7fffffff) this._plT = setTimeout(function() { if (self.recovery && !self.recovery.done && self._recBest()) self._recoveryEvent('need_pin'); }, ms + 1000);
  },

  async _restore(acc, K, shares, ep, pieces, keys) {
    var now = Date.now();
    keys = keys || {};
    console.log('[FENIX] Cuenta ' + acc.nexoId + ' recuperada (' + acc.contacts.length + ' contactos): escribiendo y reiniciando');
    var keepNew = this.ent ? await this.ent.onRestore(acc, pieces, this.recovery) : false; // 3148: principio A (llave nueva)
    // 3149 (revisión): una copia hecha con Fénix Entorno no trae llaves privadas: sin él, el teléfono nuevo se queda con las suyas
    if (!keepNew && acc.feOnly) console.warn('[FENIX] La copia no trae llaves privadas (Fénix Entorno): me quedo con mi llave nueva');
    // 06-12: NEXO ID y llaves con el mismo código que la copia del teléfono (cuenta_datos.js; el NEXO ID en MAYÚSCULAS, como lo lee
    // ble_helpers). Antes el NEXO ID iba al archivo antes de onRestore; el orden no importa: nada lo lee hasta reiniciar.
    await cuentaEscribirLlaves(acc, _save, { sinLlaves: keepNew || acc.feOnly });
    var contacts = cuentaContactosRecuperados(acc, now, { sinLlaves: keepNew || acc.feOnly });
    if (typeof window.vaultNoteRemoveWhy === 'function') window.vaultNoteRemoveWhy('cuenta recuperada con Fénix (lista de la copia)');
    if (typeof window.vaultSaveContacts === 'function') window.vaultSaveContacts(contacts);
    var nodes = {};
    Object.keys(acc.nodes || {}).forEach(function(nx) { nodes[nx] = { idx: acc.nodes[nx], assignedAt: now, ep: ep, lastPing: 0, lastProof: 0 }; });
    pieces.forEach(function(p) { if (nodes[p.by]) nodes[p.by].lastProof = now; });
    // Fase 3: con K_bt se sigue con la regla nueva; recuperada con trozos de la regla vieja, la próxima vuelta del dueño la migra
    this.state = { v: 1, k: _hex(K), n: acc.n, t: acc.t, shares: shares, ep: ep, nodes: nodes, startedAt: now, restoredAt: now };
    if (keys.kb) { this.state.r = 2; this.state.kb = keys.kb; this.state.pin = !!keys.pz; }
    if (Array.isArray(acc.ks)) this.state.oldKs = acc.ks.filter(function(k) { return /^[0-9a-f]{64}$/.test(k || ''); }).slice(0, 8);
    // S7b · P-18: los segmentos que devuelvan los guardianes pueden venir con la llave anterior: se re-cifran (_segRecifrar) y, mientras
    // dura la marca de recuperada, ninguna llave anterior se suelta
    if (this.state.oldKs && this.state.oldKs.length) { this.state.segPend = true; this.state.oldAt = now; }
    if (this.roto) { delete this.roto.state; delete this.roto.pz; } // 07-12: la cuenta recuperada sustituye a lo que no se podía leer
    this._pgHeredar(this.state, this.recovery); if (keys.pz) { this.pz = keys.pz; await this._savePin(); }
    await this._saveState();
    // Fase 3 punto 5: la cuenta se usa YA; durante 24 h (3+ trozos) o 48 h (1–2) los contactos ven el aviso con «No fue él»
    if (this.aviso) await this.aviso.onRestored(acc, now, fxAvisoMs(acc.n), keepNew || acc.feOnly ? e2eMyPublicKey() : null);
    try { window.dispatchEvent(new CustomEvent('nexo:fenix:restored', { detail: { nexoId: acc.nexoId, contacts: contacts.length } })); } catch (e) {}
  },
};
