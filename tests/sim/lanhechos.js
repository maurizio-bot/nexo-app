// Grande 14 E6a1 (diseño APROBADO ac28173 + CONFIRMADO fc3dad4, cond. 9 y 10): lan.canReach tenía política propia (recheck, margen de
// corte, degradado) y decidía FUERA de elegir(). Ahora el Wi-Fi solo dice «llego/no llego» (lan.llego: enlace COMPROBADO, `routable`)
// y su estado (lan.estado → {recheck, gracia, degradado}); _rutaHechos lo pasa a hechos (h.prueba.lan / h.malo.lan) y un solo
// `_caminoListo(nx, camino)` responde por todos los llamadores. canReach queda como envoltorio de _caminoListo (los llamadores se pasan
// en E6a2…): misma conducta que antes en cada caso.
//  E6r1  lan.llego / lan.estado: hechos puros (recheck con Bluetooth listo → llego sí, estado.recheck sí)
//  E6r2  _caminoListo('lan'): recheck/gracia ceden a otro camino; si el Wi-Fi es el ÚNICO camino → sí (cond. 2, nunca cerrar caminos)
//  E6r3  cond. 9: enlace `up` sin `routable` → no llego, ni siquiera como único camino
//  E6r4  degradado: cede solo a un camino que NO esté MALO (lanmalo.js M1/M2)
//  E6r5  _rutaHechos: h.lan = llego, h.prueba.lan (recheck/gracia), h.malo.lan (degradado) y elegir() da el mismo primero que antes
//  (vi)  Wi-Fi bueno con internet → canReach sí
// Uso: node lanhechos.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');

(async () => {
  const r = { prueba: 'lanhechos' }, fallos = [];
  const ok = (k, v, d) => { r[k] = !!v; if (!v) fallos.push(k + (d !== undefined ? ' (' + d + ')' : '')); };
  global.window = global.window || global;
  global.document = global.document || { visibilityState: 'visible', addEventListener: () => {} };
  global.Capacitor = { Plugins: { NexoBLE: { addListener: () => ({}) } } };
  const { LanLink } = await importSrc('ui/lan.js');
  const { bleStartup } = await importSrc('ui/ble_startup.js');
  const { elegir } = await importSrc('core/ruta/elegir.js');
  const NX = 'nx1905c1ee';
  // f: { ble, net, maloBle, maloNet, link: {...} }
  const mk = (f) => {
    const b = { localNexoId: 'nx1n36c283' };
    ['_rutaHechos', '_caminoListo', '_lanLlego', '_caminoViejo', '_netLlego', '_internetCuenta'].forEach((k) => { b[k] = bleStartup[k]; });
    b._bleReadyFor = () => (f.ble ? 'AA:BB:CC:DD:EE:01' : null);
    if (f.clave) { b._contactKey = () => 'k'; b._linkView = new Map(); }
    b.net = { canReach: () => !!f.net, gwOnly: () => false };
    // f.pruebaBle: el Bluetooth en prueba cuenta MALO salvo con { sinPrueba } (como calidad_live); f.maloLan: «m» por cq sin degraded
    b.calidad = { malo: (nx, c, op) => !!((c === 'ble' && (f.maloBle || (f.pruebaBle && !(op && op.sinPrueba)))) || (c === 'net' && f.maloNet) || (c === 'lan' && f.maloLan)) };
    const lan = new LanLink(b); b.lan = lan;
    lan.links.set(NX, Object.assign({ up: true, verified: true, routable: true }, f.link || {}));
    return b;
  };
  const fut = () => Date.now() + 10000;
  const tiene = (o, k) => typeof (o && o[k]) === 'function';
  const b0 = mk({ ble: true, link: { rechecking: fut() } });
  ok('E6r1_llego_existe', tiene(b0.lan, 'llego') && tiene(b0.lan, 'estado') && tiene(b0, '_caminoListo'));
  if (!fallos.length) {
    ok('E6r1_recheck_llego_si', b0.lan.llego(NX) === true);
    const st = b0.lan.estado(NX) || {};
    ok('E6r1_estado_recheck', st.recheck === true && st.gracia === false && st.degradado === false, JSON.stringify(st));
    // E6r2
    ok('E6r2_recheck_con_ble_cede', b0._caminoListo(NX, 'lan') === false && b0.lan.canReach(NX) === false);
    const b1 = mk({ link: { rechecking: fut() } });
    ok('E6r2_recheck_unico_si', b1._caminoListo(NX, 'lan') === true && b1.lan.canReach(NX) === true);
    const b2 = mk({ net: true, link: { up: false, graceUntil: fut() } });
    ok('E6r2_gracia_con_net_cede', b2._caminoListo(NX, 'lan') === false && b2.lan.estado(NX).gracia === true);
    const b3 = mk({ link: { up: false, graceUntil: fut() } });
    ok('E6r2_gracia_unico_si', b3._caminoListo(NX, 'lan') === true);
    const b3d = mk({ link: { degraded: true } });
    ok('E6r2_degradado_unico_si', b3d._caminoListo(NX, 'lan') === true);
    // E6r3 (cond. 9)
    const b4 = mk({ link: { up: true, routable: false } });
    ok('E6r3_up_sin_routable_no', b4.lan.llego(NX) === false && b4._caminoListo(NX, 'lan') === false && b4.lan.canReach(NX) === false);
    // E6r4
    ok('E6r4_degradado_ble_bueno_cede', mk({ ble: true, link: { degraded: true } })._caminoListo(NX, 'lan') === false);
    ok('E6r4_degradado_ble_malo_queda', mk({ ble: true, maloBle: true, link: { degraded: true } })._caminoListo(NX, 'lan') === true);
    ok('E6r4_degradado_net_malo_queda', mk({ net: true, maloNet: true, link: { degraded: true } }).lan.canReach(NX) === true);
    // E6r5
    const h0 = b0._rutaHechos(NX);
    ok('E6r5_hechos_recheck', h0.lan === true && !!(h0.prueba && h0.prueba.lan), JSON.stringify(h0.prueba));
    ok('E6r5_elegir_recheck_ble', elegir(h0, 'text').orden[0] === 'ble', elegir(h0, 'text').orden.join());
    const hd = mk({ ble: true, link: { degraded: true } })._rutaHechos(NX);
    ok('E6r5_hechos_degradado', hd.malo.lan === true && elegir(hd, 'text').orden[0] === 'ble', elegir(hd, 'text').orden.join());
    const hn = mk({ ble: true })._rutaHechos(NX);
    ok('E6r5_sano_sin_prueba', !(hn.prueba && hn.prueba.lan) && !hn.malo.lan);
    // (vi)
    ok('vi_wifi_bueno_con_internet_si', mk({ net: true })._caminoListo(NX, 'lan') === true && mk({ net: true }).lan.canReach(NX) === true);
    // CAMBIOS c166ab7: los llamadores de hoy (lan.canReach = ble._lanLlego) conservan la conducta vieja EXACTA
    const ba = mk({ ble: true, maloLan: true });
    ok('E6c_a_calidad_m_sin_degraded_ble_sano_si', ba.lan.canReach(NX) === true && ba._lanLlego(NX) === true);
    const bb = mk({ ble: true, pruebaBle: true, link: { degraded: true } });
    // (c) del validador 7b3c49d: calidad «m» del Wi-Fi con degraded aún false y BLE sano → sí (degraded sale del latido con anti-brincos)
    const bc = mk({ ble: true, maloLan: true, link: { degraded: false } });
    ok('E6c_c_m_sin_degraded_aun_si', bc.lan.canReach(NX) === true);
    // coste (validador 2): _caminoListo no recorre lo pendiente (sinAvance)
    const bz = mk({ ble: true }); let leidos = 0;
    bz.ackSystem = { get pendingAcks() { leidos++; return new Map(); }, get outgoingStreams() { leidos++; return new Map(); } };
    bz._caminoListo(NX, 'lan'); ok('E6c_coste_sin_sinAvance', leidos === 0, leidos);
    ok('E6c_b_degradado_ble_en_prueba_si', bb.lan.canReach(NX) === true && bb._lanLlego(NX) === true);
    // los otros caminos: sí si están; no si no
    const bo = mk({ ble: true, net: true });
    // E6a2 (validador 7b3c49d, 3): un Bluetooth con clave que aún no PROBÓ ser suyo (sinProbar) no es «otro camino listo»
    ok('E6r6_recheck_ble_sin_probar_si', mk({ ble: true, clave: true, link: { rechecking: fut() } })._caminoListo(NX, 'lan') === true);
    ok('E6r6_recheck_ble_sin_probar_con_net_cede', mk({ ble: true, clave: true, net: true, link: { rechecking: fut() } })._caminoListo(NX, 'lan') === false);
    // E6a1 cond. 2 (0d50cf8): si _rutaHechos falla, _caminoListo cae a la regla vieja (Wi-Fi único → sí), no a false
    const bx = mk({}); bx._rutaHechos = () => { throw new Error('hechos'); };
    const by = mk({ ble: true }); by._rutaHechos = bx._rutaHechos;
    // cond. 4 (0d50cf8): un llamador REAL (linkOf de ble_links.js, «wifi» si lan.canReach) da lo mismo que _lanLlego en cada caso
    const { BLE_LINK_METHODS } = await importSrc('ui/ble_links.js');
    const viaLinkOf = (b) => { b._resolveDeviceIdForNexoId = () => null; try { return BLE_LINK_METHODS.linkOf.call(b, NX) === 'wifi'; } catch (e) { return 'error:' + e.message; } };
    const casos = { ba, bb, bc, b0, b1, b4, vi: mk({ net: true }), deg: mk({ ble: true, link: { degraded: true } }) };
    const dif = Object.keys(casos).filter((k) => viaLinkOf(casos[k]) !== casos[k]._lanLlego(NX)).map((k) => k + '=' + viaLinkOf(casos[k]));
    ok('E6c_llamador_real_linkOf', !dif.length && viaLinkOf(ba) === true && viaLinkOf(b0) === false, dif.join());
    ok('E6r7_catch_regla_vieja', bx._caminoListo(NX, 'lan') === true && by._caminoListo(NX, 'ble') === true && bx._caminoListo(NX, 'net') === false);
    // ae756b7 (c): con mi internet prestado (yoPrestado: h.gw, no h.net) 'net' cubre 'gw'; (d) hechos rotos → internet sale igual
    const bg = mk({ net: true }); bg.net.gwOnly = () => true;
    ok('E6r8_net_cubre_gw', bg._caminoListo(NX, 'net') === true && bg._caminoListo(NX, 'gw') === true && mk({ net: true })._caminoListo(NX, 'gw') === false);
    const bgx = mk({ net: true }); bgx.net.gwOnly = () => true; bgx._rutaHechos = () => { throw new Error('hechos'); };
    const bnx = mk({ net: true }); bnx._rutaHechos = bgx._rutaHechos;
    ok('E6r9_excepcion_sale', bgx._caminoListo(NX, 'net') === true && bgx._caminoListo(NX, 'gw') === true && bnx._caminoListo(NX, 'net') === true);
    // E6r10 (validador cond. 10): hechos rotos + sirvo internet por mi BT sin internet propio → el camino viejo aplica _internetCuenta
    const bsx = mk({ net: true, ble: true }); bsx.net.gwOnly = () => true; bsx.net.gw = { servingBt: () => true }; bsx._rutaHechos = bgx._rutaHechos;
    ok('E6r10_viejo_internet_cuenta', bsx._netLlego(NX) === false && bsx._caminoListo(NX, 'net') === false && bsx._caminoListo(NX, 'gw') === false && bgx._caminoListo(NX, 'net') === true);
    ok('E6r2_otros_caminos', bo._caminoListo(NX, 'ble') === true && bo._caminoListo(NX, 'net') === true && mk({})._caminoListo(NX, 'net') === false);
  }
  r.fallos = fallos;
  r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('LANHECHOS ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('LANHECHOS ' + JSON.stringify({ prueba: 'lanhechos', error: String(e && e.stack || e), resultado: 'FALLO' })); process.exit(1); });
