// Simulador de NexoBlePlugin.kt (plugins/nexo-ble) para pruebas virtuales con dos "teléfonos".
// Replica la semántica del Kotlin: campos que lee cada método, chunking por MTU,
// reensamblado de JSON en processReceivedChunk y orden/forma de los eventos.
'use strict';
require('./solo_ci'); // dueño 14-12: fuera del CI solo vía zona.js
const { TrozosBt, TrozosDormida, parece, conDatos, enteroDe } = require('./trozos_bt');

const norm = (mac) => String(mac || '').replace(/[:\-.]/g, '').toLowerCase();
const classify = (id) => {
  const t = String(id || '').trim();
  if (!t) return 'empty';
  if (t.length === 10 && /^nx/i.test(t) && /^[a-z0-9]+$/i.test(t.substring(2))) return 'nxid';
  const c = norm(t);
  if (c.length === 12 && /^[0-9a-f]+$/.test(c)) return 'mac';
  return 'invalid';
};

// Ronda 2753: trozos binarios (BinFrame.kt): 0x01 | largo cabecera (2) | largo datos (4) | cabecera | datos
const BIN = {
  encode(header, data) {
    const h = Buffer.from(header, 'utf8');
    const out = Buffer.alloc(7 + h.length + data.length);
    out[0] = 1; out.writeUInt16BE(h.length, 1); out.writeUInt32BE(data.length, 3);
    h.copy(out, 7); data.copy(out, 7 + h.length);
    return out;
  },
  split(frame, size) { const n = Math.max(size, 7), out = []; for (let i = 0; i < frame.length; i += n) out.push(frame.subarray(i, i + n)); return out; },
};
// Como BinAssembler (Kotlin): junta las escrituras por teléfono; lo que no es binario sale como texto
class BinAssembler {
  constructor(timeoutMs = 4000) { this.timeoutMs = timeoutMs; this.states = new Map(); }
  reset(key) { this.states.delete(key); }
  feed(key, bytes, now) {
    const frames = []; let dropped = 0;
    let st = this.states.get(key);
    if (st && now - st.last > this.timeoutMs) { this.states.delete(key); st = null; dropped++; }
    // Se perdió el final de un trozo: lo que llega empieza otro trozo o un mensaje de texto
    const has = (at, p) => bytes.length >= at + p.length && bytes.toString('latin1', at, at + p.length) === p;
    if (st && ((bytes[0] === 1 && has(7, '{"v":')) || has(0, '{"v":') || has(0, '{"type":'))) { this.states.delete(key); st = null; dropped++; }
    let b = bytes;
    while (b.length) {
      if (!st) {
        if (b[0] !== 1) return { frames, text: b, dropped };
        if (b.length < 7) { dropped++; break; }
        const h = b.readUInt16BE(1), d = b.readUInt32BE(3);
        if (h <= 0 || h > 4096 || d > 65536) { dropped++; break; }
        st = { hLen: h, total: 7 + h + d, buf: Buffer.alloc(7 + h + d), got: 0, last: now };
        this.states.set(key, st);
      }
      const take = Math.min(st.total - st.got, b.length);
      b.copy(st.buf, st.got, 0, take); st.got += take; st.last = now; b = b.subarray(take);
      if (st.got === st.total) {
        this.states.delete(key);
        frames.push({ header: st.buf.toString('utf8', 7, 7 + st.hLen), data: st.buf.subarray(7 + st.hLen) });
        st = null;
      }
    }
    return { frames, text: null, dropped };
  }
}

// ID rotativo (RidToken.kt / ble_rid.js, ronda 2755): lo que el teléfono anuncia ahora mismo
const nodeCrypto = require('crypto');
const { LinkFsm, CONF: LINK_CONF } = require('./link_fsm.js');
const LinkLp = require('./link_lp.js');
const { LinkCore } = require('./link_core.js');
// El Kotlin de ANTES del paso 3 de la fase 2 de Bluetooth (opts.kotlinPaso2 o NEXO_SIM_KPASO2=1, para las contrapruebas con la build
// anterior): la máquina solo SABE y vigila (paso 2); conectar, cortar y reconectar lo hacía la app (connectToDevice / disconnectDevice)
// y el nativo reabría solo los enlaces de cliente caídos (startAutoReconnect). Misma forma que LinkCore, sin reconector.
class CoreViejo {
  constructor(fsm) { this.fsm = fsm; this.dial = null; }
  _f(acts) { return (acts || []).filter((a) => a.t !== 'note'); }
  seen(...a) { return this._f(this.fsm.seen(...a)); }
  sync(...a) { return this._f(this.fsm.sync(...a)); }
  identified(...a) { return this._f(this.fsm.identified(...a)); }
  services(...a) { return this._f(this.fsm.services(...a)); }
  heard(...a) { this.fsm.heard(...a); return []; }
  lpIn(...a) { return this._f(this.fsm.lpIn(...a)); }
  lpTarget(...a) { return this.fsm.lpTarget(...a); }
  lpAck(...a) { return this._f(this.fsm.lpAck(...a)); }
  keys(now) { return this._f(this.fsm.keys(now)); }
  tick(now) { return this._f(this.fsm.tick(now)); }
  clock(now) { return this._f(this.fsm.clock(now)); }
  btOff(now) { return this._f(this.fsm.btOff(now)); }
  btOn(now) { return this._f(this.fsm.btOn(now)); }
  setMy(nx) { return this._f(this.fsm.setMy(nx)); }
  setWants() { return []; }
  drop() { return []; }
  nextWake() { return this.fsm.nextWake(); }
  snap(nx, now) { return this.fsm.snap(nx, now); }
  snapshot(now) { return this.fsm.snapshot(now); }
  contactOf(mac) { return this.fsm.contactOf(mac); }
}
// El Kotlin de ANTES del paso 2 de la fase 2 de Bluetooth (opts.kotlinPaso1 o NEXO_SIM_KPASO1=1, para las contrapruebas con la build
// anterior): «listo» con la puesta en marcha, sin prueba de vida ni cortes del nativo, y el pong nativo del ping de la app solo con la app detrás.
class LinkFsmPaso1 extends LinkFsm {
  _advance(now) { super._advance(now); for (const l of this.links.values()) if (this._setUp(l) && !l.ok) { l.ok = true; l.okAt = l.setupAt || now; } this.out = []; for (const p of this.peers.values()) p.lpId = ''; }
  tick(now) { return []; }
  nextWake() { return 0; }
}
// Contraprueba de S23 (opts.sinRelojQueSalta): la máquina SIN la regla del reloj que salta (un plazo vencido tarde cuenta como fallo)
class LinkFsmSinReloj extends LinkFsm { tick(now) { const j = LINK_CONF.T_JUMP_MS; LINK_CONF.T_JUMP_MS = 1e15; try { return super.tick(now); } finally { LINK_CONF.T_JUMP_MS = j; } } }
function ridToken(keyHex, epoch) {
  const h = nodeCrypto.createHmac('sha256', Buffer.from(keyHex, 'hex')).update('nexo-rid|' + epoch).digest();
  const B32 = 'abcdefghijklmnopqrstuvwxyz234567';
  let out = 'R', acc = 0, bits = 0, i = 0;
  while (out.length < 10) { acc = (acc << 8) | h[i++]; bits += 8; while (bits >= 5 && out.length < 10) { bits -= 5; out += B32[(acc >> bits) & 31]; } acc &= (1 << bits) - 1; }
  return out;
}

// Seguridad 07-12 (hueco 3): la marca del Wi-Fi local de ahora (LanBeacon.currentToken: con llave, la de la época; si no, la de la app)
function lanTokenNow(lan) {
  if (!lan || !lan.key) return lan && lan.token;
  return nodeCrypto.createHmac('sha256', Buffer.from(lan.key, 'hex')).update('nexo-lan3|' + Math.floor(Date.now() / 1000 / lan.epochS)).digest('hex').substring(0, 16);
}

// 3012: dirección de LARGO ALCANCE (LE Coded) de un teléfono (otra dirección del mismo teléfono, mismo código anunciado)
function codedAddr(addr) { return 'C0:DE:' + String(addr).split(':').slice(2).join(':'); }

class Radio {
  constructor() { this.phones = []; this.trace = []; this.blocked = new Set(); }
  add(p) { this.phones.push(p); p.radio = this; }
  // Alcance (jump): por defecto todos se ven; block(a, b) los deja fuera de alcance entre sí (cae la
  // conexión que tuvieran, no se ven al escanear, no conectan y lo escrito se pierde)
  _key(a, b) { return [a.name, b.name].sort().join('|'); }
  inRange(a, b) { return !a || !b || !this.blocked.has(this._key(a, b)); }
  block(a, b) {
    this.blocked.add(this._key(a, b));
    [[a, b], [b, a]].forEach(([x, y]) => {
      if (x.clients.has(norm(y.address))) { x.clients.delete(norm(y.address)); x.emit('onDeviceDisconnected', { deviceId: y.address }); }
      if (x.serverConnected.has(norm(y.initAddress))) { x.serverConnected.delete(norm(y.initAddress)); x.serverNotif.delete(norm(y.initAddress)); x.emit('onDeviceDisconnected', { deviceId: y.initAddress }); }
      x.buffers.delete(norm(y.address)); x.buffers.delete(norm(y.initAddress)); x.bin.reset(norm(y.address)); x.bin.reset(norm(y.initAddress));
    });
  }
  unblock(a, b) { this.blocked.delete(this._key(a, b)); }
  byNorm(mac) { return this.phones.find((p) => norm(p.address) === norm(mac)); }
  log(...a) { this.trace.push(a.join(' ')); }
}

class NativePhone {
  // opts.readsContentFallback: true si el Kotlin incluye `?: call.getString("content")`
  paso() { return this._paso || (this._paso = new (require('./paso_contacto_mock').Paso)()); }
  constructor(name, address, opts = {}) {
    // NEXO_SIM_K3262=1: toda la prueba con el Kotlin de antes de la fase 2 (cortaba los enlaces entrantes al abrir la app), para comparar
    if (process.env.NEXO_SIM_K3262 && opts && opts.kotlin3262 === undefined) opts.kotlin3262 = true;
    if (process.env.NEXO_SIM_KPASO1 && opts && opts.kotlinPaso1 === undefined) opts.kotlinPaso1 = true;
    if (process.env.NEXO_SIM_KPASO2 && opts && opts.kotlinPaso2 === undefined) opts.kotlinPaso2 = true;
    // El Kotlin de ANTES del paso 5 (opts.kotlinPaso3 o NEXO_SIM_KPASO3=1, para contrapruebas): con la app cerrada no corría la máquina del
    // enlace (llamaba la bandeja) y al abrir la app se cerraban los enlaces de cliente
    if (process.env.NEXO_SIM_KPASO3 && opts && opts.kotlinPaso3 === undefined) opts.kotlinPaso3 = true;
    this.kViejo = !!(opts.kotlinPaso1 || opts.kotlinPaso2); // el Kotlin de antes del paso 3: la app conecta y corta, el nativo reconecta solo
    this.name = name;
    this.address = address; // dirección de anuncio: la que se ve al escanear y a la que se conectan
    // Dirección con la que ESTE teléfono aparece cuando se conecta como cliente a otro. En Android real
    // suele ser distinta de la de anuncio (direcciones aleatorias por conjunto de anuncio).
    this.initAddress = opts.asymmetric ? address.replace(/..$/, (b) => ((parseInt(b, 16) ^ 0x80).toString(16).toUpperCase().padStart(2, '0'))) : address;
    this.opts = opts;
    this.listeners = new Map();
    this.files = new Map();
    this.notifications = new Map(); // chatId -> { name, ids, base, text } (notificaciones de mensajes)
    this.notifLog = [];
    this.advertisingId = null;
    this.serviceRunning = false;
    this.clients = new Map(); // macNorm -> { state, peer }
    this.serverConnected = new Map(); // macNorm -> peer
    this.serverNotif = new Map(); // macNorm -> bool
    this.mtu = new Map(); // macNorm -> mtu
    // Fase 2 de Bluetooth, paso 1 (Kotlin LinkHost + PluginLinks.kt): el estado del Bluetooth por contacto, con el gemelo de LinkFsm
    // Paso 2: la máquina además decide (preguntar `lp`, cortar) y aquí se ejecuta como en PluginLinks.kt (_linkOut)
    // Paso 3: la máquina con su RECONECTOR (LinkCore = LinkFsm + LinkDial): además de saber y vigilar, decide a quién se llama y a quién
    // se corta; aquí se ejecuta como en PluginLinks.kt (_linkConnect, _linkCut). `linkFsm` conserva el nombre: es la máquina entera.
    if (this.kViejo) this.linkFsm = new CoreViejo(opts.kotlinPaso1 ? new LinkFsmPaso1('', 0) : new (opts.sinRelojQueSalta ? LinkFsmSinReloj : LinkFsm)('', Math.floor(Math.random() * 4294967296)));
    else { this.linkFsm = new LinkCore('', Math.floor(Math.random() * 4294967296), opts.linkAzar || Math.random); if (opts.sinRelojQueSalta) this.linkFsm.fsm = new LinkFsmSinReloj('', Math.floor(Math.random() * 4294967296)); }
    this.linkLog = []; // lo que la máquina mandó hacer: { t, what: 'lp' | 'cut' | 'connect', mac, nx, why }
    this._linkDialNx = new Map(); // Kotlin linkDialNx: a quién llamó la máquina por cada dirección
    this.srvMtu = new Map(); // macNorm -> MTU que negoció el otro por su enlace hacia nosotros (Kotlin GattServerHost.mtu)
    this.buffers = new Map(); // macNorm -> string (processReceivedChunk)
    this.bin = new BinAssembler(); // trozos binarios (processReceivedBytes)
    this.pendingQueue = new Map(); // macNorm -> [msg] (Kotlin pendingMessageQueue)
    this.scanned = new Set(); // macNorm vistos en el escaneo EN CURSO (Kotlin scannedDevices: se vacía al empezar y al parar)
    this.reconnTimers = new Map(); this.reconnAttempts = new Map(); // Kotlin reconnectTimers / reconnectAttempts
    this.sent = []; // registro de lo que salió por el aire
    this.calls = []; // registro de llamadas JS -> nativo
    this.stats = { saves: 0, saveBytes: 0, maxSave: 0 }; // coste de persistencia (cruza el bridge)
  }

  // Kotlin linkSyncSoon/linkSyncNow: tras cualquier aviso de enlace se pasan las tablas enteras a la máquina y ella saca la diferencia;
  // la app recibe onContactLink por cada contacto que cambia (40 ms de margen, una sola vez aunque lo pidan varios seguidos)
  // Paso 5: con la app cerrada la máquina del enlace SIGUE (Kotlin: solo calla la instancia retirada). Antes (kotlinPaso3) no corría.
  _noMach() { return !!this.closedMode && !!(this.opts.kotlinPaso3 || this.opts.kotlinPaso2 || this.opts.kotlinPaso1); }
  _linkSyncSoon() { clearTimeout(this._linkT); this._linkT = setTimeout(() => this._linkSyncNow(), 40); }
  _linkSyncNow() {
    clearTimeout(this._linkT);
    // Kotlin linkSyncNow: con la app cerrada esta instancia no lleva la cuenta (paso 5). Con el proceso congelado no corre nada.
    if (this._noMach()) return;
    if (this.procFrozen) { this._linkSyncLate = true; return; }
    const cl = [], sv = [], now = Date.now();
    this.clients.forEach((c, mac) => cl.push({ mac, connected: c.state === 'connected', subscribed: !!c.notif, mtu: c.mtu || 0, coded: !!c.coded, nx: (this._outDialNx && this._outDialNx.get(mac)) || this._linkDialNx.get(mac) || '' }));
    for (const m of [...this._linkDialNx.keys()]) if (!this.clients.has(m)) this._linkDialNx.delete(m);
    this.serverConnected.forEach((p, mac) => sv.push({ mac, connected: true, subscribed: !!this.serverNotif.get(mac), mtu: this.srvMtu.get(mac) || 0 }));
    this._linkOut(this.linkFsm.sync(cl, sv, now), now);
  }
  _linkJson(s) { return Object.assign({}, s, { link: s.link || '', role: s.role || '', mac: s.mac || '' }); }
  // Kotlin LinkHost.out + PluginLinks.kt (linkAct, linkArm): el aviso a la app, lo que la máquina manda hacer y su despertador
  _linkOut(acts, now) {
    for (const a of acts) {
      if (a.t === 'emit') this.emit('onContactLink', this._linkJson(this.linkFsm.snap(a.nx, now)));
      else if (this._noMach()) continue;
      else if (a.t === 'lp') setTimeout(() => this._linkSendLp(a), 0);  // mainHandler.post
      else if (a.t === 'cut') setTimeout(() => this._linkCut(a), 0);
      else if (a.t === 'connect') setTimeout(() => this._linkConnect(a), 0);
    }
    this._linkArm(now);
  }
  _linkArm(now) {
    clearTimeout(this._linkTickT); this._linkTickT = null;
    const w = this.linkFsm.nextWake();
    if (w > 0 && !this._noMach()) this._linkTickT = setTimeout(() => this._linkTick(), Math.max(0, w - now));
  }
  // El despertador (Handler del hilo principal): no corre con el proceso congelado ni con el teléfono dormido; al volver, suena tarde
  _linkTick() {
    if (this._noMach()) return;
    if (this.procFrozen || this.cpuAsleep) { this._linkTickLate = true; return; }
    this._linkTickLate = false;
    const now = Date.now();
    this._linkOut(this.linkFsm.tick(now), now);
  }
  // diag. 3232 (Kotlin linkSign): la clave de contacto o, si no la hay, la de un agregado de cerca en curso (setAddKeys; solo para la prueba de vida)
  _linkSign(nx, fields, ask) { const k = (this.ackKeys && this.ackKeys.get(nx)) || (!ask && this.addKeys && this.addKeys.get(nx)); return k ? nodeCrypto.createHmac('sha256', k).update('nexo-ack|' + fields).digest().subarray(0, 12).toString('base64') : null; }
  // Kotlin linkSendLp: la pregunta sale por la cola de siempre, delante de todo (WritePacing.urgentIndex)
  _linkSendLp(a) {
    if (this._noMach() || this.procFrozen) return;
    if (!this.clients.has(a.mac) && !this.serverConnected.has(a.mac)) return;
    this.stats.lpOut = (this.stats.lpOut || 0) + 1;
    this.linkLog.push({ t: Date.now(), what: 'lp', mac: a.mac, nx: a.nx });
    // diag. 3232 (Kotlin linkSignAsk): mis preguntas, solo con la clave de CONTACTO; la del agregado en curso solo sirve para contestar
    const j = LinkLp.build(a.id, this.advertisingId || '', a.nx, this._linkAwake(), (nx, f) => this._linkSign(nx, f, true));
    // diag. 3232 (Kotlin LinkHost.lpJson): las que salen a un contacto SIN firma se recuerdan; su respuesta se juzga sin clave
    if (a.nx && j.indexOf('"t":') < 0) { this._lpUnsigned = this._lpUnsigned || new Set(); this._lpUnsigned.add(a.id); if (this._lpUnsigned.size > 64) this._lpUnsigned.delete(this._lpUnsigned.values().next().value); }
    this._sendChunkedOrSingle(a.mac, j, true);
  }
  // Kotlin linkAwake: `aw` = la app a la vista y su JS latiendo (linkBeat) hace menos de T_AWAKE
  _linkAwake() { return !this.closedMode && this.appActive !== false && !this.jsFrozen && Date.now() - (this.jsBeatAt || 0) < LINK_CONF.T_AWAKE_MS; }
  // Kotlin cutBothRoles (PluginGatt.kt): se cortan LOS DOS papeles de esa dirección; el aviso de caída del cliente lleva el motivo y
  // la reconexión es la del nativo de siempre (startAutoReconnect) hasta el paso 3
  _linkCut(a) {
    if (this._noMach()) return;
    const mac = a.mac;
    this.stats.linkCuts = (this.stats.linkCuts || 0) + 1;
    this.linkLog.push({ t: Date.now(), what: 'cut', mac, why: a.why });
    if (process.env.NEXO_SIM_LINKLOG) process.stderr.write('[LINK ' + this.name + '] ' + new Date().toISOString().slice(14, 23) + ' cut ' + mac + ' ' + a.why + ' ' + JSON.stringify(this.linkFsm.dial ? this.linkFsm.dial.mem.snapshot(Date.now()).map((m) => m.nx.slice(-4) + ':n' + m.n + ':' + m.why + ':' + Math.round((m.nextAt - Date.now()) / 1000) + 's' + (m.frozen ? ':CONGELADO' : '')) : []) + '\n');
    this.stats.linkCutWhy = this.stats.linkCutWhy || {}; this.stats.linkCutWhy[a.why] = (this.stats.linkCutWhy[a.why] || 0) + 1;
    const sp = this.serverConnected.get(mac);
    if (sp) setTimeout(() => {
      if (this.serverConnected.get(mac) !== sp) return;
      this.serverConnected.delete(mac); this.serverNotif.delete(mac); this.srvMtu.delete(mac); this.buffers.delete(mac); this.bin.reset(mac);
      this.linkLog.push({ t: Date.now(), what: 'papel_fuera', papel: 'servidor', mac, why: a.why }); // el HECHO, para las pruebas (F-LPVIDA)
      this.emit('onDeviceDisconnected', { deviceId: sp.initAddress }); // gattServerCallback STATE_DISCONNECTED
      const pc = norm(this.address);
      if (sp.clients.has(pc)) { sp.clients.delete(pc); sp.buffers.delete(pc); sp.bin.reset(pc); sp._clientAutoReconnect(pc, this); sp.emit('onDeviceDisconnected', { deviceId: this.address }); }
    }, 50);
    const cl = this.clients.get(mac);
    if (!cl) return;
    if (cl.state !== 'connected') { // un intento en el aire: se suelta (gatt.disconnect + close) y se avisa como una caída
      this.clients.delete(mac); this.pendingQueue.delete(mac);
      this.emit('onDeviceDisconnected', { deviceId: (cl.peer && cl.peer.address) || cl.addr || mac, reason: a.why });
      return;
    }
    this.clients.delete(mac); this.buffers.delete(mac); this.bin.reset(mac); this.pendingQueue.delete(mac);
    this.linkLog.push({ t: Date.now(), what: 'papel_fuera', papel: 'cliente', mac, why: a.why });
    const me = norm(this.initAddress);
    if (cl.peer.serverConnected.get(me) === this) { cl.peer.serverConnected.delete(me); cl.peer.serverNotif.delete(me); cl.peer.srvMtu.delete(me); cl.peer.emit('onDeviceDisconnected', { deviceId: this.initAddress }); }
    this.emit('onDeviceDisconnected', { deviceId: cl.peer.address, reason: a.why });
    this._clientAutoReconnect(mac, cl.peer);
  }
  // Kotlin linkConnect (PluginLinks.kt, paso 3): la máquina manda abrir un enlace de cliente. Es la ÚNICA llamada a conectar con la app
  // abierta. Sin plazos ni reintentos aquí: los lleva la máquina (T_CONNECT, T_SETUP y la memoria de fallos).
  _linkConnect(a) {
    if (this._noMach() || this.procFrozen || this.btOff || this.offline) return;
    const mac = a.mac;
    if (this.clients.has(mac)) return;
    this.stats.linkDials = (this.stats.linkDials || 0) + 1;
    this.linkLog.push({ t: Date.now(), what: 'connect', mac, nx: a.nx });
    if (process.env.NEXO_SIM_LINKLOG) process.stderr.write('[LINK ' + this.name + '] ' + new Date().toISOString().slice(14, 23) + ' connect ' + mac + ' ' + a.nx + '\n');
    const nx = /^nx[0-9a-z]{8}$/.test(a.nx) ? a.nx : '';
    if (nx) {
      this._linkDialNx.set(mac, nx);
      // con la app oculta y algo suyo en la bandeja nativa: al quedar listo, lo pendiente sale ya por él (Kotlin outboxDialed)
      if ((this.appActive === false || this.jsFrozen || this.closedMode) && this._outboxWanting().has(nx)) { (this._outDialNx = this._outDialNx || new Map()).set(mac, nx); this.stats.outboxDials = (this.stats.outboxDials || 0) + 1; } // (la llamada es de la máquina, pedida por la bandeja)
    } else this._linkDialNx.delete(mac);
    this._dial(mac, null, mac);
    this._linkSyncSoon();
  }
  // Abrir un enlace de cliente con esa dirección (lo que hace Android con connectGatt). `call` = la llamada de la app que espera
  // respuesta (solo el Kotlin de antes del paso 3); sin ella, lo que pase se sabe por los avisos y las tablas.
  _dial(mac, call, raw) {
    const self = this, c = call;
    const viejo = !!c;
    const peer = self.radio.byNorm(mac);
    // 3012: conexión a la copia de LARGO ALCANCE de un teléfono cercano: falla (133) tras varios segundos y, mientras, Android
    // no atiende las demás conexiones (cola en serie) — diagnóstico S24 10:14 y registro de Marcos 13:45
    const codedOf = !peer && self.radio.phones.find((x) => x.opts.codedCopy && norm(codedAddr(x.address)) === norm(mac));
    // S14 (diag. 26-11 08:30): opts.codedDead en el otro = la conexión a su copia de largo alcance SÍ se abre (conectado, servicios,
    // suscripción), pero por ella no llega ni vuelve nada: un enlace «listo» que era un zombi
    if (codedOf && codedOf.opts.codedDead) {
      const ghost = { name: codedOf.name + '(coded)', address: raw, initAddress: raw, opts: {}, stats: {}, serverConnected: new Map(), serverNotif: new Map(), srvMtu: new Map(), clients: new Map(), buffers: new Map(), mtu: new Map(), bin: { reset() {} }, emit() {}, _linkSyncSoon() {}, _processReceivedChunk() {}, _clientAutoReconnect() {} };
      const clD = { state: 'connecting', peer: ghost, rxReady: false, coded: true };
      self.clients.set(mac, clD); self.stats.codedDeadLinks = (self.stats.codedDeadLinks || 0) + 1;
      setTimeout(() => {
        if (self.clients.get(mac) !== clD) return;
        clD.state = 'connected'; clD.rxReady = true;
        if (c) c.resolve({ connected: true, alreadyConnected: false, deviceId: raw });
        self.emit('onDeviceConnected', { deviceId: raw, direction: 'outgoing', role: 'client', servicesReady: false });
        self.emit('onServicesReady', { deviceId: raw, servicesReady: true });
        setTimeout(() => { if (self.clients.get(mac) !== clD) return; clD.notif = true; clD.mtu = 23; self.mtu.set(mac, 23); self.emit('onNotificationsEnabled', { deviceId: raw, notificationsEnabled: true }); }, 60);
      }, 80);
      return;
    }
    if (codedOf) {
      const ms = self.opts.codedFailMs || 5000;
      self.stats.codedConnects = (self.stats.codedConnects || 0) + 1;
      self._connBlockedUntil = Math.max(self._connBlockedUntil || 0, Date.now()) + ms;
      if (viejo) { setTimeout(() => { c.resolve({ connected: false, deviceId: raw, error: 'Connection error 133' }); self.emit('onDeviceDisconnected', { deviceId: raw, reason: 'status 133' }); }, ms); return; }
      const clC = { state: 'connecting', peer: null, addr: raw, rxReady: false, coded: true };
      self.clients.set(mac, clC);
      setTimeout(() => { if (self.clients.get(mac) !== clC) return; self.clients.delete(mac); self.emit('onDeviceDisconnected', { deviceId: raw, status: self.opts.codedFailStatus || 133 }); }, ms); // F-17 S4: 147 del diagnóstico real
      return;
    }
    if (peer) { peer.stats.connectsIn = (peer.stats.connectsIn || 0) + 1; } // 3024: cuántas veces intentan conectar con este teléfono
    if (!peer || peer.offline || self.offline || !self.radio.inRange(self, peer) || peer.opts.connectFails) { // 3024: opts.connectFails = se ve al escanear pero nunca conecta (lejísimos)
      if (viejo) { setTimeout(() => { c.resolve({ connected: false, deviceId: raw, error: 'Connection error 133' }); }, 200); return; }
      // Como Android con connectGatt directo a quien no contesta: el intento se queda en el aire (hasta que la máquina lo corta a los
      // T_CONNECT); opts.connectErrMs = el sistema lo da por fallido antes (133)
      const clF = { state: 'connecting', peer: null, addr: raw, rxReady: false };
      self.clients.set(mac, clF); self.stats.deadDials = (self.stats.deadDials || 0) + 1;
      if (self.opts.connectErrMs) setTimeout(() => { if (self.clients.get(mac) !== clF) return; self.clients.delete(mac); self.emit('onDeviceDisconnected', { deviceId: raw, status: 133 }); }, self.opts.connectErrMs);
      // 01-12: opts.dialWaitsRange = como Android de verdad (connectGatt directo, ~30 s): si el otro vuelve a estar al alcance mientras el
      // intento sigue en el aire, la conexión se completa (antes el intento quedaba muerto hasta que la máquina lo cortaba a los 12 s)
      if (self.opts.dialWaitsRange && peer && !peer.opts.connectFails) {
        const iv = setInterval(() => {
          if (self.clients.get(mac) !== clF) { clearInterval(iv); return; }
          if (peer.offline || self.offline || !self.radio.inRange(self, peer)) return;
          clearInterval(iv); self.clients.delete(mac); self.stats.dialsCompletedLate = (self.stats.dialsCompletedLate || 0) + 1;
          self._connectClient(peer, null);
        }, 250);
      }
      return;
    }
    const waitQ = Math.max(0, (self._connBlockedUntil || 0) - Date.now());
    if (waitQ > 0) { self.stats.queuedConnects = (self.stats.queuedConnects || 0) + 1; if (!viejo) self.clients.set(mac, { state: 'connecting', peer, rxReady: false, queued: true }); setTimeout(() => { if (!viejo && !(self.clients.get(mac) || {}).queued) return; self._connectClient(peer, c); }, waitQ); return; }
    self._connectClient(peer, c);
  }
  // Kotlin linkLpRx (PluginRx.kt → PluginLinks.kt): la prueba de vida la atiende SIEMPRE el nativo (app a la vista, oculta o cerrada)
  _linkLpRx(mac, source, json) {
    const me = this.advertisingId || '', keysLoaded = !!(this.ackKeys && this.ackKeys.size), sign = (nx, f) => this._linkSign(nx, f);
    const p = LinkLp.read(json); if (!p) return;
    let reply = null;
    if (this._noMach()) { if (!p.ack) reply = LinkLp.answer(p, me, false, keysLoaded, sign); }
    else if (p.ack) {
      const now = Date.now(), to = this.linkFsm.lpTarget(mac, p.id);
      if (to == null) return;
      const signed = !(this._lpUnsigned && this._lpUnsigned.delete(p.id));
      const chk = (!me && to) ? 'SIN_CLAVE' : LinkLp.check(p, me, to, sign, signed); // Kotlin LinkHost.lpRx: sin saber aún quién soy, solo prueba que vive
      this.stats.lpAcks = (this.stats.lpAcks || 0) + 1;
      this._linkOut(this.linkFsm.lpAck(mac, p.id, chk === 'OK' ? 'ok' : chk === 'SIN_CLAVE' ? 'sinclave' : 'mala', p.aw === 1 && chk !== 'MALA', now), now);
      return;
    } else {
      const now = Date.now();
      if (LinkLp.proofOf(p, me, sign) === 'FIRMADO') this._linkOut(this.linkFsm.lpIn(source === 'gatt_server' ? 's' : 'c', mac, p.fr, p.aw === 1, now), now);
      reply = LinkLp.answer(p, me, this._linkAwake(), keysLoaded, sign);
    }
    if (reply) { const u = this._hablaDe(mac); if (!u.debe) u.debe = Date.now(); } // Kotlin EnlaceHabla.pregunta
    if (reply) { this.stats.lpAnswers = (this.stats.lpAnswers || 0) + 1; this._sendChunkedOrSingle(mac, reply, true); }
  }

  // Kotlin EnlaceHabla.kt (F-259): por enlace, cuándo se oyó, cuándo salió lo último y desde cuándo se debe una respuesta
  _hablaDe(mac) { const m = this._habla || (this._habla = new Map()); if (!m.has(mac)) m.set(mac, { oido: 0, salio: 0, debe: 0 }); return m.get(mac); }
  _hablaCae(mac) {
    const u = this._habla && this._habla.get(mac), o = {}; if (!u) return o;
    this._habla.delete(mac); [['oidoS', u.oido], ['salioS', u.salio], ['debeS', u.debe]].forEach(([k, t]) => { if (t) o[k] = Math.floor((Date.now() - t) / 1000); });
    return o;
  }

  emit(event, data) {
    if (NativePhone.LINK_EVENTS.has(event)) this._linkSyncSoon();
    // Ronda 2772 (Kotlin rxWake): llega un mensaje con la app en segundo plano: el nativo mantiene el teléfono despierto
    // 15 s para que la app lo descifre, lo confirme y avise (opts.noRxWake: el Kotlin de antes, sin esto)
    if (NativePhone.RX_EVENTS.has(event) && this.appActive === false && !this.opts.noRxWake) this._rxWake();
    // Algunos teléfonos (el Vivo del dueño) congelan la app en segundo plano: lo que llega espera a que vuelva
    // 28-11 (Kotlin NexoBlePlugin.notifyListeners): el corte de un enlace lleva la hora real (evAt): llega tarde si el JS está parado
    if (event === 'onDeviceDisconnected' && data && data.evAt == null && !this.opts.noEvAt) data = Object.assign({}, data, { evAt: Date.now() }, this._hablaCae(norm(data.deviceId))); // F-259: y lo de EnlaceHabla.kt
    if (this.jsFrozen) { (this.frozenQ = this.frozenQ || []).push([event, data]); return; }
    const cbs = this.listeners.get(event) || [];
    // Capacitor (Plugin.notifyListeners): sin listener JS el evento se DESCARTA, salvo que el nativo lo
    // emita con retainUntilConsumed=true (opts.retain = lista de eventos que el Kotlin retiene).
    if (!cbs.length) {
      this.stats.droppedEvents = (this.stats.droppedEvents || 0) + (this.opts.retain && this.opts.retain.includes(event) ? 0 : 1);
      if (this.opts.retain && this.opts.retain.includes(event)) {
        if (!this.retained) this.retained = new Map();
        if (!this.retained.has(event)) this.retained.set(event, []);
        this.retained.get(event).push(data);
      } else if (event === 'onPayloadReceived') this.radio.log(this.name, 'EVENTO PERDIDO sin listener', event, String(data.content).substring(0, 60));
      return;
    }
    // Capacitor entrega eventos de forma asíncrona por el bridge
    const deliver = () => cbs.forEach((cb) => { try { cb(JSON.parse(JSON.stringify(data))); } catch (e) { this.radio.log(this.name, 'listener error', event, e.message); } });
    // opts.bridgeMs: en el teléfono cada evento es un evaluateJavascript en el hilo de la interfaz, uno detrás de
    // otro; cada uno cuesta (ms). Sin esto, entrega inmediata.
    if (!this.opts.bridgeMs) { setTimeout(deliver, 0); return; }
    this.stats.bridgeEvents = (this.stats.bridgeEvents || 0) + 1;
    const tq = Date.now();
    this._bq = (this._bq || Promise.resolve()).then(() => new Promise((done) => setTimeout(() => {
      this.stats.bridgeWaitMax = Math.max(this.stats.bridgeWaitMax || 0, Date.now() - tq);
      deliver(); done();
    }, this.opts.bridgeMs)));
  }

  // ---- ciclo de vida de la actividad (cerrar / reabrir la app) ----
  // handleOnDestroy de Kotlin: cleanupAllConnections + stopGattServer. El BleService (foreground) sigue
  // anunciando con el último NEXO ID. Los demás ven caer sus conexiones con este teléfono.
  destroyActivity() {
    this.destroyed = true;
    this.listeners = new Map();
    this.retained = new Map();
    // Kotlin handleOnDestroy: lanAlCerrar (F-69: el Wi-Fi de la misma red sigue; antes lanStopAll: los demás ven caer la conexión)
    if (!NativePhone.lanCerrada() || this.opts.noClosedRx) this._lanPara();
    // Kotlin 2758 (BgInbox.kt): con el servidor en marcha, el Bluetooth sigue recibiendo con la app cerrada (sin
    // escanear); opts.noClosedRx = Kotlin anterior (se cierra todo)
    if (!this.opts.noClosedRx && this.serverUp !== false) {
      this.closedMode = true; this.scanningUntil = 0;
      // Kotlin handleOnDestroy (paso 3): con la app cerrada esta instancia no lleva la máquina: que no queden deseos pidiendo llamadas
      // Paso 5: la máquina sigue con la app cerrada (los deseos de la app caducan solos, T_WANT_TTL; la bandeja suma los suyos)
      if (this._noMach()) try { this.linkFsm.setWants('app', [], Date.now(), 0); this.linkFsm.setWants('tray', [], Date.now(), 0); this._linkTraySig = ''; } catch (e) {}
      if (this.tor) { const me = this.tor.nx; this.tor.conns.forEach((p) => { if (p.tor) { p.tor.conns.delete(me); p.emit('onTorDown', { nx: me }); } }); this.tor = null; }
      return;
    }
    this.serverUp = false;
    const meAdv = norm(this.address), meInit = norm(this.initAddress);
    this.radio.phones.forEach((p) => {
      if (p === this) return;
      // Radio real: el otro no se entera hasta que vence el supervision timeout (opts.supervisionMs);
      // mientras, sus escrituras "salen" bien pero se pierden (ver _processReceivedChunk).
      p._dropLinkLater(meAdv, this.address, meInit, this.initAddress);
      this.clients.delete(norm(p.address)); this.serverConnected.delete(norm(p.initAddress)); this.serverNotif.delete(norm(p.initAddress));
    });
    this.pendingQueue.clear(); this.buffers.clear(); this.writeQ = new Map();
    // Kotlin handleOnDestroy: torStopAll (se cierra el servicio oculto)
    if (this.tor) { const me = this.tor.nx; this.tor.conns.forEach((p) => { if (p.tor) { p.tor.conns.delete(me); p.emit('onTorDown', { nx: me }); } }); this.tor = null; }
  }

  // Lectura/escritura de archivo: el Kotlin la hace en el hilo del plugin (en orden de llamada) y la
  // respuesta vuelve por el bridge unos ms después (opts.ioDelay). Con 0 responde al instante.
  _io(fn) { if (this.opts.ioDelay) setTimeout(fn, this.opts.ioDelay); else fn(); }

  _dropLinkLater(advNorm, advAddr, initNorm, initAddr) {
    const drop = () => {
      if (this.clients.has(advNorm)) { this.clients.delete(advNorm); this.emit('onDeviceDisconnected', { deviceId: advAddr }); }
      if (this.serverConnected.has(initNorm)) { this.serverConnected.delete(initNorm); this.serverNotif.delete(initNorm); this.emit('onDeviceDisconnected', { deviceId: initAddr }); }
    };
    if (this.opts.supervisionMs) setTimeout(drop, this.opts.supervisionMs); else drop();
  }

  // Volver a la app / pasar a segundo plano (Activity onResume/onPause). Solo el Kotlin nuevo lo avisa
  // al JS (opts.appStateEvents); el JS ve además visibilitychange si el WebView lo emite.
  // 13-11: Android corta la captura de pantalla (el usuario la detuvo desde el aviso del sistema)
  screenStopBySystem() { if (this.screenTimer) { clearInterval(this.screenTimer); this.screenTimer = null; this.emit('onScreenShareStopped', {}); } }
  setFrozen(on) {
    this.jsFrozen = !!on;
    if (!on && this._evalQ) { const l = this._evalQ; this._evalQ = []; l.forEach((f) => f()); } // evaluateJavascript pendientes (F-37)
    if (!on && this.frozenQ) { const q = this.frozenQ; this.frozenQ = []; q.forEach(([e, d]) => this.emit(e, d)); }
  }
  // Paso 2 (fase 2 de Bluetooth): el PROCESO entero congelado (Vivo, Honor, la tablet: «el sistema congeló el proceso; el Bluetooth
  // del sistema aceptaba conexiones, MTU y avisos en su nombre»). Ni el JS ni el nativo hacen nada: lo que llega por la radio espera
  // (y se entrega al volver, como los avisos de Android en cola), no se contesta ninguna pregunta, sus despertadores no suenan y lo
  // que su JS pida al nativo se queda parado. La radio sigue: los enlaces abiertos aguantan y las conexiones nuevas se aceptan, pero
  // nadie contesta la suscripción (ver _connectClient). setFrozen(true) a secas es solo el JS parado (el nativo sigue contestando).
  setProcFrozen(on) {
    const was = !!this.procFrozen;
    this.procFrozen = !!on;
    if (on) { this.jsFrozen = true; return; }
    if (!was) return;
    // Orden al volver: primero las tablas y el despertador atrasado, DESPUÉS lo que esperaba en la radio (Android no garantiza
    // ningún orden; este es el malo: el plazo de una pregunta vence antes de que se lea su respuesta, que sí había llegado)
    if (this._linkSyncLate) { this._linkSyncLate = false; this._linkSyncNow(); }
    if (this._linkTickLate) this._linkTick(); else this._linkArm(Date.now());
    const rx = this._frozenRx || []; this._frozenRx = [];
    rx.forEach(([from, chunk, source]) => { try { this._processReceivedChunk(from, chunk, source); } catch (e) {} });
    const calls = this._frozenCalls || []; this._frozenCalls = [];
    calls.forEach((fn) => { try { fn(); } catch (e) {} });
    this.setFrozen(false);
  }
  // F-11b2 (pruebaorden.js): vuelta PERDIDA. Con setLoseRx(true) el nativo recibe y contesta la prueba de vida (el enlace sigue
  // vivo), pero los mensajes que tocaba subir a la app se PIERDEN: no se entregan después (a diferencia de setFrozen/setProcFrozen,
  // que los guardan) ni se confirman. Se cuentan en stats.lostRx. Con false vuelve a recibir normal.
  setLoseRx(on) { this.loseRx = !!on; }
  // Ronda 2772 (informe del dueño: con Wi-Fi, si el otro tiene la pantalla apagada no llegan los mensajes ni los
  // avisos): con la pantalla apagada el teléfono duerme salvo que algo lo mantenga despierto. Dormido, lo que llega
  // espera (como con la app congelada) y los temporizadores del nativo no avanzan (Handler.postDelayed usa un reloj que
  // se para al dormir: el aviso de respaldo de 4 s). Un paquete lo despierta solo un instante (lo justo para leerlo).
  // Kotlin 2772: al recibir con la app en segundo plano, 15 s despierto (rxWake). (Los temporizadores del JS de jsdom
  // siguen corriendo: en el teléfono también se pararían.)
  setScreenOff(on) {
    this.screenOff = !!on;
    if (on && !this._sleepTimer) this._sleepTimer = setInterval(() => this._sleepTick(), 100);
    this._sleepTick();
  }
  _awake() { return !this.screenOff || Date.now() < (this.rxWakeUntil || 0); }
  _sleepTick() {
    const asleep = !this._awake();
    if (asleep && !this.cpuAsleep) { this.advertised(); this.cpuAsleep = true; this.jsFrozen = true; this.stats.sleeps = (this.stats.sleeps || 0) + 1; }
    else if (!asleep && this.cpuAsleep) { this.cpuAsleep = false; if (!this.procFrozen) this.setFrozen(false); if (this._linkTickLate) this._linkTick(); }
    if (!this.screenOff && this._sleepTimer) { clearInterval(this._sleepTimer); this._sleepTimer = null; }
  }
  _rxWake() { this.rxWakeUntil = Date.now() + 15000; this.stats.rxWakes = (this.stats.rxWakes || 0) + 1; this._sleepTick(); }
  // Temporizador del nativo (Handler.postDelayed): solo cuenta con el teléfono despierto
  _uptimeTimeout(fn, ms) {
    let left = ms, last = Date.now();
    const iv = setInterval(() => { const now = Date.now(); if (this._awake()) left -= now - last; last = now; if (left <= 0) { clearInterval(iv); fn(); } }, 50);
  }
  setAppActive(active) {
    if (!active && this.appActive !== false) this.bgSince = Date.now(); // Kotlin 3086 (bgSinceMs)
    this.appActive = !!active; if (typeof this.linkFsm.visible === 'function') this.linkFsm.visible(!!active, Date.now()); // Kotlin handleOnResume / goBackground: LinkHost.visible
    if (active) this._frozenDeliver();
    if (this.opts.appStateEvents) this.emit('onAppStateChange', { isActive: !!active });
  }

  // ---- ciclo de vida (Kotlin load(): autoStartGattServerAndAdvertising) ----
  load() {
    // Kotlin 2758 takeOverFromClosed: la instancia vieja suelta sus conexiones; lo guardado llega a la app (retenido)
    if (this.closedMode) {
      // Paso 5 (Kotlin adoptClientLinksFrom): los enlaces de cliente LISTOS pasan a la instancia nueva sin cerrarse; los que estaban a
      // medias se cierran como antes. kotlinPaso3: se cerraban todos.
      const adopta = !this._noMach();
      this.closedMode = false; this._lanPara(); // Kotlin lanAlAbrir: la instancia nueva abre el suyo
      const meAdv = norm(this.address), meInit = norm(this.initAddress);
      this.radio.phones.forEach((p) => {
        if (p === this) return;
        // 3251: endClosedMode corta (cancelConnection) los enlaces que los demás abrieron a nuestro servidor ANTES de cerrarlo: el
        // otro ve la desconexión y reconecta al servidor nuevo. opts.kotlin3250: el Kotlin de antes cerraba el servidor sin cortarlos;
        // el enlace del otro sigue «conectado» pero apunta al servidor viejo: sus escrituras no llegan y a los ~6 s el nativo las
        // suelta («Write fallo», onWriteDropped). (Los enlaces en que NOSOTROS éramos clientes sí se cerraban bien.)
        // 3263 (fase 2, GattServerHost): el servidor GATT es uno por proceso y NO se cierra al abrir la app: los enlaces que los demás
        // abrieron hacia nosotros SIGUEN (con su suscripción) y la instancia nueva los hereda (getConnectedDevices → «Conexión existente
        // recuperada»). Solo se cierran NUESTROS enlaces de cliente (sus avisos iban a la instancia vieja). opts.kotlin3262: el Kotlin de
        // la 3251–3262 (cortaba todos y el otro reconectaba al servidor nuevo).
        if (this.opts.kotlin3250 && p.clients.has(meAdv)) {
          p.clients.get(meAdv).stale = true;
          if (p.serverConnected.has(meInit)) { p.serverConnected.delete(meInit); p.serverNotif.delete(meInit); p.emit('onDeviceDisconnected', { deviceId: this.initAddress }); }
        } else if (this.opts.kotlin3262) p._dropLinkLater(meAdv, this.address, meInit, this.initAddress);
        else if (adopta && this.clients.has(norm(p.address)) && this.clients.get(norm(p.address)).state === 'connected' && this.clients.get(norm(p.address)).notif) { this.stats.clientKept = (this.stats.clientKept || 0) + 1; }
        else if (p.serverConnected.has(meInit)) { p.serverConnected.delete(meInit); p.serverNotif.delete(meInit); p.buffers.delete(meInit); p.emit('onDeviceDisconnected', { deviceId: this.initAddress }); }
        if (!(adopta && this.clients.has(norm(p.address)) && this.clients.get(norm(p.address)).state === 'connected' && this.clients.get(norm(p.address)).notif)) this.clients.delete(norm(p.address));
        if (this.opts.kotlin3250 || this.opts.kotlin3262) { this.serverConnected.delete(norm(p.initAddress)); this.serverNotif.delete(norm(p.initAddress)); }
        else this.stats.serverKept = (this.stats.serverKept || 0) + (this.serverConnected.has(norm(p.initAddress)) ? 1 : 0);
      });
      this.pendingQueue.clear(); this.buffers.clear(); this.writeQ = new Map();
      const box = this._boxTake(), enteros = enteroDe(box); this._cerrada = null; this._dormida = null;
      if (!this.retained) this.retained = new Map();
      if (box.length) this.retained.set('onPayloadReceived', (this.retained.get('onPayloadReceived') || []).concat(box.map((x, i) => Object.assign({ deviceId: x.d, content: x.c, data: x.c, source: 'closed', timestamp: x.t || Date.now(), reassembled: true, entero: enteros.has(x.c) }, this._boxFin(box, i))) /* Kotlin 2767: con la hora a la que llegó */));
      this.stats.closedDelivered = (this.stats.closedDelivered || 0) + box.length;
    }
    // Android reinicia el anuncio al reabrir la app: dirección aleatoria nueva (opts.rotateOnRestart)
    if (this.destroyed && this.opts.rotateOnRestart) {
      this.restarts = (this.restarts || 0) + 1;
      const hex = (n) => n.toString(16).toUpperCase().padStart(2, '0');
      this.address = this.address.replace(/..:..$/, hex(0x40 + this.restarts) + ':' + hex(0x10 + this.restarts));
      this.initAddress = this.opts.asymmetric ? this.address.replace(/..$/, (b) => hex(parseInt(b, 16) ^ 0x80)) : this.address;
    }
    this.destroyed = false;
    this.serviceRunning = true; this.serverUp = true;
  }

  // Kotlin remLog(): se registra cada trozo enviado y recibido y cada sendMessage. Hasta la 2722 todos hacían
  // notifyListeners("onRemLog") (opts.remLogAll); desde la 2723 solo AT_REST y FILE_IO. Con un listener en JS,
  // cada aviso cruza el puente al WebView.
  _remLog(level, tag, message) {
    this.stats.remLogs = (this.stats.remLogs || 0) + 1;
    if (!this.opts.remLogAll && tag !== 'AT_REST' && tag !== 'FILE_IO') return;
    if ((this.listeners.get('onRemLog') || []).length) { this.stats.remLogsToJs = (this.stats.remLogsToJs || 0) + 1; this.emit('onRemLog', { level, tag, message, timestamp: Date.now() }); }
  }

  // ---- Wi-Fi normal (modelo de LanHub + NSD) ----
  get wifiNet() { return this._wifiNet === undefined ? (this.opts.wifi || null) : this._wifiNet; }
  // 3085 (dueño 14-11: «el S24 cambia de Wi-Fi a datos muy rápido, ¿por qué nosotros somos lentos?»): cambia la red por defecto
  // (Kotlin watchDefaultNetwork → onNetChange). type: 'wifi' | 'cell' | 'none'. Al dejar el Wi-Fi también se sale de su red local.
  setNetwork(type, wifiNet) {
    const prev = this.netType || (this.wifiNet ? 'wifi' : 'cell');
    this.netType = type;
    if (type === 'wifi') this.setWifi(wifiNet || this.wifiNet || 'casa'); else this.setWifi(null);
    if (prev !== type && !this.destroyed && !this.opts.noNetChange) this.emit('onNetChange', { type, prev });
  }
  // F-BTSINRED-b: Wi-Fi (o la red que haya) conectado pero SIN SALIDA a internet: el tipo de red no cambia (no hay onNetChange) y ninguna
  // conexión a los relés abre; las que había se caen. salidaDe(win): las conexiones de esa ventana pasan por la red de este teléfono.
  sinSalida(on) {
    this.netSinSalida = !!on; this.sinSalidaAt = on ? Date.now() : 0;
    if (on) Array.from(this._socks || []).forEach((w) => { try { w.close(); } catch (e) {} });
  }
  // F-86 (Kotlin NetDatos): Wi-Fi sin internet → el nativo pide la red de datos y la app abre los relés por ella (torConnect{url, datos}).
  // Solo con opts.datosMoviles. androidValida(false/true) = lo que dice Android del Wi-Fi: manda; sin que él lo diga, la comprobación
  // propia (reportNoInternet) falla a los 2 s si de verdad no hay salida. Se vuelve solo con el aviso de Android.
  androidValida(si) { if (this.opts.datosMoviles) this._datosPon(!si, si ? 'wifi' : 'cell'); }
  _datosPon(on, type) {
    if (!!this.datos === on) return;
    this.datos = on; this.stats.datosPedidos = (this.stats.datosPedidos || 0) + (on ? 1 : 0);
    this.emit('onNetDatos', { on, type });
  }
  salidaDe(win) {
    const self = this, WS = win.WebSocket;
    self._socks = new Set();
    win.WebSocket = function (url, p) {
      if (self.netSinSalida) {
        const f = { url, readyState: 0, send() {}, close() { this.readyState = 3; } };
        win.setTimeout(() => { if (f.readyState === 3) return; f.readyState = 3; if (f.onerror) f.onerror({}); if (f.onclose) f.onclose({ code: 1006 }); }, 300);
        return f;
      }
      const w = p === undefined ? new WS(url) : new WS(url, p);
      self._socks.add(w); w.addEventListener('close', () => self._socks.delete(w));
      return w;
    };
    ['CONNECTING', 'OPEN', 'CLOSING', 'CLOSED'].forEach((k, i) => { win.WebSocket[k] = i; });
  }
  setWifi(net) {
    const prev = this.wifiNet;
    this._wifiNet = net || null;
    if (prev && prev !== this._wifiNet && this.lanConns) Array.from(this.lanConns.keys()).forEach((nx) => this._lanClose(nx, !!this.opts.lanSilent));
    if (this._wifiNet) setTimeout(() => this._lanAnnounce(), 30);
  }
  // Descubrimiento: anuncio mDNS (opts.lanNoMdns: el router no lo deja pasar, como muchos repetidores y mallas) y,
  // desde la 2733, escaneo activo de la red (LanBeacon; opts.lanNoScan = Kotlin anterior, sin escaneo)
  _lanAnnounce() {
    if (!this.lan || !this.wifiNet) return;
    this.radio.phones.forEach((p) => {
      if (p === this || !p.lan || p.wifiNet !== this.wifiNet) return;
      // Escaneo: hace falta que los dos lo tengan (uno pregunta, el otro escucha y contesta)
      const src = (!this.opts.lanNoMdns && !p.opts.lanNoMdns) ? 'mdns' : (!this.opts.lanNoScan && !p.opts.lanNoScan ? 'scan' : null);
      if (!src) return;
      this.emit('onLanPeer', { token: lanTokenNow(p.lan), host: p.name, port: p.lan.port, src });
      p.emit('onLanPeer', { token: lanTokenNow(this.lan), host: this.name, port: this.lan.port, src });
    });
  }
  _lanPara() { if (this.lanConns) Array.from(this.lanConns.keys()).forEach((nx) => this._lanClose(nx, false)); this.lan = null; }
  // F-69: ¿el Kotlin atiende el Wi-Fi local con la app cerrada? (se lee de él, como lanGuarda)
  static lanCerrada() {
    if (NativePhone._lanCerrada === undefined) {
      const lee = (f) => require('fs').readFileSync(require('path').join(__dirname, '../../plugins/nexo-ble/android/src/main/java/com/nexo/ble', f), 'utf8');
      NativePhone._lanCerrada = /try \{ lanAlCerrar\(\) \}/.test(lee('NexoBlePlugin.kt')) && /if \(lanCerrada\(nx, text\)\) return/.test(lee('PluginLan.kt')) && /porLan\(deviceId\)\?\.let \{ sendDeliveredAckLan\(it, info\); return \}/.test(lee('PluginBackground.kt'));
    }
    return NativePhone._lanCerrada;
  }
  // Un mensaje que llega por el Wi-Fi local (PluginLan onMessage): el reto lo contesta siempre el nativo; con la app cerrada, lanCerrada
  _lanLlega(from, content) {
    if (content.length < 400 && content.indexOf('"type":"oc"') >= 0) { const a = this._retoResp(content, this.appActive === false || this.closedMode, true); if (a) this._lanManda(from, a); return; }
    if (this.closedMode) { this._closedReceive('lan:' + from, content); return; }
    this._bgNotify(content, null, from); this.emit('onLanMessage', { nx: from, content });
  }
  static esReto(json) { if (json.length >= 400 || json.indexOf('"type":"oc"') < 0) return false; try { return JSON.parse(json).type === 'oc'; } catch (e) { return false; } }
  _retoTag(k, f) { return nodeCrypto.createHmac('sha256', k).update('nexo-ack|' + f).digest().subarray(0, 12).toString('base64'); }
  // OutboxChallenge.answer: el reto de siempre (dice quién pregunta) y el de SEG-S (no lo dice: se prueban las claves de los contactos)
  _retoResp(json, sinApp, lan) {
    try {
      const o = JSON.parse(json), me = String(this.advertisingId || '').toLowerCase(), ks = this.ackKeys || new Map();
      if (o.type !== 'oc' || !/^[0-9a-f]{16,64}$/.test(o.n || '') || !me) return null;
      const from = o.k ? Array.from(ks.keys()).find((nx) => this._retoTag(ks.get(nx), 'oc|' + o.n + '|' + nx + '|' + me) === o.k) : String(o.from || '').toLowerCase(), k = ks.get(from);
      if (!o.k && !lan && this.ackRetos && this.ackRetos.has(from)) return null;
      if (k) { const f = (q) => this._retoTag(k, q + '|' + o.n + '|' + me + '|' + from), r = { v: 1, type: 'or', n: o.n, a: f('or') }; if (!o.k) r.from = me; if (sinApp) r.s = f('ors'); return JSON.stringify(r); }
    } catch (e) {}
    return null;
  }
  _lanEmit(ev, d) { if (!this.closedMode) this.emit(ev, d); } // con la app cerrada no hay a quién avisar (ni se guarda para después)
  _lanLink(t, aw) { // aw (F-38): por la red de Wi-Fi Aware
    if (!this.lanConns) this.lanConns = new Map();
    if (!t.lanConns) t.lanConns = new Map();
    if (this.lanConns.get(t.lan.nx) === t && t.lanConns.get(this.lan.nx) === this) return;
    this.lanConns.set(t.lan.nx, t); t.lanConns.set(this.lan.nx, this);
    if (this.lanStale) delete this.lanStale[t.lan.nx]; if (t.lanStale) delete t.lanStale[this.lan.nx];
    this._lanEmit('onLanUp', { nx: t.lan.nx, ...(aw ? { aw: true } : {}) }); t._lanEmit('onLanUp', { nx: this.lan.nx, ...(aw ? { aw: true } : {}) });
  }
  // silent: el otro no se entera (cable cortado / Wi-Fi perdido sin cierre limpio)
  // F-38: la red Aware se pierde (se alejan): cae lo que iba por ella, en los dos
  awCorta() { Array.from((this.awRed || new Map()).keys()).forEach((nx) => { const p = this.lanConns && this.lanConns.get(nx); this.awRed.delete(nx); if (p && p.awRed) p.awRed.delete(this.lan.nx); this._lanClose(nx, false); }); }
  _lanClose(nx, silent) {
    const peer = this.lanConns && this.lanConns.get(nx);
    if (!peer) return;
    this.lanConns.delete(nx);
    this._lanEmit('onLanDown', { nx });
    if (!peer.lanConns || !this.lan || peer.lanConns.get(this.lan.nx) !== this) return;
    const me = this.lan.nx;
    if (!silent) { peer.lanConns.delete(me); peer._lanEmit('onLanDown', { nx: me }); return; }
    // Sin aviso: el otro sigue creyendo que hay conexión hasta que su latido nativo no recibe nada en 30 s
    peer.lanStale = peer.lanStale || {}; peer.lanStale[me] = Date.now();
    setTimeout(() => {
      if (peer.lanConns && peer.lanConns.get(me) === this && !(this.lanConns && this.lanConns.get(peer.lan && peer.lan.nx) === peer)) {
        peer.lanConns.delete(me); delete peer.lanStale[me]; peer._lanEmit('onLanDown', { nx: me });
      }
    }, 30000);
  }

  // ---- envío al aire ----
  // tag = { mid, last }: trozo de qué mensaje (para la cola: no partir mensajes).
  // opts.busyFail = probabilidad de que Android rechace una escritura por estar ocupado (ERROR_GATT_WRITE_REQUEST_BUSY,
  // frecuente en teléfonos reales con la radio cargada). Kotlin hasta la 2722 (opts.kotlin2722): 3 intentos y
  // descarta ESE trozo (el mensaje llega mutilado). Desde la 2723: reintenta con espera creciente y, si no puede,
  // descarta el resto del mensaje entero (nunca un trozo del medio).
  _air(fromAddress, toPhone, bytes, source, tag) {
    // Cola por enlace como processWriteQueue de Kotlin: una escritura cada 40 ms (cliente) u 80 ms
    // (notify de servidor). Con opts.realTiming=false entrega casi inmediata.
    // opts.pace = [ms por write de cliente, ms por notify de servidor]. Por defecto el Kotlin antiguo
    // (40/80 fijos); con control de flujo por callback el ritmo lo marca la radio (p.ej. 15/15).
    const pace = this.opts.pace || [40, 80];
    let delay = this.opts.realTiming === false ? 1 : (source === 'gatt_client' ? pace[1] : pace[0]);
    // El ritmo es el de AHORA y el tamaño, el de cada escritura (opts.paceKB: ms por KB, como la radio): antes la cola seguía con el ritmo del primero
    // hasta vaciarse, aunque la señal hubiera mejorado (videobtchico.js: 40 s «mala» con la radio ya buena)
    const lado = source === 'gatt_client' ? 1 : 0, ritmo0 = pace[lado], suTam = Buffer.isBuffer(bytes) ? bytes.length : Buffer.byteLength(bytes, 'utf8');
    // Radio real: escanear comparte el tiempo de radio con las conexiones (opts.scanPenalty, p.ej. 1.6)
    if (this.opts.scanPenalty && (this.scanningUntil || 0) > Date.now()) { delay = Math.round(delay * this.opts.scanPenalty); this.stats.slowWrites = (this.stats.slowWrites || 0) + 1; }
    if (!this.writeQ) this.writeQ = new Map();
    const key = norm(toPhone.address);
    if (!this.writeQ.has(key)) this.writeQ.set(key, { items: [], busy: false });
    const q = this.writeQ.get(key);
    // Pérdida simulada (radio real): se pierde la escritura entera
    if (this.opts.loss && Math.random() < this.opts.loss) { this.stats.lost = (this.stats.lost || 0) + 1; return; }
    // Kotlin MAX_QUEUE_SIZE = 500: con la cola llena descarta
    if (this.opts.kotlin2722 && q.items.length >= 500) { this.stats.dropped = (this.stats.dropped || 0) + 1; return; }
    const item = () => toPhone._processReceivedChunk(fromAddress, bytes, source);
    item.tam = suTam; item.tag = tag || {}; item.tries = 0; item.t0 = Date.now();
    // Kotlin WritePacing.rankedIndex (paso 2, la prueba de vida; esperas eternas, punto 4): delante de todo lo encolado, pero detrás de
    // los trozos que le quedan al mensaje que está saliendo (q.cur) y de lo urgente de igual o más rango que ya espera (urgent = rango:
    // 2 la prueba de vida, 1 un acuse)
    if (item.tag.urgent) {
      let at = 0;
      while (at < q.items.length && ((q.cur != null && q.items[at].tag.mid === q.cur) || (q.items[at].tag.urgent || 0) >= item.tag.urgent)) at++;
      q.items.splice(at, 0, item);
    } else if (this.opts.archivoDetras && !item.tag.baja && q.items.length) { // Kotlin WritePacing.insertIndex: delante de los trozos de archivo que esperan
      let at = q.cur != null ? 0 : 1; while (at < q.items.length && (!q.items[at].tag.baja || (q.cur != null && q.items[at].tag.mid === q.cur))) at++;
      q.items.splice(at, 0, item);
    } else q.items.push(item);
    this.stats.maxQueue = Math.max(this.stats.maxQueue || 0, q.items.length);
    if (Buffer.isBuffer(bytes)) { this.stats.binWrites = (this.stats.binWrites || 0) + 1; this.stats.airBytes = (this.stats.airBytes || 0) + bytes.length; }
    else this.stats.airBytes = (this.stats.airBytes || 0) + Buffer.byteLength(bytes, 'utf8');
    this.stats.airWrites = (this.stats.airWrites || 0) + 1;
    if (Buffer.isBuffer(bytes)) { if (bytes[0] === 1) this.stats.binChunksOut = (this.stats.binChunksOut || 0) + 1; } else if (/"t":"ba"/.test(bytes)) this.stats.acksOut = (this.stats.acksOut || 0) + 1; else if (/"t":"f"/.test(bytes)) this.stats.chunksOut = (this.stats.chunksOut || 0) + 1;
    const pump = () => {
      if (!q.items.length) { q.busy = false; return; }
      q.busy = true;
      const fn = q.items[0];
      if (this.opts.busyFail && Math.random() < this.opts.busyFail) {
        fn.tries++;
        this.stats.busy = (this.stats.busy || 0) + 1;
        if (this.opts.kotlin2722) {
          if (fn.tries >= 3) { q.items.shift(); this.stats.droppedMid = (this.stats.droppedMid || 0) + 1; }
          setTimeout(pump, 15);
        } else if (fn.tries >= 40) { // como el Kotlin 2723: 15 ms las 4 primeras, luego 50 ms; a los 40, fuera el mensaje
          // No se puede escribir en ~5 s: fuera el resto de ESE mensaje (nunca un trozo suelto del medio)
          const mid = fn.tag.mid;
          const before = q.items.length;
          q.items = q.items.filter((x) => !(mid && x.tag.mid === mid)); if (!mid) q.items.shift();
          this.stats.droppedMsgs = (this.stats.droppedMsgs || 0) + 1; this.stats.droppedChunks = (this.stats.droppedChunks || 0) + before - q.items.length;
          // Kotlin #129 (WriteRetry.shouldFlushStuckQueue: 2 mensajes seguidos descartados a la misma dirección): se suelta el resto de
          // la cola de esa dirección y, 13-12 (colacruzada, cond. 7, caso hermano), se avisa onLinkQueueLost {mac, n}
          const lkS = fn.tag.lk;
          if (lkS && !this.opts.colaSinEnlaceSale) {
            q.streak = q.streak || {}; q.streak[lkS] = (q.streak[lkS] || 0) + 1;
            if (q.streak[lkS] >= 2) {
              q.streak[lkS] = 0;
              const b2 = q.items.length;
              q.items = q.items.filter((x) => x.tag.lk !== lkS); q.cur = null;
              const n = b2 - q.items.length;
              if (n > 0) { this.stats.queueLost = (this.stats.queueLost || 0) + n; this._remLog('ERROR', 'SEND', 'Enlace ' + lkS + ' atascado: suelto ' + n + ' trozo(s) más en cola'); this.emit('onLinkQueueLost', { mac: lkS, n }); }
            }
          }
          setTimeout(pump, 15);
        } else setTimeout(pump, fn.tries < 5 ? 15 : 50);
        return;
      }
      // Kotlin processWriteQueue 13-12 (colacruzada, cond. 1 y 7): lo encolado a una dirección que se quedó sin enlace (ni cliente ni
      // servidor) se suelta de una vez y se avisa onLinkQueueLost {mac, n} (no onWriteDropped: el contacto no se baja).
      // opts.colaSinEnlaceSale: como antes (el simulador lo entregaba igual)
      const lk = fn.tag.lk;
      if (lk && !this.opts.colaSinEnlaceSale && !this.clients.has(lk) && !this.serverConnected.has(lk)) {
        const before = q.items.length;
        q.items = q.items.filter((x) => x.tag.lk !== lk); q.cur = null;
        const n = before - q.items.length;
        this.stats.queueLost = (this.stats.queueLost || 0) + n;
        this._remLog('WARN', 'SEND', 'Sin enlace con ' + lk + ': suelto ' + n + ' trozo(s) en cola (la app sigue por otra conexión)');
        this.emit('onLinkQueueLost', { mac: lk, n });
        setTimeout(pump, 1);
        return;
      }
      q.items.shift(); q.cur = fn.tag.last ? null : fn.tag.mid;
      if (q.streak && lk) q.streak[lk] = 0; // salió una escritura: el enlace no está atascado (Kotlin writeDropStreak.remove)
      // Un error al entregar no debe dejar la cola de ese enlace parada para siempre
      setTimeout(() => { try { fn(); } catch (e) { this.radio.log(this.name, 'ERROR entregando', e && e.stack); (this.stats.deliverErrors = (this.stats.deliverErrors || 0) + 1); } setTimeout(pump, Math.max(1, delay + (this.opts.realTiming === false ? 0 : (this.opts.pace || [40, 80])[lado] - ritmo0) + Math.round(fn.tam * (this.opts.paceKB || 0) / 1024))); }, 10);
    };
    if (!q.busy) pump();
  }

  // Kotlin WritePacing.atraso: ms que lleva esperando lo primero de la cola que no es de un archivo
  _atraso(macNorm) {
    const pa = (this.serverConnected.get(macNorm) || (this.clients.get(macNorm) || {}).peer || {}).address, q = pa && this.writeQ && this.writeQ.get(norm(pa));
    const x = q && q.items.find((i) => !i.tag.baja); return x ? Math.max(0, Date.now() - x.t0) : 0;
  }
  _sendSingleChunk(macNorm, chunk, tag) {
    // Kotlin writeQueues[macNorm]: cada trozo sabe por qué dirección va (la cola se suelta si esa dirección se queda sin enlace)
    tag = Object.assign({}, tag, { lk: macNorm });
    const uH = this._hablaDe(macNorm); uH.salio = Date.now(); if (uH.debe && String(chunk).includes('"type":"lpa"')) uH.debe = 0; // Kotlin EnlaceHabla.salio
    // 1. Servidor (notify) si el otro está conectado a nosotros como cliente y activó notificaciones
    const srvPeer = this.serverConnected.get(macNorm);
    if (srvPeer && this.serverNotif.get(macNorm)) {
      this.sent.push({ to: macNorm, chunk, mode: 'gatt_server' });
      this._remLog('INFO', 'SEND', 'GATT Server chunk sent to ' + macNorm + ' len=' + chunk.length);
      this._air(this.address, srvPeer, chunk, 'gatt_client', tag); // notify: el cliente nos ve por la dirección de anuncio
      return { sent: true, mode: 'gatt_server' };
    }
    // 2. Cliente (write) si estamos conectados como cliente
    const cl = this.clients.get(macNorm);
    // opts.kotlin3250 (ver load): enlace al servidor GATT viejo del otro: la escritura no llega; a los ~6 s el nativo suelta el mensaje
    if (cl && cl.stale) {
      this.stats.staleWrites = (this.stats.staleWrites || 0) + 1;
      // Kotlin HalfOpenPolicy (B3, probado en JVM): quien nos escribe sin haberse suscrito lleva un enlace a medias; a los 6 s de su
      // primera escritura el servidor lo corta para que reconecte limpio (opts.halfOpenCut en el que escribe: su par tiene esa regla)
      if (this.opts.halfOpenCut) {
        cl.staleSince = cl.staleSince || Date.now();
        if (Date.now() - cl.staleSince >= 6000 && !cl.staleCut) {
          cl.staleCut = true; this.stats.halfOpenCuts = (this.stats.halfOpenCuts || 0) + 1;
          setTimeout(() => { if (this.clients.get(macNorm) !== cl) return; this.clients.delete(macNorm); this.buffers.delete(macNorm); this._clientAutoReconnect(macNorm, cl.peer); this.emit('onDeviceDisconnected', { deviceId: cl.peer.address, status: 19 }); }, 30);
        }
      }
      if (!tag || tag.last) setTimeout(() => { if (this.clients.get(macNorm) === cl) this.emit('onWriteDropped', { mac: macNorm }); }, 6000);
      return { sent: true, mode: 'gatt_client' };
    }
    if (cl && cl.state === 'connected' && cl.rxReady) {
      this.sent.push({ to: macNorm, chunk, mode: 'gatt_client' });
      this._remLog('INFO', 'SEND', 'GATT Client chunk sent (NO_RESPONSE) to ' + macNorm + ' len=' + chunk.length);
      if (cl.held) cl.held.push([chunk, tag]); // aún sin suscribir: sale al terminar la puesta en marcha (_connectClient)
      else this._air(this.initAddress, cl.peer, chunk, 'gatt_server', tag); // write: el servidor nos ve por la de iniciador
      return { sent: true, mode: 'gatt_client' };
    }
    return { sent: false, mode: '' };
  }

  _sendChunkedOrSingle(macNorm, message, urgent) {
    if (this.opts.lpMudo) return { sent: true, mode: 'queued' }; // F-259 (cortebt.js): oye al otro y nada suyo llega a salir
    const mtu = this.mtu.get(macNorm) || 23;
    if (urgent) urgent = /^\{"v":1,"type":"(ack|acks|read_receipt)"/.test(message) ? 1 : 2; // rango (Kotlin WritePacing.RANK_*)
    const mid = (this._mid = (this._mid || 0) + 1);
    if (urgent) {
      // la prueba de vida: cabe en un trozo salvo con MTU 23 (va en varios, seguidos)
      const parts = utf8Split(message, Math.min(Math.max(mtu - 3, 20), 512), !!this.opts.kotlin3246);
      let ok = true;
      parts.forEach((c, k) => { if (ok) ok = this._sendSingleChunk(macNorm, c, { mid, last: k === parts.length - 1, urgent }).sent; });
      return { sent: ok, mode: '' };
    }
    // Kotlin 2757 (Utf8Split): por bytes reales, MTU - 3 (máx. 512), sin cortar caracteres; opts.kotlin2756: como
    // antes (caracteres, MTU - 13). 08-12: un trozo que no es el primero nunca empieza como un mensaje (opts.kotlin3246: como antes)
    let chunks = [];
    if (this.opts.kotlin2756) { const size = Math.max(mtu - 3 - 10, 20); for (let i = 0; i < message.length; i += size) chunks.push(message.substring(i, i + size)); }
    else chunks = utf8Split(message, Math.min(Math.max(mtu - 3, 20), 512), !!this.opts.kotlin3246);
    // Kotlin 02-12 (WritePacing.textKey): el mismo TEXTO aún en la cola → no se encola otra copia (already-queued + trozos que le quedan)
    // opts.copiasRepetidas: como antes (contraprueba)
    const tkey = (!this.opts.copiasRepetidas && /^\{"v":1,"type":"chat"/.test(message)) ? ((/"msgId":"([^"]{1,80})"/.exec(message.substring(0, 600)) || [])[1] || null) : null;
    if (tkey) {
      const pa = (this.serverConnected.get(macNorm) || (this.clients.get(macNorm) || {}).peer || {}).address;
      const q0 = pa && this.writeQ && this.writeQ.get(norm(pa));
      const ya = q0 && q0.items.find((x) => x.tag && x.tag.tkey === tkey);
      if (ya) { this.stats.copiasEvitadas = (this.stats.copiasEvitadas || 0) + 1; let hasta = 0; q0.items.forEach((x, i) => { if (x.tag && x.tag.mid === ya.tag.mid) hasta = i + 1; }); return { sent: true, mode: 'already-queued', left: q0.items.filter((x) => x.tag && x.tag.mid === ya.tag.mid).length, hasta }; } // Kotlin 14-12: hasta = trozos de la cola hasta su último
    }
    // Kotlin 2725: el mensaje entra entero o no entra (con la cola llena espera; antes se partía)
    if (!this.opts.kotlin2722) {
      const peerAddr = (this.serverConnected.get(macNorm) || (this.clients.get(macNorm) || {}).peer || {}).address;
      const q = peerAddr && this.writeQ && this.writeQ.get(norm(peerAddr));
      if (q && q.items.length > 0 && q.items.length + chunks.length > 500) { this.stats.queueFullMsgs = (this.stats.queueFullMsgs || 0) + 1; return { sent: false, mode: '', full: true }; }
    }
    this.stats.textosEncolados = (this.stats.textosEncolados || 0) + (/^\{"v":1,"type":"chat"/.test(message) ? 1 : 0);
    if (chunks.length <= 1) return this._sendSingleChunk(macNorm, message, { mid, last: true, tkey });
    const first = this._sendSingleChunk(macNorm, chunks[0], { mid, last: chunks.length === 1, tkey });
    if (!first.sent) return { sent: false, mode: '' };
    // opts.dropMidEvery = N: cada N mensajes de varios trozos se pierde uno del medio (prueba la resincronización)
    // (opts.dropLast: se pierde el ÚLTIMO trozo: el mensaje nunca se cierra; diagnóstico del Motorola 13-11 07:50)
    const lose = this.opts.dropMidEvery && chunks.length >= 3 && mid % this.opts.dropMidEvery === 0 ? (this.opts.dropLast ? chunks.length - 1 : 1) : -1;
    if (lose > 0) this.stats.mutilated = (this.stats.mutilated || 0) + 1;
    chunks.slice(1).forEach((c, k) => { if (k + 1 !== lose) this._sendSingleChunk(macNorm, c, { mid, last: k === chunks.length - 2, tkey }); });
    return { sent: true, mode: first.mode };
  }

  // ---- recepción (Kotlin processReceivedChunk + tryExtractCompleteJson) ----
  _processReceivedChunk(fromAddress, chunk, source) {
    // proceso congelado: la radio lo recibe, el proceso no lo ve hasta que vuelve (setProcFrozen)
    if (this.procFrozen) { (this._frozenRx = this._frozenRx || []).push([fromAddress, chunk, source]); if (this._frozenRx.length > 5000) this._frozenRx.shift(); return; }
    const sender = this.radio.phones.find((p) => norm(p.address) === norm(fromAddress) || norm(p.initAddress) === norm(fromAddress));
    if (this.offline || this.serverUp === false || (sender && sender.offline) || (sender && !this.radio.inRange(this, sender))) { this.stats.voidWrites = (this.stats.voidWrites || 0) + 1; return; }
    const mac = norm(fromAddress);
    this._remLog('INFO', source === 'gatt_client' ? 'GATT_CLIENT_CB' : 'GATT_SERVER', 'RX chunk from ' + mac + ': len=' + chunk.length);
    // 03-12 (Kotlin PluginRx.processReceivedBytes): CADA trozo que llega es «oír» al otro por ese enlace, no solo el mensaje entero.
    // PORQUÉ: con MTU 23 un kx de ~2 KB son ~100 trozos (4–8 s): el enlace hablaba sin parar y la prueba de vida lo cortaba
    // («sin_respuesta» / «medio muerto») a mitad de «Agregar» (btcopias.js). Un proceso congelado no escribe: un trozo prueba que vive.
    this._hablaDe(mac).oido = Date.now(); // Kotlin EnlaceHabla.oido
    if (!this.opts.oirSoloEnteros) this.linkFsm.heard(source === 'gatt_server' ? 's' : 'c', mac, Date.now());
    // Kotlin processReceivedBytes: por la radio llegan bytes; un trozo binario se junta aparte
    if (!this.opts.noBinNative) {
      const out = this.bin.feed(mac, Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, 'utf8'), Date.now());
      if (out.dropped) this.stats.binDropped = (this.stats.binDropped || 0) + out.dropped;
      if (out.frames.length) this.linkFsm.heard(source === 'gatt_server' ? 's' : 'c', mac, Date.now()); // Kotlin PluginRx: un trozo binario entero también es «oír»
      out.frames.forEach((f) => {
        this.stats.binChunksIn = (this.stats.binChunksIn || 0) + 1;
        if (this.closedMode) { this._closedReceive(fromAddress, NativePhone.trozosSinApp().cerrada ? conDatos(f.header, f.data) : f.header); return; }
        this._bgNotify(f.header, fromAddress, undefined, f.data);
        this.emit('onPayloadReceived', { deviceId: fromAddress, content: f.header, data: f.header, bin: f.data.toString('base64'), source, timestamp: Date.now(), reassembled: true });
      });
      if (!out.text) return;
      chunk = out.text.toString('utf8');
    } else if (Buffer.isBuffer(chunk)) chunk = chunk.toString('utf8'); // Kotlin anterior: todo a texto
    // Como el Kotlin: el búfer se limpia tras 5 s SIN trozos nuevos; desde la 2723 además si lo pendiente lleva
    // más de 10 s (60 s desde el 02-12) sin formar un mensaje (mutilado: se perdió un trozo)
    if (!this.bufTimers) this.bufTimers = new Map();
    if (!this.bufSince) this.bufSince = new Map();
    clearTimeout(this.bufTimers.get(mac));
    if (!this.opts.kotlin2722 && this.buffers.get(mac) && Date.now() - (this.bufSince.get(mac) || Date.now()) > (this.opts.pendiente10s ? 10000 : 60000)) { // 02-12: 60 s (Kotlin MESSAGE_MAX_PENDING_MS)
      this.buffers.delete(mac); this.stats.resyncs = (this.stats.resyncs || 0) + 1;
    }
    // Kotlin 3059 (SafeJson.startsMessage): llega un trozo que EMPIEZA un mensaje y con lo pendiente no se forma ninguno → lo
    // pendiente era un mensaje cortado (se perdió un trozo): fuera ya (antes se tragaba lo que venía detrás 5–10 s). opts.kotlin3058: como antes
    // 08-12 (SafeJson.expectsValue): salvo que lo pendiente acabe donde toca un valor —el trozo puede ser un objeto interno que empieza
    // igual que un mensaje: el "b2":{"v":2,…} del saludo—; antes se tiraba la cabeza del saludo y subía el b2 suelto. opts.kotlin3246: como antes
    const pend3059 = this.buffers.get(mac);
    if (!this.opts.kotlin3058 && pend3059 && startsMessageAt(chunk, 0) && (this.opts.kotlin3246 || !expectsValue(pend3059)) && !extractJson(pend3059 + chunk)) {
      this.buffers.delete(mac); this.stats.resyncs3059 = (this.stats.resyncs3059 || 0) + 1;
      this._remLog('WARN', 'REASSEMBLY', 'Mensaje cortado de ' + mac + ' descartado al llegar otro entero (' + pend3059.length + ' car.): resincronizado al momento');
    }
    if (!this.buffers.get(mac)) this.bufSince.set(mac, Date.now());
    let buf = (this.buffers.get(mac) || '') + chunk;
    for (;;) {
      const ex = extractJson(buf);
      if (!ex) break;
      this.radio.log(this.name, 'RX de', fromAddress, ex.json.substring(0, 90));
      this.linkFsm.heard(source === 'gatt_server' ? 's' : 'c', mac, Date.now()); // Kotlin LinkHost.heard: «oído» por ESE enlace
      // Paso 2 (Kotlin PluginRx + linkLpRx): la prueba de vida (`lp` → `lpa`) la atiende SIEMPRE el nativo y no sube a la app
      // (opts.noLpAnswer: un nativo que no la contesta nunca, p. ej. una build anterior; opts.noNativePong —el nombre viene de cuando
      // la prueba de vida era el ping de la app—: un nativo que no contesta nada con la app detrás, la «tablet dormida del todo»)
      const isLp = !this.opts.kotlinPaso1 && LinkLp.looksLike(ex.json);
      const mudo = this.opts.noLpAnswer || (this.opts.noNativePong && (this.appActive === false || this.jsFrozen || this.closedMode));
      if (isLp && !mudo) this._linkLpRx(mac, source, ex.json);
      // Kotlin 3009 nativePong (solo el Kotlin de antes del paso 2, opts.kotlinPaso1): con la app detrás, el nativo contestaba el ping de la app del otro
      if (this.opts.kotlinPaso1 && !this.opts.noNativePong && (this.appActive === false || this.jsFrozen || this.closedMode) && ex.json.length < 400 && ex.json.indexOf('"ping"') >= 0) {
        try { const o = JSON.parse(ex.json); if (o.type === 'ping' && o.pingId) { this.stats.nativePongs = (this.stats.nativePongs || 0) + 1; this._sendChunkedOrSingle(mac, JSON.stringify({ v: 1, type: 'pong', pingId: o.pingId, ts: Date.now(), fromNexoId: String(this.advertisingId || '').toLowerCase(), nb: 1 })); } } catch (e) {}
      }
      // Kotlin 3A (nativeChallenge / SinAppCore): el reto de la bandeja del otro lo contesta siempre el nativo, con la firma de la pareja
      // F-209 (OutboxChallenge.es): atendido, no sube a la app ni avisa. opts.internoSube: el nativo de antes (≤ 3919)
      const isOc = NativePhone.esReto(ex.json);
      if (isOc) { const a = this._retoResp(ex.json); if (a) this._sendChunkedOrSingle(mac, a); }
      // Kotlin 3269 (OutboxBle.heard): con la app dormida o cerrada, lo pendiente de la bandeja de salida sale también por este enlace
      if (!this.opts.noOutboxBle && (this.appActive === false || this.jsFrozen || this.closedMode) && ex.json.length < 6000) this._outboxHeard(mac, ex.json);
      // Kotlin 3012 nativeKx: con la app en segundo plano/congelada o cerrada, el nativo contesta «quién soy» (la tarjeta que le dejó
      // la app, setKxCard) a quien lo pregunta (kx con rq:1); como mucho una vez cada 8 s por conexión
      if (!this.opts.noNativeKx && this.kxCard && (this.appActive === false || this.jsFrozen || this.closedMode) && ex.json.length < 6000 && ex.json.indexOf('"type":"kx"') >= 0 && ex.json.indexOf('"rq":1') >= 0) {
        this._kxCardAt = this._kxCardAt || new Map();
        if (Date.now() - (this._kxCardAt.get(mac) || 0) >= 8000) { this._kxCardAt.set(mac, Date.now()); this.stats.nativeKx = (this.stats.nativeKx || 0) + 1; this._sendChunkedOrSingle(mac, this.kxCard); }
      }
      if (isLp || (isOc && !this.opts.internoSube)) { /* no es un mensaje: ni aviso, ni buzón, ni a la app */ }
      else if (this.loseRx) this.stats.lostRx = (this.stats.lostRx || 0) + 1; // vuelta perdida (setLoseRx): no llega a la app
      else if (this.closedMode) this._closedReceive(fromAddress, ex.json);
      else { this._bgNotify(ex.json, fromAddress); this.emit('onPayloadReceived', { deviceId: fromAddress, content: ex.json, data: ex.json, source, timestamp: Date.now(), reassembled: true }); }
      buf = ex.rest;
      this.bufSince.set(mac, Date.now());
    }
    if (buf) {
      this.buffers.set(mac, buf);
      this.bufTimers.set(mac, setTimeout(() => { this.buffers.delete(mac); this.stats.bufTimeouts = (this.stats.bufTimeouts || 0) + 1; }, 5000));
    } else this.buffers.delete(mac);
  }

  // ---- app cerrada (Kotlin closedReceive + BgInbox.classify; probado en tests/kotlin/BgInboxTest) ----
  // me: mi NEXO ID (Kotlin 2760: lo que llega por Jump para mí → solo aviso)
  // Kotlin bloqueo (24-11, BgInbox.classify + MutedChats.isBlocked): lo de un bloqueado fuera de un grupo → IGNORE (ni buzón, ni aviso,
  // ni llamada, ni ✓✓). blocked: el conjunto de este teléfono (lo da la app con setMutedChats blocked). NEXO_OLD_BLOCK=1: nativo de antes
  static classifyClosed(json, me, blocked, removed, removedGrp, past, comun) {
    const info = NativePhone._classifyRaw(json, me);
    // SEG-R 10 (Kotlin MutedChats.ignores): lo de un grupo, solo de uno mío en el que esté
    const mudo = info.from && ((blocked && blocked.has(info.from)) || (removed && removed.has(info.from))), c = mudo && process.env.NEXO_OLD_BLOCK !== '1' && comun && comun.get(info.from);
    if (c && (info.kind === 'MESSAGE' || info.kind === 'NOTIFY_ONLY')) {
      let suelta = false; try { suelta = JSON.parse(json).type === 'nexo_gcall'; } catch (e) {}
      return (info.group ? c.has(info.group) : suelta && c.size > 0) ? info : { kind: 'IGNORE', from: info.from, msgId: '' };
    }
    // F-90 (Kotlin MutedChats.ignores): lo de un eliminado, igual; lo de un grupo, solo si comparte alguno
    if (removed && (info.kind === 'MESSAGE' || info.kind === 'NOTIFY_ONLY') && removed.has(info.from) && !((info.group || String(json).indexOf('"nexo_gcall"') >= 0) && removedGrp && removedGrp.has(info.from))) return { kind: 'IGNORE', from: info.from, msgId: '' };
    if (process.env.NEXO_OLD_BLOCK !== '1' && blocked && blocked.size && (info.kind === 'MESSAGE' || info.kind === 'NOTIFY_ONLY') && !info.group &&
      info.from && blocked.has(info.from) && String(json).indexOf('"nexo_gcall"') < 0) return { kind: 'IGNORE', from: info.from, msgId: '' };
    // F-90 (Kotlin MutedChats.deEntonces): lo que se escribió en un periodo de bloqueo tampoco cuenta después
    const p = past && past.get(info.from), hm = /^msg_?(1\d{12})/.exec(String(info.msgId || ''));
    if (p && hm && (info.kind === 'MESSAGE' || info.kind === 'NOTIFY_ONLY') && !info.group) for (let i = 0; i + 1 < p.length; i += 2) if (Number(hm[1]) >= p[i] && Number(hm[1]) < p[i + 1] - 10000) return { kind: 'IGNORE', from: info.from, msgId: '' };
    return info;
  }
  // Kotlin SobreOculto (solo si está en el Kotlin): lo que llega por otro teléfono con el remitente oculto dice de quién es por su sello `so`
  _clasifica(json) { const info = this._clasifica0(json); return NativePhone.porPuente() ? this._conPaso(info, json) : info; }
  // Kotlin F-251 (SobreOculto.Paso): lo que trajo un puente para este teléfono y dice de qué contacto es. Solo si está en el Kotlin
  static porPuente() {
    if (NativePhone._porPuente === undefined) NativePhone._porPuente = /fun enteroPorPuente\(/.test(require('fs').readFileSync(require('path').join(__dirname, '../../plugins/nexo-ble/android/src/main/java/com/nexo/ble/BgInbox.kt'), 'utf8'));
    return NativePhone._porPuente;
  }
  _firmaDe(k, f) { return nodeCrypto.createHmac('sha256', k).update('nexo-ack|' + f).digest().subarray(0, 12).toString('base64'); }
  static camposPaso(tipo, id, from, me, q, todo) { return ['msgp', tipo, id, from, me, q === 1 ? 1 : 0, todo.length, nodeCrypto.createHash('sha256').update(todo).digest('hex')].join('|'); }
  _conPaso(info, json) {
    let o; try { o = JSON.parse(json); } catch (e) { return info; }
    const me = String(this.advertisingId || '').toLowerCase(), low = (v) => String(v || '').toLowerCase();
    if (!me) return info;
    if (o.type === 'sx' && low(o.to) === me && o.msgId && o.sh && o.c) {
      for (const [nx, k] of this.ackKeys || []) if (o.sh === this._firmaDe(k, NativePhone.camposPaso('sx', o.msgId, nx, me, o.q, String(o.c))))
        return this.blocked && this.blocked.has(nx) ? { kind: 'IGNORE', from: nx, msgId: '' } : { kind: 'NOTIFY_ONLY', from: nx, msgId: o.msgId, quiet: o.q === 1, what: 'text', paso: { oculto: true, trozo: false } };
      return info;
    }
    if (info.kind !== 'NOTIFY_ONLY' || !info.from || info.dudoso) return info;
    if (o.type === 'chat' && low(o.to) === me) return Object.assign(info, { paso: { oculto: false, trozo: false } });
    if (o.i === 0 && low(o.dt) === me) return Object.assign(info, { paso: { oculto: info.from !== low(o.fr), trozo: true } });
    return info;
  }
  // un mensaje entero de un puente, con su sello bueno: como el que llega directo
  _enteroPorPuente(info, json) { if (info.paso && !info.paso.trozo && this._sealCheck(json, info) === true) info.kind = 'MESSAGE'; }
  _contestaAlPuente(link, info) { // SobreOculto.respuestas
    const l = [], me = String(this.advertisingId || '').toLowerCase();
    if (!info.paso.trozo) l.push(JSON.stringify({ v: 1, type: 'rk', msgId: info.msgId, from: me, re: 1 }));
    if (!info.paso.oculto) { const a = JSON.parse(this._deliveredAckJson(info)); if (a.a) l.push(JSON.stringify(Object.assign(a, { to: info.from }))); }
    l.forEach((j) => { if (/^lan:/.test(link)) this._lanManda(link.slice(4), j); else this._sendChunkedOrSingle(norm(link), j); });
  }
  _clasifica0(json) {
    const x = [this.advertisingId, this.blocked, this.removed, this.removedGrp, this.blockedPast, this.comun];
    const info = NativePhone.classifyClosed(json, ...x);
    if (NativePhone._oculto === undefined) NativePhone._oculto = /SobreOculto\.quien\(o, me\)/.test(require('fs').readFileSync(require('path').join(__dirname, '../../plugins/nexo-ble/android/src/main/java/com/nexo/ble/BgInbox.kt'), 'utf8'));
    if (info.from && (info.kind === 'MESSAGE' || info.kind === 'NOTIFY_ONLY')) return this._sinClave(info, json);
    if (!NativePhone._oculto || info.kind !== 'NOTIFY_ONLY' || info.from) return info;
    const o = JSON.parse(json), me = String(this.advertisingId || '').toLowerCase();
    if (o.type !== 'sx') {
      if (!o.m || !String(o.from || o.fr || '').toLowerCase().startsWith('sx:')) return { kind: 'IGNORE', from: '', msgId: '' };
      for (const [nx, k] of this.ackKeys || []) {
        const f = ['msgo', o.t, o.m, nx, me].concat(['q', 'cl', 'cv'].map((z) => (o[z] === 1 ? 1 : 0))).join('|');
        if (typeof o.so === 'string' && o.so === nodeCrypto.createHmac('sha256', k).update('nexo-ack|' + f).digest().subarray(0, 12).toString('base64')) {
          return this.blocked && this.blocked.has(nx) ? { kind: 'IGNORE', from: nx, msgId: '' } : Object.assign(info, { from: nx });
        }
      }
    }
    if (info.what !== 'call' || (this.sinSello !== false && this._freno(info.msgId))) return info;
    return Object.assign(info, { what: 'text' });
  }
  // Kotlin SobreOculto.sinClave (solo si está en el Kotlin): el ID de alguien que no es un contacto con clave lo puede poner cualquiera
  _sinClave(info, json) {
    if (NativePhone._sinClaveK === undefined) NativePhone._sinClaveK = /SobreOculto\.sinClave\(info, json, me\)/.test(require('fs').readFileSync(require('path').join(__dirname, '../../plugins/nexo-ble/android/src/main/java/com/nexo/ble/BgInbox.kt'), 'utf8'));
    if (!NativePhone._sinClaveK || (this.ackKeys && this.ackKeys.has(info.from))) return info;
    const o = JSON.parse(json), me = String(this.advertisingId || '').toLowerCase(), m = this.miembros && this.miembros.get(info.from);
    if (m && (info.group ? m.g.has(info.group) : /^gcs[0-9a-f]{12}$/.test(String(info.msgId))) && o.s2 &&
      o.sl === nodeCrypto.createHmac('sha256', m.k).update('nexo-ack|msg|' + info.msgId + '|' + info.from + '|' + me).digest().subarray(0, 12).toString('base64') && this._selloMarcas(o, info.from, me, m.k)) return info;
    const llama = info.call || info.what === 'call';
    if (llama && /^nexo_/.test(o.type || '')) return info;
    const suena = !llama || (info.quiet && info.kind === 'NOTIFY_ONLY') || this._freno(info.from + '|' + info.msgId);
    return Object.assign(info, { dudoso: true }, suena ? {} : { call: false, what: 'text' });
  }
  _chatDe(info) { return !info.from || (info.dudoso && this._notifName(info.from) === 'Nexbeat') ? 'nexo_jump' : info.from; } // SobreOculto.chat
  _freno(id) { // SobreOculto.Freno
    const f = this._frenoOculto = this._frenoOculto || { v: [], d: new Map() }, t = Date.now(); if (f.d.has(id)) return f.d.get(id);
    f.v = f.v.filter((x) => t - x < 3600000); const si = f.v.length < 3 && (!f.v.length || t - f.v[f.v.length - 1] >= 60000);
    if (si) f.v.push(t); f.d.set(id, si); return si;
  }
  static _classifyRaw(json, me) {
    let o; try { o = JSON.parse(json); } catch (e) { return { kind: 'IGNORE' }; }
    const NX = /^nx[0-9a-z]{8}$/;
    const from = String(o.from || o.fr || '').toLowerCase();
    me = String(me || '').toLowerCase(); const mine = NX.test(me);
    if (mine && NX.test(String(o.dn || '').toLowerCase()) && String(o.dn).toLowerCase() !== me) return { kind: 'IGNORE' }; // Kotlin 2764
    const what = () => (o.t === 'c' ? (o.cl === 1 ? 'call' : 'text') : (o.tp || 'file'));
    if (o.type === 'chat' && o.msgId && NX.test(from) && !o.to) return { kind: 'MESSAGE', paquete: String((o.payload && o.payload.text) || ''), from, msgId: o.msgId, quiet: o.q === 1, call: o.cl === 1, callEnd: /^cs[0-9a-f]{12}$/.test(String(o.ce || '')) ? o.ce : '', video: o.cv === 1, group: /^gr[0-9a-z]{8}$/.test(String(o.g || '').toLowerCase()) ? String(o.g).toLowerCase() : '' };
    if (mine && o.type === 'chat' && o.msgId && NX.test(from) && String(o.to).toLowerCase() === me) return { kind: 'NOTIFY_ONLY', from, msgId: o.msgId, quiet: o.q === 1, what: 'text' };
    // 3012 (BgInbox.kt): un sobre sellado con id al azar («sx…»: confirmación, clave) no avisa; con q:1 (acción oculta) tampoco. NEXO_OLD_SX=1: nativo de antes (contraprueba)
    if (mine && o.type === 'sx' && o.msgId && String(o.to).toLowerCase() === me) { if (process.env.NEXO_OLD_SX !== '1' && String(o.msgId).indexOf('sx') === 0) return { kind: 'IGNORE', from: '', msgId: '' }; return { kind: 'NOTIFY_ONLY', from: '', msgId: o.msgId, quiet: process.env.NEXO_OLD_SX !== '1' && o.q === 1, what: 'text' }; }
    if (mine && (o.t === 'c' || o.t === 'f') && o.i === 0 && String(o.dt || '').toLowerCase() === me) return { kind: 'NOTIFY_ONLY', from: NX.test(from) ? from : '', msgId: o.m, quiet: o.q === 1, what: what(), video: o.cv === 1 };
    if ((o.type === 'ack' || o.type === 'read_receipt') && o.msgId && !o.to) return { kind: 'RECEIPT', from, msgId: o.msgId };
    if (o.type === 'acks' && NX.test(from) && !o.to && Array.isArray(o.l) && o.l.length) return { kind: 'RECEIPT', from, msgId: '' }; // esperas eternas, punto 4
    if ((o.t === 'c' || o.t === 'f') && o.i === 0 && NX.test(from) && !o.dt) return { kind: 'NOTIFY_ONLY', from, msgId: o.m, quiet: o.q === 1, what: what(), video: o.cv === 1, group: /^gr[0-9a-z]{8}$/.test(String(o.g || '').toLowerCase()) ? String(o.g).toLowerCase() : '' };
    return { kind: 'IGNORE' };
  }
  // MsgNotifier.message + UnreadBook (Kotlin): un aviso por chat; el mismo msgId no avisa dos veces; si ya se avisó en
  // otro chat (el nativo, con quien lo manda) pasa a este (el grupo). flags: { closed, bg }
  _esta(s, mid, de) { return !!s && (de ? s.has(de + '|' + mid) || s.has(mid) : [...s].some((x) => x === mid || x.endsWith('|' + mid))); } // SeenMsgs.esta
  _esNx(c) { return String(c).length === 10 && String(c).startsWith('nx'); }
  _esDe(mid, from) { const c = this.msgChat && this.msgChat.get(String(mid)); return !!c && (!from || !this._esNx(c) || c === String(from || '').toLowerCase()); } // UnreadBook.esDe
  // D-11 (Kotlin MsgNotifier.callaOculto → MutedChats.ocultoCallado): de un chat oculto y cerrado no sale nada; si se eligió, un toque de
  // vibración por mensaje. Se lee del Kotlin: si uno de los avisos no lo mira, aquí tampoco.
  _callaOculto(fun, chat, from, msgId) {
    if (!NativePhone._ocFun) NativePhone._ocFun = {};
    if (NativePhone._ocFun[fun] === undefined) NativePhone._ocFun[fun] = /callaOculto\(/.test((require('fs').readFileSync(require('path').join(__dirname, '../../plugins/nexo-ble/android/src/main/java/com/nexo/ble/MsgNotifier.kt'), 'utf8').split('fun ' + fun + '(')[1] || '').split(/\n    (?:private |internal )?fun |\n    \}/)[0]);
    if (!NativePhone._ocFun[fun] || !this.ocultos) return false;
    const aLaVista = this.appActive !== false && !this.closedMode && !this.jsFrozen;
    const id = [chat, chat === 'nexo_jump' ? from : ''].map((x) => String(x || '').toLowerCase()).find((x) => this.ocultos.has(x) && !(aLaVista && this.ocultosAb && this.ocultosAb.has(x)));
    if (!id) return false;
    if (msgId && this.ocultos.get(id)) { this.vibrados = this.vibrados || new Set(); this.vibrados.add(id + '|' + msgId); }
    return true;
  }
  _postNotif(chatId, name, msgId, text, flags) {
    if (this._callaOculto('mensaje', String(chatId || '').toLowerCase(), flags && flags.from, msgId)) return 0;
    const id = String(chatId || '').toLowerCase(), real = String(msgId), mid = id === 'nexo_jump' && flags && flags.from ? String(flags.from).toLowerCase() + '|' + real : real; // Kotlin MsgNotifier.message
    // Kotlin 3008 (SeenMsgs + MsgNotifier.message dedupe): los avisos que da el NATIVO (app cerrada o en segundo plano) no avisan
    // de un mensaje que el teléfono ya tiene (reenvío); todos los ids avisados quedan apuntados
    if (!this.seenMsgs) this.seenMsgs = new Set();
    // SEG-M5b (Kotlin SeenMsgs.clave): por remitente; lo anotado sin él (de antes) sigue valiendo
    const de = String((flags && flags.from) || (/^gr|^nexo_jump$/.test(id) ? '' : id)).toLowerCase(), sinDe = /^gr/.test(id) && !(flags && flags.from);
    if (flags && (flags.bg || flags.closed) && this._esta(this.seenMsgs, real, de) && !this.opts.noSeenMsgs) { this.seenSkips = (this.seenSkips || 0) + 1; const o = this.notifications.get(id); return o ? o.base + o.ids.size : 0; }
    if (!this.opts.noSeenMsgs && !sinDe) this.seenMsgs.add(de ? de + '|' + real : real);
    if (!this.msgChat) this.msgChat = new Map();
    const prev = this.msgChat.get(mid);
    if (prev && prev !== id && !(this._esNx(prev) && this._esNx(id))) { // UnreadBook: dos contactos con el mismo id son dos mensajes
      const o = this.notifications.get(prev);
      if (o && o.ids.delete(mid) && o.base + o.ids.size <= 0) this.notifications.delete(prev);
    }
    const n = this.notifications.get(id) || { name, ids: new Set(), base: 0, text: '' };
    if (n.ids.has(mid)) { // UnreadBook.refreshText: la app cambia el texto del aviso nativo, sin sonar
      if (text && n.text !== text) { n.text = text; this.notifLog.push(Object.assign({ t: Date.now(), chatId: id, name: n.name, text, count: n.base + n.ids.size, update: true }, flags || {})); }
      return n.base + n.ids.size;
    }
    n.ids.add(mid); n.name = name || n.name; n.text = text || ''; n.posts = (n.posts || 0) + 1;
    if (this.wakeOnMsg !== false) this._wake(); // Kotlin 2765: MsgNotifier.post enciende la pantalla (si se deja en Perfil)
    this.notifications.set(id, n); this.msgChat.set(mid, id);
    n.photo = !!(this.notifAvatars && this.notifAvatars.get(id)); // 3094: MsgNotifier.post pone la foto del contacto si la tiene
    this.notifLog.push(Object.assign({ t: Date.now(), chatId: id, name: n.name, text: text || '', count: n.base + n.ids.size, msgId: real, photo: n.photo }, flags || {}));
    return n.base + n.ids.size;
  }
  // Kotlin 2763 MsgNotifier.incomingCall; ronda 2768 (CallDedupe): un aviso por oferta (mismo remitente y mismo id de la
  // oferta en 2 min: nada; los reenvíos del primer trozo ya no vuelven a sonar, tampoco tras "Rechazar")
  _incomingCall(from, name, video, offerId, flags) {
    // Kotlin MutedChats.grupoDeLlamada (la marca del id de la invitación dice de qué grupo mío es) y mandaLlamada (si es de uno mío, manda el grupo)
    let g = String((flags && flags.grupo) || '').toLowerCase(); if (flags) delete flags.grupo;
    const mg = /^gcs([0-9a-f]{6})([0-9a-f]{6})$/.exec(String(offerId || '')), kg = this.ackKeys && this.ackKeys.get(String(from || '').toLowerCase());
    const lee = (f) => require('fs').readFileSync(require('path').join(__dirname, '../../plugins/nexo-ble/android/src/main/java/com/nexo/ble', f), 'utf8');
    if (NativePhone._ocGr === undefined) { NativePhone._ocGr = /grupoDeLlamada\(offerId/.test(lee('MsgNotifier.kt')); NativePhone._ocMio = /if \(callaLlamada\(from, g\)\) return/.test(lee('MsgNotifier.kt')) && /call\.getString\("grupo"\)/.test(lee('PluginAlerts.kt')); }
    if (!NativePhone._ocMio && this._callaOculto('incomingCall', from)) return;
    let mios = []; try { mios = Object.keys(JSON.parse(this.files.get('nexo_groups.json') || '{}').groups || {}); } catch (e) { }
    if (!g && NativePhone._ocGr && mg && kg) g = [...(this.ocultos ? this.ocultos.keys() : []), ...(NativePhone._ocMio ? mios : [])]
      .find((x) => /^gr/.test(x) && nodeCrypto.createHmac('sha256', kg).update('nexo-ack|gcall|' + mg[1] + '|' + x).digest('hex').slice(0, 6) === mg[2]) || '';
    const gOc = !!(g && this.ocultos && this.ocultos.has(g)), gn = NativePhone._ocMio && g && !gOc ? this._groupName(g) : null;
    if (gOc ? this._callaOculto('callaLlamada', g) : !gn && this._callaOculto('callaLlamada', from)) return;
    const deG = gn && this.ocultos && this.ocultos.has(String(from || '').toLowerCase()) ? g : ''; if (deG) name = gn; // de un oculto, el nombre del grupo
    const f = String(from || '').toLowerCase(), now = Date.now();
    if (!this.callSeen) this.callSeen = new Map();
    for (const [k, t] of this.callSeen) if (now - t > 120000) this.callSeen.delete(k);
    if (offerId) { const k = f + '|' + offerId, seen = this.callSeen.has(k); this.callSeen.set(k, now); if (seen) return; }
    const cn = { from: f, name, video: !!video, offer: offerId || '', at: now, grupo: deG }, k = this._huecoAviso(f);
    const antes = this[k]; if (antes && antes.from !== f) this._missedCall(antes); // F-67: otra llamada ocupa el aviso → la de antes queda perdida
    this[k] = cn; this._wake();
    // Kotlin MsgNotifier: setTimeoutAfter(45000) → deleteIntent → «Llamada perdida» (F-67; el sistema, aunque la app esté cerrada)
    const tt = setTimeout(() => { const h = this._avisoDe(cn.from); if (h && this[h] === cn) { this[h] = null; this._missedCall(cn); } }, this.callRingMs || 45000); if (tt.unref) tt.unref();
    this.notifLog.push(Object.assign({ t: now, chatId: f, name, text: '📞 Llamada entrante', call: true, offer: offerId || '' }, flags || {}));
  }
  // Kotlin ProgramadosHome.toca → MsgNotifier.programado: sonó el despertador de un mensaje programado y la app no lo mandó
  // F-196 (Kotlin AvisoBotonesHome): los botones del aviso. Lo tocado queda en el «disco» del teléfono con su id ya fijado y se avisa a la app si vive
  _pend() { return this.avisoPend || (this.avisoPend = { resp: new Map(), mudos: new Map() }); }
  _avisoToca() { if (!this.jsFrozen) this.emit('onAvisoBoton', {}); }
  // F-233 (Kotlin AvisoLibro.saleSola + AvisoBotonesHome.manda): cerrada, ya; viva y dormida, a los 1,5 s si no la recogió
  _respLl() { return this.respLlaves || (this.respLlaves = new (require('./resp_llaves').RespLlaves)()); }
  _respSola(id) {
    const va = () => {
      const x = this._pend().resp.get(id); if (!x || x.no || x.sale) return;
      const h = this._respLl().sella(x, Date.now(), (nx) => !(this.blocked && this.blocked.has(nx)), (nx, f) => this._linkSign(nx, f)); if (!h) return;
      this.outbox = this.outbox || { items: [] }; this.outbox.items = this.outbox.items.concat(h.items); x.sale = h.entera ? 2 : 1; this.stats.respSola = (this.stats.respSola || 0) + 1;
      this.outboxBlePump();
    };
    if (this.destroyed) va(); else if (this.jsFrozen) setTimeout(va, 1500);
  }
  tocaResponder(chat, t) {
    const n = this.notifications.get(chat), id = (/^gr/.test(chat) ? 'gm' : 'msg') + Date.now() + nodeCrypto.randomBytes(9).toString('hex').slice(0, 9);
    this._pend().resp.set(id, { id, chat, t, at: Date.now(), vistos: n ? Array.from(n.ids) : [] }); this.notifications.delete(chat); this._avisoToca(); this._respSola(id); return id;
  }
  tocaSilenciar(chat, until) {
    const id = 'mu' + Date.now() + nodeCrypto.randomBytes(4).toString('hex'); this._pend().mudos.forEach((x, k) => { if (x.chat === chat) this._pend().mudos.delete(k); });
    this._pend().mudos.set(id, { id, chat, until }); this.muted = this.muted || new Map(); if (until < 0) this.muted.delete(chat); else this.muted.set(chat, until); this._avisoToca();
  }
  tocaProgramado(x) { if (!this._callaOculto('programado', x.chat)) this.notifLog.push({ t: Date.now(), chatId: String(x.chat).toLowerCase(), name: x.name, programado: true }); }
  // Kotlin NetBgHome.requestNotify → MsgNotifier.contactRequest: llegó una solicitud de contacto por internet con la app cerrada o detrás
  tocaSolicitud(from, name) { if (!this._callaOculto('contactRequest', from)) this.notifLog.push({ t: Date.now(), chatId: 'nexo_requests', name, solicitud: true }); }
  // Kotlin F-67 (CallMiss + MsgNotifier.postMissed): aviso «Llamada perdida», uno por contacto y una vez por oferta
  _missedCall(c) {
    if (!c.grupo && this._callaOculto('callaLlamada', c.from)) return;
    this.missed = this.missed || new Map(); this.missTold = this.missTold || new Set();
    const k = c.from + '|' + c.offer; if (c.offer && this.missTold.has(k)) return; if (c.offer) this.missTold.add(k);
    const chat = c.grupo || c.from; this.missed.set(chat, { name: c.name, video: !!c.video }); this.notifLog.push({ t: Date.now(), chatId: chat, name: c.name, missedCall: true, video: !!c.video });
  }
  // F-29 (CallMiss.CABEN): cuántas llamadas suenan a la vez en los avisos del teléfono; se lee del Kotlin (1 = el de antes)
  static avisosLlamada() {
    if (NativePhone._caben === undefined) {
      const lee = (f) => { try { return require('fs').readFileSync(require('path').join(__dirname, '../../plugins/nexo-ble/android/src/main/java/com/nexo/ble', f), 'utf8'); } catch (e) { return ''; } };
      NativePhone._caben = /const val CABEN = 2\b/.test(lee('CallMiss.kt')) && /notify\((CALL_NOTIF_IDS\[|from\.lowercase\(\), CALL_NOTIF_ID, )/.test(lee('MsgNotifier.kt')) ? 2 : 1;
      NativePhone._dosRechazos = /"declined2"/.test(lee('PluginAlerts.kt'));
    }
    return NativePhone._caben;
  }
  // El aviso donde suena la llamada de f (callNotif o callNotif2), o null
  _avisoDe(f) { return this.callNotif && this.callNotif.from === f ? 'callNotif' : this.callNotif2 && this.callNotif2.from === f ? 'callNotif2' : null; }
  // Kotlin CallMiss.ring: el suyo, uno libre o el de la que lleva más tiempo sonando
  _huecoAviso(f) {
    const h = this._avisoDe(f); if (h) return h;
    if (!this.callNotif || NativePhone.avisosLlamada() < 2) return 'callNotif';
    return !this.callNotif2 || this.callNotif2.at < this.callNotif.at ? 'callNotif2' : 'callNotif';
  }
  // Kotlin MsgNotifier.cancelCall: contestada o rechazada (nunca «perdida»); de: solo la de ese contacto (F-29; el nativo de antes, la que hubiera)
  _callAtendida(de) {
    const f = String(de || '').toLowerCase();
    (f && NativePhone.avisosLlamada() > 1 ? [this._avisoDe(f)] : ['callNotif', 'callNotif2']).forEach((h) => {
      const n = h && this[h]; if (!n) return; this[h] = null;
      if (n.offer) (this.missTold = this.missTold || new Set()).add(n.from + '|' + n.offer);
    });
  }
  // Kotlin 3087 (MsgNotifier.cancelCallFor / BgInbox.endsRinging): «colgar» del que llama (ce = id de su oferta) quita el aviso de
  // llamada que suena, si es de ese remitente y de esa oferta
  _callEnded(from, offerId) {
    const f = String(from || '').toLowerCase(), h = this._avisoDe(f), n = h && this[h];
    if (!n || n.from !== f || (n.offer && offerId && n.offer !== offerId)) return false;
    this[h] = null; this.callEndedAt = Date.now(); this._missedCall(n);
    this.notifLog.push({ t: Date.now(), chatId: f, callEnd: true, offer: offerId || '' });
    return true;
  }
  // Lo que el dueño toca en el aviso de llamada (Kotlin: CallDeclineReceiver / intent de Contestar). Ronda 2768: con la
  // oferta; "Rechazar" con la app viva se le entrega ya (onCallAction) y sigue apuntado para cuando suene
  declineFromNotification(de) {
    const n = de ? this[this._avisoDe(de)] : this.callNotif; if (!n) return false;
    this._callAtendida(n.from);
    // Kotlin MsgNotifier.pendingDecline (F-29): el rechazo anterior, de otra persona, no se pierde
    this.pendingDecline2 = NativePhone.avisosLlamada() > 1 && NativePhone._dosRechazos && this.pendingDecline && this.pendingDecline !== n.from ? { declined2: this.pendingDecline, declinedOffer2: this.pendingDeclineOffer } : null;
    this.pendingDecline = n.from; this.pendingDeclineOffer = n.offer || '';
    this._callNo(n.from, n.offer);
    if (!this.closedMode && !this.destroyed) this.emit('onCallAction', { declined: n.from, declinedOffer: n.offer || '' });
    return true;
  }
  answerFromNotification(de) {
    const n = de ? this[this._avisoDe(de)] : this.callNotif; if (!n) return false;
    this._callAtendida(n.from); this.pendingAnswer = n.from; this.pendingAnswerOffer = n.offer || ''; this.overLock = true;
    if (!this.closedMode && !this.destroyed) this.emit('onCallAction', { answer: n.from, answerOffer: n.offer || '' });
    return true;
  }
  // Kotlin 2765 MsgNotifier.wakeScreen: con la pantalla apagada (screenOn === false) se enciende unos segundos
  _wake() { if (this.screenOn === false) this.screenWakes = (this.screenWakes || 0) + 1; }
  // Kotlin 2763 groupName: nombre del grupo (nexo_groups.json)
  _groupName(gid) { if (!gid) return null; try { const g = (JSON.parse(this.files.get('nexo_groups.json') || '{}').groups || {})[gid]; return (g && !g.left && !g.kicked && g.name) || null; } catch (e) { return null; } } // F-218
  // Kotlin 2763 notifyMessage: en un grupo, en el chat del grupo con su nombre
  _notifyMsg(info, flags) {
    if (this._mutedInfo(info)) { this._mencion(info, info.paquete, flags); return; } // Kotlin 3219 (MutedChats.silences): chat o grupo silenciado → sin aviso, salvo una mención (D-1)
    const gname = this._groupName(info.group), who = this._notifName(info.from);
    if (gname) this._postNotif(info.group, gname, info.msgId, who !== 'Nexbeat' ? who + ': ' + (this._textoAviso(info) || 'Mensaje nuevo') : '', Object.assign({}, flags, { from: info.from }));
    else this._postNotif(this._chatDe(info), who, info.msgId, this._textoAviso(info), Object.assign({}, flags, { from: info.from }));
  }
  // D-8 (Kotlin AvisoLector en notifyMessage): el texto del mensaje, si se puede abrir y su chat no lo oculta. Se lee del Kotlin, como _what
  _textoAviso(info) {
    if (NativePhone._lector === undefined) [NativePhone._lector, NativePhone._lectorGrupo] = [/AvisoLector\.conTexto\(/, /AvisoLector\.conTexto\(ctx, info\.from, info\.msgId, info\.paquete, info\.group\)/].map((re) => re.test((require('fs').readFileSync(require('path').join(__dirname, '../../plugins/nexo-ble/android/src/main/java/com/nexo/ble/NexoBlePlugin.kt'), 'utf8').split('internal fun notifyMessage(')[1] || '').split('\n    }')[0]));
    return !NativePhone._lector || (info.group && !NativePhone._lectorGrupo) ? '' : this._abreAviso(info, info.paquete);
  }
  _abreAviso(info, paquete) {
    const a = this.avisos, nx = String(info.from || '').toLowerCase(), chat = info.group || nx;
    if (!paquete || !a || a.all || a.hid.has(chat) || !a.yo || !(a.k || {})[nx]) return '';
    return require('./aviso_descifra').texto(this.files.get('nexo_ratchet.json'), nx, a.yo, info.msgId, paquete, a.k[nx], info.group, this.files.get('nexo_groups.json')) || '';
  }
  // D-8b (Kotlin AvisoLector.largo): lo que llegó en trozos (por Bluetooth, todo mensaje de grupo o de más de 180 letras) y ya está entero en
  // el buzón cambia el texto de su aviso, sin sonar. Solo si el Kotlin lo hace en los dos sitios: al completarse y tras poner el aviso.
  _avisoLargo(info, flags) {
    if (NativePhone._largo === undefined) {
      const lee = (f) => require('fs').readFileSync(require('path').join(__dirname, '../../plugins/nexo-ble/android/src/main/java/com/nexo/ble', f), 'utf8');
      NativePhone._largo = (lee('PluginTrozos.kt').match(/AvisoLector\.largo\(/g) || []).length >= 2 && /AvisoLector\.largo\(/.test((lee('PluginBackground.kt').split('fun NexoBlePlugin.notifyOnly(')[1] || '').split('\n}')[0]);
    }
    if (NativePhone._largo && info.what === 'text' && info.group && this._mutedInfo(info) && !(this.appActive !== false && !this.closedMode)) { // D-1 (AvisoLector.largo → mencion)
      this._mencion(info, require('./aviso_descifra').junta((this.bgInbox || []).map((x) => x.c).filter((c) => parece(c) && JSON.parse(c).m === info.msgId)), flags); return;
    }
    if (!NativePhone._largo || info.what !== 'text' || !this.msgChat || !this.msgChat.has(String(info.msgId)) || this._mutedInfo(info)) return;
    if (this.appActive !== false && !this.closedMode) return;
    const p = require('./aviso_descifra').junta((this.bgInbox || []).map((x) => x.c).filter((c) => parece(c) && JSON.parse(c).m === info.msgId));
    const t = this._abreAviso(info, p), who = this._notifName(info.from), chat = info.group && this._groupName(info.group) ? info.group : String(info.from).toLowerCase();
    if (!t || (info.group && who === 'Nexbeat') || this.msgChat.get(String(info.msgId)) !== chat) return;
    const n = this.notifications.get(chat), x = info.group ? who + ': ' + t : t;
    if (n && n.ids.has(String(info.msgId)) && n.text !== x) { n.text = x; this.notifLog.push(Object.assign({ t: Date.now(), chatId: chat, name: n.name, text: x, count: n.base + n.ids.size, msgId: info.msgId, update: true }, flags)); }
  }
  // D-1 (Kotlin AvisoLector.mencion): lo de un grupo silenciado avisa solo si, abierto, me menciona. Se lee del Kotlin que de verdad lo haga
  _mencion(info, paquete, flags) {
    if (NativePhone._conMencion === undefined) NativePhone._conMencion = /mencion\(ctx, from, msgId, grupo, paquete\)/.test(require('fs').readFileSync(require('path').join(__dirname, '../../plugins/nexo-ble/android/src/main/java/com/nexo/ble/AvisoLector.kt'), 'utf8'));
    const a = this.avisos, nx = String(info.from || '').toLowerCase(), g = info.group, gname = this._groupName(g), who = this._notifName(nx);
    if (!NativePhone._conMencion || !g || !gname || !paquete || (this.sinMn && this.sinMn.has(g)) || (this.blocked && this.blocked.has(nx)) || !a || !a.yo || !(a.k || {})[nx] || who === 'Nexbeat') return;
    const t = require('./aviso_descifra').texto(this.files.get('nexo_ratchet.json'), nx, a.yo, info.msgId, paquete, a.k[nx], g, this.files.get('nexo_groups.json'), a.yo);
    if (t) this._postNotif(g, gname, info.msgId, who + ': ' + (a.all || a.hid.has(g) ? 'Mensaje nuevo' : t), Object.assign({}, flags, { from: info.from }));
  }
  // Kotlin 3219 (MutedChats.silences): el chat del aviso (el grupo si se conoce su nombre, si no quien lo manda) está silenciado
  // hasta una hora futura (o siempre, 0). Las llamadas nunca. NEXO_OLD_MUTE=1: nativo de antes (sin silenciar, contraprueba)
  _mutedInfo(info) {
    if (process.env.NEXO_OLD_MUTE === '1' || !this.muted || !info || info.call || info.what === 'call') return false;
    const chat = (info.group && this._groupName(info.group)) ? info.group : String(info.from || '').toLowerCase();
    const u = chat ? this.muted.get(chat) : undefined;
    const on = u !== undefined && (u === 0 || u > Date.now());
    if (on) this.mutedSkips = (this.mutedSkips || 0) + 1;
    return on;
  }
  _notifName(nx) { const c = this.netBg && (this.netBg.contacts || []).concat(this.netBg.known || []).find((x) => String(x.nx || '').toLowerCase() === nx && x.name); return (c && c.name) || 'Nexbeat'; }
  // F-72 (Kotlin AvisoTexto.oculto en notifyOnly): con el texto oculto (del chat o por el bloqueo de la app) el aviso no dice qué adjunto
  // es. Se lee del Kotlin: sin eso, el gemelo probaría un nativo que no existe. Sin saber el ajuste: oculto.
  _what(info) {
    if (NativePhone._oculta === undefined) NativePhone._oculta = /AvisoTexto\.oculto\(/.test((require('fs').readFileSync(require('path').join(__dirname, '../../plugins/nexo-ble/android/src/main/java/com/nexo/ble/PluginBackground.kt'), 'utf8').split('fun NexoBlePlugin.notifyOnly(')[1] || '').split('\n}')[0]);
    const chat = info.group && this._groupName(info.group) ? info.group : String(info.from || '').toLowerCase(), a = this.avisos;
    if (NativePhone._oculta && (!a || a.all || (chat ? a.hid.has(chat) : a.hid.size > 0))) return '';
    return NativePhone.whatText(info.what);
  }
  static whatText(w) { return ({ image: '📷 Foto', video: '🎥 Vídeo', audio: '🎤 Nota de voz', call: '📞 Llamada entrante', text: '' })[w] ?? '📎 Archivo'; }
  // Kotlin 2760 backgroundNotify: app en segundo plano (puede estar congelada): si a los 4 s la app no avisó, avisa el nativo
  // Kotlin 2A (BgInbox.sealCheck): true / false (tenemos su clave y el sello falta o no cuadra) / null (sin clave)
  _sealCheck(json, info) {
    if (!info || !info.from || (info.kind !== 'MESSAGE' && info.kind !== 'NOTIFY_ONLY')) return null;
    const me = String(this.advertisingId || '').toLowerCase(), k = this.ackKeys && this.ackKeys.get(String(info.from).toLowerCase());
    if (!me || !k) return null;
    let o = null; try { o = JSON.parse(json); } catch (e) { return null; }
    if (info.paso && info.paso.oculto) return true; // F-251: ya comprobado
    const mid = o.msgId || o.m, from = String(o.from || o.fr || '').toLowerCase();
    if (info.paso && info.paso.trozo && o.so) return o.so === this._firmaDe(k, ['msgo', o.t, o.m, from, me].concat(['q', 'cl', 'cv'].map((z) => (o[z] === 1 ? 1 : 0))).join('|'));
    if (!mid || !/^nx[0-9a-z]{8}$/.test(from)) return null;
    const exp = nodeCrypto.createHmac('sha256', k).update('nexo-ack|msg|' + mid + '|' + from + '|' + me).digest().subarray(0, 12).toString('base64');
    const ok = typeof o.sl === 'string' && o.sl === exp && this._selloMarcas(o, from, me, k);
    if (!ok) { this.stats.sealRejected = (this.stats.sealRejected || 0) + 1; this._remLog('WARN', 'BG', 'Mensaje que dice ser de ' + from + ' sin su sello de pareja: descartado'); }
    return ok;
  }
  // Kotlin SelloMarcas.vale: el segundo sello (s2). Solo si el Kotlin lo comprueba (se lee de él, como lanGuarda)
  _selloMarcas(o, from, me, k) {
    if (NativePhone._s2 === undefined) NativePhone._s2 = /&& SelloMarcas\.vale\(/.test(require('fs').readFileSync(require('path').join(__dirname, '../../plugins/nexo-ble/android/src/main/java/com/nexo/ble/BgInbox.kt'), 'utf8'));
    if (!NativePhone._s2) return true;
    const d = (this.ackDesde && this.ackDesde.get(from)) || 0, id = String(o.msgId || o.m), uno = (v) => (Number(v) === 1 ? 1 : 0), low = (v) => String(v || '').trim().toLowerCase();
    if (o.type === 'chat') { const q = low(o.payload && o.payload.senderNexoId); if ((o.v || 1) !== 1 || (q && q !== from)) return false; }
    if (!o.s2) {
      if (!o.msgId && /^H/.test(o.a || '')) return false;
      if (!d) return true;
      if (/^g?cs[0-9a-f]{12}$/.test(id) || /^nexo_/.test(o.type || '') || uno(o.cl) || uno(o.cv) || o.ce || o.cs) return false;
      const h = /^[A-Za-z]{2,6}_?(\d{13})/.exec(id), b = h ? null : /^(?:cc|gsn)([0-9a-z]{8})|^(?:avb|gvb|stm).*([0-9a-z]{8})$/.exec(id), t = h ? Number(h[1]) : b ? parseInt(b[1] || b[2], 36) : null;
      return t === null || t < d;
    }
    const m = o.type === 'chat' && !!o.msgId, huella = m ? nodeCrypto.createHash('sha256').update(String((o.payload && o.payload.text) || '')).digest('hex') : String(o.a || '').split('n')[0];
    const f = ['msg2', m ? 'm' : (o.t || '') + (o.type || ''), m ? o.msgId : o.m || '', from, me, low(m ? o.to : o.dt), uno(o.q), uno(o.cl), uno(o.cv), o.ce || '', o.g || '', o.cs || '', o.tp || '', huella].join('|');
    return o.s2 === nodeCrypto.createHmac('sha256', k).update('nexo-ack|' + f).digest().subarray(0, 12).toString('base64');
  }
  // F-65 (Kotlin frozenKeep/frozenDeliver, por Wi-Fi): se guarda ANTES de la ✓✓ solo si el Kotlin lo hace (se lee de él: sin eso, el gemelo
  // probaría un nativo que no existe). Vuelve a la app al estar a la vista o al abrirse otra vez (load).
  static lanGuarda() {
    if (NativePhone._lanGuarda === undefined) {
      const kt = require('fs').readFileSync(require('path').join(__dirname, '../../plugins/nexo-ble/android/src/main/java/com/nexo/ble/PluginBackground.kt'), 'utf8');
      const l = kt.split('\n').filter((x) => /sendDeliveredAckLan\(lanNx/.test(x));
      NativePhone._lanGuarda = NativePhone.enteraDormida() || l.length === 2 && l.every((x) => /frozenKeep\("lan:\$/.test(x));
    }
    return NativePhone._lanGuarda;
  }
  // F-173 (Kotlin enteroDormida/EnterosDormida): un mensaje entero con la app congelada, guardado y con ✓✓ en cuanto se sabe, y cada copia
  static enteraDormida() {
    if (NativePhone._entera === undefined) {
      const lee = (f) => require('fs').readFileSync(require('path').join(__dirname, '../../plugins/nexo-ble/android/src/main/java/com/nexo/ble', f), 'utf8');
      NativePhone._entera = (lee('PluginBackground.kt').match(/enteroDormida\(link, json, info/g) || []).length === 4 && /if \(t\.entero\) enteros\.llega\(t\)/.test(lee('PluginTrozos.kt'));
    }
    return NativePhone._entera;
  }
  // Kotlin EnterosDormida.clave: lo que ata s2 (texto y marcas), sin la hora ni el número del sobre
  static claveEntera(json) {
    if (NativePhone._claveS2 === undefined) NativePhone._claveS2 = /SelloMarcas\.campos\(org\.json\.JSONObject\(t\.json\)/.test(require('fs').readFileSync(require('path').join(__dirname, '../../plugins/nexo-ble/android/src/main/java/com/nexo/ble/TrozosDormida.kt'), 'utf8'));
    if (!NativePhone._claveS2) return json;
    const o = JSON.parse(json);
    return JSON.stringify([o.type, o.to, o.q, o.cl, o.cv, o.ce, o.g, o.cs, o.tp, o.payload && o.payload.text]);
  }
  // Kotlin F-217: lo dejado a una app que contesta y no confirma, el nativo lo guarda y lo confirma (se lee de él). jsContesta: esa app
  static respaldo() { return /vuelve = \{ t -> /.test(require('fs').readFileSync(require('path').join(__dirname, '../../plugins/nexo-ble/android/src/main/java/com/nexo/ble/PluginTrozos.kt'), 'utf8')); }
  // Kotlin F-273 (ConfirmaDormida.salio): las ✓✓ que mandó la app estando detrás. Se lee de él
  static sinEsperar() { return /confirmado = \{ t -> ConfirmaDormida\.salioDe/.test(require('fs').readFileSync(require('path').join(__dirname, '../../plugins/nexo-ble/android/src/main/java/com/nexo/ble/PluginTrozos.kt'), 'utf8')); }
  _ackApp(c) { if (this.appActive === false && String(c).indexOf('"type":"ack') >= 0) { const l = this._acksApp || (this._acksApp = []); l.push(String(c)); if (l.length > 60) l.shift(); } }
  _enteroDormida(link, json, info, repaso) {
    if (this.appActive !== false || this.closedMode) return;
    const d = this._laDormida(), k = String(info.from).toLowerCase() + '|' + info.msgId + '|' + NativePhone.claveEntera(json);
    if (!repaso || !d.enteros.has(k)) d.llega({ link, json, info, entero: k, repaso });
  }
  // F-37 y F-68 (PluginTrozos.kt): solo si el Kotlin lo hace en cada camino (se lee de él, como lanGuarda)
  static trozosSinApp() {
    if (!NativePhone._trozos) {
      const lee = (f) => { try { return require('fs').readFileSync(require('path').join(__dirname, '../../plugins/nexo-ble/android/src/main/java/com/nexo/ble', f), 'utf8'); } catch (e) { return ''; } };
      const bg = lee('PluginBackground.kt'), tr = lee('PluginTrozos.kt');
      const dormida = /^\s*trozoDormida\(link, /m.test(bg) && /trozosAlVolver\(\)/.test(bg);
      NativePhone._trozos = { integro: (tr.match(/integro = \{ .*buzon\.integro\(/g) || []).length === 2, cerrada: /= trozoCerrada\(deviceId, /.test(bg), dormida, wifi: dormida && /lanNx\?\.let \{ "lan:\$it" \}/.test(bg) && /sendDeliveredAckLan\(it, info\)/.test(tr) };
    }
    return NativePhone._trozos;
  }
  // Kotlin BgInbox.integro + SelloMarcas.entero
  _integro(m, a, n, info) {
    const de = (x) => { if (!parece(x.c)) return null; const o = JSON.parse(x.c); return o.m === m && (o.a || '') === a && o.n === n ? o : null; };
    const l = []; this.bgInbox.forEach((x) => { const o = de(x); if (o && !l[o.i]) l[o.i] = o; });
    const from = String(info.from).toLowerCase(), k = this.ackKeys && this.ackKeys.get(from), p = l[0], d = l.map((o) => o.d).join('');
    const f = p && ['msg3', p.t, m, from, String(this.advertisingId || '').toLowerCase(), a.split('n')[0], d.length, nodeCrypto.createHash('sha256').update(d).digest('hex')].join('|');
    const bien = !!k && !!p && !('ro' in p) && l.every((o) => o.t === p.t) && (p.dt ? p.sh === this._firmaDe(k, NativePhone.camposPaso(p.t, m, from, String(this.advertisingId || '').toLowerCase(), p.q, d)) : p.s3 === nodeCrypto.createHmac('sha256', k).update('nexo-ack|' + f).digest().subarray(0, 12).toString('base64'));
    if (!bien) { this.stats.trozosQuitados = (this.stats.trozosQuitados || 0) + 1; this.bgInbox = this.bgInbox.filter((x) => !de(x)); }
    return bien;
  }
  _trozosBt() {
    const lan = (l) => (/^lan:/.test(l) ? l.slice(4) : '');
    return new TrozosBt({
      porPuente: NativePhone.porPuente(),
      guarda: (l, tr) => { this.bgInbox = this.bgInbox || []; tr.forEach((c) => this.bgInbox.push({ d: l, c, t: Date.now() })); },
      guardados: (m) => (this.bgInbox || []).map((x) => x.c).filter((c) => parece(c) && JSON.parse(c).m === m),
      integro: NativePhone.trozosSinApp().integro ? (m, a, n, info) => this._integro(m, a, n, info) : null,
      manda: (l, j) => { if (lan(l)) this._lanManda(lan(l), j); else this._sendChunkedOrSingle(norm(l), j); },
      entero: (l, info) => { if (lan(l)) this._sendDeliveredAckLan(lan(l), info); else this._sendDeliveredAck(l, info); this._avisoLargo(info, {}); },
    });
  }
  _trozoDormida(link, json, info) {
    const lan = /^lan:/.test(link), k = NativePhone.trozosSinApp();
    if (this.opts.sinTrozosDormida || !(lan ? k.wifi : k.dormida)) return; // sinTrozosDormida = teléfono con una versión anterior a F-37
    this._laDormida();
    const sello = info.kind === 'NOTIFY_ONLY' && this._sealCheck(json, info) === true && (!lan || !!info.paso || link.slice(4) === info.from);
    this._dormida.llega({ link, json, info: info.kind === 'NOTIFY_ONLY' ? info : null, sello });
  }
  _laDormida() {
    if (this._dormida) return this._dormida;
    const tr = this._trozosBt(), enteros = new Set();
    this._dormida = new TrozosDormida((viva) => { if (this.jsFrozen && !this.jsContesta) (this._evalQ = this._evalQ || []).push(viva); else setTimeout(viva, 1); }, (x) => {
      if (this.appActive !== false || this.closedMode) return;
      if (!x.entero) { tr.llega(x.link, x.json, x.info, x.sello); return; }
      if (!enteros.has(x.entero)) { this._frozenKeep(x.link, x.json); enteros.add(x.entero); }
      if (/^lan:/.test(x.link)) this._sendDeliveredAckLan(x.link.slice(4), x.info); else this._sendDeliveredAck(x.link, x.info);
    }, NativePhone.respaldo(), NativePhone.sinEsperar() ? (x) => (this._acksApp || []).some((c) => c.indexOf(x.info.msgId) >= 0) : null);
    this._dormida.enteros = enteros;
    return this._dormida;
  }
  _frozenKeep(dev, json) {
    if (NativePhone.lanGuarda()) (this.bgInbox = this.bgInbox || []).push({ d: dev, c: json, t: Date.now() });
    return true;
  }
  // F-73 (Kotlin LoDado): ¿lo entregado a la app espera en disco a que ella diga que lo guardó? Se lee del Kotlin, como lanGuarda
  static confirma() {
    if (NativePhone._confirma === undefined) {
      const kt = require('fs').readFileSync(require('path').join(__dirname, '../../plugins/nexo-ble/android/src/main/java/com/nexo/ble/NexoBlePlugin.kt'), 'utf8');
      NativePhone._confirma = /@PluginMethod fun rxGuardado\(/.test(kt);
    }
    return NativePhone._confirma;
  }
  _boxTake() {
    const box = (this.bgInbox || []).slice();
    if (!NativePhone.confirma()) this.bgInbox = [];
    return box;
  }
  _boxFin(box, i) { return NativePhone.confirma() && i === box.length - 1 ? { caja: (this._boxBase || 0) + box.length } : {}; }
  _rxGuardado(a) {
    const quedan = new Set((a && a.quedan) || []), sigue = (e) => { try { return quedan.has(JSON.parse(e).id); } catch (x) { return false; } }; // F-125 (LoDado: salvo)
    const quita = (lista, base, tok) => { const n = Math.max(0, Math.min((this[lista] || []).length, (Number(tok) || 0) - (this[base] || 0))); if (n) { const antes = this[lista].length; this[lista] = (quedan.size && lista === 'netBgInbox' ? this[lista].slice(0, n).filter(sigue) : []).concat(this[lista].slice(n)); this[base] = (this[base] || 0) + antes - this[lista].length; } };
    if (a && a.caja) quita('bgInbox', '_boxBase', a.caja);
    if (a && a.red) quita('netBgInbox', '_netBase', a.red);
  }
  _frozenDeliver() {
    if (this.closedMode || !this.bgInbox || !this.bgInbox.length) return;
    const box = this._boxTake(), enteros = enteroDe(box); this._dormida = null;
    box.forEach((x, i) => this.emit('onPayloadReceived', Object.assign({ deviceId: x.d, content: x.c, data: x.c, source: 'frozen', timestamp: x.t, reassembled: true, entero: enteros.has(x.c) }, this._boxFin(box, i))));
  }
  _bgNotify(json, fromAddress, lanNx, datos) {
    if (this.appActive !== false || this.closedMode || this.opts.noBgNotify) return;
    const info = this._clasifica(json);
    if (info.kind === 'IGNORE') this._evidLlega(fromAddress || 'lan:' + lanNx, json); // F-91
    if (!info.msgId && !parece(json)) return;
    if (this._sealCheck(json, info) === false) return; // Kotlin 2A
    this._enteroPorPuente(info, json);
    if (parece(json)) this._trozoDormida(fromAddress || 'lan:' + lanNx, conDatos(json, datos), info); // F-37 y F-68
    if (!info.msgId) return;
    const link = fromAddress || 'lan:' + lanNx, entera = NativePhone.enteraDormida() && !(lanNx && process.env.NEXO_OLD_LANACK);
    // Kotlin 3034: una acción oculta (q:1) no se avisa pero SÍ se confirma (contraprueba: NEXO_OLD_QUIETACK=1, nativo ≤ 3033)
    if (info.quiet) {
      if (info.kind === 'MESSAGE' && info.callEnd) this._callEnded(info.from, info.callEnd); // Kotlin 3087
      if (info.kind === 'MESSAGE' && !info.call && process.env.NEXO_OLD_QUIETACK !== '1' && entera) { this._enteroDormida(link, json, info); this._uptimeTimeout(() => this._enteroDormida(link, json, info, true), 4000); }
      else if (info.kind === 'MESSAGE' && !info.call && process.env.NEXO_OLD_QUIETACK !== '1') this._uptimeTimeout(() => {
        if (this.appActive !== false || this.closedMode) return;
        if (fromAddress) this._sendDeliveredAck(fromAddress, info);
        else if (lanNx && this._frozenKeep('lan:' + lanNx, json)) this._sendDeliveredAckLan(lanNx, info);
      }, 4000);
      return;
    }
    // Kotlin 2965 (#dueño 08-11) con el chat de ese remitente abierto (setActiveChat). opts.openChatRule: 'old' = Kotlin ≤ 3085 (ni
    // aviso NI confirmación, aunque la app lleve horas dormida: el vivo del 14-11); 'new' = Kotlin 3086 (BgNotifyPolicy: el aviso solo
    // se calla en los primeros 15 s en segundo plano; la confirmación sale siempre). Sin la opción, el simulador no mira el chat abierto.
    const rule = this.opts.openChatRule;
    const ac = this.activeChatNx || '';
    const chatOpen = !!rule && !!ac && (String(info.from || '').toLowerCase() === ac || String(info.group || '').toLowerCase() === ac);
    if (chatOpen && rule === 'old') return;
    const bgFor = Date.now() - (this.bgSince || 0);
    const silent = chatOpen && bgFor >= 0 && bgFor < 15000;
    if (info.kind !== 'MESSAGE' && info.kind !== 'NOTIFY_ONLY') return;
    // Kotlin 2763: una llamada suena ya (aviso de llamada del teléfono)
    if (info.call || info.what === 'call') { this._callVia(info, fromAddress, lanNx); if (!silent) this._incomingCall(info.from, this._notifName(info.from), !!info.video, info.msgId, { bg: true }); return; }
    if (info.kind === 'MESSAGE' && entera) this._enteroDormida(link, json, info);
    this._uptimeTimeout(() => {
      // Kotlin M10c (03-12): ya avisado por un TROZO (solo aviso) no frena el mensaje ENTERO que llega luego: se confirma sin avisar otra vez
      const cl = (info.from ? String(info.from).toLowerCase() + '|' : '') + info.msgId, seen = this._esDe(info.msgId, info.from), soloAviso = seen && this._esta(this.bgOnlyIds, String(info.msgId), String(info.from || '').toLowerCase()) && !process.env.NEXO_OLD_BGONLY;
      if (this.appActive !== false || this.closedMode || (seen && !(soloAviso && info.kind === 'MESSAGE'))) return;
      if (info.kind === 'MESSAGE') {
        if (!silent && !seen) this._notifyMsg(info, { bg: true });
        // #87 / dueño 29-10 (2833): al avisar con el JS congelado (el Vivo lo congela y no pudo confirmar), mandar
        // también la confirmación de ENTREGA firmada, para que el emisor vea el ✓✓ sin esperar a que la app vuelva.
        // 3016: si llegó por Wi-Fi local (lanNx), la confirmación vuelve por esa misma conexión Wi-Fi
        if (entera) this._enteroDormida(link, json, info, true);
        else if (fromAddress) this._sendDeliveredAck(fromAddress, info);
        else if (lanNx && !process.env.NEXO_OLD_LANACK && this._frozenKeep('lan:' + lanNx, json)) this._sendDeliveredAckLan(lanNx, info);   // contraprueba: NEXO_OLD_LANACK=1 (nativo ≤ 3015)
      }
      else if (silent) { /* 3086: chat abierto en un parpadeo: sin aviso */ }
      else if (this._mutedInfo(info)) { /* 3219: chat silenciado: sin aviso */ }
      else if (this._groupName(info.group)) { const who = this._notifName(info.from), w = this._what(info); this._postNotif(info.group, this._groupName(info.group), info.msgId, who !== 'Nexbeat' ? who + ': ' + (w || 'Mensaje nuevo') : w, { bg: true, from: info.from }); }
      else this._postNotif(this._chatDe(info), info.from ? this._notifName(info.from) : 'Nexbeat', info.msgId, this._what(info), { bg: true, from: info.from });
      if (info.kind !== 'MESSAGE' && !silent && !this._mutedInfo(info)) { (this.bgOnlyIds = this.bgOnlyIds || new Set()).add(cl); this._avisoLargo(info, { bg: true }); }
    }, 4000);
  }
  // #87 (C1, 2777): confirmación de ENTREGA firmada al emisor (el mensaje ya está a salvo aquí). La usan el modo cerrado
  // (_closedReceive) y, desde 2833, el aviso de respaldo en segundo plano (_bgNotify) con el JS congelado. El emisor
  // deduplica por tipo+id (un ack doble es inofensivo); sin clave de la pareja va sin firma (el emisor proto-2 lo ignora).
  _deliveredAckJson(info) {
    const me = String(this.advertisingId || '').toLowerCase();
    if (!me || !info.from) return null;
    const ack = { v: 1, type: 'ack', msgId: info.msgId, from: me, ts: Date.now() };
    const k = this.ackKeys && this.ackKeys.get(info.from);
    if (k) ack.a = nodeCrypto.createHmac('sha256', k).update('nexo-ack|ack|' + info.msgId + '|' + me + '|' + info.from).digest().subarray(0, 12).toString('base64');
    return JSON.stringify(ack);
  }
  // ---- 3269: la bandeja de salida por Bluetooth (Kotlin OutboxBle + NetOutbox.linkNxOf/bleDue/bleSent; JVM: OutboxBleTest) ----
  static outboxLinkNxOf(json) {
    if (json.length > 6000 || json.charAt(0) !== '{') return null;
    let o; try { o = JSON.parse(json); } catch (e) { return null; }
    const nx = String((o.type === 'lp' || o.type === 'lpa') ? (o.fr || '') : (process.env.NEXO_SIM_KPASO1 && (o.type === 'ping' || o.type === 'pong')) ? (o.fromNexoId || '') : (o.type === 'kx' || o.type === 'ack' || o.type === 'acks' || o.type === 'read_receipt') ? (o.from || '') : '').trim().toLowerCase();
    return /^nx[0-9a-z]{8}$/.test(nx) ? nx : null;
  }
  _outboxLearn(mac, nx) {
    this.outLinkNx = this.outLinkNx || new Map();
    if (!mac || !/^nx[0-9a-z]{8}$/.test(nx) || this.outLinkNx.get(mac) === nx) return false;
    this.outLinkNx.delete(mac); this.outLinkNx.set(mac, nx);
    return true;
  }
  // (Kotlin outBle.ready: como cliente, con sus servicios ya descubiertos. F-93: una llamada aún «connecting» contaba como enlace y el contacto
  // que se fue no se buscaba hasta que esa llamada se rendía)
  _outboxLinkReady(mac) { const cl = this.clients.get(mac); return !!(this.serverConnected.get(mac) || (cl && cl.state === 'connected' && cl.rxReady)); }
  _outboxSendVia(mac, nx) {
    const items = (this.outbox && this.outbox.items) || [], now = Date.now();
    if (!this._outboxLinkReady(mac)) return 0;
    if (!this.opts.noOutboxChallenge && !process.env.NEXO_NO_RETO && !this._outboxChallenge(mac, nx)) return 0; // Kotlin 3A (23-11): reto antes de escribir
    let n = 0;
    for (const x of items) {
      if (x.bt) continue; // F-70: en trozos (abajo)
      if (x.nx !== nx || (x.bleNextAt || 0) > now || (x.chunks || []).some((k) => !k.ok)) continue; // 3281: el aviso de un archivo, solo con sus trozos subidos
      const r = this._sendChunkedOrSingle(mac, x.p);
      if (!r || !r.sent) break;
      x.bleTries = (x.bleTries || 0) + 1;
      x.bleNextAt = now + (x.bleTries <= 5 ? [8000, 16000, 32000, 60000, 120000][x.bleTries - 1] : 300000); // NetOutbox.bleRetryMs
      n++; this.stats.outboxBle = (this.stats.outboxBle || 0) + 1;
      this._remLog('INFO', 'BANDEJA', x.id + ' para ' + nx + ' sale por Bluetooth sin la app');
    }
    return n + require('./trozos_salida').sirve(this, mac, nx, now);
  }
  // Kotlin 3A (OutboxBle.challenge/onAnswer): ¿se puede escribir por este enlace? Sin clave de pareja de ese contacto, sí (como antes)
  _outboxChallenge(mac, nx) {
    this.outProven = this.outProven || new Map(); this.outAsked = this.outAsked || new Map();
    if (this.outProven.get(mac) === nx) return true;
    const key = this.ackKeys && this.ackKeys.get(nx);
    if (!key) { this.outProven.set(mac, nx); return true; }
    const a = this.outAsked.get(mac), now = Date.now();
    if (a && now - a.t < 4000) return false;
    const n = nodeCrypto.randomBytes(16).toString('hex');
    this.outAsked.set(mac, { n, t: now, nx });
    this.stats.outboxChallenges = (this.stats.outboxChallenges || 0) + 1;
    const me = String(this.advertisingId || '').toLowerCase(), sin = !!(this.ackRetos && this.ackRetos.has(nx)); if (sin) this.stats.retosSinNombre = (this.stats.retosSinNombre || 0) + 1;
    this._sendChunkedOrSingle(mac, JSON.stringify(sin ? { v: 1, type: 'oc', n, k: this._retoTag(key, 'oc|' + n + '|' + me + '|' + nx) } : { v: 1, type: 'oc', n, from: me }));
    return false;
  }
  _outboxHeard(mac, json) {
    const said = NativePhone.outboxLinkNxOf(json);
    const fresh = !!said && this._outboxLearn(mac, said);
    const items = (this.outbox && this.outbox.items) || [];
    if (!items.length) return;
    if (json.length < 600 && json.indexOf('"type":"or"') >= 0) {
      let r = null; try { r = JSON.parse(json); } catch (e) {}
      const lnx = this.outLinkNx && this.outLinkNx.get(mac), a = this.outAsked && this.outAsked.get(mac), me = String(this.advertisingId || '').toLowerCase();
      const k = lnx && this.ackKeys && this.ackKeys.get(lnx);
      const exp = k && a ? nodeCrypto.createHmac('sha256', k).update('nexo-ack|or|' + a.n + '|' + lnx + '|' + me).digest().subarray(0, 12).toString('base64') : null;
      if (r && a && exp && r.n === a.n && (r.from === undefined || String(r.from).toLowerCase() === lnx) && r.a === exp) {
        this.outAsked.delete(mac); this.outProven.set(mac, lnx);
        const ms = Date.now() - a.t;
        (this.stats.outboxChallengeMs = this.stats.outboxChallengeMs || []).push(ms);
        this._remLog('INFO', 'BANDEJA', mac + ' es ' + lnx + ' (reto contestado en ' + ms + ' ms)');
        this._outboxSendVia(mac, lnx);
      } else this._remLog('WARN', 'BANDEJA', mac + ' no supo contestar el reto: no se le manda nada');
      return;
    }
    // la ✓✓ firmada con la clave de la pareja retira el mensaje (OutboxBle.signedReceipt)
    let o0 = null; try { o0 = JSON.parse(json); } catch (e) {}
    // esperas eternas, punto 4 (OutboxBle.splitAcks): un paquete «acks» son varios acuses, cada uno con su firma
    const rcpts = o0 && o0.type === 'acks' && Array.isArray(o0.l) ? o0.l.slice(0, 60).filter((x) => x && typeof x.m === 'string').map((x) => ({ type: x.t === 'r' ? 'read_receipt' : 'ack', msgId: x.m, from: o0.from, a: x.a })) : [o0];
    for (const o of rcpts) if (o && (o.type === 'ack' || o.type === 'read_receipt') && o.msgId && o.a) {
      const from = String(o.from || '').toLowerCase(), me = String(this.advertisingId || '').toLowerCase(), k = this.ackKeys && this.ackKeys.get(from);
      const exp = k && me ? nodeCrypto.createHmac('sha256', k).update('nexo-ack|' + o.type + '|' + o.msgId + '|' + from + '|' + me).digest().subarray(0, 12).toString('base64') : null;
      if (exp && exp === o.a && this.outbox.items.some((x) => x.id === o.msgId && x.nx === from)) { this.outbox.items = this.outbox.items.filter((x) => x.id !== o.msgId); (this.outboxConfirmed = this.outboxConfirmed || []).push(o.msgId); }
    }
    const nx = this.outLinkNx && this.outLinkNx.get(mac);
    if (!nx || !this.outbox.items.some((x) => x.nx === nx)) return;
    if (fresh) this.outbox.items.forEach((x) => { if (x.nx === nx) x.bleNextAt = 0; });
    if (o0 && (o0.t === 'ba' || o0.t === 'n') && this.outProven && this.outProven.get(mac) === nx) require('./trozos_salida').oye(this, mac, nx, o0); // F-70
    this._outboxSendVia(mac, nx);
  }
  // el repaso periódico (Kotlin outboxBleTick: cada 10 s con la app fuera de la vista y algo pendiente); el más reciente primero
  outboxBlePump() {
    if (!(this.appActive === false || this.jsFrozen || this.closedMode) || !this.outLinkNx) return 0;
    let n = 0;
    Array.from(this.outLinkNx.entries()).reverse().forEach(([mac, nx]) => { n += this._outboxSendVia(mac, nx); });
    return n;
  }
  // Kotlin OutboxRid.resolve: de lo anunciado (NEXO ID o código rotativo) al NEXO ID del contacto con algo pendiente; null = no se sabe
  _outboxRidResolve(adv) {
    const a = String(adv || '');
    if (/^nx[0-9a-z]{8}$/i.test(a)) return a.toLowerCase();
    if (!/^R[a-z2-7]{9}$/.test(a)) return null;
    const rk = (this.outbox && this.outbox.rk) || {}, epS = Math.max(1, Number(this.outbox && this.outbox.ep) || 900), e = Math.floor(Date.now() / 1000 / epS);
    for (const nx of Object.keys(rk)) { if (!/^[0-9a-f]{64}(,[0-9a-f]{64})?$/.test(rk[nx])) continue; for (const k of rk[nx].split(',')) for (let d = -1; d <= 1; d++) if (ridToken(k, e + d) === a) return nx; } // seguridad 07-12: «v2,v1» (OutboxRid.kt)
    return null;
  }
  // ---- 3271: la bandeja abre ella el enlace (Kotlin OutboxDial + outboxDialStep; JVM: OutboxDialTest) ----
  _outboxSeek() { // NetOutbox.seekNxs
    const s = (this.outbox && this.outbox.seek) || new Map(), t = Date.now();
    s.forEach((until, nx) => { if (until <= t) s.delete(nx); });
    return Array.from(s.keys());
  }
  // F-BTSINRED-c (NetOutbox.nearNxs + NetChange.Salida): mis contactos, solo sin red o con el Wi-Fi 12 s sin salida
  _outboxNear() {
    const sin = this.netType === 'none' || (this.sinSalidaAt > 0 && !!this.wifiNet && Date.now() - this.sinSalidaAt >= 12000);
    return sin && this.outbox && this.outbox.near ? this.outbox.near : [];
  }
  _outboxBusca() { return !!this.outbox && (this.outbox.items.length > 0 || this._outboxSeek().length > 0 || this._outboxNear().length > 0); } // NetOutbox.busca
  _outboxWanting() {
    const items = (this.outbox && this.outbox.items) || [];
    const linked = new Set();
    if (this.outLinkNx) this.outLinkNx.forEach((nx, mac) => { if (this._outboxLinkReady(mac)) linked.add(nx); });
    return new Set(items.map((x) => x.nx).concat(this._outboxSeek(), this._outboxNear()).filter((nx) => !linked.has(nx)));
  }
  // Kotlin linkTrayWants (paso 3): la bandeja nativa como un deseo más de la máquina (solo se repite si cambia)
  _linkTrayWants(set, cerca) {
    if (this.kViejo || this._noMach()) return;
    const sig = Array.from(set).sort().map((nx) => nx + (cerca && cerca.has(nx) ? '~' : '')).join(',');
    if (sig === (this._linkTraySig || '')) return;
    this._linkTraySig = sig;
    const now = Date.now();
    this._linkOut(this.linkFsm.setWants('tray', Array.from(set).map((nx) => (cerca && cerca.has(nx) ? { nx, prio: 1, why: 'sin internet' } : { nx, prio: 3, why: 'bandeja' })), now, 0), now);
  }
  // OutboxDial.scanDue de lo pendiente (o seek): true = toca escanear
  _outboxPendDue(want, now, k) {
    if (!want.size) { if (this._outDial) this._outDial.sig = ''; return false; }
    const sig = Array.from(want).sort().join(',');
    const d = (this._outDial && this._outDial.sig === sig) ? this._outDial : (this._outDial = { sig, scans: 0, nextAt: now + 3000, t0: now, tried: (this._outDial && this._outDial.tried) || new Map() });
    const urgent = ((this.outbox && this.outbox.items) || []).some((x) => want.has(x.nx) && !x.okAt);
    // dueño 06-12 (OutboxDial.CALM_MAX_MS): la búsqueda calmada PARA a los 30 min de la racha; opts.kotlinCalmSigue = la de antes (cada 5 min sin fin)
    if (!urgent && !this.opts.kotlinCalmSigue && now - d.t0 >= 1800000 * k) { this.stats.calmStopped = (this.stats.calmStopped || 0) + 1; return false; }
    if (now < d.nextAt) return false;
    // con prisa gapMs; 3280 + escalón 3: si todo lo de esos contactos ya lo aceptó un relé (o solo se le busca: seek), el calmado
    // (calmGapMs: 30 s ×10, luego 1…9 min y cada 5 min, hasta el tope de 30 min de arriba)
    d.scans++;
    const n = d.scans;
    const gap = urgent ? Math.min(300000, 20000 * Math.pow(2, Math.min(Math.max(n - 1, 0), 4)))
      : n < 10 ? 30000 : n < 19 ? (n - 9) * 60000 : 300000;
    d.nextAt = now + Math.round((4000 + gap) * k);
    return true;
  }
  // F-BTSINRED-c (OutboxDial.cercaNota): la racha de los contactos sin nada pendiente, aparte; no se reinicia antes de 5 min
  _outboxCercaNota(on, now, k) {
    const c = this._outCerca || (this._outCerca = { on: false, off: 0, n: 0, at: 0 });
    if (!on) { if (c.on) { c.on = false; c.off = now; } return c; }
    if (!c.on) { c.on = true; if (!c.at || now - c.off >= 300000 * k) { c.n = 0; c.at = now + 3000 * k; } }
    return c;
  }
  _outboxDialStep() {
    if (this.opts.noOutboxDial || this.opts.noOutboxBle || this.btOff || this.offline) return;
    const now = Date.now(), k = this.opts.outDialScale || 1;
    // dueño 06-12 (Kotlin outDial.restart()): con la app a la vista busca ella; al volver a ocultarse, racha nueva (otros 30 min de calma)
    if (!(this.appActive === false || this.jsFrozen || this.closedMode)) { this._linkTrayWants(new Set()); if (this._outDial) this._outDial.sig = ''; this._outboxCercaNota(false, now, k); return; }
    const want = this._outboxWanting(), fuertes = new Set(((this.outbox && this.outbox.items) || []).map((x) => x.nx).concat(this._outboxSeek()));
    const cerca = new Set(Array.from(want).filter((nx) => !fuertes.has(nx))); // OutboxBle.cerca
    this._linkTrayWants(want, cerca);
    const c = this._outboxCercaNota(cerca.size > 0, now, k);
    if (!want.size) { this._outDial = null; return; }
    const toca = this._outboxPendDue(new Set(Array.from(want).filter((nx) => !cerca.has(nx))), now, k);
    if (!toca && !(cerca.size && now >= c.at)) return;
    if (cerca.size) { c.n++; c.at = now + Math.round((4000 + (c.n < 10 ? 30000 : 300000)) * k); }
    this.stats.outboxVueltas = (this.stats.outboxVueltas || 0) + 1;
    const d = this._outDial || (this._outDial = { sig: '', scans: 0, nextAt: 0, t0: now, tried: new Map() });
    // M1c paso B (Kotlin PluginBackground.outboxDialStep → ScanRunner): la bandeja PIDE su escaneo al único escáner del proceso; lo que se
    // vea se mira cuando de verdad escanee (si entra en uno en marcha, ya; si espera el cupo, cuando el plan lo arranque)
    this._outboxPendD = d;
    this._scanApply(this._hub().request('BANDEJA', 4000, now));
    if (this._hub().dentro('BANDEJA') && !this._outboxSweepT) this._outboxScanStarted();
  }
  _outboxScanStarted() {
    const d = this._outboxPendD; if (!d) return;
    this._outboxPendD = null;
    this.stats.outboxScans = (this.stats.outboxScans || 0) + 1;
    // escaneo filtrado de 4 s (solo anuncios de NEXO: lo que Android entrega con la pantalla apagada) y a conectar con quien se vio
    this._outboxSweepT = setTimeout(() => {
      this._outboxSweepT = null;
      if (this.btOff || this.offline || !(this.appActive === false || this.jsFrozen || this.closedMode)) return;
      const w = this._outboxWanting();
      this.radio.phones.forEach((p) => {
        if (p === this || p.offline || p.btOff || !p.serviceRunning || p.serverUp === false || !this.radio.inRange(this, p)) return;
        // Como el teléfono real (PluginScan → OutboxRid.resolve): el escaneo solo ve lo que el otro ANUNCIA. Con contactos, eso es su
        // código rotativo (R…), no su NEXO ID: se reconoce con la clave de códigos de ese contacto que la app dejó con la bandeja (rk).
        const nx = this._outboxRidResolve(p.advertised()), mac = norm(p.address);
        // Paso 3: con la app solo oculta ya no llama la bandeja: lo visto pasa a la máquina (Kotlin PluginScan → LinkHost.seen) y llama ella
        if (nx && !this.kViejo && !this._noMach()) { this.scanned.add(mac); const t = Date.now(); this._linkOut(this.linkFsm.seen(nx, mac, typeof p.opts.rssi === 'number' ? p.opts.rssi : -50, false, t), t); return; }
        if (!nx || !w.has(nx) || this.clients.has(mac) || this.clients.size >= 7) return;
        if (Date.now() - (d.tried.get(mac) || 0) < 30000) return;
        d.tried.set(mac, Date.now());
        this.scanned.add(mac);
        (this._outDialNx = this._outDialNx || new Map()).set(mac, nx);
        this.stats.outboxDials = (this.stats.outboxDials || 0) + 1;
        this._remLog('INFO', 'BANDEJA', 'hay mensajes pendientes para ' + nx + ' y está cerca: el teléfono abre el enlace Bluetooth sin la app');
        this._connectClient(p, null);
      });
    }, 4000);
  }
  // Kotlin outboxBleTick: cada 10 s con la app fuera de la vista y algo en la bandeja
  _outboxTickStart() {
    if (this._outTick) return;
    this._outTick = setInterval(() => {
      if (!this._outboxBusca()) { if (this._linkTraySig || (this._outCerca && this._outCerca.on)) try { this._outboxDialStep(); } catch (e) {} return; }
      try { this.outboxBlePump(); this._outboxDialStep(); } catch (e) {}
    }, this.opts.outboxTickMs || 10000);
    if (this._outTick.unref) this._outTick.unref();
  }
  _sendDeliveredAck(fromAddress, info) {
    if (info.paso) { if (fromAddress) this._contestaAlPuente(fromAddress, info); return; } // F-251
    if (/^lan:/.test(fromAddress || '')) { this._sendDeliveredAckLan(fromAddress.slice(4), info); return; } // F-69
    const j = fromAddress ? this._deliveredAckJson(info) : null;
    if (j) this._sendChunkedOrSingle(norm(fromAddress), j);
  }
  // Kotlin 3016 sendDeliveredAckLan: solo al MISMO teléfono que lo mandó por esa conexión Wi-Fi (remitente = par de la conexión)
  // Kotlin F-28 (CallReject): por dónde llegó la oferta que suena; al tocar «Rechazar» sale por ahí la ✓✓ de esa oferta con cr = rechazo firmado
  _callVia(info, fromAddress, lanNx) { const f = String(info.from || '').toLowerCase(); (this.callVias = this.callVias || new Map()).set(f + '|' + info.msgId, { fromAddress, lanNx }); } // (una por oferta, como CallReject.vias)
  _callNo(from, offer) {
    const v = this.callVias && this.callVias.get(from + '|' + offer), k = this.ackKeys && this.ackKeys.get(from), me = String(this.advertisingId || '').toLowerCase();
    if (!v || !k || !me) return;
    const o = JSON.parse(this._deliveredAckJson({ from, msgId: offer }));
    o.cr = nodeCrypto.createHmac('sha256', k).update('nexo-ack|call_no|' + offer + '|' + me + '|' + from).digest().subarray(0, 12).toString('base64');
    if (this.callNoFalso) o.cr = o.a; // prueba: alguien pega cr sin la clave
    if (v.fromAddress) this._sendChunkedOrSingle(norm(v.fromAddress), JSON.stringify(o)); else if (v.lanNx) this._sendDeliveredAckLan(v.lanNx, { from, msgId: offer }, JSON.stringify(o));
  }
  _sendDeliveredAckLan(nx, info, json) {
    nx = String(nx || '').toLowerCase();
    if (info.paso) { if (nx) this._contestaAlPuente('lan:' + nx, info); return; } // F-251
    if (!nx || String(info.from || '').toLowerCase() !== nx) return;
    const j = json || this._deliveredAckJson(info);
    if (j) this._lanManda(nx, j);
  }
  _lanManda(nx, j) {
    const peer = this.lanConns && this.lanConns.get(nx), from = this.lan && this.lan.nx;
    if (!j || !peer || !from || !this.wifiNet) return;
    setTimeout(() => { if (peer.wifiNet === this.wifiNet && peer.lanConns && peer.lanConns.get(from) === this) peer._lanLlega(from, j); }, 2);
  }
  // F-91 (Kotlin EvidCaja.llega): solo de un bloqueado con evidencia, 1 a 1 y con su sello; lo repetido, una vez
  _evidLlega(dev, json) {
    if (!this.evid || !this.evid.size) return;
    let o; try { o = JSON.parse(json); } catch (e) { return; }
    const from = String(o.from || o.fr || '').toLowerCase(), yo = String(this.advertisingId || '').toLowerCase(), box = this.evidBox = this.evidBox || [];
    if ((o.g && !(this.comun && this.comun.has(from) && !this.comun.get(from).has(String(o.g).toLowerCase()))) || o.q === 1 || (o.dn && String(o.dn).toLowerCase() !== yo)) return;
    const suyo = () => this.evid.has(from) && this.blocked && this.blocked.has(from) && this._sealCheck(json, { kind: 'MESSAGE', from }) === true;
    let k = '';
    if (o.type === 'chat') { if ((o.to && String(o.to).toLowerCase() !== yo) || !/^E2:/.test(String((o.payload || {}).text || '')) || !suyo()) return; k = 'm|' + from + '|' + o.msgId; }
    else if (o.t === 'c' && !(o.dt && String(o.dt).toLowerCase() !== yo)) {
      const env = dev + '|' + o.m + '|' + (o.a || '') + '|' + o.n; this.evidAb = this.evidAb || new Set();
      if (o.i === 0) { if (!suyo()) return; this.evidAb.add(env); } else if (!this.evidAb.has(env)) return;
      k = 'c|' + env + '|' + o.i;
    } else return;
    if (!box.some((x) => x.k === k)) box.push({ k, d: dev, c: json, ts: Date.now() });
  }
  _closedReceive(fromAddress, json) {
    const info = this._clasifica(json), lan = /^lan:/.test(fromAddress || '') ? fromAddress.slice(4) : null; // F-69
    if (info.kind === 'IGNORE') this._evidLlega(fromAddress, json); // F-91
    if (this._sealCheck(json, info) === false) return; // Kotlin 2A (23-11)
    this._enteroPorPuente(info, json);
    if (parece(json) && NativePhone.trozosSinApp().cerrada) { // F-37 parte 1 (trozoCerrada)
      const solo = info.kind === 'NOTIFY_ONLY';
      const ya = (this._cerrada = this._cerrada || this._trozosBt()).llega(fromAddress, json, solo ? info : null, solo && this._sealCheck(json, info) === true && (!lan || !!info.paso || lan === info.from));
      if (ya && !solo) return;
    }
    this.stats.closedRx = (this.stats.closedRx || 0) + 1;
    if (!this.bgInbox) this.bgInbox = [];
    const notify = (text) => {
      if (info.quiet) return;
      this._postNotif(this._chatDe(info), info.from ? this._notifName(info.from) : 'Nexbeat', info.msgId, text, { closed: true, from: info.from });
    };
    if (info.kind === 'MESSAGE') {
      this.bgInbox.push({ d: fromAddress, c: json, t: Date.now() });
      this._sendDeliveredAck(fromAddress, info);
      if (info.callEnd) this._callEnded(info.from, info.callEnd);
      if (info.call) this._callVia(info, lan ? null : fromAddress, lan);
      if (info.call) this._incomingCall(info.from, this._notifName(info.from), !!info.video, info.msgId, { closed: true }); // Kotlin 3089: video
      else if (!info.quiet) this._notifyMsg(info, { closed: true });
    } else if (info.kind === 'RECEIPT') this.bgInbox.push({ d: fromAddress, c: json, t: Date.now() });
    else if (info.kind === 'NOTIFY_ONLY' && info.what === 'call') { this._callVia(info, lan ? null : fromAddress, lan); this._incomingCall(info.from, this._notifName(info.from), !!info.video, info.msgId, { closed: true }); }
    else if (info.kind === 'NOTIFY_ONLY' && this._mutedInfo(info)) { /* Kotlin 3219: chat silenciado: sin aviso */ }
    else if (info.kind === 'NOTIFY_ONLY' && this._groupName(info.group)) { const who = this._notifName(info.from), w = this._what(info); this._postNotif(info.group, this._groupName(info.group), info.msgId, who !== 'Nexbeat' ? who + ': ' + (w || 'Mensaje nuevo') : w, { closed: true, from: info.from }); }
    else if (info.kind === 'NOTIFY_ONLY') notify(this._what(info));
    if (info.kind === 'NOTIFY_ONLY' && !info.quiet) this._avisoLargo(info, { closed: true });
  }

  // ---- M1c paso B: el único escáner del proceso (Kotlin ScanRunner + ScanHub + ScanPlan; gemelo tests/sim/scan_hub.js) ----
  _hub() { if (!this.scanHub) { const { ScanHub } = require('./scan_hub.js'); this.scanHub = new ScanHub(); } return this.scanHub; }
  _scanApply(acts) {
    for (const x of acts || []) {
      if (x.t === 'start') { this._scanAndroidStart(x.filtrado, x.durMs); return; }
      if (x.t === 'stop') this._scanAndroidStop();
      if (x.t === 'extend') this.scanningUntil = x.hasta;
      if (x.t === 'wake') { clearTimeout(this._scanWakeT); this._scanWakeT = setTimeout(() => { this._scanWakeT = null; this._scanApply(this._hub().tick(Date.now())); }, Math.max(0, x.at - Date.now())); if (this._scanWakeT.unref) this._scanWakeT.unref(); }
    }
    if (!(acts || []).some((x) => x.t === 'wake')) { clearTimeout(this._scanWakeT); this._scanWakeT = null; }
    this._scanEntered();
    this._scanAppTicks();
  }
  // Cada vez que un pedido de la app ENTRA en un escaneo (al arrancar uno o sumándose al que ya hay) queda en calls como 'startScan': es
  // «la búsqueda que pidió la app empieza», lo que las pruebas cuentan (antes cada llamada de la app era un arranque). Los arranques
  // reales de Android, en stats.scans / scanStarts.
  _scanEntered() {
    const h = this._hub(), now = new Set(['USUARIO', 'PRESENCIA', 'CALENDARIO', 'PUENTE'].filter((q) => h.dentro(q)));
    const was = this._scanIn || new Set();
    now.forEach((q) => { if (!was.has(q)) this.calls.push({ name: 'startScan', args: { who: q.toLowerCase(), filtered: true, joined: this._scanJoin !== true } }); });
    this._scanIn = now; this._scanJoin = false;
  }
  // ¿Está dentro del escaneo alguien de la app? (con la app solo de la bandeja, el simulador no le pasa los avisos a la app, como antes)
  _scanForApp() { const h = this._hub(); return ['USUARIO', 'PRESENCIA', 'CALENDARIO', 'PUENTE'].some((q) => h.dentro(q)); }
  _scanAndroidStop() {
    const was = this.scanningUntil > 0;
    this.scanningUntil = 0; this.scanned.clear(); clearInterval(this._scanTick); this._scanTick = null; this._scanTickFn = null;
    if (was && !this.destroyed) { this.emit('onScanState', { on: false, piden: [] }); this.emit('onScanStopped', { reason: 'plan' }); }
  }
  _scanAndroidStart(filtered, durMs) {
    const self = this, hub = this._hub(), quien = hub.foto(Date.now()).ultimoQuien.toLowerCase(), forApp = this._scanForApp();
    const a = { filtered: !!filtered, durationMs: durMs, who: quien };
    this._scanIn = new Set(); this._scanJoin = true; // un arranque nuevo: quien esté dentro, entra ahora (_scanEntered)
    if (hub.dentro('BANDEJA')) this._outboxScanStarted();
    if (self.btOff) { this._scanApply(hub.btOff(Date.now())); return; }
    (function () {
        self.scanned.clear(); // Kotlin startScan: scannedDevices.clear()
        // Android 8.1+: con la pantalla apagada un escaneo sin filtro no entrega resultados
        // Android: más de 5 startScan en 30 s => el sistema no entrega resultados (sin error). Cuenta TODOS los arranques del proceso.
        const now = Date.now();
        self.scanStarts = (self.scanStarts || []).filter((t) => now - t < 30000);
        self.scanStarts.push(now);
        self.stats.scans = (self.stats.scans || 0) + 1;
        self.stats.scanMax30 = Math.max(self.stats.scanMax30 || 0, self.scanStarts.length);
        self._scanTickFn = null;
        if (self.appActive === false && !(a && a.filtered)) { self.stats.screenOffScans = (self.stats.screenOffScans || 0) + 1; return; }
        // Build 2838 (prueba de concierto/VOPR): inyección de fallo — un código de onScanFailed en cola (3/5/6…). No
        // entrega resultados; la app debe recuperarse con backoff. Opt-in (solo si el test llena scanFailQueue).
        if (self.scanFailQueue && self.scanFailQueue.length) {
          const code = self.scanFailQueue.shift();
          self.stats.scanFails = (self.stats.scanFails || 0) + 1;
          setTimeout(() => { self.scanningUntil = 0; self._scanTickFn = null; self.emit('onScanFailed', { errorCode: code }); self._scanApply(self._hub().failed(code, Date.now())); }, 20); // Kotlin ScanRunner.cb.onScanFailed
          return;
        }
        if (self.opts.scanThrottle && self.scanStarts.length > 5) {
          self.stats.throttledScans = (self.stats.throttledScans || 0) + 1;
          // Algunos Android SÍ avisan del throttle con onScanFailed(6); otros NO (silencioso, Nordic #18). Opt-in.
          if (self.opts.scanFailOnThrottle) setTimeout(() => { self.scanningUntil = 0; self.emit('onScanFailed', { errorCode: 6 }); self._scanApply(self._hub().failed(6, Date.now())); }, 20);
          return;
        }
        // Como Android (NexoBlePlugin.onScanResult, SCAN_DEBOUNCE_MS = 1 s): mientras dura el escaneo, el mismo
        // teléfono se vuelve a avisar cada segundo con lo que anuncie entonces (p.ej. pasa de código rotativo a NEXO ID)
        // 23-11 (multitud, ScanBook.kt): con opts.scanBatch los avisos del escaneo llegan como en una multitud real, juntos en una
        // tanda (onDevicesFound { list }), los de mejor señal primero; sin ella, sueltos como siempre (onDeviceFound)
        const scanEmit = (ev) => {
          if (!self.opts.scanBatch) return self.emit('onDeviceFound', ev);
          (self._scanQ = self._scanQ || []).push(ev);
          if (self._scanQT) return;
          self._scanQT = setTimeout(() => { self._scanQT = null; const l = self._scanQ.sort((x, y) => (y.rssi || 0) - (x.rssi || 0)); self._scanQ = []; self.stats.scanBatches = (self.stats.scanBatches || 0) + 1; self.stats.scanBatchMax = Math.max(self.stats.scanBatchMax || 0, l.length); self.emit('onDevicesFound', { list: l }); }, 60);
        };
        const tick = () => {
          self.radio.phones.forEach((p) => {
            if (p === self || p.offline || !p.serviceRunning || !p.advertisingId || !self.radio.inRange(self, p)) return;
            if (self.opts.scanMiss && Math.random() < self.opts.scanMiss) { self.stats.scanMisses = (self.stats.scanMisses || 0) + 1; return; }
            // El nombre del teléfono va en la respuesta al escaneo solo si es visible (Kotlin 2755)
            const adv = p.advertised();
            (self.radio.airAds = self.radio.airAds || []).push({ by: p.name, adv, visible: p.advertisedVisible(), t: Date.now() });
            // (noAdvName: como en los teléfonos reales, el anuncio no trae el nombre y el nativo pone "Unknown")
            // 3012 (registro del teléfono de Marcos, 11-11): cada teléfono anuncia además por una dirección de LARGO ALCANCE (LE Coded)
            // con el mismo código; opts.codedCopy la modela y aquí llega ANTES que la normal (el orden real es arbitrario; este es el malo)
            const ev = { deviceId: p.address, name: p.opts.noAdvName ? 'Unknown' : (p.advertisedVisible() ? p.name : ''), rssi: typeof p.opts.rssi === 'number' ? p.opts.rssi : -50, nexoId: adv };
            self.scanned.add(norm(p.address)); // Kotlin onScanResult: scannedDevices[macNorm] = device
            if (!self.kViejo && !self._noMach() && self._outboxBusca()) { const who = self._outboxRidResolve(adv); if (who) { const t = Date.now(); self._linkOut(self.linkFsm.seen(who, norm(p.address), ev.rssi, false, t), t); } }
            if (p.opts.codedCopy && !self.opts.noCodedScan) {
              scanEmit({ deviceId: codedAddr(p.address), name: 'Unknown', rssi: ev.rssi, nexoId: adv, coded: true });
              if (!p.opts.codedOnly) setTimeout(() => scanEmit(ev), p.opts.codedLeadMs || 350); // F-17 S4: codedLeadMs = la normal tarda más en llegar // codedOnly: el anuncio normal no llega (lejos: solo alcanza el de largo alcance)
            } else scanEmit(ev);
          });
          // Build 2838: RUIDO de multitud (anunciantes NO-NEXO: pulseras, beacons, otros teléfonos). El filtro del
          // controlador (ScanFilter manufacturer-data NEXO) los descarta → solo se entregan si el escaneo va SIN filtro.
          // Modela la palanca nº1 del concierto: con filtro, el ruido NUNCA llega a la app (sin tormenta de callbacks).
          if (!(a && a.filtered) && self.radio && self.radio.noiseAds && self.radio.noiseAds.length) {
            self.radio.noiseAds.forEach((n) => {
              self.stats.noiseDelivered = (self.stats.noiseDelivered || 0) + 1;
              scanEmit({ deviceId: n.address, name: n.name || 'Unknown', rssi: n.rssi || -70 });
            });
          }
        };
        self._scanTickFn = tick; // los avisos a la app: _scanAppTicks (mientras haya alguien de la app dentro del escaneo)
    })();
    clearInterval(this._scanTick); this._scanTick = null;
    this.scanningUntil = Date.now() + durMs;
    this._scanApply(hub.started(Date.now()));
    if (!this.destroyed) this.emit('onScanState', { on: true, piden: hub.foto(Date.now()).piden.split(',').filter(Boolean).map((q) => q.toLowerCase()) });
  }
  _scanAppTicks() {
    if (!(this.scanningUntil > Date.now()) || !this._scanForApp() || this._scanTick || !this._scanTickFn) return;
    const fn = this._scanTickFn;
    setTimeout(() => { if (this._scanTickFn === fn) fn(); }, 80);
    this._scanTick = this.opts.scanRepeat === false ? true : setInterval(() => { if (!(this.scanningUntil > Date.now()) || !this._scanForApp() || this._scanTickFn !== fn) { clearInterval(this._scanTick); this._scanTick = null; return; } fn(); }, 1000);
  }

  // 3082 (realme 13-11 18:55): Bluetooth APAGADO en este teléfono (no solo lejos): isBluetoothEnabled → enabled:false, escanear
  // falla («Bluetooth desactivado», como el Kotlin), ningún enlace, y el aviso onBluetoothStateChanged (registerBluetoothStateReceiver).
  // silent (3250): como el Kotlin real, al apagarse cierra sus enlaces SIN un onDeviceDisconnected por cada uno (el otro sí lo ve)
  setBt(on, silent) {
    this.btOff = !on;
    this._scanApply(on ? this._hub().btOn(Date.now()) : this._hub().btOff(Date.now())); // M1c paso B: Kotlin ScanRunner.btOn/btOff
    if (!on) this._scanAndroidStop();
    this.setOffline(!on, !!silent);
    { const now = Date.now(); this._linkOut(on ? this.linkFsm.btOn(now) : this.linkFsm.btOff(now), now); } // Kotlin PluginBtState: LinkHost.btOff / btOn
    if (!this.destroyed) this.emit('onBluetoothStateChanged', { state: on ? 'on' : 'off', enabled: !!on });
  }

  // ---- fuera de alcance (simula alejarse) ----
  setOffline(off, silent) {
    this.offline = off;
    if (!off) return;
    this.radio.phones.forEach((p) => {
      if (p === this) return;
      const drop = (holder, otherAddr) => { if (!silent) holder.emit('onDeviceDisconnected', { deviceId: otherAddr }); holder.buffers.delete(norm(otherAddr)); holder.bin.reset(norm(otherAddr)); };
      p._dropLinkLater(norm(this.address), this.address, norm(this.initAddress), this.initAddress);
      if (this.clients.has(norm(p.address))) { this.clients.delete(norm(p.address)); drop(this, p.address); }
      if (this.serverConnected.has(norm(p.initAddress))) { this.serverConnected.delete(norm(p.initAddress)); this.serverNotif.delete(norm(p.initAddress)); drop(this, p.initAddress); }
    });
  }

  // ---- conexión ----
  _connectClient(peer, call) {
    const macNorm = norm(peer.address);
    const cl0 = { state: 'connecting', peer, rxReady: false };
    this.clients.set(macNorm, cl0);
    setTimeout(() => {
      const cl = this.clients.get(macNorm);
      if (!cl || cl !== cl0) return; // el intento se soltó (o es otro) mientras estaba en el aire
      cl.state = 'connected';
      this.reconnAttempts.delete(macNorm);
      if (call) call.resolve({ connected: true, alreadyConnected: false, deviceId: peer.address });
      this.emit('onDeviceConnected', { deviceId: peer.address, direction: 'outgoing', role: 'client', servicesReady: false });
      // Lado servidor del otro teléfono (solo si su servidor GATT está abierto)
      if (peer.serverUp !== false) {
        peer.serverConnected.set(norm(this.initAddress), this);
        peer.emit('onDeviceConnected', { deviceId: this.initAddress, direction: 'incoming', role: 'server', servicesReady: true });
      }
      // onServicesDiscovered -> requestMtu + escritura CCCD
      setTimeout(() => {
        if (this.clients.get(macNorm) !== cl) return;
        if (peer.serverUp === false) {
          // Kotlin: "NEXO service not found" -> onConnectionFailed; la conexión GATT queda abierta sin rx
          // (salvo que el Kotlin la cierre: opts.closeOnNoService)
          this.emit('onConnectionFailed', { deviceId: peer.address, reason: 'NEXO service not found' });
          if (this.opts.closeOnNoService) {
            if (!this._noMach()) { const nowS = Date.now(); this._linkOut(this.linkFsm.services(macNorm, false, nowS), nowS); } // Kotlin closeClientWithoutService: LinkHost.services(…, false)
            this.clients.delete(macNorm); peer.serverConnected.delete(norm(this.initAddress));
            this.emit('onDeviceDisconnected', { deviceId: peer.address, reason: 'no_service' });
          }
          return;
        }
        cl.rxReady = true;
        // Kotlin PluginGatt.kt (onServicesDiscovered → requestMtu → onMtuChanged → startNotifications): el MTU se negocia ANTES de avisar
        // «servicios listos» y de vaciar la cola pendiente (processPendingMessages). Aquí la cola salía con el MTU aún sin apuntar (23:
        // 20 bytes por trozo): tres kx de 2,4 KB eran ~360 trozos (14 s) por delante de la prueba de vida, y el enlace recién hecho se
        // cortaba por «sin_respuesta» a mitad de «Agregar» (resumeciego.js, 30-11). Y como en el teléfono (una operación GATT a la vez:
        // la escritura del CCCD va delante), lo que se escribe en este hueco sale al aire DESPUÉS de la suscripción (`cl.held`): si
        // llegara antes, el otro aún no puede contestar por este enlace y su respuesta se pierde.
        this.mtu.set(macNorm, this.opts.mtu || 512);
        cl.held = [];
        const release = () => { const h = cl.held; cl.held = null; if (h && this.clients.get(macNorm) === cl) h.forEach(([ch, tg]) => this._air(this.initAddress, cl.peer, ch, 'gatt_server', tg)); };
        this.emit('onServicesReady', { deviceId: peer.address, servicesReady: true });
        this._flushPending(macNorm);
        const finishSetup = () => {
          if (this.clients.get(macNorm) !== cl) return;
          const mtu = this.opts.mtu || 512;
          this.mtu.set(macNorm, mtu); peer.mtu.set(norm(this.initAddress), mtu);
          peer.serverNotif.set(norm(this.initAddress), true);
          cl.notif = true; cl.mtu = mtu; peer.srvMtu.set(norm(this.initAddress), mtu); peer._linkSyncSoon(); // paso 1: suscripción y MTU de CADA enlace
          this.emit('onNotificationsEnabled', { deviceId: peer.address, notificationsEnabled: true });
          release();
          // Kotlin 3271 outboxDialed: el enlace lo abrió la bandeja de salida → es de ese contacto y lo suyo sale ya
          const dnx = this._outDialNx && this._outDialNx.get(macNorm);
          if (dnx) { this._outDialNx.delete(macNorm); this._outboxLearn(macNorm, dnx); this._outboxSendVia(macNorm, dnx); }
        };
        // Paso 2: el otro tiene el PROCESO congelado: su radio aceptó la conexión y el MTU, pero nadie contesta la suscripción (la
        // escritura del descriptor la tiene que responder su app). El enlace se queda a medias y el sistema lo tumba al vencer el
        // plazo de la transacción (30 s en Android; opts.attTimeoutMs). Si se descongela antes, la suscripción termina entonces.
        if (peer.procFrozen) {
          const mtuF = this.opts.mtu || 512;
          this.mtu.set(macNorm, mtuF); cl.mtu = mtuF; this._linkSyncSoon();
          release(); // (el nativo no espera la respuesta del CCCD para escribir: sale ya, aunque nadie conteste)
          const t0 = Date.now(), wait = this.opts.attTimeoutMs || 30000;
          const iv = setInterval(() => {
            if (this.clients.get(macNorm) !== cl) { clearInterval(iv); return; }
            if (!peer.procFrozen) { clearInterval(iv); finishSetup(); return; }
            if (Date.now() - t0 < wait) return;
            clearInterval(iv);
            this.stats.attTimeouts = (this.stats.attTimeouts || 0) + 1;
            this.clients.delete(macNorm); peer.serverConnected.delete(norm(this.initAddress)); peer.serverNotif.delete(norm(this.initAddress));
            peer.emit('onDeviceDisconnected', { deviceId: this.initAddress });
            this.emit('onDeviceDisconnected', { deviceId: peer.address, status: 22 });
            this._clientAutoReconnect(macNorm, peer);
          }, 200);
          return;
        }
        setTimeout(finishSetup, 40);
      }, 40);
    }, 60);
  }

  // 3167b — Kotlin startAutoReconnect (GattClientCallback STATE_DISCONNECTED): el NATIVO vuelve a abrir solo un enlace de cliente
  // que cortó el otro, a los [exp/2, exp] ms (exp = 3 s · 2^intentos, máx. 30 s; hasta 10 intentos), pero solo si la dirección
  // sigue en scannedDevices (escaneo en curso). disconnectDevice sobre esa dirección cancela los reintentos (reconnectTimers).
  // (Por ahora solo lo dispara el corte desde el servidor del otro: disconnectDevice con server:true.)
  _clientAutoReconnect(macNorm, peer) {
    if (!this.kViejo) return; // paso 3: el nativo ya no reabre por su cuenta; decide la máquina (LinkDial)
    const n = this.reconnAttempts.get(macNorm) || 0;
    if (n >= 10) return;
    this.reconnAttempts.set(macNorm, n + 1);
    const exp = Math.min(3000 * Math.pow(2, Math.min(n, 4)), 30000), delay = exp / 2 + Math.random() * exp / 2;
    clearTimeout(this.reconnTimers.get(macNorm));
    this.reconnTimers.set(macNorm, setTimeout(() => {
      this.reconnTimers.delete(macNorm);
      if (this.btOff || this.offline) return;
      if (!this.scanned.has(macNorm)) { this.stats.reconnNoCache = (this.stats.reconnNoCache || 0) + 1; return; } // «No hay device cacheado»
      if (this.clients.has(macNorm)) return;
      if (peer.offline || !this.radio.inRange(this, peer) || peer.serverUp === false) return this._clientAutoReconnect(macNorm, peer); // 133 → otro intento
      this.stats.nativeReconnects = (this.stats.nativeReconnects || 0) + 1;
      this._connectClient(peer, null);
    }, delay));
  }

  _flushPending(macNorm) {
    const q = this.pendingQueue.get(macNorm);
    if (!q) return;
    this.pendingQueue.delete(macNorm);
    q.forEach((m) => this._sendChunkedOrSingle(macNorm, m));
  }

  // Paso de un archivo grande de disco a disco (bytes/s) con avisos de progreso; alive() falso = se corta
  // G (11-12, Kotlin BigNet con `from` + bigCancel): from = lo que el otro ya tenía (se manda solo el resto); si se corta, el otro guarda
  // lo que llegó (peer.bigPartial, como el .part de BigNet.receive) y bigCancel corta el envío en curso (this.bigActive)
  _bigPush(peer, b, id, bps, alive, call, extra, code, from) {
    const total = b.parts.reduce((n, x) => n + x.length, 0) + b.parts.length * 33;
    const t0 = Date.now(), off = from > 0 && from < total ? from : 0;
    peer.big = peer.big || new Map();
    this.bigActive = this.bigActive || new Map();
    const me = { cancelled: false };
    this.bigActive.set(id, me);
    this.stats.bigFrom = (this.stats.bigFrom || []).concat([off]);
    const tick = () => {
      const sent = Math.min(total, off + Math.round((Date.now() - t0) / 1000 * bps));
      if (me.cancelled || !alive()) {
        if (this.bigActive.get(id) === me) this.bigActive.delete(id);
        peer.bigPartial = peer.bigPartial || new Map(); peer.bigPartial.set(id, sent);
        this.stats.bigSentBytes = (this.stats.bigSentBytes || 0) + (sent - off);
        peer.emit('onBigDone', { id, dir: 'in', ok: false, error: 'conexión cortada (' + sent + ' de ' + total + ' bytes)' });
        this.emit('onBigDone', { id, dir: 'out', ok: false, error: me.cancelled ? 'cancelado' : 'Broken pipe' });
        return call.reject(me.cancelled ? 'Envío cancelado' : 'Envío fallido: Broken pipe', me.cancelled ? 'BIG_CANCELLED' : (code || 'BIG_SEND'));
      }
      this.emit('onBigProgress', { id, dir: 'out', bytes: sent, total });
      peer.emit('onBigProgress', { id, dir: 'in', bytes: sent, total });
      if (sent < total) return setTimeout(tick, 400);
      if (this.bigActive.get(id) === me) this.bigActive.delete(id);
      if (peer.bigPartial) peer.bigPartial.delete(id);
      peer.big.set(id, { key: b.key, parts: b.parts, done: true });
      this.stats.bigSent = (this.stats.bigSent || 0) + total;
      this.stats.bigSentBytes = (this.stats.bigSentBytes || 0) + (total - off);
      peer.emit('onBigDone', { id, dir: 'in', ok: true, error: '' });
      this.emit('onBigDone', { id, dir: 'out', ok: true, error: '' });
      call.resolve(Object.assign({ ok: true, bytes: total }, extra || {}));
    };
    setTimeout(tick, 50);
  }

  advertisedVisible() { return !this.ridKey || Date.now() < (this.ridVisibleUntil || 0); }
  advertised() {
    if (!this.advertisingId) return null;
    if (this.advertisedVisible()) return this.advertisingId;
    // F-206: el código lo cambia un reloj que solo corre despierto; dormido se queda el último en el aire, salvo que la alarma de vigilancia lo
    // renueve (se lee del Kotlin). Es inexacta: Android la puede retrasar hasta 3/4 del plazo
    const e = Date.now() / 1000 / this.ridEpochS;
    if (!this.cpuAsleep || !this._ridEp || this._ridDe !== this.ridKey) { this._ridEp = Math.floor(e); this._ridDe = this.ridKey; }
    else if (NativePhone.ridAlarma()) this._ridEp = Math.max(this._ridEp, Math.floor(e - 0.75));
    return ridToken(this.ridKey, this._ridEp);
  }
  static ridAlarma() {
    if (NativePhone._ridAl === undefined) { const lee = (f) => require('fs').readFileSync(require('path').join(__dirname, '../../plugins/nexo-ble/android/src/main/java/com/nexo/ble', f), 'utf8'); NativePhone._ridAl = /renuevaCodigo\(/.test(lee('NexoRestartReceiver.kt')) && /hastaCambio\(\)/.test(lee('NexoRestartReceiver.kt')); }
    return NativePhone._ridAl;
  }

  // F-30: baja el grupo de Wi-Fi Direct preparado (si lo hay) y lo devuelve; montado = ya estaba listo
  _wdPrepOff() {
    const p = this.wdPrep; if (!p) return null;
    this.wdPrep = null; clearTimeout(p.t);
    return Object.assign(p, { montado: this.radio.wdGroups.delete(p.ssid) });
  }
  _resolveMac(raw) {
    const t = classify(raw);
    if (t === 'nxid') {
      // Kotlin quickScanForNexoId: solo lo encuentra si anuncia su NEXO ID ahora (no con código rotativo)
      const p = this.radio.phones.find((x) => x !== this && x.advertised() && x.advertised().toLowerCase() === String(raw).trim().toLowerCase());
      return p ? norm(p.address) : null;
    }
    return norm(raw);
  }

  // ---- API del plugin (nombres = @PluginMethod de Kotlin) ----
  plugin() {
    const self = this;
    // opts.pluginThread = ms por MB: como Capacitor, todas las llamadas en UN hilo y en fila; guardar/leer un
    // archivo lo ocupa según su tamaño (en el teléfono: escribir/leer + cifrar). opts.ioOffThread: Kotlin 2721+,
    // los archivos van en sus propios hilos (adjuntos aparte) y no hacen esperar a sendMessage.
    const FILE_OPS = { saveToFile: 1, loadFromFile: 1, deleteFile: 1 };
    const lane = (name, args) => {
      if (!FILE_OPS[name] || !self.opts.ioOffThread) return 'plugin';
      return /^nexo_(att|relay)_/.test(String(args.filename || '')) ? 'io_big' : 'io_small';
    };
    const cost = (name, args) => {
      if (!FILE_OPS[name]) return 0;
      const len = name === 'saveToFile' ? String(args.content || '').length : String(self.files.get(args.filename) || '').length;
      return 1 + (len / 1e6) * self.opts.pluginThread;
    };
    self.lanes = self.lanes || {};
    const wrap = (name, fn) => (args = {}) => {
      self.calls.push({ name, args: JSON.parse(JSON.stringify(args || {})) });
      const run = (resolve, reject) => {
        const call = { resolve, reject: (msg, code) => { const e = new Error(msg); e.code = code; reject(e); }, getInt: (k) => (args && typeof args[k] === 'number' ? args[k] : null), getString: (k) => (args && typeof args[k] === 'string' ? args[k] : null), getBoolean: (k, d) => (args && typeof args[k] === 'boolean' ? args[k] : d) };
        try { fn(call, args || {}); } catch (e) { reject(e); }
      };
      // proceso congelado (setProcFrozen): lo que el JS pida al nativo se queda parado hasta que el proceso vuelve
      if (self.procFrozen) return new Promise((resolve, reject) => { (self._frozenCalls = self._frozenCalls || []).push(() => run(resolve, reject)); });
      if (!self.opts.pluginThread) return new Promise(run);
      return new Promise((resolve, reject) => {
        const l = lane(name, args || {}), t0 = Date.now();
        self.lanes[l] = (self.lanes[l] || Promise.resolve()).then(() => new Promise((done) => {
          if (name === 'sendMessage') { const w = Date.now() - t0; self.stats.sendWaits = self.stats.sendWaits || []; self.stats.sendWaits.push(w); }
          setTimeout(() => { run(resolve, reject); done(); }, cost(name, args || {}));
        }));
      });
    };
    const api = {
      addListener(event, cb) {
        if (!self.listeners.has(event)) self.listeners.set(event, []);
        self.listeners.get(event).push(cb);
        // sendRetainedArgumentsForEvent: al llegar el primer listener se entregan los retenidos
        const ret = self.retained && self.retained.get(event);
        if (ret && ret.length) { self.retained.delete(event); ret.forEach((d) => self.emit(event, d)); }
        const handle = { remove: () => { const l = self.listeners.get(event) || []; const i = l.indexOf(cb); if (i >= 0) l.splice(i, 1); return Promise.resolve(); } };
        const p = Promise.resolve(handle);
        p.remove = handle.remove;
        return p;
      },
      // DOC2 (29-11): opts.bleUngranted = instalación NUEVA: sin el permiso del Bluetooth hasta que se pide (initializeBLE = el diálogo)
      checkBLEStatus: wrap('checkBLEStatus', (c) => { const g = !self.opts.bleUngranted || !!self.bleAsked; c.resolve({ allGranted: g, scanGranted: g, connectGranted: g, advertiseGranted: g, locationGranted: g, notificationsGranted: g, foregroundConnectedGranted: g, serverReady: g }); }),
      initializeBLE: wrap('initializeBLE', (c) => { self.bleAsked = (self.bleAsked || 0) + 1; self.bleAskedAt = Date.now(); self.emit('onServerReady', { ready: true, source: 'permissions_already_granted' }); c.resolve({ granted: true }); }),
      setActiveChat: wrap('setActiveChat', (c) => { self.activeChatNx = String(c.getString('chatId') || '').toLowerCase().trim(); c.resolve(); }),
      isBluetoothEnabled: wrap('isBluetoothEnabled', (c) => c.resolve({ enabled: !self.btOff, canAdvertise: !self.btOff && self.serviceRunning, serverReady: !self.btOff })),
      // 05-12 (bt_aviso.js): diálogo de Android «¿Activar Bluetooth?» (Kotlin requestEnableBluetoothImpl); opts.btEnableDeny = «No»
      requestEnableBluetooth: wrap('requestEnableBluetooth', (c) => { self.btEnableAsked = (self.btEnableAsked || 0) + 1; if (!self.btOff) return c.resolve({ enabled: true }); if (self.opts.btEnableDeny) return setTimeout(() => c.resolve({ enabled: false }), 200); setTimeout(() => { self.setBt(true); c.resolve({ enabled: true }); }, 300); }),
      isAdvertising: wrap('isAdvertising', (c) => c.resolve({ isAdvertising: self.serviceRunning })),
      startAdvertising: wrap('startAdvertising', (c) => { self.serviceRunning = true; c.resolve({ started: true }); }),
      stopAdvertising: wrap('stopAdvertising', (c) => { self.serviceRunning = false; c.resolve({ stopped: true }); }),
      setAdvertisingData: wrap('setAdvertisingData', (c, a) => {
        const id = c.getString('nexoId'); if (!id) return c.reject('nexoId requerido');
        self.advertisingId = id; self.serviceRunning = true;
        // Kotlin 2755: clave del código rotativo, hasta cuándo se anuncia el NEXO ID y la época (opts.noRid: build anterior)
        const rk = c.getString('ridKey');
        if (!self.opts.noRid && rk && /^[0-9a-f]{64}$/.test(rk)) { self.ridKey = rk; self.ridVisibleUntil = Number(a.visibleUntil) || 0; self.ridEpochS = Math.max(1, Number(a.epochS) || 900); }
        else if (rk != null) self.ridKey = null;
        self.advLog = self.advLog || []; self.advLog.push({ t: Date.now(), visible: self.advertisedVisible() });
        c.resolve({ set: true, nexoId: id });
      }),
      getLocalDeviceInfo: wrap('getLocalDeviceInfo', (c) => c.resolve({ deviceName: self.name, deviceAddress: '' })),
      // M1c paso B (Kotlin PluginScan.startScanImpl → ScanRunner): la app PIDE al único escáner del proceso (gemelo scan_hub.js); quien
      // arranca de verdad es _scanAndroidStart (cada arranque real queda en calls como 'startScan', como antes cada llamada de la app)
      startScan: wrap('scanRequest', (c, a) => {
        if (self.btOff) return c.reject('Bluetooth desactivado');
        const hub = self._hub(), now = Date.now(), who = hub.who(a && a.who);
        const dur = a && a.durationMs >= 5000 && a.durationMs <= 600000 ? a.durationMs : 0;
        const sinFiltro = who === 'USUARIO' && a && a.filtered === false;
        const xfer = a && typeof a.xfer === 'boolean' ? a.xfer : null;
        self._scanApply(hub.request(who, dur, now, sinFiltro, xfer));
        const w = hub.waitMs(who, Date.now());
        if (w === 0) return c.resolve({ started: true });
        c.resolve({ started: false, pending: w > 0, retryInMs: w, motivo: hub.motivo(who === 'USUARIO', Date.now()) });
      }),
      stopScan: wrap('stopScan', (c, a) => {
        const hub = self._hub(), w = a && a.who;
        const list = w ? String(w).split(',').map((x) => hub.who(x.trim())) : ['USUARIO', 'PRESENCIA', 'CALENDARIO', 'PUENTE'];
        if (a && a.xfer === true) self._scanApply(hub.transferencia(true, Date.now()));
        list.forEach((q) => self._scanApply(hub.cancel(q, Date.now())));
        c.resolve({ stopped: true });
      }),
      connectToDevice: wrap('connectToDevice', (c) => {
        const raw = c.getString('deviceId') || c.getString('address') || '';
        if (!raw) return c.reject('deviceId requerido', 'INVALID_DEVICE_ID');
        if (classify(raw) === 'invalid') return c.reject('ID invalido: no es NXID ni MAC', 'INVALID_DEVICE_ID');
        const mac = self._resolveMac(raw);
        if (!mac) return c.reject('NXID no resuelto a MAC: ' + raw, 'NXID_UNRESOLVED');
        const cl = self.clients.get(mac);
        if (cl && cl.state === 'connecting') return c.resolve({ connected: false, error: 'Connection already in progress', deviceId: raw });
        if (cl && cl.state === 'connected') return c.resolve({ connected: true, alreadyConnected: true, deviceId: raw });
        self._dial(mac, c, raw);
      }),
      // Kotlin disconnectDeviceImpl: cierra SOLO el lado cliente (gattClients); un enlace ENTRANTE (el otro es cliente de nuestro
      // servidor GATT) sigue vivo aunque al JS se le avise «desconectado». 3167: con server:true (desempate de repetidos) además
      // bluetoothGattServer.cancelConnection: cae la conexión entrante y llegan los dos avisos de Android (servidor y cliente del otro)
      disconnectDevice: wrap('disconnectDevice', (c, a) => {
        const raw = c.getString('deviceId') || '';
        if (!raw) return c.reject('deviceId requerido');
        const mac = self._resolveMac(raw) || raw.toLowerCase();
        clearTimeout(self.reconnTimers.get(mac)); self.reconnTimers.delete(mac); self.reconnAttempts.delete(mac); // reconnectTimers.remove
        const cl = self.clients.get(mac);
        if (cl) { self.clients.delete(mac); cl.peer.serverConnected.delete(norm(self.initAddress)); cl.peer.serverNotif.delete(norm(self.initAddress)); cl.peer.emit('onDeviceDisconnected', { deviceId: self.initAddress }); }
        // 3262: en Android, cancelConnection sobre un enlace ENTRANTE no hace nada si la app no lo «tiene» (BluetoothGattServer.connect).
        // El Kotlin de antes no lo tomaba: opts.serverCutNoHold lo modela (el enlace sigue vivo aunque al JS se le diga «desconectado»),
        // para reproducir aquí el «enlace repetido que vuelve» de los teléfonos (S24↔Austin 19-11). El Kotlin nuevo (holdServerLink) corta.
        if (a && a.server === true && self.opts.serverCutNoHold && self.serverConnected.get(mac)) self.stats.serverCancelsNoop = (self.stats.serverCancelsNoop || 0) + 1;
        const sp = a && a.server === true && !self.opts.serverCutNoHold ? self.serverConnected.get(mac) : null;
        if (sp) {
          self.stats.serverCancels = (self.stats.serverCancels || 0) + 1;
          setTimeout(() => {
            if (self.serverConnected.get(mac) !== sp) return;
            self.serverConnected.delete(mac); self.serverNotif.delete(mac); self.buffers.delete(mac); self.bin.reset(mac);
            self.emit('onDeviceDisconnected', { deviceId: sp.initAddress }); // gattServerCallback STATE_DISCONNECTED
            const pc = norm(self.address);
            // su GattClientCallback: aviso al JS y startAutoReconnect en el mismo paso (el JS contesta después, como en Android)
            if (sp.clients.has(pc)) { sp.clients.delete(pc); sp.buffers.delete(pc); sp.bin.reset(pc); sp._clientAutoReconnect(pc, self); sp.emit('onDeviceDisconnected', { deviceId: self.address }); }
          }, 50);
        }
        self.pendingQueue.delete(mac);
        self.emit('onDeviceDisconnected', { deviceId: raw });
        c.resolve({ disconnected: true });
      }),
      forceReconnect: wrap('forceReconnect', (c) => c.resolve({ reconnecting: true })),
      reconnectDevice: wrap('reconnectDevice', (c) => c.resolve({ reconnecting: true })),
      _kViejoHasta: null, // (marca: los cuatro métodos de arriba solo existen con el Kotlin de antes del paso 3; ver plugin())
      sendBinary: wrap('sendBinary', (c) => {
        if (self.opts.noBinNative) return c.reject('"NexoBle.sendBinary()" is not implemented on android', 'UNIMPLEMENTED');
        const raw = c.getString('deviceId') || '', header = c.getString('header') || '', data = c.getString('data'), alta = c.getBoolean('alta', false); // alta: como el Kotlin, delante de los archivos y con su atraso
        if (!raw || !header || data == null) return c.reject('deviceId, header y data requeridos');
        if (classify(raw) === 'invalid') return c.reject('ID invalido: no es NXID ni MAC', 'INVALID_DEVICE_ID');
        setTimeout(() => {
          const mac = self._resolveMac(raw);
          if (!mac) return c.reject('NXID no resuelto a MAC: ' + raw, 'NXID_UNRESOLVED');
          const mtu = self.mtu.get(mac) || 23;
          const writes = BIN.split(BIN.encode(header, Buffer.from(data, 'base64')), Math.min(Math.max(mtu - 3, 20), 512));
          // Android 13+: una escritura o notificación de más de 512 bytes (máximo de un atributo) lanza
          // IllegalArgumentException; el Kotlin reintenta ~1,8 s y descarta el mensaje entero (ya respondió "en cola")
          if (writes.some((w) => w.length > 512)) { self.stats.tooLongDropped = (self.stats.tooLongDropped || 0) + 1; return c.resolve({ sent: true, mode: 'queued', deviceId: raw, mtu }); }
          const peerAddr = (self.serverConnected.get(mac) || (self.clients.get(mac) || {}).peer || {}).address;
          const q = peerAddr && self.writeQ && self.writeQ.get(norm(peerAddr));
          if (q && q.items.length > 0 && q.items.length + writes.length > 500) return c.reject('Cola de escritura llena', 'BLE_BUSY');
          const mid = (self._mid = (self._mid || 0) + 1);
          const first = self._sendSingleChunk(mac, writes[0], { mid, baja: !alta, last: writes.length === 1 });
          // 13-12 (colacruzada): sin enlace con esa dirección = NOT_CONNECTED, como el Kotlin (antes BLE_BUSY: la app lo tomaba por cola llena)
          // conectándose (cliente en el aire o sin terminar la puesta en marcha): el Kotlin lo encola y espera (WriteRetry.waitForClientSetup):
          // es esperar, no «sin enlace» (condición 2 de la revisora: no gasta reintentos ni baja el contacto)
          const clW = self.clients.get(mac);
          if (!first.sent && clW && clW.state === 'connecting') return c.reject('Enlace con ' + mac + ' conectándose', 'BLE_BUSY');
          if (!first.sent) return c.reject('Sin enlace con ' + mac, self.opts.sinEnlaceBusy ? 'BLE_BUSY' : 'NOT_CONNECTED');
          writes.slice(1).forEach((w, k) => self._sendSingleChunk(mac, w, { mid, baja: !alta, last: k === writes.length - 2 }));
          c.resolve({ sent: true, mode: 'queued', deviceId: raw, mtu, atraso: self._atraso(mac) });
        }, 0);
      }),
      // Kotlin 15-12 (dropQueuedTextImpl, WritePacing.unstartedCopies): acuse llegado → fuera las copias de ese texto aún sin empezar
      // (la que está saliendo termina entera). opts.sinSoltarCopias: como antes (contraprueba)
      dropQueuedText: wrap('dropQueuedText', (c) => {
        const raw = c.getString('deviceId') || '', mid = c.getString('msgId') || '';
        setTimeout(() => {
          const mac = raw && mid && classify(raw) !== 'invalid' ? self._resolveMac(raw) : null;
          if (!mac || self.opts.sinSoltarCopias) return c.resolve({ dropped: 0 });
          const pa = (self.serverConnected.get(mac) || (self.clients.get(mac) || {}).peer || {}).address;
          const q = pa && self.writeQ && self.writeQ.get(norm(pa));
          if (!q) return c.resolve({ dropped: 0 });
          const sale = q.cur != null ? q.cur : (q.busy && q.items[0] ? q.items[0].tag.mid : null), n0 = q.items.length;
          q.items = q.items.filter((x) => !(x.tag && x.tag.tkey === mid && x.tag.mid !== sale));
          self.stats.copiasSoltadas = (self.stats.copiasSoltadas || 0) + (n0 - q.items.length);
          c.resolve({ dropped: n0 - q.items.length });
        }, 0);
      }),
      sendMessage: wrap('sendMessage', (c) => {
        const raw = c.getString('deviceId') || '';
        let message = c.getString('message');
        if (message == null && self.opts.readsContentFallback) message = c.getString('content');
        if (message == null) message = '';
        self._ackApp(message);
        if (!raw) return c.reject('deviceId requerido');
        if (classify(raw) === 'invalid') return c.reject('ID invalido: no es NXID ni MAC', 'INVALID_DEVICE_ID');
        setTimeout(() => { // mainHandler.post
          const mac = self._resolveMac(raw);
          if (!mac) return c.reject('NXID no resuelto a MAC: ' + raw, 'NXID_UNRESOLVED');
          self._remLog('INFO', 'SEND', 'sendMessage MAC=\'' + mac + '\' len=' + message.length);
          // Kotlin 13-12 (colacruzada, cond. 5): sin enlace con esa dirección (ni cliente, ni conectándose, ni servidor) = NOT_CONNECTED, no
          // «pendiente» en una cola que no drena (opts.sinEnlaceBusy: como antes)
          if (!self.opts.sinEnlaceBusy && !self.clients.has(mac) && !self.serverConnected.has(mac)) return c.reject('Sin enlace con ' + mac, 'NOT_CONNECTED');
          // Kotlin 02-12 (WritePacing.isReceipt): el acuse va delante (como la prueba de vida); opts.copiasRepetidas: como antes
          const r = self._sendChunkedOrSingle(mac, message, !self.opts.copiasRepetidas && message.length < 1500 && /^\{"v":1,"type":"(ack|acks|read_receipt)"/.test(message));
          const mtu = self.mtu.get(mac) || 23;
          if (r.sent) c.resolve({ sent: true, mode: r.mode, deviceId: raw, mtu, left: r.left || 0, hasta: r.hasta || 0, atraso: self._atraso(mac) });
          // Kotlin 2729: cola llena (lo único que da sent:false con enlace) → "ocupado", la app reintenta
          else if (!self.opts.kotlin2722 && r.full) c.reject('Cola de escritura llena', 'BLE_BUSY');
          else { if (!self.pendingQueue.has(mac)) self.pendingQueue.set(mac, []); self.pendingQueue.get(mac).push(message); c.resolve({ sent: false, queued: true, mode: 'pending', deviceId: raw, mtu }); }
        }, 0);
      }),
      // paso 1 (Kotlin PluginLinks.kt): la foto entera del Bluetooth por contacto, y de quién es una dirección
      getLinkSnapshot: wrap('getLinkSnapshot', (c, o) => {
        const now = Date.now();
        if (!self.jsFrozen) self.jsBeatAt = now;
        if (o.my) self._linkOut(self.linkFsm.setMy(o.my, now), now);
        self._linkSyncNow(); self._linkOut(self.linkFsm.clock(now), now);
        self._linkTick(); // paso 2: al volver a la app se mira YA lo que esté callado
        c.resolve({ contacts: self.linkFsm.snapshot(now).map((s) => self._linkJson(s)), at: now });
      }),
      // Paso 3 (Kotlin setLinkWantsImpl / dropLinkImpl / linkSeenImpl): la entrada ÚNICA de la app. No conecta ni corta: manda la lista
      // entera de deseos, suelta, y dice a quién reconoció en el escaneo; decide la máquina (LinkDial).
      setLinkWants: wrap('setLinkWants', (c, o) => {
        const now = Date.now();
        self.jsBeatAt = now;
        self.stats.linkWants = (self.stats.linkWants || 0) + 1;
        self.lastWants = o.wants || [];
        if (!self.closedMode) self._linkOut(self.linkFsm.setWants('app', o.wants || [], now, Number(o.addOpenUntil) || 0), now);
        c.resolve({ wants: (o.wants || []).length });
      }),
      dropLink: wrap('dropLink', (c, o) => {
        self.stats.linkDrops = (self.stats.linkDrops || 0) + 1;
        if (o.nx && !self.closedMode) self._linkOut(self.linkFsm.drop(o.nx, o.why || '', Date.now()), Date.now());
        c.resolve({});
      }),
      linkSeen: wrap('linkSeen', (c, o) => {
        if (o.deviceId && o.nx && !self.closedMode) self._linkOut(self.linkFsm.seen(o.nx, o.deviceId, Number(o.rssi) || 0, !!o.coded, Date.now()), Date.now());
        c.resolve({});
      }),
      setLinkIdentity: wrap('setLinkIdentity', (c, o) => {
        if (o.deviceId && o.nx) self._linkOut(self.linkFsm.identified(o.deviceId, o.nx, Date.now()), Date.now());
        c.resolve({});
      }),
      // paso 2 (Kotlin linkBeatImpl): el JS de la app late mientras está a la vista; de ahí sale `aw` en las respuestas a la prueba de vida.
      // (El JS de jsdom sigue corriendo aunque la prueba lo dé por parado: un JS parado de verdad no llama.)
      linkBeat: wrap('linkBeat', (c) => { if (!self.jsFrozen) { self.jsBeatAt = Date.now(); self.stats.linkBeats = (self.stats.linkBeats || 0) + 1; } c.resolve({}); }),
      getConnectedDevices: wrap('getConnectedDevices', (c) => {
        const devices = [];
        self.clients.forEach((cl) => { if (cl.state === 'connected') devices.push({ id: cl.peer.address, address: cl.peer.address, direction: 'outgoing', role: 'client', ready: !!cl.rxReady }); });
        self.serverConnected.forEach((peer, mac) => devices.push({ id: peer.initAddress, address: peer.initAddress, direction: 'incoming', role: 'server', ready: !!self.serverNotif.get(mac) }));
        // 13-11 (S24 02:10): en el teléfono la respuesta llega un momento después (~70 ms); opts.connectedDelayMs lo imita
        if (self.opts.connectedDelayMs) setTimeout(() => c.resolve({ devices }), self.opts.connectedDelayMs); else c.resolve({ devices });
      }),
      // Wi-Fi Direct (opts.wifiDirect: lo tiene; opts.wdFail: unirse al grupo falla). El receptor crea el
      // grupo con credenciales; el emisor solo se une con ellas y a alcance; ~2 MB/s.
      // opts.wdNoPerm: sin permiso (la 2711 no declaraba NEARBY_WIFI_DEVICES: Android 13+ lo deniega sin preguntar)
      // 3012: opts.wifiOff = Wi-Fi apagado (Android contesta «ocupado» (2) al montar el grupo o al unirse: diagnósticos del dueño 08 y 10-11);
      // opts.wdBusy = el grupo no se puede montar aunque el Wi-Fi esté encendido (tras los reintentos del nativo)
      wifiDirectStatus: wrap('wifiDirectStatus', (c) => c.resolve({ supported: !!self.opts.wifiDirect, granted: !self.opts.wdNoPerm, wifiOn: !self.opts.wifiOff, apMhz: 5180 })),
      requestWifiDirectPermission: wrap('requestWifiDirectPermission', (c) => { self.stats.wdPermAsked = (self.stats.wdPermAsked || 0) + 1; c.resolve({ granted: !self.opts.wdNoPerm }); }),
      wifiDirectHost: wrap('wifiDirectHost', function montar(c, a, tarde) {
        if (!self.opts.wifiDirect || self.opts.wdNoPerm) return c.reject('Wi-Fi Direct no disponible', 'WD_UNAVAILABLE');
        if (!tarde) self.stats.wdHostCalls = (self.stats.wdHostCalls || 0) + 1;
        if (self.opts.wifiOff) return c.reject('No se pudo crear el grupo (2)', 'WD_GROUP');
        if (self.opts.wdBusy) return setTimeout(() => c.reject('No se pudo crear el grupo (2; Wi-Fi encendido, Wi-Fi Direct inactivo, grupo ninguno, app en primer plano)', 'WD_GROUP'), 500);
        // F-31: Android acepta la orden y no contesta; opts.wdHangMs = cuánto tarda en montarlo de verdad (tarde para la oferta)
        if (self.opts.wdHangMs && !tarde) return setTimeout(() => montar(c, a, true), self.opts.wdHangMs);
        // 3267 (COLA 4): causas reales del código de Android al montar el grupo (WifiP2pManager.ActionListener.onFailure): 0 = ERROR (interno),
        // 1 = P2P_UNSUPPORTED, 2 = BUSY. opts.wdGroupErr = ese código; el nativo real reintenta ~5 s y devuelve «(código; estado)» con code WD_GROUP
        if (typeof self.opts.wdGroupErr === 'number') { self.stats.wdGroupErrs = (self.stats.wdGroupErrs || 0) + 1; return setTimeout(() => c.reject('No se pudo crear el grupo (' + self.opts.wdGroupErr + '; Wi-Fi encendido, Wi-Fi Direct ' + (self.opts.wdGroupErr === 1 ? 'sin canal' : 'inactivo') + ', grupo ninguno, app en primer plano)', 'WD_GROUP'), self.opts.wdGroupErrMs || 1500); }
        const rnd = (n) => Array.from({ length: n }, () => 'abcdefghjkmnpqrstuvwxyz23456789'[Math.floor(Math.random() * 31)]).join('');
        const prep = self._wdPrepOff(), usa = !!(prep && prep.montado && a.nx && prep.nx === String(a.nx).toLowerCase()); // F-30: el preparado para ese contacto se usa; el de otro se baja
        const ssid = usa ? prep.ssid : 'DIRECT-' + rnd(2) + '-NEXO', pass = usa ? prep.pass : rnd(16), port = 40000 + Math.floor(Math.random() * 20000);
        self.radio.wdGroups = self.radio.wdGroups || new Map();
        self.radio.wdGroups.set(ssid, { host: self, pass, port, id: a.transferId, bigToken: a.bigToken || null, token: a.token || null, size: a.size || 0 });
        self.stats.wdGroups = (self.stats.wdGroups || 0) + 1;
        setTimeout(() => c.resolve({ ssid, passphrase: pass, port, groupMs: usa ? 20 : 1500, listo: usa, attempts: 1, reasons: '', apStart: 5180, groupMhz: 5180 }), usa ? 20 : 1500); // 3258: como el nativo
        setTimeout(() => { if (self.radio.wdGroups.get(ssid)) { self.radio.wdGroups.delete(ssid); if (a.bigToken) self.emit('onBigDone', { id: a.transferId, dir: 'in', ok: false, error: 'Accept timed out' }); else self.emit('onWifiDirectReceived', { transferId: a.transferId, error: 'Accept timed out' }); } }, 90000);
      }),
      // F-30: el grupo preparado (Kotlin wifiDirectPrepareImpl): para UN contacto, sin puerto ni transferencia hasta la oferta; se baja con off o al vencer.
      // opts.sinPreparar = build anterior; opts.wdAp = MHz del Wi-Fi normal conectado (no se monta encima)
      wifiDirectPrepare: wrap('wifiDirectPrepare', (c, a) => {
        const G = self.radio.wdGroups = self.radio.wdGroups || new Map(), p = self.wdPrep, nx = String(a.nx || '').toLowerCase();
        if (a.off) { if (p && p.nx === nx) self._wdPrepOff(); return c.resolve({}); }
        if (self.opts.sinPreparar) return c.reject('"NexoBLE.wifiDirectPrepare()" is not implemented on android', 'UNIMPLEMENTED');
        if (!nx || !self.opts.wifiDirect || self.opts.wdNoPerm) return c.reject('Wi-Fi Direct no disponible', 'WD_UNAVAILABLE');
        if (self.opts.wifiOff) return c.reject('Wi-Fi apagado', 'WD_WIFI_OFF');
        if (self.opts.wdAp) return c.reject('con Wi-Fi normal', 'WD_AP');
        if (p || Array.from(G.values()).some((g) => g.host === self)) return c.reject('Wi-Fi Direct ocupado', 'WD_BUSY');
        const n = self.wdPrep = { nx, ssid: 'DIRECT-' + Math.random().toString(36).slice(2, 4) + '-NEXO', pass: Math.random().toString(36).slice(2).padEnd(16, 'x'), t: null };
        setTimeout(() => {
          if (self.wdPrep !== n) return c.reject('soltado', 'WD_BUSY');
          G.set(n.ssid, { host: self, pass: n.pass, port: 0, id: null, prep: true });
          self.stats.wdPreps = (self.stats.wdPreps || 0) + 1;
          n.t = setTimeout(() => { if (self.wdPrep === n) self._wdPrepOff(); }, a.ttl || 45000);
          c.resolve({ ttl: a.ttl || 45000, groupMs: 1500 });
        }, 1500);
      }),
      // 3287: como el nativo: cerrar el socket que esperaba hace que la espera termine con error (y se baja el grupo)
      wifiDirectCancel: wrap('wifiDirectCancel', (c, a) => {
        // Auditoría 23-11 (T-E1): con `ack` es la confirmación de la app tras descifrar (1) o el «no se pudo leer» (0): el nativo
        // manda (o no) el byte de «recibido» por el socket que tenía abierto esperando. Sin respuesta en WD_ACK_WAIT_MS, se cierra.
        if (a.ack === 0 || a.ack === 1) { const w = self.wdAckWait && self.wdAckWait.get(a.transferId); if (!w) return c.resolve({ acked: false }); self.wdAckWait.delete(a.transferId); w(a.ack === 1); return c.resolve({ acked: true }); }
        let hit = null;
        (self.radio.wdGroups || new Map()).forEach((g, ssid) => { if (g.host === self && g.id === a.transferId) hit = [ssid, g]; });
        if (!hit) return c.resolve({ cancelled: false });
        self.radio.wdGroups.delete(hit[0]);
        self.stats.wdCancels = (self.stats.wdCancels || 0) + 1;
        if (hit[1].bigToken) self.emit('onBigDone', { id: a.transferId, dir: 'in', ok: false, error: 'cancelado por quien envía' });
        else self.emit('onWifiDirectReceived', { transferId: a.transferId, error: 'cancelado por quien envía' });
        c.resolve({ cancelled: true });
      }),
      wifiDirectSend: wrap('wifiDirectSend', (c, a) => {
        if (!self.opts.wifiDirect || self.opts.wdNoPerm) return c.reject('Wi-Fi Direct no disponible', 'WD_UNAVAILABLE');
        self._wdPrepOff(); // F-30: unirse al grupo de otro baja el propio preparado
        if (self.opts.wifiOff) return c.reject('No se pudo conectar (2)', 'WD_CONNECT');
        const g = self.radio.wdGroups && self.radio.wdGroups.get(a.ssid);
        const data = String(a.data || '');
        if (!g || g.pass !== a.passphrase || g.port !== a.port || g.id !== a.transferId || !self.radio.inRange(self, g.host) || self.opts.wdFail || g.host.opts.wdFail) {
          return setTimeout(() => c.reject('No se pudo conectar (2)', 'WD_CONNECT'), 3000);
        }
        if (a.bigToken) {
          const b = self.big && self.big.get(a.transferId);
          if (!b || !b.done) return c.reject('Nada que enviar', 'BIG_NONE');
          if (g.bigToken !== a.bigToken) return setTimeout(() => c.reject('Envío fallido: sin confirmación', 'WD_SEND'), 2000);
          self.radio.wdGroups.delete(a.ssid);
          return setTimeout(() => self._bigPush(g.host, b, a.transferId, 2e6, () => self.radio.inRange(self, g.host) && !self.offline && !g.host.offline, c, { joinMs: 2000 }, 'WD_SEND'), 2000);
        }
        const ms = 2000 + Math.round(data.length / 2000);
        // 3267: opts.wdDropMs = el grupo se cae a los N ms de haberse unido (el otro se aleja, Android lo baja): el nativo real avisa con WD_SEND
        if (self.opts.wdDropMs >= 0) { self.stats.wdDrops = (self.stats.wdDrops || 0) + 1; return setTimeout(() => { self.radio.wdGroups.delete(a.ssid); c.reject('Envío fallido: el grupo se cayó', 'WD_SEND'); }, 2000 + self.opts.wdDropMs); }
        // T-L1: el receptor solo acepta la conexión con su token y el tamaño anunciado (si no, sigue esperando la buena: aquí, falla el envío)
        if (!g.token || a.token !== g.token || (g.size > 0 && g.size !== data.length)) { self.stats.wdBadTok = (self.stats.wdBadTok || 0) + 1; return setTimeout(() => c.reject('Envío fallido: sin confirmación', 'WD_SEND'), 2000); }
        setTimeout(() => {
          self.radio.wdGroups.delete(a.ssid);
          self.stats.wdBytes = (self.stats.wdBytes || 0) + data.length;
          // T-E1: el byte de «recibido» sale cuando la app del otro lo descifró (wifiDirectCancel con ack); sin eso, sin confirmación
          g.host.wdAckWait = g.host.wdAckWait || new Map();
          const tw = setTimeout(() => { if (g.host.wdAckWait.get(a.transferId)) { g.host.wdAckWait.delete(a.transferId); c.reject('Envío fallido: sin confirmación', 'WD_SEND'); } }, 20000);
          g.host.wdAckWait.set(a.transferId, (ok) => { clearTimeout(tw); if (ok) c.resolve({ ok: true, ms, bytes: data.length, joinMs: 2000, xferMs: ms - 2000, bridgeMs: 0, apStart: 5180, apJoined: 5180 }); else { self.stats.wdNoAck = (self.stats.wdNoAck || 0) + 1; c.reject('Envío fallido: sin confirmación', 'WD_SEND'); } });
          g.host.emit('onWifiDirectReceived', { transferId: a.transferId, data: g.host.opts.rxCorrupt ? NativePhone._corrupt(data) : data, bytes: data.length, readMs: ms - 2000, ts: Date.now(), apMhz: 5180 });
        }, ms);
      }),
      // ===== B.2.10 (07-12): caminos nuevos (Kotlin PluginCaminos / PluginAware / PluginHotspot / PluginRfcomm) =====
      // opts.aware / opts.hotspot / opts.rfcomm = el teléfono lo tiene; opts.awOff = Aware apagado ahora (punto de acceso del sistema,
      // ubicación); opts.awFail / hsFail / rfFail = montar o unirse falla (en cualquiera de los dos teléfonos); opts.hsDecline = quien envía
      // no acepta el aviso de Android; opts.rfPrivada = el enlace BLE va con dirección privada (RFCOMM no la encuentra: RF_CONNECT).
      // Velocidades: Aware ~10 MB/s (montar 0,8 s + enlace 1,5 s), punto de acceso ~5 MB/s (levantar 2,5 s + entrar 3 s), RFCOMM ~150 KB/s (1 s).
      caminosStatus: wrap('caminosStatus', (c) => c.resolve({
        aware: { has: !!self.opts.aware, available: !!self.opts.aware && !self.opts.awOff && !self.opts.wifiOff, granted: !self.opts.wdNoPerm, maxNdp: 2 },
        hotspot: { has: !!self.opts.hotspot, granted: !self.opts.wdNoPerm, wifiOn: !self.opts.wifiOff },
        rfcomm: { has: !!self.opts.rfcomm, sdk: 33 } })),
      caminoHost: wrap('caminoHost', (c, a) => {
        const k = a.k, has = { aw: self.opts.aware, hs: self.opts.hotspot, rf: self.opts.rfcomm, wd: self.opts.wifiDirect && !self.opts.wdNoPerm && a.enlace }[k], K = String(k || '').toUpperCase();
        if (!has) return c.reject('no disponible', K + '_UNAVAILABLE');
        // F-255: enlace sostenido por Wi-Fi Direct (Kotlin WdEnlace.kt): este teléfono monta el grupo y da su nombre, su clave y el puerto de LanHub
        if (k === 'wd') {
          if (self.opts.wifiOff) return c.reject('Wi-Fi apagado', 'WD_WIFI_OFF');
          if (self.opts.wdFail) return setTimeout(() => c.reject('No se pudo crear el grupo', 'WD_GROUP'), 500);
          self._wdPrepOff();
          const n = self.stats.wdEnlaces = (self.stats.wdEnlaces || 0) + 1, g = { ssid: 'DIRECT-e' + n + '-NEXO', pass: 'claveDeGrupo16xx', port: self.lan ? self.lan.port : 0, ms: 1500 };
          self.radio.cnServers = self.radio.cnServers || new Map(); self.radio.cnServers.set('wd:' + g.ssid, { host: self, k, id: a.transferId, enlace: 1, pass: g.pass, port: g.port });
          return setTimeout(() => c.resolve(g), 1500);
        }
        if (k === 'aw' && (self.opts.awOff || self.opts.wifiOff)) return c.reject('Wi-Fi Aware apagado ahora', 'AW_OFF');
        // F-38: enlace Aware sostenido (k 'aw', enlace: 1): se publica y, cuando el otro entra, LanHub conecta por esa red (sin Wi-Fi local)
        if (k === 'aw' && a.enlace) {
          if (self.opts.awFail) return setTimeout(() => c.reject('no se pudo publicar', 'AW_PUBLISH'), 300);
          const cr = { svc: 'nxb-enlace' + (self.stats.awEnlaces = (self.stats.awEnlaces || 0) + 1) + String(a.transferId).slice(-6).replace(/[^0-9A-Za-z]/g, '0'), pass: 'claveDeEnlaceDeMentira24' };
          self.radio.cnServers = self.radio.cnServers || new Map(); self.radio.cnServers.set('aw:' + cr.svc, { host: self, k, id: a.transferId, enlace: 1 });
          return setTimeout(() => c.resolve(cr), 800);
        }
        if (String(a.token || '').length < 16 || !(a.size > 0)) return c.reject('token y tamaño requeridos', K + '_UNAVAILABLE');
        self.radio.cnServers = self.radio.cnServers || new Map();
        const rnd = (n) => Array.from({ length: n }, () => 'abcdefghjkmnpqrstuvwxyz23456789'[Math.floor(Math.random() * 31)]).join('');
        const cr = k === 'aw' ? { svc: 'nxb-' + rnd(10), pass: rnd(24) } : k === 'hs' ? { ssid: 'AndroidShare_' + rnd(4), pass: rnd(16), sec: 1, port: 40000 + Math.floor(Math.random() * 20000) } : { uuid: '0000' + rnd(4) + '-0000-4000-8000-' + rnd(12) };
        const key = k + ':' + (cr.svc || cr.ssid || cr.uuid);
        self.radio.cnServers.set(key, { host: self, k, id: a.transferId, size: a.size, token: a.token });
        self.stats.cnHosts = (self.stats.cnHosts || 0) + 1; self.stats['cnHosts_' + k] = (self.stats['cnHosts_' + k] || 0) + 1;
        setTimeout(() => c.resolve(Object.assign({ setupMs: k === 'hs' ? 2500 : k === 'aw' ? 800 : 0 }, cr)), k === 'hs' ? 2500 : k === 'aw' ? 800 : 100);
        setTimeout(() => { const s = self.radio.cnServers.get(key); if (s && s.id === a.transferId) { self.radio.cnServers.delete(key); self.emit('onCaminoReceived', { k, transferId: a.transferId, error: 'Accept timed out' }); } }, k === 'rf' ? 20000 : 60000);
      }),
      caminoSend: wrap('caminoSend', (c, a) => {
        const k = a.k, has = { aw: self.opts.aware, hs: self.opts.hotspot, rf: self.opts.rfcomm, wd: self.opts.wifiDirect && !self.opts.wdNoPerm && a.enlace }[k], K = String(k || '').toUpperCase();
        if (!has) return c.reject('no disponible', K + '_UNAVAILABLE');
        if (k === 'wd' && self.opts.wifiOff) return c.reject('Wi-Fi apagado', 'WD_WIFI_OFF');
        const key = k + ':' + (a.svc || a.ssid || a.uuid), srv = self.radio.cnServers && self.radio.cnServers.get(key), data = String(a.data || '');
        if (a.enlace) return setTimeout(() => {
          if (self.radio.cnServers.get(key) !== srv || (self.enlNo && self.enlNo.has(a.transferId))) return c.reject('se canceló', 'CN_BUSY'); // uno de los dos lo cerró mientras (Kotlin: e.fin)
          if (k === 'wd' && srv && (srv.pass !== a.pass || srv.port !== a.port || self.opts.wdFail)) return c.reject('no entró al grupo', 'WD_CONNECT');
          if (!srv || !srv.enlace || srv.id !== a.transferId || (k === 'aw' && self.opts.awFail) || !self.lan || !srv.host.lan || !self.radio.inRange(self, srv.host)) return c.reject('no se formó el enlace', 'AW_NDP');
          self.awRed = self.awRed || new Map(); srv.host.awRed = srv.host.awRed || new Map();
          self.awRed.set(srv.host.lan.nx, a.transferId); srv.host.awRed.set(self.lan.nx, a.transferId);
          self.stats.enlPor = srv.host.stats.enlPor = k; self._lanLink(srv.host, true); c.resolve({ ok: true, fases: k === 'wd' ? { entrar: 1900, conectar: 100 } : { adjuntar: 100, descubrir: 700, red: 600, conectar: 100 } });
        }, k === 'wd' ? 2000 : 1500);
        const failCode = k === 'aw' ? 'AW_DISCOVER' : k === 'hs' ? 'HS_JOIN' : 'RF_CONNECT';
        const mac = norm(a.deviceId || ''), peerOk = !srv || k !== 'rf' || norm(srv.host.address) === mac || norm(srv.host.initAddress) === mac;
        if (!srv || srv.id !== a.transferId || !self.radio.inRange(self, srv.host) || srv.host.offline || self.offline || !peerOk ||
            self.opts[k + 'Fail'] || srv.host.opts[k + 'Fail'] || (k === 'hs' && self.opts.hsDecline) || (k === 'rf' && (self.opts.rfPrivada || srv.host.opts.rfPrivada))) {
          self.stats['cnFails_' + k] = (self.stats['cnFails_' + k] || 0) + 1;
          return setTimeout(() => c.reject('Envío fallido: no se pudo abrir el camino', failCode), k === 'hs' ? 4000 : 1500);
        }
        if (srv.token !== a.token || (srv.size > 0 && srv.size !== data.length)) { self.stats.cnBadTok = (self.stats.cnBadTok || 0) + 1; return setTimeout(() => c.reject('Envío fallido: sin confirmación', K + '_SEND'), 1500); }
        const setup = k === 'aw' ? 1500 : k === 'hs' ? 3000 : 1000, bps = k === 'aw' ? 10e6 : k === 'hs' ? 5e6 : 150e3;
        const ms = setup + Math.round(data.length / (bps / 1000));
        setTimeout(() => {
          self.radio.cnServers.delete(key);
          const host = srv.host;
          if (!self.radio.inRange(self, host) || host.offline || self.offline) return c.reject('Envío fallido: se cortó', K + '_SEND');
          self.stats['cnSends_' + k] = (self.stats['cnSends_' + k] || 0) + 1; self.stats['cnBytes_' + k] = (self.stats['cnBytes_' + k] || 0) + data.length;
          host.cnAckWait = host.cnAckWait || new Map();
          const tw = setTimeout(() => { if (host.cnAckWait.get(a.transferId)) { host.cnAckWait.delete(a.transferId); c.reject('Envío fallido: sin confirmación', K + '_SEND'); } }, 20000);
          host.cnAckWait.set(a.transferId, (ok) => { clearTimeout(tw); if (ok) c.resolve({ ok: true, bytes: data.length, ms, setupMs: setup, xferMs: ms - setup }); else { self.stats.cnNoAck = (self.stats.cnNoAck || 0) + 1; c.reject('Envío fallido: sin confirmación', K + '_SEND'); } });
          host.emit('onCaminoReceived', { k, transferId: a.transferId, data: host.opts.rxCorrupt ? NativePhone._corrupt(data) : data, bytes: data.length, readMs: ms - setup, ts: Date.now() });
        }, ms);
      }),
      caminoCancel: wrap('caminoCancel', (c, a) => {
        if (a.ack === 0 || a.ack === 1) { const w = self.cnAckWait && self.cnAckWait.get(a.transferId); if (!w) return c.resolve({ acked: false }); self.cnAckWait.delete(a.transferId); w(a.ack === 1); return c.resolve({ acked: true }); }
        if (a.enlace) (self.enlNo = self.enlNo || new Set()).add(a.transferId);
        if (a.enlace) { // F-38: quien lo pide quita su lado; la conexión que iba por esa red se cierra en los dos
          (self.radio.cnServers || new Map()).forEach((s, key) => { if (s.host === self && s.enlace && s.id === a.transferId) self.radio.cnServers.delete(key); });
          let nx = null; (self.awRed || new Map()).forEach((id, n) => { if (id === a.transferId) nx = n; });
          if (nx) { const peer = self.lanConns && self.lanConns.get(nx); self.awRed.delete(nx); if (peer && peer.awRed) peer.awRed.delete(self.lan.nx); self.stats.awCierres = (self.stats.awCierres || 0) + 1; self._lanClose(nx, false); }
          return c.resolve({ cancelled: !!nx });
        }
        let hit = null;
        (self.radio.cnServers || new Map()).forEach((s, key) => { if (s.host === self && s.k === a.k && s.id === a.transferId) hit = key; });
        if (hit === null) return c.resolve({ cancelled: false });
        self.radio.cnServers.delete(hit);
        self.stats.cnCancels = (self.stats.cnCancels || 0) + 1;
        self.emit('onCaminoReceived', { k: a.k, transferId: a.transferId, error: 'cancelado por quien envía' });
        c.resolve({ cancelled: true });
      }),
      // ===== Archivos grandes (Kotlin BigFile.kt, ronda 2756): "cifrado" a disco por trozos y paso de disco a disco.
      // Aquí se guardan los trozos en claro junto con la clave (bigOpen comprueba que la clave es la del emisor).
      // Mismo Wi-Fi ~20 MB/s, Wi-Fi Direct ~2 MB/s; se corta si el otro sale de la red / de alcance.
      bigBegin: wrap('bigBegin', (c, a) => {
        if (!/^[0-9a-f]{64}$/.test(String(a.key || ''))) return c.reject('clave no válida');
        self.big = self.big || new Map();
        self.big.set(a.id, { key: a.key, parts: [], done: false });
        c.resolve({ ok: true });
      }),
      bigAppend: wrap('bigAppend', (c, a) => {
        const b = self.big && self.big.get(a.id);
        if (!b || b.done) return c.reject('sin preparar', 'BIG_NONE');
        b.parts.push(Buffer.from(String(a.data || ''), 'base64'));
        if (a.last) b.done = true;
        const bytes = b.parts.reduce((n, x) => n + x.length, 0);
        self.stats.bigAppends = (self.stats.bigAppends || 0) + 1;
        self.stats.bigMaxSlice = Math.max(self.stats.bigMaxSlice || 0, String(a.data || '').length);
        // S10: como el nativo real (PluginFiles.kt bigAppend), al cerrar devuelve el SHA-256 del archivo (aquí sin cifrar: el del contenido)
        c.resolve({ bytes, enc: bytes + b.parts.length * 33, sha: a.last ? nodeCrypto.createHash('sha256').update(Buffer.concat(b.parts)).digest('hex') : undefined });
      }),
      bigStatus: wrap('bigStatus', (c, a) => {
        const b = self.big && self.big.get(a.id);
        c.resolve({ have: !!(b && b.done), bytes: b ? b.parts.reduce((n, x) => n + x.length, 0) + b.parts.length * 33 : 0 });
      }),
      bigDelete: wrap('bigDelete', (c, a) => { if (self.big) self.big.delete(a.id); c.resolve({ ok: true }); }),
      bigServe: wrap('bigServe', (c, a) => {
        if (!a.id || String(a.token || '').length < 16) return c.reject('id y token requeridos');
        self.radio.bigServers = self.radio.bigServers || new Map();
        const port = 30000 + Math.floor(Math.random() * 20000);
        self.radio.bigServers.set(port, { host: self, id: a.id, token: a.token });
        c.resolve({ port, have: (self.bigPartial && self.bigPartial.get(a.id)) || 0 }); // G: lo que llegó de un intento cortado
        setTimeout(() => { if (self.radio.bigServers.get(port)) { self.radio.bigServers.delete(port); self.emit('onBigDone', { id: a.id, dir: 'in', ok: false, error: 'Accept timed out' }); } }, 60000);
      }),
      bigSendLan: wrap('bigSendLan', (c, a) => {
        const peer = self.lanConns && self.lanConns.get(String(a.nx || '').toLowerCase());
        const srv = self.radio.bigServers && self.radio.bigServers.get(a.port);
        const b = self.big && self.big.get(a.id);
        const porAw = () => !!(peer && self.awRed && self.awRed.has(peer.lan && peer.lan.nx)), esAw = porAw(); // F-38
        const vivo = () => (esAw ? porAw() : !!self.wifiNet && peer.wifiNet === self.wifiNet);
        if (!peer || !vivo()) return c.reject('Sin Wi-Fi con ' + a.nx, 'LAN_DOWN');
        if (!b || !b.done) return c.reject('Nada que enviar', 'BIG_NONE');
        if (esAw && self.opts.awPuertoNo) return setTimeout(() => c.reject('Envío fallido: connect timed out', 'BIG_SEND'), 500); // el portero no deja otro puerto
        if (!srv || srv.host !== peer || srv.id !== a.id || srv.token !== a.token) return setTimeout(() => c.reject('Envío fallido: Connection refused', 'BIG_SEND'), 500);
        if (a.from > 0 && !(peer.bigPartial && peer.bigPartial.get(a.id) >= a.from)) return setTimeout(() => c.reject('Envío fallido: sin confirmación', 'BIG_SEND'), 500);
        self.radio.bigServers.delete(a.port);
        if (esAw) self.stats.awGrandes = (self.stats.awGrandes || 0) + 1;
        self._bigPush(peer, b, a.id, (esAw && self.opts.awBps) || 20e6, vivo, c, null, null, a.from);
      }),
      // ===== Archivos grandes por Bluetooth L2CAP (Kotlin bigServeL2 / bigSendL2, ronda 2758): canal de flujo sobre la
      // conexión Bluetooth (Android 10+; opts.noL2 = teléfono anterior). ~100 KB/s (opts.l2Bps); se corta si se alejan.
      // Llamadas de voz (Kotlin callAudio, ronda 2758): solo se anota el modo
      callAudio: wrap('callAudio', (c, a) => { self.callAudioOn = a.on === true; if (a.on !== true && self.pipVideo === true && !self.opts.pipSticky) { self.pipVideo = false; (self.pipLog = self.pipLog || []).push(false); } /* 3282: sin audio de llamada, fuera la marca de miniatura */ self.callSpeaker = a.on === true && a.speaker === true; self.keepScreenOn = a.on === true; self.proximity = a.on === true && a.speaker !== true; /* Kotlin 2769 callScreen */ self.callFgs = a.on === true ? 'micrófono' : 'normal'; /* Kotlin 2770 BleService.foreground */ self.audioFocus = a.on === true; /* Kotlin 2770 callFocus */ c.resolve({ fgs: self.callFgs, focus: a.on === true ? 'sí' : '', mode: a.on ? 3 : 0, speakerOn: self.callSpeaker, device: a.on ? (self.callSpeaker ? 'altavoz' : 'auricular') : 'ninguno', volCall: '5/7', volMedia: '9/15' }); }),
      // Kotlin 2770 ringerMode: modo del timbre (self.ringer: 'normal' | 'vibrate' | 'silent') y "No molestar" (self.dnd)
      ringerMode: wrap('ringerMode', (c) => c.resolve({ mode: self.ringer || 'normal', dnd: !!self.dnd })),
      // Kotlin 3134 ringback: tono de llamada saliente del sistema (ToneGenerator por el canal de llamada); se anota on/off
      // Kotlin setPipActive (#dueño 01-11): la videollamada en curso pasa a la miniatura del sistema al irse de la app; se anota
      setPipActive: wrap('setPipActive', (c, a) => {
        self.pipVideo = a.on === true; (self.pipLog = self.pipLog || []).push(a.on === true);
        // 3227: al quitarla con la ventanita abierta, el nativo la cierra (la app va atrás)
        if (a.on !== true && self.pipNow === true) { self.pipNow = false; self.pipClosed = (self.pipClosed || 0) + 1; }
        c.resolve({});
      }),
      // Kotlin 3278 callOut: por dónde suena la llamada (solo con self.callOut puesto por la prueba)
      callOut: wrap('callOut', (c) => c.resolve(self.callOut || {})),
      // Kotlin 3277 pipState: la verdad sobre la miniatura (self.pipNow: true/false; sin definir = nativo sin esa respuesta, como antes)
      pipState: wrap('pipState', (c) => c.resolve(typeof self.pipNow === 'boolean' ? { pip: self.pipNow, wanted: self.pipVideo === true } : {})),
      ringback: wrap('ringback', (c, a) => { self.ringbackOn = a.on === true; (self.ringbackLog = self.ringbackLog || []).push(a.on === true); c.resolve({ on: a.on === true }); }),
      l2Info: wrap('l2Info', (c) => c.resolve({ ok: !self.opts.noL2 && !self.opts.l2Apagado /* como el Kotlin: con el Bluetooth apagado o sin permiso, no */, sdk: self.opts.noL2 ? 28 : 33, payload: !self.opts.noL2 && !self.opts.noL2Payload })),
      bigServeL2: wrap('bigServeL2', (c, a) => {
        if (self.opts.noL2) return c.reject('L2CAP no disponible (Android 10+ y Bluetooth activo)', 'L2_NONE');
        if (!a.id || String(a.token || '').length < 16) return c.reject('id y token requeridos');
        self.radio.l2Servers = self.radio.l2Servers || new Map();
        const psm = 0x80 + Math.floor(Math.random() * 0x7f);
        self.radio.l2Servers.set(psm, { host: self, id: a.id, token: a.token });
        c.resolve({ psm, have: (self.bigPartial && self.bigPartial.get(a.id)) || 0 }); // G
        setTimeout(() => { if (self.radio.l2Servers.get(psm) && self.radio.l2Servers.get(psm).id === a.id) { self.radio.l2Servers.delete(psm); self.emit('onBigDone', { id: a.id, dir: 'in', ok: false, error: 'L2CAP: Accept timed out' }); } }, 60000);
      }),
      // ===== 3288: archivos MEDIANOS por el canal L2CAP (Kotlin l2PayloadHost / l2PayloadSend / l2PayloadCancel) =====
      // opts.noL2Payload = teléfono que no lo tiene (l2Info lo dice: la app ni lo anuncia ni lo usa); opts.l2pFail = el canal no se abre
      // (como un teléfono donde L2CAP falla); velocidad opts.l2Bps (por defecto ~1 MB/s, lo medido en el S23/S24)
      l2PayloadHost: wrap('l2PayloadHost', (c, a) => {
        if (self.opts.noL2) return c.reject('L2CAP no disponible (Android 10+ y Bluetooth activo)', 'L2_NONE');
        self.radio.l2pServers = self.radio.l2pServers || new Map();
        const psm = 0x80 + Math.floor(Math.random() * 100) * 2 + 1;
        self.radio.l2pServers.set(psm, { host: self, id: a.transferId, size: a.size, token: a.token || null });
        self.stats.l2pHosts = (self.stats.l2pHosts || 0) + 1;
        // M10d: lo que ya llegó de este archivo en un intento cortado (PayloadNet.Partials, 10 min)
        const part = self.l2pPartial && self.l2pPartial.get(a.transferId);
        c.resolve(part && Date.now() - part.at < 600000 ? { psm, have: part.data.length } : { psm, have: 0 });
        setTimeout(() => { const s = self.radio.l2pServers.get(psm); if (s && s.id === a.transferId && !s.conn /* PayloadNet.serve: los 15 s son para que conecten, no para mandar */) { self.radio.l2pServers.delete(psm); self.emit('onL2PayloadReceived', { transferId: a.transferId, error: 'Accept timed out' }); } }, 15000);
      }),
      l2PayloadSend: wrap('l2PayloadSend', (c, a) => {
        if (self.opts.noL2) return c.reject('L2CAP no disponible', 'L2_NONE');
        const mac = norm(a.deviceId || '');
        const peer = self.radio.phones.find((p) => p !== self && (norm(p.address) === mac || norm(p.initAddress) === mac));
        const srv = self.radio.l2pServers && self.radio.l2pServers.get(a.psm);
        const data = String(a.data || '');
        if (!peer || !srv || srv.host !== peer || srv.id !== a.transferId || !self.radio.inRange(self, peer) || peer.offline || self.offline || self.opts.l2pFail || peer.opts.l2pFail) {
          self.stats.l2pFails = (self.stats.l2pFails || 0) + 1;
          return setTimeout(() => c.reject('Envío fallido: read failed, socket might closed or timeout', 'L2_SEND'), 1500);
        }
        // T-L1: solo con el token del canal y el tamaño anunciado
        if (!srv.token || a.token !== srv.token || (srv.size > 0 && srv.size !== data.length)) { self.stats.l2pBadTok = (self.stats.l2pBadTok || 0) + 1; return setTimeout(() => c.reject('Envío fallido: sin confirmación', 'L2_SEND'), 1500); }
        // M10d: `from` = el otro ya tiene esos bytes (PayloadNet.head lo exige ≤ lo guardado; si no, conexión ajena)
        const from = Math.max(0, Number(a.from) || 0), part = peer.l2pPartial && peer.l2pPartial.get(a.transferId);
        if (from > 0 && (!part || part.data.length < from || part.data.slice(0, from) !== data.slice(0, from))) { self.stats.l2pBadFrom = (self.stats.l2pBadFrom || 0) + 1; return setTimeout(() => c.reject('Envío fallido: sin confirmación', 'L2_SEND'), 1500); }
        srv.conn = true;
        self.stats.l2pSentBytes = (self.stats.l2pSentBytes || 0) + (data.length - from); self.stats.l2pFrom = (self.stats.l2pFrom || []).concat([from]);
        const ms = 300 + Math.round((data.length - from) / ((self.opts.l2Bps || 1e6) / 1000));
        // opts.l2CutAt (0–1, una vez): el canal se corta a esa fracción ya mandando; quien recibe guarda lo que llegó
        if (self.opts.l2CutAt > 0 && !self._l2CutDone) {
          self._l2CutDone = true;
          const upTo = from + Math.floor((data.length - from) * self.opts.l2CutAt);
          return setTimeout(() => {
            self.radio.l2pServers.delete(a.psm);
            peer.l2pPartial = peer.l2pPartial || new Map(); peer.l2pPartial.set(a.transferId, { data: data.slice(0, upTo), at: Date.now() });
            self.stats.l2pSentBytes -= (data.length - upTo); // solo salió hasta el corte
            peer.emit('onL2PayloadReceived', { transferId: a.transferId, error: 'conexión cortada (' + upTo + ' de ' + data.length + ' bytes)' });
            c.reject('Envío fallido: read failed, socket might closed or timeout', 'L2_CUT');
          }, Math.round(ms * self.opts.l2CutAt));
        }
        setTimeout(() => {
          self.radio.l2pServers.delete(a.psm);
          if (peer.l2pPartial) peer.l2pPartial.delete(a.transferId);
          if (!self.radio.inRange(self, peer) || peer.offline || self.offline) return c.reject('Envío fallido: se cortó', 'L2_SEND');
          // T-E1: el byte de «recibido» sale cuando la app del otro lo descifró (l2PayloadCancel con ack)
          peer.l2AckWait = peer.l2AckWait || new Map();
          const tw = setTimeout(() => { if (peer.l2AckWait.get(a.transferId)) { peer.l2AckWait.delete(a.transferId); c.reject('Envío fallido: sin confirmación', 'L2_SEND'); } }, 20000);
          peer.l2AckWait.set(a.transferId, (ok) => {
            clearTimeout(tw);
            if (!ok) { self.stats.l2pNoAck = (self.stats.l2pNoAck || 0) + 1; return c.reject('Envío fallido: sin confirmación', 'L2_SEND'); }
            self.stats.l2pSends = (self.stats.l2pSends || 0) + 1; self.stats.l2pBytes = (self.stats.l2pBytes || 0) + data.length;
            c.resolve({ ok: true, bytes: data.length, ms, connectMs: 300 });
          });
          peer.emit('onL2PayloadReceived', { transferId: a.transferId, data: peer.opts.rxCorrupt ? NativePhone._corrupt(data) : data, bytes: data.length, readMs: ms - 300 }); // T-E1: opts.rxCorrupt = llega pero no se puede descifrar
        }, ms);
      }),
      l2PayloadCancel: wrap('l2PayloadCancel', (c, a) => {
        if (a.ack === 0 || a.ack === 1) { const w = self.l2AckWait && self.l2AckWait.get(a.transferId); if (!w) return c.resolve({ acked: false }); self.l2AckWait.delete(a.transferId); w(a.ack === 1); return c.resolve({ acked: true }); }
        let hit = null;
        (self.radio.l2pServers || new Map()).forEach((s, psm) => { if (s.host === self && s.id === a.transferId) hit = psm; });
        if (hit === null) return c.resolve({ cancelled: false });
        self.radio.l2pServers.delete(hit);
        self.stats.l2pCancels = (self.stats.l2pCancels || 0) + 1;
        self.emit('onL2PayloadReceived', { transferId: a.transferId, error: 'cancelado por quien envía' });
        c.resolve({ cancelled: true });
      }),
      bigSendL2: wrap('bigSendL2', (c, a) => {
        if (self.opts.noL2) return c.reject('L2CAP no disponible', 'L2_NONE');
        const mac = norm(a.deviceId || '');
        const peer = self.radio.phones.find((p) => p !== self && (norm(p.address) === mac || norm(p.initAddress) === mac));
        const b = self.big && self.big.get(a.id);
        if (!b || !b.done) return c.reject('Nada que enviar', 'BIG_NONE');
        const srv = self.radio.l2Servers && self.radio.l2Servers.get(a.psm);
        if (!peer || !srv || srv.host !== peer || srv.id !== a.id || srv.token !== a.token || !self.radio.inRange(self, peer) || peer.offline || self.offline) {
          self.emit('onBigDone', { id: a.id, dir: 'out', ok: false, error: 'L2CAP: read failed, socket might closed or timeout' });
          return setTimeout(() => c.reject('Envío fallido: read failed, socket might closed or timeout', 'BIG_SEND'), 1500);
        }
        if (a.from > 0 && !(peer.bigPartial && peer.bigPartial.get(a.id) >= a.from)) return setTimeout(() => c.reject('Envío fallido: sin confirmación', 'BIG_SEND'), 1500);
        self.radio.l2Servers.delete(a.psm);
        self.stats.l2Sends = (self.stats.l2Sends || 0) + 1;
        setTimeout(() => self._bigPush(peer, b, a.id, self.opts.l2Bps || 100e3, () => self.radio.inRange(self, peer) && !peer.offline && !self.offline, c, { l2: true }, null, a.from), 300);
      }),
      // G (11-12, Kotlin bigCancel): corta el envío grande en curso de ese id (la app lo pasa al Wi-Fi que volvió)
      bigCancel: wrap('bigCancel', (c, a) => {
        const act = self.bigActive && self.bigActive.get(a.id);
        if (!act) return c.resolve({ cancelled: false });
        act.cancelled = true; self.stats.bigCancels = (self.stats.bigCancels || 0) + 1;
        c.resolve({ cancelled: true });
      }),
      bigOpen: wrap('bigOpen', (c, a) => {
        const b = self.big && self.big.get(a.id);
        if (!b || !b.done) return c.resolve({ opened: false, reason: 'missing' });
        if (a.key !== b.key) return c.reject('No se pudo abrir: archivo dañado o clave incorrecta', 'BIG_OPEN');
        const all = Buffer.concat(b.parts);
        self.opened = self.opened || [];
        self.opened.push({ name: a.name, mime: a.mime, bytes: all.length, sha: nodeCrypto.createHash('sha256').update(all).digest('hex'), big: true });
        c.resolve({ opened: true });
      }),
      // Batería (opts.battery = { level, charging, powerSave }; por defecto 80 %, sin cargar)
      getPowerStatus: wrap('getPowerStatus', (c) => { const b = self.battery || self.opts.battery || { level: 80, charging: false, powerSave: false }; c.resolve({ level: b.level, charging: !!b.charging, powerSave: !!b.powerSave, idle: !!b.idle, interactive: b.interactive !== false, ignoringOpt: b.ignoringOpt !== false, net: self.wifiNet ? 'Wi-Fi' : 'datos móviles', ...(b.temp != null ? { temp: b.temp } : {}), ...(b.thermal != null ? { thermal: b.thermal } : {}) }); }), // 3020; 3256: temperatura y estado térmico si la prueba los da: + Doze, pantalla, optimización, red
      // Archivos (Kotlin: FileProvider + ACTION_VIEW; PdfRenderer). Aquí se registran las llamadas.
      openFile: wrap('openFile', (c) => {
        const b64 = c.getString('base64'); if (!b64) return c.reject('base64 requerido');
        self.opened = self.opened || [];
        self.opened.push({ name: c.getString('name'), mime: c.getString('mime'), bytes: Buffer.from(b64, 'base64').length, b64 });
        c.resolve({ opened: true });
      }),
      // 3161: enlace del chat abierto FUERA de NEXO (Kotlin openUrl: SharedText.httpUrl + Intent.ACTION_VIEW). Se registra la URL.
      openUrl: wrap('openUrl', (c) => {
        const u = c.getString('url') || '';
        const auth = u.replace(/^https?:\/\//i, '').split(/[/?#]/)[0];
        if (!/^https?:\/\/[^\s\\]+$/i.test(u) || u.length > 2048 || !auth || auth.indexOf('@') >= 0) return c.reject('solo enlaces http/https');
        (self.openedUrls = self.openedUrls || []).push(u);
        c.resolve({ opened: true });
      }),
      // COLA 31: vista previa real de un enlace (Kotlin PluginLinkPreview.kt + LinkPreview.kt, probado en tests/kotlin/LinkPreviewTest). Solo
      // existe si la prueba da opts.linkPreview(args, teléfono) → { status, title, image, host, to } (lo que el «sitio» y Tor dirían).
      ...(self.opts.linkPreview ? { linkPreview: wrap('linkPreview', (c, a) => {
        Promise.resolve().then(() => self.opts.linkPreview(a, self)).then((r) => c.resolve(r), (e) => c.reject(String((e && e.message) || e)));
      }) } : {}),
      pdfThumbnail: wrap('pdfThumbnail', (c) => {
        const b64 = c.getString('base64'); if (!b64) return c.reject('base64 requerido');
        const head = Buffer.from(b64.substring(0, 16), 'base64').toString('latin1');
        if (head.indexOf('%PDF') !== 0) return c.reject('PDF no legible: no es un PDF');
        const m = Buffer.from(b64, 'base64').toString('latin1').match(/\/Count (\d+)/);
        c.resolve({ thumb: Buffer.from('JPEG-1a-pagina').toString('base64'), pages: m ? Number(m[1]) : 1 });
      }),
      // F-150: la cuenta del internet recíproco (GwRecipHome.kt), con la regla de la app (mismos vectores que GwRecip.kt). La prueba la prepara en
      // self.recip = { regla: GwRecip, texto, dia }; sin eso, sin recorte
      gwRecip: wrap('gwRecip', (c, a) => {
        const R = self.recip, op = c.getString('op') || '';
        if (/^marca/.test(op)) return c.resolve(require('./gwmarca_gemelo').marcaOp(self.marca || (self.marca = { androidId: nodeCrypto.randomBytes(8).toString('hex'), dia: 20812 }), a || {})); // F-192
        if (!R) return c.resolve({ recortado: false, queda: -1, semanas: 0, aviso: false });
        const g = new R.regla(R.texto), d = R.dia;
        if (op === 'falla') g.falla(d, d); else if (op === 'presto') { g.presto(d, c.getString('id') || ''); R.prestoA = c.getString('id') || ''; } else if (op === 'pidio') g.pidio(d); else if (op === 'abre') g.abre(d);
        else if (op === 'gasta') g.gasta(d, c.getString('id') || '', c.getInt('bytes') || 0); else if (op === 'visto') g.visto(); else if (op === 'nace' && g.nace) g.nace(d, (c.getString('id') || '').toLowerCase());
        else if (op === 'sube') { const G = R.gente = R.gente || {}, q = c.getString('id') || ''; G[q] = (G[q] || 0) + (c.getInt('bytes') || 0); }
        else if (op === 'comprobante' || op === 'comprueba') { (R.red = R.red || []).push({ op, id: c.getString('id') || '', d: c.getString('d') || '' }); if (op === 'comprueba' && R.vale) (R.probados = R.probados || new Set()).add(c.getString('id') || ''); }
        else if (op === 'red' || op === 'oye' || op === 'rele' || op === 'hora') (R.red = R.red || []).push({ op, id: c.getString('id') || '', abre: c.getBoolean('abre', false), enlace: c.getString('enlace') || '', red: c.getString('red') || '', ms: c.getInt('ms') });
        else if (/^(cuenta|tope|archivo[A-Z])/.test(op)) { /* F-178 y F-184: abajo */ }
        else if (op) return c.reject('operación desconocida');
        if (g.soy) g.soy(String(self.advertisingId || '').toLowerCase());
        const out = { recortado: g.limitado ? g.limitado(d) : g.recortado(d), nueva: !!(g.nueva && g.nueva(d)), queda: g.queda(d), semanas: g.semanas(), aviso: g.aviso(d) };
        if (op === 'sube' || op === 'comprueba') out.comprobado = !!(R.probados && R.probados.has(c.getString('id') || ''));
        if (op === 'sube') { const q = c.getString('id') || ''; out.sube = R.gente[q]; if (R.reto && c.getBoolean('suyo', false) && out.sube >= 25600 && !out.comprobado && R.pedido !== q) { R.pedido = q; out.ct = R.reto; } }
        if (op === 'comprobante' && R.cp) out.cp = R.cp;
        // F-178: la cuenta de los archivos (GwCuenta.kt), con la regla de la app: self.recip.cuenta = { regla: GwCuenta, texto, mes }
        if (R.cuenta) {
          const K = R.cuenta, q = new K.regla(K.texto), id = c.getString('id') || '', n = c.getInt('bytes') || 0;
          q.mes(K.mes, true);
          if (op === 'archivoAbre') out.ok = q.abre(id, n); else if (op === 'archivoUsa') q.usa(id, n); else if (op === 'archivoCierra') q.cierra(id); else if (op === 'archivoQuedan') q.quedan((a && a.ids) || []);
          else if (op === 'archivoPresta') q.presta(n); else if (op === 'archivoDatos') out.ok = q.datos(n); else if (op === 'archivoBolsa') out.ok = q.bolsa(d, n); else if (op === 'archivoAviso') out.ok = q.aviso();
          K.texto = q.texto(); out.cuenta = { tiene: q.tiene(), prestado: q.prestado(), usado: q.usado(), datos: q.datosMes(), bolsa: q.bolsaHoy(d), mes: K.mes };
        }
        // F-184: lo gastado de los topes por hora y día, uno para la app y para el puente sin la app (GwTopes.kt)
        if (op === 'tope') {
          const P = R.topes = R.topes || { q: {}, t: 0 }, n = c.getInt('bytes') || 0, ya = Date.now();
          const suma = (k) => { const x = P.q[k] || [ya, 0, 0]; if (ya - x[0] >= 3600000) { x[0] = ya; x[1] = 0; } x[1] += n; x[2] += n; if (n) P.q[k] = x; return x.slice(); };
          out.tope = { de: suma(c.getString('id') || ''), enlace: suma('link|' + (c.getString('enlace') || '')), t: P.t += n, dia: P.dia === undefined ? Math.floor(ya / 86400000) : P.dia };
        }
        if (op === 'red' && R.dice) out.red = R.dice;
        R.texto = g.texto(); (R.ops = R.ops || []).push(op); c.resolve(out);
      }),
      saveToFile: wrap('saveToFile', function guardar(c) { const f = c.getString('filename'); const t = c.getString('content'); if (f == null) return c.reject('filename requerido'); if (t == null) return c.reject('content requerido'); if (self.moveFrozen) { self.stats.frozenSaves = (self.stats.frozenSaves || 0) + 1; return c.resolve({ success: true, frozen: true }); } if (self.failSaves && self.failSaves.test(f)) { self.stats.failedSaves = (self.stats.failedSaves || 0) + 1; return self._io(() => c.reject('Keystore no disponible (simulado)', 'KEYSTORE_UNAVAILABLE')); } /* S-29: slowSaves = { re, ms }: el archivo llega al disco tras ms; si la app muere antes, no llega */ if (self.slowSaves && self.slowSaves.re.test(f) && !c.__lento) { c.__lento = true; const v0 = self.vida || 0; return void setTimeout(() => { if ((self.vida || 0) === v0) guardar(c); }, self.slowSaves.ms); } self.files.set(f, t); self.stats.saves++; self.stats.saveBytes += t.length; self.stats.maxSave = Math.max(self.stats.maxSave, t.length); self._io(() => c.resolve({ success: true, path: '/data/' + f })); }),
      loadFromFile: wrap('loadFromFile', function cargar(c) { const f = c.getString('filename'); if (f == null) return c.reject('filename requerido'); /* F-ROTID: slowLoads = { re, ms } retrasa la lectura de ESOS archivos (almacén lento con el teléfono cargado) */ if (self.slowLoads && self.slowLoads.re.test(f) && !c.__lento) { c.__lento = true; self.stats.slowLoads = (self.stats.slowLoads || 0) + 1; return void setTimeout(() => cargar(c), self.slowLoads.ms); } if (self.failLoads && self.failLoads.test(f)) { self.stats.failedLoads = (self.stats.failedLoads || 0) + 1; return self._io(() => c.reject('Keystore no disponible (simulado)', 'KEYSTORE_UNAVAILABLE')); } /* 07-12 (Fénix A3): lectura que FALLA (≠ no existe) */ if (f === 'nexo_display_name.json' && !self.files.has(f) && !self.opts.bleUngranted && !self.opts.sinNombre) { const nm = String(self.name || '').trim(); if (/^[A-Za-zÀ-ÿ' -]+$/.test(nm)) return self._io(() => c.resolve({ exists: true, content: JSON.stringify({ name: nm, locked: true }), path: '/data/' + f })); } /* 05-12 (seguro del nombre): un teléfono que ya usaba la app trae su nombre (el del teléfono); el nuevo (bleUngranted) no */ if (!self.files.has(f)) return self._io(() => c.resolve({ exists: false, content: '' })); const content = self.files.get(f); self._io(() => c.resolve({ exists: true, content, path: '/data/' + f })); }),
      deleteFile: wrap('deleteFile', (c) => { if (self.moveFrozen) return c.resolve({ deleted: false, frozen: true }); c.resolve({ deleted: self.files.delete(c.getString('filename')) }); }),
      // ===== Pasar la cuenta a un teléfono nuevo (Kotlin moveReceive / moveSend + AccountMove.kt, ronda 2759; probado en
      // tests/kotlin/AccountMoveTest). Mismo Wi-Fi; ~5 MB/s. El nuevo guarda antes de confirmar; el viejo borra lo suyo al
      // confirmarse; los dos piden reiniciarse (self.restartWanted: la prueba los vuelve a arrancar)
      moveReceive: wrap('moveReceive', (c) => {
        if (!self.wifiNet) return c.reject('Conecta este teléfono a un Wi-Fi (el mismo que el otro)', 'NO_WIFI');
        self.radio.moveServers = self.radio.moveServers || new Map();
        const port = 40000 + Math.floor(Math.random() * 20000), hex = (n) => nodeCrypto.randomBytes(n).toString('hex');
        const srv = { host: self, id: 'move' + hex(6), token: hex(16), key: hex(32) };
        self.radio.moveServers.set(port, srv);
        c.resolve({ ip: '192.168.1.' + (10 + self.radio.phones.indexOf(self)), port, id: srv.id, token: srv.token, key: srv.key });
      }),
      // Permiso de un uso para moveSend (Kotlin movePermiso: FenixVeto.kt + FenixHuella.kt). self.huella: 'lista' (por defecto) | 'espera' | 'quitada' |
      // 'falla' | 'sin' (nunca la hubo: vale el bloqueo de pantalla); self.sinPantalla: sin bloqueo de pantalla
      movePermiso: wrap('movePermiso', (c) => {
        if (self.opts.noBiometric || self.sinPantalla) return c.resolve({ ok: false, none: true });
        const h = self.huella || 'lista';
        if (h !== 'lista' && h !== 'sin') return c.resolve({ ok: false, huella: h, falta: 3 * 86400000 });
        self.stats.bioAsked = (self.stats.bioAsked || 0) + 1; self.stats.pasarPor = h === 'lista' ? 'huella' : 'pantalla';
        const ok = self.bioAnswer === undefined ? true : !!self.bioAnswer;
        setTimeout(() => { if (ok && h === 'lista') self.permisoPasar = Date.now(); else if (ok) self.paso().pinBien(); c.resolve(ok ? { ok: true, contacto: h === 'sin' } : { ok: false, reason: 'Cancelado', code: 13 }); }, 50);
      }),
      // Sin huella: PasoContacto.kt. self.confiaDesde (ms): cuánto llevan ya los contactos de confianza (por defecto, de sobra)
      movePaso: wrap('movePaso', (c, a) => { if (a.op === 'cancela') self.permisoPasar = 0; self.paso().op(a).then((r) => { if (a.op === 'conf') { Object.values(self.paso().conf).forEach((x) => { if (!x.ya) { x.ya = 1; x.lleva += self.confiaDesde === undefined ? 9 * 86400000 : self.confiaDesde; } }); Object.keys(r.falta).forEach((g) => { r.falta[g] = Math.max(0, 3 * 86400000 - self.paso().conf[g].lleva); }); } c.resolve(r); }); }),
      moveSend: wrap('moveSend', (c, a) => {
        const pe = self.permisoPasar, pc = self.paso().gasta(a); self.permisoPasar = 0;
        if (!pc && (!pe || Date.now() - pe > 5 * 60000)) return c.reject('Confirma otra vez que eres tú', 'MOVE_PERMISO');
        const srv = self.radio.moveServers && self.radio.moveServers.get(a.port);
        if (!srv || !self.wifiNet || srv.host.wifiNet !== self.wifiNet || srv.id !== a.id || srv.token !== a.token || srv.key !== a.key || !String(a.ip).startsWith('192.168.1.')) {
          return setTimeout(() => { self.emit('onMoveDone', { dir: 'out', ok: false, error: 'Connection refused' }); c.reject('No se pudo pasar la cuenta: Connection refused', 'MOVE_SEND'); }, 500);
        }
        const peer = srv.host, travels = (n) => /^nexo_/.test(n) && !/^nexo_diag|^nexo_bg_inbox|\.nxtmp$/.test(n);
        self.moveFrozen = true;
        const pack = Array.from(self.files.entries()).filter(([n]) => travels(n));
        const bytes = pack.reduce((t, [, v]) => t + String(v).length, 0);
        self.stats.moveFiles = pack.length; self.stats.moveBytes = bytes;
        const ms = 300 + Math.round(bytes / 5000);
        self.emit('onMoveProgress', { dir: 'out', bytes: Math.round(bytes / 2), total: bytes }); peer.emit('onMoveProgress', { dir: 'in', bytes: Math.round(bytes / 2), total: bytes });
        setTimeout(() => {
          self.radio.moveServers.delete(a.port);
          peer.moveFrozen = true;
          Array.from(peer.files.keys()).filter(travels).forEach((n) => peer.files.delete(n));
          pack.forEach(([n, v]) => peer.files.set(n, v));
          peer.big = new Map(self.big || []);
          peer.restartWanted = true;
          peer.emit('onMoveDone', { dir: 'in', ok: true, files: pack.length, bytes });
          // Viejo: deja de anunciarse, suelta las conexiones y borra lo suyo
          self.advertisingId = null;
          Array.from(self.files.keys()).filter(travels).forEach((n) => self.files.delete(n));
          self.big = new Map();
          self.restartWanted = true;
          self.emit('onMoveDone', { dir: 'out', ok: true, files: pack.length, bytes });
          c.resolve({ ok: true, files: pack.length, bytes });
        }, ms);
      }),
      listFiles: wrap('listFiles', (c) => c.resolve({ files: Array.from(self.files.keys()), sizes: Array.from(self.files.values()).map((v) => String(v).length) })),
      // Seguridad fase 3 (Kotlin: AtRestStore + Keystore, BiometricPrompt, FLAG_SECURE). Aquí los archivos ya se
      // guardan "cifrados" de forma transparente. opts.noBiometric: el teléfono no tiene huella ni PIN.
      // self.bioAnswer: lo que responde el diálogo de huella (true = huella correcta; por defecto true).
      atRestStatus: wrap('atRestStatus', (c) => c.resolve({ active: true, migration: '0 archivo(s) cifrados ahora (3 ms)' })),
      biometricStatus: wrap('biometricStatus', (c) => c.resolve({ available: !self.opts.noBiometric, code: self.opts.noBiometric ? 11 : 0 })),
      biometricAuth: wrap('biometricAuth', (c) => {
        self.stats.bioAsked = (self.stats.bioAsked || 0) + 1;
        if (self.opts.noBiometric) return c.resolve({ ok: false, reason: 'sin huella', code: 11 });
        const ok = self.bioAnswer === undefined ? true : !!self.bioAnswer;
        // self.bioDuring(): lo que pasa mientras se pide (con el PIN, Android abre otra pantalla: la app "se va" y "vuelve")
        if (typeof self.bioDuring === 'function') self.bioDuring();
        setTimeout(() => c.resolve(ok ? { ok: true } : { ok: false, reason: 'Cancelado', code: 13 }), 50);
      }),
      // Wi-Fi normal (Kotlin: LanHub + NSD). opts.wifi = nombre de la red (o null). Mismo nombre = misma red: se
      // descubren (onLanPeer con la marca del otro), conectan (onLanUp en los dos) y se mandan mensajes en orden
      // (~20 MB/s). setWifi(red|null) en la prueba: salir de la red cierra sus conexiones; el otro solo se entera
      // si opts.lanSilent es falso (con TCP real, a veces no se entera: lo detecta la app por falta de latido).
      // peers: calidad que mide el latido nativo (opts.lanRtt = ida y vuelta simulada; un otro que se fue sin cerrar
      // deja de contestar: "idle" crece y a los 30 s el nativo cierra)
      // 3266 (COLA 27): la app avisa de un Wi-Fi sin internet (Kotlin reportNoInternetImpl → ConnectivityManager.reportNetworkConnectivity)
      reportNoInternet: wrap('reportNoInternet', (c, a) => {
        self.stats.noNetReports = (self.stats.noNetReports || 0) + 1; self.noNetPor = (self.noNetPor || []).concat([a && a.why]); c.resolve({ reported: true });
        if (self.opts.datosMoviles && !self.datos) setTimeout(() => { if (self.netSinSalida) self._datosPon(true, 'cell'); }, 2000);
      }),
      lanStatus: wrap('lanStatus', (c) => {
        const now = Date.now(), peers = [];
        if (self.lanConns) self.lanConns.forEach((p, nx) => {
          const alive = ((self.awRed && self.awRed.has(nx)) || (p.wifiNet && p.wifiNet === self.wifiNet)) && p.lanConns && self.lan && p.lanConns.get(self.lan.nx) === self;
          peers.push({ nx, rtt: alive ? (self.opts.lanRtt || 5) : -1, idle: alive ? 0 : now - ((self.lanStale && self.lanStale[nx]) || now) });
        });
        c.resolve({ supported: true, wifi: !!self.wifiNet, roaming: !!self.roaming, sat: self.netType === 'sat', datos: !!self.datos, sigue: !!self.sigue, solapa: !!self.solapa, ...(self.datos ? { noMedida: false } : {}), running: !!self.lan, port: self.lan ? self.lan.port : 0, peers });
      }),
      lanStart: wrap('lanStart', (c, a) => {
        const nx = String(a.nexoId || '').toLowerCase(), token = a.token;
        if (!nx || !token) return c.reject('nexoId y token requeridos');
        self.lan = Object.assign(self.lan || { port: 40000 + Math.floor(Math.random() * 20000) }, { nx, token, key: /^[0-9a-f]{64}$/.test(String(a.key || '')) ? a.key : '', epochS: Math.max(1, Number(a.epochS) || 900) }); // seguridad 07-12: con llave la marca rota sola (LanBeacon.currentToken)
        self.stats.lanStarts = (self.stats.lanStarts || 0) + 1;
        c.resolve({ port: self.lan.port, wifi: !!self.wifiNet });
        setTimeout(() => self._lanAnnounce(), 30);
      }),
      lanConnect: wrap('lanConnect', (c, a) => {
        c.resolve({ connecting: true });
        setTimeout(() => {
          const t = self.radio.phones.find((p) => p.name === a.host && p.lan && p.lan.port === a.port);
          if (!t || !self.lan || !self.wifiNet || t.wifiNet !== self.wifiNet) return;
          self._lanLink(t);
        }, 20);
      }),
      lanSend: wrap('lanSend', (c, a) => {
        const peer = self.lanConns && self.lanConns.get(String(a.nx || '').toLowerCase());
        const content = String(a.content || ''); self._ackApp(content);
        const porAw = !!(peer && self.awRed && self.awRed.has(peer.lan && peer.lan.nx)); // F-38
        if (!peer || (!self.wifiNet && !porAw)) return c.reject('Sin conexión Wi-Fi con ' + a.nx, 'LAN_DOWN');
        self.stats.lanOut = (self.stats.lanOut || 0) + 1; self.stats.lanOutBytes = (self.stats.lanOutBytes || 0) + content.length;
        const from = self.lan.nx;
        self._lanQ = (self._lanQ || Promise.resolve()).then(() => new Promise((done) => setTimeout(() => {
          // Llega solo si los dos siguen en la misma red y el otro aún tiene la conexión
          if ((porAw || (peer.wifiNet && peer.wifiNet === self.wifiNet)) && peer.lanConns && peer.lanConns.get(from) === self) { if (porAw) self.stats.awTextos = (self.stats.awTextos || 0) + 1; peer._lanLlega(from, content); }
          else self.stats.lanLost = (self.stats.lanLost || 0) + 1;
          done();
        }, 2 + content.length / ((self.opts.lanBps || 20e6) / 1000))));
        c.resolve({ sent: true });
      }),
      lanDrop: wrap('lanDrop', (c, a) => { self._lanClose(String(a.nx || '').toLowerCase(), false); c.resolve({ dropped: true }); }),
      lanStop: wrap('lanStop', (c) => { self._lanPara(); c.resolve({ stopped: true }); }),
      // Tor (Kotlin: TorService + servicio oculto + LanHub por SOCKS). Modelo: torStart tarda opts.torBootMs y da una
      // dirección .onion; torConnect a la .onion de otro teléfono con Tor lo conecta (onTorUp en los dos, con el NEXO ID
      // que cada uno dice tener: un impostor puede decir otro); torSend llega en orden con latencia (opts.torLatency,
      // por defecto 300 ms) y ~opts.torBps (50 KB/s). opts.noTor: Tor no arranca.
      torStatus: wrap('torStatus', (c) => c.resolve({ supported: true, running: !!self.tor, onion: self.tor ? self.tor.onion : '', port: 9878, peers: [] })),
      // FCM «despertador» (#87, Fase 2): token FCM de ESTE teléfono (fijo por teléfono en el modelo). En teléfono real
      // lo da FirebaseMessaging; aquí basta uno estable y único para probar el intercambio y el disparo del toque.
      getFcmToken: wrap('getFcmToken', (c) => c.resolve({ token: 'FCMTOK-' + self.name + '-0000000000000000000000000000', sealed: self.fcmSealed || '', sk: self.fcmSealK || '' })), // 14A: el sello (lo pone la prueba); SEG-1: la llave de boletos
      // NEXO Touch (2968): háptica del sistema — en el simulador solo se registra (kind, mode); así los tests no la confunden con navigator.vibrate (llamadas)
      // M2 (paquete multimedia): Kotlin PluginAvif.encodeAvifImpl. Solo en el teléfono con opts.avif (las demás pruebas de fotos miden JPEG);
      // devuelve una foto AVIF real de muestra (1280x960, avif_muestra.b64): aquí se prueba a quién va AVIF y que se pinta, no el códec.
      ...(self.opts.avif ? { encodeAvif: wrap('encodeAvif', (c, a) => { self.stats.avifEnc = (self.stats.avifEnc || 0) + 1; self.avifQ = a.quality; if (self.opts.avif === 'falla') return c.reject('AVIF: simulado', 'AVIF_FAIL'); c.resolve({ data: require('fs').readFileSync(require('path').join(__dirname, 'avif_muestra.b64'), 'utf8'), w: 1280, h: 960, ms: 420 }); }) } : {}),
      haptic: wrap('haptic', (c, a) => { self.haptics = (self.haptics || []).concat([{ kind: a.kind, mode: a.mode }]); c.resolve({}); }),
      hapticCaps: wrap('hapticCaps', (c) => c.resolve({ sdk: 34, hasVibrator: true, amplitude: true, primitives: true })),
      torStart: wrap('torStart', (c, a) => {
        c.resolve({ starting: true });
        self.stats.torStarts = (self.stats.torStarts || 0) + 1;
        setTimeout(() => {
          if (self.opts.noTor) { self.emit('onTorReady', { error: 'Tor no terminó de arrancar' }); return; }
          const base = 'abcdefghijklmnopqrstuvwxyz234567';
          let onion = ''; for (let i = 0; i < 56; i++) onion += base[(self.name.charCodeAt(0) * 7 + i * 13 + self.name.length) % 32];
          self.tor = { onion: onion + '.onion', nx: String(a.nexoId || '').toLowerCase(), conns: new Map() };
          self.emit('onTorReady', { onion: self.tor.onion, port: 9878 });
        }, self.opts.torBootMs || 1500);
      }),
      torConnect: wrap('torConnect', (c, a) => {
        if (a.datos && !self.datos) return c.reject('los datos ya se soltaron', 'SIN_DATOS');
        if (!self.tor && !a.datos) return c.reject('Tor no listo', 'TOR_DOWN');
        // Decisión 13A («Usar Tor siempre»): {url, ws} = WebSocket a un relé por Tor (Kotlin: WsClient por el SOCKS); {post} = el toque
        if (a.post) { self.stats.torPosts = (self.stats.torPosts || 0) + 1; return setTimeout(() => c.resolve({ status: 200 }), self.opts.torLatency || 300); }
        if (a.url) {
          const NodeWS = require('ws'); self.torWs = self.torWs || new Map();
          const cuenta = a.datos ? 'datosWsOpen' : 'torWsOpen'; self.stats[cuenta] = (self.stats[cuenta] || 0) + 1;
          const w = new NodeWS(a.url); self.torWs.set(a.ws, w);
          const lat = self.opts.torLatency || 300;
          w.on('open', () => setTimeout(() => self.emit('onTorWs', { ws: a.ws, ev: 'open' }), lat));
          w.on('message', (d) => setTimeout(() => self.emit('onTorWs', { ws: a.ws, ev: 'msg', data: String(d) }), lat));
          w.on('close', () => { if (self.torWs.get(a.ws) === w) { self.torWs.delete(a.ws); setTimeout(() => self.emit('onTorWs', { ws: a.ws, ev: 'close' }), lat); } });
          w.on('error', () => {});
          return c.resolve({ connecting: true });
        }
        c.resolve({ connecting: true });
        setTimeout(() => {
          const t = self.radio.phones.find((p) => p.tor && p.tor.onion === a.host && !p.offline);
          if (!t || !self.tor || t === self) return;
          self.tor.conns.set(t.tor.nx, t); t.tor.conns.set(self.tor.nx, self);
          self.emit('onTorUp', { nx: t.tor.nx }); t.emit('onTorUp', { nx: self.tor.nx });
        }, self.opts.torLatency || 300);
      }),
      torSend: wrap('torSend', (c, a) => {
        if (a.ws) { const w = self.torWs && self.torWs.get(a.ws); if (!w || w.readyState !== 1) return c.reject('sin conexión', 'TOR_DOWN'); w.send(String(a.content || '')); return c.resolve({ sent: true }); }
        const peer = self.tor && self.tor.conns.get(String(a.nx || '').toLowerCase());
        if (!peer || peer.offline || !peer.tor) return c.reject('Sin conexión Tor con ' + a.nx, 'TOR_DOWN');
        const content = String(a.content || ''), from = self.tor.nx;
        self.stats.torOut = (self.stats.torOut || 0) + 1;
        // Una conexión TCP: los paquetes van seguidos (la latencia no se suma por paquete); llegan en orden
        const now = Date.now(), lat = self.opts.torLatency || 300, xfer = content.length / ((self.opts.torBps || 50000) / 1000);
        self._torFree = Math.max(self._torFree || 0, now) + xfer;
        const at = Math.max(self._torFree + lat, self._torLast || 0);
        self._torLast = at;
        setTimeout(() => { if (peer.tor && peer.tor.conns.get(from) === self) peer.emit('onTorMessage', { nx: from, content }); }, at - now);
        c.resolve({ sent: true });
      }),
      torDrop: wrap('torDrop', (c, a) => {
        if (a.ws) { const w = self.torWs && self.torWs.get(a.ws); if (w) { self.torWs.delete(a.ws); try { w.close(); } catch (e) {} } return c.resolve({ dropped: true }); }
        const nx = String(a.nx || '').toLowerCase(), peer = self.tor && self.tor.conns.get(nx);
        if (peer) { self.tor.conns.delete(nx); self.emit('onTorDown', { nx }); if (peer.tor) { peer.tor.conns.delete(self.tor.nx); peer.emit('onTorDown', { nx: self.tor.nx }); } }
        c.resolve({ dropped: true });
      }),
      torStop: wrap('torStop', (c) => { if (self.torWs) { self.torWs.forEach((w) => { try { w.close(); } catch (e) {} }); self.torWs.clear(); } if (self.tor) self.tor.conns.forEach((p, nx) => { if (p.tor) { p.tor.conns.delete(self.tor.nx); p.emit('onTorDown', { nx: self.tor.nx }); } }); self.tor = null; c.resolve({ stopped: true }); }),
      // Notificaciones de mensajes (MsgNotifier.kt): una por chat con su número; el icono de la app suma los números
      // Kotlin 3012 setKxCard: la app deja su «tarjeta» (kx sin paquete de claves) para que el nativo conteste con la app dormida
      setKxCard: wrap('setKxCard', (c, a) => {
        const card = String((a && a.card) || '');
        let ok = card.length >= 40 && card.length <= 1500;
        try { const o = JSON.parse(card); ok = ok && o.type === 'kx' && String(o.from || '').length === 10 && !!o.pk && !('rq' in o); } catch (e) { ok = false; }
        if (!ok) return c.reject('tarjeta no válida');
        self.kxCard = card; c.resolve({ ok: true });
      }),
      markMsgsSeen: wrap('markMsgsSeen', (c, a) => { if (!self.seenMsgs) self.seenMsgs = new Set(); ((a && a.ids) || []).forEach((x) => self.seenMsgs.add(String(x))); c.resolve({ count: ((a && a.ids) || []).length }); }),
      notifyMessage: wrap('notifyMessage', (c, a) => { c.resolve({ count: self._postNotif(a.chatId, a.name, a.msgId, a.text, {}) }); }),
      // 3094 (Kotlin NotifAvatars + setNotifAvatar): la foto del contacto para sus avisos, solo en memoria (img '' = quitarla)
      setNotifAvatar: wrap('setNotifAvatar', (c, a) => {
        const id = String((a && a.chatId) || '').toLowerCase(), img = String((a && a.img) || '');
        if (!id) return c.reject('falta chatId');
        if (!self.notifAvatars) self.notifAvatars = new Map();
        if (img && img.length <= 90000) self.notifAvatars.set(id, img); else self.notifAvatars.delete(id);
        c.resolve({});
      }),
      // Ronda 2763 (MsgNotifier.incomingCall): aviso de llamada con tono; Contestar / Rechazar quedan en pendingAnswer / pendingDecline
      notifyCall: wrap('notifyCall', (c, a) => { self._incomingCall(a.chatId, a.name, !!a.video, a.offerId || '', { grupo: a.grupo }); c.resolve({}); }),
      clearCall: wrap('clearCall', (c, a) => {
        const f = String((a && a.chatId) || '').toLowerCase(), h = self._avisoDe(f), n = h && self[h];
        if (!a || !a.missed) self._callAtendida(f);
        else { if (h) self[h] = null; if (n) self._missedCall(n); else if (a.hidden && f) self._missedCall({ from: f, name: a.name, video: !!a.video, offer: a.offerId || '' }); }
        c.resolve({});
      }),
      // Kotlin 2765: avisos con la pantalla apagada (opts.alerts = { notifications, fullScreen, battery } para empezar sin
      // algún permiso; "Arreglar" lo concede como si el usuario lo aceptara en los ajustes)
      alertSettings: wrap('alertSettings', (c) => { const a = Object.assign({ notifications: true, fullScreen: true, overlay: true, battery: true }, self.opts.alerts || {}, self.alertFix || {}); c.resolve(Object.assign({}, a, { wakeOnMessage: self.wakeOnMsg !== false, vendor: self.opts.vendor || '' })); }), // (2772: fabricante)
      setWakeOnMessage: wrap('setWakeOnMessage', (c, a) => { self.wakeOnMsg = a.on !== false; c.resolve({}); }),
      // 13-11 (Kotlin ScreenShareService): compartir pantalla. opts.screenDenied = el usuario dice que no al aviso de Android.
      // Con permiso, una imagen (JPEG mínimo) cada 1000/fps ms hasta screenShareStop; screenStopBySystem() = Android la corta.
      screenShareStart: wrap('screenShareStart', (c, a) => {
        self.stats.screenAsks = (self.stats.screenAsks || 0) + 1;
        if (self.opts.screenDenied) return setTimeout(() => c.resolve({ granted: false }), 300);
        if (!self.screenTimer) {
          self.stats.screenStarts = (self.stats.screenStarts || 0) + 1;
          const jpg = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==';
          self.screenTimer = setInterval(() => { self.stats.screenFrames = (self.stats.screenFrames || 0) + 1; self.emit('onScreenFrame', { d: jpg, w: 444, h: 960 }); }, Math.round(1000 / (Number(a.fps) || 5)));
        }
        setTimeout(() => c.resolve({ granted: true }), 300);
      }),
      screenShareStop: wrap('screenShareStop', (c) => { self.stats.screenStops = (self.stats.screenStops || 0) + 1; if (self.screenTimer) { clearInterval(self.screenTimer); self.screenTimer = null; self.emit('onScreenShareStopped', {}); } c.resolve({}); }),
      // COLA 22 (SilencedPolicy.kt): self.silenced = { messages:'ok|off|quiet', calls:'ok|off|quiet', filter:1..4 }; silencedOpen arregla lo que abre
      // Modo concierto, parte nativa (ConciertoNative.kt): los modos con sus claves y la marca de «te busco» que leyó la app
      ccSetModes: wrap('ccSetModes', (c, a) => { try { self.ccModes = JSON.parse(a.json || '{}'); } catch (e) { self.ccModes = null; } c.resolve(); }),
      ccMark: wrap('ccMark', (c, a) => { (self.ccMarks = self.ccMarks || []).push({ from: a.from, cs: a.cs }); c.resolve(); }),
      silencedState: wrap('silencedState', (c) => { const z = self.silenced || {}, f = z.filter || 1, m = z.messages || 'ok', k = z.calls || 'ok', iss = [];
        if (m === 'off') iss.push('msg_off'); if (k === 'off') iss.push('call_off'); if (m === 'quiet') iss.push('msg_quiet'); if (k === 'quiet') iss.push('call_quiet');
        if (f > 1) iss.push(f >= 3 ? 'dnd_total' : 'dnd_priority'); c.resolve({ messages: m, calls: k, dnd: f > 1, dndKind: f >= 3 ? 'total' : f === 2 ? 'priority' : 'none', issues: iss, appEnabled: true }); }),
      silencedOpen: wrap('silencedOpen', (c, a) => { (self.silencedOpened = self.silencedOpened || []).push(a.what); const z = self.silenced = self.silenced || {};
        if (a.what === 'messages') z.messages = 'ok'; else if (a.what === 'calls') z.calls = 'ok'; else if (a.what === 'dnd') z.filter = 1; c.resolve({ opened: true }); }),
      openAlertSetting: wrap('openAlertSetting', (c, a) => { (self.alertOpened = self.alertOpened || []).push(a.what); if ((self.opts.alertSticky || []).indexOf(a.what) < 0) self.alertFix = Object.assign({}, self.alertFix, { [a.what]: true }); /* alertSticky: el ajuste sale en gris (F-132) */ c.resolve({ opened: true }); }),
      callScreenDone: wrap('callScreenDone', (c) => { self.overLock = false; c.resolve({}); }),
      // Kotlin CallFront.vista (F-132): la página dice si su pantalla de llamada está puesta; ring: el aviso va callado y el tono lo pone ella (opts.callRing)
      callUnlock: wrap('callUnlock', (c) => { c.resolve({ ok: !self.opts.locked }); }), // Kotlin CallFront.desbloquea: bloqueado y sin desbloquear → no
      callScreenShown: wrap('callScreenShown', (c, a) => { self.callShown = a.on === true; c.resolve({ ring: self.callShown && self.opts.callRing === true }); }),
      callAction: wrap('callAction', (c) => {
        const o = {};
        if (self.pendingAnswer) { o.answer = self.pendingAnswer; o.answerOffer = self.pendingAnswerOffer || ''; }
        if (self.pendingDecline) { o.declined = self.pendingDecline; o.declinedOffer = self.pendingDeclineOffer || ''; }
        Object.assign(o, self.pendingDecline2 || {}); self.pendingDecline2 = null;
        self.pendingAnswer = null; self.pendingDecline = null; self.pendingAnswerOffer = ''; self.pendingDeclineOffer = '';
        c.resolve(o);
      }),
      // Escucha nativa de internet en segundo plano (NetBg.kt; probada en tests/kotlin/NetBgTest): se guarda la configuración
      // 3033: lo recibido en segundo plano para la app (la prueba lo pone en self.netBgInbox; NetBg.drainForApp en Kotlin)
      // 3207: solicitudes de contacto de cerca: la batería acepta sola (como antes del cambio); opts.nearAutoAccept === false la apaga
      simNearAutoAccept: wrap('simNearAutoAccept', (c) => { c.resolve({ on: self.opts.nearAutoAccept !== false }); }),
      netBgDrain: wrap('netBgDrain', (c) => { const ev = (self.netBgInbox || []).slice(), gaps = self.netBgGaps || {}, conf = NativePhone.confirma(); if (!conf) self.netBgInbox = []; self.netBgGaps = {}; c.resolve(Object.assign({ events: ev, gaps: gaps }, conf ? { red: (self._netBase || 0) + ev.length } : {})); }),
      rxGuardado: wrap('rxGuardado', (c, a) => { self._rxGuardado(a); c.resolve({}); }), // F-73
      // 3205: gaps = relés que la escucha nativa soltó con datos → desde cuándo
      // 3268 (fase 3, COLA 29; Kotlin NetOutbox + netOutboxSetImpl): la app deja la lista ENTERA de sus textos pendientes ya cifrados
      // (reemplaza a la anterior; lo que no cuadra se salta, como NetOutbox.valid). Subirlos a los relés: netbg_mock.pumpOutbox
      netOutboxSet: wrap('netOutboxSet', (c, a) => {
        const { validItem } = require('./netbg_mock');
        const prev = (self.outbox && self.outbox.items) || [];
        // 3281 (NetOutbox.chunksOf): un archivo pequeño trae sus trozos (ev: eventos ya firmados, kind 1064, hasta 26); «ck» sin ev = «ya
        // los tienes» (solo vale si se tienen: si no, va en miss). opts.noOutboxFiles = el nativo de antes (no entiende archivos).
        const chunksOf = (ev) => { if (!Array.isArray(ev) || !ev.length || ev.length > 26) return null; const out = []; for (const s of ev) { let o = null; try { o = JSON.parse(s); } catch (e) {} if (typeof s !== 'string' || s.length > 70000 || !o || o.kind !== 1064 || !/^[0-9a-f]{64}$/.test(o.id || '') || !o.content || o.content.length > 60000) return null; out.push({ id: o.id, ev: s, ok: false }); } return out; };
        const miss = [];
        let nFiles = 0;
        const btDe = (x) => !!(x.bt && self.btSpool && self.btSpool.has(x.id)), btNo = (a.items || []).filter((x) => x && x.bt && !btDe(x)).map((x) => x.id); // F-70
        const items = (a.items || []).filter((x) => validItem(x) || (btDe(x) && validItem(Object.assign({}, x, { p: 'x' })))).slice(0, 100).map((x) => {
          const old = prev.find((y) => y.id === x.id && y.nx === x.nx && !(y.bt && !y.chunks && x.p && (x.ev || !x.ck))); if (old && !old.chunks && x.ck) miss.push(x.id);
          if (old && btDe(x)) old.bt = true;
          if (old) { if (old.chunks) nFiles++; return old; }
          const it = { id: x.id, nx: x.nx, p: x.p, at: x.at || Date.now(), wk: x.wk || '', mf: x.mf || '', rl: Array.isArray(x.rl) ? x.rl : [] }; // rl (F-75b): los relés del puntero
          if (btDe(x)) { it.bt = true; it.holdUntil = Date.now() + 20000; }
          if (x.ev || x.ck) {
            if (self.opts.noOutboxFiles) return null;
            // F-36 (NetOutbox.grandeDe): un archivo grande trae los ids de sus trozos (ya entregados por tandas: netOutboxPut) y cuáles subió ya la app
            if (Array.isArray(x.ids)) {
              const g = (self.bigChunks || new Map()).get(x.id);
              if (!g || x.ids.length !== x.ck || !x.ids.every((id, k) => g[k] && g[k].id === id)) { miss.push(x.id); return null; }
              if (nFiles >= 4) return null;
              it.chunks = x.ids.map((id, k) => ({ id, ev: g[k].ev, ok: (x.up || []).includes(k) })); it.big = true; nFiles++; g.enCurso = false;
              return it;
            }
            if (!x.ev) { miss.push(x.id); return null; }
            const ch = chunksOf(x.ev);
            if (!ch || nFiles >= 4) return null;
            it.chunks = ch; nFiles++;
            self.stats.outboxEvBytes = (self.stats.outboxEvBytes || 0) + x.ev.reduce((n, s) => n + s.length, 0);
          }
          return it;
        }).filter(Boolean);
        // 3279: las claves de los códigos rotativos de esos contactos (nx → hex 64) y la duración de la época: solo de quien tiene algo pendiente
        // esperas eternas, puntos 1 y 2 (NetOutbox.setSeek): a quién buscar aunque lo suyo ya esté en su buzón (un día como mucho)
        const seekPrev = (self.outbox && self.outbox.seek) || new Map(), seek = new Map();
        if (Array.isArray(a.seek)) a.seek.slice(0, 50).forEach((x) => { const nx = String(x || '').trim().toLowerCase(); if (/^nx[0-9a-z]{8}$/.test(nx)) seek.set(nx, seekPrev.get(nx) || (Date.now() + 86400000)); });
        else seekPrev.forEach((v, k) => seek.set(k, v));
        const near = Array.isArray(a.near) ? a.near.map((x) => String(x || '').trim().toLowerCase()).filter((nx) => /^nx[0-9a-z]{8}$/.test(nx)).slice(0, 200) : ((self.outbox && self.outbox.near) || []); // F-BTSINRED-c (NetOutbox.setNear)
        const rk = {}; Object.keys(a.rk || {}).forEach((nx) => { if ((items.some((x) => x.nx === nx) || seek.has(nx) || near.includes(nx)) && /^[0-9a-f]{64}(,[0-9a-f]{64})?$/.test(String(a.rk[nx]))) rk[nx] = String(a.rk[nx]); });
        self.outbox = { items, f: a.f || '', url: a.url || '', rk, ep: Math.max(1, Number(a.ep) || 900), seek, near };
        if (self.bigChunks) self.bigChunks.forEach((g, id) => { if (!g.enCurso && !items.some((x) => x.id === id)) self.bigChunks.delete(id); }); // F-36 (NetBgHome.sweepBlobs)
        self._outboxTickStart();
        (a.links || []).slice(0, 64).forEach((l) => { if (l) self._outboxLearn(norm(String(l.mac || '')), String(l.nx || '').toLowerCase()); }); // 3269
        self.outboxCalls = (self.outboxCalls || 0) + 1;
        c.resolve({ n: items.length, sent: items.filter((x) => x.okAt).map((x) => x.id), have: items.filter((x) => x.chunks).map((x) => x.id), miss, btNo });
      }),
      netOutboxList: wrap('netOutboxList', (c) => { c.resolve({ items: ((self.outbox && self.outbox.items) || []).map((x) => ({ id: x.id, nx: x.nx, ok: !!x.okAt, okAt: x.okAt || 0, ck: (x.chunks || []).length, up: (x.chunks || []).filter((k) => k.ok).length, ui: x.big ? x.chunks.map((k, i) => (k.ok ? i : -1)).filter((i) => i >= 0) : undefined })) }); }),
      // F-36 (Kotlin netOutboxPut/Up/Ev): los trozos de un archivo grande llegan por tandas y se quedan en el disco del teléfono; la app apunta
      // los que sube ella y, si vuelve con el proceso muerto a la mitad, lee de aquí los que faltan (los mismos, ya cifrados)
      netOutboxBt: wrap('netOutboxBt', (c, a) => { (self.btSpool = self.btSpool || new Map()).set(a.id, { h: a.h, d: a.d }); c.resolve({ ok: true }); }), // F-70 (Kotlin BigSpool.putBt)
      netOutboxPut: wrap('netOutboxPut', (c, a) => {
        if (self.opts.noOutboxBig) return c.resolve({ ok: false });
        const m = self.bigChunks || (self.bigChunks = new Map());
        if (!m.has(a.id) && m.size >= 2) return c.resolve({ ok: false, why: 'lleno' });
        const g = m.get(a.id) || []; g.enCurso = true; m.set(a.id, g);
        self.stats.outboxPutMax = Math.max(self.stats.outboxPutMax || 0, (a.ev || []).reduce((n, s) => n + s.length, 0));
        for (let j = 0; j < (a.ev || []).length; j++) { const o = JSON.parse(a.ev[j]); if (o.kind !== 1064 || a.ev[j].length > 70000) return c.resolve({ ok: false }); g[a.i + j] = { id: o.id, ev: a.ev[j] }; }
        setTimeout(() => c.resolve({ ok: true }), self.opts.outboxPutMs || 0); // un teléfono lento guardando
      }),
      netOutboxUp: wrap('netOutboxUp', (c, a) => { const x = ((self.outbox && self.outbox.items) || []).find((y) => y.id === a.id); if (x && x.chunks && x.chunks[a.i] && x.chunks[a.i].id === a.ev) x.chunks[a.i].ok = true; c.resolve({}); }),
      netOutboxEv: wrap('netOutboxEv', (c, a) => { const g = (self.bigChunks || new Map()).get(a.id); c.resolve({ ev: (g && g[a.i] && g[a.i].ev) || '' }); }),
      netOutboxDrop: wrap('netOutboxDrop', (c, a) => {
        if (self.bigChunks) self.bigChunks.delete(a.id);
        if (self.btSpool) self.btSpool.delete(a.id);
        if (self.outbox) self.outbox.items = self.outbox.items.filter((x) => x.id !== a.id);
        (self.outboxDrops = self.outboxDrops || []).push(a.id);
        c.resolve({});
      }),
      netBgConfig: wrap('netBgConfig', (c, a) => { self.netBg = a; self.netBgCalls = (self.netBgCalls || 0) + 1; c.resolve({ contacts: (a.contacts || []).length, running: false }); }),
      // 3219 (Kotlin setMutedChats → MutedChats): la app da los chats silenciados [{id, until}] (until ms; 0 = siempre)
      // D-5 (Kotlin setProgramados → Programados): para quién y cuándo, sin el texto
      setProgramados: wrap('setProgramados', (c, a) => { self.programados = (a && a.lista) || []; self.programadosFuera = (self.programadosFuera || []).concat((a && a.fuera) || []); c.resolve({ ok: true }); }),
      // F-196 (Kotlin avisoBotones → AvisoBotonesHome): lo tocado en los avisos que la app aún no recogió. hechas/mudosHechos: ya lo cuida la app; noSalen: no puede salir (AvisoLibro.noSale: el aviso lo dice)
      avisoBotones: wrap('avisoBotones', (c, a) => {
        if (a && a.llaves) self._respLl().pon(JSON.parse(JSON.stringify(a.llaves)));
        const p = self._pend(); self.avisoPide = (self.avisoPide || 0) + 1; self.avisoHechas = (self.avisoHechas || []).concat((a && a.hechas) || []);
        self.avisoNo = (self.avisoNo || []).concat((a && a.noSalen) || []); self.avisoSin = (self.avisoSin || []).concat((a && a.sinChat) || []); ((a && a.sinChat) || []).forEach((id) => { const x = p.resp.get(id); if (x && !x.di) Object.assign(x, { no: 1, di: 1 }); }); // sinChat: AvisoLibro.sinSuChat, aquí siempre como la que no cabe en el aviso (se queda)
        ((a && a.hechas) || []).concat((a && a.noSalen) || []).forEach((id) => p.resp.delete(id)); ((a && a.mudosHechos) || []).forEach((id) => p.mudos.delete(id));
        c.resolve({ resp: Array.from(p.resp.values()), mudos: Array.from(p.mudos.values()), quedan: self._respLl().quedan() });
      }),
      setMutedChats: wrap('setMutedChats', (c, a) => {
        // Bloqueo (24-11): lo que no viene (chats o blocked) se queda como estaba
        if (a && Array.isArray(a.blocked)) { self.blocked = new Set(); a.blocked.forEach((x) => { const id = String(x || '').toLowerCase(); if (/^nx[0-9a-z]{8}$/.test(id)) self.blocked.add(id); }); self.blockedCalls = (self.blockedCalls || 0) + 1; }
        if (a && Array.isArray(a.ocultos)) { self.ocultos = new Map(a.ocultos.map((x) => [String(x.id).toLowerCase(), !!x.vib])); self.ocultosAb = new Set(a.ocultosAb || []); // D-11
          // y lo que ya estuviera puesto de los que callan se quita, si el Kotlin lo hace (setMutedChatsImpl)
          if (/ocultoCallado\(it, v\)\) \{ av\.clear\(it\)/.test(require('fs').readFileSync(require('path').join(__dirname, '../../plugins/nexo-ble/android/src/main/java/com/nexo/ble/PluginBackground.kt'), 'utf8'))) {
            const v = self.appActive !== false && !self.closedMode && !self.jsFrozen;
            self.ocultos.forEach((x, id) => { if (!(v && self.ocultosAb.has(id))) { self.notifications.delete(id); if (self.missed) self.missed.delete(id); } });
          }
        }
        if (a && Array.isArray(a.evid)) self.evid = new Set(a.evid.map((x) => String(x).toLowerCase())); // F-91
        if (a && Array.isArray(a.blockedPast)) self.blockedPast = new Map(a.blockedPast.map((x) => [String(x.id).toLowerCase(), x.p])); // F-90
        if (a && Array.isArray(a.removed)) { self.removed = new Set(a.removed); self.removedGrp = new Set(a.removedGrp || []); } // F-90
        if (a && typeof a.sinSello === 'boolean') self.sinSello = a.sinSello;
        if (a && Array.isArray(a.comun)) self.comun = new Map(a.comun.map((x) => [String(x.id).toLowerCase(), new Set(x.g || [])])); // SEG-R 10
        if (a && Array.isArray(a.chats)) {
          self.muted = new Map(); self.mutedCalls = (self.mutedCalls || 0) + 1;
          a.chats.forEach((x) => { const id = String((x && x.id) || '').toLowerCase(), u = Number(x && x.until); if (/^(nx|gr)[0-9a-z]{8}$/.test(id) && isFinite(u) && u >= 0) self.muted.set(id, u); });
          self._pend().mudos.forEach((x) => { if (x.until < 0) self.muted.delete(x.chat); else self.muted.set(x.chat, x.until); }); // F-196: lo del aviso gana hasta que la app lo recoge (AvisoBotones.conMudos)
        }
        if (a && Array.isArray(a.sinMn)) self.sinMn = new Set(a.sinMn.map((x) => String(x).toLowerCase())); // D-1
        if (a && a.avisos) self.avisos = { all: a.avisos.all !== false, hid: new Set((a.avisos.hid || []).map((x) => String(x).toLowerCase())), yo: String(a.avisos.yo || '').toLowerCase(), k: a.avisos.k || {}, nr: a.avisos.nr || [] }; // F-72 y D-8
        c.resolve({ chats: self.muted ? self.muted.size : 0, blocked: self.blocked ? self.blocked.size : 0 });
      }),
      // F-91 (Kotlin EvidCaja y PluginEvidencia): lo de un bloqueado con evidencia, guardado aparte sin la app, y el sello del teléfono
      evidCaja: wrap('evidCaja', (c, a) => { const l = self.evidBox = self.evidBox || []; if (a && a.guardado > 0) { l.splice(0, a.guardado); return c.resolve({ ok: true }); } c.resolve({ n: l.length, l: l.map((x) => ({ d: x.d, c: x.c, ts: x.ts })) }); }),
      evidFirma: wrap('evidFirma', (c, a) => {
        if (!self.evidKey) self.evidKey = nodeCrypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
        const j = self.evidKey.publicKey.export({ format: 'jwk' });
        c.resolve({ sig: nodeCrypto.sign('sha256', Buffer.from('nexo-evid|' + a.h), { key: self.evidKey.privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64'), pub: Buffer.concat([Buffer.from([4]), Buffer.from(j.x, 'base64url'), Buffer.from(j.y, 'base64url')]).toString('base64') });
      }),
      shareImage: wrap('shareImage', (c, a) => { (self.shared = self.shared || []).push(a); c.resolve({ shared: true }); }),
      saveToGallery: wrap('saveToGallery', (c, a) => { (self.gallery = self.gallery || []).push(a); c.resolve({ saved: true }); }),
      // C1 (2777): la app nos da las claves de firma del ✓✓ del modo cerrado (como el Kotlin setAckKeys)
      // diag. 3232 (Kotlin setAddKeysImpl): claves de los agregados de cerca en curso; solo firman/comprueban la prueba de vida del enlace
      setAddKeys: wrap('setAddKeys', (c, a) => { self.addKeys = new Map(); (a.keys || []).forEach((k) => { try { self.addKeys.set(String(k.nx).toLowerCase(), Buffer.from(k.key, 'base64')); } catch (e) {} }); if (!self.closedMode) { const now = Date.now(); self._linkOut(self.linkFsm.keys(now), now); } c.resolve({ keys: self.addKeys.size }); }),
      setAckKeys: wrap('setAckKeys', (c, a) => { self.ackRetos = new Set((a.keys || []).filter((k) => k.r === 1).map((k) => String(k.nx).toLowerCase())); self.ackDesde = new Map((a.keys || []).filter((k) => k.d > 0).map((k) => [String(k.nx).toLowerCase(), k.d])); if (a.miembros) self.miembros = new Map(); (a.miembros || []).forEach((k) => self.miembros.set(String(k.nx).toLowerCase(), { k: Buffer.from(k.key, 'base64'), g: new Set(k.g) })); self.ackKeys = new Map(); (a.keys || []).forEach((k) => { try { self.ackKeys.set(String(k.nx).toLowerCase(), Buffer.from(k.key, 'base64')); } catch (e) {} }); if (!self.closedMode) { const now = Date.now(); self._linkOut(self.linkFsm.keys(now), now); } /* paso 2: Kotlin LinkHost.keys */ c.resolve({ keys: self.ackKeys.size }); }),
      ensureNotificationPermission: wrap('ensureNotificationPermission', (c) => { self.notifPermAsked = (self.notifPermAsked || 0) + 1; self.notifPermAskedAt = self.notifPermAskedAt || Date.now(); if (!self.opts.noNotifPerm) self.alertFix = Object.assign({}, self.alertFix, { notifications: true }); c.resolve({ granted: !self.opts.noNotifPerm }); }),
      // Kotlin 06-12 MsgNotifier.drop + UnreadBook.drop: el sobre de ese msgId era de control (ya descifrado): SeenMsgs (el aviso de
      // respaldo de los 4 s ya no sale) y fuera de su chat; sin nada más, el aviso se quita
      dropMsgNotification: wrap('dropMsgNotification', (c, a) => {
        const mid = String((a && a.msgId) || ''); if (!self.seenMsgs) self.seenMsgs = new Set(); const df = String((a && a.from) || '').toLowerCase(); if (mid) self.seenMsgs.add(df ? df + '|' + mid : mid);
        if (df && !self._esDe(mid, df)) return c.resolve({ dropped: false });
        const prev = self.msgChat && self.msgChat.get(mid); let dropped = false;
        if (prev) { self.msgChat.delete(mid); const o = self.notifications.get(prev); if (o && o.ids.delete(mid)) { dropped = true; if (o.base + o.ids.size <= 0) self.notifications.delete(prev); self.notifLog.push({ t: Date.now(), chatId: prev, drop: true, msgId: mid }); } }
        c.resolve({ dropped });
      }),
      clearChatNotification: wrap('clearChatNotification', (c, a) => { const f = String(a.chatId || '').toLowerCase(); self.notifications.delete(f); if (self.missed) self.missed.delete(f); c.resolve({}); }),
      syncUnread: wrap('syncUnread', (c, a) => {
        const want = new Map((a.chats || []).map((x) => [String(x.chatId).toLowerCase(), x.count || 0]));
        for (const [id, n] of self.notifications) { const k = want.get(id) || 0; if (!k) self.notifications.delete(id); else { n.base = k; n.ids.clear(); } }
        c.resolve({});
      }),
      setSecureScreen: wrap('setSecureScreen', (c, a) => { self.secureScreen = a.on === true; c.resolve({ on: self.secureScreen }); }),
      startListeningMessages: wrap('startListeningMessages', (c) => c.resolve({ listening: true })),
    };
    if (!self.opts.kViejoOprf) Object.assign(api, require('./mock_oprf').oprfApi(self, wrap)); // seguridad 07-12: PIN con el Keystore del guardián (FenixOprf.kt)
    Object.assign(api, require('./mock_copia').copiaApi(self, wrap)); // Fénix fase 3 (06-12): copia de la cuenta (PluginCopia.kt), solo con opts.telefono
    delete api._kViejoHasta;
    // Paso 3: en el Kotlin nuevo la app no conecta ni corta (esos métodos no existen); en el de antes no hay entrada de deseos
    if (!self.kViejo) { delete api.connectToDevice; delete api.disconnectDevice; delete api.forceReconnect; delete api.reconnectDevice; }
    else { delete api.setLinkWants; delete api.dropLink; delete api.linkSeen; }
    return api;
  }
}

// Kotlin SafeJson.startsMessageAt / expectsValue y Utf8Split.split (08-12): ver SafeJson.kt
const MSG_START = ['{"v":', '{"t":"', '{"type":"'];
function startsMessageAt(s, i) { return MSG_START.some((m) => s.startsWith(m, i)); }
function expectsValue(pend) {
  let inStr = false, esc = false, last = ' ';
  const open = [];
  for (let k = 0; k < pend.length; k++) {
    const c = pend[k];
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') { inStr = false; last = '"'; } continue; }
    if (c === '"') inStr = true;
    else if (c === '{' || c === '[') { open.push(c); last = c; }
    else if (c === '}' || c === ']') { open.pop(); last = c; }
    else if (c !== ' ' && c !== '\n' && c !== '\r' && c !== '\t') last = c;
  }
  if (inStr) return false;
  return last === ':' || last === '[' || (last === ',' && open[open.length - 1] === '[');
}
function utf8Split(message, max, viejo) {
  const chunks = [];
  const blen = (i) => { const c = message.charCodeAt(i), n = message.charCodeAt(i + 1); return (c >= 0xD800 && c <= 0xDBFF && n >= 0xDC00 && n <= 0xDFFF) ? 4 : c < 0x80 ? 1 : c < 0x800 ? 2 : 3; };
  let start = 0, bytes = 0, i = 0;
  while (i < message.length) {
    const len = blen(i);
    if (bytes + len > max && i > start) {
      let cut = i;
      if (!viejo && startsMessageAt(message, i)) {
        const lo = message.charCodeAt(i - 1), hi = message.charCodeAt(i - 2);
        const back = (i - start >= 2 && lo >= 0xDC00 && lo <= 0xDFFF && hi >= 0xD800 && hi <= 0xDBFF) ? 2 : 1;
        if (i - back > start) cut = i - back;
      }
      chunks.push(message.substring(start, cut)); start = cut; bytes = 0;
      for (let k = cut; k < i;) { const l = blen(k); bytes += l; k += l === 4 ? 2 : 1; }
    }
    bytes += len; i += len === 4 ? 2 : 1;
  }
  if (start < message.length) chunks.push(message.substring(start));
  return chunks;
}

function extractJson(buffer) {
  let i = 0;
  while (i < buffer.length) {
    while (i < buffer.length && buffer[i] !== '{') i++;
    if (i >= buffer.length) return null;
    const start = i; let depth = 0, inStr = false, esc = false, j = i;
    for (; j < buffer.length; j++) {
      const ch = buffer[j];
      if (esc) { esc = false; continue; }
      if (ch === '\\') { esc = true; continue; }
      if (ch === '"') { inStr = !inStr; continue; }
      if (inStr) continue;
      if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) {
          const cand = buffer.substring(start, j + 1);
          try { JSON.parse(cand); return { json: cand, rest: buffer.substring(j + 1) }; } catch (e) { i = start + 1; break; }
        }
      }
    }
    if (j >= buffer.length) return null;
  }
  return null;
}

// WebCrypto real (la de Node) en la ventana de jsdom: el cifrado E2E de la app funciona igual que en
// el teléfono (sin esto e2eAvailable() es falso y la app no cifraría nada en las pruebas)
function simNombreAuto(win) {
  if (win.NEXO_SIM_NOMBRE_MANUAL || !win.MutationObserver || !win.document.body) return;
  const mo = new win.MutationObserver(() => {
    const later = win.document.getElementById('nexo-name-later'), inp = win.document.getElementById('nexo-name-input'), ok = win.document.getElementById('nexo-name-ok');
    if (!later || !inp || !ok) return; // solo el seguro (el de Perfil no lleva «Ahora no»)
    let n = String((win.bleInterface && win.bleInterface.localDeviceName) || '').replace(/[^A-Za-zÀ-ÿ' -]/g, '').trim() || 'Prueba';
    inp.value = n; inp.dispatchEvent(new win.Event('input', { bubbles: true }));
    setTimeout(() => ok.click(), 0);
  });
  mo.observe(win.document.body, { childList: true });
}
function installWebCrypto(win) {
  // Internet: sin relés salvo que la prueba ponga los suyos (en GitHub hay salida a internet y los "teléfonos"
  // se conectaban a los relés públicos de verdad)
  if (!win.NEXO_NET_RELAYS) win.NEXO_NET_RELAYS = [];
  // #132 (i18n): la app elige el idioma por el locale del teléfono, pero jsdom trae navigator.language='en-US'. En las
  // pruebas fijamos ESPAÑOL (el idioma base de la app) para que los textos sean deterministas; los teléfonos reales
  // siguen su propio idioma. Una prueba concreta puede ponerlo antes de arrancar para probar otro idioma.
  if (!win.NEXO_FORCE_LANG) win.NEXO_FORCE_LANG = 'es';
  // 3242: los archivos pasan por la revisión (comentario); en las pruebas de siempre salen directo (comentario.js la prueba aparte)
  if (!('NEXO_FILE_REVIEW' in win)) win.NEXO_FILE_REVIEW = false;
  // 05-12 (seguro del nombre, dueño): sin nombre fijado la app lo pide antes de invitar/aceptar/agregar. En las pruebas de siempre el
  // «usuario» lo pone al momento (el mismo nombre del teléfono, sin cifras); las de la bienvenida lo prueban a mano (NEXO_SIM_NOMBRE_MANUAL).
  try { win.document.addEventListener('DOMContentLoaded', () => simNombreAuto(win)); } catch (e) {}
  const wc = require('crypto').webcrypto;
  Object.defineProperty(win, 'crypto', { configurable: true, value: wc });
  const util = require('util');
  if (!win.TextEncoder) win.TextEncoder = util.TextEncoder;
  if (!win.TextDecoder) win.TextDecoder = util.TextDecoder;
  // F-242 (paginacerrada.js): lo que una página ya cerrada dejó a medias puede pedir otra conexión, y en una ventana cerrada jsdom revienta y
  // se lleva la prueba entera. Un teléfono no corre nada de una página cerrada: esa conexión nace cerrada y callada
  if (win.WebSocket) {
    win.WebSocket = new Proxy(win.WebSocket, { construct(Real, args) {
      return win._document ? new Real(...args) : { url: String(args[0]), readyState: 3, send() {}, close() {}, addEventListener() {}, removeEventListener() {} };
    } });
  }
  // CAPAS (dueño 29-11): en TODAS las pruebas, una pantalla que se abre tapada por otra es un fallo (capas_guard.js)
  try { require('./capas_guard').installJsdom(win); } catch (e) {}
}

// Ronda 2772: eventos que traen un mensaje (el nativo mantiene el teléfono despierto al recibirlos en segundo plano)
// T-E1: el mismo texto con un carácter cambiado a mitad (el cifrado no lo acepta)
NativePhone._corrupt = (d) => { const i = Math.floor(d.length / 2); return d.slice(0, i) + (d[i] === 'A' ? 'B' : 'A') + d.slice(i + 1); };
NativePhone.LINK_EVENTS = new Set(['onDeviceConnected', 'onDeviceDisconnected', 'onConnectionFailed', 'onServicesReady', 'onNotificationsEnabled', 'onBluetoothStateChanged', 'onServerReady']);
NativePhone.RX_EVENTS = new Set(['onPayloadReceived', 'onLanMessage', 'onTorMessage', 'onWifiDirectReceived', 'onL2PayloadReceived', 'onBigProgress', 'onBigDone']);

module.exports = { codedAddr, Radio, NativePhone, norm, installWebCrypto };
