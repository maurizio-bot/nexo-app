// Cupo de escaneos (#dueño 08-11: «cuidado con no sobrepasarse del límite de escaneos repetidos para que Android no nos tache»). Android
// deja de dar resultados con > 5 startScan en 30 s POR APP (a veces sin avisar). M1c paso B (06-12): ya no hay una compuerta en la app y
// otra en cada parte del nativo; TODOS piden al único escáner del proceso (ScanHub.kt + ScanPlan.kt; gemelo scan_hub.js) y él decide.
// Prueba pura, con un Android de mentira que cuenta los arranques: 1 h de peticiones al azar de todos (calendario, vuelta a la app,
// puente, bandeja con la app oculta, servicio sin la app, búsqueda rápida y el usuario) y fallos de Android de vez en cuando.
//  U1  nunca más de 5 arranques en 30 s (ni uno ignorado por Android); sin el usuario, nunca más de 4 (el 5.º hueco es suyo);
//  U2  el usuario entra al momento siempre que quepa (si hay un escaneo en marcha, dentro de él; si no, con el 5.º hueco);
//  U3  quien pide acaba buscando: ninguna petición se queda sin atender más de lo que manda el cupo (≤ 31 s sin fallos de por medio);
//  U4  compartir ahorra: muchos menos arranques que peticiones.
// CONTRAPRUEBA: como antes del paso B (cada parte con su propio escaneo y la app con su ventana de 5/30 s que solo contaba los suyos)
// Android ignora arranques.
// Uso: node scancupo.js [dir_build]
'use strict';
const { ScanHub } = require('./scan_hub.js');

function rnd(seed) { let x = seed >>> 0; return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; }
const VENTANA = 30000;
const WHO = ['calendario', 'presencia', 'puente', 'bandeja', 'sinapp', 'rapida', 'usuario'];

function correr(modo, seed) {
  const r = rnd(seed), hub = new ScanHub(r);
  const and = { starts: [], ignorados: 0, max30: 0, max30SinUsuario: 0, escaneando: false };
  let wake = 0, peticiones = 0, usuarioTarde = 0, esperaMax = 0;
  const esperan = new Map(); // quién → desde cuándo espera
  const en30 = (now) => and.starts.filter((t) => now - t.t < VENTANA);
  const arranca = (now, usuario) => {
    const w = en30(now);
    if (w.length >= 5) and.ignorados++; // Android: al 6.º no da resultados (sin avisar)
    and.starts.push({ t: now, u: usuario });
    const w2 = en30(now); and.max30 = Math.max(and.max30, w2.length);
    if (!w2.some((x) => x.u)) and.max30SinUsuario = Math.max(and.max30SinUsuario, w2.length);
  };
  const aplica = (acts, now) => {
    let w = 0;
    for (const a of acts) {
      if (a.t === 'start') { and.escaneando = true; arranca(now, hub.plan.req.USUARIO.pide || hub.dentro('USUARIO') || hub.foto(now).ultimoQuien === 'USUARIO'); aplica(hub.started(now), now); return; }
      if (a.t === 'stop') and.escaneando = false;
      if (a.t === 'wake') w = a.at;
    }
    wake = w;
  };
  // «antes»: cada parte por su cuenta (la app con su ventana de 4/30 s que solo cuenta los suyos; el nativo, sin mirar)
  const viejo = { app: [], hasta: {} };
  for (let now = 1000; now < 3600000; now += 250) {
    if (modo === 'nuevo') { while (wake > 0 && wake <= now) { const t = wake; aplica(hub.tick(t), t); } }
    if (r() < 0.02) { // una petición cada ~12 s de media, de quien sea
      const quien = WHO[Math.floor(r() * WHO.length)];
      peticiones++;
      if (modo === 'nuevo') {
        const q = hub.who(quien);
        aplica(hub.request(q, 0, now, false, r() < 0.1), now);
        if (q === 'USUARIO' && !hub.dentro('USUARIO') && hub.foto(now).en30 < 5 && !hub.foto(now).bloqueado) usuarioTarde++;
        if (!hub.dentro(q) && !esperan.has(q)) esperan.set(q, now);
      } else {
        const app = quien === 'calendario' || quien === 'presencia' || quien === 'puente' || quien === 'usuario';
        if (app) { viejo.app = viejo.app.filter((t) => now - t < VENTANA); if (viejo.app.length >= (quien === 'usuario' ? 4 : 3)) continue; viejo.app.push(now); }
        if ((viejo.hasta[quien] || 0) > now) continue; // la misma parte no arranca otro con el suyo en marcha
        viejo.hasta[quien] = now + 5000;
        arranca(now, quien === 'usuario');
      }
    }
    if (modo === 'nuevo') {
      for (const [q, t0] of Array.from(esperan)) if (hub.dentro(q) || !(hub.plan.req[q].pide)) { esperaMax = Math.max(esperaMax, now - t0); esperan.delete(q); }
      if (r() < 0.001) aplica(hub.failed([2, 3, 5, 6][Math.floor(r() * 4)], now), now); // un fallo de Android de vez en cuando
    }
  }
  return { peticiones, arranques: and.starts.length, ignorados: and.ignorados, max30: and.max30, max30SinUsuario: and.max30SinUsuario, usuarioTarde, esperaMaxS: Math.round(esperaMax / 1000) };
}

const R = { prueba: 'scancupo' };
const n = correr('nuevo', 20261206), v = correr('viejo', 20261206);
R.nuevo = n; R.antes = v;
R.U1_nunca_un_sexto = n.ignorados === 0 && n.max30 <= 5;
R.U1_fondo_max_4 = n.max30SinUsuario <= 4;
R.U2_usuario_al_momento = n.usuarioTarde === 0;
R.U3_espera_max_s = n.esperaMaxS;
R.U3_nadie_olvidado = n.esperaMaxS <= 31 + 12 + 6; // cupo (31 s) + el mayor reintento tras un fallo (12 s) + lo que dura uno en marcha
R.U4_comparte = n.arranques < n.peticiones * 0.8;
R.contraprueba_antes_ignora = v.ignorados > 0;
R.resultado = R.U1_nunca_un_sexto && R.U1_fondo_max_4 && R.U2_usuario_al_momento && R.U3_nadie_olvidado && R.U4_comparte && R.contraprueba_antes_ignora ? 'OK' : 'FALLO';
console.log('SCANCUPO ' + JSON.stringify(R));
process.exit(R.resultado === 'OK' ? 0 : 1);
