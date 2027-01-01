// F-275 (S24 con 30 contactos, 29 y 31-12: 65 a 143 lecturas de chats por minuto con la app a la vista; el S23, con 7, menos de 6): en memoria cabían 20
// chats y la app los repasa todos, así que cada repaso los leía otra vez del disco. 30 contactos ausentes, 10 con algo por entregar y la app a la vista:
//  L1 pocas lecturas por minuto;  L2 lo pendiente sigue ahí (no se dejó de mirar).   Uso: node tests/sim/zona.js lecturaschats.js (QUIEN=1: quién lee)
'use strict';
const path = require('path'), S = require('./sim_base');
const { sleep } = S, MIN = 1;
(async () => {
  const r = { prueba: 'lecturaschats' }, m = await S.mundo(path.resolve(process.argv[2])), { A } = await m.pareja(), w = A.win, bi = A.bi;
  const pk = async () => { const k = await w.crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']); return Buffer.from(await w.crypto.subtle.exportKey('raw', k.publicKey)).toString('base64'); };
  const l = []; for (let i = 0; i < 30; i++) l.push({ nexoId: 'NXAUS' + (10000 + i), name: 'Ausente ' + i, publicKey: await pk() });
  bi.addSharedContacts(l, null, { quiet: true }); const t = Date.now() - 7200000, nx = (i) => 'nxaus' + (10000 + i);
  for (let i = 0; i < 30; i++) for (let k = 0; k < 8; k++) await w.vaultAppendMessage(nx(i), { msgId: 'msg' + (t + k * 1000) + 'a' + i + 'k' + k, content: 'hola ' + k, timestamp: t + k * 1000, _own: k % 2 === 1, status: k % 2 ? (k === 7 && i < 10 ? 'pending' : 'delivered') : undefined });
  await sleep(40000); // el primer repaso de todos, aparte
  const pl = w.Capacitor.Plugins.NexoBLE, o = pl.loadFromFile, c = {}; let n = 0;
  pl.loadFromFile = function (a) { const f = String((a && a.filename) || ''); if (/nxaus/i.test(f)) { n++; if (process.env.QUIEN) { const st = String(new w.Error().stack).split('\n').slice(2, 12).map((s) => (/at (?:async )?([\w.$<>]+)/.exec(s) || [])[1]).filter(Boolean).join(' < '); c[st] = (c[st] || 0) + 1; } } return o.apply(this, arguments); };
  await sleep(MIN * 60000); r.por_minuto = n / MIN; if (process.env.QUIEN) Object.keys(c).sort((a, b) => c[b] - c[a]).slice(0, 10).forEach((k) => console.log(c[k], k));
  const p = []; for (let i = 0; i < 10; i++) p.push((await w.vaultLoadMessages(nx(i))).filter((x) => x._own && x.status !== 'delivered').length);
  r.L1 = r.por_minuto <= 15; r.L2 = p.every((x) => x >= 1); r.pendientes = p.join(''); r.resultado = r.L1 && r.L2 ? 'OK' : 'FALLO';
  console.log('LECTURASCHATS ' + JSON.stringify(r)); await m.fin(); process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('LECTURASCHATS ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack).slice(0, 500) })); process.exit(1); });
