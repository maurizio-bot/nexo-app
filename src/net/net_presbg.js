import { _nid, _utf8, _b64, _plugin } from './net_link_shared.js';
import { e2eSign, e2eMyPublicKey } from '../vault/e2e_crypto.js';
// Métodos de NetLink: lo que la app le entrega al nativo para avisar «estoy en línea» con la app OCULTA (F1 E3; el receptor y su único
// consumidor de cert/is2 viven en net_pres.js _presSigOk; aquí solo se EMITE la certificación).
export const netPresBg = {
  // F1 E3 (diseño «E3», CONF n1–n8): con la app OCULTA el aviso de presencia lo publica el nativo (NetBgPres) con una SUBLLAVE de Keystore
  // que mi identidad certifica aquí: cert = identidad sobre 'nexo-pres-sub|v1|nx|sub|desde|hasta' (≤ 7 días, «desde» siempre creciente: el
  // par rechaza uno menor al último que vio). Se renueva con < 1 día, si cambió mi identidad (Fénix), mi nx o la subllave del teléfono.
  // presK va solo a la memoria del nativo (nunca a disco). Se reenvía cada ≤ 30 min (si el proceso nativo murió, se rearma).
  async _presBgSync() {
    var pl = _plugin();
    if (!pl || typeof pl.netBgPres !== 'function') return;
    var st = this.state || (this.state = {}), now = Date.now(), me = _nid(this.me && this.me()), idp = e2eMyPublicKey();
    // CAMBIOS r3 (validador 20-12): sin identidad o sin contactos (cuenta borrada o movida, Fénix a medias) el nativo no sigue avisando
    // con lo de antes: se le BORRA la config (y se vuelve a certificar cuando haya identidad)
    var cs = typeof this._netContacts === 'function' ? this._netContacts() : [];
    if (!me || !idp || !cs || !cs.length) {
      if (!this._presBgOff) { this._presBgOff = true; this._presBgAt = 0; try { await pl.netBgPres({ borrar: true }); } catch (e) { this._presBgOff = false; } }
      return;
    }
    this._presBgOff = false;
    var c = st.presSub;
    var vale = c && c.nx === me && c.idp === idp && c.hasta - now > 86400000 && c.cert;
    if (vale && this._presBgAt && now - this._presBgAt < 1800000) return;
    var self = this;
    this._presBgAt = now; // una vez a la vez (no reentra)
    try {
      // r3: otra cuenta o identidad (Fénix): lo certificado antes deja de publicarse YA, no al llegar la config nueva
      if (c && (c.nx !== me || c.idp !== idp)) await pl.netBgPres({ borrar: true });
      var r = await pl.netBgPres({});
      var sub = r && r.sub;
      if (!sub) return;
      if (!vale || c.sub !== sub) {
        var desde = Math.max(now, (c && c.nx === me && c.idp === idp ? c.desde + 1 : 0)), hasta = desde + 7 * 86400000 - 60000;
        var sig = await e2eSign(_utf8('nexo-pres-sub|v1|' + me + '|' + sub + '|' + desde + '|' + hasta));
        if (!sig || sig.length !== 64) return;
        c = st.presSub = { nx: me, idp: idp, sub: sub, desde: desde, hasta: hasta, cert: _b64(sig) };
        self._saveState();
      }
      var k = this._presKey();
      await pl.netBgPres({ presK: k.b64, sub: c.sub, cert: c.cert, desde: c.desde, hasta: c.hasta });
    } catch (e) { this._presBgAt = 0; }
  },
};
