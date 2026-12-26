// F-104, paso 4: el servicio de la señal (push-sender/cloudflare/worker.js), con peticiones como las del teléfono.
//  S1 con 2 personas no se avisa, con 3 sí · S2 la misma pareja cuenta una vez · S3 un vale que no firmó esa cuenta no entra · S4 varios candados por
//  vale: quien copió el vale no impide quitar la suya a la persona de verdad, y cuenta una sola vez · S5 solo la quita quien la puso; quitada, deja de
//  avisar y no queda nada · S6 no caduca · S7 la pregunta lleva 2 letras de la huella y la respuesta no dice cuántas ni quiénes · S8 no contesta si había
//  o no una señal · S9 llenar un vale de candados y quitarlos después no se lleva la señal de otro · S10 gasto con tope · S13 lo que no cambia la lista no obliga
//  a releerla, y lo que la cambia se ve enseguida · S11 sin objetos, 503 · S12 tope por IP
'use strict';
const nube = require('./_senalnube'), LOG = console.log, sub = globalThis.crypto.subtle;
(async () => {
  const r = { prueba: 'senalservicio' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info !== undefined ? ' ' + String(info).slice(0, 300) : '')); };
  const b64 = (u) => Buffer.from(u).toString('base64'), te = (s) => new TextEncoder().encode(s), sha = async (s) => new Uint8Array(await sub.digest('SHA-256', te(s)));
  let ahora = Date.UTC(2027, 0, 10, 12); Date.now = () => ahora; const DIA = 86400000, PASA = 6 * 60000;
  try {
    const cuenta = async () => { const p = await sub.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']), k = b64(await sub.exportKey('raw', p.publicKey)); return { p, k, h: Buffer.from(await sha('nexo-huella-1|' + k)).toString('hex') }; };
    const vale = async (c, quien) => { const m = b64(await sha('marca|' + quien)); return { k: c.k, m, f: b64(await sub.sign({ name: 'ECDSA', hash: 'SHA-256' }, c.p.privateKey, te('nexo-vale-1|' + c.k + '|' + m))) }; };
    const secreto = async (q) => b64(await sha('secreto|' + q)), candado = async (s) => b64(await sha('nexo-senal-c|' + s));
    const n = await nube(), A = await cuenta();
    const pon = async (c, quien, de) => { const x = await n.pide({ senal: await vale(c, quien), c: await candado(await secreto(de || quien)) }); return x.status + ' ' + await x.text(); };
    const quita = async (c, quien, de) => { const v = await vale(c, quien), x = await n.pide({ quita: { k: v.k, m: v.m }, s: await secreto(de || quien) }); return x.status + ' ' + await x.text(); };
    const mira = async (c) => { ahora += PASA; const x = await n.pide({ mira: c.h.slice(0, 2) }), t = await x.text(); return { st: x.status, t, d: JSON.parse(t), si: (JSON.parse(t).l || []).includes(c.h.slice(2, 26)) }; };

    const p1 = await pon(A, 'v1'); await pon(A, 'v2'); const m2 = await mira(A); const p3 = await pon(A, 'v3'); const m3 = await mira(A);
    ok('S1_tres_personas', m2.st === 200 && !m2.si && m3.si, m2.t + m3.t);
    const B = await cuenta(); for (let i = 0; i < 4; i++) await pon(B, 'v1'); await pon(B, 'v2'); ok('S2_la_misma_pareja_una_vez', (await mira(B)).st === 200 && !(await mira(B)).si);
    const falso = await vale(B, 'v3'); falso.k = A.k; const x3 = await n.pide({ senal: falso, c: await candado('x') }), x3b = await n.pide({ senal: Object.assign(await vale(A, 'v9'), { m: 'corta' }), c: await candado('x') });
    ok('S3_sin_su_firma_no_entra', x3.status === 403 && x3b.status === 400, x3.status + ' ' + x3b.status);
    const C = await cuenta(); await pon(C, 'v1', 'copion'); await pon(C, 'v1'); await pon(C, 'v2'); const c2 = await mira(C); await pon(C, 'v3'); const c3 = await mira(C);
    await quita(C, 'v1'); const c4 = await mira(C); await quita(C, 'v1', 'copion'); const c5 = await mira(C);
    ok('S4_varios_candados_cuenta_una', c2.st === 200 && !c2.si && c3.si && c4.si && !c5.si, [c2.si, c3.si, c4.si, c5.si]);
    const q1 = await quita(A, 'v1', 'otro'); const a1 = await mira(A); const q2 = await quita(A, 'v1'); const a2 = await mira(A);
    ok('S5_solo_quien_la_puso', a1.si && a2.st === 200 && !a2.si, [a1.si, a2.si]);
    ok('S8_no_dice_si_habia', q1 === q2 && q1 === await quita(A, 'nadie') && p1 === p3 && p1 === await pon(A, 'v2') && /^200 /.test(p1), [q1, q2, p1, p3]);
    await quita(A, 'v2'); await quita(A, 'v3'); ok('S5b_no_queda_nada', p1.startsWith('200') && !n.guardado().includes(A.h));
    await pon(A, 'v1'); await pon(A, 'v2'); await pon(A, 'v3'); ahora += 800 * DIA; const a3 = await mira(A); ok('S6_no_caduca', a3.si);
    ok('S7_ni_cuantas_ni_quienes', Object.keys(a3.d).sort().join() === 'l,ok,p' && a3.d.l.every((h) => /^[0-9a-f]{24}$/.test(h)) && (await n.pide({ mira: A.h })).status === 400 && !/v1|copion/.test(n.guardado()) && !n.guardado().includes(A.k), a3.t);
    const D = await cuenta(); await pon(D, 'v2'); await pon(D, 'v3'); for (let i = 0; i < 40; i++) await pon(D, 'v1', 'suyo' + i); await pon(D, 'v1'); for (let i = 0; i < 40; i++) { ahora += 10000; await quita(D, 'v1', 'suyo' + i); }
    ok('S9_llenarlo_no_borra_la_de_otro', (await mira(D)).si && n.guardado().length < 12000, n.guardado().length);
    n.gasto.objetos = 0; for (let i = 0; i < 50; i++) await n.pide({ mira: A.h.slice(0, 2) }); ok('S10_preguntas_seguidas_un_objeto', a3.st === 200 && n.gasto.objetos <= 1, n.gasto.objetos);
    const G = await cuenta(), gm = async () => { const l = n.gasto.objetos, t = await (await n.pide({ mira: G.h.slice(0, 2) })).text(); return [n.gasto.objetos - l, t.includes(G.h.slice(2, 26))]; };
    ahora += PASA; const g0 = await gm(); for (let i = 0; i < 5; i++) await quita(G, 'nadie' + i); const g1 = await gm(); await pon(G, 'v1'); await pon(G, 'v2'); await pon(G, 'v2', 'copion'); await quita(G, 'v2', 'copion'); const g2 = await gm(); await pon(G, 'v3'); const g3 = await gm(); await pon(G, 'v4'); await quita(G, 'v4'); const g4 = await gm(); await quita(G, 'v3'); const g5 = await gm();
    ok('S13_sin_cambio_no_se_relee', g0[0] === 1 && g1[0] === 0 && g2[0] === 0 && g3.join() === '1,true' && g4.join() === '0,true' && g5.join() === '1,false', JSON.stringify([g0, g1, g2, g3, g4, g5]));
    const s = await nube(); delete s.env.WAKE_GUARD; ok('S11_sin_objetos_503', (await s.pide({ mira: 'ab' })).status === 503 && (await s.pide({ senal: await vale(A, 'v1'), c: await candado('x') })).status === 503);
    let fin = 0, otra = 0; for (let i = 0; i < 120; i++) fin = (await n.pide({ mira: 'ab' }, '10.9.9.9')).status; otra = (await n.pide({ mira: 'ab' }, '10.9.9.8')).status; ok('S12_tope_por_ip', fin === 429 && otra === 200, [fin, otra]);
  } catch (e) { ok('sin_excepcion', false, (e && e.stack) || e); }
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  LOG('SENALSERVICIO ' + JSON.stringify(r)); process.exit(fallos.length ? 1 : 0);
})();
