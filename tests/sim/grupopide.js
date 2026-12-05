// CI de la 3227 (05-12, gruposadmin.js «B_al_dia» rojo en el CI, verde aquí): un miembro atrasado pide el estado del grupo a quien
// hace de creador DOS veces en menos de un minuto (una como «atascado», Q, y otra normal, q; son contadores aparte en quien pide),
// pero quien contesta usaba UN solo contador de 60 s para las dos: el segundo pedido se quedaba sin respuesta y el atrasado seguía
// atrasado hasta un minuto. Ahora un pedido explícito se contesta siempre (como mucho uno por segundo y persona, contra ráfagas).
//  P1  pedido «atascado» y, 2 s después, pedido normal: se contestan los DOS.
//  P2  dos pedidos en el mismo instante (ráfaga): se contesta UNO.
// Contraprueba: con la 3227 P1 falla (solo se contesta el primero).
// Uso: node grupopide.js [dir_build]
'use strict';
const path = require('path');
const { importSrc, buildDir } = require('./srcmod');
const mem = {};
global.window = global.window || { addEventListener() {}, dispatchEvent() {}, localStorage: null };
global.localStorage = global.localStorage || { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
global.document = global.document || { createElement: () => ({ style: {}, getContext: () => null }), addEventListener() {} };
global.CustomEvent = global.CustomEvent || function (n, o) { this.type = n; this.detail = o && o.detail; };

(async () => {
  const r = { prueba: 'grupopide', build: path.basename(buildDir) };
  const { groupAdminMethods } = await importSrc('ui/group_admin.js');
  const st = { g: 'grtest0001', v: 3, m: ['nxaaaaaaa1', 'nxbbbbbbb2'] };
  const sent = [];
  const A = Object.assign({}, groupAdminMethods, {
    get: () => ({ id: 'grtest0001', s: st, sl: [st] }),
    photoOf: () => null,
    sendText: (gid, txt, a, b, to) => { sent.push({ to: to && to[0], t: Date.now() }); },
  });
  const realNow = Date.now; let now = 1e12; Date.now = () => now;
  A._pushState('grtest0001', 'nxbbbbbbb2', true);       // contesta al pedido «atascado»
  now += 2000;
  A._pushState('grtest0001', 'nxbbbbbbb2', true);       // pedido normal 2 s después
  r.P1_contesta_los_dos = sent.length === 2;
  now += 60000; sent.length = 0;
  A._pushState('grtest0001', 'nxbbbbbbb2', true);
  A._pushState('grtest0001', 'nxbbbbbbb2', true);       // ráfaga
  r.P2_rafaga_uno = sent.length === 1;
  Date.now = realNow;
  const ok = r.P1_contesta_los_dos && r.P2_rafaga_uno;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('GRUPOPIDE ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('GRUPOPIDE ' + JSON.stringify({ prueba: 'grupopide', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 400) })); process.exit(1); });
