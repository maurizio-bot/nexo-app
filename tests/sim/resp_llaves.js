// F-233: gemelo de RespLlaves.kt para el simulador (el Kotlin de verdad: RespLlavesTest, con llaves del e2e_ratchet.js real).
'use strict';
const nc = require('crypto');
class RespLlaves {
  constructor() { this.o = { c: {}, g: {} }; this.usadas = []; }
  quedan() { const r = {}, now = Date.now(); Object.values(this.o.c).forEach((x) => { x.es = x.es.filter((e) => now - e.t <= 7 * 86400e3); }); Object.keys(this.o.c).forEach((nx) => { const x = this.o.c[nx]; r[nx] = { ik: x.ik, sid: x.sid, n: x.es.length, t: x.es.length ? Math.min(...x.es.map((e) => e.t)) : 0 }; }); return r; }
  pon(n) {
    const c = {};
    Object.keys(n.c || {}).slice(0, 200).forEach((nx) => { const x = n.c[nx], a = this.o.c[nx], v = a && x.nuevo !== 1 && a.ik === x.ik && a.sid === x.sid && (x.ad === undefined || a.ad === x.ad) ? a : null, es = [];
      (v ? v.es : []).concat(x.mas || []).forEach((e) => { if (es.length < 12 && !es.some((y) => y.h === e.h)) es.push(e); }); c[nx] = { ik: x.ik, sid: x.sid, ad: x.ad || (v && v.ad) || '', wk: x.wk, mf: x.mf, es }; });
    this.o = { yo: n.yo, nom: n.nom, leer: n.leer, c, g: n.g || {} };
  }
  static cifra(k, h, ad, fuera, t) {
    const o = Buffer.from(nc.hkdfSync('sha256', Buffer.from(k, 'base64'), Buffer.alloc(32), 'NEXO-MK-v2', 44)), b = Buffer.from(t), n = b.length + 1; let l = Math.ceil(n / 160) * 160;
    if (n > 4096) { const e = Math.floor(Math.log2(n)), m = Math.pow(2, e - Math.floor(Math.log2(e)) - 1) - 1; l = (n + m) & ~m; }
    const pt = Buffer.alloc(l); b.copy(pt); pt[b.length] = 0x80; const c = nc.createCipheriv('aes-256-gcm', o.subarray(0, 32), o.subarray(32)); c.setAAD(Buffer.from('NEXO2|' + ad + '|' + h + '|' + fuera));
    return 'E2:' + h + ':' + Buffer.concat([c.update(pt), c.final(), c.getAuthTag()]).toString('base64');
  }
  sella(r, now, vale, firma) {
    const { yo, nom, c } = this.o, g = /^gr/.test(r.chat) ? this.o.g[r.chat] : null;
    if (r.no || !yo || !nom || r.t.length > 4000 || (/^gr/.test(r.chat) && !g)) return null;
    const para = g ? g.to : [r.chat], van = para.filter((nx) => vale(nx) && c[nx] && c[nx].es.length); if (!van.length) return null;
    const t = g ? JSON.stringify(Object.assign({}, g.e, { i: r.id, c: r.t })) : r.t, a = yo.toLowerCase();
    const items = van.map((nx) => {
      const x = c[nx], e = x.es.shift(), id = g ? r.id + '_' + nx.slice(2) : r.id; if (this.usadas.includes(e.k)) throw new Error('LLAVE REPETIDA'); this.usadas.push(e.k);
      const s = { v: 1, type: 'chat', from: yo, to: '', ts: now, seq: e.q, msgId: id, payload: { text: RespLlaves.cifra(e.k, e.h, x.ad, a + '|' + nx + '|' + id, t), senderNexoId: yo, senderName: nom, timestamp: now }, ss: 1, nt: 1 };
      if (g) s.g = r.chat; s.dn = nx; s.nf = firma(nx, ['nom', id, a, nx, nom].join('|')); s.sl = firma(nx, 'msg|' + id + '|' + a + '|' + nx);
      s.s2 = firma(nx, ['msg2', 'm', id, a, nx, '', 0, 0, 0, '', s.g || '', '', '', nc.createHash('sha256').update(s.payload.text).digest('hex')].join('|'));
      return { id, nx, p: JSON.stringify(s), at: r.at, wk: x.wk || '', mf: x.mf || '', rl: [] };
    });
    return { items, entera: items.length === para.length };
  }
}
module.exports = { RespLlaves };
