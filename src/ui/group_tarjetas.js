/**
 * group_tarjetas.js — LAS TARJETAS DE MIEMBROS (NEXO ID, nombre y clave) que llegan por otra persona. Se mezcla en Groups.prototype.
 * Los cambios firmados que ya guardo de mis grupos dicen con qué clave firmó cada quien: una tarjeta que no concuerda con ellos no entra, y la
 * que sí concuerda ocupa el sitio de una «de oídas» que no. Sin cambios suyos guardados, como siempre (un NEXO ID de los de antes no sale de su
 * clave: eso solo no es motivo para no tomarla). De un administrador se toma igual: puede traer la clave de una cuenta recuperada.
 */
import { gsVerify } from './group_state.js';

function _nid(x) { return (x || '').toString().toLowerCase().trim(); }

export var groupTarjetasMethods = {
  // Lo que dicen los cambios guardados: 1 = `nx` firmó con esta clave; -1 = firmó, pero con otra; 0 = no hay ninguno suyo
  firmoCon(nx, k) {
    var r = 0; nx = _nid(nx);
    this._vivos().forEach(function(g) { (g.sl || []).forEach(function(s) { if (r < 1 && s.by === nx) r = gsVerify(s, k) ? 1 : -1; }); });
    return r;
  },
  // ¿Se toma la clave `k` de `nx` que manda `por`?
  tarjetaVale(nx, k, por) {
    var self = this; por = _nid(por);
    return this.firmoCon(nx, k) >= 0 || this._vivos().some(function(g) { return self._isMember(g, nx) && self.isAdminOf(g.id, por); });
  },
  // ¿La clave `k` ocupa el sitio de `antes`? Solo si él firmó con `k` y nunca con `antes`
  tarjetaMejor(nx, k, antes) { return this.firmoCon(nx, antes) < 0 && this.firmoCon(nx, k) > 0; }
};
