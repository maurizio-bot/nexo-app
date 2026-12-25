// F-170: relés que solo admiten UNA identificación (NIP-42) por conexión. Métodos de NetLink; los usa net_relays.js (_auth).
import { _relayHost } from './net_link_shared.js';
export var AUTH_UNA = /already authenticated as (a )?different/i;
var UNA_KEY = 'nexo_una_id', UNA_MS = 7 * 86400000;

export const netUna = {
  // F-170 (diagnósticos S23 y S24 24-12; código de strfry 3e54537 y 93f8692, los que anuncian nos.lol y nostr.mom). CAUSA de los «too many auth
  // attempts» que ninguna pausa quitaba: esos relés aceptan UNA clave por conexión (a otra: «already authenticated as different pubkey») y desde
  // la 21.ª de esa conexión rechazan todas hasta que se cierre. Y leer no lo piden: identificarse no servía de nada, y mientras se «esperaba»
  // no se les pedían las etiquetas nuevas. Al que lo dice no se le firma más; se recuerda 7 días (y lo sabe la parte nativa: `una`). Si exige
  // identificarse para leer (CLOSED auth-required), una por conexión y otra de sonda: si la acepta, vuelve a ser como los demás.
  _unaMapa() {
    if (this._una) return this._una;
    var m = {}, now = Date.now();
    try { var o = JSON.parse(localStorage.getItem(UNA_KEY) || '{}'); Object.keys(o).forEach(function(u) { if (o[u] && o[u].at <= now && now - o[u].at < UNA_MS) m[u] = { at: o[u].at, pide: !!o[u].pide }; }); } catch (e) {}
    return (this._una = m);
  },
  _unaGuarda() { try { localStorage.setItem(UNA_KEY, JSON.stringify(this._una || {})); } catch (e) {} },
  _unaId(r) { var u = r && (r.realUrl || r.url), x = u && this._unaMapa()[u]; return x && Date.now() - x.at < UNA_MS ? x : null; },
  _unaAprende(url, r) {
    var u = r.realUrl || url; if (this._unaId(r)) return;
    this._unaMapa()[u] = { at: Date.now(), pide: r.authPide === r.ws }; this._unaGuarda();
    console.log('[NET] Relé ' + _relayHost(u) + ' solo admite una identificación por conexión: no se le mandan más'); // i18n-ok: registro
    r.authLim = null; r.loteMas = false; r.loteAt = 0;
    if (this._enEspera(r)) { this._authSuelta(r); r.needSub = false; this._subscribe(r, 0, true); }
  },
  // Exige identificarse para leer
  _unaExige(url, r) {
    r.authPide = r.ws; var x = this._unaId(r); if (!x) return;
    if (r.authP && r.authWs === r.ws && r.authP.size) return;
    x.pide = true; this._unaGuarda(); if (r.challenge) this._auth(url, r, r.challenge);
  },
  // Para la parte nativa: { url: 1 no se identifica, 2 una por conexión }
  _unaBg() { var m = this._unaMapa(), o = {}, now = Date.now(); Object.keys(m).forEach(function(u) { if (now - m[u].at < UNA_MS) o[u] = m[u].pide ? 2 : 1; }); return o; },
};
