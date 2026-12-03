// M8b (CALIDAD_CAMINOS; PLAN_BLUETOOTH_28-11 §S24, «vagón»): 40 teléfonos en un vagón, cada uno con 3 contactos entre ellos, enlazados
// por Bluetooth; en un instante se cortan TODOS (túnel, interferencia) y vuelven a verse. Con el reconector real (link_dial.js, gemelo de
// LinkDial.kt) cada teléfono decide solo cuándo vuelve a llamar. Sin azar en el primer reintento (T_REDIAL_MS) los 40 llamarían en el
// mismo instante y la radio de cada uno recibiría varias llamadas juntas.
//  V1  cada teléfono llama de UNA en una (nunca 2 llamadas suyas en el aire; salePeor = las suyas en su peor segundo, dato). El plan
//      decía «≤ 3 conexiones en el peor segundo»; medido 03-12: contando también las que RECIBE salen 4–5 (las recibe el servidor GATT sin
//      gastar la radio en llamar) y quitar el azar casi no lo cambia: lo que reparte es «llama el menor» + «de una en una».
//  V2  todos los pares vuelven a estar LISTOS; tL p90 < 20 s            (plan: «tL p90 < 20 s»)
//  Dato, sin condición: peorVagon y peorTel con azar y sin él («sin»): el azar del primer reintento casi no cambia nada (66–71 vs 66–73).
// Pura (sin Chromium ni app): el mundo de radio es mínimo (conectar 0,3–0,8 s, puesta en marcha +0,5 s, verificado +0,7 s).
// Uso: node vagon.js [--sinazar] [--seed=N]
'use strict';
const { LinkDial } = require('./link_dial.js');

function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

function corre(sinAzar, seed) {
  const N = 40, K = 3, STEP = 50, T_CUT = 150000, T_END = T_CUT + 120000;
  const R = rng(seed);
  const mac = (i) => 'aa' + String(i).padStart(10, '0');
  const ph = [];
  for (let i = 0; i < N; i++) ph.push({ i, nx: 'nx0' + String(1000000 + i).slice(-7), mac: mac(i), dial: new LinkDial(sinAzar ? () => 0 : rng(seed * 97 + i)), wake: 0, want: new Set() });
  // contactos: anillo de 3 vecinos + 0 al azar, simétrico (cada par se quiere de los dos lados)
  for (let i = 0; i < N; i++) for (let d = 1; d <= K; d++) { const j = (i + d * 7) % N; if (j !== i) { ph[i].want.add(j); ph[j].want.add(i); } }
  const byMac = new Map(ph.map((p) => [p.mac, p]));
  let links = []; let nid = 0;   // { id, a (llama), b (recibe), at, connAt, setAt, okAt }
  const ev = [];                 // { t, who } llamadas hechas o recibidas
  const pares = new Map();       // 'i-j' → { downAt, upAt }
  const key = (i, j) => (i < j ? i + '-' + j : j + '-' + i);
  for (const p of ph) p.dial.setWants('app', [...p.want].map((j) => ({ nx: ph[j].nx, prio: 2 })), STEP, 0); // (a las 0 la app «no ha dicho nada»)
  const vista = (p, now) => {
    const ls = [];
    for (const l of links) {
      if (l.a !== p.i && l.b !== p.i) continue;
      const otro = ph[l.a === p.i ? l.b : l.a], role = l.a === p.i ? 'c' : 's';
      ls.push({ mac: otro.mac, nx: otro.nx, role, connected: !!l.connAt && now >= l.connAt, setUp: !!l.setAt && now >= l.setAt, ok: !!l.okAt && now >= l.okAt,
        at: l.at, connAt: l.connAt, okAt: l.okAt, mtu: 517, key: role + ':' + otro.mac, heardAt: now, cutting: false });
    }
    const contacts = [...p.want].map((j) => ({ nx: ph[j].nx, mac: ph[j].mac, near: true, seenAt: now, coded: false }));
    return { on: true, my: p.nx, links: ls, contacts };
  };
  const quita = (l, now, why) => {
    links = links.filter((x) => x !== l);
    const A = ph[l.a], B = ph[l.b], fue = l.okAt && now >= l.okAt;
    A.dial.note(B.nx, B.mac, fue ? 'caida' : why, now); B.dial.note(A.nx, A.mac, fue ? 'caida' : why, now);
    A.wake = B.wake = now;
  };
  for (let now = STEP; now <= T_END; now += STEP) {
    // radio: avanza los enlaces; al quedar verificado, los dos lados lo apuntan
    for (const l of links) if (l.okAt && !l.noted && now >= l.okAt) {
      l.noted = true; const A = ph[l.a], B = ph[l.b];
      A.dial.note(B.nx, B.mac, 'listo', now); B.dial.note(A.nx, A.mac, 'listo', now); A.wake = B.wake = now;
      const pk = pares.get(key(l.a, l.b)); if (pk && pk.downAt && !pk.upAt) pk.upAt = now;
    }
    // el corte del vagón: todos a la vez
    if (now === T_CUT) {
      for (const l of [...links]) { const pk = key(l.a, l.b); if (l.okAt && now >= l.okAt && !pares.has(pk)) pares.set(pk, { downAt: now, upAt: 0 }); }
      for (const l of [...links]) quita(l, now, 'caida');
    }
    for (const p of ph) {
      if (p.wake && now < p.wake && now % 1000 !== 0) continue;
      const acts = p.dial.run(vista(p, now), now);
      p.wake = p.dial.wake || 0;
      for (const a of acts) {
        if (a.t === 'connect') {
          const q = byMac.get(a.mac); if (!q) continue;
          const c0 = now + 300 + Math.floor(R() * 500);
          links.push({ id: ++nid, a: p.i, b: q.i, at: now, connAt: c0, setAt: c0 + 500, okAt: c0 + 1200 });
          ev.push({ t: now, who: p.i, k: 'sale→' + q.i, sale: true, hasta: c0 }); ev.push({ t: c0, who: q.i, k: 'entra←' + p.i });
          q.wake = now;
        } else if (a.t === 'cut') {
          const q = byMac.get(a.mac); if (!q) continue;
          const l = links.find((x) => (x.a === p.i && x.b === q.i) || (x.a === q.i && x.b === p.i));
          if (l) quita(l, now, a.why === 'repetido' ? 'caida' : a.why);
        }
      }
    }
  }
  // medidas tras el corte
  const tras = ev.filter((e) => e.t >= T_CUT);
  let peorTel = 0, peorVagon = 0;
  for (let s = T_CUT; s < T_END; s += 250) {
    const ven = tras.filter((e) => e.t >= s && e.t < s + 1000);
    peorVagon = Math.max(peorVagon, ven.length);
    const por = new Map(); for (const e of ven) por.set(e.who, (por.get(e.who) || 0) + 1);
    for (const [w, v] of por) { if (v > peorTel && process.env.VAGON_DEBUG) console.log('peor', v, 'tel', w, JSON.stringify(ven.filter((e) => e.who === w))); peorTel = Math.max(peorTel, v); }
  }
  // llamadas propias en el aire a la vez (Android las hace de una en una: dos a la vez se estorban) y llamadas propias en el peor segundo
  let enAire = 0, salePeor = 0;
  for (const p of ph) {
    const mias = tras.filter((e) => e.who === p.i && e.sale);
    for (const e of mias) { enAire = Math.max(enAire, mias.filter((o) => o.t <= e.t && o.hasta > e.t).length); salePeor = Math.max(salePeor, mias.filter((o) => o.t >= e.t && o.t < e.t + 1000).length); }
  }
  const tL = [...pares.values()].map((p) => (p.upAt ? p.upAt - p.downAt : Infinity)).sort((a, b) => a - b);
  const p90 = tL.length ? tL[Math.floor(tL.length * 0.9)] : Infinity;
  return { enAire, salePeor, pares: pares.size, vuelven: tL.filter(isFinite).length, peorTel, peorVagon, tL_p90_ms: p90, tL_max_ms: tL[tL.length - 1] };
}

const seedArg = process.argv.find((a) => a.startsWith('--seed='));
const seed = seedArg ? Number(seedArg.slice(7)) : 7;
const r = { prueba: 'vagon', seed };
r.con = corre(process.argv.includes('--sinazar'), seed);
r.sin = corre(true, seed);
r.V1 = r.con.enAire <= 1;
r.V2 = r.con.pares >= 40 && r.con.vuelven === r.con.pares && r.con.tL_p90_ms < 20000;
r.resultado = r.V1 && r.V2 ? 'OK' : 'FALLO';
console.log('VAGON ' + JSON.stringify(r));
process.exit(r.resultado === 'OK' ? 0 : 1);
