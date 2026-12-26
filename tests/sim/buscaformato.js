// F-165/F-166, pieza 2 (src/core/busca_formato.js): los cuatro mensajes de buscar a alguien. Contra ejemplos fijos hechos aparte con node:crypto
// (tests/vectores/busca_formato.gen.cjs), y con cada cosa cambiada una por una: lo que no cuadra no se abre. Sin azar ni reloj.
// Uso: node buscaformato.js <dir_build>
'use strict';
const { importSrc } = require('./srcmod');
const G = require('../vectores/busca_formato.gen.cjs'), crypto0 = require('crypto'), fs = require('fs'), path = require('path');
const fallos = [];
let n = 0;
const ig = (que, a, b) => { n++; if (a !== b) fallos.push(que + ': ' + String(JSON.stringify(a)).slice(0, 90) + ' ≠ ' + String(JSON.stringify(b)).slice(0, 90)); };
const b64 = (u) => Buffer.from(u).toString('base64'), un = (t) => new Uint8Array(Buffer.from(t, 'base64'));
const res = (t) => crypto0.createHash('sha256').update(t).digest('hex'), sha = (t) => crypto0.createHash('sha256').update(t).digest();
const lanza = async (f) => { try { await f(); return ''; } catch (e) { return e.message; } };
const con = (o, x) => Object.assign({}, o, x);

(async () => {
  const txt = fs.readFileSync(path.join(__dirname, '../vectores/busca_formato.json'), 'utf8'), V = JSON.parse(txt);
  ig('el JSON y su generador dicen lo mismo', G.texto() === txt, true);
  const M = await importSrc('core/busca_formato.js'), H = await importSrc('ui/ble_helpers.js');
  const tocado = [], c0 = {};
  for (const k of ['log', 'warn', 'error', 'info']) { c0[k] = console[k]; console[k] = () => tocado.push('console.' + k); }
  const fetch0 = globalThis.fetch, ahora0 = Date.now, azar0 = Math.random, rnd0 = crypto.getRandomValues;
  globalThis.fetch = () => { tocado.push('fetch'); throw new Error('sin red'); };
  Date.now = () => { tocado.push('reloj'); return 0; }; Math.random = () => { tocado.push('azar'); return 0; };
  crypto.getRandomValues = function(u) { tocado.push('azar'); return rnd0.call(crypto, u); };
  try {
    const Q = V.pregunta, P = V.puerta, R = V.respuesta, S = V.solicitud, A = V.aceptacion;
    const q = JSON.parse(Q.claro), r = JSON.parse(R.claro), s = JSON.parse(S.claro), a = JSON.parse(A.claro);
    // ---- piezas comunes
    ig('LV', b64(M.LV(...V.lv.campos)), V.lv.sale);
    for (const x of [1.5, -1, NaN, null, undefined, [1], 2 ** 53]) ig('LV no admite ' + x, await lanza(() => M.LV(x)), 'forma');
    ig('relleno: ida y vuelta', M.desrellena(M.rellena('ñ{}')), 'ñ{}'); ig('relleno: mide siempre lo mismo', M.rellena('').length, 24576);
    ig('relleno: justo cabe', M.desrellena(M.rellena('x'.repeat(24572))).length, 24572); ig('relleno: uno más, no', await lanza(() => M.rellena('x'.repeat(24573))), 'cabe');
    const malo = (f) => lanza(() => { const u = M.rellena('{}'); return M.desrellena(f(u) || u); }).then((m) => m !== '');
    ig('relleno: algo detrás', await malo((u) => { u[24575] = 1; }), true); ig('relleno: un byte menos', await malo((u) => u.slice(0, 24575)), true); ig('relleno: uno más', await malo(() => new Uint8Array(24577)), true);
    ig('relleno: largo que no cabe', await malo((u) => { u[2] = 255; }), true); ig('relleno: largo enorme', await malo((u) => { u[0] = 255; }), true); ig('relleno: UTF-8 roto', await malo((u) => { u[4] = 0xff; }), true);
    for (const x of [q.pkR, s.k, a.k]) ig('ID de la llave: el de la app', M.idDeLlave(x), await H.nexoIdFromPk(x));
    ig('nombre: corta en letra entera', M.cortaNombre('a' + 'ñ'.repeat(80)), 'a' + 'ñ'.repeat(59)); ig('nombre: emoji entero', M.cortaNombre('ab' + '🦤'.repeat(40)), 'ab' + '🦤'.repeat(29));
    ig('nombre: media letra fuera', M.cortaNombre('a\ud83eb'), 'ab'); ig('nombre: nada', M.cortaNombre(null), '');

    // ---- 1. pregunta
    const dq = { llave: un(Q.llave), etiqueta: un(Q.etiqueta), dia: Q.dia, iv: un(Q.iv), ahora: q.ts * 1000 };
    const cq = await M.preguntaCierra(q, dq);
    ig('pregunta: la de los ejemplos', res(cq), Q.cerrado); ig('pregunta: mide 32808', cq.length, 32808);
    const lq = await M.preguntaAbre(cq, dq);
    ig('pregunta: se abre', !!lq && JSON.stringify(con(lq, { reto: undefined })), Q.claro); ig('pregunta: reto', !!lq && b64(lq.reto), Q.reto);
    const abreQ = async (que, c, d) => ig('pregunta, no se abre: ' + que, await M.preguntaAbre(c, con(dq, d)), null);
    const toca = (c, i) => { const u = Buffer.from(c, 'base64'); u[i] ^= 1; return u.toString('base64'); };
    for (const i of [0, 1, 13, 20000, 24604]) await abreQ('byte ' + i, toca(cq, i));
    await abreQ('otra llave', cq, { llave: un(Q.etiqueta) }); await abreQ('otra etiqueta', cq, { etiqueta: un(Q.llave) }); await abreQ('otro día', cq, { dia: '2026-12-30' }); await abreQ('día que no existe', cq, { dia: '2026-02-30' });
    await abreQ('más corta', cq.slice(0, -4)); await abreQ('más larga', cq + 'AAAA'); await abreQ('con espacio', ' ' + cq.slice(0, -1)); await abreQ('no es texto', null); await abreQ('vacía', '');
    const s7 = 7 * 86400;
    for (const [que, d, va] of [['de hace 7 días justos', s7, true], ['un segundo más vieja', s7 + 1, false], ['10 min por delante', -600, true], ['10 min y 1 s por delante', -601, false], ['sin hora', NaN, false]])
      ig('pregunta ' + que, !!(await M.preguntaAbre(cq, con(dq, { ahora: (q.ts + d) * 1000 }))), va);
    // cerrada por fuera de la app con la misma llave: así se prueba lo que se mira DENTRO
    const armaQ = (o, dia) => { const e = dia || Q.dia; return b64(Buffer.concat([Buffer.from([1]), Buffer.from(Q.iv, 'base64'), G.aes(Buffer.from(Q.llave, 'base64'), Buffer.from(Q.iv, 'base64'), G.LV('nexo-bq-1', Buffer.from(Q.etiqueta, 'base64'), e), G.relleno(typeof o === 'string' ? o : JSON.stringify(o)))])); };
    ig('pregunta armada por fuera: se abre', !!(await M.preguntaAbre(armaQ(q), dq)), true);
    ig('pregunta: lo que sobra no se devuelve', 'mas' in (await M.preguntaAbre(armaQ(con(q, { mas: 1 })), dq) || { mas: 1 }), false);
    for (const [dia, va] of [['2026-12-28', true], ['2026-12-30', true], ['2026-12-27', false], ['2026-12-31', false]]) ig('pregunta del ' + dia + ' con hora del 29', !!(await M.preguntaAbre(armaQ(q, dia), con(dq, { dia }))), va);
    const pkMala = un(q.pkR); pkMala[64] ^= 1; const pkHib = un(q.pkR); pkHib[0] = 6 + (pkHib[64] & 1);
    const maloQ = [['v 2', { v: 2 }], ['v texto', { v: '1' }], ['rid corta', { rid: 'AAAA' }], ['rid no canónica', { rid: q.rid.slice(0, 21) + (q.rid[21] === 'Q' ? 'R' : 'B') + '==' }], ['ts texto', { ts: String(q.ts) }], ['ts con decimales', { ts: q.ts + 0.5 }],
      ['llave fuera de la curva', { pkR: b64(pkMala) }], ['llave en otra forma', { pkR: b64(pkHib) }], ['llave corta', { pkR: b64(un(q.pkR).slice(0, 64)) }], ['buzón corto', { buzR: 'AAAA' }], ['sin certificados', { cert: [] }], ['certificados que no son lista', { cert: 'AAAA' }],
      ['certificado vacío', { cert: [''] }], ['certificado que no es base64', { cert: ['*'] }], ['once certificados', { cert: Array(11).fill('AAAA') }]];
    for (const [que, x] of maloQ) { await abreQ(que, armaQ(con(q, x))); if (que[0] !== 'v') ig('pregunta, no se cierra: ' + que, (await lanza(() => M.preguntaCierra(con(q, x), dq))) !== '', true); }
    for (const x of ['[]', 'null', '1', '', '{', '\ufeff' + Q.claro]) await abreQ('por dentro ' + JSON.stringify(x).slice(0, 12), armaQ(x));
    ig('pregunta: no caben los certificados', await lanza(() => M.preguntaCierra(con(q, { cert: [b64(Buffer.alloc(18300))] }), dq)), 'cabe');

    // ---- puerta y boleto
    const sec = un(P.secreto), pu = M.puerta(sec, P.clase, P.dia);
    for (const k of ['skB', 'pb', 'skP', 'pk']) ig('puerta ' + k, b64(pu[k]), P[k]);
    ig('boleto', b64(M.boleto(sec, P.clase, P.dia, un(P.rid))), P.boleto);
    ig('puerta de otro día', b64(M.puerta(sec, P.clase, Q.dia).pb) !== P.pb, true); ig('puerta de la otra clase', b64(M.puerta(sec, 'numero', P.dia).pb) !== P.pb, true); ig('puerta de clase que no existe', await lanza(() => M.puerta(sec, 'toString', P.dia)), 'forma');
    ig('boleto de otra búsqueda', b64(M.boleto(sec, P.clase, P.dia, un(Q.etiqueta).slice(0, 16))) !== P.boleto, true);

    // ---- 2. respuesta
    const pr = { etiqueta: un(Q.etiqueta), pkR: un(q.pkR), buzR: un(q.buzR) }, mia = { rid: un(q.rid), etiqueta: un(Q.etiqueta), skR: un(R.skR), buzR: un(q.buzR) };
    const cr = await M.respuestaCierra(r, pr, { e: un(R.e), iv: un(R.iv) });
    ig('respuesta: la de los ejemplos', res(cr), R.cerrado); ig('respuesta: mide 32896', cr.length, 32896); ig('respuesta: reto', b64(M.respuestaReto(r, pr)), R.reto);
    const lr = await M.respuestaAbre(cr, mia);
    ig('respuesta: se abre', !!lr && JSON.stringify(con(lr, { reto: undefined })), R.claro); ig('respuesta: reto al abrir', !!lr && b64(lr.reto), R.reto);
    const abreR = async (que, c, d) => ig('respuesta, no se abre: ' + que, await M.respuestaAbre(c, con(mia, d)), null);
    for (const i of [0, 1, 30, 66, 78, 24669]) await abreR('byte ' + i, toca(cr, i));
    await abreR('otra búsqueda', cr, { rid: un(b64(pr.etiqueta.slice(0, 16))) }); await abreR('otro buzón', cr, { buzR: pr.etiqueta }); await abreR('otra llave', cr, { skR: un(S.skA) });
    for (const k of ['nombre', 'cm', 'nm']) ig('reto: cambia con ' + k, b64(M.respuestaReto(con(r, { [k]: r[k] + 'x' }), pr)) !== R.reto, true);
    for (const [k, x] of [['foto', 'AAAA'], ['pb', q.buzR], ['pk', q.pkR], ['bol', q.rid], ['rid', r.bol]]) ig('reto: cambia con ' + k, b64(M.respuestaReto(con(r, { [k]: x }), pr)) !== R.reto, true);
    ig('reto: lo de un campo no pasa a otro', b64(M.respuestaReto(con(r, { cm: 'ab', nm: 'c' }), pr)) !== b64(M.respuestaReto(con(r, { cm: 'a', nm: 'bc' }), pr)), true);
    ig('reto: otra etiqueta', b64(M.respuestaReto(r, con(pr, { etiqueta: pr.buzR }))) !== R.reto, true);
    const armaR = (o) => G.cierra('nexo-br-1', JSON.stringify(o), sha(un(q.rid)), Buffer.from(pr.buzR), Buffer.from(pr.pkR), Buffer.from(R.e, 'base64'), Buffer.from(R.iv, 'base64'));
    ig('respuesta armada por fuera: se abre', !!(await M.respuestaAbre(armaR(r), mia)), true);
    for (const [que, x] of [['rid de otra', { rid: r.bol }], ['nombre largo', { nombre: 'ñ'.repeat(61) }], ['nombre con media letra', { nombre: 'a\ud83e' }], ['nombre que empieza en media letra', { nombre: '\udda4a' }], ['sin nombre', { nombre: undefined }], ['foto de 8193', { foto: b64(Buffer.alloc(8193)) }],
      ['foto null', { foto: null }], ['sin cm', { cm: undefined }], ['nm largo', { nm: '1'.repeat(33) }], ['llave de la puerta mala', { pk: b64(pkMala) }], ['boleto corto', { bol: 'AAAA' }], ['v 3', { v: 3 }]]) await abreR(que, armaR(con(r, x)));
    ig('respuesta: foto de 8192 y nombre de 120, sí', !!(await M.respuestaAbre(await M.respuestaCierra(con(r, { foto: b64(Buffer.alloc(8192)), nombre: 'ñ'.repeat(60) }), pr, { e: un(R.e), iv: un(R.iv) }), mia)), true);

    // ---- 3. solicitud
    const ps = { pb: un(P.pb), pk: un(P.pk) }, ds = { secreto: sec, clase: P.clase, dia: P.dia, ahora: s.ts * 1000 }, zs = { e: un(S.e), iv: un(S.iv) };
    ig('solicitud: lo que se firma', b64(M.solicitudFirma(s, ps)), S.firmado);
    const cs = await M.solicitudCierra(s, ps, zs);
    ig('solicitud: la de los ejemplos', res(cs.contenido), S.cerrado); ig('solicitud: su claro', cs.claro, S.claro);
    const ls = await M.solicitudAbre(cs.contenido, ds);
    ig('solicitud: se abre', !!ls && JSON.stringify(con(ls, { claro: undefined })), S.claro); ig('solicitud: claro al abrir', !!ls && ls.claro, S.claro);
    const abreS = async (que, c, d) => ig('solicitud, no se abre: ' + que, await M.solicitudAbre(c, con(ds, d)), null);
    for (const i of [0, 40, 70, 24000]) await abreS('byte ' + i, toca(cs.contenido, i));
    await abreS('puerta de otro día', cs.contenido, { dia: Q.dia }); await abreS('otra clase', cs.contenido, { clase: 'numero' }); await abreS('otro secreto', cs.contenido, { secreto: un(Q.llave) });
    await abreS('de hace más de 7 días', cs.contenido, { ahora: (s.ts + s7 + 1) * 1000 }); await abreS('del futuro', cs.contenido, { ahora: (s.ts - 601) * 1000 });
    const armaS = (o) => G.cierra('nexo-bs-1', JSON.stringify(o), sha(ps.pb), Buffer.from(ps.pb), Buffer.from(ps.pk), Buffer.from(S.e, 'base64'), Buffer.from(S.iv, 'base64'));
    ig('solicitud armada por fuera: se abre', !!(await M.solicitudAbre(armaS(s), ds)), true);
    for (const [que, x] of [['nombre cambiado', { nombre: 'Eva' }], ['foto cambiada', { foto: 'AAAA' }], ['otra rid', { rid: s.bol }], ['otro boleto', { bol: s.rid }], ['otra hora', { ts: s.ts + 1 }], ['otro ID', { id: a.id }], ['ID en minúsculas', { id: s.id.toLowerCase() }], ['otra cuenta entera', { id: a.id, k: a.k }],
      ['otra llave para contestar', { pkA: q.pkR }], ['otro buzón para contestar', { buzA: q.buzR }], ['firma de otro', { sg: a.sg }], ['sin firma', { sg: '' }]]) {
      await abreS(que, armaS(con(s, x))); ig('solicitud, no se cierra: ' + que, (await lanza(() => M.solicitudCierra(con(s, x), ps, zs))) !== '', true);
    }
    // firmada de verdad por la cuenta, pero con el boleto de otra búsqueda o para otra puerta
    const jw = (sk) => { const e = crypto0.createECDH('prime256v1'); e.setPrivateKey(Buffer.from(sk, 'base64')); const p = e.getPublicKey(); return crypto0.createPrivateKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', d: Buffer.from(sk, 'base64').toString('base64url'), x: p.subarray(1, 33).toString('base64url'), y: p.subarray(33).toString('base64url') } }); };
    const firma = (dato, sk) => crypto0.sign('sha256', Buffer.from(dato), { key: jw(sk), dsaEncoding: 'ieee-p1363' }).toString('base64');
    const fir = (x, puerta) => { const m = con(s, x); m.sg = firma(M.solicitudFirma(m, puerta || ps), S.skCuenta); return m; };
    ig('solicitud firmada aquí: se abre', !!(await M.solicitudAbre(armaS(fir({ nombre: 'Eva' })), ds)), true);
    await abreS('boleto de otra búsqueda, bien firmada', armaS(fir({ rid: s.bol }))); await abreS('boleto inventado, bien firmada', armaS(fir({ bol: s.rid })));
    await abreS('firmada para otra puerta', armaS(fir({}, { pb: ps.pb, pk: un(q.pkR) })));

    // ---- 4. aceptación
    const sa = { rid: s.rid, bol: s.bol, pkA: s.pkA, buzA: s.buzA, claro: S.claro }, miS = { claro: S.claro, skA: un(S.skA) }, za = { e: un(A.e), iv: un(A.iv) }, hoy = a.ts * 1000;
    ig('aceptación: lo que se firma', b64(M.aceptacionFirma(a, sa)), A.firmado);
    const ca = await M.aceptacionCierra(a, sa, za);
    ig('aceptación: la de los ejemplos', res(ca), A.cerrado); ig('aceptación: se abre', JSON.stringify(await M.aceptacionAbre(ca, miS, hoy)), A.claro);
    const abreA = async (que, c, d, t) => ig('aceptación, no se abre: ' + que, await M.aceptacionAbre(c, con(miS, d), t === undefined ? hoy : t), null);
    for (const i of [0, 40, 70, 24000]) await abreA('byte ' + i, toca(ca, i));
    await abreA('otra llave', ca, { skA: un(R.skR) }); await abreA('de otra solicitud', ca, { claro: JSON.stringify(con(s, { nombre: 'Eva' })) }); await abreA('vieja', ca, {}, hoy + (s7 + 1) * 1000); await abreA('del futuro', ca, {}, hoy - 601000);
    const armaA = (o) => G.cierra('nexo-ba-1', JSON.stringify(o), sha(un(s.rid)), Buffer.from(s.buzA, 'base64'), Buffer.from(s.pkA, 'base64'), Buffer.from(A.e, 'base64'), Buffer.from(A.iv, 'base64'));
    ig('aceptación armada por fuera: se abre', !!(await M.aceptacionAbre(armaA(a), miS, hoy)), true);
    for (const [que, x] of [['otro testigo', { jwt: 'aaa.bbb.ccc' }], ['sin testigo', { jwt: '' }], ['testigo null', { jwt: null }], ['testigo con otros signos', { jwt: 'a b' }], ['otro nombre', { nombre: 'Eva' }], ['otra hora', { ts: a.ts + 1 }], ['otra cuenta', { id: s.id, k: s.k }], ['firma de otro', { sg: s.sg }]]) {
      await abreA(que, armaA(con(a, x))); ig('aceptación, no se cierra: ' + que, (await lanza(() => M.aceptacionCierra(con(a, x), sa, za))) !== '', true);
    }
    const a2 = con(a, { jwt: '' }); a2.sg = firma(M.aceptacionFirma(a2, sa), A.skCuenta);
    ig('aceptación por número, sin testigo: se abre', (await M.aceptacionAbre(await M.aceptacionCierra(a2, sa, za), miS, hoy) || {}).jwt, '');
    // un mensaje no vale en el sitio de otro
    await abreR('una solicitud', cs.contenido); await abreS('una respuesta', cr); await abreA('una respuesta', cr);
    ig('nada de red, registro, reloj ni azar', [...new Set(tocado)].join(), '');
  } finally { Object.assign(console, c0); globalThis.fetch = fetch0; Date.now = ahora0; Math.random = azar0; crypto.getRandomValues = rnd0; }
  console.log('BUSCAFORMATO ' + JSON.stringify({ comprobaciones: n, fallos: fallos.slice(0, 25), cuantos: fallos.length, resultado: fallos.length ? 'FALLO' : 'OK' }));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('BUSCAFORMATO ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.message) })); process.exit(1); });
