/**
 * F-150: un salto (Jump) que sale por mi internet es internet prestado y paga como tal; por Bluetooth hasta el final es libre.
 * PORQUÉ: al que se le recorta el puente (gw_recorte.js) le bastaba con que Jump le dejara el texto a un vecino con internet.
 *  - Cada anuncio de rutas dice a quién llego por internet (`i`), para que quien pide lo sepa antes de darlo.
 *  - Quien presta lo cuenta en SU cuenta de esa persona (gw_presta.js): agotados sus 50 KB, el mensaje espera aquí hasta que haya Bluetooth
 *    o cambie el día. Los ✓✓ y lo demás que no es un mensaje no se frenan.
 *  - En roaming con datos no presto (dueño 25-12): no anuncio lo que solo alcanzo por internet y lo que ya tengo de otros espera, ✓✓ incluidos.
 */
function _nid(id) { return (id || '').toString().toLowerCase().trim(); }
function _mac(m) { return (m || '').toString().toLowerCase().replace(/[:-]/g, '').trim(); }
function _esNet(d) { return /^net/i.test(String(d || '')); }

export const SALTO_GW = {
  // De estos destinos, a cuáles llego por internet
  _porNet(r) {
    var self = this;
    return Object.keys(r).filter(function(y) {
      var dev = self.neighbors.get(y);
      if (!dev) return !!(self.routes.get(y) || {}).net;
      return _esNet(dev) && !(self.ble && typeof self.ble._bleReadyFor === 'function' && self.ble._bleReadyFor(y));
    });
  },
  _enRoaming() { var gw = this.ble && this.ble.net && this.ble.net.gw; return !!(gw && gw.roaming); },
  // Al decir a otros a quién llego: en roaming, sin lo que saldría por mis datos
  _sinRoaming(r) { if (this._enRoaming()) this._porNet(r).forEach(function(y) { delete r[y]; }); return r; },
  _gwPre() { var gw = this.ble && this.ble.net && this.ble.net.gw; return gw && gw.pre; },
  _saltoPaga(item, hop) {
    var pre = this._gwPre();
    if (item.prev && !_esNet(item.prev) && _esNet(hop.deviceId) && this._enRoaming()) return false;
    if (!pre || !item.prev || item.gwDe || _esNet(item.prev) || !_esNet(hop.deviceId) || (item.kind === 'pkt' && !item.reliable)) return true;
    var de = _nid(this.ble._macToNexoId && this.ble._macToNexoId.get(_mac(item.prev))) || item.prev;
    if (pre.sube(de, item.prev, item.size || (item.data || '').length)) { item.gwDe = de; return true; }
    if (!item.gwDicho) { item.gwDicho = true; console.log('[JUMP] ' + item.id + ' de ' + de + ': gastó lo que le presto hoy; espera a que haya Bluetooth'); }
    return false;
  },
  _saltoPresto(item) { var pre = item.gwDe && this._gwPre(); if (pre) pre.salto(item.gwDe); }
};
