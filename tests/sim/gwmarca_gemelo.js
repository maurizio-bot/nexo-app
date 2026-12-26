// F-192: el gemelo de GwMarca.kt para las pruebas de la app (native_mock.js y gwpaso.js), con el mismo vector (tests/vectores/gw_marca.json).
'use strict';
const C = require('crypto');
const hmac = (k, ...p) => C.createHmac('sha256', k).update(Buffer.concat(p)).digest();
const num = (n) => { const b = Buffer.alloc(4); b.writeInt32BE(n); return b; };
const semilla = (id) => (String(id || '').trim() ? hmac(Buffer.from(id), Buffer.from('nexo-marca-v1')) : null);
const marcaT = (k, dia) => hmac(k, Buffer.from('t'), num(dia)).subarray(0, 16);
const marca = (k, t, dia) => hmac(k, Buffer.from('m'), t, num(dia)).subarray(0, 16);
const ata = (op, a, b) => Buffer.concat([Buffer.from('nexo-gw-marca-v1|' + op + '|'), a, b]);
const sella = (z, at, dato, dia) => { const iv = C.randomBytes(12), c = C.createCipheriv('aes-256-gcm', hmac(z, at), iv); c.setAAD(at); return Buffer.concat([iv, c.update(Buffer.concat([dato, num(dia)])), c.final(), c.getAuthTag()]).toString('base64'); };
const abre = (z, at, s) => {
  try {
    const x = Buffer.from(String(s), 'base64'); if (x.length !== 48) return null;
    const c = C.createDecipheriv('aes-256-gcm', hmac(z, at), x.subarray(0, 12)); c.setAAD(at); c.setAuthTag(x.subarray(32));
    const p = Buffer.concat([c.update(x.subarray(12, 32)), c.final()]); return { m: p.subarray(0, 16), dia: p.readInt32BE(16) };
  } catch (e) { return null; }
};
const llave = () => { const e = C.createECDH('prime256v1'); return { e, pub: e.generateKeys() }; };
const limpio = (e) => String(e || '').toLowerCase().replace(/[:-]/g, '');
class Saludos {
  constructor() { this.pide = new Map(); this.presta = new Map(); }
  pregunta(en) { en = limpio(en); if (!this.pide.has(en)) this.pide.set(en, llave()); return this.pide.get(en).pub.toString('base64'); }
  ofrece(k, en, e, dia) {
    en = limpio(en); if (!k) return null;
    const s = this.presta.get(en) || Object.assign(llave(), { marca: '', dia: 0 });
    try { s.suya = Buffer.from(String(e), 'base64'); s.z = s.e.computeSecret(s.suya); } catch (x) { return null; }
    this.presta.set(en, s); return { e: s.pub.toString('base64'), t: sella(s.z, ata('a', s.suya, s.pub), marcaT(k, dia), dia) };
  }
  responde(k, en, e, t, hoy, otro = hoy) {
    const y = this.pide.get(limpio(en)); if (!k || !y) return null;
    let z, suya; try { suya = Buffer.from(String(e), 'base64'); z = y.e.computeSecret(suya); } catch (x) { return null; }
    const a = abre(z, ata('a', y.pub, suya), t); if (!a || (a.dia !== hoy && a.dia !== otro)) return null;
    return { quien: a.m.toString('hex'), d: sella(z, ata('m', y.pub, suya), marca(k, a.m, a.dia), a.dia) };
  }
  recibe(en, d, hoy) { const s = this.presta.get(limpio(en)), a = s && abre(s.z, ata('m', s.suya, s.pub), d); if (!a || a.dia !== hoy) return false; if (s.marca && s.dia === hoy) return s.marca === a.m.toString('hex'); s.marca = a.m.toString('hex'); s.dia = hoy; return true; }
  de(en, hoy) { const s = this.presta.get(limpio(en)); return s && s.marca && s.dia === hoy ? s.marca : null; }
  olvida(en) { this.pide.delete(limpio(en)); this.presta.delete(limpio(en)); }
}
/** Lo que contesta gwRecip a las operaciones de la marca (GwRecipHome.kt). t = { androidId, saludos, dia, otro: el de al lado, si es casi medianoche } */
function marcaOp(t, o) {
  const k = semilla(t.androidId), s = t.saludos || (t.saludos = new Saludos()), en = o.enlace;
  if (o.op === 'marcaPide') return k ? { e: s.pregunta(en) } : {};
  if (o.op === 'marcaOfrece') return s.ofrece(k, en, o.e, t.dia) || {};
  if (o.op === 'marcaResponde') return s.responde(k, en, o.e, o.d, t.dia, t.otro) || {};
  if (o.op === 'marcaOye') s.recibe(en, o.d, t.dia);
  const m = s.de(en, t.dia); return m ? { marca: m } : {};
}
module.exports = { semilla, marcaT, marca, Saludos, marcaOp };
