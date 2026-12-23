// MODELO de multitud para EDC (F-98, dueño 23-12: «con 1 000, 10 000 y 100 000 dispositivos»). NO es la app ni una medición: es un cálculo
// con las MISMAS constantes del Kotlin sobre un mapa de festival. La radio real solo se mide en campo; lo que aquí manda es la comparación
// (con y sin F-40, poca o mucha gente con Nexbeat), no la cifra suelta.
//
// El mapa: 550 × 550 m con ~100 000 personas: 60 % apretadas en 5 escenarios, el resto repartidas. N de ellas llevan Nexbeat, en grupos de
// 4 amigos que van juntos, se separan (30 % del tiempo uno anda por su lado) y se juntan. Internet: cada quien lo tiene el 15 % del tiempo.
// La radio: cada anuncio sale una vez por cada uno de los 3 canales; se pierde si otro que se oye al menos CAPTURA dB por debajo de él (o más
// fuerte) emite a la vez (ALOHA con captura). Duración en el aire: anuncio normal 280 µs; el de largo alcance (LE Coded S=8) 1 168 µs.
//   anuncio  ADVERTISE_MODE_BALANCED 250 ms · LOW_LATENCY 100 ms (BleService.kt, BlePerfil.kt) · LE Coded INTERVAL_MEDIUM 250 ms
//   escaneo  ratos de SCAN_WANT_MS 5 s con espera al azar hasta 10, 20, 40, 60 s (LinkConf.kt) · MIN_RSSI −95 · de paso ≥ −90
//   enlaces  CAP_LINKS 6 · de paso MAX_TRANSIENT 3 · MAX_HOPS 8 (ble_relay_conf.js) · una conexión a la vez
//   F-40     vistos en el último minuto: ≥ 150 sin LE Coded · ≥ 300 cada 500 ms · ≥ 700 cada 1 s
// Uso: node multitud_modelo.js [--n=1000,10000,100000] [--f40=0,1] [--seed=1] [--gente=100000] [--alto=0.3] [--min=20] [--coded=0.7]
//      [--internet=0.15] [--otros=1]  (otros: anuncios de aparatos que no son Nexbeat, uno por persona cada 2 s; 0 = sin ellos)
// Salida: una línea «MODELO {json}» por caso.
'use strict';
const fs = require('fs'), path = require('path');
const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith('--' + k + '=')); return a ? a.split('=')[1] : d; };
const NS = String(arg('n', '1000,10000,100000')).split(',').map(Number), F40S = String(arg('f40', '0,1')).split(',').map(Number);
const SEED = +arg('seed', 1), GENTE = +arg('gente', 100000), ALTO = +arg('alto', 0.3), MIN = +arg('min', 20), CODED = +arg('coded', 0.7), INTERNET = +arg('internet', 0.15), OTROS = +arg('otros', 1);
// Las constantes salen del código: si alguien las cambia, el modelo avisa en vez de mentir
const RAIZ = path.join(__dirname, '..', '..'), K = path.join(RAIZ, 'plugins/nexo-ble/android/src/main/java/com/nexo/ble');
const leer = (f, re) => { const m = re.exec(fs.readFileSync(f, 'utf8')); if (!m) throw new Error('no encuentro ' + re + ' en ' + f); return Number(m[1].replace(/_/g, '')); };
const SCAN_WANT = leer(K + '/LinkConf.kt', /SCAN_WANT_MS = ([\d_]+)/) / 1000, WANT_CAP = leer(K + '/LinkConf.kt', /SCAN_WANT_CAP_MS = ([\d_]+)/) / 1000;
const CAP = leer(K + '/LinkConf.kt', /CAP_LINKS = (\d+)/), MIN_RSSI = -leer(K + '/NexoBlePlugin.kt', /MIN_RSSI = -(\d+)/);
const RC = path.join(RAIZ, 'src/ui/ble_relay_conf.js'), HOPS = leer(RC, /MAX_HOPS = (\d+)/), TRANS = leer(RC, /MAX_TRANSIENT = (\d+)/), PASO = -leer(RC, /PASS_MIN_RSSI = -(\d+)/);
const T1 = 280e-6, TC = 1168e-6, CAPTURA = 8, SOMBRA = 6, LADO = 550, CEL = 10, G = LADO / CEL, OIDO = -98;
const rssiMed = (d) => -57 - 30 * Math.log10(Math.max(1, d));   // cuerpos de por medio: exponente 3 (−95 a ~18 m)
const phi = (z) => 0.5 * (1 + Math.sign(z) * Math.sqrt(1 - Math.exp(-2 * z * z / Math.PI)));

function caso(N, f40) {
  // tres azares aparte: R0 mundo (gente, pasos, mensajes), R1 radio, R2 internet. Con y sin F-40: la misma gente y los mismos pasos
  const azar = (k) => { let s = (SEED * 2654435761 + N + k * 40503) >>> 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  const R0 = azar(0), R1 = azar(1), R2 = azar(2); let R = R0;
  const gauss = () => Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R());
  const ESC = [[100, 100], [450, 110], [275, 275], [110, 440], [440, 450]], lim = (v) => Math.min(LADO - 0.01, Math.max(0, v));
  const sitio = () => { if (R() < 0.6) { const e = ESC[Math.floor(R() * 5)]; return [lim(e[0] + 35 * gauss()), lim(e[1] + 35 * gauss())]; } return [R() * LADO, R() * LADO]; };
  const X = new Float32Array(N), Y = new Float32Array(N), alto = new Uint8Array(N), cod = new Uint8Array(N), nivel = new Uint8Array(N), solo = new Float32Array(N).fill(-1), SX = new Float32Array(N), SY = new Float32Array(N);
  const grupos = Math.ceil(N / 4), GX = new Float32Array(grupos), GY = new Float32Array(grupos);
  for (let g = 0; g < grupos; g++) [GX[g], GY[g]] = sitio();
  for (let i = 0; i < N; i++) { alto[i] = R() < ALTO ? 1 : 0; cod[i] = R() < CODED ? 1 : 0; }
  const mueve = (t, dt) => {
    for (let g = 0; g < grupos; g++) if (t && R() < dt / 900) [GX[g], GY[g]] = sitio();   // el grupo cambia de sitio cada ~15 min
    for (let i = 0; i < N; i++) {
      const g = i >> 2;
      if (solo[i] >= t) { X[i] = SX[i]; Y[i] = SY[i]; continue; }
      if (R() < (t ? dt / 420 : 0.3)) { solo[i] = t + 60 + R() * 240; const a = R() * 6.283, d = 30 + R() * 150; SX[i] = lim(GX[g] + d * Math.cos(a)); SY[i] = lim(GY[g] + d * Math.sin(a)); X[i] = SX[i]; Y[i] = SY[i]; continue; }
      X[i] = lim(GX[g] + 2 * gauss()); Y[i] = lim(GY[g] + 2 * gauss());
    }
  };
  // gente sin Nexbeat: solo su ruido (un anuncio normal cada 2 s por persona)
  const ruido = new Float32Array(G * G); if (OTROS) for (let i = 0; i < GENTE - N; i++) { const [x, y] = sitio(); ruido[Math.floor(y / CEL) * G + Math.floor(x / CEL)] += OTROS / 2; }
  const celda = (i) => Math.floor(Y[i] / CEL) * G + Math.floor(X[i] / CEL);
  const RAD = 7, OFF = []; for (let dy = -RAD; dy <= RAD; dy++) for (let dx = -RAD; dx <= RAD; dx++) { const d = Math.max(CEL * 0.38, Math.hypot(dx, dy) * CEL); if (d <= RAD * CEL) OFF.push([dx, dy, rssiMed(d)]); }
  let tasa, aire, cuantos, lista, ini;
  const intv = (i) => (nivel[i] >= 3 ? 1 : nivel[i] === 2 ? 0.5 : alto[i] ? 0.1 : 0.25), conCod = (i) => cod[i] && !nivel[i];
  const indexa = () => {
    tasa = new Float32Array(ruido); aire = new Float32Array(G * G); cuantos = new Int32Array(G * G + 1);
    for (let c = 0; c < G * G; c++) aire[c] = ruido[c] * T1;
    for (let i = 0; i < N; i++) { const c = celda(i), v = 1 / (intv(i) + 0.005); tasa[c] += v; aire[c] += v * T1; if (conCod(i)) { tasa[c] += 1 / 0.255; aire[c] += TC / 0.255; } cuantos[c + 1]++; }
    for (let c = 0; c < G * G; c++) cuantos[c + 1] += cuantos[c];
    ini = cuantos; lista = new Int32Array(N); const p = ini.slice(); for (let i = 0; i < N; i++) lista[p[celda(i)]++] = i;
  };
  // probabilidad de que un anuncio normal con señal `rs` llegue sin choque a quien está en la celda c
  const llega = (c, rs, T) => {
    const cx = c % G, cy = (c / G) | 0; let e = 0;
    for (const [dx, dy, m] of OFF) { const x = cx + dx, y = cy + dy; if (x < 0 || y < 0 || x >= G || y >= G) continue; const q = y * G + x; if (!tasa[q]) continue; e += phi((m - Math.max(OIDO, rs - CAPTURA)) / SOMBRA) * (tasa[q] * T + aire[q]); }
    return Math.exp(-e);
  };
  // vistos de verdad en un minuto por alguien en la celda c (con dos ratos de escaneo de 5 s) y los que de verdad están al alcance
  const cuenta = (c) => {
    const cx = c % G, cy = (c / G) | 0; let cerca = 0, vistos = 0; const P = {};
    for (const [dx, dy, m] of OFF) {
      const x = cx + dx, y = cy + dy; if (x < 0 || y < 0 || x >= G || y >= G) continue; const q = y * G + x, n = ini[q + 1] - ini[q]; if (!n) continue;
      for (let z = -2; z <= 2; z++) { const rs = Math.round((m + z * SOMBRA) / 3) * 3, w = [0.06, 0.24, 0.4, 0.24, 0.06][z + 2]; if (rs < MIN_RSSI) continue; const p = P[rs] === undefined ? (P[rs] = llega(c, rs, T1)) : P[rs]; cerca += n * w; vistos += n * w * (1 - Math.pow(1 - p, 2 * SCAN_WANT / 0.25)); }
    }
    return [cerca, vistos];
  };
  mueve(0, 0); indexa();
  const nv = new Uint8Array(G * G);
  const ajusta = () => { // F-40: cada teléfono decide con lo que VE (con choques ve menos de los que hay); sube enseguida y no baja aquí (5 min)
    if (!f40) return;
    for (let c = 0; c < G * G; c++) { if (ini[c + 1] === ini[c]) continue; const v = cuenta(c)[1]; nv[c] = Math.max(nv[c], v >= 700 ? 3 : v >= 300 ? 2 : v >= 150 ? 1 : 0); }
    for (let i = 0; i < N; i++) nivel[i] = nv[celda(i)];
    indexa();
  };
  for (let k = 0; k < 4; k++) ajusta();
  const pct = (a, x) => { if (!a.length) return null; const b = Float64Array.from(a).sort(); return Math.round(10 * b[Math.min(b.length - 1, Math.floor(b.length * x))]) / 10; };
  // ---- 1. cuántos al alcance, cuántos se ven y cuánto tarda en verse un amigo ----
  const alc = [], vis = [], ver = { 3: [], 10: [] }, M = Math.min(N, 1500), media = (10 + 20 + 40 + WANT_CAP) / 4 / 2 + SCAN_WANT; let maxA = 0;
  const rafaga = (c, rs, j) => 1 - Math.pow(1 - llega(c, rs, T1), SCAN_WANT / (intv(j) + 0.005));
  const memo = new Map(); for (let k = 0; k < M; k++) {
    const i = Math.floor(R() * N), c = celda(i); let q = memo.get(c); if (!q) memo.set(c, q = cuenta(c));
    alc.push(q[0]); vis.push(q[1]); maxA = Math.max(maxA, q[0]);
    for (const d of [3, 10]) { const p = rafaga(c, rssiMed(d) + SOMBRA * gauss(), i); let t = R() * media; for (let v = 0; v < 60 && R() > p; v++) t += media; ver[d].push(Math.min(3600, t + SCAN_WANT / 2)); }
  }
  // ---- 2. mensajes entre amigos ----
  const DT = 30, pasos = Math.ceil(MIN * 60 / DT), E = []; for (let i = 0; i < N; i++) E.push([]);
  const msgs = [], porPaso = Math.ceil(3000 / pasos), cam = { bluetooth: 0, saltos: 0, internet: 0 }, sal = [], tard = [], enl = [];
  const llam = new Map(), junta = (a, b) => { if (a === b || E[a].length >= CAP || E[b].length >= CAP || E[a].includes(b)) return; E[a].push(b); E[b].push(a); };
  const camino = (a, b) => { // de los dos lados a la vez; máximo HOPS saltos
    if (E[a].includes(b)) return 1; let A = new Map([[a, 0]]), B = new Map([[b, 0]]), fa = [a], fb = [b], da = 0, db = 0;
    while (fa.length && fb.length && da + db < HOPS) {
      const deA = fa.length <= fb.length, f = deA ? fa : fb, V = deA ? A : B, O = deA ? B : A, d = deA ? ++da : ++db, nx = [];
      for (const u of f) for (const v of E[u]) { if (V.has(v)) continue; if (O.has(v)) return d + O.get(v); V.set(v, d); nx.push(v); }
      if (deA) fa = nx; else fb = nx;
    } return 0;
  };
  for (let k = 0; k < pasos; k++) {
    const t = k * DT; if (k) { mueve(t, DT); indexa(); if (k % 4 === 0) ajusta(); else if (f40) { for (let i = 0; i < N; i++) nivel[i] = nv[celda(i)]; } }
    for (let i = 0; i < N; i++) E[i].length = 0;
    R = R1;
    llam.clear(); const pr = (i, rs, j) => { const c = celda(i), q = c * 1000 + Math.round(-rs / 3) * 4 + nivel[j]; let p = llam.get(q); if (p === undefined) { p = llega(c, rs, T1); llam.set(q, p); } return 1 - Math.pow(1 - p, SCAN_WANT / (intv(j) + 0.005)); };
    // amigos primero (prioridad de LinkDial); luego, de paso con quien tenga buena señal
    for (let i = 0; i < N; i++) for (let j = i + 1; j < N && (j >> 2) === (i >> 2); j++) { const d = Math.hypot(X[i] - X[j], Y[i] - Y[j]); if (d > 45) continue; const rs = rssiMed(d) + SOMBRA * gauss(); if (rs >= MIN_RSSI && (R() < pr(i, rs, j) || R() < pr(j, rs, i))) junta(i, j); }
    for (let i = 0; i < N; i++) for (let v = 0; v < TRANS - 1; v++) { // cada 30 s se prueban dos de paso (gw_link.js)
      if (E[i].length >= CAP) break; const x = Math.floor((X[i] + gauss() * 8) / CEL), y = Math.floor((Y[i] + gauss() * 8) / CEL); if (x < 0 || y < 0 || x >= G || y >= G) continue;
      const c = y * G + x, n = ini[c + 1] - ini[c]; if (!n) continue; const j = lista[ini[c] + Math.floor(R() * n)]; if ((j >> 2) === (i >> 2)) continue;
      const rs = rssiMed(Math.hypot(X[i] - X[j], Y[i] - Y[j])) + SOMBRA * gauss(); if (rs > PASO && R() < pr(i, rs, j)) junta(i, j);
    }
    let ne = 0; for (let i = 0; i < N; i++) ne += E[i].length; enl.push(ne / N); R = R0;
    for (let m = 0; m < porPaso; m++) { const a = Math.floor(R() * N), g = a >> 2, b = g * 4 + ((a & 3) + 1 + Math.floor(R() * 3)) % 4; if (b < N) msgs.push({ a, b, t, sube: false, ok: false }); }
    for (const m of msgs) {
      if (m.ok) continue; const h = camino(m.a, m.b);
      if (h) { m.ok = true; cam[h === 1 ? 'bluetooth' : 'saltos']++; sal.push(h); tard.push(t - m.t); continue; }
      if (!m.sube && R2() < INTERNET) m.sube = true;
      if (m.sube && R2() < INTERNET) { m.ok = true; cam.internet++; tard.push(t - m.t); }
    }
  }
  const nivs = [0, 0, 0, 0]; let tx = 0; for (let i = 0; i < N; i++) { nivs[nivel[i]]++; tx += 3 * 60 * (T1 / intv(i) + (conCod(i) ? TC / 0.25 : 0)); }
  const cerca5 = (t) => { const l = msgs.filter((m) => m.t <= (MIN - 5) * 60); return l.length ? Math.round(1000 * l.filter((m) => m.ok).length / l.length) / 10 : null; };
  return { n: N, con_app_pct: Math.round(1000 * N / Math.max(N, GENTE)) / 10, f40: !!f40, al_alcance: { mediana: pct(alc, 0.5), max: Math.round(maxA) }, vistos_por_minuto: { mediana: pct(vis, 0.5), p95: pct(vis, 0.95) },
    ver_a_un_amigo_s: { a_3m: { p50: pct(ver[3], 0.5), p95: pct(ver[3], 0.95) }, a_10m: { p50: pct(ver[10], 0.5), p95: pct(ver[10], 0.95) } },
    mensajes: { n: msgs.length, llegan_pct: cerca5(), por: cam, saltos: { p50: pct(sal, 0.5), max: sal.length ? Math.max(...sal) : 0 }, tardan_s: { p50: pct(tard, 0.5), p95: pct(tard, 0.95) } },
    enlaces_por_telefono: Math.round(100 * enl.reduce((a, b) => a + b, 0) / enl.length) / 100, emite_ms_por_minuto: Math.round(1000 * tx / N), niveles_f40: nivs };
}
for (const n of NS) for (const f of F40S) { const t0 = Date.now(), r = caso(n, f); r.calculo_s = Math.round((Date.now() - t0) / 100) / 10; r.semilla = SEED; console.log('MODELO ' + JSON.stringify(r)); }
