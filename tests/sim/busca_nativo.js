// F-165/F-166: la parte nativa de «buscar por correo o número», de mentira, para probar la app: el contrato de src/ui/busca_puerto.js con los mensajes de
// verdad (src/core/busca_formato.js). [Red]: lo que hay entre los teléfonos. El disco (n.disco) sobrevive a cerrar la app; los relés, el chip y Google, de mentira.
// La de verdad se prueba en Kotlin (Busca*Test).
'use strict';
const crypto = require('crypto');
const { importSrc } = require('./srcmod');
const b64 = (u) => Buffer.from(u).toString('base64'), un = (s) => new Uint8Array(Buffer.from(s, 'base64')), hex = (u) => Buffer.from(u).toString('hex'), azar = (n) => new Uint8Array(crypto.randomBytes(n));
const b64url = (x) => Buffer.from(x).toString('base64url');
const hoy = () => new Date().toISOString().slice(0, 10);

/** Google, de mentira: firma testigos y dice sus llaves. */
class Google {
  constructor() { this.aud = 'nexbeat.prueba'; this.par = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }); this.kid = 'g1'; this.da = true; }
  llaves() { return this.da ? [Object.assign(this.par.publicKey.export({ format: 'jwk' }), { kid: this.kid })] : []; }
  async testigo(correo, k64) {
    const C = await importSrc('core/correo_google.js'), s = Math.floor(Date.now() / 1000);
    const t = b64url(JSON.stringify({ alg: 'RS256', kid: this.kid })) + '.' + b64url(JSON.stringify({ iss: 'https://accounts.google.com', aud: this.aud, email: correo, email_verified: true, nonce: C.correoNonce(k64), iat: s, exp: s + 3600 }));
    return t + '.' + b64url(crypto.sign('RSA-SHA256', Buffer.from(t), this.par.privateKey));
  }
}
class Red { constructor() { this.n = []; this.google = new Google(); }
  async llega(buz, contenido) { for (const x of this.n) await x._llega(buz, contenido); } }

class BuscaNativo {
  constructor(red, phone) {
    this.red = red; this.phone = phone; red.n.push(this); this.pedidos = []; this.avisos = []; this.vivo = () => true;
    this.disco = { secreto: azar(32), busquedas: [], tratos: {}, a: 1, en: 0, ficha: { nombre: '', fotos: [] }, bases: {}, mio: {} }; this.bor = {};
    this.elige = {}; // lo que la persona escogería en la hoja de Google
    const orig = phone.plugin.bind(phone); phone.plugin = () => Object.assign(orig(), { buscaGente: (o) => this.pide(o) });
  }
  _avisa() { if (this.vivo()) this.phone.emit('buscaGente', {}); }
  async pide(o) {
    this.pedidos.push(o); const F = this.F || (this.F = await importSrc('core/busca_formato.js')), P = this.P || (this.P = (await import(require('url').pathToFileURL(require('path').join(__dirname, '.deps/node_modules/@noble/curves/nist.js')).href)).p256), D = this.disco;
    const l = Object.entries(D.tratos), guarda = (ref, x) => { D.tratos[ref] = JSON.parse(JSON.stringify(x)); };
    switch (o.que) {
      case 'estado': return { chip: true, pais: 'MX', correo: !!D.mio.correo, numero: !!D.mio.numero, mio: D.mio };
      case 'elige': if (o.clase === 'correo' && this.por) return { ok: false, por: this.por }; if (!this.elige[o.clase]) return { ok: false }; if (D.mio[o.clase] !== this.elige[o.clase]) delete D.bases[o.clase]; D.mio[o.clase] = this.elige[o.clase]; return { ok: true };
      case 'ajustes': Object.assign(D, { a: o.a === 0 ? 0 : 1, en: o.en === 1 ? 1 : 0, ficha: o.ficha || D.ficha, bases: o.bases || D.bases }); return { ok: true };
      case 'busca': { const mes = hoy().slice(0, 7); if (o.mes !== mes) return { como: 'otro mes', mes }; const ya = D.busquedas.find((b) => b.base === o.base); if (ya) return { como: 'ya', rid: ya.rid };
        const b = { rid: hex(azar(16)), clase: o.clase, valor: o.valor, base: o.base, hay: [] }; D.busquedas.unshift(b);
        for (const x of this.red.n) if (x !== this && ((x.disco.bases[o.clase] || {})[mes]) === o.base && x.disco.a) {
          const pu = F.puerta(x.disco.secreto, o.clase, hoy());
          b.hay.push(Object.assign({ n: b.hay.length + 1, pb: b64(pu.pb), pk: b64(pu.pk), bol: b64(F.boleto(x.disco.secreto, o.clase, hoy(), new Uint8Array(Buffer.from(b.rid, 'hex')))) }, { nombre: x.disco.ficha.nombre, foto: x.disco.ficha.fotos[0] || '' })); }
        return { como: 'nueva', rid: b.rid, mes }; }
      case 'lista': return { l: D.busquedas.map((b) => ({ rid: b.rid, clase: b.clase, valor: b.valor, hay: b.hay.map((h) => ({ n: h.n, nombre: h.nombre, foto: h.foto, enviada: !!D.tratos[`m-${b.rid}-${h.n}`] })) })) };
      case 'cierra': D.busquedas = D.busquedas.filter((b) => b.rid !== o.rid); return {};
      case 'manda': { const b = D.busquedas.find((x) => x.rid === o.rid), h = b && b.hay.find((x) => x.n === o.n), ref = `m-${o.rid}-${o.n}`; if (!h) return { ok: false }; if (D.tratos[ref]) return { ok: true };
        const skA = azar(32), pu = { pb: un(h.pb), pk: un(h.pk) }, m = { v: 1, rid: b64(Buffer.from(b.rid, 'hex')), bol: h.bol, ts: Math.floor(Date.now() / 1000), id: F.idDeLlave(o.k), k: o.k, nombre: F.cortaNombre(o.nombre), foto: o.foto, pkA: b64(P.getPublicKey(skA, false)), buzA: b64(azar(32)) };
        this.bor[ref] = async (sg) => { const c = await F.solicitudCierra(Object.assign({}, m, { sg }), pu, { e: P.utils.randomSecretKey(), iv: azar(12) }); guarda(ref, { clase: b.clase, valor: b.valor, skA: b64(skA), buzA: m.buzA, claro: c.claro }); return [h.pb, c.contenido]; };
        return { ref, dato: b64(F.solicitudFirma(m, pu)) }; }
      case 'acepta': { const q = l.reverse().find(([r, x]) => r[0] === 'o' && x.k === o.suK && !x.si); if (!q) return { ok: false, falta: 'solicitud' };
        const [ref, x] = q, jwt = x.clase === 'correo' ? (this.sinTestigo ? null : await this.red.google.testigo(this.mienteCorreo || D.mio.correo, o.k)) : ''; if (jwt === null) return { ok: false, falta: 'testigo' };
        const m = { v: 1, ts: Math.floor(Date.now() / 1000), id: F.idDeLlave(o.k), k: o.k, nombre: F.cortaNombre(o.nombre), jwt };
        this.bor[ref] = async (sg) => { const c = await F.aceptacionCierra(Object.assign({}, m, { sg }), x.claro, { e: P.utils.randomSecretKey(), iv: azar(12) }); guarda(ref, Object.assign({}, x, { si: 1 })); return [JSON.parse(x.claro).buzA, c]; };
        return { ref, dato: b64(F.aceptacionFirma(m, x.claro)) }; }
      case 'firma': { const f = this.bor[o.ref]; if (!f) return { ok: false }; try { const [buz, c] = await f(o.sg); delete this.bor[o.ref]; setTimeout(() => this.red.llega(buz, c), 0); return { ok: true }; } catch (e) { return { ok: false }; } }
      case 'llegadas': return { l: l.filter(([r, x]) => (r[0] === 'o' ? !x.vista && !x.si : x.llego)).map(([ref, x]) => { const y = x.llego || JSON.parse(x.claro); return { ref, acepta: !!x.llego, clase: x.clase, valor: x.valor || '', id: y.id, k: y.k, nombre: y.nombre, foto: y.foto || '', jwt: y.jwt || '', ts: y.ts }; }) };
      case 'recogido': { const x = D.tratos[o.ref]; if (x) { if (x.llego) { delete x.llego; delete x.skA; } else x.vista = 1; } return { ok: true }; }
      case 'google': return { aud: this.red.google.aud, keys: this.red.google.llaves() };
    }
    return {};
  }
  /** Lo que trae el relé: también con la app detrás o cerrada. */
  async _llega(buz, contenido) {
    const D = this.disco, F = this.F || (this.F = await importSrc('core/busca_formato.js'));
    for (const clase of ['correo', 'numero']) { const pu = F.puerta(D.secreto, clase, hoy()); if (b64(pu.pb) !== buz) continue;
      const m = await F.solicitudAbre(contenido, { secreto: D.secreto, clase, dia: hoy(), ahora: Date.now() }); if (!m) return;
      const ref = 'o-' + hex(un(m.bol)); if (D.tratos[ref]) return; D.tratos[ref] = { clase, k: m.k, claro: m.claro }; this.avisos.push('pide ' + m.nombre); return this._avisa(); }
    for (const x of Object.values(D.tratos)) if (x.buzA === buz && x.skA) { const m = await F.aceptacionAbre(contenido, { claro: x.claro, skA: un(x.skA) }, Date.now()); if (!m) return;
      x.llego = { id: m.id, k: m.k, nombre: m.nombre, jwt: m.jwt, ts: m.ts }; this.avisos.push('acepta ' + m.nombre); return this._avisa(); }
  }
}
module.exports = { Red, BuscaNativo };
