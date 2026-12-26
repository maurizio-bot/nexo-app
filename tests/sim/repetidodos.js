// F-189: dos teléfonos con dos conexiones Bluetooth a la vez entre ellos. Dos máquinas de verdad (gemelo link_core.js, el mismo que LinkCore.kt por
// los vectores) enfrentadas por una radio y un reloj de mentira: nada depende del reloj ni del azar.
// Lo de Android que faltaba aquí: avisa TAMBIÉN al servidor de las conexiones que abrimos nosotros (PluginBtState.kt), así que cada conexión mía sale
// además como «del otro», sin suscribir y en la misma dirección. Con el NEXO ID mayor, eso hacía que el que abrió las dos no eligiera nunca.
// Se exige: queda UNA, y nunca se quedan sin ninguna, también con la versión de antes en cualquiera de los dos lados.
'use strict';
const fs = require('fs'), path = require('path'), Module = require('module');
const { LinkCore } = require('./link_core.js');
const A = 'nxaaaaaaaa', B = 'nxbbbbbbbb';

// La versión de antes: el mismo archivo sin quitar el papel que Android repite
const CoreAntes = (() => {
  const src = fs.readFileSync(path.join(__dirname, 'link_dial.js'), 'utf8'), viejo = src.replace(/ls\.filter\(\(l\) => !eco\(l\)\)/, 'ls');
  const carga = (nom, txt, req) => { const m = new Module(path.join(__dirname, nom), module); m.filename = path.join(__dirname, nom); m.paths = module.paths; const r = m.require.bind(m); m.require = (x) => (req && req[x]) || r(x); m._compile(txt, m.filename); return m.exports; };
  const dial = carga('link_dial_antes.js', viejo), C = carga('link_core_antes.js', fs.readFileSync(path.join(__dirname, 'link_core.js'), 'utf8'), { './link_dial.js': dial }).LinkCore;
  C.distinto = viejo !== src; return C;
})();

// abre: quién abrió cada conexión y cuándo; vieja: lados con la versión de antes; suscribe[i]: hora de su suscripción; claves: { A, B } = desde cuándo puede
// probar al otro; demora: lo que tarda una respuesta; corte: lo que tarda un corte; muda: { i, at }; doble: { i, at } = el otro termina además, a esa hora, una
// llamada suya por la misma conexión (los dos papeles en una); eco: Android repite como «del otro» lo que abrí yo
function corre({ myA, myB, abre, vieja = '', suscribe, claves = {}, demora = 50, corte = 20, muda, doble, eco = true, sordo = '', hasta }) {
  let now = 1000; const nuevo = (q, my) => new (vieja.includes(q) ? CoreAntes : LinkCore)(my, 0, () => 0.5);
  const t = { A: { my: myA, otro: myB, f: nuevo('A', myA) }, B: { my: myB, otro: myA, f: nuevo('B', myB) } };
  // cada lado ve la conexión por otra dirección, y en orden contrario: el desempate por dirección no puede ser lo que los ponga de acuerdo
  const con = abre.map((x, i) => ({ i, ab: x[0], at: x[1], viva: false, macA: 'aabbccddee0' + (i + 1), macB: 'aabbccddee1' + (9 - i) }));
  const cola = [], cortes = []; let minVivas = 99, hubo = false, n = 0, una = 0;
  const pon = (at, fn) => cola.push({ at, n: n++, fn });
  const calla = (c) => !!muda && muda.i === c.i && now >= muda.at;
  const tabla = (q) => {
    const r = [[], []];
    for (const c of con) if (c.viva) {
      const mia = c.ab === q, d = !!doble && doble.i === c.i, dl = d && now >= doble.at, sub = !(suscribe && now < suscribe[c.i]);
      const pone = (k, s) => r[k].push({ mac: c['mac' + q], connected: true, subscribed: s, mtu: 247, coded: false, nx: t[q].otro });
      pone(mia ? 0 : 1, sub);
      if (mia ? (eco || d) : d) pone(mia ? 1 : 0, dl);
    }
    return r;
  };
  const sync = (q) => haz(q, t[q].f.sync(...tabla(q), now));
  function haz(q, outs) {
    for (const o of outs || []) {
      const c = con.find((k) => k['mac' + q] === o.mac), p = q === 'A' ? 'B' : 'A'; if (!c) continue;
      if (o.t === 'lp') pon(now + 50, () => { if (!c.viva || calla(c)) return;
        haz(p, t[p].f.lpIn(c.ab === p ? 'c' : 's', c['mac' + p], t[q].my, true, now));
        pon(now + (typeof demora === 'function' ? demora(c.i) : demora), () => { if (c.viva && !calla(c)) haz(q, t[q].f.lpAck(c['mac' + q], o.id, now < (claves[q] || 0) ? 'sinclave' : 'ok', true, now)); });
      });
      else if (o.t === 'cut') { cortes.push({ q, i: c.i, why: o.why, at: now }); if (!sordo.includes(q)) pon(now + corte, () => { if (!c.viva) return; c.viva = false; sync('A'); sync('B'); }); }
    }
  }
  const ambos = () => { sync('A'); sync('B'); };
  for (const c of con) pon(c.at, () => { c.viva = true; ambos(); });
  for (const at of suscribe || []) pon(at, ambos);
  if (doble) pon(doble.at, ambos);
  for (const q of ['A', 'B']) if (claves[q]) pon(claves[q], () => haz(q, t[q].f.keys(now)));
  for (let k = 0; k < 200000; k++) {
    cola.sort((x, y) => x.at - y.at || x.n - y.n);
    const w = ['A', 'B'].map((q) => t[q].f.nextWake()).filter((x) => x > 0), sig = Math.min(cola.length ? cola[0].at : Infinity, ...w.map((x) => Math.max(x, now + 1)));
    if (sig > hasta) break;
    now = sig;
    if (cola.length && cola[0].at <= now) cola.shift().fn(); else for (const q of ['A', 'B']) { const x = t[q].f.nextWake(); if (x > 0 && x <= now) haz(q, t[q].f.tick(now)); }
    const v = con.filter((c) => c.viva && !calla(c)).length; if (v) hubo = true; if (hubo) minVivas = Math.min(minVivas, v);
    // sordo: el Android de ese lado no hace caso de los cortes
    if (v >= 2) una = 0; else if (!una) una = now;
  }
  return { quedan: con.filter((c) => c.viva).map((c) => c.i), cortes, minVivas, una };
}

module.exports = { corre, A, B };
if (require.main !== module) return;

const fallos = [], ver = {}, MIN = 60000;
const dice = (r) => ({ quedan: r.quedan, minVivas: r.minVivas, cortes: r.cortes.slice(0, 6).map((c) => c.q + c.i + ' ' + c.why + ' ' + c.at) });
const exige = (n, ok, r) => { if (!ok) fallos.push(n + ' ' + JSON.stringify(dice(r))); };
if (!CoreAntes.distinto) fallos.push('la versión de antes no se distingue de la nueva: la prueba no compara nada');
const ordenes = [[A, B], [B, A]], quien = (my) => (my === A ? 'Amenor' : 'Bmenor');

// 1. B abrió las dos (o las abrió A), los dos repartos de NEXO ID: queda una en segundos, y ninguno se queda sin ninguna. El que abrió tiene la versión nueva
for (const [myA, myB] of ordenes) for (const q of ['A', 'B']) for (const vieja of ['', q === 'A' ? 'B' : 'A']) for (const eco of [true, false]) {
  const r = corre({ myA, myB, abre: [[q, 1000], [q, 2000]], vieja, eco, hasta: 25 * MIN }), n = 'abrio_' + q + '_' + quien(myA) + '_vieja' + vieja + (eco ? '' : '_sin_eco');
  exige(n, r.quedan.length === 1 && r.minVivas >= 1 && r.una <= 15000 && new Set(r.cortes.map((c) => c.i)).size === 1, r);
  ver.una_a_los_ms = Math.max(ver.una_a_los_ms || 0, r.una);
}
// el caso de los 22 min, con la versión de antes: siguen las dos. Si esto deja de pasar, la prueba ya no representa el caso
{ const r = corre({ myA: A, myB: B, abre: [['B', 1000], ['B', 2000]], vieja: 'AB', hasta: 22 * MIN }); exige('antes_seguian_dos', r.quedan.length === 2, r); }

// 2. todo lo demás que puede cruzarse, comparado con la versión de antes en los dos: nunca un caso sin Bluetooth que antes no lo fuera
let casos = 0, peor = 0, dos = 0, dosAntes = 0;
for (const [myA, myB] of ordenes) for (const abre of ['AA', 'BB', 'AB', 'BA', 'ABB', 'BAA', 'BBB'])
  for (const demora of [50, 700, 2600, 5000]) for (const corte of [20, 200, 5500, 8000]) for (const suscribe of [undefined, [2900, 2050, 3050]]) for (const d of [undefined, -150, 0, 150]) {
    const o = { myA, myB, abre: [...abre].map((q, i) => [q, 1000 * (i + 1)]), demora, corte, suscribe, claves: d === undefined ? {} : { A: 4000 + d, B: 4000 }, hasta: 2 * MIN };
    const antes = corre({ ...o, vieja: 'AB' }); if (antes.quedan.length > 1) dosAntes++;
    for (const vieja of ['', 'A', 'B']) {
      const r = corre({ ...o, vieja }); casos++; if (!vieja && r.quedan.length > 1) dos++;
      if (r.minVivas < 1 && antes.minVivas >= 1) { peor++; exige('cruce ' + JSON.stringify({ ...o, vieja }), false, r); }
    }
  }
Object.assign(ver, { casos, peor, dos_nuevas_siguen_dos: dos, antes_seguian_dos: dosAntes });

// 3. una llamada del otro que termina por la misma conexión que abrí yo (los dos papeles en una), a cualquier hora dentro de su plazo (T_SETUP)
let cruz = 0, dobles = 0;
for (const [myA, myB] of ordenes) for (const i of [0, 1]) for (const demora of [50, 700]) for (const corte of [20, 200, 1000]) for (let at = 0; at <= 6000; at += 50) for (const vieja of ['', 'A', 'B']) {
  const o = { myA, myB, abre: [['B', 1000], ['B', 2000]], doble: { i, at: at + 1000 * (i + 1) }, demora, corte, hasta: MIN }, r = corre({ ...o, vieja }); dobles++;
  if (r.minVivas < 1 && corre({ ...o, vieja: 'AB' }).minVivas >= 1) { cruz++; exige('doble ' + JSON.stringify({ ...o, vieja }), false, r); }
}
Object.assign(ver, { dobles, dobles_sin_bt: cruz });
// 4. una de las dos enmudece a cualquier hora: no se corta la que contesta para quedarse con la muda (salvo si enmudeció cuando ya se había decidido:
// el segundo que se da por recién oída, más lo que tarda una respuesta)
let mudas = 0, mudasMal = 0;
for (const i of [0, 1]) for (const demora of [50, 700, 2600]) for (let at = 2500; at <= 20000; at += 50) {
  const r = corre({ myA: A, myB: B, abre: [['B', 1000], ['B', 2000]], demora, muda: { i, at }, hasta: 2 * MIN }); mudas++;
  if (r.minVivas < 1) { const c = r.cortes.find((x) => x.i !== i); if (!c || c.at >= at) mudasMal++; if (!c || c.at > at + 1000 + 50 + demora) exige('muda ' + i + ' ' + demora + ' ' + at, false, r); }
}
Object.assign(ver, { mudas, mudas_justo_al_decidir: mudasMal });
// 6. las claves llegan después del plazo del eco y Android tarda en cortar: la que ya mandé cortar revive, pero no se elige nunca (se cortarían las dos)
let tarde = 0;
const SERIE = [50, 900, 300, 700, 120, 500, 850]; // lo que tarda cada respuesta, por orden: unas veces contesta antes la vieja y otras la nueva
for (const ks of [9500, 12500]) for (const corte of [20, 4000, 5500, 8000]) for (let ini = 0; ini < SERIE.length; ini++) for (const paso of [1, 2, 3, 4, 5]) {
  const mk = () => { let k = ini; return () => SERIE[(k += paso) % SERIE.length]; }, o = { myA: A, myB: B, abre: [['B', 1000], ['B', 2000]], claves: { B: ks }, corte, hasta: MIN };
  const r = corre({ ...o, demora: mk() }); if (r.minVivas < 1 && corre({ ...o, demora: mk(), vieja: 'AB' }).minVivas >= 1) { tarde++; exige('claves_tarde ' + JSON.stringify({ ks, corte, ini, paso }), false, r); }
}
ver.claves_tarde_sin_bt = tarde;
// 5. Android no hace caso del corte: se insiste tres veces, siempre con la misma, y se deja
{ const r = corre({ myA: A, myB: B, abre: [['B', 1000], ['B', 2000]], sordo: 'B', hasta: 60 * MIN }); exige('sordo', r.cortes.length === 3 && new Set(r.cortes.map((c) => c.i)).size === 1 && r.quedan.length === 2, r); }
console.log('REPETIDODOS ' + JSON.stringify({ ok: !fallos.length, ver, fallos: fallos.slice(0, 6), nfallos: fallos.length }));
process.exit(fallos.length ? 1 : 0);
