// De aquí sale tests/vectores/busca_formato.json: los ejemplos comunes de los cuatro mensajes de buscar a alguien (src/core/busca_formato.js y
// su gemelo nativo). Está hecho APARTE, con node:crypto y sin mirar el código de la app: si uno y otro dan lo mismo, los dos siguen el formato.
// Los mensajes cerrados miden 33 KB: se guarda su resumen (con las mismas llaves, IV y claro, el gemelo tiene que dar el mismo).
// Tras cambiar algo:  node tests/vectores/busca_formato.gen.cjs   (reescribe el JSON; buscaformato.js falla si no dicen lo mismo). Si cambia
// algo de lo firmado, dice qué firma nueva hay que poner en FIRMAS (ECDSA lleva azar: por eso están escritas).
'use strict';
const c = require('crypto'), fs = require('fs'), path = require('path');
const FIRMAS = {
  solicitud: 'n3HOPBPPLZzK8FRD2Gna2pBVe6IEILW0YgAd6ly2zFuK+8yRXWzIe6upuLADQJMvFEhqOkPAblCzCiM3/ip6bQ==',
  aceptacion: 'nZlyr2BWMywULdYlmNnPq9iBMS78Kh9hLEA2nQSvR0eIwpbkeIkmgONxdnTsGLYn8VbPZNl0bDEmKDq67wIrBw==',
};
const sha = (b) => c.createHash('sha256').update(b).digest();
const b64 = (b) => Buffer.from(b).toString('base64');
const LV = (...l) => Buffer.concat(l.flatMap((x) => { const b = Buffer.isBuffer(x) ? x : Buffer.from(String(x), 'utf8'), n = Buffer.alloc(4); n.writeUInt32BE(b.length); return [n, b]; }));
const semilla = (t, n) => sha('ejemplo ' + t).subarray(0, n || 32);
const pub = (sk, curva) => { const e = c.createECDH(curva || 'prime256v1'); e.setPrivateKey(sk); return e.getPublicKey(null, 'uncompressed'); };
const buz = (sk) => pub(sk, 'secp256k1').subarray(1, 33);
const relleno = (t) => { const o = Buffer.alloc(24576), b = Buffer.from(t, 'utf8'); o.writeUInt32BE(b.length); b.copy(o, 4); return o; };
const aes = (k, iv, aad, d) => { const x = c.createCipheriv('aes-256-gcm', k, iv); x.setAAD(aad); return Buffer.concat([x.update(d), x.final(), x.getAuthTag()]); };
const cierra = (nom, claro, sal, bz, pkD, skE, iv) => {
  const e = c.createECDH('prime256v1'); e.setPrivateKey(skE);
  const pkE = pub(skE), k = Buffer.from(c.hkdfSync('sha256', e.computeSecret(pkD), sal, LV(nom, bz, pkD, pkE), 32));
  return b64(Buffer.concat([Buffer.from([1]), pkE, iv, aes(k, iv, LV(nom, bz, pkE), relleno(claro))]));
};
const idDe = (k64) => 'NX' + BigInt('0x' + sha('NEXO-ID-v1|' + k64).subarray(0, 6).toString('hex')).toString(36).toUpperCase().padStart(16, '0').slice(-8);
const llaves = (sk) => { const p = pub(sk); return { kty: 'EC', crv: 'P-256', d: sk.toString('base64url'), x: p.subarray(1, 33).toString('base64url'), y: p.subarray(33).toString('base64url') }; };
function firma(cual, dato, sk) {
  const pk = c.createPublicKey({ key: Object.assign(llaves(sk), { d: undefined }), format: 'jwk' }), o = { dsaEncoding: 'ieee-p1363' };
  if (FIRMAS[cual] && c.verify('sha256', dato, Object.assign({ key: pk }, o), Buffer.from(FIRMAS[cual], 'base64'))) return FIRMAS[cual];
  throw new Error('FIRMAS.' + cual + ' ya no vale. Nueva: ' + c.sign('sha256', dato, Object.assign({ key: c.createPrivateKey({ key: llaves(sk), format: 'jwk' }) }, o)).toString('base64'));
}

function genera() {
  const dia = '2026-12-29', diaP = '2026-12-31', ts = 1798545600 + 3600; // 2026-12-29 13:00 UTC; se contesta dos días después
  const etiqueta = buz(semilla('etiqueta')), llave = semilla('llave del mes'), rid = semilla('rid', 16), skR = semilla('skR'), pkR = pub(skR), buzR = buz(semilla('buzR'));
  const cert = [b64(Buffer.concat([semilla('cert 1'), semilla('cert 1b')])), b64(semilla('cert 2', 31))];
  const iv = (t) => semilla('iv ' + t, 12), sk = (t) => semilla('e ' + t);
  // 1. pregunta
  const claroQ = JSON.stringify({ v: 1, rid: b64(rid), ts, pkR: b64(pkR), buzR: b64(buzR), cert });
  const q = b64(Buffer.concat([Buffer.from([1]), iv('q'), aes(llave, iv('q'), LV('nexo-bq-1', etiqueta, dia), relleno(claroQ))]));
  // 2. respuesta: puerta y boleto del día en que se contesta
  const secreto = semilla('secreto'), hm = (d) => c.createHmac('sha256', secreto).update(d).digest();
  const skB = hm(LV('nexo-puerta-1', 'buz', 'correo', diaP, 0)), skP = hm(LV('nexo-puerta-1', 'llave', 'correo', diaP, 0)), pb = buz(skB), pk = pub(skP);
  const bol = hm(LV('nexo-boleto-1', 'correo', diaP, rid)).subarray(0, 16), foto = Buffer.concat([semilla('foto'), semilla('foto 2', 9)]);
  const r = { v: 1, rid: b64(rid), nombre: 'Ñandú 🦤 «Pérez»/\\"', foto: b64(foto), cm: 'm•••a@gmail.com', nm: '', pb: b64(pb), pk: b64(pk), bol: b64(bol), cert };
  const retoR = sha(LV('nexo-br-1', etiqueta, rid, pkR, buzR, pb, pk, bol, sha(LV(r.nombre, foto, r.cm, r.nm))));
  const claroR = JSON.stringify(r);
  // 3. solicitud
  const skCta = semilla('cuenta que busca'), k = pub(skCta), id = idDe(b64(k)), skA = semilla('skA'), pkA = pub(skA), buzA = buz(semilla('buzA')), tsS = ts + 3 * 86400;
  const datoS = LV('nexo-bs-1', rid, bol, tsS, pb, pk, id, k, pkA, buzA, sha(LV('Ana', Buffer.alloc(0))));
  const claroS = JSON.stringify({ v: 1, rid: b64(rid), bol: b64(bol), ts: tsS, id, k: b64(k), nombre: 'Ana', foto: '', pkA: b64(pkA), buzA: b64(buzA), sg: firma('solicitud', datoS, skCta) });
  // 4. aceptación
  const skC2 = semilla('cuenta buscada'), k2 = pub(skC2), id2 = idDe(b64(k2)), jwt = 'aaa.bbb-_.ccc', tsA = tsS + 7200;
  const datoA = LV('nexo-ba-1', rid, bol, tsA, pkA, buzA, id2, k2, r.nombre, sha(claroS), sha(jwt));
  const claroA = JSON.stringify({ v: 1, ts: tsA, id: id2, k: b64(k2), nombre: r.nombre, jwt, sg: firma('aceptacion', datoA, skC2) });
  const res = (t) => sha(t).toString('hex');
  // por número: otra puerta, otro boleto, y el número a medias en la respuesta
  const hn = (x) => hm(LV(...x)), skBn = hn(['nexo-puerta-1', 'buz', 'numero', diaP, 0]), skPn = hn(['nexo-puerta-1', 'llave', 'numero', diaP, 0]), bolN = hn(['nexo-boleto-1', 'numero', diaP, rid]).subarray(0, 16);
  const rn = Object.assign({}, r, { nombre: 'a\tb\n\u0001\u007f\u2028é', foto: '', cm: '', nm: '+52 •• •••• ••78', pb: b64(buz(skBn)), pk: b64(pub(skPn)), bol: b64(bolN) }), claroN = JSON.stringify(rn);
  const retoN = sha(LV('nexo-br-1', etiqueta, rid, pkR, buzR, buz(skBn), pub(skPn), bolN, sha(LV(rn.nombre, '', '', rn.nm))));
  // Preguntas bien cerradas que NO se abren. El texto de dentro solo vale escrito de una manera: la de JSON.stringify, con las claves en su orden
  const o = JSON.parse(claroQ), otra = (x) => JSON.stringify(Object.assign({}, o, x)), cam = (a, b) => claroQ.replace(a, b);
  const no = [['hora con exponente', cam('1798549200', '1.7985492e9')], ['hora con decimales', cam('1798549200', '1798549200.0')], ['hora como texto', otra({ ts: '1798549200' })], ['hora con medio segundo', otra({ ts: ts + 0.5 })], ['v 1.0', cam('"v":1', '"v":1.0')], ['v 2', otra({ v: 2 })],
    ['v dos veces', cam('"v":1', '"v":2,"v":1')], ['v dos veces, al revés', cam('"v":1', '"v":1,"v":2')], ['rid dos veces', cam('"rid"', '"rid":"AAAA","rid"')], ['clave con escape', cam('"rid"', '"\\u0072id"')], ['espacios', ' ' + claroQ], ['espacios dentro', cam(',', ', ')],
    ['salto de línea al final', claroQ + '\n'], ['barra con escape', claroQ.includes('/') ? cam('/', '\\/') : cam('=', '\\u003d')], ['algo de más', otra({ mas: 1 })], ['listas anidadas de más', cam('"v":1', '"v":1,"x":' + '['.repeat(60) + ']'.repeat(60))], ['otro orden', JSON.stringify(Object.assign({ rid: o.rid }, o))],
    ['rid corta', otra({ rid: 'AAAA' })], ['rid con salto', otra({ rid: o.rid + '\n' })], ['sin rid', otra({ rid: undefined })], ['buzón corto', otra({ buzR: 'AAAA' })], ['llave corta', otra({ pkR: b64(pkR.subarray(0, 64)) })], ['llave fuera de la curva', otra({ pkR: b64(Buffer.concat([pkR.subarray(0, 64), Buffer.from([pkR[64] ^ 1])])) })],
    ['llave en otra forma', otra({ pkR: b64(Buffer.concat([Buffer.from([6 + (pkR[64] & 1)]), pkR.subarray(1)])) })], ['sin certificados', otra({ cert: [] })], ['certificado vacío', otra({ cert: [''] })], ['certificado que no es base64', otra({ cert: ['*'] })], ['certificado no canónico', otra({ cert: ['AAB='] })], ['rid no canónica', otra({ rid: o.rid.slice(0, 21) + String.fromCharCode(o.rid.charCodeAt(21) + 1) + '==' })], ['once certificados', otra({ cert: Array(11).fill('AAAA') })], ['una lista', '[]'], ['nada', ''], ['null', 'null'], ['marca delante', '\ufeff' + claroQ]];
  // Milisegundos entre la hora de la pregunta y la de quien la abre (se compara en segundos enteros)
  const horas = [[7 * 86400000, true], [7 * 86400000 + 999, true], [7 * 86400000 + 1000, false], [-600000, true], [-600001, false], [-601000, false]];
  return {
    _: 'Sale de busca_formato.gen.cjs. Llaves e IV de ejemplo: no son de nadie. «cerrado» = SHA-256 (hex) del contenido en base64.',
    lv: { campos: ['nexo-bq-1', '', 'ñ', 1798549200], sale: b64(LV('nexo-bq-1', '', 'ñ', 1798549200)) },
    pregunta: { llave: b64(llave), etiqueta: b64(etiqueta), dia, iv: b64(iv('q')), claro: claroQ, reto: b64(sha(LV('nexo-bq-1', etiqueta, dia, rid, ts, pkR, buzR))), cerrado: res(q), no, horas },
    puerta: { secreto: b64(secreto), clase: 'correo', dia: diaP, skB: b64(skB), pb: b64(pb), skP: b64(skP), pk: b64(pk), rid: b64(rid), boleto: b64(bol) },
    puertaNumero: { secreto: b64(secreto), clase: 'numero', dia: diaP, skB: b64(skBn), pb: b64(buz(skBn)), skP: b64(skPn), pk: b64(pub(skPn)), rid: b64(rid), boleto: b64(bolN) },
    respuesta: { skR: b64(skR), e: b64(sk('r')), iv: b64(iv('r')), claro: claroR, reto: b64(retoR), cerrado: res(cierra('nexo-br-1', claroR, sha(rid), buzR, pkR, sk('r'), iv('r'))) },
    respuestaNumero: { skR: b64(skR), e: b64(sk('rn')), iv: b64(iv('rn')), claro: claroN, reto: b64(retoN), cerrado: res(cierra('nexo-br-1', claroN, sha(rid), buzR, pkR, sk('rn'), iv('rn'))) },
    solicitud: { skCuenta: b64(skCta), skA: b64(skA), e: b64(sk('s')), iv: b64(iv('s')), firmado: b64(datoS), claro: claroS, cerrado: res(cierra('nexo-bs-1', claroS, sha(pb), pb, pk, sk('s'), iv('s'))) },
    aceptacion: { skCuenta: b64(skC2), e: b64(sk('a')), iv: b64(iv('a')), firmado: b64(datoA), claro: claroA, cerrado: res(cierra('nexo-ba-1', claroA, sha(rid), buzA, pkA, sk('a'), iv('a'))) },
  };
}
const texto = () => JSON.stringify(genera(), null, 1) + '\n';
module.exports = { genera, texto, cierra, LV, relleno, aes };
if (require.main === module) fs.writeFileSync(path.join(__dirname, 'busca_formato.json'), texto());
