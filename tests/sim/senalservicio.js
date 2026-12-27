// F-104, paso 4: el servicio de la señal (push-sender/cloudflare/worker.js), con peticiones como las del teléfono.
//  S1 con 2 personas no se avisa, con 3 sí · S2 la misma pareja cuenta una vez · S3 un vale que no firmó esa cuenta no entra · S4 quien copió el
//  vale, y quien lo dio, no pueden señalar en lugar de quien lo recibió, ni quitarla · S5 solo la quita quien la puso; quitada, deja de
//  avisar y no queda nada · S6 no caduca · S7 la pregunta lleva 2 letras de la huella y la respuesta no dice cuántas ni quiénes · S8 no contesta si había
//  o no una señal · S10 gasto con tope · S13 lo que no cambia la lista no obliga
//  a releerla, y lo que la cambia se ve enseguida · S14 cada petición vale una vez: la de poner no vuelve tras quitarla, ni la de quitar tras ponerla otra vez · S11 sin objetos, 503 · S12 tope por IP
'use strict';
const nube = require('./_senalnube'), LOG = console.log, sub = globalThis.crypto.subtle;
(async () => {
  const r = { prueba: 'senalservicio' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info !== undefined ? ' ' + String(info).slice(0, 300) : '')); };
  const { cuenta, vale: deA, firma } = nube;
  let ahora = Date.UTC(2027, 0, 10, 12); Date.now = () => ahora; const DIA = 86400000, PASA = 6 * 60000;
  try {
    const n = await nube(), A = await cuenta(), gente = new Map(), vale = async (c, quien) => { if (!gente.has(quien)) gente.set(quien, await cuenta()); return deA(c, gente.get(quien)); };
    const manda = async (o) => { const x = await n.pide(o); return x.status + ' ' + await x.text(); }, pon = async (c, quien) => manda((await vale(c, quien)).pon), quita = async (c, quien) => manda((await vale(c, quien)).quita);
    const mira = async (c) => { ahora += PASA; const x = await n.pide({ mira: c.h.slice(0, 2) }), t = await x.text(); return { st: x.status, t, d: JSON.parse(t), si: (JSON.parse(t).l || []).includes(c.h.slice(2, 26)) }; };

    const p1 = await pon(A, 'v1'); await pon(A, 'v2'); const m2 = await mira(A); const p3 = await pon(A, 'v3'); const m3 = await mira(A);
    ok('S1_tres_personas', m2.st === 200 && !m2.si && m3.si, m2.t + m3.t);
    const B = await cuenta(); for (let i = 0; i < 4; i++) await pon(B, 'v1'); await pon(B, 'v2'); ok('S2_la_misma_pareja_una_vez', (await mira(B)).st === 200 && !(await mira(B)).si);
    const falso = (await vale(B, 'v3')).pon, bueno = (await vale(A, 'v9')).pon, x3 = await n.pide({ senal: Object.assign({}, falso.senal, { k: A.k }), g: falso.g }), x3b = await n.pide({ senal: Object.assign({}, bueno.senal, { q: 'corta' }), g: bueno.g });
    ok('S3_sin_su_firma_no_entra', x3.status === 403 && x3b.status === 400, x3.status + ' ' + x3b.status);
    // C reparte los vales y conoce el de v1 entero; el copión, también: les falta la clave de v1
    const C = await cuenta(), copion = await cuenta(), v1 = await vale(C, 'v1'), t4 = 'nexo-senal-pon|' + C.k + '|' + v1.q + '|' + v1.pon.senal.n, t4q = 'nexo-senal-quita|' + C.k + '|' + v1.q + '|' + v1.pon.senal.n, st4 = [];
    await pon(C, 'v2'); await pon(C, 'v3'); for (const g of [await firma(C.p.privateKey, t4), await firma(copion.p.privateKey, t4), v1.quita.g, v1.f]) st4.push((await n.pide({ senal: v1.pon.senal, g })).status);
    const c2 = await mira(C); await pon(C, 'v1'); const c3 = await mira(C); for (const g of [await firma(C.p.privateKey, t4q), await firma(copion.p.privateKey, t4q), v1.pon.g]) st4.push((await n.pide({ quita: v1.quita.quita, g })).status);
    const c4 = await mira(C); await quita(C, 'v1'); const c5 = await mira(C);
    ok('S4_solo_quien_recibio_la_solicitud', st4.join() === '403,403,403,403,403,403,403' && !c2.si && c3.si && c4.si && !c5.si, [st4, c2.si, c3.si, c4.si, c5.si]);
    await quita(A, 'nadie'); const a1 = await mira(A), q2 = await quita(A, 'v1'), a2 = await mira(A), q1 = await quita(A, 'v1');
    ok('S5_solo_quien_la_puso', a1.si && a2.st === 200 && !a2.si, [a1.si, a2.si]);
    ok('S8_no_dice_si_habia', q1 === q2 && q1 === await quita(A, 'nadie') && p1 === p3 && p1 === await pon(A, 'v2') && /^200 /.test(p1), [q1, q2, p1, p3]);
    await quita(A, 'v2'); await quita(A, 'v3'); ok('S5b_no_queda_nada', p1.startsWith('200') && !n.guardado().includes(A.h));
    for (const k of ['v1', 'v2', 'v3']) await manda((await deA(A, gente.get(k), 5, 11)).pon); ahora += 800 * DIA; const a3 = await mira(A); ok('S6_no_caduca', a3.si);
    ok('S7_ni_cuantas_ni_quienes', Object.keys(a3.d).sort().join() === 'l,ok,p' && a3.d.l.every((h) => /^[0-9a-f]{24}$/.test(h)) && (await n.pide({ mira: A.h })).status === 400 && !/v1|copion/.test(n.guardado()) && !n.guardado().includes(A.k) && !n.guardado().includes((await vale(A, 'v1')).q), a3.t);
    n.gasto.objetos = 0; for (let i = 0; i < 50; i++) await n.pide({ mira: A.h.slice(0, 2) }); ok('S10_preguntas_seguidas_un_objeto', a3.st === 200 && n.gasto.objetos <= 1, n.gasto.objetos);
    const G = await cuenta(), gm = async () => { const l = n.gasto.objetos, t = await (await n.pide({ mira: G.h.slice(0, 2) })).text(); return [n.gasto.objetos - l, t.includes(G.h.slice(2, 26))]; };
    ahora += PASA; const g0 = await gm(); for (let i = 0; i < 5; i++) await quita(G, 'nadie' + i); const g1 = await gm(); await pon(G, 'v1'); await pon(G, 'v2'); await pon(G, 'v2'); await quita(G, 'nadie9'); const g2 = await gm(); await pon(G, 'v3'); const g3 = await gm(); await pon(G, 'v4'); await quita(G, 'v4'); const g4 = await gm(); await quita(G, 'v3'); const g5 = await gm();
    ok('S13_sin_cambio_no_se_relee', g0[0] === 1 && g1[0] === 0 && g2[0] === 0 && g3.join() === '1,true' && g4.join() === '0,true' && g5.join() === '1,false', JSON.stringify([g0, g1, g2, g3, g4, g5]));
    const J = await cuenta(), vj = {}; for (const k of ['v1', 'v2', 'v3']) { await pon(J, k); vj[k] = await vale(J, k); } const j0 = await mira(J); await manda(vj.v1.quita); const j1 = await mira(J), jr = await manda(vj.v1.pon), j2 = await mira(J);
    const sg = await deA(J, gente.get('v1'), 5, 11); await manda(sg.pon); const j3 = await mira(J); await manda(vj.v1.quita); const j4 = await mira(J); await manda(sg.quita); const j5 = await mira(J); await manda(sg.pon); await manda(vj.v1.pon); const j6 = await mira(J);
    ok('S14_una_repetida_no_cambia_nada', j0.si && !j1.si && jr === p1 && !j2.si && j3.si && j4.si && !j5.si && !j6.si, [j0.si, j1.si, jr, j2.si, j3.si, j4.si, j5.si, j6.si]);
    await quita(J, 'v2'); await quita(J, 'v3'); ok('S14b_quitada_no_queda_de_quien_era', !n.guardado().includes(J.h));
    const sin = JSON.parse(JSON.stringify(sg.pon)); delete sin.senal.n; const otro = JSON.parse(JSON.stringify(sg.pon)); otro.senal.n = 99; ok('S14c_el_numero_va_firmado', (await n.pide(sin)).status === 400 && (await n.pide(otro)).status === 403);
    const s = await nube(); delete s.env.WAKE_GUARD; ok('S11_sin_objetos_503', (await s.pide({ mira: 'ab' })).status === 503 && (await s.pide((await vale(A, 'v1')).pon)).status === 503);
    let fin = 0, otra = 0; for (let i = 0; i < 120; i++) fin = (await n.pide({ mira: 'ab' }, '10.9.9.9')).status; otra = (await n.pide({ mira: 'ab' }, '10.9.9.8')).status; ok('S12_tope_por_ip', fin === 429 && otra === 200, [fin, otra]);
  } catch (e) { ok('sin_excepcion', false, (e && e.stack) || e); }
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  LOG('SENALSERVICIO ' + JSON.stringify(r)); process.exit(fallos.length ? 1 : 0);
})();
