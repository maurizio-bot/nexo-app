// net_lento.js — F-102: con internet muy lento, ¿una respuesta que no llega hace cola en la línea del teléfono o la conexión está muerta? Métodos de NetLink.
var OCUPA_B = 4096, OCUPA_MAX_MS = 60000, SUBE_MIN_BPS = 4096, SUBE_TAPA_MS = 30000;
export var SUBE_MAX_MS = 90000;

export const netLento = {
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
      rs.forEach(function(r) { if ((r._subeN || 0) > 0 || (r._rxB || 0) - (bs.get(r) || 0) >= OCUPA_B) propia = true; bs.set(r, r._rxB || 0); });
      if (!si || propia) return si;
      var otros = Array.from(self.relays.values()).filter(function(r) { return r.open && r.ws && !r.gw && !(r._subeN > 0) && rs.indexOf(r) < 0; });
      if (otros.some(function(r) { return (r.sacaAt || 0) >= t0; })) return false;
      if (!pedido && otros.length) { pedido = true; self._sendProbe(otros.slice(0, 2), t0, function() {}); }
      return true;
    };
  },
  // Lo que tarda en confirmarse lo siguiente: las copias de UN trozo (los demás van detrás), a la cuarta parte del último ritmo visto (sin ninguno, o si
  // lo último falló, a SUBE_MIN_BPS). Contar todo lo que hay en vuelo tapaba un minuto una conexión muerta con una foto a medias.
  _subeTarda() { return Math.min(SUBE_MAX_MS, Math.round((this._subeP || 0) * 1000 / Math.max(SUBE_MIN_BPS, (this._subeRitmo || 0) / 4))); },
  _subiendo() { return (this._subeB || 0) > 0 && Date.now() - this._subeAv < Math.min(SUBE_TAPA_MS, this._subeTarda()); },
};
