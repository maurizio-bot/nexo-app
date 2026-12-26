// Dueño 26-12 («el diagnóstico no debe crecer»): el calendario de búsqueda y «Buscando camino» escribían una línea por contacto en el mismo instante
// (S24 3895: 65 y 43 líneas de 898). Por las funciones reales de la app: 12 contactos de golpe → una línea con los 12, y no falta ninguno.
'use strict';
const { importSrc } = require('./srcmod');
(async () => {
  const st = new Map(); global.localStorage = { getItem: (k) => (st.has(k) ? st.get(k) : null), setItem: (k, v) => st.set(k, String(v)), removeItem: (k) => st.delete(k) }; global.window = Object.assign(global.window || {}, { addEventListener() {}, removeEventListener() {}, localStorage: global.localStorage });
  const olog = console.log, L = []; console.log = (...a) => { L.push(a.join(' ')); };
  const r = { prueba: 'juntalinea' }, ids = Array.from({ length: 12 }, (_, i) => 'nxabcdef' + String(10 + i));
  const { BLE_CONNECTION_METHODS: M } = await importSrc('ui/ble_connections.js'), { createRelay } = await importSrc('ui/ble_relay.js');
  const con = (re) => L.filter((l) => re.test(l)), todos = (re) => { const t = con(re).join('\n'); return ids.every((x) => t.includes(x)); };
  const espera = async (re) => { for (let i = 0; i < 100 && !todos(re); i++) await new Promise((s) => setTimeout(s, 50)); };
  const yo = Object.assign({}, { nativePlugin: {}, _calArm() {}, _calStart: M._calStart, _calStop: M._calStop });
  ids.forEach((x) => yo._calStart(x, 'reanudar')); ids.forEach((x) => yo._calStart(x, 'falla'));
  await espera(/arrancado/); await espera(/reiniciado/); ids.forEach((x) => yo._calStop(x, 'entregado')); await espera(/parado/);
  r.arranca = con(/arrancado.*\(reanudar\)/).length === 1 && todos(/arrancado/); r.reinicia = con(/reiniciado.*\(falla\)/).length === 1 && todos(/reiniciado/);
  r.para = con(/parado.*\(entregado\)/).length === 1 && todos(/parado/);
  const rel = createRelay({ localNexoId: 'nxyo000001', connectedDevices: new Map(), getBLEContacts: () => [] });
  let mal = ''; ids.forEach((x) => { try { rel.discover(x, true); } catch (e) { mal = mal || String(e && e.message); } }); await espera(/Buscando camino/);
  r.camino = con(/Buscando camino/).length === 1 && todos(/Buscando camino/); r.n = [con(/arrancado/).length, con(/reiniciado/).length, con(/parado/).length, con(/Buscando camino/).length].join('/') + (mal && ' ' + mal);
  yo._calStart(ids[0], 'chat'); await new Promise((s) => { const t = setInterval(() => { if (con(/\(chat\)/).length) { clearInterval(t); s(); } }, 20); }); r.otra_vez = con(/\(chat\)/).length === 1;
  // Juntar deja sitio a líneas más viejas: que no por eso crezca el texto que se copia. El registro real de la app, 700 líneas largas
  try {
    global.document = global.document || { addEventListener() {}, visibilityState: 'visible', getElementById: () => null, querySelectorAll: () => [], documentElement: {} };
    const D = await importSrc('ui/diag.js'); for (let i = 0; i < 700; i++) console.log('[NET] linea ' + i + ' ' + String.fromCharCode(97 + i % 26).repeat(10 + i % 7) + ' ' + ('palabra' + String.fromCharCode(97 + i % 23)).repeat(14));
    const t = D._diagnosticText(), u = t.slice(t.lastIndexOf('--- últimas líneas ---')); r.letras = u.length; r.no_crece = u.length < 33000 && /linea 699 /.test(u) && /linea 500 /.test(u);
  } catch (e) { r.no_crece = false; r.error = String(e && e.message).slice(0, 200); }
  r.resultado = ['arranca', 'reinicia', 'para', 'camino', 'otra_vez', 'no_crece'].every((k) => r[k]) ? 'OK' : 'FALLO';
  console.log = olog; console.log('JUNTALINEA ' + JSON.stringify(r)); process.exit(0);
})().catch((e) => { process.stdout.write('JUNTALINEA ERROR ' + (e && e.stack) + '\n'); process.exit(1); });
