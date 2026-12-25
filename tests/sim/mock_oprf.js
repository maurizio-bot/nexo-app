// Réplica de plugins/nexo-ble/.../FenixOprf.kt (seguridad 07-12): la llave EC P-256 del guardián en el Keystore, por cuenta custodiada.
// Igual que en Android: la privada NO sale (ningún método la devuelve; vive en self.keystore, fuera de los archivos de la app), la de
// fxOprfEvaluar es un ECDH que devuelve SOLO la x de k·B (lo que da KeyAgreement «ECDH» del AndroidKeyStore), la llave sobrevive a
// reiniciar la app y se pierde con «borrar datos» (opts.sinOprf = Android < 12, sin PURPOSE_AGREE_KEY → { disponible: false }).
// P-24: como el Kotlin, la llave se crea con los usos que pide el JS (setMaxUsageCount) y contesta lim; cada evaluación gasta uno y al
// agotarlos el chip la rechaza; una llave sin límite no se evalúa (se borra).
'use strict';
const nodeCrypto = require('crypto');
function oprfApi(self, wrap) {
  self.keystore = self.keystore || new Map(); // alias → privada (hex); el JS no la ve
  self.oprfStats = self.oprfStats || { evaluadas: 0, creadas: 0, borradas: 0 };
  self.keyUsos = self.keyUsos || new Map(); // alias → usos que quedan (los cuenta el chip, fuera de los archivos)
  const lat = (fn) => setTimeout(fn, 5);
  const ok = () => !self.opts.sinOprf;
  const ecdh = (alias) => { const e = nodeCrypto.createECDH('prime256v1'); e.setPrivateKey(Buffer.from(self.keystore.get(alias), 'hex')); return e; };
  return {
    // FenixOprf.kt fxTiempo: tiempo desde que arrancó el teléfono y qué arranque es; cambiar la fecha no lo mueve (self.reloj: la prueba lo adelanta)
    fxTiempo: wrap('fxTiempo', (c) => { const r = self.reloj = self.reloj || { ms: 1000, arranque: 1 }; c.resolve({ ms: r.ms, arranque: r.arranque }); }),
    fxOprfInfo: wrap('fxOprfInfo', (c) => lat(() => c.resolve({ disponible: ok(), sb: false }))),
    fxOprfLlave: wrap('fxOprfLlave', (c, a) => {
      if (!ok()) return lat(() => c.reject('Android < 12: sin PURPOSE_AGREE_KEY'));
      const alias = String(a.alias || ''); if (!alias) return c.reject('alias requerido');
      // Kotlin 14-12 (soloLeer): usos que le quedan en el chip, sin crearla
      if (a.soloLeer === true) return lat(() => c.resolve(self.keystore.has(alias) ? { existe: true, quedan: self.keyUsos.get(alias) || 0 } : { existe: false }));
      if (!self.keystore.has(alias)) {
        const usos = Number(a.usos);
        if (!(Number.isInteger(usos) && usos >= 2 && usos <= 100)) /* FenixOprf.kt: 2..100 */ return lat(() => c.reject('usos no válidos'));
        const e = nodeCrypto.createECDH('prime256v1'); e.generateKeys(); self.keystore.set(alias, e.getPrivateKey('hex').padStart(64, '0')); self.keyUsos.set(alias, usos); self.oprfStats.creadas++;
      }
      lat(() => c.resolve({ pub: ecdh(alias).getPublicKey('hex', 'uncompressed'), sb: false, lim: (self.keyUsos.get(alias) || 0) > 0, quedan: self.keyUsos.get(alias) || 0 }));
    }),
    fxOprfEvaluar: wrap('fxOprfEvaluar', (c, a) => {
      const alias = String(a.alias || '');
      if (!ok() || !self.keystore.has(alias)) return lat(() => c.reject('sin llave'));
      if (!((self.keyUsos.get(alias) || 0) > 0)) { self.keystore.delete(alias); self.keyUsos.delete(alias); return lat(() => c.reject('sin usos o sin límite')); }
      self.keyUsos.set(alias, self.keyUsos.get(alias) - 1);
      try { const x = ecdh(alias).computeSecret(Buffer.from(String(a.punto || ''), 'hex')); self.oprfStats.evaluadas++; lat(() => c.resolve({ x: x.toString('hex') })); } catch (e) { lat(() => c.reject('punto no válido')); }
    }),
    fxOprfBorrar: wrap('fxOprfBorrar', (c, a) => { self.keyUsos.delete(String(a.alias || '')); if (self.keystore.delete(String(a.alias || ''))) self.oprfStats.borradas++; lat(() => c.resolve({ ok: true })); }),
  };
}
module.exports = { oprfApi };
