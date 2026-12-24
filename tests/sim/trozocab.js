// F-149: la suma de la cabecera del primer trozo (kc) es la misma en la app, en Kotlin (TrozosBtTest) y en el gemelo del simulador; si falta un pedazo de
// cualquier campo se nota, y un trozo de una versión anterior (sin kc) vale como siempre. Uso: node trozocab.js <dir_build>
'use strict';
const { importSrc } = require('./srcmod');
(async () => {
  const S = await importSrc('ui/ble_ack_shared.js'), { sumaCab } = require('./trozos_salida'), { casos } = require('../vectores/trozo_cabecera.json'), mal = [];
  for (const c of casos) {
    if (S._headCheck(c.o) !== c.kc) mal.push('app: ' + c.n);
    if (sumaCab(c.o) !== c.kc) mal.push('gemelo: ' + c.n);
    const o = Object.assign({}, c.o, { kc: c.kc }); o.k = S._chunkCheck(o);
    if (S._chunkBad(o)) mal.push('entero y lo da por dañado: ' + c.n);
    for (const k of Object.keys(o)) if (typeof o[k] === 'string' && o[k].length > 1 && ['a', 'ra'].indexOf(k) < 0 && !S._chunkBad(Object.assign({}, o, { [k]: o[k].slice(0, -1) }))) mal.push('le falta un pedazo de ' + k + ' y no lo nota: ' + c.n);
    const v = Object.assign({}, o); delete v.kc; if (S._chunkBad(v)) mal.push('de una versión anterior: ' + c.n);
  }
  // El primer trozo de verdad: empieza como siempre (por ese comienzo lo reconocen el cupo de los relés y la escucha sin la app), con su suma detrás
  const { ChatStream } = await importSrc('ui/chat_stream.js'), { NetLink } = await importSrc('net/net_link.js');
  const t = ChatStream.prototype._buildChunk.call({ type: 'file', msgId: 'msg_1', total: 1, chunks: ['QUJD'], att: 'Hq1', _mk: {}, meta: { f: 'Ana', fr: 'nx12345678', ts: 1, type: 'image', xs: 'E2:QUJD', thumb: 'AAAA' } }, 0), z = JSON.parse(t);
  if (!/^\{"v":\d+,"t":"f","m":"msg_1","kc":"[0-9a-z]+",/.test(t)) mal.push('comienzo: ' + t.slice(0, 80));
  if (S._chunkBad(z) || !z.kc || !S._chunkBad(Object.assign({}, z, { xs: 'E2:QU' }))) mal.push('el primer trozo y su suma');
  if (NetLink.prototype._prioPaquete.call({}, 'nx12345678', t, {}, '') !== 'pesado') mal.push('por internet no cuenta como archivo');
  console.log('TROZOCAB ' + JSON.stringify({ casos: casos.length, mal, resultado: casos.length && !mal.length ? 'OK' : 'FALLO' }));
  process.exit(mal.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
