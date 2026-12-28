import { _diasEscucho, _nid, _utf8, _unb64, _day, _scalar, _event, _relayHost, KIND, TTL_MSG, UP_MS, MAX_CONTENT } from './net_link_shared.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { hmac } from '@noble/hashes/hmac.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { schnorr } from '@noble/curves/secp256k1.js';
import { destinosReparto } from '../core/ruta/reparto.js'; import { abreNet } from './net_oida.js';
// Métodos de NetLink: UN SOBRE POR MENSAJE DE GRUPO (docs/PRESENCIA_RELES.md condición 7, aprobado por el dueño 06-12; diag. S24 3229:
// los relés nos frenaron, «too many gift wraps»). Antes un mensaje de grupo era un sobre por miembro (groups.js sendText): 25 sobres por
// mensaje en un grupo de 26. Ahora, a los miembros que pueden leerlo (su build sabe, ya tienen mi llave del grupo y su app está a la
// vista), UN sobre con la etiqueta del grupo, cifrado con mi llave de remitente del grupo (group_sobre.js) y en los relés que ellos leen.
// Aquí solo la parte de los relés: la etiqueta (rota cada día; sale de la llave de remitente de quien manda —ver _grpTag—), escuchar
// esas etiquetas, publicar en los relés que cubren a todos (hasta 2 de los de cada uno) y la COMPUERTA de net.send: la copia por
// miembro de quien quedó cubierto no sube otro sobre (queda «guardado» en el calendario con el sobre del grupo: si su app no confirma, el
// calendario la manda como siempre). Bluetooth, Wi-Fi y demás caminos no pasan por aquí: no se cierra ninguno.
var GRP_BG_MAX = 300; // etiquetas de grupo para la parte nativa (las mismas que caben en una suscripción sin pasarse)
var GRP_COV_MS = 120000; // la cobertura de un mensaje vale para su primer envío por internet en 2 min; después, el sobre por miembro de siempre

export const netGrp = {
  // Etiqueta de los sobres de un REMITENTE en un grupo para un día. 06-12 (seguridad, aprobado por el dueño): antes salía solo del id del
  // grupo, y quien lo conociera (un ex miembro, alguien que vio una invitación) podía vigilar en los relés cuándo y cuánto habla el grupo.
  // Ahora sale de la LLAVE DE REMITENTE de quien manda (k, base64; group_sobre.js): solo la tienen los miembros a los que se la dio por el
  // canal cifrado de siempre, rota cada día y cambia con la lista de miembros (la llave es nueva si la lista cambia: quien sale ya no la
  // calcula). Una etiqueta por remitente: quien recibe sabe además de quién es el sobre sin probar todas las llaves.
  _grpTag(gid, day, k) {
    var raw = null; try { raw = typeof k === 'string' ? _unb64(k) : null; } catch (e) { raw = null; }
    if (!raw || raw.length !== 32) return null;
    var sk = _scalar(hmac(sha256, raw, _utf8('nexo-gtag2|' + _nid(gid) + '|dia|' + day)));
    return { sk: sk, pub: bytesToHex(schnorr.getPublicKey(sk)) };
  },
  // Las etiquetas que escucho: por cada grupo mío y cada miembro cuya llave tengo, la de su llave de ahora (hoy y ayer: sobres de antes
  // de medianoche) y la de la anterior (hoy: sobres en camino al cambiar). { map: tag → gid, keys: [sk] } (suscripción e identificación);
  // this.grpTagFrom: tag → quién lo manda.
  _grpTagsCalc() {
    var map = new Map(), from = new Map(), keys = [], self = this, gs = this.ble && this.ble.groups;
    var ls = (gs && typeof gs.sobreListenKeys === 'function') ? gs.sobreListenKeys() : [];
    ls.forEach(function(x) {
      ((x.o || [0]).indexOf(-1) >= 0 ? _diasEscucho() : [0]).forEach(function(o) { var t = self._grpTag(x.gid, _day(o), x.k); if (!t || map.has(t.pub)) return; map.set(t.pub, x.gid); from.set(t.pub, x.from); keys.push(t.sk); });
    });
    this.grpTags = map; this.grpTagFrom = from;
    return { map: map, keys: keys };
  },
  // 07-12 (pendiente «etiqueta de grupo en el nativo»): las etiquetas de los sobres de grupo que debe escuchar la parte nativa con la app
  // oculta (NetBg.kt). Solo lo PÚBLICO: la etiqueta (la clave pública que va en claro en el sobre, p) → grupo y quién lo manda; nunca la
  // llave de remitente (el nativo no abre el sobre: avisa «mensaje nuevo» en el grupo y lo guarda para la app). PORQUÉ: el sobre del grupo
  // sale a quien tiene la app a la vista; si la oculta justo entonces (o se la cierran sin «me voy»), su copia por miembro queda guardada
  // con el sobre del grupo y el calendario no la vuelve a mandar hasta que abra la app: sin esto, ni aviso. La de su llave de ahora, de
  // ayer, hoy y mañana (la medianoche con la app oculta); la anterior, de hoy. Como mucho GRP_BG_MAX.
  _bgGrpTags() {
    var out = [], self = this, gs = this.ble && this.ble.groups, seen = {};
    var ls = (gs && typeof gs.sobreListenKeys === 'function') ? gs.sobreListenKeys() : [];
    var memo = this._bgGtMemo || (this._bgGtMemo = new Map());
    if (memo.size > 3000) memo.clear();
    ls.forEach(function(x) {
      var os = (x.o || [0]).indexOf(-1) >= 0 ? [0, -1, 1] : [0];
      os.forEach(function(o) {
        if (out.length >= GRP_BG_MAX) return;
        var d = _day(o), mk = x.gid + '|' + d + '|' + x.k, pub = memo.get(mk);
        if (pub === undefined) { var t = self._grpTag(x.gid, d, x.k); pub = t ? t.pub : ''; memo.set(mk, pub); }
        if (!pub || seen[pub]) return;
        seen[pub] = 1; out.push({ p: pub, g: _nid(x.gid), f: _nid(x.from) });
      });
    });
    return out;
  },
  // ¿Su app está a la vista ahora? (su aviso de presencia «a la vista» o un saludo de su APP hace < 150 s, sin un «me voy» después).
  // Solo a esos los cubre el sobre del grupo: con la app cerrada lo escucha su parte nativa, que conoce sus sobres de a uno, no el del grupo.
  peerVisible(nx) {
    var p = this.peers && this.peers.get(_nid(nx));
    return !!(p && p.appAt && Date.now() - p.appAt < UP_MS);
  },
  // Publicar el sobre de un grupo (b64 = lo cifrado) para los miembros `cub`. Va a los relés que los cubren a todos: hasta 2 de los que lee
  // cada uno (prefiriendo los ya elegidos). Devuelve { ev: id, oks: [urls que lo guardaron] } (oks vacío si no salió).
  // k = mi llave de remitente de ahora (de ella sale la etiqueta; sin ella no sale: van los sobres por miembro de siempre)
  async publishGroup(gid, b64, cub, k) { var ab = abreNet(this); if (ab) await ab; // F-212
    var self = this, now = Date.now();
    var tag = this._grpTag(gid, _day(0), k);
    if (!tag || typeof b64 !== 'string' || b64.length > MAX_CONTENT) return Promise.resolve({ ev: '', oks: [] });
    // SEG-5 (07-12): firmado con la clave de la etiqueta (pubkey = p), no con una al azar: la etiqueta va en claro en los relés y la parte
    // nativa con la app cerrada (NetBg.grpSigned) solo avisa con grupo y nombre si la firma es de quien tiene la llave de remitente
    var ev = _event(tag.sk, KIND, [['p', tag.pub], ['expiration', String(Math.floor(now / 1000) + TTL_MSG)]], b64);
    this._marcar(ev, 'grupo');
    if (this.seen) this.seen.set(ev.id, now); // el mío no vuelve a mí (escucho la misma etiqueta)
    var usable = function(u) { var r = self.relays.get(u); return !!(r && r.open && r.ws && !r.gw && !r.lo && !r.fetchOnly && !self.relayCooling(r, now) && !self._relayFull(r, u, now, false)); };
    var chosen = [];
    (cub || []).forEach(function(nx) {
      var lee = self.peerReads(nx) || [];
      if (self._repTo(nx)) lee = destinosReparto(tag.pub, self._repU(), lee); // SEG-3: el par de relés de la etiqueta del grupo
      var ok = lee.filter(usable);
      var want = Math.min(2, ok.length), have = ok.filter(function(u) { return chosen.indexOf(u) >= 0; }).length;
      self._ordenReles(ok).forEach(function(u) { if (have < want && chosen.indexOf(u) < 0) { chosen.push(u); have++; } });
    });
    if (!chosen.length) return Promise.resolve({ ev: ev.id, oks: [] });
    console.log('[GROUP] Un sobre para ' + cub.length + ' miembro(s) de ' + gid + ' en ' + chosen.map(_relayHost).join(', ') + ' (en vez de uno por miembro)'); // i18n-ok: registro
    return this.publishEach(ev, 8000, { only: chosen, enough: chosen.length }).then(function(oks) { return { ev: ev.id, oks: oks || [] }; }, function() { return { ev: ev.id, oks: [] }; });
  },
  // La copia por miembro `wid` a `nx` queda cubierta por el sobre del grupo si `p` (promesa de publishGroup) lo guardó en un relé que él lee
  grpCover(nx, wid, p) {
    var self = this, m = this._grpCov || (this._grpCov = new Map()), now = Date.now(), k = _nid(nx) + '|' + wid;
    m.forEach(function(v, kk) { if (now - v.at > GRP_COV_MS) m.delete(kk); });
    m.set(k, { at: now, p: Promise.resolve(p).then(function(res) {
      var lee = self.peerReads(nx) || [], url = '';
      (res && res.oks || []).some(function(u) { if (lee.indexOf(u) >= 0) { url = u; return true; } return false; });
      if (!url) return '';
      var ob = self._okBy || (self._okBy = new Map()); ob.set(res.ev, url); if (ob.size > 300) ob.delete(ob.keys().next().value);
      return res.ev;
    }, function() { return ''; }) });
  },
  // De net.send: ¿esta copia por miembro ya está en un relé que él lee (por el sobre del grupo)? → el id del evento o ''. Una sola vez:
  // un reenvío posterior (el calendario, «Reintentar») sale como siempre.
  async _grpCovered(nx, id) {
    var m = this._grpCov, k = nx + '|' + id, v = m && m.get(k);
    if (!v) return '';
    m.delete(k);
    if (Date.now() - v.at > GRP_COV_MS) return '';
    try { return (await v.p) || ''; } catch (e) { return ''; }
  },
  // Llegó un sobre con la etiqueta de un grupo mío: lo abre group_sobre.js (llaves de remitente de los miembros)
  // 07-12 (verificación): lastSeen (desde cuándo se pide a los relés, también la escucha sin la app) avanza SOLO si el sobre se abrió y su
  // firma cuadra (onSobre → true), como el 1 a 1 (net_link._onEvent). Antes avanzaba antes de abrirlo: un sobre que no se abre lo movía
  // y lo que esperaba en otros relés ya no se pedía.
  async _onGrpEv(gid, ev, from, src, tn) {
    var gs = this.ble && this.ble.groups;
    if (!gs || typeof gs.onSobre !== 'function') return;
    var ok = false;
    try { ok = (await gs.onSobre(gid, ev.content, from, tn && tn.rx ? { rx: tn.rx } : undefined)) === true; } catch (e) { console.warn('[GROUP] Sobre de grupo ilegible: ' + ((e && e.message) || e)); } // i18n-ok: registro
    if (!ok) return;
    this._atrOye(from, ev, src); this._seenEv(src, ev); // F-25: y la marca del relé que lo entregó
  },
};
