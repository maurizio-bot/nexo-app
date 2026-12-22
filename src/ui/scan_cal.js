// Escalón 3 (docs/DECISIONES_30-11.md §3, dueño 30-11): calendario de escaneo Bluetooth POR CONTACTO. Módulo puro (sin radio ni
// tiempo propio): ble_connections.js le pregunta cuándo toca la siguiente vuelta y lleva UN solo temporizador.
// Mientras dure la falla de un contacto: cada 30 s los primeros 5 min; luego separaciones de 1, 2, 3… hasta 10 min; luego, mientras
// siga habiendo algo suyo sin ✓✓, UNA vuelta cada 5 min sin tope (quien lo para es ble_connections: entregado o enlace listo).
// PORQUÉ: el Bluetooth es el camino de respaldo y el de cercanía; recibir no necesita escanear (anuncio + servidor GATT). Antes
// la «re-búsqueda + presencia» escaneaba cada 15 s aunque no hubiera a quién buscar (S23 30-11: 83 escaneos en ~1 h con la lista
// vacía). ESPERAS ETERNAS (dueño 04-12, diag. 14:21): el calendario PARABA a la hora («parar no pierde nada, está en el relé»), pero
// el S23 estuvo sin internet todo el día: lo del relé no le llegaba y 3 archivos esperaron 3 h hasta que se abrió la app. Lo que
// está en el relé solo le sirve a quien tiene internet: mientras no haya ✓✓ se sigue buscando, a paso lento (una vuelta filtrada de
// ~6 s cada 5 min). Una llamada sin enlace (why 'llamada', sin pendientes que la paren) sí termina con las 20 vueltas.
// DECISIÓN DEL DUEÑO 06-12: la búsqueda calmada PARA a los 30 min (en vez de seguir cada 5 min sin fin): cada 30 s los primeros 5 min,
// luego +1, +2 … +6 min (la última vuelta a los 25,5 min) y se acaba, para todos los motivos. Vuelve a empezar con una ocasión nueva:
// abrir la app o su chat, enviar, un cambio de red, el Bluetooth encendido otra vez (ble_connections: _calStart/_calRestartPending).

export const SCAN_CAL_FAST_MS = 30000;          // cada 30 s…
export const SCAN_CAL_FAST_FOR_MS = 300000;     // …los primeros 5 min
export const SCAN_CAL_NET_RESTART_MS = 300000;  // un cambio de red reinicia como mucho una vez cada 5 min
export const SCAN_CAL_TAIL_MS = 300000;         // sin internet (F-BTSINRED, dueño 21-12): pasadas las vueltas rápidas, una cada 5 min sin parada
// F-BTSINRED-a (dueño 21-12): SIN INTERNET el Bluetooth es el único camino: se busca a los contactos aunque no haya nada pendiente.
// UNA entrada común (no una por contacto: con N contactos desfasados se multiplicarían los escaneos), why 'sin_red':
// cada 30 s los primeros 5 min (10 vueltas) y luego una cada 5 min, sin parada. La quita ble_connections al volver internet.
export const SCAN_CAL_NONET = '*sinred';
export const SCAN_CAL_MAX_MS = 1800000;         // dueño 06-12: el calendario termina a los 30 min
// Perilla de prueba: window.NEXO_SCAN_CAL_SCALE (multiplica todas las esperas: 0,01 = la hora del calendario en 36 s)
function _k() { try { var s = typeof window !== 'undefined' && Number(window.NEXO_SCAN_CAL_SCALE); return s > 0 ? s : 1; } catch (e) { return 1; } }

// Momentos (ms desde el arranque) en que toca escanear: 0, 30 s … 4,5 min; luego +1, +2, … mientras no pase de 30 min. El último es el final.
export function scanCalTimes() {
  var t = [], at = 0;
  for (; at < SCAN_CAL_FAST_FOR_MS; at += SCAN_CAL_FAST_MS) t.push(at);
  at = SCAN_CAL_FAST_FOR_MS - SCAN_CAL_FAST_MS;
  for (var gap = 1; at + gap * 60000 < SCAN_CAL_MAX_MS; gap++) { at += gap * 60000; t.push(at); }
  return t;
}
var TIMES = scanCalTimes();

export function ScanCal() {
  this.c = new Map();      // nx → { t0, n (vueltas hechas), why }
  this.netAt = -Infinity;  // último reinicio por cambio de red
  this.offAt = 0;          // F-34: en pausa desde entonces (Bluetooth apagado); 0 = en marcha
}

// F-34 (diagnóstico de un S24: «vuelta 4/16» con el Bluetooth apagado): apagado no hay con qué buscar, así que el calendario se para
// donde iba y no gasta vueltas; al encenderse sigue por ahí (el tiempo apagado no cuenta). sigue() → true si estaba en pausa.
ScanCal.prototype.pausa = function(now) { if (!this.offAt) this.offAt = now; };
ScanCal.prototype.sigue = function(now) {
  var off = this.offAt;
  if (!off) return false;
  this.offAt = 0;
  this.c.forEach(function(e) { e.t0 += Math.max(0, now - Math.max(off, e.t0)); });
  return true;
};

// Arranca (o reinicia) el calendario de un contacto. why: 'primer_mensaje' | 'falla' | 'chat' | 'red' | 'pendiente' | 'llamada'.
ScanCal.prototype.start = function(nx, now, why) {
  if (!nx) return false;
  if (why === 'red') return false; // por red se reinicia con netRestart (con su tope)
  this.c.set(nx, { t0: now, n: 0, why: why || 'falla' });
  return true;
};

// Cambio de red: reinicia los contactos dados (los que siguen en falla), como mucho una vez cada 5 min.
ScanCal.prototype.netRestart = function(list, now) {
  if (now - this.netAt < SCAN_CAL_NET_RESTART_MS) return false;
  this.netAt = now;
  var self = this;
  (list || []).forEach(function(nx) { if (nx) self.c.set(nx, { t0: now, n: 0, why: 'red' }); });
  return true;
};

ScanCal.prototype.stop = function(nx) { return this.c.delete(nx); };
ScanCal.prototype.has = function(nx) { return this.c.has(nx); };
ScanCal.prototype.active = function() { return Array.from(this.c.keys()); };

// Siguiente momento (absoluto) en que le toca a ese contacto, o Infinity si su calendario terminó (dueño 06-12: a los 30 min, todos).
ScanCal.prototype.nextAt = function(nx) {
  var e = this.c.get(nx), k = _k();
  if (!e) return Infinity;
  if (e.why === 'sin_red') { var f = SCAN_CAL_FAST_FOR_MS / SCAN_CAL_FAST_MS; return e.t0 + (e.n < f ? e.n * SCAN_CAL_FAST_MS : (f - 1) * SCAN_CAL_FAST_MS + (e.n - f + 1) * SCAN_CAL_TAIL_MS) * k; }
  if (e.n < TIMES.length) return e.t0 + TIMES[e.n] * k;
  return Infinity;
};

// Primer momento en que le toca a alguno (para el único temporizador).
ScanCal.prototype.dueAt = function() {
  var m = Infinity, self = this;
  this.c.forEach(function(e, nx) { m = Math.min(m, self.nextAt(nx)); });
  return m;
};

// Contactos a los que les toca ya; cuenta la vuelta (una por contacto aunque se haya atrasado) y borra los que terminaron.
ScanCal.prototype.take = function(now) {
  var due = [], self = this;
  if (self.offAt) return due;
  this.c.forEach(function(e, nx) {
    if (self.nextAt(nx) > now) return;
    due.push(nx);
    while (self.nextAt(nx) <= now) e.n++;
  });
  this.c.forEach(function(e, nx) { if (self.nextAt(nx) === Infinity && due.indexOf(nx) < 0) self.c.delete(nx); });
  return due;
};

// Para el diagnóstico: «nx: vuelta 3/20 (falla)».
ScanCal.prototype.describe = function() {
  var out = [];
  this.c.forEach(function(e, nx) { out.push(nx + ': vuelta ' + e.n + (e.why === 'sin_red' ? '' : '/' + TIMES.length) + ' (' + e.why + ')'); });
  return out.join(', ');
};
