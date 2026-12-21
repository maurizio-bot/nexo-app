// Auditoría 06-12 (net_link canReach con efecto): canReach() es una CONSULTA (la llaman el enrutador, el diagnóstico, la vista, la calidad…)
// pero abría conexiones a los relés del contacto (_openTheirs) cada vez que no tenía ninguno suyo abierto. Ahora:
//  N1 canReach no abre nada y sigue diciendo «no listo» sin un relé suyo abierto (rojo antes: abría).
//  N2 el tick abre uno de sus relés a quien está en línea sin ninguno suyo abierto, y no a quien ya tiene uno abierto ni a quien no está en línea.
// Uso: node netcanreach.js <dir_build>
'use strict';
const { importSrc } = require('./srcmod');

(async () => {
  const r = { prueba: 'netcanreach' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + info : '')); };
  global.window = { NEXO_NET_RELAYS: [], NEXO_SPARE_RELAYS: [], NEXO_NO_JOIN: true };
  const { NetLink } = await importSrc('net/net_link.js');
  const net = new NetLink({ localNexoId: 'nxa0000001', getBLEContacts: () => [] });
  const B = 'nxb0000002', C = 'nxc0000003', D = 'nxd0000004';
  net.relays.set('wss://mio', { open: true, ws: {} });
  net.relays.set('wss://suyo-c', { open: true, ws: {} });
  [B, C, D].forEach((x) => net.pairs.set(x, {}));
  net.peers.set(B, { up: true, lastRx: Date.now() }); net.peers.set(C, { up: true, lastRx: Date.now() }); // F1 #20: en línea = oído por reloj real net.peers.set(D, { up: false });
  const reads = { [B]: ['wss://suyo-b'], [C]: ['wss://suyo-c'], [D]: ['wss://suyo-d'] };
  net.peerReads = (nx) => reads[nx] || null;
  const abiertos = [];
  net._openTheirs = (nx) => { abiertos.push(nx); };
  const listo = net.canReach(B);
  ok('N1_consulta_sin_efecto', listo === false && abiertos.length === 0, 'listo=' + listo + ' abrió=' + abiertos.join());
  ok('N1_con_uno_suyo_listo', net.canReach(C) === true);
  abiertos.length = 0;
  if (typeof net._theirsTick === 'function') net._theirsTick();
  ok('N2_el_tick_abre_solo_lo_necesario', abiertos.join() === B, abiertos.join());
  r.fallos = fallos;
  r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('NETCANREACH ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('NETCANREACH ' + JSON.stringify({ prueba: 'netcanreach', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 400) })); process.exit(1); });
