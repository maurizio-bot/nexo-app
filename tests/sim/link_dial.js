// Fase 2 de Bluetooth, paso 3: GEMELO para el simulador de plugins/nexo-ble/.../LinkDial.kt (el RECONECTOR ÚNICO: quién llama, a
// quién, cuándo, y a quién se corta; docs/PLAN_BLUETOOTH_28-11.md §5.3). La app real lo tiene en el nativo; aquí lo usa el plugin
// simulado para decidir lo mismo. Los dos corren los vectores tests/vectores/link_dial.json (linkdialvec.js aquí, LinkDialTest.kt en
// Kotlin): si se cambia uno sin el otro, fallan.
//
// No toca Bluetooth: recibe DESEOS (la lista entera de la app y la de la bandeja nativa), lo que la máquina del enlace APUNTA de cada
// enlace (`note`) y sus tablas (`run(vista)`), y devuelve qué hacer: { t: 'connect', mac, nx, coded } · { t: 'cut', mac, why } ·
// { t: 'emit', nx }. `wake` dice cuándo hay que volver a llamar a `run` (0 = no hay nada esperando).
'use strict';
const { LinkMemory } = require('./link_memory.js');
const Cap = require('./link_cap.js');

const CONF = {
  T_CONNECT_MS: 12000, T_SETUP_MS: 6000, T_ECO_MS: 10000, T_ECO_VIVO_MS: 1000, ECO_MAX: 3, T_JUMP_MS: 10000, JUMP_MAX: 3, T_HOLD_MS: 20000, T_YIELD_MS: 3000, T_YIELD_JITTER_MS: 1000, YIELD_CALM_X: 3, T_WANT_TTL_MS: 600000,
  T_CEDE_MIN_MS: 1500, T_CEDE_HOLD_MS: 20000, T_REDIAL_MS: 2000, T_TRIM_MS: 6000, T_DIAL_START_MS: 2000, T_BACK_MS: 20000, T_STABLE_MS: 120000, LINK_WAIT_MS: 30000,
  PASO_BASE_MS: 60000, PASO_MAX_MS: 900000, PASO_SIRVIO_MS: 600000, PASO_VUELTA_MS: 3000, PASO_VUELTAS: 3,
};
const PENDIENTE = 3, CHAT = 2;
const idCon = (l) => l.mac + ' ' + l.connAt;
const normNx = (nx) => String(nx || '').trim().toLowerCase();
const normMac = (mac) => String(mac || '').toLowerCase().replace(/[^0-9a-f]/g, '');
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const esNx = (nx) => /^nx[0-9a-z]{8}$/.test(nx);
const esAnon = (nx) => /^a:[0-9a-f]{12}$/.test(nx);
const num = (v) => (typeof v === 'number' && isFinite(v) ? Math.trunc(v) : 0);

// La espera creciente de las conexiones DE PASO, por equipo (su dirección o su código): ver LinkDial.kt (PasoEspera)
const PASO_TOPE = 400, MEM_TTL_MS = 3600000;
class PasoEspera {
  constructor() { this.de = new Map(); this.enCurso = new Set(); }
  olvida() { for (const p of this.de.values()) Object.assign(p, { n: 0, hasta: 0, listoAt: 0, vueltaAt: 0, cortes: 0, cortesAt: 0 }); this.enCurso.clear(); }
  llama(mac, cuenta) { if (this.enCurso.size > PASO_TOPE) this.enCurso.clear(); if (cuenta) this.enCurso.add(mac); else this.enCurso.delete(mac); }
  _acorta(p) { p.hasta = Math.min(p.hasta, p.at + CONF.PASO_BASE_MS); }
  abre() { for (const p of this.de.values()) this._acorta(p); }
  vuelve(mac, sello) { const p = this.de.get(mac); if (p && sello > p.sello) { p.sello = sello; this._acorta(p); } }
  hasta(mac, now) { const p = this.de.get(mac); return !p || now - p.at > MEM_TTL_MS ? 0 : p.hasta; }
  es(mac, eq, now) {
    const a = this.de.get(mac), b = eq ? this.de.get(eq) : null;
    const p = !a ? b || { n: 0, hasta: 0, at: now, listoAt: 0, vueltaAt: 0, cortes: 0, cortesAt: 0, sello: 0 } : !b || a.listoAt > b.at ? a : b.listoAt > a.at ? b : a.hasta >= b.hasta ? a : b;
    this._pon(mac, p); if (eq) this._pon(eq, p);
  }
  listo(mac, now) { const p = this.de.get(mac); if (p) { p.listoAt = now; p.at = now; if (p.cortes <= CONF.PASO_VUELTAS) { p.n = 0; p.hasta = 0; } } }
  pasa(mac, what, now) {
    const p = this.de.get(mac); if (!p) return;
    if (what === 'caida') { p.n = 0; p.hasta = 0; p.cortes = 0; p.at = now; return; }
    if (what === 'identidad' || what === 'listo' || !this.enCurso.delete(mac)) return;
    if (now - p.at > MEM_TTL_MS) p.n = 0;
    const corto = what === 'vida_corta';
    if (corto) { if (now - p.cortesAt >= CONF.PASO_SIRVIO_MS) { p.cortes = 0; p.cortesAt = now; } p.cortes++; }
    const sirvio = p.cortes <= CONF.PASO_VUELTAS && (corto || (p.listoAt > p.vueltaAt && now - p.listoAt < CONF.PASO_SIRVIO_MS && what !== 'medio_muerto' && what !== 'sin_respuesta'));
    if (sirvio) { if (!corto) p.vueltaAt = now; p.hasta = now + CONF.PASO_VUELTA_MS; }
    else { p.n++; p.hasta = now + Math.min(CONF.PASO_MAX_MS, CONF.PASO_BASE_MS * Math.pow(2, Math.min(p.n - 1, 10))); }
    p.at = now;
  }
  _pon(k, p) { this.de.delete(k); this.de.set(k, p); if (this.de.size > PASO_TOPE) this.de.delete(this.de.keys().next().value); }
}

class LinkDial {
  constructor(azar) {
    const f = typeof azar === 'function' ? azar : Math.random;
    this.azar = () => { const r = f(); return !(r >= 0) ? 0 : r > 1 ? 1 : r; };
    this.mem = new LinkMemory(this.azar);
    this.app = new Map(); this.tray = new Map();   // contacto → deseo, por quién lo pide
    this.appAt = 0; this.addOpenUntil = 0;
    this.paso = new PasoEspera(); this.oculta = false; this.vistaAt = 0;
    this.setupOtra = new Map();     // F-193: conexión mía (dirección y hora) → desde cuándo cuenta su segundo plazo
    this.repe = new Map();          // F-248: conexión de paso cortada por repetida → el contacto que resultó ser
    this.eco = new Map();           // F-189: conexión mía (dirección y hora) → veces cortada por repetida (c) y preguntada antes (n, la última en at)
    this.tardes = new Map();        // F-193: contacto → plazos vencidos tarde desde la última vez que estuvo listo
    this.manual = new Set();        // contactos con un intento «a mano» por gastar (se salta la espera UNA vez)
    this.manualSeen = new Map();    // contacto → sello del último gesto visto
    this.aliveSeen = new Map();     // contacto → sello de la última evidencia de vida vista
    this.hold = new Map();          // contacto → { until, why } (lo soltamos nosotros, o cedió el paso)
    this.redial = new Map();        // contacto → no antes de (tras una caída: los reintentos de muchos se reparten)
    this.elig = new Map();          // contacto → { at, r } desde cuándo se le podría llamar (el de NEXO ID mayor cede al menor)
    this.connFail = new Map();      // contacto → cuándo falló la CONEXIÓN: no se le llama hasta verlo en un anuncio posterior (30-11)
    this.seenLast = new Map();      // contacto → último anuncio suyo que se ha mirado
    this.back = new Set();          // contactos que VOLVIERON (se dejó de verlos un rato y se les ve otra vez)
    this.drops = [];                // contactos que la app mandó soltar
    this.pending = null;            // { mac, nx, at }: llamada mandada que aún no sale en las tablas
    this.waitUntil = 0; this.trimAt = 0;
    this.sig = new Map(); this.wake = 0;
  }

  // ── entradas ──
  /** La lista ENTERA de deseos de quien la manda (`src`: 'app' o 'tray'): [{ nx, prio, why, manual, alive, mac }]. `manual` y `alive`
   *  son sellos (la hora del gesto / de la evidencia): cuentan una vez por sello. `addOpenUntil`: «Agregar» abierto hasta esa hora. */
  setWants(src, list, now, addOpenUntil) {
    const cur = src === 'tray' ? this.tray : this.app, m = new Map();
    for (const w of list || []) {
      const nx = normNx(w && w.nx); if (!esNx(nx) && !esAnon(nx)) continue;
      const prev = cur.get(nx), prio = Math.max(0, Math.min(4, num(w.prio)));
      m.set(nx, { nx, prio, why: String(w.why || ''), since: prev ? prev.since : now, carga: !!w.carga, ya: w.why === 'agregar' });
      if (esAnon(nx)) { this.paso.es(nx.slice(2), normNx(w.eq), now); this.paso.vuelve(nx.slice(2), num(w.alive)); }
      const man = num(w.manual); if (man > 0 && this.manualSeen.get(nx) !== man) { this.manualSeen.set(nx, man); this.manual.add(nx); }
      const al = num(w.alive); if (al > 0 && this.aliveSeen.get(nx) !== al) { this.aliveSeen.set(nx, al); this.mem.alive(nx, now); }
    }
    if (src === 'tray') this.tray = m; else { this.app = m; this.appAt = now; this.addOpenUntil = num(addOpenUntil); }
    for (const k of [...this.manualSeen.keys()]) if (!this.app.has(k) && !this.tray.has(k)) { this.manualSeen.delete(k); this.manual.delete(k); }
    for (const k of [...this.aliveSeen.keys()]) if (!this.app.has(k) && !this.tray.has(k)) this.aliveSeen.delete(k);
  }
  /** La app está a la vista o no: solo se apunta; al volver, decide la lista nueva. */
  visible(on, now) { if (on && this.oculta) { this.vistaAt = now; this.paso.abre(); } this.oculta = !on; }
  /** La app suelta a ese contacto (cámara, conexión de paso sin uso, contacto borrado): se cortan sus enlaces y no se le llama en T_HOLD. */
  drop(nx, why, now) {
    const k = normNx(nx); if (!esNx(k) && !esAnon(k)) return;
    this.drops.push(k); this.hold.set(k, { until: now + CONF.T_HOLD_MS, why: 'cerrado_por_nosotros' });
  }
  /** Lo que la máquina del enlace apunta de un enlace de ese contacto (LinkFsm `note`). */
  note(nx, mac, what, now) {
    const k = normNx(nx), prisa = this._hurry(k, now);
    this.paso.pasa(normMac(mac), what, now);
    if (what === 'listo') { this.mem.alive(k, now); this.manual.delete(k); this.redial.delete(k); this.back.delete(k); this.connFail.delete(k); this.tardes.delete(k); }
    else if (what === 'caida') this.redial.set(k, now + Math.floor(this.azar() * CONF.T_REDIAL_MS));
    else if (what === 'medio_muerto' || what === 'sin_respuesta') this.mem.fail(k, 'medio_muerto', now, prisa);
    // «vida corta» (un enlace que VERIFICÓ y cae antes de 1 min) es radio o distancia, no un proceso congelado: cuenta como un fallo
    // más (espera creciente) pero NO congela. PORQUÉ: dos teléfonos en el borde del alcance se congelaban 10 min LOS DOS a la vez.
    else if (what === 'vida_corta') this.mem.fail(k, 'a_medias', now, prisa);
    else { if (what === 'conexion' || !['conexion', 'sin_servicio', 'medio_muerto', 'vida_corta', 'a_medias', 'identidad'].includes(what)) this.connFail.set(k, now); this.mem.fail(k, what, now, prisa); }
    if (this.pending && this.pending.mac === normMac(mac)) this.pending = null;
  }
  btOn() { this.mem.btOn(); this.hold.clear(); this.redial.clear(); this.elig.clear(); this.back.clear(); this.connFail.clear(); this.tardes.clear(); this.paso.olvida(); this.pending = null; }
  memJson(now, wall) { return this.mem.toJson(now, wall); }
  memLoad(text, now, wall) { return this.mem.fromJson(text, now, wall); }

  // ── lectura ──
  /** Lo que se cuenta de un contacto además de su enlace: si se le quiere, la espera o la congelación y por qué. */
  info(nx, now) {
    const k = normNx(nx), w = this._merged(now).get(k), mv = this.mem.view(k, now);
    let pausedUntil = 0, why = '';
    const t = this.mem.nextAt(k, this._hurry(k, now));
    if (t > now) { pausedUntil = t; why = mv.noServiceUntil > now ? 'sin_servicio' : 'fallo'; }
    const h = this.hold.get(k);
    if (h && h.until > now && h.until > pausedUntil) { pausedUntil = h.until; why = h.why; }
    const p = w && esAnon(k) ? this._esperaPaso(w, now) : 0;
    if (p > now && p > pausedUntil) { pausedUntil = p; why = 'fallo'; }
    const frozenUntil = mv.frozen ? mv.frozenUntil : 0;
    if (frozenUntil > 0) why = mv.frozenWhy || 'medio_muerto';
    return { want: w ? w.prio : -1, pausedUntil, frozenUntil, why, fails: mv.n, frozenCount: mv.frozenCount };
  }

  // ── el repaso ──
  run(v, now) {
    const acts = [];
    this.wake = 0;
    const W = this._merged(now);
    if (!v.on) { this.pending = null; this.drops = []; return this._emits(W, now, acts); }
    const live = v.links.filter((l) => !l.cutting), cutMacs = new Set();
    const cut = (mac, why) => { if (!cutMacs.has(mac)) { cutMacs.add(mac); acts.push({ t: 'cut', mac, why }); } };
    const vivo = (l) => !cutMacs.has(l.mac);
    for (const l of live) if (l.ok) this.paso.listo(l.mac, now);
    // 0. lo que la app mandó soltar
    // («a:<dirección>» = esa dirección, sea de quien sea ya: la app la pidió «de paso» y resultó no hacer falta)
    // «a:<dirección>» = una conexión de paso: se corta solo si para la máquina SIGUE sin dueño (si ya probó ser un contacto es SU enlace:
    // lo llevan las reglas de siempre). Diag. S24 04-12 19:13 (esperas eternas): al volver la app soltaba «de paso» enlaces de contactos
    // vivos (×5). CONF.SUELTA_CUALQUIERA (solo contraprueba): como antes, sea de quien sea.
    for (const nx of this.drops) for (const l of live) if (l.nx === nx || (esAnon(nx) && l.mac === nx.slice(2) && (CONF.SUELTA_CUALQUIERA || !esNx(l.nx)))) cut(l.mac, 'suelta');
    this.drops = [];
    // la llamada mandada: ¿ya salió en las tablas?
    if (this.pending) {
      const p = this.pending;
      if (v.links.some((l) => l.mac === p.mac)) this.pending = null;
      else if (now - p.at >= CONF.T_DIAL_START_MS) { this.connFail.set(p.nx, now); this.mem.fail(p.nx, 'conexion', now, this._hurry(p.nx, now)); this.pending = null; }
      else this._wakeAt(p.at + CONF.T_DIAL_START_MS);
    }
    if (this.setupOtra.size) { const hay = new Set(v.links.map((l) => l.mac + ' ' + l.connAt)); for (const k of [...this.setupOtra.keys()]) if (!hay.has(k)) this.setupOtra.delete(k); }
    // 1. plazos de los enlaces que abrí yo: un intento en el aire y la puesta en marcha
    for (const l of live) {
      if (l.role !== 'c' || !vivo(l)) continue;
      if (!l.connected) {
        if (now - l.at >= CONF.T_CONNECT_MS) { this.connFail.set(l.nx, now); this.mem.fail(l.nx, 'conexion', now, this._hurry(l.nx, now)); this.paso.pasa(l.mac, 'conexion', now); cut(l.mac, 'conexion'); }
        else this._wakeAt(l.at + CONF.T_CONNECT_MS);
      } else if (!l.setUp) {
        // conectó y nadie termina la puesta en marcha: con su servicio a la vista es «la radio acepta y su proceso no contesta»
        // F-193: si el plazo venció con mucho retraso, el dormido fui yo: otro plazo, y si vuelve a pasar se corta sin contarlo contra él. Como mucho
        // JUMP_MAX veces por contacto hasta que esté listo (LinkDial.kt)
        const x = l.mac + ' ' + l.connAt, vence = (this.setupOtra.get(x) || l.connAt) + CONF.T_SETUP_MS;
        if (now < vence) { this._wakeAt(vence); continue; }
        const tarde = now - vence > CONF.T_JUMP_MS, n = (this.tardes.get(l.nx) || 0) + (tarde ? 1 : 0), gracia = tarde && n <= CONF.JUMP_MAX;
        if (tarde) this.tardes.set(l.nx, n);
        if (gracia && !this.setupOtra.has(x)) { this.setupOtra.set(x, now); this._wakeAt(now + CONF.T_SETUP_MS); }
        else {
          if (l.noService || !v.links.some((o) => o.nx === l.nx && o.ok && vivo(o))) this.mem.fail(l.nx, l.noService ? 'sin_servicio' : gracia ? 'a_medias' : 'medio_muerto', now, this._hurry(l.nx, now));
          this.paso.pasa(l.mac, 'a_medias', now); cut(l.mac, 'a_medias');
        }
      }
    }
    // 2. un enlace por contacto: se queda el que abrió el teléfono de NEXO ID menor (los dos calculan lo mismo); si todos los abrí yo, decido yo
    const porNx = new Map();
    for (const l of live) if (vivo(l) && esNx(l.nx)) { if (!porNx.has(l.nx)) porNx.set(l.nx, []); porNx.get(l.nx).push(l); }
    const mejor = (ls) => ls.slice().sort((a, b) => (b.mtu - a.mtu) || (b.okAt - a.okAt) || cmp(a.key, b.key))[0] || null;
    if (this.eco.size) { const hay = new Set(v.links.map(idCon)); for (const k of [...this.eco.keys()]) if (!hay.has(k)) this.eco.delete(k); }
    for (const nx of [...porNx.keys()].sort()) {
      const ls = porNx.get(nx), macs = [...new Set(ls.map((l) => l.mac))];
      if (macs.length < 2) continue;
      const pref = !v.my || v.my < nx ? 'c' : 's';
      let keep = mejor(ls.filter((l) => l.ok && l.role === pref));
      // F-189: Android repite como «del otro» las que abrí yo (el eco): ver LinkDial.kt
      const eco = (l) => l.role === 's' && !l.setUp && ls.some((c) => c.role === 'c' && c.connected && c.mac === l.mac), reales = ls.filter((l) => !eco(l));
      if (!keep && reales.every((l) => l.role === 'c')) keep = reales.length === ls.length ? mejor(ls.filter((l) => l.ok)) : this._sinEco(ls, eco, acts, cut, now);
      // solo se corta «por repetido» si el que se queda PROBÓ ser el contacto; sin clave suya se dejan los dos hasta que lleguen las claves (30-11, ver LinkDial.kt)
      if (keep && keep.proven) for (const m of macs.sort()) if (m !== keep.mac) { this.repe.set(m, nx); cut(m, 'repetido'); }
    }
    // 3. el tope: los enlaces por dirección (los dos papeles de una dirección son una sola conexión)
    const capList = () => {
      const g = new Map();
      for (const l of live) if (vivo(l)) { if (!g.has(l.mac)) g.set(l.mac, []); g.get(l.mac).push(l); }
      return [...g.keys()].sort().map((mac) => {
        const ls = g.get(mac), nx = ls[0].nx, w = W.get(nx);
        const opened = Math.min(...ls.map((l) => (l.connAt > 0 ? l.connAt : l.at)));
        return Cap.link(mac, w ? w.prio : 0, esNx(nx) && !!w, ls.some((l) => l.ok), opened, Math.max(...ls.map((l) => l.heardAt)), now, nx, ls[0].role);
      });
    };
    const addOpen = now < this.addOpenUntil;
    let list = capList();
    if (Cap.trimDue(list.length)) {
      if (!addOpen && now - this.trimAt >= CONF.T_TRIM_MS) {
        this.trimAt = now;
        for (const key of Cap.trim(list, now)) cut(key, 'tope');
        list = capList();
      }
      this._wakeAt(Math.max(now, this.trimAt) + CONF.T_TRIM_MS);
    }
    // se fue y volvió: a quien se dejó de ver T_BACK y se le ve otra vez, si lo último que falló fue la CONEXIÓN (no estaba al
    // alcance), se le llama ya sin esperar lo sorteado: lo que fallaba era la distancia. (Volver a casa y reconectar al momento.)
    for (const c of v.contacts) {
      const prev = this.seenLast.get(c.nx) || 0;
      if (c.seenAt > prev) {
        if (prev > 0 && c.seenAt - prev >= CONF.T_BACK_MS && this.mem.why(c.nx) === 'conexion') this.back.add(c.nx);
        this.seenLast.set(c.nx, c.seenAt);
      }
    }
    if (this.seenLast.size > 600) { const vivos = new Set(v.contacts.map((c) => c.nx)); for (const k of [...this.seenLast.keys()]) if (!vivos.has(k)) this.seenLast.delete(k); for (const k of [...this.back]) if (!vivos.has(k)) this.back.delete(k); }
    // 4. el reconector: a lo sumo UNA llamada en el aire; primero quien más prisa tiene y, a igualdad, quien más lleva esperando
    const inAir = live.filter((l) => l.role === 'c' && !l.connected && vivo(l));
    const macsUsadas = new Set(v.links.map((l) => l.mac)), nxEnlazados = new Set(v.links.map((l) => l.nx));
    const cont = new Map(v.contacts.map((c) => [c.nx, c]));
    for (const [m, nx] of [...this.repe]) if (!nxEnlazados.has(nx)) this.repe.delete(m);
    const pr = (w) => (this.manual.has(w.nx) ? Math.max(w.prio, PENDIENTE) : w.prio);
    const cands = [...W.values()].filter((w) => !nxEnlazados.has(w.nx)).sort((a, b) => (pr(b) - pr(a)) || (a.since - b.since) || cmp(a.nx, b.nx));
    const candSet = new Set(cands.map((w) => w.nx));
    for (const k of [...this.elig.keys()]) if (!candSet.has(k)) this.elig.delete(k);
    for (const w of cands) {
      const nx = w.nx, anon = esAnon(nx), c = anon ? null : cont.get(nx);
      const mac = anon ? nx.slice(2) : (c && c.near ? c.mac : '');
      if (!mac) { this.elig.delete(nx); continue; }             // no está cerca: no se intenta
      if (macsUsadas.has(mac) || cutMacs.has(mac)) continue;     // esa dirección ya tiene un enlace (p. ej. uno sin dueño)
      if (anon && !this.manual.has(nx) && this.repe.has(mac) && v.links.some((l) => l.nx === this.repe.get(mac) && l.ok)) continue; // F-248: ya se sabe de quién es y tiene su enlace (LinkDial.kt)
      if (anon && !w.carga && (this.oculta || this.appAt < this.vistaAt)) continue; // app detrás y nada esperando, o recién vuelta y aún sin su lista (LinkDial.kt)
      const manual = this.manual.has(nx), prisa = manual || w.prio >= PENDIENTE;
      if (c) { const cf = this.connFail.get(nx); if (cf != null) { if (c.seenAt <= cf) continue; else this.connFail.delete(nx); } } // falló la conexión: hasta verlo de nuevo (también con gesto del usuario)
      if (!manual) {
        const h = this.hold.get(nx);
        if (h && h.until > now && !(h.why === 'cede' && prisa)) { this._wakeAt(h.until); continue; }
        const volvio = this.back.has(nx) && !this.mem.isFrozen(nx, now);
        const t = Math.max(this.mem.nextAt(nx, prisa || (anon && w.carga)), anon ? this._esperaPaso(w, now) : 0);
        if (t > now && !volvio) { this._wakeAt(t); continue; }
        const rd = this.redial.get(nx) || 0;
        if (rd > now && !volvio) { this._wakeAt(rd); continue; }
        if (!anon && v.my && v.my > nx) {
          // soy el de NEXO ID mayor: espero la llamada del menor (con prisa, T_YIELD; sin ella, el triple) y, si no entra, llamo yo
          let e = this.elig.get(nx);
          if (!e) { e = { at: now, r: this.azar() }; this.elig.set(nx, e); }
          const base = CONF.T_YIELD_MS + Math.floor(e.r * CONF.T_YIELD_JITTER_MS);
          const until = e.at + (w.prio >= CHAT ? base : CONF.YIELD_CALM_X * base);
          if (now < until) { this._wakeAt(until); continue; }
        }
      }
      const plan = Cap.plan(list, { prio: w.prio, manual }, { waiting: this.waitUntil > now, addOpen });
      if (!plan.allow) { if (plan.hold) this.waitUntil = now + CONF.LINK_WAIT_MS; continue; }
      if (this.pending || inAir.length) {
        // paso libre: un intento sin prisa que lleva un rato en el aire cede ante quien la tiene (no cuenta como fallo)
        const a = inAir[0];
        if (prisa && a && !this.pending) {
          const aw = W.get(a.nx), aPrisa = this.manual.has(a.nx) || (!!aw && aw.prio >= PENDIENTE);
          if (!aPrisa) {
            if (now - a.at >= CONF.T_CEDE_MIN_MS) { cut(a.mac, 'cede'); this.hold.set(a.nx, { until: now + CONF.T_CEDE_HOLD_MS, why: 'cede' }); }
            else this._wakeAt(a.at + CONF.T_CEDE_MIN_MS);
          }
        }
        break;
      }
      for (const key of plan.close) cut(key, 'tope');
      acts.push({ t: 'connect', mac, nx, coded: !!(c && c.coded) }); if (anon) this.paso.llama(mac, !this._aLaVista(w, now));
      this.pending = { mac, nx, at: now }; this._wakeAt(now + CONF.T_DIAL_START_MS);
      this.manual.delete(nx); this.elig.delete(nx); this.back.delete(nx);
      break;
    }
    // 5. listo y estable: se olvidan sus fallos
    for (const nx of [...porNx.keys()].sort()) {
      const oks = porNx.get(nx).filter((l) => l.ok && vivo(l)); if (!oks.length) continue;
      const okAt = Math.min(...oks.map((l) => l.okAt)), mv = this.mem.view(nx, now);
      if (mv.n > 0 || mv.noService > 0 || mv.frozenCount > 0) { if (now - okAt >= CONF.T_STABLE_MS) this.mem.stable(nx, okAt, now, oks.some((l) => l.role === 'c')); else this._wakeAt(okAt + CONF.T_STABLE_MS); }
    }
    return this._emits(W, now, acts);
  }

  // ── por dentro ──
  _aLaVista(w, now) { return !this.oculta && (w.ya || now < this.addOpenUntil); } // «Agregar» a la vista no espera (dueño 11-11)
  _esperaPaso(w, now) { return this._aLaVista(w, now) ? 0 : this.paso.hasta(w.nx.slice(2), now); }
  // F-189: abrí yo las dos (lo demás es eco). Se queda la misma siempre, y solo después de que conteste ahora mismo; si no, no se corta ninguna
  _sinEco(ls, eco, acts, cut, now) {
    const desde = Math.max(...ls.filter(eco).map((l) => l.connAt)) + CONF.T_ECO_MS;
    if (now < desde) { this._wakeAt(desde); return null; }
    const cortada = (l) => (this.eco.get(idCon(l)) || {}).c > 0; // la que ya mandé cortar puede revivir: no se elige nunca
    const k = ls.filter((l) => l.ok && l.proven && !cortada(l)).sort((a, b) => (b.mtu - a.mtu) || (b.connAt - a.connAt) || cmp(a.key, b.key))[0];
    if (!k) return null;
    const de = (l) => { const x = idCon(l); if (!this.eco.has(x)) this.eco.set(x, { c: 0, n: 0, at: 0 }); return this.eco.get(x); };
    const otras = ls.filter((l) => l.role === 'c' && l.mac !== k.mac && de(l).c < CONF.ECO_MAX).sort((a, b) => cmp(a.mac, b.mac)), e = de(k);
    if (!otras.length) return null;
    if (now - k.ackAt <= CONF.T_ECO_VIVO_MS) { for (const l of otras) { de(l).c++; cut(l.mac, 'repetido'); } e.n = 0; e.at = 0; return null; }
    if (e.n >= CONF.ECO_MAX) return null;
    if (!e.at || now - e.at >= CONF.T_SETUP_MS) { e.n++; e.at = now; acts.push({ t: 'ask', mac: k.mac }); }
    this._wakeAt(e.at + CONF.T_SETUP_MS);
    return null;
  }

  _wakeAt(t) { if (t > 0 && (this.wake === 0 || t < this.wake)) this.wake = t; }
  _merged(now) {
    const W = new Map();
    const add = (m) => { for (const w of m.values()) { const o = W.get(w.nx); if (!o) W.set(w.nx, { nx: w.nx, prio: w.prio, since: w.since, carga: w.carga, ya: w.ya }); else { if (w.prio > o.prio) o.prio = w.prio; if (w.since < o.since) o.since = w.since; } } };
    if (this.appAt > 0 && now - this.appAt <= CONF.T_WANT_TTL_MS) add(this.app);
    add(this.tray);
    return W;
  }
  _hurry(nx, now) { const w = this._merged(now).get(nx); return this.manual.has(nx) || (!!w && w.prio >= PENDIENTE); }
  _emits(W, now, acts) {
    for (const [k, h] of [...this.hold]) if (h.until <= now) this.hold.delete(k);
    for (const [k, t] of [...this.redial]) if (t <= now) this.redial.delete(k);
    const nxs = new Set([...W.keys(), ...this.hold.keys(), ...this.sig.keys()]);
    for (const mv of this.mem.snapshot(now)) nxs.add(mv.nx);
    for (const nx of [...nxs].sort()) {
      const i = this.info(nx, now);
      const sig = i.frozenUntil > now ? 'F' + i.frozenUntil : i.pausedUntil > now ? 'P' : '-';
      if (sig !== (this.sig.get(nx) || '-')) acts.push({ t: 'emit', nx });
      if (sig === '-') this.sig.delete(nx); else this.sig.set(nx, sig);
      if (i.frozenUntil > now) this._wakeAt(i.frozenUntil); else if (i.pausedUntil > now) this._wakeAt(i.pausedUntil);
    }
    if (this.appAt > 0 && this.app.size && now - this.appAt <= CONF.T_WANT_TTL_MS) this._wakeAt(this.appAt + CONF.T_WANT_TTL_MS + 1);
    return acts;
  }
}

module.exports = { LinkDial, CONF, normNx, normMac };
