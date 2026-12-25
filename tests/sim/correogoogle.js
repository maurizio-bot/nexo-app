// F-165 paso 1: funciones puras de la búsqueda por correo comprobado con Google (src/core/correo_google.js).
// Vectores fijos (correos ficticios) y testigos firmados aquí mismo con un par RSA propio.
// Uso: node correogoogle.js <dir_build>
'use strict';
const { importSrc } = require('./srcmod');
const { webcrypto: wc } = require('crypto');
const fallos = [];
let n = 0;
const ig = (que, a, b) => { n++; if (a !== b) fallos.push(que + ': ' + JSON.stringify(a) + ' ≠ ' + JSON.stringify(b)); };
const hex = (u) => Buffer.from(u).toString('hex');
const b64u = (x) => Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)).toString('base64url');
const pkDe = (a, b) => Buffer.concat([Buffer.from([4]), Buffer.alloc(32, a), Buffer.alloc(32, b)]).toString('base64');

(async () => {
  if (!globalThis.crypto) globalThis.crypto = wc;
  const M = await importSrc('core/correo_google.js');
  // Nada de red, almacén ni registro mientras corren las funciones
  const tocado = [], con = {}, fetch0 = globalThis.fetch;
  for (const k of ['log', 'warn', 'error', 'info']) { con[k] = console[k]; console[k] = () => tocado.push('console.' + k); }
  globalThis.fetch = () => { tocado.push('fetch'); throw new Error('sin red'); };
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { tocado.push('localStorage'); return null; } });
  try {
    // Norma
    ig('norma', M.correoNorm(' Persona@Example.COM '), 'persona@example.com');
    ig('otros dominios sin tocar', M.correoNorm('per.sona+x@example.com'), 'per.sona+x@example.com');
    ig('gmail', M.correoNorm('Prueba.Nexbeat.Ficticia+tienda@GoogleMail.com'), 'pruebanexbeatficticia@gmail.com');
    for (const malo of ['sin-arroba', 'a@b', 'a@@example.com', 'a..b@example.com', '.a@example.com', 'a.@example.com', '+x@gmail.com', 'pérsona@example.com', 'a@еxample.com', 'a b@example.com', 'a<b@example.com',
      'a@-x.com', 'a@x-.com', 'a@x..com', 'x'.repeat(65) + '@example.com', 'a@' + 'b'.repeat(64) + '.com', 'a@' + ('b'.repeat(49) + '.').repeat(5) + 'com', '', null, undefined, 5, {}]) ig('no vale ' + String(malo).slice(0, 30), M.correoNorm(malo), '');
    // Vectores
    const pk = pkDe(0x11, 0x22);
    ig('nonce', M.correoNonce(pk), 'VWq4h_80w_m2rIO1js6jSP9920lhDP5k5jZc4MlS_EM');
    for (const [dia, base, pub, llave] of [
      ['2026-12-31', '4fcf344b9370da9ff3a4198e5e19c663bb9d45a9d7af1a1f60c9dd0f89c521d4', 'b825d3c359897ef84695eb26508cb891f58cb73c11fab4398c88bacdce903a3a', 'c418a90a286cc28c2b17372dc77867a3c915d25cb722a8185d5ce2d03ec521e0'],
      ['2027-01-01', 'ec7ac71ae510776088ba631a43a04d9f66fea30ca6a711a5e62518f702f70a58', '8778d162532de086c693a5318b0e6b8156f6aa18fb90fc6d22fb2be270e15b97', 'c0acf5367fdaca80bed823f7c50c77d93eb85df63b2d5b2d70227757616c88cb']]) {
      const b = await M.correoBase('persona@example.com', dia), e = M.correoEtiqueta(b, dia);
      ig('base ' + dia, hex(b), base); ig('etiqueta ' + dia, e.pub, pub); ig('largo de sk', e.sk.length, 32); ig('llave ' + dia, hex(M.correoLlave(b)), llave);
      if (dia === '2026-12-31') ig('base sin WebAssembly', hex(await M.correoBase('persona@example.com', dia, { sinWasm: true })), base);
    }
    // Testigos
    const par = await wc.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
    const jwk = Object.assign(await wc.subtle.exportKey('jwk', par.publicKey), { kid: 'k1' });
    const ahora = Date.UTC(2026, 11, 31, 12), s = Math.floor(ahora / 1000), DIA = 86400, aud = 'app-de-prueba.apps.googleusercontent.com', correo = 'pruebanexbeatficticia@gmail.com';
    const bueno = { iss: 'https://accounts.google.com', aud, email: 'Prueba.Nexbeat.Ficticia@gmail.com', email_verified: true, nonce: M.correoNonce(pk), iat: s - 60, exp: s + 3600 };
    const firma = async (cambios, cab) => { const d = b64u(Object.assign({ alg: 'RS256', kid: 'k1', typ: 'JWT' }, cab)) + '.' + b64u(Object.assign({}, bueno, cambios)); return d + '.' + Buffer.from(await wc.subtle.sign('RSASSA-PKCS1-v1_5', par.privateKey, Buffer.from(d))).toString('base64url'); };
    const ve = (jwt, o) => M.correoPrueba(jwt, Object.assign({ jwks: { keys: [jwk] }, aud, pk, correo, ahora }, o));
    const espera = async (que, jwt, motivo, o) => { const r = await ve(jwt, o); ig(que + ' ok', r.ok, motivo === ''); ig(que + ' motivo', r.motivo, motivo); if (motivo) ig(que + ' sin correo', r.correo, ''); return r; };
    const r1 = await espera('P1 bueno', await firma(), ''); ig('P1 correo', r1.correo, correo); ig('P1 kid', r1.kid, 'k1'); ig('P1 iat', r1.iat, s - 60);
    await espera('P2 none', b64u({ alg: 'none', kid: 'k1' }) + '.' + b64u(bueno) + '.AA', 'alg'); await espera('P2 HS256', await firma({}, { alg: 'HS256' }), 'alg');
    await espera('P3 kid', await firma({}, { kid: 'otro' }), 'kid'); await espera('P3 sin llaves', await firma(), 'kid', { jwks: null });
    { const t = (await firma()).split('.'); t[1] = b64u(Object.assign({}, bueno, { iat: s - 61 })); await espera('P4 datos cambiados', t.join('.'), 'firma'); }
    { // la llave que trae el propio testigo no cuenta
      const o = await wc.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
      const d = b64u({ alg: 'RS256', kid: 'k1', jwk: await wc.subtle.exportKey('jwk', o.publicKey) }) + '.' + b64u(bueno);
      await espera('P4 llave propia', d + '.' + Buffer.from(await wc.subtle.sign('RSASSA-PKCS1-v1_5', o.privateKey, Buffer.from(d))).toString('base64url'), 'firma');
    }
    await espera('P5 iss', await firma({ iss: 'https://accounts.example.com' }), 'iss'); await espera('P5 iss sin https', await firma({ iss: 'accounts.google.com' }), '');
    await espera('P6 aud', await firma({ aud: 'otra' }), 'aud'); await espera('P6 aud en lista', await firma({ aud: [aud] }), 'aud'); await espera('P6 aud sin definir', await firma({ aud: undefined }), 'aud', { aud: undefined });
    await espera('P7 false', await firma({ email_verified: false }), 'verificado'); await espera('P7 "true"', await firma({ email_verified: 'true' }), 'verificado');
    const emp = { email: 'persona@example.com' }, co = { correo: 'persona@example.com' };
    await espera('P8 sin hd', await firma(emp), 'dominio', co); await espera('P8 hd de otro', await firma(Object.assign({ hd: 'otro.example' }, emp)), 'dominio', co); await espera('P8 hd bueno', await firma(Object.assign({ hd: 'Example.com' }, emp)), '', co);
    await espera('P9 testigo de otro correo', await firma({ email: 'otrapersonaficticia@gmail.com' }), 'correo');
    await espera('P10 llave del atacante', await firma(), 'nonce', { pk: pkDe(0x33, 0x44) });
    await espera('P11 futuro', await firma({ iat: s + 660 }), 'iat'); await espera('P11 viejo', await firma({ iat: s - 9 * DIA }), 'iat'); await espera('P11 iat texto', await firma({ iat: String(s) }), 'iat');
    await espera('P11 exp vencido', await firma({ iat: s - 2 * DIA, exp: s - 2 * DIA + 3600 }), '');
    for (const b of ['basura', 'x'.repeat(5000), null, undefined, 7, 'a.b.c', '..', b64u('[]') + '.' + b64u('[]') + '.AA', b64u('null') + '.' + b64u('null') + '.AA']) await espera('P12 ' + String(b).slice(0, 12), b, 'forma');
    ig('P12 sin opciones', (await M.correoPrueba(await firma())).ok, false);
  } finally { Object.assign(console, con); globalThis.fetch = fetch0; }
  ig('no toca red, almacén ni registro', tocado.join(','), '');
  if (fallos.length) console.log(fallos.join('\n'));
  console.log('CORREOGOOGLE ' + JSON.stringify({ prueba: 'correogoogle', comprobaciones: n, fallos: fallos.length, resultado: fallos.length ? 'FALLO' : 'OK' }));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('FAIL ' + (e && e.message)); console.log('CORREOGOOGLE ' + JSON.stringify({ prueba: 'correogoogle', resultado: 'FALLO' })); process.exit(1); });
