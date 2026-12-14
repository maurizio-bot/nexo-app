/**
 * fenix_purga.js — S7b (prueba destructiva 3341; diseño S7 APROBADO c25b8ea): borrar un contacto purga su papel en Fénix (P-22) y los
 * segmentos de mensajes se re-cifran con la llave vigente para poder soltar las anteriores (P-18 interino).
 *
 * PORQUÉ P-22: borrar un contacto no tocaba Fénix. El GUARDIÁN que borra a su dueño seguía con su trozo, la copia, la kb y la llave del
 * Keystore (solo un 'fd' del dueño los borraba); el DUEÑO que borra a su único guardián no rotaba nada (`_tierFor(0)` = null) y, al
 * re-agregarlo, el rol resucitaba con el trozo de la época vigente. Ahora `onContactRemoved(nx)` (ble_contacts.removeContact) purga lo
 * que guardo de él y, si era mi guardián, la llave ROTA al momento (aunque no quede a quién darla), como Signal al quitar un dispositivo
 * y Shamir con «proactive refresh»: quitar a un poseedor invalida su parte. Excepción: «mismo teléfono reinstalado» (se une al NEXO ID
 * nuevo) NO purga lo que guardo de él: es justo cuando lo necesita para recuperar su cuenta.
 * PORQUÉ P-18: con 1 sola llave anterior, los segmentos de épocas más viejas dejarían de abrirse. `_segRecifrar` los pasa a la llave
 * vigente; es idempotente (salta los que ya abren con ella) y a prueba de corte: `segPend` (en el estado) no se apaga hasta que los
 * segmentos re-cifrados quedan escritos (archivo y su copia); mientras, ninguna llave anterior se suelta (fenix_archivo._fxPodar).
 * Se mezcla en Fenix.prototype (fenix.js) como fenix_rec.js.
 */
import { _plugin, _nid, _isNx, _del, _subtle, _rand, _unhex, _b64, _unb64, _utf8, _aad, _sha, _load } from './fenix_util.js';

function _escribirOk(name, txt) {
  var pl = _plugin();
  if (!pl || typeof pl.saveToFile !== 'function') return Promise.resolve(false);
  return pl.saveToFile({ filename: name, content: txt }).then(function() { return true; }, function() { return false; });
}

export var fenixPurgaMixin = {
  // o.unido: el contacto se unió a su NEXO ID nuevo (reinstaló): lo que guardo de él se queda (puede necesitarlo para recuperar)
  async onContactRemoved(nexoId, o) {
    var nx = _nid(nexoId);
    if (!_isNx(nx)) return;
    if (this.ready) { try { await this.ready; } catch (e) {} } // (lo del disco, antes de purgar; ble_connections lo inicia al arrancar)
    // Una vuelta del dueño a la vez (tick usa el mismo candado): _resplit no se cruza con un _ownerTick a medias
    if (this._busy) { var self = this; return new Promise(function(r) { setTimeout(r, 500); }).then(function() { return self.onContactRemoved(nexoId, o); }); }
    this._busy = true;
    try {
      if (!(o && o.unido)) await this._purgaGuardian(nx);
      await this._purgaDueno(nx);
    } finally { this._busy = false; }
  },

  // Soy su guardián: fuera su trozo, su copia, su kb, sus segmentos y la llave del PIN de su cuenta (Keystore)
  async _purgaGuardian(nx) {
    var st = this.store, had = false;
    if (st && st.owners && st.owners[nx]) {
      if (this.roto && this.roto.store === 'fallo') (this._delPend = this._delPend || {})[nx] = Infinity; // al poder leer, también del disco
      delete st.owners[nx]; had = true;
    }
    if (st && st.segs && st.segs[nx]) {
      var mine = st.segs[nx];
      Object.keys(mine).forEach(function(id) { if (mine[id] && mine[id].ref) _del(mine[id].ref); });
      delete st.segs[nx]; had = true;
    }
    // La llave del Keystore: se borra aunque el teléfono no pueda evaluar (fxOprfBorrar no depende de fxOprfEvaluar)
    var pl = _plugin();
    if (pl && typeof pl.fxOprfBorrar === 'function' && typeof this._opAlias === 'function') { try { await pl.fxOprfBorrar({ alias: this._opAlias(nx) }); } catch (e) {} }
    if (typeof this._opCont === 'function') { var c = await this._opCont(); if (c && c[nx]) { delete c[nx]; await this._opGuardar(); } }
    if (had) { console.log('[FENIX] ' + nx + ' ya no es mi contacto: borro lo que le guardaba (trozo, copia, segmentos y llave del PIN)'); await this._saveStore(); }
  },

  // Soy su dueño: si era guardián, se da por perdido (se le pedirá 'fd' si vuelve a verse) y la llave ROTA ya; sus segmentos, a otro
  async _purgaDueno(nx) {
    var s = this.state, M = this.msgs, changed = false;
    if (M && M.segs) M.segs.forEach(function(g) { if (g.holders && g.holders[nx]) { delete g.holders[nx]; changed = true; } });
    if (changed) await this._saveMsgs();
    if (!s || !s.nodes || !s.nodes[nx] || (this.roto && this.roto.state)) return;
    var nd = s.nodes[nx], now = Date.now();
    if (!nd.lost) { nd.lost = true; nd.lostAt = now; nd.why = 'borrado'; }
    var el = this._eligible().filter(function(c) { return _nid(c.nexoId || c.deviceUUID) !== nx; });
    console.warn('[FENIX] Borraste a ' + nx + ', guardián del fragmento ' + nd.idx + ': rehago los pedazos con llave nueva');
    await this._resplit(el, 'guardián borrado');
    await this._saveState();
  },

  // P-18: segmentos de mensajes de épocas anteriores → llave vigente. true si ya no queda ninguno pendiente
  async _segRecifrar() {
    var s = this.state, M = this.msgs, me = this.me(), self = this;
    if (!s || !s.k || (this.roto && (this.roto.msgs || this.roto.state))) return false;
    if (!s.segPend) return true;
    if (this._recifrando) return false;
    this._recifrando = true;
    try {
      var keys = await this._segKeys(), cur = keys[0], viejas = keys.slice(1), hechos = 0, med = [];
      var enc = await _subtle().importKey('raw', _unhex(s.k), 'AES-GCM', false, ['encrypt']);
      var segs = (M && M.segs) || [];
      for (var i = 0; i < segs.length; i++) {
        var g = segs[i], blob = g.med ? await _load(g.ref) : g.blob;
        if (!blob) continue;
        var raw = _unb64(blob), aad = _aad(me, 'seg:' + g.id);
        var vigente = false;
        try { await _subtle().decrypt({ name: 'AES-GCM', iv: raw.subarray(0, 12), additionalData: aad }, cur, raw.subarray(12)); vigente = true; } catch (e) { /* no es de la vigente */ }
        if (vigente) {
          // 14-12 (CAMBIOS de la revisora): un medio ya re-cifrado cuyo msgs no llegó a guardarse (la app murió entre su archivo y
          // _fxGuardarConCopia) queda con su bh viejo y los guardianes con ok = true: nadie les reenviaría la copia nueva y se quedarían con
          // la de la llave vieja. Como segPend sigue hasta guardar msgs, esta vuelta lo repara: bh del archivo y a reenviar
          if (g.med) {
            var bhA = await _sha(blob);
            if (bhA !== g.bh) { g.bh = bhA; g.size = blob.length; hechos++; Object.keys(g.holders || {}).forEach(function(h) { g.holders[h].ok = false; }); }
          }
          continue;
        }
        var plain;
        try { plain = await this._segOpen(viejas, blob, g.id); } catch (e) { console.warn('[FENIX] Segmento ' + g.id + ': no abre con ninguna llave; no se re-cifra'); continue; }
        var iv = _rand(12), ct = new Uint8Array(await _subtle().encrypt({ name: 'AES-GCM', iv: iv, additionalData: aad }, enc, _utf8(JSON.stringify(plain))));
        var nb = new Uint8Array(12 + ct.length); nb.set(iv); nb.set(ct, 12);
        var b64 = _b64(nb), bh = await _sha(b64);
        if (g.med) { med.push({ g: g, b64: b64, bh: bh }); continue; }
        g.blob = b64; g.bh = bh; hechos++;
        Object.keys(g.holders || {}).forEach(function(h) { g.holders[h].ok = false; }); // los que lo guardan reciben el nuevo
      }
      // Los medios, en su archivo (el viejo y el nuevo abren mientras segPend: la llave vieja sigue)
      var todo = true;
      for (var j = 0; j < med.length; j++) {
        if (!(await _escribirOk(med[j].g.ref, med[j].b64))) { todo = false; continue; }
        med[j].g.bh = med[j].bh; med[j].g.size = med[j].b64.length; hechos++;
        Object.keys(med[j].g.holders || {}).forEach(function(h) { med[j].g.holders[h].ok = false; });
      }
      // Solo con los segmentos escritos (archivo Y su copia) se suelta la llave vieja; si la app muere antes, al volver siguen abriendo
      if (M && !(await this._fxGuardarConCopia('msgs'))) { console.warn('[FENIX] Re-cifrado de segmentos: no se pudo guardar; conservo las llaves anteriores y reintento'); return false; }
      if (!todo) return false;
      if (this.resetMark && this.resetMark()) return true; // recién recuperada: aún vuelven segmentos de los guardianes (se queda segPend)
      s.segPend = false;
      if (hechos) console.log('[FENIX] ' + hechos + ' segmento(s) re-cifrados con la llave vigente: suelto las llaves anteriores que ya no hacen falta');
      await self._saveState();
      return true;
    } finally { this._recifrando = false; }
  },
};
