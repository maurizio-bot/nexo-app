// Fase 2 de Bluetooth, paso 3: GEMELO para el simulador de plugins/nexo-ble/.../LinkCore.kt: la máquina del enlace (link_fsm.js) y el
// reconector (link_dial.js) JUNTOS, como los lleva el nativo. Cada evento pasa por la máquina; lo que ella apunta va a la memoria del
// reconector; el reconector repasa y lo que manda cortar vuelve a la máquina. Sale UNA lista: { t: 'emit', nx } (una vez por
// contacto, primero) · { t: 'lp', mac, nx, id } · { t: 'cut', mac, why } · { t: 'connect', mac, nx, coded }.
// Vectores comunes con el Kotlin: tests/vectores/link_dial.json (linkdialvec.js aquí, LinkDialTest.kt allí).
'use strict';
const { LinkFsm } = require('./link_fsm.js');
const { LinkDial } = require('./link_dial.js');

class LinkCore {
  constructor(myNx, seed, azar) { this.fsm = new LinkFsm(myNx, seed); this.dial = new LinkDial(azar); }

  // ── eventos de la máquina ──
  seen(nx, mac, rssi, coded, now) { return this._after(this.fsm.seen(nx, mac, rssi, coded, now), now); }
  sync(clients, servers, now) { return this._after(this.fsm.sync(clients, servers, now), now); }
  identified(mac, nx, now) { return this._after(this.fsm.identified(mac, nx, now), now); }
  services(mac, ok, now) { return this._after(this.fsm.services(mac, ok, now), now); }
  heard(role, mac, now) { this.fsm.heard(role, mac, now); return []; }
  asked(mac, now) { this.fsm.asked(mac, now); return []; }
  contesta(mac) { return this.fsm.contesta(mac); }
  lpIn(role, mac, nx, aw, now) { return this._after(this.fsm.lpIn(role, mac, nx, aw, now), now); }
  lpTarget(mac, id) { return this.fsm.lpTarget(mac, id); }
  lpAck(mac, id, check, aw, now) { return this._after(this.fsm.lpAck(mac, id, check, aw, now), now); }
  keys(now) { return this._after(this.fsm.keys(now), now); }
  tick(now) { return this._after(this.fsm.tick(now), now); }
  clock(now) { return this._after(this.fsm.clock(now), now); }
  btOff(now) { return this._after(this.fsm.btOff(now), now); }
  btOn(now) { this.dial.btOn(); return this._after(this.fsm.btOn(now), now); }
  setMy(nx, now) { return this._after(this.fsm.setMy(nx), now); }
  my() { return this.fsm.my; }
  // ── entradas del reconector ──
  setWants(src, list, now, addOpenUntil) { this.dial.setWants(src, list, now, addOpenUntil); return this._after([], now); }
  drop(nx, why, now) { this.dial.drop(nx, why, now); return this._after([], now); }
  memJson(now, wall) { return this.dial.memJson(now, wall); }
  memLoad(text, now, wall) { return this.dial.memLoad(text, now, wall); }

  /** Cuándo hay que volver a llamar a `tick` (0 = no hay nada esperando): lo primero que venza de la máquina o del reconector. */
  nextWake() {
    const a = this.fsm.nextWake(), b = this.dial.wake;
    return a > 0 && b > 0 ? Math.min(a, b) : a > 0 ? a : b;
  }

  // ── lectura: la foto de la máquina + lo del reconector (espera, congelado, por qué, si se le quiere) ──
  snap(nx, now) { return this._merge(this.fsm.snap(nx, now), now); }
  snapshot(now) {
    const out = new Map(this.fsm.snapshot(now).map((s) => [s.nx, s]));
    for (const mv of this.dial.mem.snapshot(now)) if (!out.has(mv.nx) && (mv.frozen || mv.nextAt > now)) out.set(mv.nx, this.fsm.snap(mv.nx, now));
    return [...out.keys()].sort().map((nx) => this._merge(out.get(nx), now));
  }
  contactOf(mac) { return this.fsm.contactOf(mac); }

  _merge(s, now) {
    const i = this.dial.info(s.nx, now);
    let state = s.state;
    if (state === 'SIN_ENLACE') state = i.frozenUntil > now ? 'CONGELADO' : i.pausedUntil > now ? 'EN_PAUSA' : state;
    return Object.assign({}, s, { state, pausedUntil: i.pausedUntil > now ? i.pausedUntil : 0, frozenUntil: i.frozenUntil > now ? i.frozenUntil : 0, why: i.frozenUntil > now || i.pausedUntil > now ? i.why : '', fails: i.fails, want: i.want });
  }

  _after(acts, now) {
    const emits = [], seen = new Set(), rest = [];
    const emit = (nx) => { if (!seen.has(nx)) { seen.add(nx); emits.push(nx); } };
    const take = (list) => {
      for (const a of list) {
        if (a.t === 'emit') emit(a.nx);
        else if (a.t === 'note') this.dial.note(a.nx, a.mac, a.what, now);
        else rest.push(a);
      }
    };
    take(acts);
    for (const d of this.dial.run(this.fsm.dialView(now), now)) {
      if (d.t === 'emit') emit(d.nx);
      else if (d.t === 'ask') take(this.fsm.ask(d.mac, now));
      else if (d.t === 'cut') take(this.fsm.cutReq(d.mac, d.why, now));
      else rest.push(d);
    }
    return emits.map((nx) => ({ t: 'emit', nx })).concat(rest);
  }
}

module.exports = { LinkCore };
