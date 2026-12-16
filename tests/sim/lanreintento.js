// F8 etapa B (diag 3513, diseño F8_lan_cae.md r2, CONF v1/v2): tras un cierre por SILENCIO el Wi-Fi local reintenta solo (5→10→30→60 s ±20 %),
// un solo reintento en vuelo por par, solo a la dirección de la última sesión autenticada; sin Wi-Fi propio o sin silencio no reintenta.
// Prueba sobre LanLink con el nativo simulado y temporizadores falsos. Uso: node lanreintento.js
'use strict';
const { importSrc } = require('./srcmod');

(async () => {
  const r = { prueba: 'lanreintento' };
  const conex = []; let wifi = true;
  global.document = { visibilityState: 'visible', addEventListener: () => {} };
  global.window = global.window || global;
  global.Capacitor = { Plugins: { NexoBLE: { lanStatus: async () => ({ supported: true, wifi, peers: [] }), addListener: () => ({}), lanStart: async () => ({ wifi: true }), lanConnect: async (a) => { conex.push(a.host + ':' + a.port); }, lanDrop: async () => {} } } };
  // reloj y temporizadores falsos (solo los de la prueba)
  const reales = { st: global.setTimeout, ct: global.clearTimeout, now: Date.now, rnd: Math.random }; Math.random = () => 0.5; /* sin jitter: tiempos exactos */ let t = 1000000; const cola = [];
  global.setTimeout = (fn, ms) => { const h = { fn, at: t + (ms || 0), on: true }; cola.push(h); return h; };
  global.clearTimeout = (h) => { if (h) h.on = false; };
  Date.now = () => t;
  const avanza = async (ms) => { const fin = t + ms; for (;;) { cola.sort((a, b) => a.at - b.at); const h = cola.find((x) => x.on && x.at <= fin); if (!h) break; h.on = false; t = Math.max(t, h.at); h.fn(); for (let k = 0; k < 8; k++) await Promise.resolve(); } t = fin; };
  try {
    const { LanLink } = await importSrc('ui/lan.js');
    const lan = new LanLink({ localNexoId: 'nx1n36c283', getBLEContacts: () => [], _lanDown: () => {} });
    await lan.init();
    const NX = 'nx1905c1ee';
    const cae = (motivo, host) => { lan.addr.set(NX, { host: host || '192.168.1.20', port: 7000 }); lan.links.set(NX, { up: true, verified: true, routable: true, upAt: t }); lan._motivos = lan._motivos || new Map(); lan._motivos.set(NX, motivo); lan._giveUp(NX, 'no volvió'); };
    // 1) silencio: reintenta a 5 s ±20 %, luego 10 s; repetir el cierre no apila otro (uno en vuelo)
    conex.length = 0; cae('silencio 31 s'); lan._reintentoSilencio(NX, { host: '192.168.1.20', port: 7000 });
    await avanza(3900); const antes = conex.length; await avanza(1400); const a5 = conex.length - antes; // 5 s ±20 % → entre 4 y 6 s
    await avanza(3000); // el reintento se re-arma tras 3 s sin routable: siguiente a 10 s ±20 %
    const n0 = conex.length; await avanza(7000); const sinTodavia = conex.length === n0; await avanza(4000); const conBackoff = conex.length > n0;
    r.reintenta_5s_luego_10 = antes === 0 && a5 === 1 && sinTodavia && conBackoff;
    r.solo_a_la_ultima_direccion = conex.every((c) => c === '192.168.1.20:7000');
    // 2) al quedar routable se corta el reintento y vuelve a 5 s
    lan.links.set(NX, { up: true, verified: true, routable: true, upAt: t }); lan._reint.get(NX) && (lan._reint.get(NX).t && global.clearTimeout(lan._reint.get(NX).t)); lan._reint.delete(NX);
    // 3) sin Wi-Fi propio: no reintenta
    wifi = false; conex.length = 0; cae('silencio 31 s'); await avanza(7000);
    r.sin_wifi_no_reintenta = conex.length === 0 && !(lan._reint.get(NX));
    wifi = true;
    // 4) otros motivos (cierre propio, escritura, grupo WD) no reintentan
    conex.length = 0; lan._reint.delete(NX); cae('escritura'); await avanza(8000);
    const otro = conex.length;
    lan._reint.delete(NX); cae('silencio 31 s', '192.168.49.5'); await avanza(8000);
    r.otros_motivos_no_reintentan = otro === 0 && conex.length === 0;
    // 5) un anuncio nuevo del par (IP distinta) no cambia la dirección del reintento en curso
    conex.length = 0; lan._reint.delete(NX); cae('silencio 31 s'); lan.addr.set(NX, { host: '10.9.9.9', port: 1 }); await avanza(6500);
    r.mdns_nuevo_no_se_adopta = conex.length >= 1 && conex.every((c) => c === '192.168.1.20:7000');
    // 6) FLUJO REAL por _onDown/_giveUp/_onUp (CAMBIOS 4 de la revisora): cae por silencio → gracia → _giveUp → reintento n=1; el TCP sube SIN verificar
    //    (par dormido) y cae con otro motivo → se re-arma el backoff (10 s) y no queda colgado; el motivo del PRIMER corte sobrevive a las reconexiones
    const limpia = () => { lan._reint && lan._reint.forEach((x) => x.t && global.clearTimeout(x.t)); lan._reint && lan._reint.clear(); lan._motivos && lan._motivos.clear(); lan.links.clear(); conex.length = 0; };
    limpia(); wifi = true; lan.addr.set(NX, { host: '192.168.1.20', port: 7000 });
    lan.links.set(NX, { up: true, verified: true, routable: true, upAt: t });
    lan._onDown({ nx: NX, motivo: 'silencio 31 s' });             // abre la gracia con el motivo del primer corte
    lan._onUp({ nx: NX }); lan._onDown({ nx: NX, motivo: 'cierre propio' }); // reconexión de la gracia que cae con otro motivo
    const motivoGracia = lan.motivoCorte(NX).indexOf('silencio') === 0;
    lan._giveUp(NX, 'no volvió en 2 s'); conex.length = 0; // (lo anterior son los intentos de la gracia, no del reintento)
    const armado1 = !!(lan._reint.get(NX) && lan._reint.get(NX).t), motivoGiveUp = lan.motivoCorte(NX).indexOf('silencio') === 0;
    await avanza(6500); const c1 = conex.length;                  // 1.er reintento (5 s)
    lan._onUp({ nx: NX });                                        // TCP sube; sin ackSystem no verifica (como un par dormido)
    await avanza(3500); lan._onDown({ nx: NX, motivo: 'lectura' }); // cae sin haber sido routable
    const rearmado = !!(lan._reint.get(NX) && lan._reint.get(NX).t);
    await avanza(12000); const c2 = conex.length;                 // 2.º reintento (10 s)
    r.flujo_real_rearma = motivoGracia && armado1 && motivoGiveUp && c1 === 1 && rearmado && c2 >= 2;
    // 7) Wi-Fi apagado con el temporizador ya armado, y el Bluetooth cayendo mientras reintenta: no queda nada colgado ni se reintenta a ciegas
    limpia(); wifi = true; lan.links.set(NX, { up: true, verified: true, routable: true, upAt: t });
    lan._onDown({ nx: NX, motivo: 'silencio 31 s' }); lan._giveUp(NX, 'no volvió en 2 s'); conex.length = 0;
    const armado2 = !!(lan._reint.get(NX) && lan._reint.get(NX).t);
    wifi = false; lan.ble._lanDown = () => { throw new Error('bt cae'); }; // el BT cae durante el reintento: no debe romper nada
    await avanza(7000);
    r.wifi_off_con_timer = armado2 && conex.length === 0 && lan._reint.size === 0;
    wifi = true; limpia();
  } finally { global.setTimeout = reales.st; global.clearTimeout = reales.ct; Date.now = reales.now; Math.random = reales.rnd; }
  r.resultado = r.reintenta_5s_luego_10 && r.solo_a_la_ultima_direccion && r.sin_wifi_no_reintenta && r.otros_motivos_no_reintentan && r.mdns_nuevo_no_se_adopta && r.flujo_real_rearma && r.wifi_off_con_timer ? 'OK' : 'FALLO';
  console.log('LANREINTENTO ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('LANREINTENTO ' + JSON.stringify({ prueba: 'lanreintento', error: String(e && e.stack || e), resultado: 'FALLO' })); process.exit(1); });
