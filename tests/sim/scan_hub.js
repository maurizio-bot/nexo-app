// M1c paso B: GEMELO para el simulador de plugins/nexo-ble/.../ScanHub.kt (el único escáner de todo el proceso: quién pide → ScanPlan
// decide). Lo usa native_mock.js en lugar de que cada parte arranque su escaneo, igual que el teléfono (ScanRunner). La explicación de
// cada regla está en ScanHub.kt; aquí va lo mismo. Prueba: scancupo.js (y ScanHubTest.kt en Kotlin).
'use strict';
const { ScanPlan, CONF } = require('./scan_plan.js');

const XFER_TTL_MS = 30000;
const APP = ['USUARIO', 'PRESENCIA', 'CALENDARIO', 'PUENTE'];

class ScanHub {
  constructor(azar) { this.plan = new ScanPlan(azar); this.esperas = 0; this.ultimaEspera = ''; this.porQuien = {}; this.xferOn = false; this.xferHasta = 0; this.despierta = 0; }

  who(s) {
    switch (String(s || '').toLowerCase()) {
      case 'usuario': return 'USUARIO';
      case 'presencia': return 'PRESENCIA';
      case 'puente': return 'PUENTE';
      case 'bandeja': case 'oculto': case 'sinapp': return 'BANDEJA';
      case 'rapida': return 'RAPIDA';
      default: return 'CALENDARIO';
    }
  }

  request(quien, durMs, now, sinFiltro, xfer) {
    const antes = [];
    if (xfer != null) antes.push(...this.transferencia(!!xfer, now));
    this._caduca(now, antes);
    const out = this._junta(antes, this._cuenta(this.plan.request(quien, durMs || 0, now, 0, !!sinFiltro), now));
    if (!this.plan.dentro(quien)) { this.esperas++; this.ultimaEspera = quien.toLowerCase() + ': ' + this.motivo(quien === 'USUARIO', now); }
    return out;
  }
  cancel(quien, now) { return this._cuenta(this.plan.cancel(quien, now), now); }
  started(now) { return this._cuenta(this.plan.started(now), now); }
  stopped(now) { return this._cuenta(this.plan.stopped(now), now); }
  failed(codigo, now) { return this._cuenta(this.plan.failed(codigo, now), now); }
  btOn(now) { return this._cuenta(this.plan.btOn(now), now); }
  btOff(now) { this.despierta = 0; return this.plan.btOff(now); }
  tick(now) { const antes = []; this._caduca(now, antes); return this._junta(antes, this._cuenta(this.plan.tick(now), now)); }
  transferencia(activa, now) {
    this.xferHasta = activa ? now + XFER_TTL_MS : 0;
    if (activa === this.xferOn) return [];
    this.xferOn = activa;
    return this._cuenta(this.plan.transferencia(activa, now), now);
  }
  foto(now) { return this.plan.foto(now); }
  dentro(quien) { return this.plan.dentro(quien); }
  waitMs(quien, now) {
    if (this.plan.dentro(quien)) return 0;
    const f = this.plan.foto(now);
    if (f.bloqueado && f.bloqueadoHasta < 0) return -1;
    return this.despierta > now ? this.despierta - now : 1;
  }
  motivo(usuario, now) {
    const f = this.plan.foto(now);
    if (f.bloqueado) return f.motivo;
    const tope = CONF.SCAN_PER_30S + (usuario ? CONF.SCAN_USER_EXTRA : 0);
    if (f.en30 >= tope) return 'cupo ' + f.en30 + '/30 s';
    if (f.transferencia && !usuario) return 'transferencia';
    return 'turno';
  }
  stats(now) {
    const f = this.plan.foto(now);
    return { en30: f.en30, max30: f.max30, porHora: f.porHora, negados: this.esperas, ultimoNo: this.ultimaEspera, porQuien: Object.assign({}, this.porQuien), bloqueo: f.motivo, piden: f.piden, xfer: f.transferencia };
  }

  _caduca(now, out) {
    if (this.xferOn && this.xferHasta > 0 && this.xferHasta <= now) { this.xferOn = false; this.xferHasta = 0; out.push(...this._cuenta(this.plan.transferencia(false, now), now)); }
  }
  _cuenta(a, now) {
    for (const x of a) if (x.t === 'start') { const q = this.plan.foto(now).ultimoQuien.toLowerCase(); this.porQuien[q] = (this.porQuien[q] || 0) + 1; }
    const w = a.filter((x) => x.t === 'wake').pop();
    this.despierta = w ? w.at : 0;
    return a;
  }
  _junta(antes, ultima) { return antes.filter((x) => x.t !== 'wake').concat(ultima); }
}

module.exports = { ScanHub, APP, XFER_TTL_MS };
