// Fase 2 de Bluetooth, paso 3: GEMELO para el simulador de plugins/nexo-ble/.../LinkMemory.kt (la memoria del reconector por contacto:
// fallos seguidos, espera Full Jitter, pausa por «sin servicio» y «congelado»; docs/PLAN_BLUETOOTH_28-11.md §5.3).
// La app real lo tiene en el nativo; aquí lo usa el plugin simulado para decidir lo mismo. Los dos corren los vectores
// tests/vectores/link_memory.json (linkmemvec.js aquí, LinkMemoryTest.kt en Kotlin): si se cambia uno sin el otro, fallan.
// El azar se inyecta (función que devuelve un número de 0 a 1); todas las horas son del reloj de quien llama, en milisegundos.
'use strict';

const CONF = {
  T_STABLE_MS: 120000,
  BACKOFF_BASE_MS: 1000, BACKOFF_CAP_HURRY_MS: 60000, BACKOFF_CAP_CALM_MS: 300000,
  NS_THRESHOLD: 4, NS_BASE_MS: 30000, NS_MAX_MS: 600000, NS_DECAY_MS: 600000,
  FREEZE_COUNT: 3, FREEZE_WINDOW_MS: 600000, FREEZE_BASE_MS: 120000, FREEZE_MID_MS: 300000, FREEZE_MAX_MS: 600000, FREEZE_RELAPSE_MS: 1800000, FREEZE_JITTER_PCT: 20,
  SHORT_LIFE_MS: 60000, MEM_TTL_MS: 3600000, MEM_MAX: 300,
};
const TIPOS = ['conexion', 'sin_servicio', 'a_medias', 'medio_muerto', 'vida_corta', 'identidad'];

const normNx = (nx) => String(nx || '').trim().toLowerCase();
const int = (v) => (typeof v === 'number' && isFinite(v) ? Math.trunc(v) : 0);
const VACIO = (nx) => ({ nx, n: 0, why: '', nextAt: 0, frozen: false, frozenUntil: 0, frozenMs: 0, frozenCount: 0, frozenWhy: '', noService: 0, noServiceUntil: 0 });

class LinkMemory {
  constructor(azar) {
    this.azar = typeof azar === 'function' ? azar : Math.random;
    this.map = new Map();   // contacto → lo recordado
  }

  static shortLived(readySince, now) { return readySince > 0 && now - readySince < CONF.SHORT_LIFE_MS; }

  // ── fallos ──
  fail(nx, tipo, now, prisa) {
    const k = normNx(nx); if (!k) return VACIO(k);
    const t = TIPOS.includes(tipo) ? tipo : 'conexion';
    const m = this._live(k, now) || this._create(k, now);
    m.n++; m.why = t; m.at = now; m.prisa = !!prisa;
    // Full Jitter: UN sorteo, guardado con los dos topes (si la prisa llega durante la espera, nextAt(nx, true) la acorta)
    const r = this._r01();
    m.dHurry = Math.floor(r * this._cap(m.n, CONF.BACKOFF_CAP_HURRY_MS));
    m.dCalm = Math.floor(r * this._cap(m.n, CONF.BACKOFF_CAP_CALM_MS));
    if (t === 'sin_servicio') this._noServiceRule(m, now);
    if (t === 'medio_muerto' || t === 'vida_corta') this._freezeRule(m, t, now);
    return this._viewOf(k, m, now);
  }
  noService(nx, now, prisa) { return this.fail(nx, 'sin_servicio', now, prisa); }
  halfDead(nx, now, prisa) { return this.fail(nx, 'medio_muerto', now, prisa); }
  shortLife(nx, now, prisa) { return this.fail(nx, 'vida_corta', now, prisa); }

  // ── lo que borra ──
  // Listo desde readySince: solo si lleva T_STABLE (2 min) se olvida todo lo suyo. Devuelve si olvidó algo.
  // F-81: suServicio = false si todos los enlaces listos los abrió ÉL: no prueba que su servicio se vea al llamar yo → la racha «sin
  // servicio» y su pausa se quedan (lo demás sí se olvida).
  stable(nx, readySince, now, suServicio) {
    if (!(readySince > 0) || now - readySince < CONF.T_STABLE_MS) return false;
    const k = normNx(nx), m = this._live(k, now); if (!m) return false;
    if (suServicio !== false || !(m.ns > 0)) return this.map.delete(k);
    if (!(m.n > 0) && !(m.lvl > 0)) return false;
    m.n = 0; m.why = ''; m.dHurry = 0; m.dCalm = 0; m.hd = []; m.sl = []; m.lvl = 0; m.frozenAt = 0; m.frozenUntil = 0; m.frozenWhy = '';
    return true;
  }
  // Evidencia de vida: saca del congelado ya (true si lo estaba). No borra los fallos ni la espera sorteada del último fallo.
  alive(nx, now) {
    const m = this._live(normNx(nx), now); if (!m) return false;
    if (m.frozenUntil <= now) return false;
    m.frozenUntil = now;
    return true;
  }
  btOn() { this.map.clear(); }

  // ── lectura ──
  // Desde cuándo se puede reintentar (0 = sin espera). Sin `prisa`, con la que había al fallar; con ella, la de ahora.
  nextAt(nx, prisa) { const m = this.map.get(normNx(nx)); return m ? this._nextOf(m, prisa === undefined ? m.prisa : !!prisa) : 0; }
  isFrozen(nx, now) { const m = this.map.get(normNx(nx)); return !!m && m.frozenUntil > now; }
  frozenUntil(nx, now) { const m = this.map.get(normNx(nx)); return m && m.frozenUntil > now ? m.frozenUntil : 0; }
  why(nx) { const m = this.map.get(normNx(nx)); return m ? m.why : ''; }
  view(nx, now) { const k = normNx(nx); return this._viewOf(k, this._live(k, now), now); }
  snapshot(now) { this._purge(now); return [...this.map.keys()].sort().map((k) => this._viewOf(k, this.map.get(k), now)); }

  // ── guardar y cargar ── (las horas, como distancia al momento de guardar; `wall` = hora del sistema, por si el reloj de quien llama
  // vuelve a cero al reiniciar el teléfono: lo guardado antes de ese arranque no se carga; sin `wall`, un solo reloj)
  toJson(now, wall) {
    this._purge(now);
    const c = {};
    for (const k of [...this.map.keys()].sort()) {
      const m = this.map.get(k), o = { n: m.n, y: m.why, a: m.at - now, p: m.prisa ? 1 : 0, dh: m.dHurry, dc: m.dCalm };
      if (m.ns > 0) { o.ns = m.ns; o.nl = m.nsLast - now; if (m.nsUntil !== 0) o.nu = m.nsUntil - now; }
      const hd = m.hd.filter((t) => now - t <= CONF.FREEZE_WINDOW_MS); if (hd.length) o.hd = hd.map((t) => t - now);
      const sl = m.sl.filter((t) => now - t <= CONF.FREEZE_WINDOW_MS); if (sl.length) o.sl = sl.map((t) => t - now);
      if (m.lvl > 0) { o.lv = m.lvl; o.fa = m.frozenAt - now; o.fu = m.frozenUntil - now; o.fy = m.frozenWhy; }
      c[k] = o;
    }
    return JSON.stringify({ v: 1, w: wall === undefined ? now : wall, c });
  }
  // Sustituye la memoria por lo guardado; lo de hace más de 1 h (o «en el futuro», o ilegible) no se carga. Devuelve cuántos quedaron.
  fromJson(text, now, wall) {
    this.map.clear();
    try {
      const root = JSON.parse(text);
      if (!root || root.v !== 1 || typeof root.w !== 'number') return 0;
      const age = (wall === undefined ? now : wall) - root.w;
      if (age < 0 || age > CONF.MEM_TTL_MS) return 0;
      const base = now - age, c = root.c;   // la hora de guardar, en el reloj de quien carga
      if (base < 0) return 0;               // se guardó antes de que ese reloj arrancara: el teléfono se reinició desde entonces
      if (!c || typeof c !== 'object' || Array.isArray(c)) throw new Error('sin contactos');
      for (const raw of Object.keys(c).sort()) {
        if (this.map.size >= CONF.MEM_MAX) break;
        const k = normNx(raw), o = c[raw];
        if (!o || typeof o !== 'object' || Array.isArray(o)) continue;
        if (!k || !('a' in o)) continue;
        const t = (name) => (name in o ? base + int(o[name]) : 0);
        const ts = (name) => (Array.isArray(o[name]) ? o[name] : []).map((d) => base + int(d)).filter((v) => now - v <= CONF.FREEZE_WINDOW_MS).sort((a, b) => a - b).slice(-(CONF.FREEZE_COUNT - 1));
        const m = this._nuevo();
        m.n = Math.max(0, int(o.n)); m.why = typeof o.y === 'string' ? o.y : ''; m.at = t('a'); m.prisa = o.p === 1;
        m.dHurry = Math.max(0, int(o.dh)); m.dCalm = Math.max(0, int(o.dc));
        m.ns = Math.max(0, int(o.ns)); m.nsLast = t('nl'); m.nsUntil = t('nu');
        m.hd = ts('hd'); m.sl = ts('sl');
        m.lvl = Math.max(0, int(o.lv)); if (m.lvl > 0) { m.frozenAt = t('fa'); m.frozenUntil = t('fu'); m.frozenWhy = typeof o.fy === 'string' ? o.fy : ''; }
        if (!this._expired(m, now)) this.map.set(k, m);
      }
    } catch (e) { this.map.clear(); }
    return this.map.size;
  }

  // ── por dentro ──
  _nuevo() { return { n: 0, why: '', at: 0, prisa: false, dHurry: 0, dCalm: 0, ns: 0, nsLast: 0, nsUntil: 0, hd: [], sl: [], lvl: 0, frozenAt: 0, frozenUntil: 0, frozenWhy: '' }; }
  _r01() { const r = this.azar(); return !(r >= 0) ? 0 : r > 1 ? 1 : r; }
  _cap(n, max) { return Math.min(max, CONF.BACKOFF_BASE_MS * Math.pow(2, Math.min(n, 30))); }
  _nextOf(m, prisa) { return Math.max(m.at + (prisa ? m.dHurry : m.dCalm), m.nsUntil, m.frozenUntil); }
  _last(m) { return Math.max(m.at, m.nsUntil, m.frozenUntil); }
  _expired(m, now) { return now - this._last(m) > CONF.MEM_TTL_MS; }
  _live(k, now) { const m = this.map.get(k); if (!m) return null; if (this._expired(m, now)) { this.map.delete(k); return null; } return m; }
  _purge(now) { for (const [k, m] of [...this.map]) if (this._expired(m, now)) this.map.delete(k); }
  _create(k, now) {
    if (this.map.size >= CONF.MEM_MAX) {
      this._purge(now);
      // sigue llena: fuera el de novedad más vieja (a igualdad, el de clave menor: lo mismo que en Kotlin)
      while (this.map.size >= CONF.MEM_MAX) {
        let out = null;
        for (const [key, m] of this.map) { const l = this._last(m); if (!out || l < out.l || (l === out.l && key < out.key)) out = { key, l }; }
        this.map.delete(out.key);
      }
    }
    const m = this._nuevo(); this.map.set(k, m); return m;
  }
  // B16 (ble_native_events.js, #87 / 3025 / 3063): los mismos números que tenía la app
  _noServiceRule(m, now) {
    const since = Math.max(m.nsLast, m.nsUntil);   // la caducidad cuenta desde el FIN de la pausa
    const streak = (now - since > CONF.NS_DECAY_MS ? 0 : m.ns) + 1;
    m.ns = streak; m.nsLast = now;
    if (streak >= CONF.NS_THRESHOLD) m.nsUntil = now + Math.min(CONF.NS_MAX_MS, CONF.NS_BASE_MS * Math.pow(2, Math.min(streak - CONF.NS_THRESHOLD, 30)));
  }
  _freezeRule(m, tipo, now) {
    if (m.frozenUntil > now) return;               // ya congelado (falló un intento a mano o uno entrante): sigue igual
    const onTrial = m.lvl > 0 && now - m.frozenUntil <= CONF.FREEZE_RELAPSE_MS;
    if (!onTrial) m.lvl = 0;                       // pasó la media hora sin recaer: se empieza de nuevo
    const key = tipo === 'medio_muerto' ? 'hd' : 'sl';
    m[key].push(now); m[key] = m[key].filter((t) => now - t <= CONF.FREEZE_WINDOW_MS);
    if (!onTrial && m[key].length < CONF.FREEZE_COUNT) return;
    m.lvl = Math.min(m.lvl + 1, 99);
    const base = m.lvl === 1 ? CONF.FREEZE_BASE_MS : m.lvl === 2 ? CONF.FREEZE_MID_MS : CONF.FREEZE_MAX_MS; // 2 → 5 → 10 min (dueño 28-11)
    const part = (base * CONF.FREEZE_JITTER_PCT) / 100;
    const ms = Math.min(CONF.FREEZE_MAX_MS, base - part + Math.floor(this._r01() * (2 * part)));
    m.frozenAt = now; m.frozenUntil = now + ms; m.frozenWhy = tipo;
    m.hd = []; m.sl = [];
  }
  _viewOf(k, m, now) {
    if (!m) return VACIO(k);
    const frozen = m.frozenUntil > now;
    const count = m.lvl > 0 && (frozen || now - m.frozenUntil <= CONF.FREEZE_RELAPSE_MS) ? m.lvl : 0;
    const nsOn = m.ns > 0 && now - Math.max(m.nsLast, m.nsUntil) <= CONF.NS_DECAY_MS;
    return {
      nx: k, n: m.n, why: m.why, nextAt: this._nextOf(m, m.prisa), frozen, frozenUntil: frozen ? m.frozenUntil : 0,
      frozenMs: count > 0 ? m.frozenUntil - m.frozenAt : 0, frozenCount: count, frozenWhy: count > 0 ? m.frozenWhy : '',
      noService: nsOn ? m.ns : 0, noServiceUntil: m.nsUntil > now ? m.nsUntil : 0,
    };
  }
}

module.exports = { LinkMemory, CONF, TIPOS, normNx };
