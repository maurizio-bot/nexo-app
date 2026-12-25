// F-170: relés que solo admiten UNA identificación (NIP-42) por conexión. Métodos de NetLink; los usa net_relays.js (_auth).
// Diagnósticos S23 y S24 24-12 y código de strfry 3e54537 y 93f8692 (los que anuncian nos.lol y nostr.mom). CAUSA de los «too many auth attempts»
// que ninguna pausa quitaba: esos relés aceptan UNA clave por conexión (a otra: «already authenticated as different pubkey») y desde la 21.ª de
// esa conexión rechazan todas hasta que se cierre. Y leer no lo piden: firmar con las demás no servía de nada, y mientras se «esperaba» no se les
// pedían las etiquetas nuevas. Al que lo dice se le firma una por conexión y otra de sonda (si la acepta, vuelve a ser como los demás). Se recuerda
// 7 días y lo sabe la parte nativa (`una`). Las que no se firman cuentan como vistas por el relé (authP): SEG-3 sigue igual.
import { _relayHost } from './net_link_shared.js';
export var AUTH_UNA = /already authenticated as (a )?different/i;
var UNA_KEY = 'nexo_una_id', UNA_MS = 7 * 86400000, UNA_POR = 2;

export const netUna = {
  _unaMapa() {
    if (this._una) return this._una;
    var m = {}, now = Date.now();
    try { var o = JSON.parse(localStorage.getItem(UNA_KEY) || '{}'); Object.keys(o).forEach(function(u) { if (o[u] <= now && now - o[u] < UNA_MS) m[u] = o[u]; }); } catch (e) {}
    return (this._una = m);
  },
  _unaGuarda() { try { localStorage.setItem(UNA_KEY, JSON.stringify(this._una || {})); } catch (e) {} },
  _unaId(r) { var t = r && this._unaMapa()[r.realUrl || r.url]; return !!t && Date.now() - t < UNA_MS; },
  _unaAprende(url, r) {
    if (r.gw || this._unaId(r)) return; // por un puente contesta el vecino: lo que diga no vale para ese relé
    this._unaMapa()[url] = Date.now(); this._unaGuarda();
    console.log('[NET] Relé ' + _relayHost(url) + ' solo admite una identificación por conexión: no se le mandan más'); // i18n-ok: registro
    r.authLim = null; r.loteMas = false; r.loteAt = 0;
    var on = this._tagsOn(r).p; // si espera una conexión nueva porque sobra alguna (SEG-3), sigue esperándola
    if (this._enEspera(r) && !Array.from(r.authP).some(function(p) { return on.indexOf(p) < 0; })) { this._authSuelta(r); r.needSub = false; this._subscribe(r, 0, true); }
  },
  // De las que tocaría firmar, las que se firman aquí. Solo mira: si hay que esperar la tanda no se gasta nada (antes esa conexión se quedaba sin firmar)
  _unaRecorta(r, l) { return this._unaId(r) ? l.slice(0, Math.max(0, UNA_POR - (r.unaN || 0))) : l; },
  // Se firman ya n de esas
  _unaCuenta(r, l, n) {
    if (!this._unaId(r)) return;
    r.unaN = (r.unaN || 0) + n; l.forEach(function(p) { r.authP.add(p); r.authIn.add(p); });
  },
  // Aceptó la de sonda: ya admite varias. Las que no se firmaron, ahora
  _unaOlvida(url, r) {
    if (r.gw) { r.needSub = true; this._authFin(r); return; } // lo aceptó el vecino que hace de puente: no dice nada del relé de verdad
    delete this._unaMapa()[r.realUrl || url]; this._unaGuarda();
    r.authIn = new Set(r.authOk); r.needSub = true; this._auth(url, r, r.authCh);
  },
  _unaBg() { var m = this._unaMapa(), now = Date.now(); return Object.keys(m).filter(function(u) { return now - m[u] < UNA_MS; }); }, // para la parte nativa
};
