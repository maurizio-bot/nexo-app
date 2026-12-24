// F-145: para las pruebas con reloj simulado. El cifrado (WebCrypto) acaba en el bucle REAL: avanzar el reloj tras «1 ms de verdad» lo dejaba a
// medias en una máquina cargada (o lenta) y lo que venía detrás caía en otro minuto simulado. Aquí se espera al hecho: que no quede ninguna
// operación de cifrado en marcha ni ninguna que empiece a continuación.
// CIFRA_LENTA=<ms>: cada operación tarda eso de más (la máquina cargada, siempre igual): la prueba debe dar lo mismo.
'use strict';
const C = globalThis.crypto || require('crypto').webcrypto;
const realST = setTimeout, LENTA = Number(process.env.CIFRA_LENTA) || 0;
let vivas = 0, hechas = 0;
['digest', 'encrypt', 'decrypt', 'sign', 'verify', 'importKey', 'exportKey', 'deriveBits', 'deriveKey', 'generateKey', 'wrapKey', 'unwrapKey'].forEach((n) => {
  const de = C.subtle[n];
  if (typeof de !== 'function') return;
  const fin = () => { vivas--; hechas++; };
  Object.defineProperty(C.subtle, n, { configurable: true, writable: true, value(...a) {
    vivas++;
    let p; try { p = de.apply(C.subtle, a); } catch (e) { fin(); throw e; }
    if (LENTA) p = Promise.resolve(p).finally(() => new Promise((ok) => realST(ok, LENTA)));
    return p.then((v) => { fin(); return v; }, (e) => { fin(); throw e; });
  } });
});
// Resuelve cuando pasan 3 vueltas del bucle real sin ninguna operación en marcha
async function quieto() {
  for (let calma = 0; calma < 3;) { const h = hechas; await new Promise((r) => (vivas ? realST(r, 1) : setImmediate(r))); calma = vivas || hechas !== h ? 0 : calma + 1; }
}
module.exports = { quieto };
