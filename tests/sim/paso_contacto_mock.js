// Gemelo de PasoContacto.kt (y de movePasoImpl) para las pruebas: pasar la cuenta sin huella con un contacto de confianza. tel.ahora(): reloj de encendido
'use strict';
const cr = require('crypto');
const DIA3 = 3 * 86400000, VALE = 10 * 60000, PERMISO = 5 * 60000;
const cod = (a) => [a.ip, a.port, a.id, a.token, a.key].join('|'), hue = (x) => cr.createHash('sha256').update(x).digest('hex');
async function buena(pub, sig, texto) {
  try {
    const k = await cr.webcrypto.subtle.importKey('raw', Buffer.from(pub, 'base64'), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    return await cr.webcrypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k, Buffer.from(sig, 'base64'), Buffer.from(texto));
  } catch (e) { return false; }
}
class Paso {
  constructor(ahora) { this.ahora = ahora || Date.now; this.conf = {}; this.fuera(); }
  fuera() { this.pin = -1; this.pide = null; this.para = ''; this.listo = -1; }
  pinBien() { this.fuera(); this.pin = this.ahora(); }
  gasta(a) { const t = this.ahora(), h = this.para, l = this.listo; this.para = ''; this.listo = -1; return l >= 0 && t - l <= PERMISO && !!h && h === hue(cod(a)); }
  async op(a) {
    const t = this.ahora();
    if (a.op === 'conf') {
      const c = {}, falta = {};
      (a.lista || []).forEach((x) => { const v = this.conf[x.g]; c[x.g] = v && v.pub === x.pub ? { pub: x.pub, ya: v.ya, lleva: v.lleva + Math.max(0, t - v.visto), visto: t } : { pub: x.pub, lleva: 0, visto: t }; falta[x.g] = Math.max(0, DIA3 - c[x.g].lleva); });
      this.conf = c; return { falta };
    }
    if (a.op === 'pide') {
      this.pide = null; this.listo = -1; this.para = ''; const c = this.conf[a.g];
      if (this.pin < 0 || t - this.pin > VALE || !c || c.lleva < DIA3 || !a.yo || a.g === a.yo) return { ok: false };
      this.pide = { yo: a.yo, g: a.g, pub: c.pub, n: cr.randomBytes(16).toString('hex'), h: hue(cod(a)), desde: t }; return { ok: true, n: this.pide.n, h: this.pide.h };
    }
    if (a.op === 'si') {
      const p = this.pide;
      if (!p || a.n !== p.n || t - p.desde > VALE || !(await buena(p.pub, a.sig, ['NEXO-FE-PASAR', 1, 'si', p.yo, p.g, p.n, p.h, a.ts].join('|'))) || this.pide !== p) return { ok: false };
      this.pide = null; this.pin = -1; this.para = p.h; this.listo = t; return { ok: true };
    }
    this.fuera(); return { ok: true };
  }
}
module.exports = { Paso };
