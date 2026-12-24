// F-159: MODELO (no es la app ni una medición de radio) de dejar copias selladas a quien se cruza, con el mapa, la semilla y los mensajes de
// ciudad.js --escenario=caminata. Uso: node ciudad_copias.js <n> <semilla> [--juntos] [--min=10] [--ritmo=20] [--cuenta=min] [--mios=1] [--topes=c:min:msgs,…]
//   c = copias aparte de la de quien escribe · min = caducidad · msgs = tope de mensajes ajenos por teléfono (0 = sin tope)
// Supuestos: enlace a 25 m y corte a 35 m (ciudad.js); cada marcado falla el 60 %, tarda ~2,5 s y el fallido cuesta 10 s (y 15 s más de espera si es un desconocido);
// hasta 6 enlaces por teléfono, 3 de ellos con desconocidos; el de un desconocido dura 8 s y no se repite en 60 s; 9 textos de 1 KB por segundo y
// enlace; antes de mandar se pregunta «¿lo tienes?». El que lleva 2 o más copias da la mitad; con una sola espera al destinatario. Al llenarse, sale lo más viejo.
'use strict';
const fs = require('fs'), path = require('path');
const argv = process.argv.slice(2), arg = (k, d) => { const a = argv.find((x) => x.startsWith('--' + k + '=')); return a ? a.split('=')[1] : d; };
const n = +argv[0], seed = +argv[1], juntos = argv.includes('--juntos'), MIN = +arg('min', 10), RIT = +arg('ritmo', 20), CUENTA = +arg('cuenta', MIN) * 60, MIOS = arg('mios', '1') === '1', ESP = +arg('espera', 0);
let src = fs.readFileSync(path.join(__dirname, 'ciudad.js'), 'utf8'); src = src.slice(0, src.search(/\nasync function boot\(/));
src = src.replace(/^process\.on[^\n]*$/mg, '').replace(/^const \{ (JSDOM|Radio|NostrRelay)[^\n]*$/mg, '').replace(/^class DL[^\n]*$/m, '').replace(/^const radio = [^\n]*$/m, '').replace(/^const LOGW = [^\n]*$/m, 'const LOGW={write(){}};');
process.argv = ['node', 'c', 'x', '--escenario=caminata', '--n=' + n, '--seed=' + seed, '--min=' + MIN, '--ritmo=' + RIT].concat(juntos ? ['--juntos'] : []);
const m = new Function('require', '__dirname', 'process', src + '\nlet FINALE=false;makeProfiles();makePlans();makeActions();return {phones,N,T:ACT_S,BOLA,AMIGOS,JUNTOS,BT_RANGE,BT_SUELTA,mulberry32};')(require, __dirname, process);
const { phones, N, T, BOLA, AMIGOS, JUNTOS } = m;
// posiciones por segundo (el plan va en orden: un índice por teléfono, no una búsqueda cada vez)
const PX = [], PY = []; phones.forEach((p) => { const x = new Float32Array(T), y = new Float32Array(T); let k = 0; for (let t = 0; t < T; t++) { while (k < p.plan.length - 1 && t >= p.plan[k].t1) k++; const s = p.plan[k], f = s.t1 > s.t0 ? Math.min(1, Math.max(0, (t - s.t0) / (s.t1 - s.t0))) : 1; x[t] = s.x0 + (s.x1 - s.x0) * f; y[t] = s.y0 + (s.y1 - s.y0) * f; } PX.push(x); PY.push(y); });
// los mismos destinatarios que ciudad_camino.js
const MS = []; phones.forEach((p) => p.acts.forEach((a) => { const g = Math.floor(p.i / BOLA) * BOLA, c = []; for (let j = g; j < Math.min(N, g + BOLA); j++) if (j !== p.i && (!JUNTOS || (Math.floor(j / AMIGOS) === Math.floor(p.i / AMIGOS)) === (a.r[3] < 0.5))) c.push(j); const b = c[Math.floor(a.r[0] * c.length) % c.length]; if (b != null) MS.push({ a: p.i, b, t: Math.floor(a.t) }); }));
MS.sort((x, y) => x.t - y.t);
// enlaces listos por segundo: los mismos para todos los topes (la radio no depende de cuántas copias se dejan)
const R = m.mulberry32((seed * 2654435761 + 777) >>> 0), normal = () => Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R());
const amigo = (a, b) => Math.floor(a / BOLA) === Math.floor(b / BOLA), UP = [], par = new Map(), nl = new Int8Array(N), nx = new Int8Array(N); let marc = 0, fall = 0;
for (let t = 0; t < T; t++) {
  const listos = [];
  for (let a = 0; a < N; a++) for (let b = a + 1; b < N; b++) {
    const k = a * N + b, d = Math.hypot(PX[a][t] - PX[b][t], PY[a][t] - PY[b][t]); let e = par.get(k); const am = amigo(a, b);
    if (e && d > m.BT_SUELTA) { if (e.up || e.marca) { nl[a]--; nl[b]--; if (!am) { nx[a]--; nx[b]--; } } par.delete(k); continue; }
    if (!e) { if (d > m.BT_RANGE) continue; par.set(k, e = { up: 0, marca: 0, desde: t, ok: false }); }
    const suelta = () => { e.up = 0; e.marca = 0; nl[a]--; nl[b]--; if (!am) { nx[a]--; nx[b]--; } };
    if (e.up && !am && t - e.up >= 8) { suelta(); e.desde = t + 60; }
    if (e.marca && t >= e.marca) { if (e.ok) { e.up = t; e.marca = 0; } else { suelta(); e.desde = t + (am ? ESP : 15); } }
    if (!e.up && !e.marca && t >= e.desde && nl[a] < 6 && nl[b] < 6 && (am || (nx[a] < 3 && nx[b] < 3))) {
      marc++; e.ok = R() >= 0.6; if (!e.ok) fall++;
      e.marca = t + (e.ok ? Math.max(1, Math.round(1 + 0.85 * Math.exp(0.7 * normal()) + 0.55 * Math.exp(0.95 * normal()))) : 10); nl[a]++; nl[b]++; if (!am) { nx[a]++; nx[b]++; }
    }
    if (e.up) listos.push(a, b);
  }
  UP.push(listos);
}
function caso(C, cad, tope) {
  const V = phones.map(() => new Map()), ver = new Int32Array(N), visto = new Map(), M = MS.map((x) => ({ a: x.a, b: x.b, t: x.t, llego: null, pasos: 0 })); let q = 0, pico = 0, tiradas = 0; const ajenos = new Int32Array(N);
  const quita = (p, id) => { if (V[p].has(id)) { V[p].delete(id); if (M[id].a !== p) ajenos[p]--; } };
  for (let t = 0; t < T; t++) {
    while (q < M.length && M[q].t <= t) { V[M[q].a].set(q, C + 1); ver[M[q].a]++; q++; }
    const L = UP[t];
    for (let i = 0; i < L.length; i += 2) {
      const a = L[i], b = L[i + 1], k = a * N + b, f = ver[a] + '|' + ver[b]; if (visto.get(k) === f) continue; let cupo = 9, falta = false;
      for (const [x, y] of [[a, b], [b, a]]) for (const [id, c] of V[x]) {
        const z = M[id]; if (z.a !== x && t - z.t > cad) { quita(x, id); continue; }
        if (z.b === y) { if (z.llego === null) { if (!cupo) { falta = true; break; } cupo--; z.llego = t; z.pasos++; ver[y]++; } quita(x, id); continue; } // quien llega al destinatario ve que ya lo tiene: borra su copia
        if (c < 2 || V[y].has(id) || t - z.t > cad || y === z.a || (!MIOS && JUNTOS && Math.floor(x / AMIGOS) === Math.floor(y / AMIGOS))) continue;
        if (!cupo) { falta = true; break; } cupo--; const h = c >> 1; V[x].set(id, c - h);
        if (tope && ajenos[y] >= tope) { for (const v of V[y].keys()) if (M[v].a !== y) { quita(y, v); tiradas++; break; } }
        V[y].set(id, h); ajenos[y]++; if (ajenos[y] > pico) pico = ajenos[y]; z.pasos++; ver[y]++;
      }
      visto.set(k, falta ? '' : ver[a] + '|' + ver[b]);
    }
  }
  const X = M.filter((z) => z.t < CUENTA), l = X.filter((z) => z.llego !== null).map((z) => (z.llego - z.t) / 60).sort((x, y) => x - y), r1 = (x) => Math.round(10 * x) / 10;
  return { copias: C, caduca_min: cad / 60, tope, n: X.length, llega_pct: r1(100 * l.length / X.length), en_30min_pct: r1(100 * l.filter((v) => v <= 30).length / X.length), mediana_min: r1(l[l.length >> 1] || 0), p90_min: r1(l[Math.floor(l.length * 0.9)] || 0), envios_de_mas: r1((X.reduce((s, z) => s + z.pasos, 0) - l.length) / X.length), pico_ajenos: pico, tiradas };
}
const TOP = arg('topes', '0:120:0,2:30:0,4:30:0,8:30:0,2:120:0,4:120:0,8:120:0,4:120:50,8:120:50').split(',').map((x) => x.split(':').map(Number));
TOP.forEach(([c, cad, tope]) => console.log(JSON.stringify(Object.assign({ gente: N, semilla: seed, juntos: JUNTOS, min: MIN, marcados: marc, fallan_pct: Math.round(100 * fall / marc) }, caso(c, cad * 60, tope)))));
