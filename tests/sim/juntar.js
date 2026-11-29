// Fase 1b (29-11, contrato B.4.3 «juntar» y F8): cada paquete por internet era un sobre. Caso 23:33 del 27-11: 2 textos pendientes y volver
// a la app 8 veces = ~70 sobres, y los relés contestaban «rate-limited: too many gift wraps from this address». Ahora los paquetes ligeros
// (textos, confirmaciones ✓✓/leído) al mismo contacto que salen en la misma tanda van en UN sobre ({ pp: [{p, n}…] }).
//  J1  3 paquetes a la vez (2 textos y una confirmación) a un contacto cuya app sabe leerlos (jv en su saludo): UN sobre en el relé; los 3
//      envíos se resuelven; dentro van los 3 en orden, cada texto con su id (n) para el aviso y el ✓✓ con la app dormida;
//  J2  a un contacto que no lo anunció (versión anterior): un sobre por paquete, como siempre;
//  J3  un paquete solo sale como siempre (p y n por fuera; sin pp);
//  J4  no se juntan: una oferta de llamada, un trozo de archivo, un saludo ni un paquete largo;
//  J5  4 textos de ~1000 caracteres: 2 sobres (cada sobre queda por debajo de lo «pesado»);
//  J6  si ningún relé lo guardó, el reintento de cualquiera de los juntados republica el MISMO sobre (mismo id: el relé no cuenta otro);
//  J7  recibir: un sobre juntado entrega cada paquete en su orden (40 como mucho); el saludo de su app enciende/apaga «sabe leerlos» y el de
//      su parte nativa no lo cambia.
// Contraprueba (build anterior): J1 falla (3 sobres).
// Uso: node juntar.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');
const { NostrRelay } = require('./nostr_relay');
const nodeCrypto = require('crypto');
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

(async () => {
  const r = { prueba: 'juntar' };
  let refuse = null;
  const relay = new NostrRelay({ refuse: () => refuse });
  const U = await relay.start();
  global.window = { NEXO_NET_RELAYS: [U], NEXO_SPARE_RELAYS: [] };
  const { NetLink } = await importSrc('net/net_link.js');
  const A = 'nxa0000001', B = 'nxb0000002', C = 'nxc0000003';
  const contacts = [B, C].map((id) => ({ nexoId: id, publicKey: 'PK-' + id, nt: 1 }));
  const got = [];
  const net = new NetLink({ localNexoId: A, getBLEContacts: () => contacts, _onNetPayload: (nx, p) => got.push([nx, p]) });
  net._saveState = () => {}; net._wake = () => {};
  const kraw = new Uint8Array(32).fill(7);
  const aes = await crypto.subtle.importKey('raw', kraw, 'AES-GCM', false, ['encrypt', 'decrypt']);
  [B, C].forEach((id) => net.pairs.set(id, { pub: 'PK-' + id, kraw, aes }));
  net._connect(U);
  for (let i = 0; i < 100 && !net.online(); i++) await sleep(50);
  const seen = [];
  const orig = relay.opts.refuse;
  relay.opts.refuse = (ev) => { seen.push(ev); return orig(ev); };
  const abrir = async (ev, to) => {
    const raw = Buffer.from(ev.content, 'base64');
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.subarray(0, 12), additionalData: new TextEncoder().encode('NEXO-NET|' + A + '|' + to) }, aes, raw.subarray(12));
    return JSON.parse(new TextDecoder().decode(new Uint8Array(pt)));
  };
  const chat = (id, txt) => JSON.stringify({ v: 1, type: 'chat', msgId: id, from: A, content: txt || 'hola' });
  const ack = (id) => JSON.stringify({ v: 1, type: 'ack', msgId: id, from: A, ts: 1 });
  const send = (to, p, o) => net.send(to, p, o).then(() => true, (e) => String((e && e.message) || e));
  const nuevos = async (fn) => { const n0 = seen.length; const res = await fn(); await sleep(150); return { res, evs: seen.slice(n0) }; };

  // J1
  net._deliver(B, { h: 1, t: Date.now(), w: 1, jv: 1 });
  r.sabe = !!(net.state.peerJv && net.state.peerJv[B]);
  await sleep(800); // los saludos de respuesta (al llegar el suyo) salen antes de contar
  if (process.env.CONTRA) { net.state.peerJv = net.state.peerJv || {}; }
  let x = await nuevos(() => Promise.all([send(B, chat('m1')), send(B, ack('z9')), send(B, chat('m2'))]));
  r.J1_sobres = x.evs.length; r.J1_res = x.res;
  if (process.env.CONTRA) { console.log('JUNTAR_CONTRA ' + JSON.stringify({ sobres: r.J1_sobres })); process.exit(r.J1_sobres === 1 ? 1 : 0); }
  const b1 = x.evs.length === 1 ? await abrir(x.evs[0], B) : {};
  r.J1_pp = (b1.pp || []).map((it) => [JSON.parse(it.p).msgId, it.n || '']);
  r.J1 = r.sabe && x.evs.length === 1 && x.res.every((v) => v === true) && JSON.stringify(r.J1_pp) === JSON.stringify([['m1', 'm1'], ['z9', ''], ['m2', 'm2']]) && b1.p === undefined && x.evs[0].content.length < 4000;

  // J2
  x = await nuevos(() => Promise.all([send(C, chat('m3')), send(C, ack('z8')), send(C, chat('m4'))]));
  r.J2 = x.evs.length === 3 && x.res.every((v) => v === true);

  // J3
  x = await nuevos(() => send(B, chat('m5')));
  const b3 = x.evs.length === 1 ? await abrir(x.evs[0], B) : {};
  r.J3 = x.evs.length === 1 && x.res === true && typeof b3.p === 'string' && b3.n === 'm5' && b3.pp === undefined;

  // J4
  const oferta = JSON.stringify({ v: 1, type: 'chat', msgId: 'c1', from: A, cl: 1, content: 'x' }).replace('"cl":1', '"cl":1');
  const trozo = JSON.stringify({ v: 1, t: 'c', m: 'f1', i: 3, d: 'AAAA' });
  const largo = chat('m6', 'x'.repeat(1600));
  x = await nuevos(() => Promise.all([send(B, oferta), send(B, trozo), send(B, largo), send(B, '', { hello: true })]));
  const cuerpos = []; for (const ev of x.evs) cuerpos.push(await abrir(ev, B));
  r.J4_sobres = x.evs.length;
  r.J4 = x.evs.length === 4 && cuerpos.every((b) => b.pp === undefined);

  // J5
  x = await nuevos(() => Promise.all([1, 2, 3, 4].map((i) => send(B, chat('g' + i, 'y'.repeat(1000))))));
  const tam = []; for (const ev of x.evs) tam.push(((await abrir(ev, B)).pp || []).length);
  r.J5_reparto = tam;
  r.J5 = x.evs.length === 2 && tam.join() === '2,2' && x.evs.every((ev) => ev.content.length < 4000);

  // J6
  refuse = 'error: sin sitio';
  const pa = chat('r1'), pb = chat('r2');
  x = await nuevos(() => Promise.all([send(B, pa), send(B, pb)]));
  const id6 = x.evs.length === 1 ? x.evs[0].id : '';
  refuse = null;
  const y = await nuevos(() => send(B, pb));
  r.J6_ids = [id6.slice(0, 8), y.evs.map((e) => e.id.slice(0, 8)).join()];
  r.J6 = x.evs.length === 1 && x.res.every((v) => v !== true) && y.evs.length === 1 && y.evs[0].id === id6 && y.res === true;

  // J7
  got.length = 0;
  net._deliver(B, { t: Date.now(), w: 1, pp: [{ p: 'uno', n: 'a' }, { p: 'dos' }, 'basura', { n: 'sin-p' }, { p: 'tres' }] });
  const orden = got.map((g) => g[1]).join();
  got.length = 0;
  const muchos = []; for (let i = 0; i < 100; i++) muchos.push({ p: 'p' + i });
  net._deliver(B, { t: Date.now(), w: 1, pp: muchos });
  const tope = got.length;
  net._deliver(B, { h: 1, r: 1, t: Date.now(), w: 0 });
  const trasNativo = !!net.state.peerJv[B];
  net._deliver(B, { h: 1, t: Date.now(), w: 1 });
  const trasViejo = !!net.state.peerJv[B];
  r.J7_datos = { orden, tope, trasNativo, trasViejo };
  r.J7 = orden === 'uno,dos,tres' && tope === 40 && trasNativo === true && trasViejo === false;

  r.resultado = ['J1', 'J2', 'J3', 'J4', 'J5', 'J6', 'J7'].every((k) => r[k] === true) ? 'OK' : 'FALLO';
  console.log('JUNTAR ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('JUNTAR {"resultado":"FALLO","error":' + JSON.stringify(String(e && e.stack)) + '}'); process.exit(1); });
