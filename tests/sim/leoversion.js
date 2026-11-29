// 29-11 (contrato G.2; diag. Redmi 28-11 16:36: al pasar a datos escuchaba 1–3 relés y el S24 le seguía publicando en los 4 de su anuncio
// viejo): el anuncio «dónde leo» no se renovaba al cambiar el conjunto (solo se saludaba a los contactos en línea) y se ordenaba por la
// hora del reloj del otro.
//  V1  una versión MAYOR gana aunque su hora sea anterior (su reloj se corrigió hacia atrás);
//  V2  una versión menor con hora anterior (un sobre viejo que llega tarde) no pisa lo nuevo;
//  V3  sin versión (su parte nativa) gana la hora más nueva y se conserva la versión;
//  V4  un reloj adelantado 30 min ya no anula el anuncio (se guarda como mucho «ahora»);
//  V5  al cambiar mi conjunto, tras un latido de confirmación, se saluda a TODOS los contactos (también a los que no están en línea) y la
//      versión sube en uno; sin cambio no se saluda a nadie de más ni sube;
//  V6  el saludo a todos (al abrir) ya cuenta como anunciado: no se repite.
// Contraprueba (build anterior): V1 falla (el anuncio nuevo se descarta) y V5 no existe.
// Uso: node leoversion.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');

(async () => {
  const r = { prueba: 'leoversion' };
  const U = ['wss://a.example', 'wss://b.example', 'wss://c.example'];
  global.window = { NEXO_NET_RELAYS: U, NEXO_SPARE_RELAYS: [] };
  const { NetLink } = await importSrc('net/net_link.js');
  const contactos = ['nxb0000001', 'nxb0000002', 'nxb0000003'].map((id) => ({ nexoId: id, nt: 1 }));
  const net = new NetLink({ localNexoId: 'nxa0000001', getBLEContacts: () => contactos });
  net._saveState = () => {};
  const nx = 'nxb0000001', now = Date.now();
  const lee = () => (net.state.peerLee[nx] || {}).lee.join();

  net._notePeerReads(nx, [U[0], U[1]], now - 1000, 3);
  net._notePeerReads(nx, [U[2]], now - 3600000, 4);
  r.V1 = lee() === U[2];
  if (process.env.CONTRA) { console.log('LEOVERSION_CONTRA ' + JSON.stringify({ lee: lee(), V1: r.V1 })); process.exit(r.V1 ? 1 : 0); }
  net._notePeerReads(nx, [U[0]], now - 7200000, 2);
  r.V2 = lee() === U[2] && net.state.peerLee[nx].v === 4;
  net._notePeerReads(nx, [U[0], U[1], U[2]], now - 500);
  r.V3 = lee() === U.join() && net.state.peerLee[nx].v === 4;
  net._notePeerReads(nx, [U[1]], now + 1800000, 5);
  const pr = net.peerReads(nx);
  r.V4 = lee() === U[1] && net.state.peerLee[nx].at <= Date.now() && Array.isArray(pr) && pr.join() === U[1];

  // V5 / V6: mis lecturas
  let mias = [U[0], U[1]], saludos = [];
  net.myReads = () => mias.slice();
  net.online = () => true;
  net._netContacts = () => contactos;
  net._hello = (n) => saludos.push(n);
  const v0 = net._readsVersion(net.myReads());
  net._greeted = false; net._helloAll(true); // el saludo al abrir
  const alAbrir = saludos.length; saludos = [];
  const c1 = [net._readsChanged(), net._readsChanged()];
  r.V6 = alAbrir === 3 && c1.join() === 'false,false' && saludos.length === 0;
  mias = [U[2]];
  const c2 = [net._readsChanged(), net._readsChanged(), net._readsChanged()];
  const v1 = net._readsVersion(net.myReads()), v1b = net._readsVersion(net.myReads());
  r.cambio = { pasos: c2, saludados: saludos.slice(), versiones: [v0, v1, v1b] };
  r.V5 = c2.join() === 'false,true,false' && saludos.length === 3 && v1 === v0 + 1 && v1b === v1;

  r.resultado = ['V1', 'V2', 'V3', 'V4', 'V5', 'V6'].every((k) => r[k] === true) ? 'OK' : 'FALLO';
  console.log('LEOVERSION ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('LEOVERSION {"resultado":"FALLO","error":' + JSON.stringify(String(e && e.stack)) + '}'); process.exit(1); });
