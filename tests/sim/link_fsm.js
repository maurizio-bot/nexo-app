// Fase 2 de Bluetooth: GEMELO para el simulador de plugins/nexo-ble/.../LinkFsm.kt (el estado del Bluetooth por contacto).
// La app real lo recibe del nativo; aquí lo usa el plugin simulado para avisar lo mismo. Los dos corren los vectores
// tests/vectores/link_fsm.json (linkvec.js aquí, LinkFsmTest.kt en Kotlin): si se cambia uno sin el otro, fallan.
// Paso 2: «listo» = verificado con la pregunta `lp` (o anónimo pasada su espera), enlace callado → pregunta, medio muerto → corte de
// los dos papeles, reloj que salta. Las acciones: { t: 'emit', nx } · { t: 'lp', mac, nx, id } · { t: 'cut', mac, why }.
'use strict';

const CONF = {
  MTU_MIN: 23, NEAR_SEEN_MS: 120000, NEAR_DROP_MS: 60000,
  T_VERIFY_MS: 6000, T_QUIET_MS: 15000, LP_FAILS: 2, T_JUMP_MS: 10000, T_ANON_MS: 400, T_ID_RETRY_MS: 30000, T_CUT_RETRY_MS: 5000, T_AWAKE_MS: 15000, T_AWAKE_STALE_MS: 60000, LP_RTT_N: 5,
};
const ORD = { SIN_ENLACE: 0, CONECTANDO: 1, PREPARANDO: 2, VERIFICANDO: 3, LISTO: 4 };
const SIG0 = 'SIN_ENLACE||0||0||0';

const normMac = (mac) => String(mac || '').toLowerCase().replace(/[^0-9a-f]/g, '');
const normNx = (nx) => String(nx || '').trim().toLowerCase();
const linkKey = (role, mac) => (String(role).startsWith('s') ? 's:' : 'c:') + normMac(mac);
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

class LinkFsm {
  constructor(myNx, seed) {
    this.my = normNx(myNx);
    this.seed = Number(seed) || 0;
    this.links = new Map();     // «c:<mac>» / «s:<mac>» → enlace
    this.macNx = new Map();     // dirección → contacto
    this.contacts = new Map();  // contacto → lo visto
    this.peers = new Map();     // dirección → la pregunta en vuelo y lo que dijo la última respuesta
    this.lastSig = new Map();   // lo último avisado
    this.on = true;
    this.lpN = 0;
    this.out = [];
  }

  // ── eventos ──
  seen(nx, mac, rssi, coded, now) {
    const n = normNx(nx), m = normMac(mac); if (!n || !m) return [];
    const c = this._contact(n); c.seenAt = now; c.seenMac = m; c.rssi = rssi; c.seenCoded = !!coded;
    this._setNx(m, n, now);
    return this._step(now);
  }
  dial(mac, nx, coded, now) {
    if (!this.on) return [];
    const m = normMac(mac); if (!m) return [];
    const n = normNx(nx); if (n) this._setNx(m, n, now);
    const l = this._link('c', m); if (!l.connected) { l.dialAt = now; l.coded = !!coded; }
    return this._step(now);
  }
  connected(role, mac, now) {
    if (!this.on) return [];
    const m = normMac(mac); if (!m) return [];
    const l = this._link(String(role)[0], m);
    if (!l.connected) { l.connected = true; l.connAt = now; l.subscribed = false; l.mtu = 0; l.noService = false; this._unset(l); }
    return this._step(now);
  }
  dropped(role, mac, now) {
    const k = linkKey(role, mac), l = this.links.get(k); if (!l) return [];
    this.links.delete(k);
    if (l.connected && !this._cutting(l.mac)) this._contact(this._nxOf(l.mac)).dropAt = now;
    return this._step(now);
  }
  services(mac, ok, now) {
    const l = this.links.get(linkKey('c', mac)); if (!l) return [];
    l.noService = !ok;
    return this._step(now);
  }
  mtu(role, mac, mtu, now) {
    const l = this.links.get(linkKey(role, mac)); if (!l) return [];
    if (mtu >= CONF.MTU_MIN) l.mtu = mtu;
    return this._step(now);
  }
  subscribed(role, mac, on, now) {
    const l = this.links.get(linkKey(role, mac)); if (!l || !l.connected) return [];
    if (on && !l.subscribed) l.setupAt = now;
    if (!on) this._unset(l);
    l.subscribed = !!on;
    return this._step(now);
  }
  identified(mac, nx, now) {
    const m = normMac(mac), n = normNx(nx); if (!m || !n) return [];
    this._setNx(m, n, now);
    return this._step(now);
  }
  heard(role, mac, now) {
    const m = normMac(mac), l = this.links.get(linkKey(role, m)); if (l) l.heardAt = now;
    const p = this.peers.get(m); if (p) { p.aliveAt = now; p.fails = 0; }
    return [];
  }
  lpIn(role, mac, nx, aw, now) {
    const m = normMac(mac), n = normNx(nx); if (!m || !n) return [];
    this.heard(role, m, now);
    const p = this.peers.get(m); if (p && p.idFailNx === n) p.idFailNx = '';
    this._setNx(m, n, now);
    if (p) { p.awake = !!aw; p.awakeAt = now; }
    return this._step(now);
  }
  lpTarget(mac, id) {
    const p = this.peers.get(normMac(mac)); if (!p) return null;
    return p.lpId && p.lpId === id && p.cutAt === 0 ? p.lpNx : null;
  }
  lpAck(mac, id, check, aw, now) {
    const m = normMac(mac), p = this.peers.get(m); if (!p) return [];
    if (!p.lpId || p.lpId !== id || p.cutAt > 0) return [];
    const rtt = now - p.lpAt, asked = p.lpNx;
    p.lpId = ''; p.fails = 0; p.aliveAt = now;
    if (check === 'mala' && asked) {
      if (this.macNx.get(m) === asked) this._idFail(m, asked, now);
      return this._step(now);
    }
    p.rtts.push(rtt < 0 ? 0 : rtt); while (p.rtts.length > CONF.LP_RTT_N) p.rtts.shift();
    p.awake = !!aw; p.awakeAt = now; p.keyless = !!asked && check === 'sinclave';
    if ((this.macNx.get(m) || '') === asked) for (const l of this.links.values()) if (l.mac === m && this._setUp(l) && !l.ok) { l.ok = true; l.okAt = now; }
    return this._step(now);
  }
  keys(now) {
    for (const m of [...this.peers.keys()].sort()) {
      const p = this.peers.get(m); if (!p) continue;
      if (p.idFailNx) { const n = p.idFailNx; p.idFailNx = ''; this._setNx(m, n, now); }
      if (p.keyless) { p.keyless = false; p.reprove = true; }
    }
    return this._step(now);
  }
  tick(now) {
    for (const m of this._macs()) {
      const p = this.peers.get(m); if (!p) continue;
      const ls = [...this.links.values()].filter((l) => l.mac === m);
      if (p.cutAt > 0) {
        if (now - p.cutAt >= CONF.T_CUT_RETRY_MS && ls.some((l) => l.connected)) { p.cutAt = 0; p.aliveAt = now; ls.forEach((l) => this._unsetOk(l)); }
        continue;
      }
      const up = ls.filter((l) => this._setUp(l));
      if (!up.length) continue;
      if (!this.macNx.has(m)) for (const l of up) if (!l.ok && now - l.setupAt >= CONF.T_ANON_MS) { l.ok = true; l.okAt = now; }
      if (p.lpId) {
        const due = p.lpAt + CONF.T_VERIFY_MS;
        if (now < due) continue;
        const anyOk = up.some((l) => l.ok);
        if (now - due > CONF.T_JUMP_MS) { p.fails = 0; this._sendLp(m, p, now); }
        else if (p.aliveAt > p.lpAt) { p.lpId = ''; p.fails = 0; }
        else {
          p.fails++;
          if (!anyOk || p.fails >= CONF.LP_FAILS) this._cut(m, p, anyOk ? 'medio_muerto' : 'sin_respuesta', now);
          else this._sendLp(m, p, now);
        }
      } else if (up.some((l) => l.ok) && now >= this._quietAt(p)) this._sendLp(m, p, now);
    }
    return this._step(now);
  }
  nextWake() {
    let w = 0;
    const at = (t) => { if (t > 0 && (w === 0 || t < w)) w = t; };
    for (const m of this._macs()) {
      const p = this.peers.get(m); if (!p) continue;
      const ls = [...this.links.values()].filter((l) => l.mac === m);
      if (p.cutAt > 0) { if (ls.some((l) => l.connected)) at(p.cutAt + CONF.T_CUT_RETRY_MS); continue; }
      const up = ls.filter((l) => this._setUp(l));
      if (!up.length) continue;
      if (!this.macNx.has(m)) for (const l of up) if (!l.ok) at(l.setupAt + CONF.T_ANON_MS);
      if (p.lpId) at(p.lpAt + CONF.T_VERIFY_MS);
      else if (up.some((l) => l.ok)) at(this._quietAt(p));
    }
    return w;
  }
  btOff(now) {
    this.on = false; this.links.clear(); this.peers.clear();
    for (const c of this.contacts.values()) { c.seenAt = 0; c.dropAt = 0; }
    return this._step(now);
  }
  btOn(now) { this.on = true; return []; }
  setMy(nx) {
    const was = this.my; this.my = normNx(nx);
    if (!was && this.my) for (const p of this.peers.values()) if (p.keyless) { p.keyless = false; p.reprove = true; }
    return this._changes();
  }
  // La verdad entera de una vez (clientes y servidores que hay AHORA); lo que no viene, cayó. Igual que LinkFsm.sync.
  sync(clients, servers, now) {
    const want = new Map();
    for (const i of clients || []) { const m = normMac(i.mac); if (m) want.set('c:' + m, i); }
    for (const i of servers || []) { const m = normMac(i.mac); if (m) want.set('s:' + m, i); }
    for (const [k, l] of [...this.links]) if (!want.has(k)) { this.links.delete(k); if (l.connected && !this._cutting(l.mac)) this._contact(this._nxOf(l.mac)).dropAt = now; }
    for (const [k, i] of want) {
      const m = k.slice(2), n = normNx(i.nx); if (n) this._setNx(m, n, now);
      const l = this._link(k[0], m);
      if (!i.connected) {
        if (l.connected) { if (!this._cutting(m)) this._contact(this._nxOf(m)).dropAt = now; l.connected = false; l.subscribed = false; l.mtu = 0; this._unset(l); l.dialAt = now; }
        if (l.dialAt === 0) l.dialAt = now;
        l.coded = !!i.coded;
      } else {
        if (!l.connected) { l.connected = true; l.connAt = now; l.subscribed = false; l.noService = false; this._unset(l); }
        l.mtu = i.mtu >= CONF.MTU_MIN ? i.mtu : 0;
        if (i.subscribed && !l.subscribed) l.setupAt = now;
        if (!i.subscribed) this._unset(l);
        l.subscribed = !!i.subscribed;
      }
    }
    return this._step(now);
  }
  clock(now) {
    for (const [nx, c] of [...this.contacts]) {
      if (![...this.links.values()].some((l) => this._nxOf(l.mac) === nx) && !this._near(c, now)) { this.contacts.delete(nx); this.lastSig.delete(nx); }
    }
    const used = new Set([...this.links.values()].map((l) => l.mac));
    for (const [m, nx] of [...this.macNx]) if (!used.has(m) && !this.contacts.has(nx)) this.macNx.delete(m);
    return this._step(now);
  }

  // ── lectura ──
  snapshot(now) { return [...this._allNx()].sort().map((nx) => this._snapOf(nx, now)); }
  snap(nx, now) { return this._snapOf(normNx(nx), now); }
  contactOf(mac) { return this._nxOf(normMac(mac)); }

  // ── por dentro ──
  _nxOf(mac) { return this.macNx.get(mac) || 'a:' + mac; }
  _contact(nx) { let c = this.contacts.get(nx); if (!c) { c = { seenAt: 0, seenMac: null, rssi: 0, seenCoded: false, dropAt: 0, lostWhy: '', lostAt: 0 }; this.contacts.set(nx, c); } return c; }
  _link(role, mac) {
    const r = role === 's' ? 's' : 'c', k = r + ':' + mac; let l = this.links.get(k);
    if (!l) { l = { key: k, role: r, mac, dialAt: 0, connected: false, connAt: 0, subscribed: false, mtu: 0, setupAt: 0, heardAt: 0, coded: false, noService: false, ok: false, okAt: 0 }; this.links.set(k, l); }
    return l;
  }
  _peer(mac) {
    let p = this.peers.get(mac);
    if (!p) { p = { lpId: '', lpAt: 0, lpNx: '', fails: 0, aliveAt: 0, rtts: [], awake: false, awakeAt: 0, idFailNx: '', idFailAt: 0, cutAt: 0, keyless: false, reprove: false }; this.peers.set(mac, p); }
    return p;
  }
  _setUp(l) { return l.connected && l.subscribed; }
  _mtuUse(l) { return l.mtu > 0 ? l.mtu : CONF.MTU_MIN; }
  _near(c, now) { return (c.seenAt > 0 && now - c.seenAt < CONF.NEAR_SEEN_MS) || (c.dropAt > 0 && now - c.dropAt < CONF.NEAR_DROP_MS); }
  _allNx() { const s = new Set(this.contacts.keys()); for (const l of this.links.values()) s.add(this._nxOf(l.mac)); for (const k of this.lastSig.keys()) s.add(k); return s; }
  _macs() { return [...new Set([...this.links.values()].map((l) => l.mac))].sort(); }
  _cutting(mac) { const p = this.peers.get(mac); return !!p && p.cutAt > 0; }
  _live(l) { return !this._cutting(l.mac); }
  _unsetOk(l) { l.ok = false; l.okAt = 0; }
  _quietAt(p) {
    const q = p.aliveAt + CONF.T_QUIET_MS;
    if (!(p.awakeAt > 0)) return q;
    const stale = Math.max(p.awakeAt, p.lpAt) + CONF.T_AWAKE_STALE_MS;
    return stale < q ? stale : q;
  }
  _unset(l) { l.setupAt = 0; this._unsetOk(l); }
  _setNx(mac, nx, now) {
    if (this.macNx.get(mac) === nx) return true;
    const p = this.peers.get(mac);
    if (p && p.idFailNx === nx) { if (now - p.idFailAt < CONF.T_ID_RETRY_MS) return false; p.idFailNx = ''; }
    this.macNx.set(mac, nx);
    const a = this.contacts.get('a:' + mac);
    if (a) { this.contacts.delete('a:' + mac); const c = this._contact(nx); if (a.dropAt > c.dropAt) c.dropAt = a.dropAt; }
    for (const l of this.links.values()) if (l.mac === mac) this._unsetOk(l);
    if (p) { p.lpId = ''; p.keyless = false; p.reprove = false; p.awake = false; p.awakeAt = 0; p.rtts = []; }
    return true;
  }
  _idFail(mac, nx, now) {
    const p = this.peers.get(mac); if (!p) return;
    p.idFailNx = nx; p.idFailAt = now; p.keyless = false; p.reprove = false; p.awake = false; p.awakeAt = 0;
    this.macNx.delete(mac);
    const c = this._contact(nx); c.lostWhy = 'identidad'; c.lostAt = now;
    for (const l of this.links.values()) if (l.mac === mac && this._setUp(l)) { l.ok = true; l.okAt = now; }
  }
  _sendLp(mac, p, now) {
    this.lpN++;
    p.lpId = ((this.seed + this.lpN) % 4294967296).toString(16).padStart(8, '0'); p.lpAt = now; p.lpNx = this.macNx.get(mac) || ''; p.reprove = false;
    this.out.push({ t: 'lp', mac, nx: p.lpNx, id: p.lpId });
  }
  _cut(mac, p, why, now) {
    const c = this._contact(this._nxOf(mac)); c.dropAt = now; c.lostWhy = why; c.lostAt = now;
    p.cutAt = now; p.lpId = ''; p.fails = 0;
    for (const l of this.links.values()) if (l.mac === mac) this._unsetOk(l);
    this.out.push({ t: 'cut', mac, why });
  }
  _advance(now) {
    const ms = this._macs(), set = new Set(ms);
    for (const m of [...this.peers.keys()]) if (!set.has(m)) this.peers.delete(m);
    for (const m of ms) {
      const ls = [...this.links.values()].filter((l) => l.mac === m);
      const p = this._peer(m);
      if (p.cutAt > 0) { if (!ls.some((l) => l.connected)) p.cutAt = 0; else continue; }
      const up = ls.filter((l) => this._setUp(l));
      if (!up.length) { p.lpId = ''; p.fails = 0; continue; }
      const first = Math.min(...up.map((l) => l.setupAt));
      if (p.aliveAt < first) p.aliveAt = first;
      if (this.macNx.has(m) && !p.lpId && (p.reprove || up.some((l) => !l.ok))) this._sendLp(m, p, now);
    }
  }
  _step(now) {
    this._advance(now);
    const res = this._changes().concat(this.out); this.out = [];
    return res;
  }
  _ok(l) { return this._setUp(l) && l.ok; }
  _best(nx) {
    const wantClient = nx.startsWith('a:') || !this.my || this.my < nx;
    const pref = (l) => ((l.role === 'c') === wantClient ? 1 : 0);
    return [...this.links.values()].filter((l) => this._ok(l) && this._live(l) && this._nxOf(l.mac) === nx)
      .sort((a, b) => (this._mtuUse(b) - this._mtuUse(a)) || (pref(b) - pref(a)) || (b.okAt - a.okAt) || cmp(a.key, b.key))[0] || null;
  }
  _stOf(l) { return this._ok(l) ? 'LISTO' : this._setUp(l) ? 'VERIFICANDO' : l.connected ? 'PREPARANDO' : 'CONECTANDO'; }
  _stateOf(nx) {
    let st = 'SIN_ENLACE';
    for (const l of this.links.values()) if (this._live(l) && this._nxOf(l.mac) === nx) { const s = this._stOf(l); if (ORD[s] > ORD[st]) st = s; }
    return st;
  }
  _allOf(nx) {
    return [...this.links.values()].filter((l) => this._live(l) && this._nxOf(l.mac) === nx)
      .map((l) => l.key + '|' + this._stOf(l) + '|' + (this._ok(l) ? this._mtuUse(l) : 0) + '|' + (this._ok(l) ? l.okAt : 0)).sort();
  }
  _idFailOf(nx) { if (!nx.startsWith('a:')) return ''; const p = this.peers.get(nx.slice(2)); return p ? p.idFailNx : ''; }
  _sigOf(nx) {
    const b = this._best(nx), p = b && this.peers.get(b.mac), c = this.contacts.get(nx);
    return this._stateOf(nx) + '|' + (b ? b.key : '') + '|' + (b ? this._mtuUse(b) : 0) + '|' + this._allOf(nx).join(',') + '|' + (p && p.awake ? 1 : 0) + '|' + this._idFailOf(nx) + '|' + (c ? c.lostAt : 0);
  }
  _changes() {
    const out = [];
    for (const nx of [...this._allNx()].sort()) {
      const sig = this._sigOf(nx);
      if (sig !== (this.lastSig.get(nx) || SIG0)) out.push({ t: 'emit', nx });
      if (sig === SIG0) this.lastSig.delete(nx); else this.lastSig.set(nx, sig);
    }
    return out;
  }
  _snapOf(nx, now) {
    const c = this.contacts.get(nx), b = this._best(nx), mine = [...this.links.values()].filter((l) => this._live(l) && this._nxOf(l.mac) === nx);
    // sin enlace listo se cuenta el que más avanzado va (para saber con quién se está conectando); a igualdad, el primero (como maxWith de Kotlin)
    let shown = b;
    if (!shown) for (const l of mine) { if (!shown || ((l.connected - shown.connected) || (l.connAt - shown.connAt) || (l.dialAt - shown.dialAt)) > 0) shown = l; }
    const p = b ? this.peers.get(b.mac) : null;
    const rs = p ? p.rtts.slice().sort((x, y) => x - y) : [];
    return {
      nx, state: this._stateOf(nx), ready: !!b, link: shown ? shown.key : null, role: shown ? shown.role : null, mac: shown ? shown.mac : (c ? c.seenMac : null),
      mtu: b ? this._mtuUse(b) : 0, mtuExplicit: !!b && b.mtu === 0, coded: shown ? shown.coded : !!(c && c.seenCoded),
      near: !!c && this._near(c, now), seenAt: c ? c.seenAt : 0, rssi: c ? c.rssi : 0,
      readySince: b ? b.okAt : 0, heardAt: mine.reduce((m, l) => Math.max(m, l.heardAt), 0), links: mine.length, all: this._allOf(nx),
      awake: !!(p && p.awake), awakeAt: p ? p.awakeAt : 0, rttMs: rs.length ? rs[Math.floor(rs.length / 2)] : -1,
      lostWhy: c ? c.lostWhy : '', lostAt: c ? c.lostAt : 0, idFail: this._idFailOf(nx),
    };
  }
}

module.exports = { LinkFsm, CONF, normMac, normNx, linkKey };
