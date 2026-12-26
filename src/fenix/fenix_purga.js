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
import { _plugin, _nid, _isNx, _del, _subtle, _rand, _hex, _unhex, _b64, _unb64, _utf8, _aad, _sha } from './fenix_util.js';
import { vaultBigxOutDrop, vaultBigxOutDropDe } from '../vault/vault_big.js';
import { fxLeer } from './fenix_archivo.js';
import { fxDirect } from './fenix_regla.js';

function _escribirOk(name, txt) {
  var pl = _plugin();
  if (!pl || typeof pl.saveToFile !== 'function') return Promise.resolve(false);
  return pl.saveToFile({ filename: name, content: txt }).then(function() { return true; }, function() { return false; });
}

var KV_MS = 30 * 86400000;
// Huella corta de una llave (para apuntarla sin guardarla)
function _idsLlave(ks) { return Promise.all((ks || []).map(function(k) { return _sha('NEXO-FENIX|llave|' + k).then(function(h) { return h.slice(0, 16); }); })); }

// El número de una prueba. Si sale por la red lo lleva escrito (va dentro de lo firmado): quien la capture y la repita por Bluetooth no pasa
// por «el dueño, en persona» ni pone a cero los intentos del PIN
export function _nPrueba(dev) { return (fxDirect(dev) ? '' : 'red:') + Array.from(_rand(12)).map(function(b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
export function _pares(hs) { return hs.map(function(g) { return { id: g.id, bh: g.bh }; }); }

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
    if (typeof this._opCont === 'function') { var c = await this._opCont(); if (c && c[nx]) { delete c[nx]; await this._opGuardar(); } if (this._pgBorrar) await this._pgBorrar(nx); }
    if (had) { console.log('[FENIX] ' + nx + ' ya no es mi contacto: borro lo que le guardaba (trozo, copia, segmentos y llave del PIN)'); await this._saveStore(); }
  },

  // Soy su dueño: si era guardián, se da por perdido (se le pedirá 'fd' si vuelve a verse) y la llave ROTA ya; sus segmentos, a otro
  async _purgaDueno(nx) {
    var s = this.state, M = this.msgs, changed = false;
    vaultBigxOutDropDe(nx).catch(function() {}); // F-82: lo que iba a medias para él
    if (M && M.segs) M.segs.forEach(function(g) { if (g.holders && g.holders[nx]) { delete g.holders[nx]; changed = true; } });
    if (changed) await this._saveMsgs();
    if (!s || !s.nodes || !s.nodes[nx] || (this.roto && this.roto.state)) return;
    await this._gdMira(); if (this._gdPara(this._eligible())) return; // SEG-M2 (fenix_guarda.js): el respaldo espera; su parte aún hace falta
    var nd = s.nodes[nx], now = Date.now();
    if (!nd.lost) { nd.lost = true; nd.lostAt = now; nd.why = 'borrado'; }
    var el = this._eligible().filter(function(c) { return _nid(c.nexoId || c.deviceUUID) !== nx; });
    console.warn('[FENIX] Borraste a ' + nx + ', guardián del fragmento ' + nd.idx + ': rehago los pedazos con llave nueva');
    await this._resplit(el, 'guardián borrado');
    await this._saveState();
  },

  // F-82: el id con que se le manda un segmento a un guardián es el MISMO en cada intento hasta entregarlo, y así sigue donde iba (lo ya
  // sellado está en el teléfono: no se vuelve a cifrar). Con otro contenido (g.bh) o tras entregarlo, uno nuevo: el de antes ya no vale
  async _idEnvio(nx, g) {
    var h = g.holders && g.holders[nx];
    if (h && h.fid && h.fbh === g.bh) return h.fid;
    if (h && h.fid) vaultBigxOutDrop(h.fid).catch(function() {});
    var id = 'fxs_' + g.id + '_' + _hex(_rand(2));
    if (h) { h.fid = id; h.fbh = g.bh; await this._saveMsgs(); }
    return id;
  },

  // F-82: un segmento reenviado IGUAL ya no se puede abrir (repetido): solo se confirma si el de ESE envío quedó guardado aquí
  tieneEnvio(from, fid) {
    var m = this.store && this.store.segs && this.store.segs[_nid(from)];
    return !!m && Object.keys(m).some(function(id) { return m[id] && m[id].f === String(fid); });
  },

  // P-18: segmentos de mensajes de épocas anteriores → llave vigente. true si ya no queda ninguno pendiente
  async _segRecifrar() {
    var s = this.state, M = this.msgs, me = this.me(), self = this;
    if (!s || !s.k || (this.roto && (this.roto.msgs || this.roto.state))) return false;
    if (!s.segPend) return true;
    if (this._recifrando) return false;
    this._recifrando = true;
    try {
      var keys = await this._segKeys(), cur = keys[0], viejas = keys.slice(1), hechos = 0, med = [], muertos = [], todo = true;
      var ids = await _idsLlave((s.oldKs || []).filter(function(k) { return /^[0-9a-f]{64}$/.test(k || ''); })); // (mismo orden que viejas)
      var enc = await _subtle().importKey('raw', _unhex(s.k), 'AES-GCM', false, ['encrypt']);
      var segs = (M && M.segs) || [];
      for (var i = 0; i < segs.length; i++) {
        var g = segs[i], lee = g.med ? await fxLeer(g.ref) : null, blob = lee ? (lee.ok ? lee.content : null) : g.blob;
        // No se pudo leer ≠ no está: se reintenta (segPend) hasta 5 vueltas; después no frena a los demás y su llave queda apuntada (30 días)
        if (lee && !lee.ok) { g.noLee = (g.noLee || 0) + 1; if (g.noLee < 5) todo = false; else this._apuntaKv(g, ids); continue; }
        if (!blob) continue;
        if (g.noLee) delete g.noLee;
        var raw = _unb64(blob), aad = _aad(me, 'seg:' + g.id);
        var vigente = false, ajeno = false;
        try { await _subtle().decrypt({ name: 'AES-GCM', iv: raw.subarray(0, 12), additionalData: aad }, cur, raw.subarray(12)); vigente = true; } catch (e) { ajeno = !e || e.name !== 'OperationError'; } // (OperationError: no es de la vigente)
        if (vigente) {
          // 14-12 (CAMBIOS de la revisora): un medio ya re-cifrado cuyo msgs no llegó a guardarse (la app murió entre su archivo y
          // _fxGuardarConCopia) queda con su bh viejo y los guardianes con ok = true: nadie les reenviaría la copia nueva y se quedarían con
          // la de la llave vieja. Como segPend sigue hasta guardar msgs, esta vuelta lo repara: bh del archivo y a reenviar
          if (g.med) {
            var bhA = await _sha(blob);
            if (bhA !== g.bh) { g.bh = bhA; g.size = blob.length; hechos++; self._segVieja(g, ids); }
          }
          continue;
        }
        var plain = null, con = -1;
        for (var v = 0; v < viejas.length && con < 0; v++) {
          try { plain = await this._segOpen([viejas[v]], blob, g.id); con = v; } catch (e) { if (!e || e.name !== 'OperationError') ajeno = true; }
        }
        // Sin llave que lo abra: nunca se recuperaría con él. Fuera, y lo suyo se respalda otra vez con el historial (_segRehacer)
        if (con < 0) { if (!ajeno && _isNx(me)) muertos.push(g); console.warn('[FENIX] Segmento ' + g.id + ': no abre con ninguna llave; no se re-cifra'); continue; }
        var de = (await _sha(blob)) === g.bh ? [ids[con]] : ids; // (otra huella: el guardián puede tener uno aún más viejo)
        var iv = _rand(12), ct = new Uint8Array(await _subtle().encrypt({ name: 'AES-GCM', iv: iv, additionalData: aad }, enc, _utf8(JSON.stringify(plain))));
        var nb = new Uint8Array(12 + ct.length); nb.set(iv); nb.set(ct, 12);
        var b64 = _b64(nb), bh = await _sha(b64);
        if (g.med) { med.push({ g: g, b64: b64, bh: bh, ids: de }); continue; }
        g.blob = b64; g.bh = bh; hechos++;
        self._segVieja(g, de); // los que lo guardan reciben el nuevo
      }
      // Los medios, en su archivo (el viejo y el nuevo abren mientras segPend: la llave vieja sigue)
      for (var j = 0; j < med.length; j++) {
        if (!(await _escribirOk(med[j].g.ref, med[j].b64))) { todo = false; continue; }
        med[j].g.bh = med[j].bh; med[j].g.size = med[j].b64.length; hechos++;
        self._segVieja(med[j].g, med[j].ids);
      }
      if (muertos.length) this._segMuertos(muertos);
      // Solo con los segmentos escritos (archivo Y su copia) se suelta la llave vieja; si la app muere antes, al volver siguen abriendo
      if (M && !(await this._fxGuardarConCopia('msgs'))) { console.warn('[FENIX] Re-cifrado de segmentos: no se pudo guardar; conservo las llaves anteriores y reintento'); return false; }
      muertos.forEach(function(g) { if (g.med && g.ref) _del(g.ref); }); // (ya apuntado en el disco lo que hay que rehacer)
      if (!todo) return false;
      if (this.resetMark && this.resetMark()) return true; // recién recuperada: aún vuelven segmentos de los guardianes (se queda segPend)
      s.segPend = false;
      if (hechos) console.log('[FENIX] ' + hechos + ' segmento(s) re-cifrados con la llave vigente: suelto las llaves anteriores que ya no hacen falta');
      await self._saveState();
      return true;
    } finally { this._recifrando = false; }
  },

  // S-15c: g cambió de llave aquí, pero quien lo guarda puede seguir con el de antes: se apunta en g.kv con qué llave (su huella, no la
  // llave; '*' = no se sabe cuál, cualquiera de las anteriores). Mientras quede apuntada, esa llave no se suelta (_fxNecesarias): borrar a
  // dos guardianes seguidos dejaba a los que quedan con segmentos de hace dos épocas y la cuenta traía solo la anterior. Va en el segmento y no
  // en cada guardián: ok = false no quiere decir que no tenga nada (falló la prueba o se perdió el aviso de entrega). Se borra cuando todos
  // los que lo guardan tienen el de ahora (_fxSoltar) o a los 30 días. Es la regla de P-18: «mientras quede un segmento cifrado con ella»
  _segVieja(g, ids) {
    var hs = Object.keys(g.holders || {});
    if (hs.length) this._apuntaKv(g, ids);
    hs.forEach(function(nx) { g.holders[nx].ok = false; });
  },
  _apuntaKv(g, ids) {
    if (g.kv && Date.now() - (g.kvAt || 0) >= KV_MS) { delete g.kv; delete g.kvAt; } // lo vencido no arrastra a las llaves nuevas
    g.kv = (g.kv || []).concat(ids).filter(function(x, i, a) { return x && a.indexOf(x) === i; }).slice(-9); g.kvAt = g.kvAt || Date.now();
  },
  // El guardián me lo devolvió: lo tiene, y si es el de ahora no hay que mandárselo
  _segVuelve(g, from, bh) {
    var ok = bh === g.bh;
    g.holders[from] = { at: Date.now(), ok: ok, proofAt: Date.now() };
    if (!ok) this._apuntaKv(g, ['*']);
  },
  // De las llaves anteriores `ks`, las que aún pueden abrir algo que guarda un guardián
  async _fxNecesarias(ks) {
    var usa = {}, hay = false, now = Date.now();
    ((this.msgs && this.msgs.segs) || []).forEach(function(g) { if (g.kv && now - (g.kvAt || 0) < KV_MS) g.kv.forEach(function(x) { usa[x] = hay = true; }); });
    if (!hay || !ks || !ks.length) return [];
    if (usa['*']) return ks.slice();
    var ids = await _idsLlave(ks);
    return ks.filter(function(k, i) { return usa[ids[i]]; });
  },
  // Al cargar lo de una versión de antes (sin g.kv), una vez: lo que falta por entregar puede estar con cualquier llave anterior, y se
  // revisan todos los segmentos (segPend) por si alguno ya no abre
  _fxMigrarKv() {
    var M = this.msgs, s = this.state;
    if (!M || !s || M.kvM || (this.roto && (this.roto.msgs || this.roto.state))) return;
    M.kvM = 1;
    (M.segs || []).forEach(function(g) { if (!g.kv && Object.keys(g.holders || {}).some(function(nx) { return !g.holders[nx].ok; })) { g.kv = ['*']; g.kvAt = Date.now(); } });
    if ((M.segs || []).length) s.segPend = true;
  },
  // Cada vuelta: en cuanto los guardianes tienen lo re-cifrado, las llaves de más salen del estado, de su archivo y de la cuenta (copia nueva)
  async _fxSoltar() {
    var s = this.state;
    if (!s || s.segPend || (this.roto && this.roto.msgs)) return;
    ((this.msgs && this.msgs.segs) || []).forEach(function(g) {
      var hs = Object.keys(g.holders || {});
      if (g.kv && hs.length && hs.every(function(nx) { return g.holders[nx].ok; })) { delete g.kv; delete g.kvAt; }
    });
    var viejas = (s.oldKs || []).slice(1);
    if (viejas.length && (await this._fxNecesarias(viejas)).length < viejas.length) await this._saveState();
    if ((s.accKs || 0) > Math.max(1, (s.oldKs || []).length) && s.accHash) { s.accHash = null; await this._saveState(); }
  },

  // S-15c (los MB: 52,7 y 55,5 MB en un día por Wi-Fi): se guardan hasta medMax de fotos y audios, pero cada guardián acepta nodeMedCap por
  // contacto y tira lo más viejo: en la prueba diaria decía que le faltaba, se le mandaba otra vez y lo volvía a tirar, todos los días.
  // A un guardián solo se le cuenta lo que le cabe, lo más nuevo primero; lo demás, a otro que tenga sitio
  _medCabe(nx, g) {
    var usa = this.msgs.segs.reduce(function(a, x) { return a + (x.med && x !== g && (x.ts === g.ts || (x.ts > g.ts && x.holders[nx])) ? x.size || 0 : 0); }, 0); // (los de la misma hora, juntos: el guardián no los distingue)
    return usa + (g.size || 0) <= this.cfg.nodeMedCap;
  },
  // ¿Sé que su app tiene Fénix? Lo dice en el kx o en el saludo de internet; con la app reabierta y un Wi-Fi o internet ya comprobado con él,
  // vale lo guardado en el contacto. Con Bluetooth y sin su kx en esta sesión se le pide, 3 veces como mucho (trae qué PIN y qué borrados entiende)
  _esPar(nx, camino, bt) {
    var k = this._kxOp || (this._kxOp = {});
    if (bt && !this.opPeers.has(nx) && (k[nx] || 0) < 3) { var t0 = (this._kxAsk || {})[nx]; this._askKx(nx, bt); if ((this._kxAsk || {})[nx] !== t0) k[nx] = (k[nx] || 0) + 1; }
    if (this.peers.has(nx)) return true;
    var c = /^(lan|net)/i.test(String(camino || '')) && this._contacts().filter(function(x) { return _nid(x.nexoId || x.deviceUUID) === nx; })[0];
    if (!c || !(c.fx > 0)) return false;
    this.peers.add(nx); this.levels.set(nx, c.fx);
    return true;
  },
  // ¿Toca prueba? Una al día. La de Bluetooth directo lleva su propia cuenta: solo ella devuelve los intentos del PIN. Sin enlace, por Wi-Fi
  // o internet; ahí un aviso se puede perder: sin respuesta en el día, se repite cada 4 h
  _tocaPrueba(node, dev, now) {
    var d = this.cfg.pingMs;
    if (dev && now - (node.lastPingBt || 0) > d) return true;
    return now - (node.lastPing || 0) > (now - (node.lastProof || 0) > d ? d / 6 : d);
  },
  // Los segmentos por los que se pregunta en una prueba: el guardián mira 500 como mucho; con más, la prueba no cuadraba nunca y se mandaba
  // todo otra vez cada día. Se turnan: primero los que llevan más tiempo sin probar
  _segsPrueba(nx) {
    // (lo que está por entregarse no entra: si tiene el de antes no cuadraría y se le mandaría todo; ya está en la fila)
    var hs = this._segsOf(nx).filter(function(g) { return g.holders[nx].ok; }), t = function(g) { var h = g.holders[nx]; return Math.max(h.proofAt || 0, h.at || 0); };
    return hs.length <= 500 ? hs : hs.sort(function(a, b) { return t(a) - t(b); }).slice(0, 500);
  },
  // Lo que ya no le cabe (llegó algo más nuevo) deja de contarse como suyo. true si cambió algo
  _medSobran(nxs) {
    var self = this, cambio = false;
    nxs.forEach(function(nx) {
      var total = 0, corte = -1;
      self.msgs.segs.filter(function(g) { return g.med && g.holders[nx]; }).sort(function(a, b) { return b.ts - a.ts; }).forEach(function(g) {
        total += g.size || 0;
        if (total > self.cfg.nodeMedCap && corte < 0) corte = g.ts;
      });
      if (corte >= 0) self.msgs.segs.forEach(function(g) { if (g.med && g.holders[nx] && g.ts <= corte) { delete g.holders[nx]; cambio = true; } });
    });
    return cambio;
  },

  // S-15c: segmentos que no abren con ninguna llave (versiones de antes de P-18 soltaban la suya). Sus mensajes no volverían a respaldarse
  // (lastTs ya pasó por ellos): se apunta desde cuándo rehacer (M.rehacer) y qué medios (medDone lleva la hora de su segmento)
  _segMuertos(muertos) {
    var M = this.msgs, desde = Infinity;
    muertos.forEach(function(g) {
      if (g.med) {
        Object.keys(M.medDone || {}).forEach(function(id) { if (M.medDone[id] === g.ts) { delete M.medDone[id]; (M.rehMed = M.rehMed || {})[id] = 1; } });
        return;
      }
      // Lo suyo es posterior al segmento de antes (con un día de margen; lo que ya esté en otro no se repite)
      var prev = M.segs.reduce(function(a, x) { return !x.med && x.ts < g.ts - 60000 ? Math.max(a, x.ts) : a; }, 0);
      desde = Math.min(desde, Math.max(0, prev - 86400000));
    });
    M.segs = M.segs.filter(function(g) { return muertos.indexOf(g) < 0; });
    if (desde < Infinity) M.rehacer = { a: M.rehacer ? Math.min(M.rehacer.a, desde) : desde, at: Date.now() };
    if (M.rehacer || M.rehMed) M.checkedAt = 0;
    console.warn('[FENIX] ' + muertos.length + ' segmento(s) ya no abren con ninguna llave: respaldo otra vez lo suyo con el historial de este teléfono');
  },
  // Lo ya respaldado antes (hasta lastTs) que no está en ningún segmento que abra → segmentos nuevos, con su hora (al límite msgsMax sale lo
  // más antiguo). Si un chat no se pudo leer entero, queda pendiente para la próxima (30 días como mucho)
  async _segRehacer() {
    var M = this.msgs, self = this, now = Date.now();
    if (!M || !M.rehacer || !this.state || this.state.segPend || typeof window.vaultLoadMessages !== 'function' || now - (M.rehacer.visto || 0) < this.cfg.rebuildMs) return;
    M.rehacer.visto = now;
    var keys = await this._segKeys(), ya = {}, recent = {}, since = Math.max(0, (M.lastTs || 0) - 600000), faltan = [], entero = true, i;
    (M.recent || []).forEach(function(id) { recent[id] = true; });
    for (i = 0; i < M.segs.length; i++) {
      if (M.segs[i].med) continue;
      try { (await this._segOpen(keys, M.segs[i].blob, M.segs[i].id)).items.forEach(function(x) { if (x && x.m) ya[x.m.msgId] = true; }); } catch (e) { /* lo verá _segRecifrar */ }
    }
    var contacts = this._contacts().concat({ nexoId: this.me() }); // D-2: y mis notas
    for (i = 0; i < contacts.length; i++) {
      var cnx = _nid(contacts[i].nexoId || contacts[i].deviceUUID);
      if (!_isNx(cnx)) continue;
      var list = await window.vaultLoadMessages(cnx);
      if (list._nxPend) entero = false;
      list.forEach(function(m) {
        var ts = m.timestamp || 0;
        if (!m.msgId || ya[m.msgId] || ts < M.rehacer.a || (ts > since && !recent[m.msgId]) || (!m.content && !m.text && !m.attachmentType)) return; // (lo nuevo, en _msgTick)
        ya[m.msgId] = true; faltan.push({ c: cnx, m: self._slim(m) });
      });
    }
    faltan.sort(function(a, b) { return b.m.timestamp - a.m.timestamp; }); // de lo más nuevo a lo más viejo, sin pasar de lo que cabe
    var part = [], size = 2, total = 0, n = 0, antes = M.lastSegAt;
    for (i = 0; i <= faltan.length; i++) {
      var len = i < faltan.length ? JSON.stringify(faltan[i]).length + 1 : 0;
      if (part.length && (!len || size + len >= this.cfg.segBytes)) { await this._newSeg(part.reverse(), Math.min(now, part[part.length - 1].m.timestamp) || now); n += part.length; total += size; part = []; size = 2; }
      if (!len || total > this.cfg.msgsMax * 0.7) break;
      part.push(faltan[i]); size += len;
    }
    M.lastSegAt = antes;
    if (entero || now - M.rehacer.at > 30 * 86400000) delete M.rehacer;
    await this._saveMsgs();
    console.log('[FENIX] Respaldo rehecho: ' + n + ' mensaje(s) que habían quedado sin copia' + (entero ? '' : ' (falta un chat que no se pudo leer entero: lo reintento)'));
  },

  // SEG-M2 (dueño 23-12: solo confirman los guardianes de la lista firmada): con quién iría la copia de ahora. null = no rehacerla todavía:
  //  - a medio rehacer los pedazos (`redo` espera un PIN): otra copia dejaría los trozos en épocas distintas y ninguna se podría juntar;
  //  - mi llave de firma aún no se leyó: saldría sin lista. La que ya la lleva no se cambia por una sin ella; si no hay, se esperan 10 min y sale (la cuenta
  //    se recupera igual; lo que falta es que los contactos cambien la llave solos).
  // `gs` son solo los nexoId: conocer la llave de un guardián no abre otra época. Una cuenta de antes no tiene `gs`: reparte otra copia una vez
  _listaCopia() {
    var s = this.state, e = this.ent, now = Date.now(), nodes = {};
    Object.keys(s.nodes).forEach(function(nx) { if (!s.nodes[nx].lost) nodes[nx] = s.nodes[nx].idx; });
    if (s.redo && s.blob) return null;
    var on = !!(e && typeof e.listo === 'function' && e.on()), firma = on && e.listo();
    if (firma) this._sinFirma = 0;
    if (on && !firma && ((s.gs && s.blob) || now - (this._sinFirma = this._sinFirma || now) < 600000)) return null;
    var gs = firma ? Object.keys(nodes).sort().join() : on ? '' : s.gs; // '' = salió sin lista: en cuanto se lea mi llave, otra
    return { nodes: nodes, gs: gs, misma: s.gs === gs, firma: firma };
  },
  // Un guardián dado por perdido que vuelve: si sin él no se llega a `t` y nadie tiene su trozo, sigue siendo guardián y recibe la copia de ahora
  // (antes: ni se le pedía borrar ni se le daba nada, y el único guardián se quedaba para siempre con una copia vieja)
  _vuelven(el) {
    var s = this.state, self = this, changed = false, vivos = function(f) { return Object.keys(s.nodes).filter(function(g) { return !s.nodes[g].lost && (!f || f(s.nodes[g])); }).length; };
    el.forEach(function(c) {
      var nx = _nid(c.nexoId || c.deviceUUID), n = s.nodes[nx];
      if (!n || !n.lost || n.idx > s.n || vivos() >= (s.t || 1) || vivos(function(x) { return x.idx === n.idx; }) || !(self._devArchivo(nx) || self._readyDevice(nx))) return;
      n.lost = false; delete n.lostAt; delete n.why; n.ep = -1; n.assignedAt = Date.now(); changed = true;
      console.log('[FENIX] ' + nx + ' volvió: sigue siendo guardián y le entrego la copia de ahora');
    });
    return changed;
  },
};
