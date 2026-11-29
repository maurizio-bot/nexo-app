// Fase 2 de Bluetooth, paso 1: GEMELO para el simulador de plugins/nexo-ble/.../LinkFsm.kt (el estado del Bluetooth por contacto).
// La app real lo recibe del nativo; aquí lo usa el plugin simulado para avisar lo mismo. Los dos corren los vectores
// tests/vectores/link_fsm.json (linkvec.js aquí, LinkFsmTest.kt en Kotlin): si se cambia uno sin el otro, fallan.
'use strict';

const CONF = { MTU_MIN: 23, NEAR_SEEN_MS: 120000, NEAR_DROP_MS: 60000 };
const ORD = { SIN_ENLACE: 0, CONECTANDO: 1, PREPARANDO: 2, LISTO: 3 };
const SIG0 = 'SIN_ENLACE||0|';

const normMac = (mac) => String(mac || '').toLowerCase().replace(/[^0-9a-f]/g, '');
const normNx = (nx) => String(nx || '').trim().toLowerCase();
const linkKey = (role, mac) => (String(role).startsWith('s') ? 's:' : 'c:') + normMac(mac);
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

class LinkFsm {
  constructor(myNx) {
    this.my = normNx(myNx);
    this.links = new Map();     // «c:<mac>» / «s:<mac>» → enlace
    this.macNx = new Map();     // dirección → contacto
    this.contacts = new Map();  // contacto → lo visto
    this.lastSig = new Map();   // lo último avisado
    this.on = true;
  }

  // ── eventos ──
  seen(nx, mac, rssi, coded, now) {
    const n = normNx(nx), m = normMac(mac); if (!n || !m) return [];
    const c = this._contact(n); c.seenAt = now; c.seenMac = m; c.rssi = rssi; c.seenCoded = !!coded;
    return this._identify(m, n);
  }
  dial(mac, nx, coded, now) {
    if (!this.on) return [];
    const m = normMac(mac); if (!m) return [];
    const n = normNx(nx); if (n) this.macNx.set(m, n);
    const l = this._link('c', m); if (!l.connected) { l.dialAt = now; l.coded = !!coded; }
    return this._changes();
  }
  connected(role, mac, now) {
    if (!this.on) return [];
    const m = normMac(mac); if (!m) return [];
    const l = this._link(String(role)[0], m);
    if (!l.connected) { l.connected = true; l.connAt = now; l.subscribed = false; l.mtu = 0; l.readyAt = 0; l.noService = false; }
    return this._changes();
  }
  dropped(role, mac, now) {
    const k = linkKey(role, mac), l = this.links.get(k); if (!l) return [];
    this.links.delete(k);
    if (l.connected) this._contact(this._nxOf(l.mac)).dropAt = now;
    return this._changes();
  }
  services(mac, ok, now) {
    const l = this.links.get(linkKey('c', mac)); if (!l) return [];
    l.noService = !ok;
    return this._changes();
  }
  mtu(role, mac, mtu, now) {
    const l = this.links.get(linkKey(role, mac)); if (!l) return [];
    if (mtu >= CONF.MTU_MIN) l.mtu = mtu;
    return this._changes();
  }
  subscribed(role, mac, on, now) {
    const l = this.links.get(linkKey(role, mac)); if (!l || !l.connected) return [];
    if (on && !l.subscribed) l.readyAt = now;
    if (!on) l.readyAt = 0;
    l.subscribed = !!on;
    return this._changes();
  }
  identified(mac, nx, now) {
    const m = normMac(mac), n = normNx(nx); if (!m || !n) return [];
    return this._identify(m, n);
  }
  heard(role, mac, now) { const l = this.links.get(linkKey(role, mac)); if (l) l.heardAt = now; return []; }
  btOff(now) {
    this.on = false; this.links.clear();
    for (const c of this.contacts.values()) { c.seenAt = 0; c.dropAt = 0; }
    return this._changes();
  }
  btOn(now) { this.on = true; return []; }
  setMy(nx) { this.my = normNx(nx); return this._changes(); }
  // La verdad entera de una vez (clientes y servidores que hay AHORA); lo que no viene, cayó. Igual que LinkFsm.sync.
  sync(clients, servers, now) {
    const want = new Map();
    for (const i of clients || []) { const m = normMac(i.mac); if (m) want.set('c:' + m, i); }
    for (const i of servers || []) { const m = normMac(i.mac); if (m) want.set('s:' + m, i); }
    for (const [k, l] of [...this.links]) if (!want.has(k)) { this.links.delete(k); if (l.connected) this._contact(this._nxOf(l.mac)).dropAt = now; }
    for (const [k, i] of want) {
      const m = k.slice(2), n = normNx(i.nx); if (n) this._setNx(m, n);
      const l = this._link(k[0], m);
      if (!i.connected) {
        if (l.connected) { this._contact(this._nxOf(m)).dropAt = now; l.connected = false; l.subscribed = false; l.mtu = 0; l.readyAt = 0; l.dialAt = now; }
        if (l.dialAt === 0) l.dialAt = now;
        l.coded = !!i.coded;
      } else {
        if (!l.connected) { l.connected = true; l.connAt = now; l.subscribed = false; l.readyAt = 0; l.noService = false; }
        l.mtu = i.mtu >= CONF.MTU_MIN ? i.mtu : 0;
        if (i.subscribed && !l.subscribed) l.readyAt = now;
        if (!i.subscribed) l.readyAt = 0;
        l.subscribed = !!i.subscribed;
      }
    }
    return this._changes();
  }
  clock(now) {
    for (const [nx, c] of [...this.contacts]) {
      if (![...this.links.values()].some((l) => this._nxOf(l.mac) === nx) && !this._near(c, now)) { this.contacts.delete(nx); this.lastSig.delete(nx); }
    }
    const used = new Set([...this.links.values()].map((l) => l.mac));
    for (const [m, nx] of [...this.macNx]) if (!used.has(m) && !this.contacts.has(nx)) this.macNx.delete(m);
    return this._changes();
  }

  // ── lectura ──
  snapshot(now) { return [...this._allNx()].sort().map((nx) => this._snapOf(nx, now)); }
  snap(nx, now) { return this._snapOf(normNx(nx), now); }
  contactOf(mac) { return this._nxOf(normMac(mac)); }

  // ── por dentro ──
  _nxOf(mac) { return this.macNx.get(mac) || 'a:' + mac; }
  _contact(nx) { let c = this.contacts.get(nx); if (!c) { c = { seenAt: 0, seenMac: null, rssi: 0, seenCoded: false, dropAt: 0 }; this.contacts.set(nx, c); } return c; }
  _link(role, mac) {
    const r = role === 's' ? 's' : 'c', k = r + ':' + mac; let l = this.links.get(k);
    if (!l) { l = { key: k, role: r, mac, dialAt: 0, connected: false, connAt: 0, subscribed: false, mtu: 0, readyAt: 0, heardAt: 0, coded: false, noService: false }; this.links.set(k, l); }
    return l;
  }
  _ready(l) { return l.connected && l.subscribed; }
  _mtuUse(l) { return l.mtu > 0 ? l.mtu : CONF.MTU_MIN; }
  _near(c, now) { return (c.seenAt > 0 && now - c.seenAt < CONF.NEAR_SEEN_MS) || (c.dropAt > 0 && now - c.dropAt < CONF.NEAR_DROP_MS); }
  _allNx() { const s = new Set(this.contacts.keys()); for (const l of this.links.values()) s.add(this._nxOf(l.mac)); for (const k of this.lastSig.keys()) s.add(k); return s; }
  _identify(mac, nx) { this._setNx(mac, nx); return this._changes(); }
  _setNx(mac, nx) {
    if (this.macNx.get(mac) === nx) return;
    this.macNx.set(mac, nx);
    const a = this.contacts.get('a:' + mac);
    if (a) { this.contacts.delete('a:' + mac); const c = this._contact(nx); if (a.dropAt > c.dropAt) c.dropAt = a.dropAt; }
  }
  _best(nx) {
    const wantClient = nx.startsWith('a:') || !this.my || this.my < nx;
    const pref = (l) => ((l.role === 'c') === wantClient ? 1 : 0);
    return [...this.links.values()].filter((l) => this._ready(l) && this._nxOf(l.mac) === nx)
      .sort((a, b) => (this._mtuUse(b) - this._mtuUse(a)) || (pref(b) - pref(a)) || (b.readyAt - a.readyAt) || cmp(a.key, b.key))[0] || null;
  }
  _stateOf(nx) {
    let st = 'SIN_ENLACE';
    for (const l of this.links.values()) if (this._nxOf(l.mac) === nx) {
      const s = this._ready(l) ? 'LISTO' : l.connected ? 'PREPARANDO' : 'CONECTANDO';
      if (ORD[s] > ORD[st]) st = s;
    }
    return st;
  }
  _allOf(nx) {
    return [...this.links.values()].filter((l) => this._nxOf(l.mac) === nx)
      .map((l) => l.key + '|' + (this._ready(l) ? 'LISTO' : l.connected ? 'PREPARANDO' : 'CONECTANDO') + '|' + (this._ready(l) ? this._mtuUse(l) : 0) + '|' + (this._ready(l) ? l.readyAt : 0)).sort();
  }
  _sigOf(nx) { const b = this._best(nx); return this._stateOf(nx) + '|' + (b ? b.key : '') + '|' + (b ? this._mtuUse(b) : 0) + '|' + this._allOf(nx).join(','); }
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
    const c = this.contacts.get(nx), b = this._best(nx), mine = [...this.links.values()].filter((l) => this._nxOf(l.mac) === nx);
    // sin enlace listo se cuenta el que más avanzado va (para saber con quién se está conectando); a igualdad, el primero (como maxWith de Kotlin)
    let shown = b;
    if (!shown) for (const l of mine) { if (!shown || ((l.connected - shown.connected) || (l.connAt - shown.connAt) || (l.dialAt - shown.dialAt)) > 0) shown = l; }
    return {
      nx, state: this._stateOf(nx), ready: !!b, link: shown ? shown.key : null, role: shown ? shown.role : null, mac: shown ? shown.mac : (c ? c.seenMac : null),
      mtu: b ? this._mtuUse(b) : 0, mtuExplicit: !!b && b.mtu === 0, coded: shown ? shown.coded : !!(c && c.seenCoded),
      near: !!c && this._near(c, now), seenAt: c ? c.seenAt : 0, rssi: c ? c.rssi : 0,
      readySince: b ? b.readyAt : 0, heardAt: mine.reduce((m, l) => Math.max(m, l.heardAt), 0), links: mine.length, all: this._allOf(nx),
    };
  }
}

module.exports = { LinkFsm, CONF, normMac, normNx, linkKey };
