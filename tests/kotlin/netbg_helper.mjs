// Ayudante de NetBgTest (JVM): hace lo mismo que la app (net_link.js) con las mismas librerías (noble, WebCrypto).
//  node netbg_helper.mjs vectors  → JSON con firmas Schnorr, etiquetas del día, sobres y ids de evento de referencia
//  node netbg_helper.mjs relay    → arranca un relé Nostr local que exige identificación (NIP-42), escribe su URL y
//                                   publica lo que se le pide por la entrada estándar:
//                                   {"kraw":hex,"from":nx,"to":nx,"body":{...},"created_at":s?} (un JSON por línea)
//                                   3190: {"req":{"from":nx,"to":nx,"t":"req"|"acc","name":"…","ago":s?}} = una SOLICITUD de contacto
//                                   hecha por el código REAL de la app (NetLink.sendRequest del bundle compilado) y publicada;
//                                   {"raw":{"to":nx,"content":"…"}} = basura al buzón de solicitudes de `to`
//                                   3192: PK = la clave pública de la identidad REAL de este proceso (el emisor A);
//                                   {"send":{"from":nx,"to":nx,"toPk":b64,"p":"…","ago":s?}} = NetLink.send REAL de A (sella, firma
//                                   y publica el sobre igual que en el teléfono); {"acks":{"me":nx,"peer":nx,"peerPk":b64}} = A lee
//                                   lo del relé con su NetLink REAL (_onEvent: firma del evento, etiqueta, sobre) y comprueba cada ✓✓
//                                   con e2eAckTag como BleAckSystem.processIncomingAck → ACKS [{msgId, from, ok}]
//                                   3268: {"inbox":{"me":nx,"peer":nx,"peerPk":b64}} = lo que la app real `me` recibe de `peer` → INBOX {got:[{nx,p}], f}
//  node netbg_helper.mjs reqvectors → 3190: etiquetas del buzón de solicitudes (_reqTagPub) y solicitudes cifradas por la app real
//  node netbg_helper.mjs peer       → 3192: otra app REAL (el receptor B, con su propia identidad): PK; luego, por la entrada estándar,
//                                   {"cfg":{"me":nx,"relays":[url],"contacts":[{nx,name,pk}],"lastSeen":ms?}} → CFG <lo que manda a netBgConfig>
//                                   (NetLink._bgConfig real) y ACK <lo que manda a setAckKeys> (e2eAckKey, como _pushAckKeys);
//                                   {"drain":{"me":nx,"contacts":[…],"events":[…]}} → DRAINED: lo que la app recoge de netBgDrain
//                                   (NetLink._drainBg real: firma, etiqueta, sobre) y entrega al chat (_onNetPayload)
//  node netbg_helper.mjs multi [n] → 3204: n relés locales (4 por defecto) que exigen identificarse: URLS [url…] (el orden común);
//                                   PK = la identidad REAL del emisor A; {"send":{…,"only":[i…]}} = NetLink.send REAL de A publicado
//                                   solo en esos relés (por defecto en todos los que están en pie); {"acks":{…}} como en relay, más
//                                   `on` = en qué relés está cada ✓✓; {"down":i} / {"up":i} = tirar / volver a levantar el relé i (mismo
//                                   puerto y lo guardado); STATS → [{reqs, subs, open, conns, auths}] por relé (reqs = todos los REQ
//                                   recibidos, también los rechazados por no identificarse; subs = suscripciones vivas)
// El código real sale de tests/sim/builds/<NEXO_BUILD o wip>/src (bash tests/sim/build.sh wip; en CI se compila antes de estas pruebas).
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { fileURLToPath, pathToFileURL } from 'url';
import readline from 'readline';
const here = path.dirname(fileURLToPath(import.meta.url));
// Lo que lee la prueba (stdout). 3190: los registros del código de la app (p. ej. «[E2E] Identidad nueva») van a stderr (realNet)
const say = console.log.bind(console);
const deps = path.join(here, '../sim/.deps/node_modules');
const { schnorr } = await import(pathToFileURL(path.join(deps, '@noble/curves/secp256k1.js')).href);
const { sha256 } = await import(pathToFileURL(path.join(deps, '@noble/hashes/sha2.js')).href);
const { hmac } = await import(pathToFileURL(path.join(deps, '@noble/hashes/hmac.js')).href);
const { bytesToHex, hexToBytes } = await import(pathToFileURL(path.join(deps, '@noble/hashes/utils.js')).href);
const N = BigInt('0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141');
const utf8 = (s) => new TextEncoder().encode(s);
const scalar = (b) => { const x = BigInt('0x' + bytesToHex(b)) % (N - 1n) + 1n; return hexToBytes(x.toString(16).padStart(64, '0')); };
const _nidLower = (x) => String(x || '').trim().toLowerCase();
const day = (o) => new Date(Date.now() + (o || 0) * 86400000).toISOString().substring(0, 10);
const tag = (kraw, to, d) => { const sk = scalar(hmac(sha256, kraw, utf8('tag|' + to + '|' + d))); return { sk: bytesToHex(sk), pub: bytesToHex(schnorr.getPublicKey(sk)) }; };
async function seal(kraw, from, to, body) {
  const key = await crypto.subtle.importKey('raw', kraw, 'AES-GCM', false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: utf8('NEXO-NET|' + from + '|' + to) }, key, utf8(JSON.stringify(body))));
  const all = new Uint8Array(12 + ct.length); all.set(iv); all.set(ct, 12);
  return Buffer.from(all).toString('base64');
}
function event(sk, kind, tags, content, created_at) {
  const pubkey = bytesToHex(schnorr.getPublicKey(sk));
  const id = sha256(utf8(JSON.stringify([0, pubkey, created_at, kind, tags, content])));
  return { id: bytesToHex(id), pubkey, created_at, kind, tags, content, sig: bytesToHex(schnorr.sign(id, sk)) };
}

// 3190: el código REAL de la app (no una copia): NetLink.sendRequest cifra y firma la solicitud igual que en el teléfono
let _real = null;
async function realNet() {
  if (_real) return _real;
  const dir = path.resolve(here, '../sim/builds', process.env.NEXO_BUILD || 'wip', 'src');
  if (!fs.existsSync(path.join(dir, 'net/net_link.js'))) throw new Error('falta ' + dir + ' (bash tests/sim/build.sh wip)');
  if (!globalThis.window) globalThis.window = { crypto: globalThis.crypto };
  console.log = (...a) => console.error(...a); console.warn = (...a) => console.error(...a);
  const e2e = await import(pathToFileURL(path.join(dir, 'vault/e2e_crypto.js')).href);
  await e2e.initE2E(); // la identidad (clave pública que va en la solicitud)
  const net = await import(pathToFileURL(path.join(dir, 'net/net_link.js')).href);
  const shared = await import(pathToFileURL(path.join(dir, 'net/net_link_shared.js')).href);
  _real = { NetLink: net.NetLink, shared, pk: e2e.e2eMyPublicKey(), e2e };
  return _real;
}
// Solicitud ('req') o aceptación ('acc') de `from` para `to`, tal como la publica la app (el evento firmado, sin mandarlo a ningún relé)
async function realRequest(from, to, type, name, agoS) {
  const { NetLink } = await realNet();
  const nl = new NetLink({ localNexoId: from });
  nl.online = () => true;
  let ev = null;
  nl._publish = (e) => { ev = e; return Promise.resolve(); };
  const realNow = Date.now;
  if (agoS) Date.now = () => realNow() - agoS * 1000; // hecha hace `ago` segundos (created_at y ts de entonces)
  // 3247 (decisión B): una 'acc' va SIEMPRE sellada con la clave de quien la recibe (vino en su solicitud). Aquí todas las apps del
  // ayudante comparten una identidad, así que su clave es la mía: `to` la abre con la misma privada, como el teléfono de verdad.
  const extra = type === 'acc' ? { sealTo: (await realNet()).pk } : {};
  try { await nl.sendRequest(to, type, name, extra); } finally { Date.now = realNow; }
  return ev;
}

// 3192: una app REAL (NetLink) con un contacto: lo justo de `ble` que usa NetLink (mi ID y el contacto con su clave, por internet)
async function realApp(me, contacts, onPayload) {
  const { NetLink } = await realNet();
  const ble = { localNexoId: me, getBLEContacts: () => contacts.map((c) => ({ nexoId: c.nx, name: c.name || '', publicKey: c.pk, nt: 1 })) };
  if (onPayload) ble._onNetPayload = onPayload;
  const nl = new NetLink(ble);
  nl.online = () => true;
  nl.tick = async () => {}; nl._hello = () => {}; nl._wake = () => {}; // sin conexiones propias a los relés: solo lo que se le pide
  return nl;
}

const mode = process.argv[2];
if (mode === 'peer') {
  const { pk, e2e } = await realNet();
  say('PK ' + pk);
  const rl = readline.createInterface({ input: process.stdin });
  let chain = Promise.resolve();
  rl.on('line', (line) => {
    if (!line.trim()) return;
    chain = chain.then(async () => {
      const o = JSON.parse(line);
      if (o.cfg) {
        const c = o.cfg;
        let got = null;
        globalThis.window.NEXO_NET_RELAYS = c.relays;
        globalThis.window.Capacitor = { Plugins: { NexoBLE: { netBgConfig: async (x) => { got = x; return {}; }, saveToFile: async () => ({}) } } };
        const nl = await realApp(c.me, c.contacts);
        if (c.lastSeen) nl.state.lastSeen = c.lastSeen; // lo último que vio la app (since = eso + 1 s)
        if (c.vistos) nl._okAt = new Map(Object.entries(c.vistos)); // sobres que la app ya abrió (id → fecha)
        if (c.seenBy) nl.state.seenBy = c.seenBy; // F-25: hasta dónde oyó la app a cada relé
        await nl._bgConfig();
        const keys = [];
        for (const x of c.contacts) keys.push({ nx: x.nx, key: await e2e.e2eAckKey(x.pk) });
        say('CFG ' + JSON.stringify(got));
        say('ACK ' + JSON.stringify({ keys }));
      } else if (o.drain) {
        const d = o.drain, out = [];
        globalThis.window.Capacitor = { Plugins: { NexoBLE: { netBgDrain: async () => ({ events: d.events }), saveToFile: async () => ({}) } } };
        const nl = await realApp(d.me, d.contacts, (nx, p) => out.push({ nx, p }));
        await nl._refreshTags();
        const n = await nl._drainBg();
        say('DRAINED ' + JSON.stringify({ n, got: out }));
      }
    }).catch((e) => say('ERROR ' + (e && e.message)));
  });
}
// F-222: una cuenta REAL (su ID sale de su clave) que pregunta y contesta por el buzón de un ID con el código de la app (net_req.js):
//  {"permite":rk} → PERMITE <lo que va a NetBgFicha.pon>; {"pide":nx} → PIDE <evento>; {"llega":sellado} → LLEGA <la ficha, o null si no vale>
if (mode === 'ficha') {
  const mem = new Map(); globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
  const { pk, NetLink } = await realNet(), src = path.resolve(here, '../sim/builds', process.env.NEXO_BUILD || 'wip', 'src');
  const H = await import(pathToFileURL(path.join(src, 'ui/ble_helpers.js')).href), F = await import(pathToFileURL(path.join(src, 'net/net_req.js')).href), me = (await H.nexoIdFromPk(pk)).toLowerCase();
  let llego = null, ev = null; F.fichaPuente({ mia: async () => ({}), no: () => false, enLinea: () => true, llega: (f) => { llego = f; } });
  const nl = new NetLink({ localNexoId: me }); nl.online = () => true; nl.tick = async () => {}; nl._publish = async (e) => { ev = e; return true; };
  say('YO ' + JSON.stringify({ id: me, pk }));
  let chain = Promise.resolve();
  readline.createInterface({ input: process.stdin }).on('line', (line) => { if (line.trim()) chain = chain.then(async () => {
    const o = JSON.parse(line);
    if (o.permite) say('PERMITE ' + JSON.stringify(await nl.fichaPermite(o.permite)));
    if (o.pide) { ev = null; if (o.otra) mem.clear(); await nl.fichaPide(o.pide); say('PIDE ' + JSON.stringify(ev)); }
    if (o.llega) { llego = null; await nl._onReq(o.llega); say('LLEGA ' + JSON.stringify(llego)); }
  }).catch((e) => { console.error(e); say('ERROR ' + e); }); });
}
if (mode === 'reqvectors') {
  const { shared, pk, NetLink } = await realNet();
  const out = { tags: [], reqs: [], pk };
  for (const id of ['nxbbbbbbbb', 'NX1A2B3C4D', ' nx0z9y8x7w ']) for (const d of [day(0), day(-1), '2026-02-28']) out.tags.push({ id, day: d, pub: shared._reqTagPub(id, d) });
  const cases = [['nxaaaaaaaa', 'nxbbbbbbbb', 'req', 'Ana'], ['nxaaaaaaaa', 'nxbbbbbbbb', 'acc', 'Ana <b>María</b> con un nombre larguísimo que pasa de cuarenta'], ['nxcccccccc', 'NX1A2B3C4D', 'req', '']];
  for (const [from, to, t, name] of cases) {
    const ev = await realRequest(from, to, t, name);
    // lo que la app de `to` saca de esa solicitud (NetLink._onReq → ble._onNetRequest), para comparar con lo que abre NetBg
    let app = null;
    await new NetLink({ localNexoId: to, _onNetRequest: (info) => { app = info; } })._onReq(ev.content);
    out.reqs.push({ from, to, t, name, ev, app });
  }
  out.today = day(0);
  say(JSON.stringify(out));
  process.exit(0);
}
if (mode === 'selladas') { // F-269: el enlace de invitación de la app de verdad (invite.js), las solicitudes que trae y la identidad que las abre
  const files = {}, ls = {}; globalThis.localStorage = { getItem: (k) => (k in ls ? ls[k] : null), setItem: (k, v) => { ls[k] = String(v); }, removeItem: (k) => { delete ls[k]; } };
  globalThis.window = { crypto: globalThis.crypto, localStorage: globalThis.localStorage, addEventListener() {}, dispatchEvent: () => true, Capacitor: { Plugins: { NexoBLE: { loadFromFile: async ({ filename }) => (filename in files ? { exists: true, content: files[filename] } : { exists: false }), saveToFile: async ({ filename, content }) => { files[filename] = content; return { success: true }; } } } } };
  const { NetLink, pk } = await realNet(), src = path.resolve(here, '../sim/builds', process.env.NEXO_BUILD || 'wip', 'src');
  const inv = await import(pathToFileURL(path.join(src, 'ui/invite.js')).href), { nexoIdFromPk } = await import(pathToFileURL(path.join(src, 'ui/ble_helpers.js')).href);
  const from = String(await nexoIdFromPk(pk)).toLowerCase(), to = 'nxbbbbbbbb', I = inv.createInvite(to, 'Beto', pk), L = inv.parseInvite(I.link), sec = /\.(\d{39})$/.exec(I.link)[1];
  const haz = async (t, name, extra, de = from, ago = 0, para = to) => { const nl = new NetLink({ localNexoId: de, _reqStore: () => [], _reqSave() {} }); nl.online = () => true; let ev = null; nl._publish = (e) => { ev = e; return Promise.resolve(); }; const n = Date.now; if (ago) Date.now = () => n() - ago; try { await nl.sendRequest(para, t, name, Object.assign({ sealTo: pk }, extra)); } finally { Date.now = n; } return ev.content; };
  const con = { ic: I.code, is: sec }, out = { from, to, id: files['nexo_e2e_identity.json'], vigentes: inv.invitacionesVigentes(), leido: !!L };
  out.enlace = await haz('req', 'Ana "la" <b>María\n', con); out.otroSecreto = await haz('req', 'Ana', { ic: I.code, is: '1'.repeat(39) }); out.porId = await haz('req', 'Ana', {});
  out.acepta = await haz('acc', 'Dora', {}); out.aceptaEnlace = await haz('acc', 'Dora', { ic: 'ABCDEFGH' }); out.otroId = await haz('req', 'Ana', con, 'nxcccccccc'); out.vieja = await haz('req', 'Ana', con, from, 8 * 86400000); out.paraOtro = await haz('req', 'Ana', con, from, 0, 'nxdddddddd');
  inv.takeInviteCode(I.code, true); out.usada = inv.invitacionesVigentes();
  say(JSON.stringify(out)); process.exit(0);
}
if (mode === 'vectors') {
  const out = { sigs: [], tags: [], seals: [], ids: [] };
  for (let i = 0; i < 6; i++) {
    const sk = schnorr.utils.randomSecretKey(), msg = crypto.getRandomValues(new Uint8Array(32)), aux = crypto.getRandomValues(new Uint8Array(32));
    out.sigs.push({ sk: bytesToHex(sk), msg: bytesToHex(msg), aux: bytesToHex(aux), pub: bytesToHex(schnorr.getPublicKey(sk)), sig: bytesToHex(schnorr.sign(msg, sk, aux)) });
  }
  for (let i = 0; i < 4; i++) {
    const kraw = crypto.getRandomValues(new Uint8Array(32)), to = 'nx' + (10000000 + i);
    for (const d of [day(0), day(-1)]) out.tags.push({ kraw: bytesToHex(kraw), to, day: d, ...tag(kraw, to, d) });
  }
  const kraw = crypto.getRandomValues(new Uint8Array(32));
  out.seals.push({ kraw: bytesToHex(kraw), from: 'nxaaaaaaaa', to: 'nxbbbbbbbb', body: { t: 1, p: '{"type":"chat","msgId":"m1"}', n: 'm1' }, b64: await seal(kraw, 'nxaaaaaaaa', 'nxbbbbbbbb', { t: 1, p: '{"type":"chat","msgId":"m1"}', n: 'm1' }) });
  const sk = schnorr.utils.randomSecretKey();
  const ev = event(sk, 22242, [['relay', 'wss://relay.example.com/x'], ['challenge', 'abc"\\/\n']], '', 1700000000);
  out.ids.push({ sk: bytesToHex(sk), tags: ev.tags, content: '', created_at: 1700000000, id: ev.id });
  out.today = day(0);
  say(JSON.stringify(out));
  process.exit(0);
}
if (mode === 'relay') {
  const require = createRequire(import.meta.url);
  const { NostrRelay } = require(path.join(here, '../sim/nostr_relay.js'));
  const relay = new NostrRelay(process.argv[3] === 'una' ? { unaPorConexion: 20, latencyMs: 5 } : { authRequired: true, latencyMs: 5 }); // F-170: una clave por conexión
  const url = await relay.start();
  say('URL ' + url);
  const WS = createRequire(path.join(here, '../sim/nostr_relay.js'))('ws');
  const rl = readline.createInterface({ input: process.stdin });
  // Publicar EN SERIE: cada evento llega del todo (espera su OK, y para entonces el relé ya lo repartió a las
  // suscripciones) antes de mandar el siguiente. Si no, dos mensajes seguidos (mismo created_at, que va en segundos)
  // corren una carrera por llegar al relé —cada línea se publica por su propio ws tras un `await seal`— y el
  // suscriptor los veía a veces al revés (NetBgTest.dePuntaAPuntaConUnReleQueExigeIdentificarse fallaba [m2, m1]).
  const publish = (line) => new Promise((resolve) => {
    const o = JSON.parse(line);
    const kraw = hexToBytes(o.kraw);
    seal(kraw, o.from, o.to, o.body).then((content) => {
      const t = tag(kraw, o.to, o.dia || day(0));
      const ev = event(schnorr.utils.randomSecretKey(), 1059, [['p', t.pub], ['expiration', String(Math.floor(Date.now() / 1000) + 3600)]], content, o.created_at || Math.floor(Date.now() / 1000));
      const ws = new WS(url);
      ws.on('open', () => ws.send(JSON.stringify(['EVENT', ev])));
      ws.on('message', (d) => { const m = JSON.parse(String(d)); if (m[0] === 'OK') { say('PUBLISHED ' + m[2]); try { ws.close(); } catch (e) {} resolve(); } });
      ws.on('error', () => resolve());
    }).catch(() => resolve());
  });
  // 3190: publica un evento ya hecho (la solicitud de la app real, o basura) y espera su OK
  const publishEv = (ev) => new Promise((resolve) => {
    const ws = new WS(url);
    ws.on('open', () => ws.send(JSON.stringify(['EVENT', ev])));
    ws.on('message', (d) => { const m = JSON.parse(String(d)); if (m[0] === 'OK') { say('PUBLISHED ' + m[2]); try { ws.close(); } catch (e) {} resolve(); } });
    ws.on('error', () => resolve());
  });
  const publishReq = async (line) => {
    const o = JSON.parse(line);
    if (o.req) { const q = o.req; return publishEv(await realRequest(q.from, q.to, q.t || 'req', q.name || '', q.ago || 0)); }
    const { shared } = await realNet();
    const r = o.raw; // basura dirigida al buzón de solicitudes de r.to (firma válida, contenido que no se descifra)
    return publishEv(event(schnorr.utils.randomSecretKey(), 1059, [['p', shared._reqTagPub(r.to, day(0))]], r.content, Math.floor(Date.now() / 1000)));
  };
  let chain = Promise.resolve(); // cola: una publicación tras otra, en el orden de llegada de las líneas
  rl.on('line', (line) => {
    if (!line.trim()) return;
    if (line.trim() === 'STATS') { chain = chain.then(() => { say('STATS ' + JSON.stringify({ auths: relay.stats.auths, published: relay.stats.published, rejected: relay.stats.rejected, conns: relay.stats.conns, open: relay.wss.clients.size })); }); return; }
    if (['CORTA', 'MUDA', 'PARADA', 'RETO', 'REPITE', 'LIMITE'].includes(line.trim())) { chain = chain.then(() => { const q = line.trim(); if (q === 'LIMITE') relay.castigaAuth(60000); else if (q === 'RETO' || q === 'REPITE') relay.wss.clients.forEach((c) => { if (q === 'RETO') c.challenge = 'otro' + Date.now(); c.send(JSON.stringify(['AUTH', c.challenge])); }); else if (line.trim() === 'PARADA') relay.wss.clients.forEach((c) => c._socket.pause()); else if (line.trim() === 'MUDA') relay.muteAll(); else relay.dropAll(); say('HECHO'); }); return; } // F-240: corta las abiertas, o las deja calladas (MUDA) o como una red muerta: ni al latido contesta (PARADA)
    // 3192: la identidad real de este proceso (el emisor A de NetBgSinAppTest)
    if (line.trim() === 'PK') { chain = chain.then(async () => { const { pk } = await realNet(); say('PK ' + pk); }).catch((e) => say('ERROR ' + (e && e.message))); return; }
    if (/^\{"send"/.test(line.trim())) {
      chain = chain.then(async () => {
        const s = JSON.parse(line).send;
        globalThis.window = globalThis.window || { crypto: globalThis.crypto };
        globalThis.window.NEXO_NET_RELAYS = [url];
        const nl = await realApp(s.from, [{ nx: s.to, name: s.name || '', pk: s.toPk }]);
        let ev = null;
        nl._publishOwn = (e) => { ev = e; return Promise.resolve(true); };
        const realNow = Date.now;
        if (s.ago) Date.now = () => realNow() - s.ago * 1000; // hecho hace `ago` segundos (created_at y t de entonces)
        try { await nl.send(s.to, s.p); } finally { Date.now = realNow; }
        await publishEv(ev);
      }).catch((e) => say('ERROR ' + (e && e.message)));
      return;
    }
    if (/^\{"acks"/.test(line.trim())) {
      chain = chain.then(async () => {
        const a = JSON.parse(line).acks, got = [];
        const { e2e } = await realNet();
        const nl = await realApp(a.me, [{ nx: a.peer, pk: a.peerPk }], (nx, p) => got.push({ nx, p }));
        await nl._refreshTags();
        for (const ev of relay.events.slice()) await nl._onEvent(JSON.parse(JSON.stringify(ev)));
        const out = [];
        for (const g of got) {
          let k = null; try { k = JSON.parse(g.p); } catch (e) { continue; }
          if (!k || k.type !== 'ack') continue;
          const exp = await e2e.e2eAckTag(a.peerPk, 'ack|' + k.msgId + '|' + _nidLower(k.from) + '|' + a.me);
          out.push({ msgId: k.msgId, from: k.from, via: g.nx, ok: !!(k.a && exp && k.a === exp) });
        }
        say('ACKS ' + JSON.stringify(out));
      }).catch((e) => say('ERROR ' + (e && e.message)));
      return;
    }
    // 3268 (bandeja de salida nativa): lo que la app REAL `me` recibe del relé de `peer` con su NetLink (_onEvent: firma, etiqueta,
    // sobre): INBOX {got:[{nx,p}], f} — los paquetes tal cual le llegan al chat (_onNetPayload) y el token del toque que leyó del sobre
    if (/^\{"inbox"/.test(line.trim())) {
      chain = chain.then(async () => {
        const a = JSON.parse(line).inbox, got = [];
        const nl = await realApp(a.me, [{ nx: a.peer, pk: a.peerPk }], (nx, p) => got.push({ nx, p }));
        await nl._refreshTags();
        for (const ev of relay.events.slice()) { try { await nl._onEvent(JSON.parse(JSON.stringify(ev))); } catch (e) {} }
        const peer = nl.peers.get(a.peer);
        say('INBOX ' + JSON.stringify({ got, f: (peer && peer.fcmToken) || '' }));
      }).catch((e) => say('ERROR ' + (e && e.message)));
      return;
    }
    // Lo que el relé tiene guardado (para comprobar lo que PUBLICA NetBg, p. ej. la confirmación de entrega del #87)
    if (line.trim() === 'DUMP') { chain = chain.then(() => { say('EVENTS ' + JSON.stringify(relay.events.map((e) => ({ tags: e.tags, content: e.content })))); }); return; }
    if (/^\{"(req|raw)"/.test(line.trim())) { chain = chain.then(() => publishReq(line).catch((e) => say('ERROR ' + (e && e.message)))); return; }
    chain = chain.then(() => publish(line));
  });
}
// 3204: varios relés (la parte nativa con datos móviles escucha solo los 2 primeros sanos de la lista)
// F-215: la app REAL de B con sus conexiones a los relés; el plugin es el Kotlin de la prueba: a cada PIDE {n, m, x} contesta {n, r}. OCULTA =
// a segundo plano y congelada (Android corta sus conexiones, sin latidos); VUELVE = otra vez a la vista. EST = qué relés oye y qué le llegó
if (mode === 'app') {
  // El WebSocket de Node 22.23.5 (el del CI) se queda «conectando» para siempre con un servidor que estuvo caído y vuelve; en el teléfono es el de Chromium
  globalThis.WebSocket = createRequire(path.join(here, '../sim/nostr_relay.js'))('ws');
  const { pk } = await realNet(), { NetLink } = await realNet(); say('PK ' + pk);
  let vis = 'visible', nP = 0, nl = null; const oyen = [], esperan = new Map(), got = [], dicen = [];
  const st = new Map(); globalThis.localStorage = { getItem: (k) => (st.has(k) ? st.get(k) : null), setItem: (k, v) => st.set(k, String(v)), removeItem: (k) => st.delete(k) };
  globalThis.document = { get visibilityState() { return vis; }, addEventListener: (t, f) => { if (t === 'visibilitychange') oyen.push(f); }, removeEventListener() {}, getElementById: () => null, querySelectorAll: () => [], dispatchEvent() {} };
  const pide = (m) => (x) => new Promise((ok) => { const n = ++nP; esperan.set(n, ok); say('PIDE ' + JSON.stringify({ n, m, x: x || {} })); });
  const pl = { saveToFile: async () => ({}), loadFromFile: async () => ({ exists: false }), addListener: (n, f) => { if (n === 'onNetBgEscucha') dicen.push(f); }, netBgEscucha: pide('escucha'), netBgConfig: pide('config'), netBgDrain: pide('drain'), netBgSuelta: pide('suelta') };
  globalThis.window.Capacitor = globalThis.Capacitor = { Plugins: { NexoBLE: pl } };
  const pon = (v) => { vis = v; oyen.forEach((f) => f()); };
  let tick = null, oculta = false;
  readline.createInterface({ input: process.stdin }).on('line', (line) => {
    const o = JSON.parse(line);
    (async () => {
      if (o.n) { const f = esperan.get(o.n); esperan.delete(o.n); if (f) f(o.r); return; }
      if (o.abre) {
        const a = o.abre; globalThis.window.NEXO_NET_RELAYS = a.relays;
        nl = new NetLink({ localNexoId: a.me, getBLEContacts: () => a.contacts.map((c) => ({ nexoId: c.nx, name: c.name, publicKey: c.pk, nt: 1 })), _onNetPayload: (nx, p) => got.push(JSON.parse(p).msgId) });
        nl._hello = nl._helloAll = () => {}; nl._wake = () => {}; nl.online = () => true; if (a.oye) { const d = nl._deliver; nl._deliver = function(nx, b, t) { if (b && b.h) got.push('saludo:' + (b.x || '')); return d.call(this, nx, b, t); }; }
        nl.state.lastSeen = a.lastSeen; if (a.lagS) { nl.state.lagS = a.lagS; nl.state.lagAt = Date.now(); } nl.state.seenBy = Object.fromEntries(a.relays.map((u) => [u, a.lastSeen]));
        tick = nl.tick; await nl.init(); await nl.tick(); say('ABIERTA');
      } else if (o.oculta) { oculta = true; pon('hidden'); await nl._bgConfig(); nl.tick = async () => {}; nl.relays.forEach((r) => { if (r.ws) { const w = r.ws; r.retryAt = Date.now() + 9e6; w.close(); } }); say('OCULTA'); }
      else if (o.detras) { pon('hidden'); await nl._bgConfig(); say('DETRAS'); } // F-266: a segundo plano, pero viva y con sus conexiones
      else if (o.dice) { dicen.forEach((f) => f(o.dice)); say('DICHO'); }
      else if (o.vuelve) { oculta = false; delete nl.tick; nl.relays.forEach((r) => { r.retryAt = 0; }); pon('visible'); say('VUELVE'); }
      else if (o.est) { // la prueba espera el relé, no su castigo de 5 min
        nl.relays.forEach((r) => { if (!oculta && !r.open && !r.ws) { r.retryAt = 0; r.fails = 0; r._sidelined = false; } }); say('EST ' + JSON.stringify({ rs: Array.from(nl.relays.values()).map((r) => [r.open ? 1 : 0, r.ws ? 1 : 0, r.sub || '', r.liveSub === r.sub ? 1 : 0, r.fails || 0, r._sidelined ? 1 : 0, Math.round((r.retryAt || 0) - Date.now())]), oye: !!nl._oidoP, vivos: Array.from(nl.relays.values()).filter((r) => r.open && r.ws && r.sub && r.liveSub === r.sub).length, got, marca: nl.state.seenBy, last: nl.state.lastSeen, va: esperan.size + (nl._drena ? 1 : 0) + (nl._vuelta ? 1 : 0) })); }
    })().catch((e) => say('ERROR ' + (e && e.stack)));
  });
}

if (mode === 'multi') {
  const require = createRequire(import.meta.url);
  const { NostrRelay } = require(path.join(here, '../sim/nostr_relay.js'));
  const WS = createRequire(path.join(here, '../sim/nostr_relay.js'))('ws');
  const n = Number(process.argv[3] || 4);
  const relays = [], ports = [], reqs = [], down = [];
  // Cada REQ que llega (antes de que el relé mire si se identificó)
  const sirve = []; // F-215: sobres (y sus bytes) que cada relé mandó, repetidos incluidos
  const calla = []; // F-215: calla[i] = acepta la conexión y no dice nada; {"muda":i} = las que ya están abiertas dejan de recibir, sin cerrarse
  const watch = (i) => relays[i].wss.on('connection', (ws) => { if (calla[i] && ws.tag.indexOf('pub') < 0) ws.mute = true; const manda = ws.send.bind(ws), c = sirve[i] || (sirve[i] = { ev: 0, by: 0 }); ws.send = (d, ...a) => { if (String(d).startsWith('["EVENT","at')) c.at = (c.at || 0) + 1; else if (String(d).startsWith('["EVENT"')) { c.ev++; c.by += String(d).length; } return manda(d, ...a); }; ws.on('message', (d) => { try { if (JSON.parse(String(d))[0] === 'REQ') reqs[i]++; } catch (e) {} }); });
  for (let i = 0; i < n; i++) {
    const r = new NostrRelay({ authRequired: process.argv[4] !== 'libre', latencyMs: 5, honraLimit: true }) /* libre (F-226): no pide identificarse */;
    const u = await r.start();
    relays.push(r); ports.push(Number(new URL(u).port)); reqs.push(0); down.push(false); watch(i);
  }
  const urls = relays.map((r) => r.url);
  say('URLS ' + JSON.stringify(urls));
  const publishOn = (ev, i) => new Promise((resolve) => {
    const ws = new WS(urls[i] + '/pub'); // (el relé que calla sí guarda lo que le publican)
    const done = (ok) => { try { ws.close(); } catch (e) {} resolve(ok); };
    ws.on('open', () => ws.send(JSON.stringify(['EVENT', ev])));
    ws.on('message', (d) => { const m = JSON.parse(String(d)); if (m[0] === 'OK') done(!!m[2]); });
    ws.on('error', () => done(false));
  });
  const rl = readline.createInterface({ input: process.stdin });
  let chain = Promise.resolve();
  const q = (fn) => { chain = chain.then(fn).catch((e) => say('ERROR ' + (e && e.message))); };
  rl.on('line', (line) => {
    const t = line.trim();
    if (!t) return;
    if (t === 'PK') { q(async () => { const { pk } = await realNet(); say('PK ' + pk); }); return; }
    if (t === 'STATS') {
      q(async () => say('STATS ' + JSON.stringify(relays.map((r, i) => {
        let subs = 0; if (!down[i]) r.wss.clients.forEach((c) => { subs += c.subs ? c.subs.size : 0; });
        return { reqs: reqs[i], subs, open: down[i] ? 0 : r.wss.clients.size, conns: r.stats.conns, auths: r.stats.auths, tries: r.stats.authTries || 0, ev: (sirve[i] || {}).ev || 0, by: (sirve[i] || {}).by || 0, at: (sirve[i] || {}).at || 0 };
      }))));
      return;
    }
    // Fase 1 (28-11): lo que cada relé aceptó (ok) y rechazó (no) de lo que le publicaron, y hacer que uno diga «no» (refuse: texto o null)
    if (t === 'PUBS') { q(async () => say('PUBS ' + JSON.stringify(relays.map((r) => ({ ok: r.stats.published, no: r.stats.rejected.length }))))); return; }
    const o = JSON.parse(t);
    if (o.refuse !== undefined) { q(async () => { const msg = o.msg || null; relays[o.refuse].opts.refuse = msg ? () => msg : undefined; say('REFUSE ' + o.refuse); }); return; }
    // F-33: ese relé dice «too many auth attempts» a cada identificación durante ms
    if (o.authlim !== undefined) { q(async () => { relays[o.authlim].castigaAuth(o.ms); say('AUTHLIM ' + o.authlim); }); return; }
    if (o.muda !== undefined) { q(async () => { relays[o.muda].muteAll(); say('MUDA ' + o.muda); }); return; }
    if (o.calla !== undefined) { q(async () => { calla[o.calla] = o.si; say('CALLA ' + o.calla); }); return; }
    if (o.down !== undefined) { q(async () => { const i = o.down; down[i] = true; await relays[i].stop(); say('DOWN ' + i); }); return; }
    if (o.up !== undefined) { q(async () => { const i = o.up; await relays[i].start(ports[i]); watch(i); down[i] = false; say('UP ' + i); }); return; }
    if (o.send) {
      q(async () => {
        const s = o.send;
        globalThis.window = globalThis.window || { crypto: globalThis.crypto };
        globalThis.window.NEXO_NET_RELAYS = urls;
        const nl = await realApp(s.from, [{ nx: s.to, name: s.name || '', pk: s.toPk }]);
        let ev = null;
        nl._publishOwn = (e) => { ev = e; return Promise.resolve(true); };
        const realNow = Date.now;
        if (s.ago) Date.now = () => realNow() - s.ago * 1000;
        if (s.hoy) { const d = new Date(realNow()).toISOString().slice(0, 10), t = nl._tag; nl._tag = function(par, a) { return t.call(this, par, a, d); }; } // F-215: las fechas hacen de reloj dentro de hoy, sea la hora que sea
        if (s.hola) nl._helloFields = (b) => { b.x = s.hola; }; // F-215: un saludo (lo que trae, en x)
        try { await nl.send(s.to, s.p, s.hola ? { hello: true } : undefined); } finally { Date.now = realNow; }
        const on = [];
        for (const i of (s.only || urls.map((u, k) => k))) if (!down[i] && await publishOn(ev, i)) on.push(i);
        say('EVID ' + ev.id);
        say('PUBLISHED ' + JSON.stringify(on));
      });
      return;
    }
    if (o.acks) {
      q(async () => {
        const a = o.acks, got = [];
        const { e2e } = await realNet();
        const nl = await realApp(a.me, [{ nx: a.peer, pk: a.peerPk }], (nx, p) => got.push({ nx, p }));
        await nl._refreshTags();
        const all = new Map(); // id → { ev, on: [relés que lo tienen] }
        relays.forEach((r, i) => r.events.forEach((ev) => { const x = all.get(ev.id) || { ev, on: [] }; x.on.push(i); all.set(ev.id, x); }));
        const out = [];
        for (const x of all.values()) {
          const before = got.length;
          await nl._onEvent(JSON.parse(JSON.stringify(x.ev)));
          for (const g of got.slice(before)) {
            let k = null; try { k = JSON.parse(g.p); } catch (e) { continue; }
            if (!k || k.type !== 'ack') continue;
            const exp = await e2e.e2eAckTag(a.peerPk, 'ack|' + k.msgId + '|' + _nidLower(k.from) + '|' + a.me);
            out.push({ msgId: k.msgId, from: k.from, ok: !!(k.a && exp && k.a === exp), on: x.on });
          }
        }
        say('ACKS ' + JSON.stringify(out));
      });
    }
  });
}
// 07-12 (NetBgGrpTest): node netbg_helper.mjs grp → relé local SIN identificación (URL); por la entrada estándar
//  {"cfg":{"me":nx,"relays":[url],"contacts":[{nx,name,pk}],"groups":[{gid,from,k}]}} → CFG <lo que manda la app REAL a netBgConfig>
//  (NetLink._bgConfig con un `groups` que da esas llaves de remitente, como group_sobre.sobreListenKeys; gt = etiquetas públicas);
//  {"grp":{"gid":…,"k":b64}} → un sobre de grupo con la etiqueta REAL de hoy (NetLink._grpTag) publicado → PUBLISHED <id>.
if (mode === 'grp') {
  const require = createRequire(import.meta.url);
  const { NostrRelay } = require(path.join(here, '../sim/nostr_relay.js'));
  const relay = new NostrRelay({ authRequired: false, latencyMs: 5 });
  const url = await relay.start();
  say('URL ' + url);
  const WS = createRequire(path.join(here, '../sim/nostr_relay.js'))('ws');
  const rl = readline.createInterface({ input: process.stdin });
  let chain = Promise.resolve();
  rl.on('line', (line) => {
    if (!line.trim()) return;
    chain = chain.then(async () => {
      const o = JSON.parse(line);
      if (o.cfg) {
        const c = o.cfg;
        let got = null;
        const { pk } = await realNet();
        (c.contacts || []).forEach((x) => { if (x.pk === 'SELF') x.pk = pk; }); // una clave P-256 válida para la pareja
        globalThis.window.NEXO_NET_RELAYS = c.relays;
        globalThis.window.Capacitor = { Plugins: { NexoBLE: { netBgConfig: async (x) => { got = x; return {}; }, saveToFile: async () => ({}) } } };
        const nl = await realApp(c.me, c.contacts);
        nl.ble.groups = { sobreListenKeys: () => (c.groups || []).map((g) => ({ gid: g.gid, from: g.from, k: g.k, o: [0, -1] })) };
        await nl._bgConfig();
        say('CFG ' + JSON.stringify(got));
      } else if (o.grp) {
        const { NetLink } = await realNet();
        const nl = new NetLink({ localNexoId: 'nxaaaaaaaa' });
        const t = nl._grpTag(o.grp.gid, day(0), o.grp.k);
        const b64 = Buffer.from(crypto.getRandomValues(new Uint8Array(60))).toString('base64');
        let ev;
        if (o.grp.old) ev = event(schnorr.utils.randomSecretKey(), 1059, [['p', t.pub]], b64, Math.floor(Date.now() / 1000)); // build anterior / falso: clave al azar
        else { // SEG-5: el evento lo arma la publishGroup REAL (se captura en publishEach)
          nl.relays = new Map([[url, { open: true, ws: {} }]]); nl.peerReads = () => [url]; nl._repTo = () => false;
          nl.publishEach = (e) => { ev = e; return Promise.resolve([url]); };
          await nl.publishGroup(o.grp.gid, b64, ['nxbbbbbbbb'], o.grp.k);
          if (!ev) throw new Error('publishGroup no armó el evento');
        }
        await new Promise((resolve) => {
          const ws = new WS(url);
          ws.on('open', () => ws.send(JSON.stringify(['EVENT', ev])));
          ws.on('message', (d) => { const m = JSON.parse(String(d)); if (m[0] === 'OK') { say('PUBLISHED ' + ev.id); try { ws.close(); } catch (e) {} resolve(); } });
          ws.on('error', () => resolve());
        });
      }
    }).catch((e) => say('ERROR ' + (e && e.message)));
  });
}
