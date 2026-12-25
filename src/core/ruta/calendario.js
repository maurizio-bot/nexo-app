// Fase 1 del contrato de los caminos (docs/CONTRATO_CAMINOS_28-11.md §B.4 y §A.7.3): UN CALENDARIO POR MENSAJE y UN EJECUTOR A LA VEZ.
// PURO: sin red, sin temporizadores y sin reloj propio (`now` lo pasa quien llama; el azar se inyecta para poder probarlo). Quien lo usa
// pregunta `debidos(now)`, manda lo que toca, y le cuenta el resultado con `resultado()`; el calendario decide CUÁNDO va el siguiente
// intento y QUÉ toques tocan. En la fase 1 lo usan la SOMBRA y el banco de escenarios (tests/sim/mundo): no manda en la app todavía
// (contrato D.3: el mando llega cuando la sombra muestre que coincide). Las piezas mecánicas (esperas, topes, toques, cupo por contacto,
// juntar) tienen copia en Kotlin (RutaCalendario.kt) con los mismos vectores (tests/vectores/calendario.json).
// PORQUÉ (auditoría 28-11 §4): hoy reenvían 14 mecanismos distintos sin saber unos de otros; un texto a quien duerme salía ~70 veces.
import { tipoDe, REPUBLICAR_POR, reenviable } from './motivos.js';

export const CAL = Object.freeze({
  BASE_TEXTO_MS: 2000, BASE_ARCH_MS: 15000, TECHO_MS: 600000,   // espera tras FALLO: random(0, min(techo, base·2^n))
  TOPE_HORA: 3, LENTO_MS: 30 * 60000,                            // ≤ 3 intentos por mensaje y carril por hora; luego uno cada 30 min
  OCUPADO_MIN_MS: 2000, OCUPADO_MAX_MS: 10000,                   // OCUPADO no castiga: 2–10 s con azar
  TOQUES_MS: Object.freeze([0, 120000, 600000, 1800000, 7200000]), // GUARDADO: toque al entrar y a 2, 10, 30 min y 2 h (si sigue sin ✓✓)
  SIN_ACK_MIN_MS: 8000, SIN_ACK_MAX_MS: 60000,                   // él APP y sin ✓✓: max(3·p90, 8 s), tope 60 s
  PLAZO_TEXTO_MS: 15000,                                         // un envío de texto sin respuesta del camino en 15 s = SIN_AVANCE
  SIN_AVANCE_MS: 60000,                                          // un archivo: 60 s sin un byte confirmado = SIN_AVANCE (sin tope mientras avance)
  SOBRES_MIN: 6,                                                 // ≤ 6 sobres por minuto a un mismo contacto (textos juntados)
  MAX_CONTENT: 60000,                                            // un sobre juntado no pasa de 60 000 car.
  DORMIDO_TECHO_MS: 30 * 60000,                                  // él duerme (APP_CALLA): 1 min, 2, 4… y como mucho un intento cada 30 min
  TESTIGO_MS: 20000,                                             // el testigo dura 20 s y se renueva
  RESPALDO_MS: 10000,                                            // 14 E3: texto por camino local sin ✓✓ a los 10 s → buzón + toque
  RESPALDO_ARCH_N: 30,                                           // 14 E4a (cond. 6): un flujo de archivo vence a más tardar 30 × RESPALDO_MS tras su inicio
  RESPALDO_VENTANA_MS: 30000,                                    // 14 E4a (cond. 6): ventana del ritmo confirmado para estimar el final
});

// Espera con azar completo (B.4.4). r ∈ [0, 1).
export function espera(base, n, r) { return Math.floor((r || 0) * Math.min(CAL.TECHO_MS, base * Math.pow(2, Math.max(0, n || 0)))); }
export function esArchivo(tipo) { return /^ARCH_|^NOTA_VOZ$/.test(String(tipo || '')); }
// Intentos en ese carril en la última hora
export function intentosHora(intentos, carril, now) { return (intentos || []).filter(function(i) { return i.carril === carril && now - i.at < 3600000; }).length; }
// El plazo «sin ACK» de un texto con un p90 medido (ms) del carril con él
export function sinAckMs(p90) { return Math.min(CAL.SIN_ACK_MAX_MS, Math.max(CAL.SIN_ACK_MIN_MS, 3 * (p90 || 0))); }
// ¿Cuándo toca el siguiente intento tras un FALLO? n = fallos seguidos de ese mensaje en ese carril; usados = intentos en la última hora.
export function siguienteTrasFallo(tipo, n, usados, now, r) {
  if (usados >= CAL.TOPE_HORA) return { at: now + CAL.LENTO_MS, lento: true };
  return { at: now + espera(esArchivo(tipo) ? CAL.BASE_ARCH_MS : CAL.BASE_TEXTO_MS, n, r), lento: false };
}
// Cuándo toca el toque i-ésimo de un mensaje GUARDADO a las `guardadoAt` (Infinity = ya no hay más)
export function toqueAt(guardadoAt, i) { return i < CAL.TOQUES_MS.length ? guardadoAt + CAL.TOQUES_MS[i] : Infinity; }
// Sobres a ese contacto en el último minuto: ¿cabe otro?
export function cabeSobre(salidas, now) { return (salidas || []).filter(function(t) { return now - t < 60000; }).length < CAL.SOBRES_MIN; }
// Juntar (B.4.3): textos y acuses al mismo contacto y carril en un mismo tick, en sobres de ≤ MAX_CONTENT car. Entrada: [{msgId, nx,
// carril, tipo, chars}] en orden; salida: [[msgId…]…] (lo que no se junta va solo).
export function juntar(lista) {
  var out = [], abiertos = {};
  (lista || []).forEach(function(m) {
    if (m.tipo !== 'TEXTO' && m.tipo !== 'ACUSE') { out.push([m.msgId]); return; }
    var k = m.nx + '|' + m.carril, g = abiertos[k], c = m.chars || 0;
    if (g && g.chars + c <= CAL.MAX_CONTENT) { g.ids.push(m.msgId); g.chars += c; return; }
    g = abiertos[k] = { ids: [m.msgId], chars: c }; out.push(g.ids);
  });
  return out;
}

// 14 E3 (gemelo en RutaCalendario.kt, vectores respaldoApunta/respaldoReintentoAt): ¿se apunta el respaldo? (no ocultos, ni ofertas de
// llamada, ni lo ya entregado) y cuándo vuelve tras un buzón fallido.
// F-17 S2 (diagnóstico real: la red de seguridad del MISMO mensaje salió 6 veces en 25 s): antes era now + azar(0, 2 s·2^n), sin suelo
// ni tope → n = 1..5 cabían en segundos. Ahora, como los textos (siguienteTrasFallo): con `usados` ≥ TOPE_HORA salidas de ese mensaje
// en la última hora, modo lento (LENTO_MS); si no, un SUELO que se dobla (RESPALDO_MS, 2×, 4×… tope TECHO_MS) más el azar de siempre.
export function respaldoApunta(oculto, llamada, entregado) { return !oculto && !llamada && !entregado; }
export function respaldoReintentoAt(n, now, r, usados) {
  var s = siguienteTrasFallo('TEXTO', n, usados || 0, now, r);
  return s.lento ? s.at : s.at + Math.min(CAL.TECHO_MS, CAL.RESPALDO_MS * Math.pow(2, Math.max(1, n || 0) - 1));
}

// 14 E5b (gemelo en RutaCalendario.kt, vectores esperaNet/esperaBle): las esperas de la bandeja nativa (NetOutbox) hacia los relés y hacia
// Bluetooth, con los valores de siempre (sin TOPE_HORA ni TECHO) y azar SOLO hacia abajo: espera·(0,9+0,1·r), r ∈ [0,1), mínimo 1 s. Así
// nunca es más lenta que antes y dos teléfonos no reintentan a la vez.
export function esperaNetBase(tries, accepted) {
  if (accepted) return tries <= 1 ? 15 * 60000 : tries === 2 ? 3600000 : 6 * 3600000;
  return Math.min(300000, 20000 * Math.pow(2, Math.min(Math.max(tries - 1, 0), 4)));
}
export function esperaBleBase(tries) { return tries <= 1 ? 8000 : tries === 2 ? 16000 : tries === 3 ? 32000 : tries === 4 ? 60000 : tries === 5 ? 120000 : 300000; }
function conAzarAbajo(base, r) { return Math.max(1000, Math.round(base * (0.9 + 0.1 * (r || 0)))); }
export function esperaNet(tries, accepted, r) { return conAzarAbajo(esperaNetBase(tries, !!accepted), r); }
export function esperaBle(tries, r) { return conAzarAbajo(esperaBleBase(tries), r); }
// 14 E7a (gemelo en RutaCalendario.kt, vectores esperaOutbox/esperaGrande): las dos esperas del JS que aún tenían reloj propio, con los
// valores de siempre y el mismo azar solo hacia abajo. esperaOutbox: volver a pasar la bandeja al nativo tras n fallos seguidos
// (ble_outbox.js; 2 s, 4 s… tope 1 min). esperaGrande: retroceso del archivo grande en el escalón e = intentos muertos − BIGSEND_MAX_TRIES
// (vault_big.js; 1 → 5 → 30 min, tope 30); e < 0 = sin espera.
export function esperaOutboxBase(n) { return Math.min(60000, 1000 * Math.pow(2, Math.max(1, n || 0))); }
export function esperaOutbox(n, r) { return conAzarAbajo(esperaOutboxBase(n), r); }
export function esperaGrandeBase(e) { return e < 0 ? 0 : e === 0 ? 60000 : e === 1 ? 300000 : 1800000; }
export function esperaGrande(e, r) { return e < 0 ? 0 : conAzarAbajo(esperaGrandeBase(e), r); }
// 14 E7b (gemelo en RutaCalendario.kt, vectores esperaKx/esperaE1/esperaReenvio): los tres relojes propios que le quedaban a
// _resendPendingMessages, con sus valores de siempre y el azar común solo hacia abajo. esperaKx: pedido de clave sin respuesta tras n
// esperas previas (ble_keys.js _kxWaitBump; 5 s, 10 s… tope 5 min). esperaE1: volver a pedir el paquete del protocolo 2 tras n pedidos
// (ble_messages.js _e1Repide; 2 → 5 → 30 min, tope 30). esperaReenvio: vuelta n ≥ 1 sin confirmar nada (15 s, 30, 60, tope 2 min).
export function esperaKxBase(n) { return Math.min(300000, 5000 * Math.pow(2, Math.min(Math.max(n || 0, 0), 20))); }
export function esperaKx(n, r) { return conAzarAbajo(esperaKxBase(n), r); }
export function esperaE1Base(n) { return !(n > 0) ? 120000 : n === 1 ? 300000 : 1800000; }
export function esperaE1(n, r) { return conAzarAbajo(esperaE1Base(n), r); }
export function esperaReenvioBase(n) { return Math.min(120000, 15000 * Math.pow(2, Math.min(Math.max((n || 0) - 1, 0), 20))); }
export function esperaReenvio(n, r) { return conAzarAbajo(esperaReenvioBase(n), r); }

// ---------- Testigo: un ejecutor a la vez (A.7.3) ----------
export function Testigo() { this.ejecutor = 'app'; this.hasta = 0; this.epoca = 0; }
// La app lo toma al verse o al arrancar; el nativo, cuando la app se lo pasa al ocultarse o cuando vence sin renovarse.
Testigo.prototype.tomar = function(quien, now, forzar) {
  if (quien === this.ejecutor) { this.hasta = now + CAL.TESTIGO_MS; return true; }
  if (!forzar && now < this.hasta) return false;
  this.ejecutor = quien; this.hasta = now + CAL.TESTIGO_MS; this.epoca++; return true;
};
Testigo.prototype.pasar = function(a, now) { this.ejecutor = a; this.hasta = now + CAL.TESTIGO_MS; this.epoca++; };
Testigo.prototype.puede = function(quien, now) { return quien === this.ejecutor && now < this.hasta; };

// ---------- El calendario ----------
export function Calendario(opts) {
  opts = opts || {};
  this.rnd = typeof opts.rnd === 'function' ? opts.rnd : Math.random;
  this.quien = opts.quien || 'app';
  this.m = new Map();     // msgId → registro (B.4.2)
  this.diario = [];       // solo añadir: lo que pasó (A.7.3), para unirlo en el otro ejecutor
  this.vistos = {};       // claves del diario ya aplicadas (unir es idempotente)
  this.salidas = {};      // nx → [at de sobres] (cupo por contacto)
  this.resp = new Map();  // 14 E3: msgId → { msgId, nx, seq, respaldoAt, n } (respaldo por el buzón pendiente)
  this.respFuera = new Map(); // los que salieron y esperan su resultado (para el reintento si el buzón falla)
  this.respHecho = new Map(); // F-17 S2: msgId → hora en que su respaldo salió BIEN por el buzón (memoria corta, ≤ RESP_HECHO_MAX)
}
Calendario.prototype._d = function(e) { e.por = e.por || this.quien; var k = e.msgId + '|' + e.ev + '|' + e.at + '|' + (e.carril || ''); if (this.vistos[k]) return; this.vistos[k] = 1; this.diario.push(e); };

Calendario.prototype.crear = function(o, now) {
  if (this.m.has(o.msgId)) return this.m.get(o.msgId);
  var r = { msgId: o.msgId, nx: o.nx, grupoId: o.grupoId || null, tipo: o.tipo || 'TEXTO', chars: o.chars || 0, creadoAt: now, estado: 'CREADO',
    motivo: '', intentos: [], guardadoEn: [], fallos: {}, fuera: {}, proximoAt: now, plazoAt: Infinity, guardadoAt: 0, toqueI: 0, toqueAt: Infinity,
    mismoEvento: false, reenvioApp: false, entregadoAt: 0, cambios: [], sobres: 0, lento: false, bytesOk: 0, avanceAt: 0 };
  this.m.set(o.msgId, r);
  this._d({ msgId: r.msgId, ev: 'crear', at: now, nx: r.nx, tipo: r.tipo, chars: r.chars });
  return r;
};
Calendario.prototype.get = function(id) { return this.m.get(id) || null; };
// Lo que toca mandar ya (en orden de creación)
Calendario.prototype.debidos = function(now) {
  var out = [];
  this.m.forEach(function(r) { if ((r.estado === 'CREADO' || r.estado === 'PAUSADO') && r.proximoAt <= now) out.push(r); });
  return out;
};
// Sale un sobre de este mensaje por `carril` (rele: url si es internet). Devuelve false si no cabe en el cupo por contacto.
Calendario.prototype.salir = function(id, carril, now, rele) {
  var r = this.m.get(id); if (!r || !reenviable(r)) return false;
  var s = this.salidas[r.nx] || (this.salidas[r.nx] = []);
  if (!cabeSobre(s, now)) { r.estado = 'PAUSADO'; r.motivo = 'CUPO'; r.proximoAt = s[s.length - CAL.SOBRES_MIN] + 60000; return false; }
  s.push(now); while (s.length > 40) s.shift();
  var ult = r.intentos.length ? r.intentos[r.intentos.length - 1].carril : '';
  if (ult && ult !== carril) r.cambios.push({ de: ult, a: carril, at: now });
  r.intentos.push({ carril: carril, at: now, rele: rele || '' }); r.sobres++;
  r.estado = 'EN_CAMINO'; r.motivo = ''; r.proximoAt = Infinity;
  // un archivo: plazo POR AVANCE (A.5.2): sin tope de duración mientras avance; 60 s sin un byte confirmado = SIN_AVANCE
  if (esArchivo(r.tipo)) { r.avanceAt = now; r.plazoAt = now + CAL.SIN_AVANCE_MS; } else r.plazoAt = now + CAL.PLAZO_TEXTO_MS;
  this._d({ msgId: id, ev: 'salir', at: now, carril: carril, rele: rele || '', mismo: r.mismoEvento, desde: r.bytesOk });
  return true;
};
// Juntar varios en UN sobre: cuenta como un solo sobre del cupo por contacto
Calendario.prototype.salirJuntos = function(ids, carril, now, rele) {
  var self = this, prim = ids[0]; if (!self.salir(prim, carril, now, rele)) return false;
  ids.slice(1).forEach(function(id) {
    var r = self.m.get(id); if (!r || !reenviable(r)) return;
    r.intentos.push({ carril: carril, at: now, rele: rele || '', junto: prim }); r.estado = 'EN_CAMINO'; r.motivo = ''; r.proximoAt = Infinity; r.plazoAt = now + CAL.PLAZO_TEXTO_MS;
    self._d({ msgId: id, ev: 'salir', at: now, carril: carril, rele: rele || '', junto: prim });
  });
  return true;
};
// El resultado de un envío. res: { aceptado: true, donde: { tipo: 'rele'|'puente'|'transporte', url?, via? } } | { error: ErrorCamino }
Calendario.prototype.resultado = function(id, carril, res, now) {
  var r = this.m.get(id); if (!r || !reenviable(r)) return null;
  r.plazoAt = Infinity;
  if (res && res.aceptado) {
    if (r.estado !== 'GUARDADO') { r.guardadoAt = now; r.toqueI = 0; r.toqueAt = toqueAt(now, 0); }
    r.estado = 'GUARDADO'; r.motivo = ''; r.proximoAt = Infinity; r.mismoEvento = false; r.fallos[carril] = 0; r.dormidoN = 0;
    if (res.donde) r.guardadoEn.push(Object.assign({ at: now }, res.donde));
    this._d({ msgId: id, ev: 'guardado', at: now, carril: carril, donde: res.donde || null });
    return 'GUARDADO';
  }
  var e = (res && res.error) || { tipo: 'FALLO', causa: 'DESCONOCIDO' }, t = e.tipo || tipoDe(e.causa), hecho;
  if (t === 'OCUPADO') { r.estado = 'CREADO'; r.proximoAt = now + CAL.OCUPADO_MIN_MS + Math.floor(this.rnd() * (CAL.OCUPADO_MAX_MS - CAL.OCUPADO_MIN_MS)); hecho = 'reintento'; }
  else if (t === 'LIMITADO') { r.estado = 'PAUSADO'; r.motivo = 'LIMITADO'; r.proximoAt = now + (e.esperaMs || 20000); r.mismoEvento = true; hecho = 'pausa'; }
  else if (t === 'SIN_CAMINO') { r.estado = 'PAUSADO'; r.motivo = 'SIN_CAMINO'; r.proximoAt = Infinity; hecho = 'pausa'; }
  else if (t === 'NO_REINTENTAR') { r.fuera[carril] = true; r.estado = 'CREADO'; r.proximoAt = now; hecho = 'fuera'; }
  else if (t === 'CANCELADO') { r.borrado = true; r.estado = 'CREADO'; r.proximoAt = Infinity; hecho = 'fin'; }
  // 29-11 (contrato F7/A.6.2 «toque y esperar»; revisión G3: reenviaba cada 60 s SIN tope a quien duerme = el zombi): espera creciente
  // 1 min, 2, 4… con tope de 30 min; se olvida en cuanto algo se acepta.
  else if (t === 'DORMIDO') { r.dormidoN = (r.dormidoN || 0) + 1; r.estado = 'CREADO'; r.proximoAt = now + Math.min(CAL.SIN_ACK_MAX_MS * Math.pow(2, Math.min(r.dormidoN - 1, 20)), CAL.DORMIDO_TECHO_MS); hecho = 'toque'; }
  else {
    var n = r.fallos[carril] = (r.fallos[carril] || 0) + 1, s = siguienteTrasFallo(r.tipo, n - 1, intentosHora(r.intentos, carril, now), now, this.rnd());
    r.estado = 'CREADO'; r.proximoAt = s.at; r.lento = s.lento; r.mismoEvento = true; hecho = s.lento ? 'lento' : 'reintento';
  }
  this._d({ msgId: id, ev: 'rechazo', at: now, carril: carril, causa: e.causa || '', hecho: hecho, prox: r.proximoAt });
  return hecho;
};
// Avance de un archivo: bytes confirmados por el otro lado (o por el relé). Solo un byte NUEVO alarga el plazo.
Calendario.prototype.avance = function(id, bytesOk, now) {
  var r = this.m.get(id); if (!r || r.estado !== 'EN_CAMINO' || !(bytesOk > r.bytesOk)) return false;
  r.bytesOk = bytesOk; r.avanceAt = now; r.plazoAt = now + CAL.SIN_AVANCE_MS; r.fallos[r.intentos.length ? r.intentos[r.intentos.length - 1].carril : ''] = 0;
  return true;
};
// Desde dónde reanudar (A.5.2 `desde`): lo ya confirmado; nunca desde cero si algo se confirmó
Calendario.prototype.desde = function(id) { var r = this.m.get(id); return r ? r.bytesOk : 0; };
// Envíos sin respuesta pasado su plazo → FALLO(SIN_AVANCE) (texto: 15 s sin respuesta; archivo: 60 s sin un byte nuevo)
Calendario.prototype.vencer = function(now) {
  var self = this, out = [];
  this.m.forEach(function(r) { if (r.estado === 'EN_CAMINO' && r.plazoAt <= now) { var c = r.intentos.length ? r.intentos[r.intentos.length - 1].carril : ''; self.resultado(r.msgId, c, { error: { tipo: 'FALLO', causa: 'SIN_AVANCE' } }, now); out.push(r.msgId); } });
  return out;
};
// Avisos de fuera (B.4.3): 'camino_listo' | 'contacto_visto' sacan de la pausa SIN_CAMINO y del modo lento; 'contacto_app' devuelve lo
// GUARDADO hace más de `sinAck` ms sin ✓✓ para UN envío (una sola vez por mensaje).
Calendario.prototype.avisar = function(ev, nx, now, sinAck) {
  var out = [];
  this.m.forEach(function(r) {
    if (r.nx !== nx || !reenviable(r)) return;
    if ((ev === 'camino_listo' || ev === 'contacto_visto') && ((r.estado === 'PAUSADO' && r.motivo === 'SIN_CAMINO') || (r.estado === 'CREADO' && r.lento))) {
      r.estado = 'CREADO'; r.motivo = ''; r.lento = false; r.proximoAt = now; out.push(r.msgId);
    } else if (ev === 'contacto_app' && r.estado === 'GUARDADO' && !r.reenvioApp && now - r.guardadoAt >= (sinAck || CAL.SIN_ACK_MIN_MS)) {
      r.reenvioApp = true; r.estado = 'CREADO'; r.proximoAt = now; out.push(r.msgId);
    }
  });
  return out;
};
// Lo GUARDADO que hay que republicar (el MISMO evento) por RELE_PERDIO / LISTA_NUEVA / CADUCA
Calendario.prototype.republicar = function(id, causa, now) {
  var r = this.m.get(id); if (!r || r.estado !== 'GUARDADO' || REPUBLICAR_POR.indexOf(causa) < 0) return false;
  r.estado = 'CREADO'; r.proximoAt = now; r.mismoEvento = true; r.cambios.push({ de: 'GUARDADO', a: 'republicar', causa: causa, at: now });
  this._d({ msgId: id, ev: 'republicar', at: now, causa: causa });
  return true;
};
// Toques que tocan ya (lo GUARDADO sin ✓✓); avanza cada uno al siguiente
Calendario.prototype.toques = function(now) {
  var out = [], self = this;
  this.m.forEach(function(r) {
    if (r.estado !== 'GUARDADO' || r.toqueAt > now) return;
    out.push({ msgId: r.msgId, nx: r.nx, i: r.toqueI });
    while (r.toqueAt <= now) { r.toqueI++; r.toqueAt = toqueAt(r.guardadoAt, r.toqueI); }
    self._d({ msgId: r.msgId, ev: 'toque', at: now, i: r.toqueI }); // el otro ejecutor no repite el mismo toque al unir el diario
  });
  return out;
};
Calendario.prototype.acuse = function(id, now, leido) {
  this.resp.delete(id); this.respFuera.delete(id); this.respHecho.delete(id);
  var r = this.m.get(id); if (!r) return false;
  if (r.estado !== 'LEIDO') { r.estado = leido ? 'LEIDO' : 'ENTREGADO'; r.entregadoAt = r.entregadoAt || now; r.proximoAt = Infinity; r.toqueAt = Infinity; r.plazoAt = Infinity; }
  this._d({ msgId: id, ev: leido ? 'leido' : 'acuse', at: now });
  return true;
};
// El único temporizador: lo más cercano de todo (proximoAt, plazo o toque)
Calendario.prototype.proximo = function() {
  var t = Infinity;
  this.m.forEach(function(r) { if (!reenviable(r)) return; t = Math.min(t, r.estado === 'GUARDADO' ? r.toqueAt : r.estado === 'EN_CAMINO' ? r.plazoAt : r.proximoAt); });
  this.resp.forEach(function(x) { t = Math.min(t, x.respaldoAt); });
  return t;
};
// Unir el diario del otro ejecutor (idempotente): lo que el nativo hizo con la app oculta (o al revés) ANTES de mandar nada
Calendario.prototype.unir = function(diario) {
  var self = this, n = 0;
  (diario || []).forEach(function(e) {
    var k = e.msgId + '|' + e.ev + '|' + e.at + '|' + (e.carril || ''); if (self.vistos[k]) return;
    self.vistos[k] = 1; self.diario.push(e); n++;
    // 14 E3: el respaldo que ya hizo el otro ejecutor (o un ✓✓) no se repite aquí
    if (e.ev === 'respaldo' || e.ev === 'acuse' || e.ev === 'leido') { self.resp.delete(e.msgId); if (e.ev !== 'respaldo') { self.respFuera.delete(e.msgId); self.respHecho.delete(e.msgId); } }
    var r = self.m.get(e.msgId);
    if (e.ev === 'crear' && !r) { r = self.crear({ msgId: e.msgId, nx: e.nx, tipo: e.tipo, chars: e.chars }, e.at); return; }
    if (!r) return;
    if (e.ev === 'salir') { r.intentos.push({ carril: e.carril, at: e.at, rele: e.rele || '', por: e.por }); r.sobres++; if (r.estado !== 'GUARDADO' && reenviable(r)) { r.estado = 'EN_CAMINO'; r.proximoAt = Infinity; r.plazoAt = e.at + CAL.PLAZO_TEXTO_MS; } }
    else if (e.ev === 'guardado' && reenviable(r)) { if (r.estado !== 'GUARDADO') { r.guardadoAt = e.at; r.toqueI = 0; r.toqueAt = toqueAt(e.at, 0); } r.estado = 'GUARDADO'; r.proximoAt = Infinity; r.plazoAt = Infinity; if (e.donde) r.guardadoEn.push(Object.assign({ at: e.at }, e.donde)); }
    else if (e.ev === 'rechazo' && r.estado === 'EN_CAMINO') { r.estado = e.hecho === 'pausa' ? 'PAUSADO' : 'CREADO'; r.proximoAt = typeof e.prox === 'number' ? e.prox : e.at; r.plazoAt = Infinity; }
    else if (e.ev === 'toque' && r.estado === 'GUARDADO' && e.i > r.toqueI) { r.toqueI = e.i; r.toqueAt = toqueAt(r.guardadoAt, e.i); }
    else if (e.ev === 'acuse' || e.ev === 'leido') { r.estado = e.ev === 'leido' ? 'LEIDO' : (r.estado === 'LEIDO' ? 'LEIDO' : 'ENTREGADO'); r.proximoAt = Infinity; r.toqueAt = Infinity; r.plazoAt = Infinity; }
  });
  return n;
};
// ---------- 14 E3: la red de seguridad de entrega como PASO del calendario ----------
// Antes (build 2836–3211) era un setTimeout de 10 s POR MENSAJE en ble_send.js: moría con la app, no veía el cupo por contacto ni
// quedaba en el diario. Ahora: un texto que salió por un camino local se apunta aquí; a los RESPALDO_MS sin ✓✓ sale UNA vez por el
// buzón (+ toque). Lo guardable es SOLO id/contacto/seq/hora (cond. 1 de bc2ec8c: el sobre se vuelve a sellar desde la cola persistente).
Calendario.prototype.respaldo = function(o, now) {
  if (!o || !o.msgId || !o.nx) return false;
  var r = this.m.get(o.msgId);                                                      // ocultos y ofertas de llamada: no se despierta al otro así
  if (!respaldoApunta(!!o.oculto, !!o.llamada, !!(r && (r.estado === 'ENTREGADO' || r.estado === 'LEIDO')))) return false;
  if (this.resp.has(o.msgId) || this.respFuera.has(o.msgId)) return false;
  var x = { msgId: o.msgId, nx: o.nx, seq: o.seq, respaldoAt: now + CAL.RESPALDO_MS, n: 0 };
  // 14 E4a: un ARCHIVO por un flujo Bluetooth: plazo max(sinAckMs(p90) —con su tope de 60 s—, RESPALDO_MS) que corre con cada ACK que avanza
  if (o.tipo === 'ARCHIVO') {
    x.tipo = 'ARCHIVO'; x.espera = Math.max(sinAckMs(o.p90), CAL.RESPALDO_MS); x.iniAt = now; x.respaldoAt = now + x.espera;
    x.total = o.total || 0; x.conf = o.conf || 0; x.hist = [{ at: now, conf: x.conf }];
  } else {
    // F-17 S2: su copia ya salió BIEN por el buzón hace poco y un reenvío vuelve a pedirla: no sale otra de inmediato (el buzón ya la
    // tiene); se apunta para LENTO_MS después de aquella (si sigue sin ✓✓ vuelve a salir: el camino no se cierra, se espacia)
    var h = this.respHecho.get(o.msgId);
    if (typeof h === 'number' && now - h < CAL.LENTO_MS && now >= h) x.respaldoAt = Math.max(x.respaldoAt, h + CAL.LENTO_MS);
    else if (h !== undefined) this.respHecho.delete(o.msgId);
  }
  this.resp.set(o.msgId, x);
  return true;
};
var RESP_HECHO_MAX = 300, RESP_SAL_MAX = 8;
Calendario.prototype._respHecho = function(id, now) {
  this.respHecho.delete(id); this.respHecho.set(id, now);
  while (this.respHecho.size > RESP_HECHO_MAX) this.respHecho.delete(this.respHecho.keys().next().value);
};
// 14 E4a (cond. 6 del validador 91782cf): el ACK de un flujo de archivo corre el plazo SOLO si mueve lo confirmado, y nunca para siempre:
// si en la ventana de RESPALDO_VENTANA_MS el ritmo confirmado da un final estimado peor que el del otro camino (`altMs`, lo que tardaría
// por él; Infinity = no se sabe) no se aplaza, y nunca más allá de RESPALDO_ARCH_N × RESPALDO_MS desde el inicio. Todo confirmado = listo.
Calendario.prototype.respaldoAvance = function(id, conf, total, now, altMs) {
  var x = this.resp.get(id);
  if (!x || x.tipo !== 'ARCHIVO' || typeof conf !== 'number') return false;
  if (total > 0) x.total = total;
  if (x.total > 0 && conf >= x.total) { this.resp.delete(id); return true; }
  if (conf <= x.conf) return false;
  x.conf = conf; x.hist.push({ at: now, conf: conf });
  while (x.hist.length > 2 && now - x.hist[1].at >= CAL.RESPALDO_VENTANA_MS) x.hist.shift();
  var h0 = x.hist[0], dt = now - h0.at;
  if (dt >= CAL.RESPALDO_VENTANA_MS && x.total > 0) {
    var ritmo = (conf - h0.conf) / dt, falta = ritmo > 0 ? (x.total - conf) / ritmo : Infinity;
    if (falta > (typeof altMs === 'number' ? altMs : Infinity)) return false; // a cuentagotas: el otro camino llega antes
  }
  var at = Math.min(now + x.espera, x.iniAt + CAL.RESPALDO_ARCH_N * CAL.RESPALDO_MS);
  // CAMBIOS (A) 48fafd5: tras un intento sin otro camino (n > 0) manda su reintento creciente: un ACK no lo adelanta (pasado el tope,
  // antes refijaba respaldoAt al pasado con cada ACK → un disparo cada 5 s y el cupo del contacto lleno)
  if (x.n > 0) { if (at > x.respaldoAt) x.respaldoAt = at; return true; }
  x.respaldoAt = at;
  return true;
};
// F-17b: lo que esperaba sin haberse publicado (nr: sin internet o sin buzón de ese contacto) toca ya si puede(nx): su espera, de hasta
// 10–20 min, era por algo que ya no pasa. Lo que publicó y falló (n) conserva la suya; el cupo por contacto y el tope por hora, igual.
Calendario.prototype.respaldoAdelanta = function(puede, now) {
  var ya = {}, k = 0;
  this.resp.forEach(function(x) {
    if (x.tipo || !(x.nr > 0) || x.n > 0 || x.respaldoAt <= now || (x.sal || []).filter(function(t) { return now - t < 3600000; }).length >= CAL.TOPE_HORA) return;
    if (!(x.nx in ya)) ya[x.nx] = !!puede(x.nx);
    if (ya[x.nx]) { x.respaldoAt = now; k++; }
  });
  return k;
};
// Los vencidos, UNA vez cada uno, en orden, respetando el cupo por contacto (cond. 2: tras un arranque con muchos vencidos, el resto va
// en el minuto siguiente); cada salida va al diario (el otro ejecutor no la repite al unir)
Calendario.prototype.respaldos = function(now) {
  var out = [], self = this;
  // CAMBIOS (2) a2cf74b: lo que salió y no contestó en PLAZO_TEXTO_MS cuenta como fallo (al momento en que venció): vuelve al reintento
  Array.from(this.respFuera.values()).forEach(function(x) { if (now - (x.fueraAt || 0) >= CAL.PLAZO_TEXTO_MS) self.respaldoResultado(x.msgId, false, (x.fueraAt || 0) + CAL.PLAZO_TEXTO_MS); });
  this.resp.forEach(function(x) {
    if (x.respaldoAt > now) return;
    var s = self.salidas[x.nx] || (self.salidas[x.nx] = []);
    if (!cabeSobre(s, now)) return;
    s.push(now); while (s.length > 50) s.shift();
    self.resp.delete(x.msgId); x.fueraAt = now; self.respFuera.set(x.msgId, x);
    (x.sal || (x.sal = [])).push(now); while (x.sal.length > RESP_SAL_MAX) x.sal.shift(); // F-17 S2: sus salidas, para el tope por hora
    self._d({ msgId: x.msgId, ev: 'respaldo', at: now, nx: x.nx });
    out.push(x.tipo ? { msgId: x.msgId, nx: x.nx, seq: x.seq, tipo: x.tipo } : { msgId: x.msgId, nx: x.nx, seq: x.seq });
  });
  return out;
};
// Resultado del buzón (cond. 3): bien → listo; mal → vuelve al reintento normal (espera creciente de texto) y queda en el diario
// `sinSobre` (CAMBIOS (C) 843c17b): bien SIN sobre por el buzón (ya entregado, o el archivo siguió por el Wi-Fi local/internet en
// vivo): devuelve también su hueco del cupo del contacto (antes ocupaba 1 de los SOBRES_MIN de los textos de E3 sin haber salido nada)
Calendario.prototype.respaldoResultado = function(id, ok, now, sinSobre, sinRed) {
  var x = this.respFuera.get(id);
  if (!x) { // bien, pero tarde (ya contado como fallo)
    if (ok && this.resp.has(id) && this.resp.get(id).n > 0) { if (!this.resp.get(id).tipo && !sinSobre) this._respHecho(id, now); this.resp.delete(id); }
    return false;
  }
  this.respFuera.delete(id);
  // menor de 4eb2f59: lo que no se publicó (sin internet o sin token) devuelve su hueco del cupo del contacto: el cupo cuenta salidas
  if (!ok || sinSobre) { var s = this.salidas[x.nx], i = s ? s.lastIndexOf(x.fueraAt) : -1; if (i >= 0) s.splice(i, 1); }
  if (ok) { if (!x.tipo && !sinSobre) this._respHecho(id, now); return true; }
  // F-17 S2 (revisión 2): `sinRed` = no se publicó nada: true = sin internet de verdad; 'token' = hay internet pero el contacto no tiene
  // buzón (puede ser PERMANENTE). Esos intentos de un texto no son fallos del buzón: van en su propia cuenta (nr), que hace crecer la
  // espera como siempre pero no infla n; el primer fallo REAL (publicó y falló) borra nr y empieza por el suelo corto (n = 1).
  var noPub = !!sinRed && !x.tipo;
  if (noPub) x.nr = (x.nr || 0) + 1; else { x.n++; if (x.nr) delete x.nr; }
  if (sinRed && x.sal && x.sal.length) x.sal.pop(); // F-17 S2: sin internet o sin token no se publicó nada: no gasta el tope por hora
  // F-17 S2: el texto, con suelo y tope por hora (sus salidas de la última hora). El flujo de ARCHIVO sigue como estaba (aquí «fallo» es
  // «aún no hay otro camino»: se vuelve a mirar pronto para cambiar de camino en cuanto lo haya; no publica nada)
  x.respaldoAt = x.tipo ? now + Math.max(1, espera(CAL.BASE_TEXTO_MS, x.n, this.rnd()))
    : respaldoReintentoAt(x.n + (x.nr || 0), now, this.rnd(), (x.sal || []).filter(function(t) { return now - t < 3600000; }).length);
  // F-17 S2 (revisión): sin INTERNET no se publicó nada y el intento es barato: su espera no pasa de SIN_ACK_MAX_MS (60 s, azar incluido);
  // si no, tras muchos intentos sin internet el suelo llegaba a TECHO_MS y al volver la red la copia tardaba 10–20 min. El modo lento del
  // tope por hora de lo ya publicado no se acorta. Revisión 2: el tope de 60 s es solo de «sin internet» (true); «sin token» ('token')
  // sigue con la espera creciente hasta TECHO_MS (si no, un contacto sin buzón daba un intento y un guardado por minuto y mensaje, sin fin).
  if (sinRed === true && !x.tipo && (x.sal || []).filter(function(t) { return now - t < 3600000; }).length < CAL.TOPE_HORA) x.respaldoAt = Math.min(x.respaldoAt, now + CAL.SIN_ACK_MAX_MS);
  this.resp.set(id, x);
  this._d({ msgId: id, ev: 'respaldo_fallo', at: now, n: x.n });
  return true;
};
Calendario.prototype.respaldosGuardables = function() {
  // CAMBIOS (2) a2cf74b: también lo que estaba saliendo (al cargar vuelve a salir: su hora ya pasó)
  // 14 E4a: el de un flujo de archivo no (el flujo vive en memoria; tras reiniciar lo lleva la reanudación de siempre)
  // F-17 S2: con fallos o salidas previas se guarda también su cuenta (n y las horas de salida: solo números, nunca el sobre), para que
  // un reinicio a media racha no vuelva a empezar la ráfaga
  var out = [], g = function(x, at) {
    var o = { msgId: x.msgId, nx: x.nx, seq: x.seq, respaldoAt: at };
    if (x.n > 0) o.n = x.n;
    if (x.nr > 0) o.nr = x.nr;
    if (x.sal && x.sal.length) o.sal = x.sal.slice();
    out.push(o);
  };
  this.resp.forEach(function(x) { if (!x.tipo) g(x, x.respaldoAt); });
  this.respFuera.forEach(function(x) { if (!x.tipo) g(x, x.fueraAt || x.respaldoAt); });
  return out;
};
Calendario.prototype.respaldosCargar = function(lista) {
  var self = this, n = 0;
  (Array.isArray(lista) ? lista : []).forEach(function(x) {
    if (!x || typeof x.msgId !== 'string' || !x.msgId || typeof x.nx !== 'string' || typeof x.respaldoAt !== 'number' || self.resp.has(x.msgId)) return;
    var y = { msgId: x.msgId, nx: x.nx, seq: x.seq, respaldoAt: x.respaldoAt, n: typeof x.n === 'number' && x.n > 0 ? Math.min(60, Math.floor(x.n)) : 0 };
    if (typeof x.nr === 'number' && x.nr > 0) y.nr = Math.min(60, Math.floor(x.nr));
    if (Array.isArray(x.sal)) { y.sal = x.sal.filter(function(t) { return typeof t === 'number' && isFinite(t); }).slice(-RESP_SAL_MAX); if (!y.sal.length) delete y.sal; }
    self.resp.set(x.msgId, y); n++;
  });
  return n;
};

// Para ruta_plan.json (A.7.2): lo que sigue pendiente
Calendario.prototype.pendientes = function() {
  var out = [];
  this.m.forEach(function(r) { if (reenviable(r)) out.push({ msgId: r.msgId, nx: r.nx, tipo: r.tipo, estado: r.estado, proximoAt: r.proximoAt === Infinity ? null : r.proximoAt, intentos: r.intentos.length, guardadoEn: r.guardadoEn }); });
  return out;
};
