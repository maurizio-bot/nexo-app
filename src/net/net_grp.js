import { _nid, _utf8, _day, _scalar, _event, _relayHost, KIND, TTL_MSG, UP_MS, MAX_CONTENT } from './net_link_shared.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { hmac } from '@noble/hashes/hmac.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { schnorr } from '@noble/curves/secp256k1.js';
// Métodos de NetLink: UN SOBRE POR MENSAJE DE GRUPO (docs/PRESENCIA_RELES.md condición 7, aprobado por el dueño 06-12; diag. S24 3229:
// los relés nos frenaron, «too many gift wraps»). Antes un mensaje de grupo era un sobre por miembro (groups.js sendText): 25 sobres por
// mensaje en un grupo de 26. Ahora, a los miembros que pueden leerlo (su build sabe, ya tienen mi llave del grupo y su app está a la
// vista), UN sobre con la etiqueta del grupo, cifrado con mi llave de remitente del grupo (group_sobre.js) y en los relés que ellos leen.
// Aquí solo la parte de los relés: la etiqueta (rota cada día; sale del id del grupo: solo los miembros lo saben, el relé no), escuchar
// esas etiquetas, publicar en los relés que cubren a todos (hasta 2 de los de cada uno) y la COMPUERTA de net.send: la copia por
// miembro de quien quedó cubierto no sube otro sobre (queda «guardado» en el calendario con el sobre del grupo: si su app no confirma, el
// calendario la manda como siempre). Bluetooth, Wi-Fi y demás caminos no pasan por aquí: no se cierra ninguno.
var GRP_COV_MS = 120000; // la cobertura de un mensaje vale para su primer envío por internet en 2 min; después, el sobre por miembro de siempre

export const netGrp = {
  // Etiqueta de un grupo para un día (la misma para todos los miembros: sale del id del grupo)
  _grpTag(gid, day) {
    var sk = _scalar(hmac(sha256, _utf8('nexo-gtag|' + gid), _utf8('dia|' + day)));
    return { sk: sk, pub: bytesToHex(schnorr.getPublicKey(sk)) };
  },
  // Las etiquetas que escucho (hoy y ayer de cada grupo mío): { map: tag → gid, keys: [sk] } (para la suscripción y la identificación)
  _grpTagsCalc() {
    var map = new Map(), keys = [], self = this, gs = this.ble && this.ble.groups;
    var ids = (gs && typeof gs.sobreGroups === 'function') ? gs.sobreGroups() : [];
    ids.forEach(function(gid) { [0, -1].forEach(function(o) { var t = self._grpTag(gid, _day(o)); map.set(t.pub, gid); keys.push(t.sk); }); });
    this.grpTags = map;
    return { map: map, keys: keys };
  },
  // ¿Su app está a la vista ahora? (su aviso de presencia «a la vista» o un saludo de su APP hace < 150 s, sin un «me voy» después).
  // Solo a esos los cubre el sobre del grupo: con la app cerrada lo escucha su parte nativa, que conoce sus sobres de a uno, no el del grupo.
  peerVisible(nx) {
    var p = this.peers && this.peers.get(_nid(nx));
    return !!(p && p.appAt && Date.now() - p.appAt < UP_MS);
  },
  // Publicar el sobre de un grupo (b64 = lo cifrado) para los miembros `cub`. Va a los relés que los cubren a todos: hasta 2 de los que lee
  // cada uno (prefiriendo los ya elegidos). Devuelve { ev: id, oks: [urls que lo guardaron] } (oks vacío si no salió).
  publishGroup(gid, b64, cub) {
    var self = this, now = Date.now();
    if (typeof b64 !== 'string' || b64.length > MAX_CONTENT) return Promise.resolve({ ev: '', oks: [] });
    var tag = this._grpTag(gid, _day(0));
    var ev = _event(schnorr.utils.randomSecretKey(), KIND, [['p', tag.pub], ['expiration', String(Math.floor(now / 1000) + TTL_MSG)]], b64);
    this._marcar(ev, 'grupo');
    if (this.seen) this.seen.set(ev.id, now); // el mío no vuelve a mí (escucho la misma etiqueta)
    var usable = function(u) { var r = self.relays.get(u); return !!(r && r.open && r.ws && !r.gw && !r.lo && !r.fetchOnly && !self.relayCooling(r, now) && !self._relayFull(r, u, now, false)); };
    var chosen = [];
    (cub || []).forEach(function(nx) {
      var ok = (self.peerReads(nx) || []).filter(usable);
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
  async _onGrpEv(gid, ev) {
    var gs = this.ble && this.ble.groups;
    if (!gs || typeof gs.onSobre !== 'function') return;
    var at = Math.min((Number(ev.created_at) || 0) * 1000, Date.now());
    if (at > (this.state.lastSeen || 0)) { this.state.lastSeen = at; this._saveState(); }
    try { await gs.onSobre(gid, ev.content); } catch (e) { console.warn('[GROUP] Sobre de grupo ilegible: ' + ((e && e.message) || e)); } // i18n-ok: registro
  },
};
