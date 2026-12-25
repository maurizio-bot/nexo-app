// F-189: dos teléfonos con dos enlaces Bluetooth a la vez entre ellos. Dos máquinas de verdad (gemelo link_core.js, el mismo que LinkCore.kt
// por los vectores) enfrentadas por una radio de mentira y un reloj de mentira: nada depende del reloj ni del azar.
// Lo que se exige: queda UNA conexión y es la que contesta; nunca se corta la que contesta para quedarse con una muda; si Android no hace
// caso del corte, se deja de insistir; y dos teléfonos con esta versión no cortan cada uno la suya (se quedarían sin ninguna).
'use strict';
const { LinkCore } = require('./link_core.js');
const A = 'nxaaaaaaaa', B = 'nxbbbbbbbb';

// abre: quién abrió cada conexión ('A' o 'B') y cuándo; muda: { i, at } = desde esa hora por esa conexión no pasa nada;
// sordoA: el Android de A no hace caso de los cortes; viejaB: B no corta repetidos; sinClaveB: hasta esa hora B no puede probar a A
function corre({ myA, myB, abre, muda, sordoA, viejaB, sinClaveB, hasta }) {
  let now = 1000;
  const t = { A: { my: myA, otro: myB, f: new LinkCore(myA, 0, () => 0.5) }, B: { my: myB, otro: myA, f: new LinkCore(myB, 0, () => 0.5) } };
  // cada lado ve la conexión por otra dirección, y en orden contrario: el desempate por dirección no puede ser lo que los ponga de acuerdo
  const con = abre.map((x, i) => ({ i, ab: x[0], at: x[1], viva: false, macA: 'aabbccddee0' + (i + 1), macB: 'aabbccddee1' + (9 - i) }));
  const cola = []; const cortes = []; let minVivas = 99, hubo = false;
  const pon = (at, fn) => { cola.push({ at, n: cola.n = (cola.n || 0) + 1, fn }); };
  const mudaAhora = (c) => !!muda && muda.i === c.i && now >= muda.at;
  const tabla = (q) => { const r = [[], []]; for (const c of con) if (c.viva) r[c.ab === q ? 0 : 1].push({ mac: c['mac' + q], connected: true, subscribed: true, mtu: 247, coded: false, nx: t[q].otro }); return r; };
  const sync = (q) => haz(q, t[q].f.sync(...tabla(q), now));
  function haz(q, outs) {
    for (const o of outs || []) {
      const c = con.find((k) => k['mac' + q] === o.mac), p = q === 'A' ? 'B' : 'A';
      if (!c) continue;
      if (o.t === 'lp') {
        const id = o.id;
        pon(now + 50, () => { if (c.viva && !mudaAhora(c)) haz(p, t[p].f.lpIn(c.ab === p ? 'c' : 's', c['mac' + p], t[q].my, true, now)); });
        pon(now + 100, () => { if (c.viva && !mudaAhora(c)) haz(q, t[q].f.lpAck(c['mac' + q], id, q === 'B' && now < (sinClaveB || 0) ? 'sinclave' : 'ok', true, now)); });
      } else if (o.t === 'cut') {
        if (q === 'B' && viejaB && o.why === 'repetido') continue;
        cortes.push({ q, i: c.i, why: o.why, at: now, muda: mudaAhora(c), otras: con.filter((k) => k !== c && k.viva && !mudaAhora(k)).length });
        if (q === 'A' && sordoA) continue;
        pon(now + 20, () => { if (!c.viva) return; c.viva = false; sync('A'); sync('B'); });
      }
    }
  }
  for (const c of con) pon(c.at, () => { c.viva = true; sync('A'); sync('B'); });
  if (sinClaveB) pon(sinClaveB, () => haz('B', t.B.f.keys(now)));
  for (let k = 0; k < 200000; k++) {
    cola.sort((x, y) => x.at - y.at || x.n - y.n);
    const w = ['A', 'B'].map((q) => t[q].f.nextWake()).filter((x) => x > 0);
    const sig = Math.min(cola.length ? cola[0].at : Infinity, ...w.map((x) => Math.max(x, now + 1)));
    if (sig > hasta) break;
    now = sig;
    if (cola.length && cola[0].at <= now) cola.shift().fn(); else for (const q of ['A', 'B']) { const x = t[q].f.nextWake(); if (x > 0 && x <= now) haz(q, t[q].f.tick(now)); }
    const v = con.filter((c) => c.viva && !mudaAhora(c)).length; if (v) hubo = true; if (hubo) minVivas = Math.min(minVivas, v);
  }
  return { quedan: con.filter((c) => c.viva).map((c) => c.i), cortes, minVivas, now };
}

const H = 3600000, fallos = [], ver = {};
const exige = (n, ok, r) => { ver[n] = !!ok; if (!ok) fallos.push(n + ' ' + JSON.stringify({ quedan: r.quedan, minVivas: r.minVivas, n: r.cortes.length, cortes: r.cortes.slice(0, 6).map((c) => c.q + c.i + ' ' + c.why + ' ' + c.at) })); };
const dos = [['B', 1000], ['B', 2000]];
let r;
// el caso del diagnóstico: él abrió las dos y su versión no corta
r = corre({ myA: A, myB: B, abre: dos, viejaB: true, hasta: 10 * 60000 });
exige('queda_una', r.quedan.length === 1 && r.minVivas >= 1 && r.cortes.length === 1, r);
// una enmudece, a cualquier hora alrededor de los 30 s y sea cual sea: la que contesta no se corta nunca
for (const i of [0, 1]) {
  const malos = [];
  for (let at = 20000; at <= 45000; at += 250) {
    const x = corre({ myA: A, myB: B, abre: dos, viejaB: true, muda: { i, at }, hasta: 5 * 60000 });
    // vale si, al enmudecer, ya se había cortado la otra (no había manera de saberlo)
    if (x.cortes.some((c) => !c.muda && c.at >= at + 3000) || (x.minVivas < 1 && !x.cortes.some((c) => !c.muda && c.at < at + 3000))) malos.push([at, x]);
  }
  exige('muda_' + i, !malos.length, malos.length ? malos[0][1] : r); if (malos.length) ver['muda_' + i + '_horas'] = malos.length;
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
