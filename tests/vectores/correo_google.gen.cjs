// De aquí sale tests/vectores/correo_google.json: testigos de Google de mentira y qué tiene que decir de cada uno correoPrueba (src/core/correo_google.js)
// y su gemelo nativo, BuscaGoogle.kt (BuscaGoogleTest). La llave se crea al generarlo y no se guarda.   node tests/vectores/correo_google.gen.cjs
'use strict';
const c = require('crypto'), fs = require('fs'), path = require('path');
const u = (x) => Buffer.from(x).toString('base64url');
const dos = [1, 2].map(() => c.generateKeyPairSync('rsa', { modulusLength: 2048 }));
const jwk = (i, kid) => { const k = dos[i].publicKey.export({ format: 'jwk' }); return { kid, kty: 'RSA', alg: 'RS256', use: 'sig', n: k.n, e: k.e }; };
const pk = Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 7)]).toString('base64'), ms = 1800000000000, aud = 'nexbeat.apps.googleusercontent.com';
const nonce = (p) => u(c.createHash('sha256').update('NEXBEAT-CORREO-NONCE-v1|' + p).digest());
const bien = { iss: 'https://accounts.google.com', aud, email: 'Be.to+x@gmail.com', email_verified: true, nonce: nonce(pk), iat: ms / 1000 - 60, exp: ms / 1000 + 3540 };
const jwt = (cambia, cab, i) => { const t = u(JSON.stringify(Object.assign({ alg: 'RS256', kid: 'k1', typ: 'JWT' }, cab))) + '.' + u(JSON.stringify(Object.assign({}, bien, cambia))); return t + '.' + u(c.sign('sha256', Buffer.from(t), dos[i || 0].privateKey)); };
const casos = []; const caso = (nombre, motivo, j, mas) => casos.push(Object.assign({ nombre, motivo, jwt: j, correo: 'beto@gmail.com', pk, ms, aud }, mas));
caso('bueno', '', jwt()); caso('sin https', '', jwt({ iss: 'accounts.google.com' })); caso('googlemail', '', jwt({ email: 'beto@googlemail.com' })); caso('buscado con puntos', '', jwt(), { correo: ' B.eto@GMAIL.com ' });
caso('empresa', '', jwt({ email: 'ana@tienda.mx', hd: 'Tienda.mx' }), { correo: 'ana@tienda.mx' }); caso('caducado, pero de estos días', '', jwt({ iat: ms / 1000 - 7 * 86400, exp: ms / 1000 - 7 * 86400 + 3600 }));
caso('vacío', 'forma', ''); caso('dos partes', 'forma', 'a.b'); caso('basura', 'forma', 'a.b.c'); caso('otro signo', 'forma', jwt().replace('.', '=.')); caso('enorme', 'forma', jwt({ x: 'x'.repeat(4000) }));
caso('sin firma', 'alg', jwt({}, { alg: 'none' })); caso('otro algoritmo', 'alg', jwt({}, { alg: 'HS256' })); caso('llave que no está', 'kid', jwt({}, { kid: 'k9' })); caso('sin kid', 'kid', jwt({}, { kid: undefined }));
caso('firmado con otra', 'firma', jwt({}, {}, 1)); { const a = jwt().split('.'), b = jwt({ email: 'mala@gmail.com' }).split('.'); caso('cambiado por dentro', 'firma', a[0] + '.' + b[1] + '.' + a[2]); }
caso('otro emisor', 'iss', jwt({ iss: 'https://accounts.google.com.mala.mx' })); caso('de otra app', 'aud', jwt({ aud: 'otra' })); caso('varias apps', 'aud', jwt({ aud: [aud] })); caso('sin app', 'aud', jwt({ aud: '' }), { aud: '' });
caso('sin verificar', 'verificado', jwt({ email_verified: false })); caso('verificado de texto', 'verificado', jwt({ email_verified: 'true' })); caso('otro dominio', 'dominio', jwt({ email: 'ana@tienda.mx' }), { correo: 'ana@tienda.mx' }); caso('empresa que no es', 'dominio', jwt({ email: 'ana@tienda.mx', hd: 'otra.mx' }), { correo: 'ana@tienda.mx' });
caso('de otra cuenta', 'nonce', jwt({ nonce: nonce('otra') })); caso('sin atar', 'nonce', jwt({ nonce: undefined })); caso('otro correo', 'correo', jwt({ email: 'otro@gmail.com' })); caso('sin correo', 'dominio', jwt({ email: undefined })); caso('correo raro', 'correo', jwt({ email: 'a b@gmail.com' }), { correo: 'a b@gmail.com' });
caso('viejo', 'iat', jwt({ iat: ms / 1000 - 9 * 86400 })); caso('del futuro', 'iat', jwt({ iat: ms / 1000 + 700 })); caso('hora de texto', 'iat', jwt({ iat: '' + (ms / 1000) }));
fs.writeFileSync(path.join(__dirname, 'correo_google.json'), JSON.stringify({ keys: [{ kid: 'k0', kty: 'EC' }, jwk(0, 'k1'), jwk(1, 'k2')], casos }, null, 1) + '\n');
