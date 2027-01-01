/**
 * group_sobre.js (06-12, docs/PRESENCIA_RELES.md condición 7, aprobado por el dueño 06-12) — UN SOBRE POR MENSAJE DE GRUPO por internet.
 * PORQUÉ: un mensaje de grupo era un sobre por miembro (sendText): con 26 miembros, 25 sobres a los relés por mensaje, y los relés nos
 * frenaban («too many gift wraps», diag. S24 3229). Se mezcla en Groups.prototype (groups.js).
 * Cómo:
 *  - LLAVE DE REMITENTE: cada miembro tiene la suya por grupo (32 bytes; como las «sender keys»), atada a la lista de miembros: si la lista
 *    cambia, llave nueva (quien sale o es expulsado no lee lo siguiente). Viaja en mis sobres por miembro de siempre (gk, cifrados de
 *    extremo a extremo por la pareja) junto con gv = 1 («mi build sabe de sobres de grupo»).
 *  - Un miembro queda CUBIERTO por el sobre del grupo si su build sabe (gv), ya tiene mi llave de ahora (le llegó —✓✓— un sobre mío que
 *    la llevaba), sé dónde lee y su app está a la vista (con la app cerrada lo escucha su parte nativa, que solo conoce los sobres de a
 *    uno: a él, el de siempre). Con 2 o más cubiertos sale UN sobre (net_grp.js publishGroup) y la copia por miembro de cada cubierto no
 *    sube otro sobre por internet (net.send lo ve cubierto); por Bluetooth, Wi-Fi o cualquier otro camino sale igual que siempre.
 *  - ETIQUETA SECRETA (06-12, seguridad, aprobado por el dueño): el sobre va en los relés con una etiqueta que sale de la llave de
 *    remitente de quien lo manda + el id del grupo + el día (net_grp._grpTag): solo la calculan los miembros que tienen esa llave (no
 *    quien solo conozca el id del grupo), rota cada día y cambia con la lista de miembros. Cada miembro escucha la de cada otro miembro.
 *  - Builds viejas (sin gv): el sobre por miembro de siempre, solo a ellas (condición 9).
 *  - Lo que va dentro: el sobre de chat que recibiría cada miembro (sin su id ni su destino, que pone quien lo abre: id del mensaje + «_» +
 *    8 letras suyas, como siempre), FIRMADO por quien lo manda (su clave de identidad: otro miembro, que también tiene la llave, no puede
 *    hacerse pasar por él). Quien lo abre lo mete por el mismo camino que un mensaje suyo por internet (sus ✓✓ salen como siempre).
 *  - Las ✓✓ de grupo NO cambian (una por miembro): juntarlas queda pendiente de diseño (docs/PRESENCIA_RELES.md).
 */
import { p256 } from '@noble/curves/nist.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { e2eSign } from '../vault/e2e_crypto.js'; import { hayNet } from '../net/net_oida.js';

var NX_RE = /^nx[0-9a-z]{8}$/;
var K_RE = /^[A-Za-z0-9+/]{43}=$/;
var AAD = 'NEXO-GRP|';
var SIG_TAG = 'nexo-gsobre-1|';
var KEY_AGAIN_MS = 3600000; // mi llave vuelve a viajar al menos una vez por hora aunque todos la tengan
var PREV_MS = 6 * 3600000; // S13 P-7: una llave de remitente ANTERIOR solo abre sobres mandados antes de su rotación (o hasta 6 h después)
var FUT_MS = 300000; // un ts firmado o de rotación no puede venir del futuro (> 5 min): el reloj del remitente no estira ventanas
var KEYS_PER_MEMBER = 2; // llaves de remitente que se guardan de cada miembro (la de ahora y la anterior: sobres en camino)
function _nid(x) { return (x || '').toString().toLowerCase().trim(); }
function _b64(u8) { var s = ''; for (var i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]); return btoa(s); }
function _unb64(b) { var s = atob(b), u = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
function _utf8(s) { return new TextEncoder().encode(s); }
function _kid(raw) { return bytesToHex(sha256(raw)).slice(0, 10); }
function _rnd(n) { var a = new Uint8Array(n); crypto.getRandomValues(a); return a; }

export var groupSobreMethods = {
  // ¿Mi build manda y lee sobres de grupo? (window.NEXO_NO_GRPSOBRE: solo para las pruebas, simula una build vieja)
  _sobreOn() { return !(typeof window !== 'undefined' && window.NEXO_NO_GRPSOBRE); },
  _memList(g) { return (g.s && Array.isArray(g.s.m) ? g.s.m : (g.members || [])).map(_nid).filter(function(x) { return NX_RE.test(x); }); },
  _memHash(g) { return bytesToHex(sha256(_utf8(this._memList(g).slice().sort().join(',')))).slice(0, 16); },
  // Mi llave de remitente de este grupo (nueva si no hay o si cambió la lista de miembros)
  _skMine(g) {
    var mh = this._memHash(g);
    if (!g.sk || g.sk.mh !== mh || !K_RE.test(g.sk.k || '')) {
      var raw = _rnd(32);
      g.sk = { k: _b64(raw), i: _kid(raw), mh: mh, ep: ((g.sk && g.sk.ep) || 0) + 1, ts: Date.now() }; // S13 P-7: época y momento de la rotación
      g.skOk = {}; // nadie tiene aún la nueva
      console.log('[GROUP] Llave de remitente nueva para ' + g.id + ' (' + (mh ? 'lista de ' + this._memList(g).length : '') + ')'); // i18n-ok: registro
    }
    return g.sk;
  },
  // Lo de sobres que va en mis sobres por miembro (no en la pregunta q): gv siempre; la llave (gk) solo mientras alguno de `to` no la
  // tenga confirmada (el sobre por Bluetooth o Jump no carga 60 letras de más en cada mensaje) y, aunque la tengan, una vez por hora (quien
  // reinstaló o perdió sus datos la vuelve a tener; mientras, le llega por el calendario). Devuelve el id de la llave si va.
  _sobreFields(g, envO, to) {
    if (!this._sobreOn() || envO.q) return '';
    var sk = this._skMine(g), ok = g.skOk || {}, now = Date.now(), mem = this._memList(g);
    envO.gv = 1;
    // 06-12 (seguridad, prueba gruposobre G6): el aviso de «expulsado» (o lo que vaya a quien ya no está en la lista) NO lleva mi llave
    // nueva: antes se la daba al que salía (la llave cambia con la lista justo en ese mensaje) y podía calcular la etiqueta y leer lo
    // siguiente. A los que siguen les llega en el siguiente mensaje.
    if (to && to.some(function(nx) { return mem.indexOf(_nid(nx)) < 0; })) return '';
    if (to && to.length && to.every(function(nx) { return ok[nx] === sk.i; }) && now - (sk.at || 0) < KEY_AGAIN_MS) return '';
    envO.gk = sk.k; sk.at = now; envO.ge = sk.ep || 1; envO.gr = sk.ts || now;
    return sk.i;
  },
  // Lo de sobres que llega en un sobre por miembro de `nx` (ya comprobado que es miembro)
  _sobreRx(g, nx, env) {
    if (!g || !env || !NX_RE.test(nx)) return;
    var ch = false;
    if (env.gv === 1) { g.gv = g.gv || {}; if (!g.gv[nx]) { g.gv[nx] = 1; ch = true; } }
    if (typeof env.gk === 'string' && K_RE.test(env.gk)) {
      g.rk = g.rk || {};
      var l = Array.isArray(g.rk[nx]) ? g.rk[nx] : [];
      var m0 = g.rkm && g.rkm[nx], ge0 = Number(env.ge), gr0 = Number(env.gr);
      // validador g2: época monótona por remitente; una llave con época MENOR y rotación más vieja que la que tengo no se reinstala (reinstalar la app
      // del remitente reinicia su época, pero su rotación es más nueva y entra)
      if (l.length && l[0] !== env.gk && m0 && ge0 >= 1 && ge0 < (m0.ep || 0) && !(gr0 > (m0.rot || 0))) return ch;
      if (!l.length || l[0] !== env.gk) {
        // S13 P-7: época y momento (del REMITENTE) en que rotó; la anterior se decide por esto (_prevOk), no por mi reloj
        g.rkm = g.rkm || {}; var pm = g.rkm[nx] || {}, gr = Number(env.gr), ge = Number(env.ge);
        g.rkm[nx] = { ep: ge >= 1 && ge < 1e9 ? ge : (pm.ep || 0) + 1, rot: gr > 0 && gr < Date.now() + FUT_MS ? gr : Date.now(), at: Date.now() };
      }
      if (!l.length || l[0] !== env.gk) { g.rk[nx] = [env.gk].concat(l.filter(function(k) { return k !== env.gk; })).slice(0, KEYS_PER_MEMBER); ch = true; }
      // 06-12: la etiqueta de sus sobres sale de su llave (net_grp._grpTag): con una llave nueva suya (o la primera: acabo de entrar),
      // que internet escuche ya la etiqueta nueva (si no, hasta el siguiente latido). Como mucho una vez cada 3 s (la que llegue en
      // medio sale al cumplirse los 3 s: no se pierde ninguna)
      if (!l.length || l[0] !== env.gk) this._sobreTick();
    }
    return ch;
  },
  _sobreTick() {
    var self = this, net = this.ble && this.ble.net, now = Date.now();
    if (!net || typeof net.tick !== 'function' || this._sobreTickT) return;
    var wait = Math.max(0, 3000 - (now - (this._sobreTickAt || 0)));
    this._sobreTickT = setTimeout(function() { self._sobreTickT = null; self._sobreTickAt = Date.now(); try { net.tick(); } catch (e) {} }, wait);
  },
  // Le llegó (✓✓) a `nx` un sobre mío que llevaba la llave `kid`: ya la tiene
  _sobreKeyOk(g, nx, kid) {
    if (!g || !kid || !g.sk || g.sk.i !== kid) return;
    g.skOk = g.skOk || {};
    if (g.skOk[nx] !== kid) g.skOk[nx] = kid;
  },
  // Los miembros de `to` que cubre un sobre de grupo ahora. F-290: quien está con internet prestado, no: oye un solo relé (net_publish._porPrestado)
  _sobreCubiertos(g, to) {
    var net = this.ble && this.ble.net;
    if (!this._sobreOn() || !net || typeof net.publishGroup !== 'function' || !hayNet(net)) return [];
    var sk = this._skMine(g), ok = g.skOk || {}, gv = g.gv || {};
    return (to || []).filter(function(nx) {
      return gv[nx] && ok[nx] === sk.i && net.peerVisible(nx) && !!net.peerReads(nx) && !(net._porPrestado && net._porPrestado(nx)) && (!net.pairs || net.pairs.has(nx));
    });
  },
  // Manda el sobre del grupo para los cubiertos y le dice a internet qué copias por miembro quedan cubiertas (antes de mandarlas)
  _sobreSend(g, env, msgId, seq, cub, quiet) {
    var self = this, bi = this.ble, net = bi && bi.net, me = this._me();
    if (!net || !cub || cub.length < 2 || typeof bi._chatEnv !== 'function') return false;
    var sk = g.sk;
    var base = bi._chatEnv(env, msgId, seq);
    base.gts = Date.now(); base.gep = sk.ep || 1; // S13 P-7: ts y época DENTRO de lo firmado (e): el receptor decide la llave anterior por ellos
    delete base.msgId; delete base.dn; delete base.sl;
    if (quiet) base.q = 1;
    var e = JSON.stringify(base);
    var pub = (async function() {
      var sig = await e2eSign(_utf8(SIG_TAG + g.id + '|' + me + '|' + msgId + '|' + e));
      if (!sig) throw new Error('sin firma');
      var o = { v: 1, g: g.id, f: me, i: msgId, e: e, sg: _b64(sig) };
      var iv = _rnd(12), key = await crypto.subtle.importKey('raw', _unb64(sk.k), 'AES-GCM', false, ['encrypt']);
      var ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv, additionalData: _utf8(AAD + g.id) }, key, _utf8(JSON.stringify(o))));
      var all = new Uint8Array(12 + ct.length); all.set(iv, 0); all.set(ct, 12);
      return net.publishGroup(g.id, _b64(all), cub, sk.k); // la etiqueta sale de mi llave (secreta): net_grp._grpTag
    })();
    pub.catch(function() {});
    cub.forEach(function(nx) { net.grpCover(nx, msgId + '_' + nx.substring(2), pub); });
    return true;
  },
  // Los grupos cuyos sobres escucho (net_grp: etiquetas)
  sobreGroups() {
    if (!this._sobreOn()) return [];
    var l = this.list || {};
    return Object.keys(l).filter(function(id) { var g = l[id]; return g && !g.left && !g.kicked && !g.inv; });
  },
  // Las llaves de remitente de las que salen las etiquetas que escucho (net_grp._grpTagsCalc): de cada grupo mío y cada miembro de AHORA
  // (quien salió no cuenta), la llave de ahora (hoy y ayer) y la anterior (hoy). Nunca la mía (lo mío no vuelve a mí).
  sobreListenKeys() {
    var self = this, me = this._me(), out = [];
    this.sobreGroups().forEach(function(gid) {
      var g = self.get(gid), rk = (g && g.rk) || {};
      Object.keys(rk).forEach(function(nx) {
        if (nx === me || !self._isMember(g, nx)) return;
        (Array.isArray(rk[nx]) ? rk[nx] : []).slice(0, KEYS_PER_MEMBER).forEach(function(k, i) { if (K_RE.test(k || '')) out.push({ gid: gid, from: nx, k: k, o: i === 0 ? [0, -1] : [0] }); });
      });
    });
    return out;
  },
  // S13 P-7 (PRUEBA_DESTRUCTIVA_3341): ¿vale abrir con la llave `j` (0 = la actual, 1 = la anterior) de `from`? La anterior solo abre sobres
  // cuyo ts FIRMADO es de antes de que rotara (aunque lleguen horas tarde del buzón, app cerrada) o hasta PREV_MS después; sin ts (build vieja):
  // PREV_MS desde que vi la llave nueva. Sin época guardada (datos de antes): se acepta como hasta ahora.
  _prevOk(g, from, j, env) {
    if (!j) return true;
    var m = g && g.rkm && g.rkm[from]; if (!m) return true;
    var ts = Number(env && env.gts);
    if (ts > Date.now() + FUT_MS) return false;
    if (ts > 0) return ts < (m.rot || 0) + PREV_MS;
    return Date.now() < (m.at || 0) + PREV_MS;
  },
  // Quien ya no es miembro (expulsado/salió) pierde sus llaves de remitente: nada suyo se vuelve a abrir
  _rkPrune(g) {
    var self = this, ch = false;
    Object.keys(g.rk || {}).forEach(function(nx) { if (!self._isMember(g, nx)) { delete g.rk[nx]; if (g.rkm) delete g.rkm[nx]; ch = true; } });
    return ch;
  },
  // Llegó un sobre de grupo (de net_grp): se abre con las llaves de remitente que tengo de sus miembros. hint = de quién es la etiqueta
  // por la que llegó (sale de su llave): solo se prueban las suyas y tiene que ser suyo
  async onSobre(gid, b64, hint, tn) { // tn.rx (F-201): cuándo lo recibió el teléfono
    var g = this.get(gid), me = this._me(), bi = this.ble;
    if (!g || g.left || g.kicked || typeof b64 !== 'string' || !bi || typeof bi._onNetPayload !== 'function') return false;
    var raw; try { raw = _unb64(b64); } catch (e) { return false; }
    if (raw.length < 29) return false;
    if (this._rkPrune(g) && typeof this._save === 'function') this._save();
    var o = null, from = '', usedJ = 0, rk = g.rk || {}, iv = raw.subarray(0, 12), ct = raw.subarray(12);
    var who = Object.keys(rk);
    if (hint) who = who.filter(function(x) { return x === _nid(hint); });
    for (var i = 0; i < who.length && !o; i++) {
      var ks = rk[who[i]] || [];
      for (var j = 0; j < ks.length && !o; j++) {
        try {
          var key = await crypto.subtle.importKey('raw', _unb64(ks[j]), 'AES-GCM', false, ['decrypt']);
          var pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv, additionalData: _utf8(AAD + gid) }, key, ct);
          o = JSON.parse(new TextDecoder().decode(new Uint8Array(pt))); from = who[i]; usedJ = j;
        } catch (e) { o = null; }
      }
    }
    if (!o || typeof o !== 'object') { // no es de nadie cuya llave tenga (o de antes de tenerla): llegará su copia de siempre
      var m = this._sobreSaid || (this._sobreSaid = {}); if (Date.now() - (m[gid] || 0) > 60000) { m[gid] = Date.now(); console.log('[GROUP] Sobre de ' + gid + ' que no abro con las llaves que tengo (' + who.length + ' miembro(s)): llegará su copia de siempre'); } // i18n-ok: registro
      return false;
    }
    if (_nid(o.g) !== gid || _nid(o.f) !== from || from === me || !this._isMember(g, from) || typeof o.e !== 'string' || typeof o.i !== 'string' || !/^gm[0-9a-z]{6,40}$/.test(o.i)) { console.warn('[GROUP] Sobre de grupo descartado: no cuadra quién lo manda'); return false; } // i18n-ok: registro
    var pk = this._keyOf(from);
    var okSig = false;
    try { okSig = !!pk && p256.verify(_unb64(o.sg), _utf8(SIG_TAG + gid + '|' + from + '|' + o.i + '|' + o.e), _unb64(pk), { lowS: false }) === true; } catch (e) { okSig = false; }
    if (!okSig) { console.warn('[GROUP] Sobre de grupo de ' + from + ' con firma ' + (pk ? 'no válida' : 'sin clave para comprobarla') + ': descartado (llegará su copia de siempre)'); if (!pk && typeof this._sobreEspera === 'function') this._sobreEspera(gid, b64, from, tn); return false; } // i18n-ok: registro
    var env; try { env = JSON.parse(o.e); } catch (e) { return false; }
    // datos de antes de P-7 (llave anterior guardada sin época): la ventana de 6 h empieza AHORA (sin rkm, _prevOk la dejaba abierta para siempre)
    if (usedJ && !(g.rkm && g.rkm[from])) { g.rkm = g.rkm || {}; g.rkm[from] = { ep: 0, rot: 0, at: Date.now() }; if (typeof this._save === 'function') this._save(); }
    if (!this._prevOk(g, from, usedJ, env)) { console.warn('[GROUP] Sobre de ' + from + ' con su llave anterior fuera de ventana: descartado (llegará su copia de siempre)'); return false; } // i18n-ok: registro
    if (!env || env.type !== 'chat' || _nid(env.from) !== from || !env.payload || typeof env.payload.text !== 'string') return false;
    var inner; try { inner = JSON.parse(env.payload.text); } catch (e) { inner = null; }
    if (!inner || inner.type !== 'nexo_grp' || _nid(inner.g) !== gid) return false; // por aquí solo mensajes de ESTE grupo
    // Del sobre, solo lo que hace falta; el id y el destino los pone quien lo abre, el contenido es el mensaje del grupo y el autor, quien lo firmó
    env = { v: 1, type: 'chat', from: from, ts: Number.isFinite(env.ts) ? env.ts : Date.now(), seq: Number.isSafeInteger(env.seq) ? env.seq : 0, msgId: o.i + '_' + me.substring(2), dn: me, payload: { text: env.payload.text, senderNexoId: from, senderName: typeof env.payload.senderName === 'string' ? env.payload.senderName.substring(0, 60) : '' } };
    bi._onNetPayload(from, JSON.stringify(env), true, tn);
    return true;
  },
};
