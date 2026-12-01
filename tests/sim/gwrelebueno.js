// Diag. S24 01-12 12:22 (sin Wi-Fi, internet por el puente del vivo): el relé del puente se elegía en el orden de la oferta, sin mirar lo
// que el teléfono sabe de cada uno: primero relay.damus.io (lo tenía castigado) y, al caerse el bueno, offchain.pub (en pausa por su
// política) → 2 min sin recibir lo de la tablet. G1 la primera elección salta los relés en pausa para publicar; G2 al rotar, también;
// G3 si TODOS están en pausa, se usa la lista igual (mejor que nada); G4 entre los buenos, el de más puntos primero.
// Uso: node gwrelebueno.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');
(async () => {
  global.window = global; global.CustomEvent = class { constructor(n, o) { this.type = n; this.detail = o && o.detail; } }; global.dispatchEvent = () => true; global.addEventListener = () => {};
  const { GwLink } = await importSrc('net/gw_link.js');
  const D = 'wss://relay.damus.io', P = 'wss://relay.primal.net', O = 'wss://offchain.pub', S = 'wss://relay.snort.social';
  const now = Date.now();
  const relays = new Map([[D, { coolUntil: now + 600000 }], [P, {}], [O, { coolUntil: now + 3600000 }], [S, {}]]);
  const puntos = { [S]: 0.9, [P]: 0.5 };
  const net = { relays, relayCooling: (r, t) => !!(r && r.coolUntil > t), _ordenReles: (u) => u.slice().sort((a, b) => (puntos[b] || 0) - (puntos[a] || 0)) };
  const g = Object.create(GwLink.prototype); g.net = net;
  const r = { prueba: 'gwrelebueno' };
  r.G1_primera = g._goodUrls([D, P, O])[0];
  const rot = g._goodUrls([D, P, O]); r.G2_rotar_desde_primal = rot[(rot.indexOf(P) + 1) % rot.length];
  r.G3_todos_en_pausa = g._goodUrls([D, O]).length;
  r.G4_orden = g._goodUrls([D, P, S, O]).join(',');
  const ok = r.G1_primera === P && r.G2_rotar_desde_primal === P && r.G3_todos_en_pausa === 2 && r.G4_orden === S + ',' + P;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('GWRELEBUENO ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('GWRELEBUENO ' + JSON.stringify({ prueba: 'gwrelebueno', resultado: 'FALLO', error: String(e && e.message) })); process.exit(1); });
