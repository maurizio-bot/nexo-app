// Casos de la renovación poscuántica (los corre ratchet_pq.js): pérdidas, desorden, cierres, ofertas cambiadas, versiones anteriores.
'use strict';
module.exports = async (T) => {
  const { phone, pareja, enc, dec, ses, cab, pide, servicio, charla, check, stores, eventos, adelanta, C } = T;
  const H = 3600000, DIA = 24 * H;
  const texto = (d) => JSON.stringify(d.msg);
  const manda = async (a, b, d, id) => { const pk = await enc(a, b, texto(d), id); return { pk, r: await dec(b, a, pk, id) }; };
  const una = async (a, b, t, id) => { const pk = await enc(a, b, t, id), r = await dec(b, a, pk, id); return { pk, ok: r.text === t, r }; };
  // Deja la oferta hecha y sin entregar: devuelve [oferta]
  const hastaOferta = async (A, B) => { await charla(A, B, 6); adelanta(DIA + 1); await una(A, B, 'x', 'of' + Math.random()); return pide(A).filter((d) => d.msg.s === 1)[0]; };

  // 2. Azar con semilla: pérdidas, desorden, repetidos, «guardado sin mandar», cierres de la app y horas que pasan
  for (let k = 0; k < 3; k++) {
    let x = (T.semilla + k * 7919) >>> 0; const az = () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; };
    let [A, B] = await pareja('S' + k + 'a', 'S' + k + 'b'); const red = [], cabs = new Set(); let malos = [], reuso = 0, rx = 0, dups = 0, n = 0, reinicios = 0;
    await charla(A, B, 4);
    const sale = async (a, b, t) => { const id = 'r' + k + '_' + (++n), pk = await enc(a, b, t, id), c = a.nx + cab(pk).slice(0, 3).join('.'); if (cabs.has(c)) reuso++; cabs.add(c); if (az() > 0.15) red.push({ de: a.nx, t, id, pk, v: 0 }); };
    const T1 = A.nx;
    for (let i = 0; i < 700; i++) {
      const p = az();
      if (p < 0.45) { const deA = az() < 0.5; await sale(deA ? A : B, deA ? B : A, 't' + i); }
      else if (red.length) {
        const j = az() < 0.6 ? 0 : Math.floor(az() * Math.min(red.length, 12)), m = red[j], a = m.de === T1 ? A : B, b = a === A ? B : A;
        const r = await dec(b, a, m.pk, m.id); rx++;
        if (m.v) { dups++; if (!(r.dup || r.err === 'DUP')) malos.push('repetido ' + JSON.stringify(r).slice(0, 60)); } else if (r.text !== m.t) malos.push(i + ' ' + JSON.stringify(r).slice(0, 80));
        if (az() < 0.12 && !m.v) m.v = 1; else red.splice(j, 1);
      }
      if (az() < 0.05) adelanta(az() * 14 * H);
      for (const [a, b] of [[A, B], [B, A]]) for (const d of pide(a)) if (az() > 0.15) await sale(a, b, texto(d)); // el resto: la app se cerró antes de mandarlo
      if (az() < 0.008 && reinicios < 6) { reinicios++; if (az() < 0.5) A = await phone(A.name); else B = await phone(B.name); }
    }
    const e = (ses(A, B).q || {}).e || 0;
    check('2.' + (k + 1) + ' azar: todo abre, lo repetido no entra dos veces y ninguna clave se reutiliza', !malos.length && !reuso && dups > 0, rx + ' recibidos, ' + dups + ' repetidos, ' + reinicios + ' cierres, época ' + e + (malos.length ? ' MAL ' + malos.length + ': ' + malos[0] : ''));
    check('2.' + (k + 1) + 'b y las épocas avanzan', e >= 3, 'época ' + e);
  }

  // 3. Ofertas y respuestas cambiadas, de otra época o de otra sesión: no se usan y la conversación sigue
  {
    const [A, B] = await pareja('C', 'D'), of = await hastaOferta(A, B);
    check('3a sin contestar, B no guarda nada de una oferta mal hecha', await (async () => {
      for (const c of [{ ek: 'AAAA' }, { ek: Buffer.alloc(1184, 255).toString('base64') }, { e: -1 }, { e: 1.5 }, { e: '1' }, { s: 9 }]) { const r = await manda(A, B, { msg: Object.assign({}, of.msg, c) }, 'm' + Math.random()); if (!r.r.text) return false; if ((ses(B, A).q || {}).S) { console.error(JSON.stringify(c).slice(0, 60)); return false; } }
      return !(ses(B, A).q || {}).S && !pide(B).some((d) => d.msg.s === 2);
    })());
    await manda(A, B, of, 'o1'); const re = pide(B).filter((d) => d.msg.s === 2)[0];
    await manda(A, B, of, 'o2'); const re2 = pide(B).filter((d) => d.msg.s === 2)[0];
    check('3b la misma oferta repetida da la MISMA respuesta', !!re && !!re2 && texto(re) === texto(re2));
    const S1 = ses(B, A).q.S, otra = Buffer.from(of.msg.ek, 'base64'); otra[1180] ^= 1;
    await manda(A, B, { msg: Object.assign({}, of.msg, { ek: otra.toString('base64') }) }, 'o3');
    check('3c misma época con otra clave: se ignora y no cambia el secreto', !pide(B).some((d) => d.msg.s === 2) && ses(B, A).q.S === S1);
    const ct = Buffer.from(re.msg.ct, 'base64'); ct[5] ^= 1;
    await manda(B, A, { msg: Object.assign({}, re.msg, { ct: ct.toString('base64') }) }, 'p1');
    await manda(B, A, { msg: Object.assign({}, re.msg, { e: 2 }) }, 'p2');
    check('3d respuesta cambiada: A no mezcla', !!ses(A, B).q.sem && !ses(A, B).q.S && !ses(A, B).es);
    await manda(B, A, re, 'p3'); await una(A, B, 'paso', 'p3a'); await una(B, A, 'paso', 'p3b');
    check('3j sin la época en la cabecera tampoco', await (async () => { const q = await enc(A, B, 'w', 'w1'), g = q.split(':'); return cab(q).length === 4 && (await dec(B, A, 'E2:' + cab(q).slice(0, 3).join('.') + ':' + g[2], 'w1')).err === 'BAD' && (await dec(B, A, q, 'w1')).text === 'w'; })());
    check('3e la buena sí, y A lo dice en la cabecera', cab((await una(A, B, 'hola', 'p4')).pk).length === 4 && ses(B, A).q.e === 1 && !ses(B, A).q.S);
    await manda(A, B, of, 'o4');
    check('3f una oferta ya terminada no abre otra', !pide(B).some((d) => d.msg.s === 2) && !ses(B, A).q.S);
    let err = null; try { await enc(A, B, JSON.stringify(Object.assign({}, of.msg, { k: 'otra_sesion_0000' })), 'o5'); } catch (e) { err = e.code; }
    check('3g para una sesión que no existe no se manda ni se abre otra', err === 'PQR_FUERA' && T.est(A).sessions[B.nx].length === 1, String(err));
    await charla(A, B, 6); check('3h y siguen hablando', true);
    // cabecera con época que B no tiene: BAD y nada avanza
    const pk = await enc(A, B, 'z', 'z1'), f = pk.split(':'); const antes = stores[B.name]['nexo_ratchet.json'];
    const r = await dec(B, A, 'E2:' + cab(pk).slice(0, 3).concat(['99']).join('.') + ':' + f[2], 'z1');
    check('3i época cambiada en la cabecera: no abre ni avanza nada', r.err === 'BAD' && stores[B.name]['nexo_ratchet.json'] === antes && (await dec(B, A, pk, 'z1')).text === 'z');
  }

  // 3k. La respuesta llega en una cadena YA empezada, con mensajes míos ya mandados y perdidos
  {
    const [A, B] = await pareja('E', 'F'), of = await hastaOferta(A, B);
    await manda(A, B, of, 'k1'); const re = pide(B).filter((d) => d.msg.s === 2)[0];
    await una(B, A, 'abro cadena', 'k2'); await enc(A, B, 'perdido 1', 'k3'); await enc(A, B, 'perdido 2', 'k4');
    await manda(B, A, re, 'k5');
    check('3k respuesta en una cadena empezada: espera al paso siguiente', !!ses(A, B).q.S && !ses(A, B).es);
    const t1 = await enc(A, B, 'tarde', 'k6'), ok1 = await una(A, B, 'uno', 'k7'), ok2 = await una(B, A, 'dos', 'k8'); await servicio(A, B);
    const ok3 = await una(A, B, 'tres', 'k9');
    check('3l y entra en él; lo atrasado de la cadena de antes también abre', ok1.ok && ok2.ok && ok3.ok && cab(ok3.pk).length === 4 && !ses(B, A).q.S && (await dec(B, A, t1, 'k6')).text === 'tarde');
    check('3m un repetido de la cadena mezclada es DUP, no «ilegible»', await (async () => { const B2 = await phone('F'); return (await dec(B2, A, ok3.pk, 'k9')).err === 'DUP'; })());
  }

  // 4. Versión anterior en un lado: ni ofertas ni cabeceras de 4 campos
  for (const [n1, n2, viejo] of [['G', 'VIEJOb', 1], ['VIEJOa', 'I', 0]]) {
    const par = await pareja(n1, n2), [A, B] = par; let cuatro = 0, ofertas = 0, mal = 0;
    for (let i = 0; i < 130; i++) { // sin RATCHET_ANTES se imita: lo que pide el cifrado del lado viejo no se manda
      pide(par[viejo]); const a = i % 2 ? B : A, b = a === A ? B : A, u = await una(a, b, 'v' + i, 'v' + i); if (!u.ok) mal++;
      if (cab(u.pk).length === 4) cuatro++; pide(par[viejo]);
      for (const d of pide(par[1 - viejo])) { if (d.msg.s === 1) ofertas++; const m = await manda(par[1 - viejo], par[viejo], d, 'vq' + i); if (m.r.text !== texto(d)) mal++; }
      if (i % 20 === 0) adelanta(DIA);
    }
    check('4 versión anterior ' + (viejo ? 'en quien contesta' : 'en quien abrió') + (T.ANTES ? ' (de verdad)' : '') + ': nada nuevo y todo sigue', !cuatro && !ofertas && !mal, 'cabeceras ' + cuatro + ', ofertas ' + ofertas + ', mal ' + mal);
  }

  // 4c. Quien abrió la sesión se actualiza DESPUÉS de oír «lo entiendo»: la sesión que ya tenían también se renueva
  {
    let [A, B] = await pareja('VIEJOc', 'N'); const oye = async () => { for (const d of pide(B)) await enc(B, A, texto(d), 'n' + Math.random()); };
    for (let i = 0; i < 4; i++) { await una(i % 2 ? B : A, i % 2 ? A : B, 'n', 'na' + i); await oye(); pide(A); } // se cifró y se mandó; el viejo no hizo nada
    const callado = !(ses(A, B).q || {}).di; stores.O = stores.VIEJOc; A = Object.assign(await phone('O'), { nx: A.nx });
    let veces = 0; for (let i = 0; i < 6; i++) { await una(i % 2 ? B : A, i % 2 ? A : B, 'n', 'nb' + i); veces += eventos.N.length; }
    adelanta(DIA + 1); await charla(A, B, 4);
    check('4c el que se actualiza después también renueva; el aviso no se repite en cada mensaje', callado && veces === 0 && (ses(A, B).q || {}).e >= 1 && ses(B, A).q.e === ses(A, B).q.e, JSON.stringify([callado, veces, ses(A, B).q]).slice(0, 160));
  }

  // 4d. Sesión retirada (desatasco): sin semilla ni moneda guardadas
  {
    const [A, B] = await pareja('P', 'Q'), of = await hastaOferta(A, B); await manda(A, B, of, 'q1'); pide(B);
    const antes = !!ses(A, B).q.sem && !!ses(B, A).q.m; await A.run((m) => m.ratchetResync(B.nx, 'x')); await B.run((m) => m.ratchetResync(A.nx, 'x'));
    check('4d al retirar la sesión se borran semilla y moneda', antes && !ses(A, B).q.sem && !ses(B, A).q.m);
  }

  // 5. Sin respuesta: la misma como mucho cada hora; a las 24 h otra época con otra clave
  {
    const [A, B] = await pareja('J', 'K'), of = await hastaOferta(A, B);
    await una(A, B, 'a', 'j1'); const ya = pide(A).length; adelanta(H + 1); await una(A, B, 'b', 'j2'); const rep = pide(A)[0];
    check('5a se repite la misma, no antes de una hora', ya === 0 && !!rep && texto(rep) === texto(of));
    adelanta(DIA); await una(A, B, 'c', 'j3'); const nueva = pide(A)[0];
    check('5b a las 24 h, época y clave nuevas', !!nueva && nueva.msg.e === of.msg.e + 1 && nueva.msg.ek !== of.msg.ek);
    await manda(A, B, nueva, 'j4'); await manda(A, B, of, 'j5'); const rs = pide(B).filter((d) => d.msg.s === 2);
    check('5c la vieja que llega después no pisa a la nueva', rs.length === 1 && rs[0].msg.e === nueva.msg.e && ses(B, A).q.e === nueva.msg.e);
  }
};
