// P3·F3 r3: MP4 mínimo VÁLIDO (ftyp + moov{mvhd, trak→stco} + mdat) de un tamaño exacto, sin metadatos (el limpiador no cambia su tamaño).
// Las pruebas de flujo (grupos, «ver una vez», Wi-Fi Direct) mandaban relleno con tipo «video/mp4»: el limpiador (regla de seguridad
// «nunca el original crudo») lo rechaza con razón y no salía HD. Un vídeo real de la cámara sí es un MP4: la prueba debe parecerse.
'use strict';
const be32 = (n) => Buffer.from([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
const box = (type, ...kids) => { const body = Buffer.concat(kids); return Buffer.concat([be32(8 + body.length), Buffer.from(type, 'latin1'), body]); };
function mp4Bytes(total, fill) {
  const ftyp = box('ftyp', Buffer.from('isom'), be32(512), Buffer.from('isomiso2'));
  const moovOf = (off) => box('moov', box('mvhd', Buffer.alloc(100)), box('trak', box('tkhd', Buffer.alloc(84)),
    box('mdia', box('mdhd', Buffer.alloc(24)), box('minf', box('stbl', box('stsd', Buffer.alloc(8)), box('stco', Buffer.alloc(4), be32(1), be32(off)))))));
  const moov = moovOf(0), head = ftyp.length + moov.length + 8;
  if (total <= head) throw new Error('mp4Bytes: tamaño muy chico');
  return Buffer.concat([ftyp, moovOf(head), box('mdat', Buffer.alloc(total - head, fill == null ? 3 : fill))]);
}
module.exports = { mp4Bytes };
