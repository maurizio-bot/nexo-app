// Fase 2 de Bluetooth, paso 4 («un solo escáner»): GEMELO para el simulador de plugins/nexo-ble/.../ScanPlan.kt (quién escanea,
// cuándo y cuánto). Los dos corren los vectores tests/vectores/scan_plan.json (scanplanvec.js aquí, ScanPlanTest.kt en Kotlin): si se
// cambia uno sin el otro, fallan. La explicación de cada regla está en ScanPlan.kt; aquí va el mismo código, línea por línea.
'use strict';

const CONF = {
  SCAN_PER_30S: 4, SCAN_USER_EXTRA: 1, SCAN_WINDOW_MS: 30000, SCAN_WINDOW_SLACK_MS: 60,
  SCAN_USER_MS: 15000, SCAN_MAX_MS: 600000, SCAN_PRESENCE_MS: 6000, SCAN_WANT_MS: 5000, SCAN_HIDDEN_MS: 4000, SCAN_JUMP_MS: 4000,
  SCAN_JUMP_EVERY_MS: 30000, SCAN_WANT_BASE_MS: 10000, SCAN_WANT_CAP_MS: 60000, SCAN_XFER_EVERY_MS: 60000,
  SCAN_FAIL_QUOTA_MS: 31000, SCAN_FAIL_BASE_MS: 1500, SCAN_FAIL_CAP_MS: 12000, SCAN_FAIL_OTHER_MS: 2000,
};
const C = CONF;
const WHO = ['USUARIO', 'PRESENCIA', 'DESEO', 'OCULTO', 'PUENTE', 'CALENDARIO', 'BANDEJA', 'RAPIDA']; // M1c paso B: las 3 últimas, de una vez (ScanPlan.kt)
const VENTANA = C.SCAN_WINDOW_MS + C.SCAN_WINDOW_SLACK_MS;
const HORA = 3600000;
const fijo = (q) => q === 'DESEO' || q === 'OCULTO'; // peticiones que duran (mientras dure el deseo); las demás son de una vez

class ScanPlan {
  constructor(azar) {
    this.azar = typeof azar === 'function' ? azar : Math.random;
    this.req = {};
    for (const q of WHO) this.req[q] = { pide: false, dur: 0, dueAt: 0, n: 0, hueco: 0, finAt: 0, sinFiltro: false };
    this.sirve = new Map();       // escaneo en marcha: quién → hasta cuándo lo quiere
    this.enMarcha = false; this.confirmado = false; this.filtrado = true; this.anunciado = 0;
    this.stamps = [];             // arranques de la última hora, en orden
    this.max30 = 0; this.ultimoArranque = 0; this.ultimoQuien = ''; this.ultimoPuente = 0;
    this.bt = true; this.sinSoporte = false; this.transfer = false;
    this.duroHasta = 0; this.suaveHasta = 0; this.backoff = 0;   // esperas tras un fallo de Android: la del cupo (6/2) y las demás
    this.ultimoNow = 0;
  }

  // ── entradas ──
  request(quien, durMs, now, huecoMs, sinFiltro) {
    const r = this.req[quien]; if (!r) return [];
    this._reloj(now);
    if (fijo(quien)) {
      r.dur = this._dur(quien, durMs);
      if (quien === 'OCULTO') r.hueco = Math.max(0, Number(huecoMs) || 0);
      if (!r.pide) { r.pide = true; r.n = 0; r.finAt = 0; r.dueAt = now; }
      if (quien === 'OCULTO' && r.n > 0 && !this.sirve.has(quien)) r.dueAt = r.finAt + r.hueco;
    } else if (this.bt && !this.sinSoporte) {
      const sirviendo = this.sirve.has(quien);
      const reciente = quien === 'PUENTE' && this.ultimoPuente > 0 && now - this.ultimoPuente < C.SCAN_JUMP_EVERY_MS;
      if (!(reciente && !r.pide)) {
        r.dur = this._dur(quien, durMs);
        if (quien === 'USUARIO') { r.sinFiltro = !!sinFiltro; this.suaveHasta = 0; }
        if (!sirviendo) { r.pide = true; r.dueAt = 0; } else if (quien !== 'PUENTE') this.sirve.set(quien, Math.max(this.sirve.get(quien), now + r.dur));
      }
    }
    return this._avanza(now);
  }

  cancel(quien, now) {
    const r = this.req[quien]; if (!r) return [];
    this._reloj(now);
    r.pide = false; r.n = 0; r.dueAt = 0; r.finAt = 0;
    this.sirve.delete(quien);
    return this._avanza(now);
  }

  started(now) {
    this._reloj(now);
    if (this.enMarcha && !this.confirmado) {
      this.confirmado = true;
      const i = this.stamps.length - 1;
      if (i >= 0 && now > this.stamps[i]) { this.stamps[i] = now; this.ultimoArranque = now; }
    } else this._apunta(now, 'OTRO');
    return this._avanza(now);
  }

  stopped(now) {
    this._reloj(now);
    if (this.enMarcha) {
      for (const q of WHO) if (this.sirve.has(q)) this._fin(q, now);
      this.sirve.clear(); this.enMarcha = false; this.backoff = 0;
    }
    return this._avanza(now);
  }

  failed(codigo, now) {
    this._reloj(now);
    if (codigo === 1) { if (this.enMarcha) this.confirmado = true; return this._avanza(now); }
    if (this.enMarcha) {
      for (const q of WHO) if (this.sirve.has(q) && !fijo(q)) { this.req[q].pide = true; this.req[q].dueAt = 0; }
      this.sirve.clear(); this.enMarcha = false;
    }
    if (codigo === 4) {
      this.sinSoporte = true;
      for (const q of WHO) if (!fijo(q)) this.req[q].pide = false;
    } else if (codigo === 6 || codigo === 2) {
      this.duroHasta = now + C.SCAN_FAIL_QUOTA_MS;
    } else {
      let espera = C.SCAN_FAIL_OTHER_MS;
      if (codigo === 3 || codigo === 5) { this.backoff = this.backoff > 0 ? Math.min(this.backoff * 2, C.SCAN_FAIL_CAP_MS) : C.SCAN_FAIL_BASE_MS; espera = this.backoff; }
      this.suaveHasta = now + espera;
    }
    return this._avanza(now);
  }

  transferencia(activa, now) { this._reloj(now); this.transfer = !!activa; return this._avanza(now); }

  btOff(now) {
    this._reloj(now);
    const out = [];
    if (this.enMarcha) { this.enMarcha = false; this.sirve.clear(); out.push({ t: 'stop' }); }
    this.bt = false;
    for (const q of WHO) { const r = this.req[q]; if (fijo(q)) { r.n = 0; r.dueAt = 0; r.finAt = 0; } else r.pide = false; }
    return out;
  }

  btOn(now) {
    this._reloj(now);
    this.bt = true; this.sinSoporte = false; this.backoff = 0; this.suaveHasta = 0;
    return this._avanza(now);
  }

  tick(now) { this._reloj(now); return this._avanza(now); }

  // ── lectura ──
  foto(now) {
    const parado = !this.bt || this.sinSoporte, hasta = Math.max(this.duroHasta, this.suaveHasta), espera = now < hasta;
    return {
      en30: this._en30(now), max30: this.max30, porHora: this.stamps.filter((s) => now - s < HORA).length,
      ultimoQuien: this.ultimoQuien, ultimoArranque: this.ultimoArranque,
      bloqueado: parado || espera, bloqueadoHasta: parado ? -1 : espera ? hasta : 0,
      motivo: !this.bt ? 'bt_apagado' : this.sinSoporte ? 'sin_soporte' : espera ? (now < this.duroHasta ? 'android' : 'fallo') : '',
      escaneando: this.enMarcha, filtrado: !this.enMarcha || this.filtrado, hasta: this.enMarcha ? this._hasta() : 0,
      piden: WHO.filter((q) => this.req[q].pide || this.sirve.has(q)).join(','),
      deseos: this.req.DESEO.n, ocultos: this.req.OCULTO.n, transferencia: this.transfer,
    };
  }

  dentro(quien) { return this.enMarcha && this.sirve.has(quien); } // M1c paso B (ScanPlan.kt)

  // ── por dentro ──
  _dur(quien, durMs) {
    const def = quien === 'USUARIO' ? C.SCAN_USER_MS : quien === 'PRESENCIA' || quien === 'CALENDARIO' ? C.SCAN_PRESENCE_MS : quien === 'DESEO' || quien === 'RAPIDA' ? C.SCAN_WANT_MS
      : quien === 'OCULTO' || quien === 'BANDEJA' ? C.SCAN_HIDDEN_MS : C.SCAN_JUMP_MS;
    return !(durMs > 0) ? def : Math.min(durMs, C.SCAN_MAX_MS);
  }
  _hasta() { let h = 0; for (const v of this.sirve.values()) if (v > h) h = v; return h; }
  _en30(now) { let n = 0; for (const s of this.stamps) if (now - s < VENTANA) n++; return n; }
  _apunta(now, quien) {
    this.stamps.push(now); this.ultimoArranque = now; this.ultimoQuien = quien;
    const n = this._en30(now); if (n > this.max30) this.max30 = n;
  }
  // El reloj saltó hacia atrás: todas las horas guardadas se corren lo mismo (si no, la ventana quedaría «llena» hasta alcanzarlas).
  _reloj(now) {
    const d = now - this.ultimoNow;
    if (this.ultimoNow > 0 && d < 0) {
      this.stamps = this.stamps.map((s) => s + d);
      for (const q of WHO) {
        const r = this.req[q];
        if (r.dueAt > 0) r.dueAt += d;
        if (r.finAt > 0) r.finAt += d;
        if (this.sirve.has(q)) this.sirve.set(q, this.sirve.get(q) + d);
      }
      if (this.anunciado > 0) this.anunciado += d;
      if (this.ultimoArranque > 0) this.ultimoArranque += d;
      if (this.ultimoPuente > 0) this.ultimoPuente += d;
      if (this.duroHasta > 0) this.duroHasta += d;
      if (this.suaveHasta > 0) this.suaveHasta += d;
    }
    this.ultimoNow = now;
  }
  _jitter(n) {
    const tope = Math.min(C.SCAN_WANT_CAP_MS, C.SCAN_WANT_BASE_MS * Math.pow(2, Math.min(n - 1, 3)));
    let a = Number(this.azar()); if (!(a >= 0)) a = 0; if (a > 1) a = 1;
    return Math.floor(a * tope);
  }
  _fin(q, now) {
    const r = this.req[q];
    if (q === 'DESEO') { r.n++; r.dueAt = now + this._jitter(r.n); }
    else if (q === 'OCULTO') { r.n++; r.finAt = now; r.dueAt = now + r.hueco; }
  }
  _piden(now) { return WHO.filter((q) => this.req[q].pide && !this.sirve.has(q) && this.req[q].dueAt <= now); }
  _puedeUnirse(q, now) {
    return q === 'USUARIO' || !this.transfer || now - this.ultimoArranque >= C.SCAN_XFER_EVERY_MS || now + this.req[q].dur <= this._hasta();
  }
  _une(q, now) {
    this.sirve.set(q, now + this.req[q].dur);
    if (!fijo(q)) this.req[q].pide = false;
    if (q === 'PUENTE') this.ultimoPuente = now;
  }
  // Cuándo podría arrancar un escaneo pedido ahora (now = ya; -1 = nunca mientras siga así).
  _cuando(usuario, now) {
    if (!this.bt || this.sinSoporte) return -1;
    let t = now;
    if (this.duroHasta > t) t = this.duroHasta;
    if (this.suaveHasta > t) t = this.suaveHasta;
    if (!usuario && this.transfer && this.ultimoArranque > 0 && t - this.ultimoArranque < C.SCAN_XFER_EVERY_MS) t = this.ultimoArranque + C.SCAN_XFER_EVERY_MS;
    const cupo = C.SCAN_PER_30S + (usuario ? C.SCAN_USER_EXTRA : 0);
    const dentro = this.stamps.filter((s) => t - s < VENTANA);
    if (dentro.length >= cupo) t = Math.max(t, dentro[dentro.length - cupo] + VENTANA);
    return t;
  }
  _despertar(now) {
    let w = 0;
    const mira = (t) => { if (t > now && (w === 0 || t < w)) w = t; };
    if (this.enMarcha) for (const h of this.sirve.values()) mira(h);
    if (this.bt && !this.sinSoporte) {
      for (const q of WHO) {
        const r = this.req[q];
        if (!r.pide || this.sirve.has(q)) continue;
        if (r.dueAt > now) mira(r.dueAt);
        else if (this.enMarcha) mira(this.ultimoArranque + C.SCAN_XFER_EVERY_MS);
        else mira(this._cuando(q === 'USUARIO', now));
      }
    }
    return w;
  }
  _avanza(now) {
    const out = [];
    while (this.stamps.length && now - this.stamps[0] >= HORA) this.stamps.shift();
    // 1. plazos cumplidos dentro del escaneo en marcha
    if (this.enMarcha) for (const q of WHO) if (this.sirve.has(q) && this.sirve.get(q) <= now) { this.sirve.delete(q); this._fin(q, now); }
    // 2. un escaneo en marcha sirve a quien lo pide ahora: no se reinicia, se alarga
    if (this.enMarcha) {
      for (const q of this._piden(now)) if (this._puedeUnirse(q, now)) this._une(q, now);
      const h = this._hasta();
      if (h > this.anunciado) { this.anunciado = h; out.push({ t: 'extend', hasta: h }); }
    }
    // 3. ya no lo quiere nadie: se para
    if (this.enMarcha && this.sirve.size === 0) { this.enMarcha = false; this.backoff = 0; out.push({ t: 'stop' }); }
    // 4. parado y alguien pide: arrancar, si el cupo y las esperas lo dejan
    if (!this.enMarcha && this.bt && !this.sinSoporte) {
      const piden = this._piden(now);
      if (piden.length && this._cuando(piden[0] === 'USUARIO', now) === now) {
        this._apunta(now, piden[0]);
        this.filtrado = !(piden[0] === 'USUARIO' && this.req.USUARIO.sinFiltro);
        for (const q of piden) this._une(q, now);
        this.enMarcha = true; this.confirmado = false; this.anunciado = this._hasta();
        out.push({ t: 'start', filtrado: this.filtrado, durMs: this.anunciado - now });
      }
    }
    // 5. cuándo hay que volver a llamar a tick
    const w = this._despertar(now);
    if (w > 0) out.push({ t: 'wake', at: w });
    return out;
  }
}

// Las acciones como texto (así las guardan los vectores): start:filtrado:5000 · start:abierto:15000 · extend:18000 · stop · wake:6000
const texto = (a) => (a.t === 'start' ? 'start:' + (a.filtrado ? 'filtrado' : 'abierto') + ':' + a.durMs : a.t === 'extend' ? 'extend:' + a.hasta : a.t === 'wake' ? 'wake:' + a.at : 'stop');

module.exports = { ScanPlan, CONF, WHO, texto };
