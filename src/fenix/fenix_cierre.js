/**
 * fenix_cierre.js (dueño 27-12: «si lo roban, al recuperar la cuenta en otro teléfono la del robado se cierra»). Métodos de FenixEntorno.
 *  - El teléfono nuevo manda su registro de sucesión también a su propio NEXO ID, sellado con la llave de antes: solo lo abre el de siempre.
 *  - El de siempre se cierra SOLO si ese registro pasa la misma prueba que le exige cualquier contacto para cambiar de llave (feCheckRecord): época,
 *    llave de antes, la lista de guardianes que firmó ESTE teléfono y las confirmaciones que esa lista pide; o su propio «sí, soy yo». Un «no fui yo»
 *    de aquí anula las confirmaciones de antes, como en los contactos.
 *  - Cerrada: ni chats ni envíos (src/ui/cuenta_cerrada.js). No se borra nada. «No fui yo» la abre y deshace la recuperación en los contactos; pide
 *    la huella de siempre (una nueva, o quitarla, espera 3 días) o, en un teléfono que nunca la tuvo, el bloqueo de pantalla.
 */
// (sin importar fenix_entorno.js, que importa este: lo que hace falta de allí viene en this._reglas)

var DIA = 86400000, VALE_MS = 30 * DIA, REPITE_MS = 5 * 60000;
var MARCA = 'nexo_cuenta_cerrada'; // para taparla al abrir, antes de leer el disco
function _nid(id) { return (id || '').toString().toLowerCase().trim(); }
export function cierreMarca() { try { return localStorage.getItem(MARCA) || ''; } catch (e) { return ''; } }
function _marca(n) { try { if (n) localStorage.setItem(MARCA, n); else localStorage.removeItem(MARCA); } catch (e) {} }

export const CIERRE = {
  // La recuperación que tiene cerrada esta cuenta aquí ('' = abierta)
  cerrada() { var c = this.claims, ik = this._myIk(); return Object.keys(c).find(function(n) { return c[n].cer && c[n].dec !== 'no' && c[n].old && c[n].old.ik === ik; }) || ''; },
  _cierreDi() {
    var n = this.cerrada();
    if (!n && this._g.hold()) return; // sin poder leer lo guardado no se destapa
    _marca(n);
    try { window.dispatchEvent(new CustomEvent('nexo:cuenta:cerrada', { detail: { n: n } })); } catch (e) {}
  },
  /** ¿Este registro de MI cuenta basta para cerrarla aquí? → true si quedó cerrada */
  async cerrarSi(k, r) {
    var c = this.claims[k], me = this.me(), ik = this._myIk(), now = Date.now();
    if (!c || c.cer || c.dec === 'no') return false;
    var g = this._reglas, yo = { nexoId: me, publicKey: ik, fe: { ep: r.ep - 1 } }, v = this._view({ nexoId: me, publicKey: ik }, this._contacts());
    this.out.forEach(function(x) { if (x.ep === r.ep && x.old === ik) g.veto(yo, x, 'store', now, x.n ? x.n + '|' + x.nik + '|' + x.nsk : null); });
    this.yes.forEach(function(y) { if (y.ep === r.ep && y.old === ik && y.n === r.n && y.nik === r.nw.ik && y.nsk === r.nw.sk) yo.fe.ap = { ep: y.ep, n: y.n, nik: y.nik, nsk: y.nsk, ts: Math.min(y.ts, now) }; });
    v.now = now; v.oldSk = this._mySk();
    var res = await g.mira(r, yo, v);
    c = this.claims[k];
    if (!res.ok || !c || c.dec === 'no') { if (!res.ok) console.log('[FENIX-E] La recuperación de mi cuenta aún no la cierra aquí: ' + res.why); return false; }
    c.k = 'fs'; c.old = r.old; c.nw = r.nw; c.cer = now; if (!c.at) c.at = now;
    await this._save();
    console.warn('[FENIX-E] Mi cuenta se abrió en otro teléfono con las confirmaciones que pide: aquí queda cerrada');
    this._cierreDi();
    return true;
  },
  /** «No fui yo» desde la pantalla cerrada → 'sent:…' (abierta) | 'espera' | 'quitada' | lo que diga veto() */
  async reabrir(n) {
    n = n || this.cerrada();
    if (!n) return 'no_claim';
    this._abre = true; this._huella = '';
    var s;
    try {
      s = await this.veto(n, true);
      // nunca tuvo huella (el nativo lo sabe) o Android sin llave con huella: el bloqueo de pantalla
      if (s === 'no_huella') s = this._huella === 'sin' || !(this._vk() && this.vkPub) ? await this.veto(n) : (this._huella || s);
    } finally { this._abre = false; }
    if (!this.cerrada()) this._cierreDi();
    return s;
  },
  // F-224: mis contactos de confianza con su llave de firma, para pasar la cuenta sin huella (fenix_pasar.js). El nativo cuenta desde cuándo lo son
  confiables() {
    var self = this, list = self._contacts(), nodes = (self.fx && self.fx.state && self.fx.state.nodes) || {};
    return Object.keys(nodes).map(_nid).map(function(g) {
      var c = self._find(list, g), b = c && c.publicKey && !c.pendingKey && !c.pkHearsay && !nodes[g].lost ? self._bundle(g) : null;
      return b && b.sk && b.ik === c.publicKey ? { g: g, pub: b.sk } : null;
    }).filter(Boolean);
  },
  async cuentaConfiables(now) {
    var pl = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE;
    if (!pl || typeof pl.movePaso !== 'function' || now - (this._confAt || 0) < 3600000) return;
    try { if (this.fx && this.fx.init) await this.fx.init(); var l = this.confiables(); if (l.length) { this._confAt = now; await pl.movePaso({ op: 'conf', lista: l }); } } catch (e) {}
  },
  // Teléfono nuevo: mi registro, a mi propio buzón, para el teléfono de antes
  async _avisaViejo(net, now) {
    var m = this.mine, me = this.me();
    if (!m || !m.old || m.old.ik === this._myIk() || now - (this.to['yo|' + me] || 0) < DIA || now - m.ts > VALE_MS) return 0;
    try { await net.sendFenix(me, { k: 'fs', p: m }, m.old.ik); this.to['yo|' + me] = now; return 1; } catch (e) { this.to['yo|' + me] = now - DIA + REPITE_MS; return 0; }
  },
};
