// P5 (diagnóstico real 01-11, dueño): un relé público que FLAPEA (abre y se cae enseguida) desestabiliza internet — en
// el log, wss://relay.damus.io se cerró 37×, a veces 3× en <1 min. Cada vez que abría reseteaba el backoff a 2 s, así que
// reconectaba rápido sin parar. Arreglo: detectar el flapeo (conexiones de vida corta) y apartar ese relé un rato — pero
// SOLO si quedan otros relés abiertos (mejor un relé que flapea que quedarse sin internet). Prueba determinista de
// `_noteRelayClose`. Uso: node relayflap.js
'use strict';
const { importSrc } = require('./srcmod');
(async () => {
  const r = { prueba: 'relayflap' };
  const { NetLink } = await importSrc('net/net_link.js');

  function mkNet(openOthers) {
    const net = new NetLink({ localNexoId: 'nxa0000001' });
    net.relays = new Map();
    for (let i = 0; i < openOthers; i++) net.relays.set('wss://otro' + i + '.test', { open: true });
    const url = 'wss://flap.test';
    const rel = { backoff: 2000, waits: new Map(), open: false };
    net.relays.set(url, rel);
    return { net, url, rel };
  }
  const SHORT = 1000;       // vida < RELAY_STABLE_MS (20 s) = flap
  const STABLE = 30000;     // vida >= RELAY_STABLE_MS = conexión estable
  const PENALTY = 300000;   // RELAY_FLAP_PENALTY_MS

  // --- con 2 relés más abiertos: 3 flaps seguidos → se aparta 5 min ---
  {
    const { net, url, rel } = mkNet(2);
    let t = 1000000;
    const d1 = net._noteRelayClose(rel, url, SHORT, t); t += 1000;
    const sidelined1 = rel._sidelined;
    const d2 = net._noteRelayClose(rel, url, SHORT, t); t += 1000;
    const sidelined2 = rel._sidelined;
    const d3 = net._noteRelayClose(rel, url, SHORT, t);
    // los 2 primeros: backoff normal, aún no apartado (un cierre que aparta devuelve PENALTY)
    r.flaps_1_2_no_apartan = sidelined1 === false && sidelined2 === false && d1 < PENALTY && d2 < PENALTY;
    r.flap_3_aparta = rel._sidelined === true && d3 === PENALTY;                        // el 3º: apartado 5 min
    r.retryAt_lejos = rel.retryAt >= t + PENALTY - 1;
  }

  // --- solo 1 relé más abierto (< RELAY_MIN_OTHERS=2): aunque flapee, NO se aparta (no quedarse sin internet) ---
  {
    const { net, url, rel } = mkNet(1);
    let t = 2000000;
    for (let i = 0; i < 5; i++) { net._noteRelayClose(rel, url, SHORT, t); t += 1000; }
    r.pocos_relés_no_aparta = rel._sidelined === false;
  }

  // --- una conexión ESTABLE olvida los flaps viejos (no se le penaliza luego por flaps antiguos) ---
  {
    const { net, url, rel } = mkNet(2);
    let t = 3000000;
    net._noteRelayClose(rel, url, SHORT, t); t += 1000;
    net._noteRelayClose(rel, url, SHORT, t); t += 1000;   // 2 flaps
    net._noteRelayClose(rel, url, STABLE, t); t += 1000;  // estuvo estable → resetea flaps
    const d = net._noteRelayClose(rel, url, SHORT, t);    // 1 flap nuevo: no llega a 3
    r.estable_resetea = rel._sidelined === false && d < PENALTY && (rel.flapTimes || []).length === 1;
  }

  // --- backoff normal se dobla en cierres que no son flap (fallo de conexión, vida 0) ---
  {
    const { net, url, rel } = mkNet(2);
    let t = 4000000;
    const d1 = net._noteRelayClose(rel, url, 0, t); t += 1000;  // 2000
    const d2 = net._noteRelayClose(rel, url, 0, t);             // 4000
    r.backoff_dobla = d1 === 2000 && d2 === 4000 && rel._sidelined === false;
  }

  // --- 01-12 (diag. S24 3190: nostr.oxtr.dev apartado 5 min una y otra vez): cada nuevo apartado sin estar estable dobla la espera
  // (5, 10, 20, 30 min tope); un rato estable la devuelve a 5 min ---
  {
    const { net, url, rel } = mkNet(2);
    let t = 5000000;
    const pens = [];
    for (let k = 0; k < 5; k++) {
      let d = 0;
      for (let i = 0; i < 3; i++) { d = net._noteRelayClose(rel, url, SHORT, t); t += 1000; }
      pens.push(d); t += d;
    }
    net._noteRelayClose(rel, url, STABLE, t); t += 1000;
    let d = 0;
    for (let i = 0; i < 3; i++) { d = net._noteRelayClose(rel, url, SHORT, t); t += 1000; }
    r.apartado_crece = pens;
    r.apartado_dobla = pens.join() === [300000, 600000, 1200000, 1800000, 1800000].join() && d === PENALTY;
  }

  // F22-4: cierres por MI red (sin red, en tanda de ≥2 relés en 2 s, página oculta) no suman flap ni apartan
  {
    const { net, url, rel } = mkNet(2); let t = 2000000;
    net._noNet = true; for (let i = 0; i < 4; i++) { net._noteRelayClose(rel, url, SHORT, t); t += 1000; }
    r.mired_sinred = rel._sidelined === false && !(rel.flapTimes || []).length; net._noNet = false; rel._mineN = 0;
    for (let i = 0; i < 2; i++) { net._noteRelayClose({ backoff: 2000, waits: new Map(), open: false }, 'wss://otro' + (i % 2) + '.test', SHORT, t + 10); net._noteRelayClose(rel, url, SHORT, t + 20); t += 10000; }
    r.mired_tanda = rel._sidelined === false && !(rel.flapTimes || []).length;
    global.document = { visibilityState: 'hidden' }; const m = mkNet(2); let t2 = 3000000;
    for (let i = 0; i < 2; i++) { m.net._noteRelayClose(m.rel, m.url, SHORT, t2); t2 += 1000; }
    r.mired_oculta = m.rel._sidelined === false; delete global.document;
    const q = mkNet(2); let t3 = 4000000; for (let i = 0; i < 3; i++) { q.net._noteRelayClose(q.rel, q.url, SHORT, t3); t3 += 1000; }
    r.solo_flaps_reales_apartan = q.rel._sidelined === true;
  }

  // F22-4 c2 (APR revisora): «mi red» ≥3 seguidos con otro relé arriba cuenta como flap; tanda con un relé realmente caído no se pierde;
  // «mi red» no borra flapTimes ya acumulados; el filtro c.u!==url no cuenta dos cierres del MISMO relé como tanda
  {
    const g = (o) => ({ backoff: 2000, waits: new Map(), open: false, ...(o || {}) });
    const a = mkNet(2); a.net._noNet = false; global.document = { visibilityState: 'hidden' }; let t = 5000000;
    for (let i = 0; i < 5; i++) { a.net._noteRelayClose(a.rel, a.url, SHORT, t); t += 1000; }
    r.c2_oculta_x3_aparta = a.rel._sidelined === true; delete global.document;
    const b = mkNet(2); t = 6000000;
    for (let i = 0; i < 5; i++) { b.net._noteRelayClose(g(), 'wss://sano' + i + '.test', SHORT, t); b.net._noteRelayClose(b.rel, b.url, SHORT, t + 5); t += 10000; }
    r.c2_tanda_con_caido_no_se_pierde = b.rel._sidelined === true;
    const c = mkNet(2); t = 7000000; c.net._noteRelayClose(c.rel, c.url, SHORT, t); c.net._noteRelayClose(c.rel, c.url, SHORT, t + 1000);
    const n0 = c.rel.flapTimes.length; c.net._noNet = true; c.net._noteRelayClose(c.rel, c.url, SHORT, t + 2000);
    r.c2_mired_no_borra = n0 === 2 && c.rel.flapTimes.length === 2;
    const d = mkNet(2); d.net._noteRelayClose(d.rel, d.url, SHORT, 8000000); d.net._noteRelayClose(d.rel, d.url, SHORT, 8000500);
    r.c2_mismo_relé_no_es_tanda = (d.rel.flapTimes || []).length === 2;
  }

  const ok = r.c2_oculta_x3_aparta && r.c2_tanda_con_caido_no_se_pierde && r.c2_mired_no_borra && r.c2_mismo_relé_no_es_tanda && r.mired_sinred && r.mired_tanda && r.mired_oculta && r.solo_flaps_reales_apartan && r.apartado_dobla && r.flaps_1_2_no_apartan && r.flap_3_aparta && r.retryAt_lejos && r.pocos_relés_no_aparta &&
    r.estable_resetea && r.backoff_dobla;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('RELAYFLAP ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error('RELAYFLAP FALLO:', e && e.stack); process.exit(1); });
