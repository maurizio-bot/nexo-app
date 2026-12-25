// F-189: dos teléfonos con dos enlaces Bluetooth a la vez entre ellos. Dos máquinas de verdad (gemelo link_core.js, el mismo que LinkCore.kt
// por los vectores) enfrentadas por una radio de mentira y un reloj de mentira: nada depende del reloj ni del azar.
// Lo que se exige: queda UNA conexión y es la que contesta; nunca se corta la que contesta para quedarse con una muda; si Android no hace
// caso del corte, se deja de insistir; y dos teléfonos con esta versión no cortan cada uno la suya (se quedarían sin ninguna).
'use strict';
const { LinkCore } = require('./link_core.js');
const A = 'nxaaaaaaaa', B = 'nxbbbbbbbb';

// abre: quién abrió cada conexión ('A' o 'B') y cuándo; muda: { i, at } = desde esa hora por esa conexión no pasa nada;
// sordoA: el Android de A no hace caso de los cortes; viejaB: B no corta repetidos; sinClaveB: hasta esa hora B no puede probar a A
// mudas(i, t): por la conexión i no pasa nada a la hora t; datos: B manda algo por todas cada tantos ms; suscribe[i]: a qué hora se suscribe
function corre({ myA, myB, abre, muda, mudas, sordoA, viejaB, sinClaveB, datos, suscribe, vieja, noContesta, helada, sinClaveA, corte, pierde, demora, hasta }) {
  // vieja: ese lado tiene la versión anterior (solo su regla de siempre); noContesta(i, t): A deja de recibir respuestas por i, aunque oiga
  // datos; helada: [desde, hasta] = A congelado: lo que le llega espera en cola y su reloj no corre
  // pierde: { q, i, n } = las n primeras respuestas a q por la conexión i no llegan; demora: lo que tarda la respuesta (50 ms si no se dice)
  let now = 1000, preguntas = 0, perdidas = 0;
  const t = { A: { my: myA, otro: myB, f: new LinkCore(myA, 0, () => 0.5) }, B: { my: myB, otro: myA, f: new LinkCore(myB, 0, () => 0.5) } };
  // cada lado ve la conexión por otra dirección, y en orden contrario: el desempate por dirección no puede ser lo que los ponga de acuerdo
  const con = abre.map((x, i) => ({ i, ab: x[0], at: x[1], viva: false, macA: 'aabbccddee0' + (i + 1), macB: 'aabbccddee1' + (9 - i) }));
  for (const q of vieja || '') { t[q].f.dial.dupCut.get = () => 99; t[q].f.dial.antes = true; }
  const cola = []; const cortes = []; let minVivas = 99, hubo = false;
  const pon = (at, fn) => { cola.push({ at, n: cola.n = (cola.n || 0) + 1, fn }); };
  const mudaAhora = (c) => (!!muda && muda.i === c.i && now >= muda.at) || (!!mudas && mudas(c.i, now));
  const fria = () => !!helada && now >= helada[0] && now < helada[1];
  const tabla = (q) => { const r = [[], []]; for (const c of con) if (c.viva) r[c.ab === q ? 0 : 1].push({ mac: c['mac' + q], connected: true, subscribed: !(suscribe && now < suscribe[c.i]), mtu: 247, coded: false, nx: t[q].otro }); return r; };
  const sync = (q) => haz(q, t[q].f.sync(...tabla(q), now));
  function haz(q, outs) {
    for (const o of outs || []) {
      const c = con.find((k) => k['mac' + q] === o.mac), p = q === 'A' ? 'B' : 'A';
      if (!c) continue;
      if (o.t === 'lp') {
        const id = o.id; if (q === 'A') preguntas++;
        pon(now + 50, () => { if (c.viva && !mudaAhora(c)) {
          // como LinkHost.lpRx: se apunta la pregunta y por una conexión que se está cortando no se contesta (las versiones de antes, sí)
          const nueva = t[p].f.asked && !(vieja || '').includes(p) && !(viejaB && p === 'B'); if (nueva) t[p].f.asked(c['mac' + p], now);
          haz(p, t[p].f.lpIn(c.ab === p ? 'c' : 's', c['mac' + p], t[q].my, true, now));
          if (nueva && !t[p].f.contesta(c['mac' + p])) return;
          if (pierde && pierde.q === q && pierde.i === c.i && perdidas < pierde.n) { perdidas++; return; }
          pon(now + (demora || 50), () => { if (c.viva && !mudaAhora(c)) { const da = () => haz(q, t[q].f.lpAck(c['mac' + q], id, now < ((q === 'B' ? sinClaveB : sinClaveA) || 0) ? 'sinclave' : 'ok', true, now)); if (q === 'A' && noContesta && noContesta(c.i, now)) return; if (q === 'A' && fria()) pon(helada[1], da); else da(); } });
        } });
      } else if (o.t === 'cut') {
        if (q === 'B' && viejaB && o.why === 'repetido') continue;
        cortes.push({ q, i: c.i, why: o.why, at: now, muda: mudaAhora(c), otras: con.filter((k) => k !== c && k.viva && !mudaAhora(k)).length });
        if (q === 'A' && sordoA) continue;
        pon(now + (corte || 20), () => { if (!c.viva) return; c.viva = false; sync('A'); sync('B'); });
      }
    }
  }
  for (const c of con) pon(c.at, () => { c.viva = true; sync('A'); sync('B'); });
  for (const at of suscribe || []) pon(at, () => { sync('A'); sync('B'); });
  if (datos) { const manda = () => { for (const c of con) if (c.viva && !mudaAhora(c)) haz('A', t.A.f.heard(c.ab === 'A' ? 'c' : 's', c.macA, now)); pon(now + datos, manda); }; pon(3000, manda); }
  if (sinClaveA) pon(sinClaveA, () => haz('A', t.A.f.keys(now)));
  if (sinClaveB) pon(sinClaveB, () => haz('B', t.B.f.keys(now)));
  for (let k = 0; k < 200000; k++) {
    cola.sort((x, y) => x.at - y.at || x.n - y.n);
    const w = ['A', 'B'].map((q) => { const x = t[q].f.nextWake(); return q === 'A' && x > 0 && helada && x >= helada[0] && x <= helada[1] ? helada[1] + 5 : x; }).filter((x) => x > 0);
    const sig = Math.min(cola.length ? cola[0].at : Infinity, ...w.map((x) => Math.max(x, now + 1)));
    if (sig > hasta) break;
    now = sig;
    if (cola.length && cola[0].at <= now) cola.shift().fn(); else for (const q of ['A', 'B']) { if (q === 'A' && fria()) continue; const x = t[q].f.nextWake(); if (x > 0 && x <= now) haz(q, t[q].f.tick(now)); }
    const v = con.filter((c) => c.viva && !mudaAhora(c)).length; if (v) hubo = true; if (hubo) minVivas = Math.min(minVivas, v);
  }
  return { quedan: con.filter((c) => c.viva).map((c) => c.i), cortes, minVivas, now, preguntas };
}

const H = 3600000, fallos = [], ver = {};
const exige = (n, ok, r) => { ver[n] = !!ok; if (!ok) fallos.push(n + ' ' + JSON.stringify({ quedan: r.quedan, minVivas: r.minVivas, n: r.cortes.length, cortes: r.cortes.slice(0, 6).map((c) => c.q + c.i + ' ' + c.why + ' ' + c.at) })); };
const dos = [['B', 1000], ['B', 2000]];
let r;
// el caso del diagnóstico: él abrió las dos y su versión no corta
r = corre({ myA: A, myB: B, abre: dos, viejaB: true, hasta: 10 * 60000 });
exige('queda_una', r.quedan.length === 1 && r.minVivas >= 1 && r.cortes.length === 1, r);
ver.queda_una_a_los_s = Math.round((r.cortes[0] || { at: 0 }).at / 100) / 10;
// una enmudece, a cualquier hora alrededor de los 30 s y sea cual sea: la que contesta no se corta nunca
for (const i of [0, 1]) {
  const malos = [];
  for (let at = 20000; at <= 45000; at += 250) {
    const x = corre({ myA: A, myB: B, abre: dos, viejaB: true, muda: { i, at }, hasta: 5 * 60000 });
    // vale si, al enmudecer, ya se había cortado la otra (no había manera de saberlo)
    if (x.cortes.some((c) => !c.muda && c.at >= at + 150) || (x.minVivas < 1 && !x.cortes.some((c) => !c.muda && c.at < at + 150))) malos.push([at, x]);
  }
  exige('muda_' + i, !malos.length, malos.length ? malos[0][1] : r); if (malos.length) ver['muda_' + i + '_horas'] = malos.length;
}
// una tercera recién nacida que enmudece: no se cortan por ella las dos buenas
{
  const malos = [];
  for (let at = 30200; at <= 70000; at += 100) { const x = corre({ myA: A, myB: B, abre: [...dos, ['B', 30000]], viejaB: true, muda: { i: 2, at }, hasta: 3 * 60000 }); if (x.minVivas < 1 && !x.cortes.some((c) => !c.muda && c.at < at + 150)) malos.push(x); }
  exige('tercera_muda', !malos.length, malos[0] || r); if (malos.length) ver.tercera_muda_horas = malos.length;
}
// con datos entrando sin parar por las dos (aplazaban la pregunta sin fin), también queda una, y pronto
for (const datos of [500, 1000, 2900]) { r = corre({ myA: A, myB: B, abre: dos, viejaB: true, datos, hasta: 60000 }); exige('datos_' + datos, r.quedan.length === 1 && r.minVivas >= 1, r); }
// sordo y, además, una que enmudece 20 s cada 4 min: la cuenta de intentos no se rearma
for (const i of [0, 1]) { r = corre({ myA: A, myB: B, abre: dos, viejaB: true, sordoA: true, mudas: (k, t) => k === i && t % 240000 < 20000 && t > 60000, hasta: 6 * H }); exige('sordo_y_muda_' + i, r.cortes.filter((c) => c.why === 'repetido').length <= 6, r); }
// la primera se suscribe después que la segunda y las claves de B llegan justo cuando A decide: los dos eligen la misma
{
  const malos = [];
  for (let k = 31000; k <= 36000; k += 20) { const x = corre({ myA: A, myB: B, abre: dos, suscribe: [2900, 2050], sinClaveB: k, hasta: 3 * 60000 }); if (x.minVivas < 1 || x.quedan.length !== 1) malos.push(x); }
  exige('claves_justo', !malos.length, malos[0] || r); if (malos.length) ver.claves_justo_horas = malos.length;
}
// uno con la versión anterior y el otro con esta, claves de B a cualquier hora y suscripciones en orden contrario: eligen la misma
for (const vieja of ['A', 'B']) for (const [myA, myB] of [[A, B], [B, A]]) {
  const malos = [], ks = []; for (let k = 2000; k <= 8000; k += 20) ks.push(k); for (let k = 31000; k <= 36000; k += 20) ks.push(k);
  for (const k of ks) for (const d of [-150, -40, 0, 40, 150]) {
    const pon = (v) => corre({ myA, myB, abre: dos, suscribe: [2900, 2050], sinClaveB: k, sinClaveA: k + d, corte: 200, vieja: v, hasta: 3 * 60000 }), x = pon(vieja);
    if (x.minVivas < 1 && pon('AB').minVivas >= 1) malos.push(x);   // las que ya fallaban con la versión anterior en los dos no son de esta regla
  }
  exige('mezcla_vieja' + vieja + '_' + (myA < myB ? 'A' : 'B') + 'menor', !malos.length, malos[0] || r); if (malos.length) ver['mezcla_' + vieja + myA.slice(2, 3)] = malos.length;
}
// EL CASO ESTRECHO (coordinación 25-12): cada lado probó sus conexiones en otro orden (se perdió la primera respuesta de una) y las claves del que abrió
// llegan justo cuando A va a cortar: nunca corta cada uno la suya, ni con las respuestas lentas, los dos nuevos o uno de antes
for (const vieja of ['', 'B']) for (const [myA, myB] of [[A, B], [B, A]]) for (const abre of [dos, [['A', 1000], ['A', 2000]]]) {
  if (vieja && abre !== dos) continue;   // si decide el de antes y el nuevo solo espera, abajo: antes_decide
  const malos = []; let casos = 0;
  for (const q of ['A', 'B']) for (const i of [0, 1]) for (const demora of [50, 700]) for (let k = 28000; k <= 52000; k += 100) {
    casos++; const x = corre({ myA, myB, abre, vieja, pierde: { q, i, n: 1 }, demora, ['sinClave' + abre[0][0]]: k, corte: 200, hasta: 4 * 60000 });
    if (x.minVivas < 1 || x.quedan.length !== 1) malos.push(x);
  }
  const nom = 'estrecho_' + (vieja ? 'viejaB_' : '') + (myA < myB ? 'A' : 'B') + 'menor_abre' + abre[0][0];
  exige(nom, !malos.length, malos[0] || r); ver[nom + '_malos'] = malos.length + ' de ' + casos; ver[nom + '_sin_bt'] = malos.filter((x) => x.minVivas < 1).length;
}
// la elegida se oye pero no contesta: no se corta nada y no se le pregunta sin fin
r = corre({ myA: A, myB: B, abre: dos, viejaB: true, datos: 1000, noContesta: (i, t) => i === 1 && t > 20000, hasta: H });
exige('oye_no_contesta', r.cortes.length === 0 && r.preguntas <= 130, r); ver.oye_no_contesta_preguntas = r.preguntas;
// A se congela con la respuesta en cola y, mientras, la elegida muere: esa respuesta vieja no vale para cortar la buena
{
  const malos = [];
  for (const dura of [2000, 4000, 5000, 10000, 60000]) for (let h = 28000; h <= 36000; h += 20) { const x = corre({ myA: A, myB: B, abre: dos, viejaB: true, helada: [h, h + dura], muda: { i: 1, at: h + 200 }, hasta: 5 * 60000 }); if (x.minVivas < 1 && !x.cortes.some((c) => !c.muda && c.at < h + 350)) malos.push(x); }
  exige('helada', !malos.length, malos[0] || r); if (malos.length) ver.helada_horas = malos.length;
}
// el Android de A no hace caso: se insiste pocas veces, siempre a la misma, y se deja
r = corre({ myA: A, myB: B, abre: dos, viejaB: true, sordoA: true, hasta: H });
exige('sordo_se_deja', r.cortes.length >= 1 && r.cortes.length <= 3 && new Set(r.cortes.map((c) => c.i)).size === 1 && r.quedan.length === 2, r);
// los dos con esta versión, todos los repartos de quién abrió y de quién tiene el NEXO ID menor
for (const [myA, myB] of [[A, B], [B, A]]) for (const abre of [['B', 'B'], ['A', 'A'], ['A', 'B'], ['B', 'A']]) for (const sinClaveB of [0, 31000, 32000, 32100, 33000, 40000]) {
  r = corre({ myA, myB, abre: [[abre[0], 1000], [abre[1], 2000]], sinClaveB, hasta: 10 * 60000 });
  const n = 'dos_nuevas_' + (myA < myB ? 'A' : 'B') + 'menor_' + abre.join('') + '_' + sinClaveB;
  exige(n, r.quedan.length === 1 && r.minVivas >= 1, r); if (ver[n]) delete ver[n];
}
console.log('REPETIDODOS ' + JSON.stringify({ ok: !fallos.length, ver, fallos: fallos.slice(0, 8), nfallos: fallos.length }));
process.exit(fallos.length ? 1 : 0);
