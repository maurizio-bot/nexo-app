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

export const SCAN_CAL_FAST_MS = 30000;          // cada 30 s…
export const SCAN_CAL_FAST_FOR_MS = 300000;     // …los primeros 5 min
export const SCAN_CAL_NET_RESTART_MS = 300000;  // un cambio de red reinicia como mucho una vez cada 5 min
export const SCAN_CAL_TAIL_MS = 300000;         // pasadas las 20 vueltas, con algo aún sin ✓✓: una cada 5 min, sin tope
// Perilla de prueba: window.NEXO_SCAN_CAL_SCALE (multiplica todas las esperas: 0,01 = la hora del calendario en 36 s)
function _k() { try { var s = typeof window !== 'undefined' && Number(window.NEXO_SCAN_CAL_SCALE); return s > 0 ? s : 1; } catch (e) { return 1; } }

// Momentos (ms desde el arranque) en que toca escanear: 0, 30 s … 4,5 min; luego +1, +2, … +10 min. El último es el final.
export function scanCalTimes() {
  var t = [], at = 0;
  for (; at < SCAN_CAL_FAST_FOR_MS; at += SCAN_CAL_FAST_MS) t.push(at);
  at = SCAN_CAL_FAST_FOR_MS - SCAN_CAL_FAST_MS;
  for (var gap = 1; gap <= 10; gap++) { at += gap * 60000; t.push(at); }
  return t;
}
var TIMES = scanCalTimes();

export function ScanCal() {
  this.c = new Map();      // nx → { t0, n (vueltas hechas), why }
  this.netAt = -Infinity;  // último reinicio por cambio de red
}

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

// Siguiente momento (absoluto) en que le toca a ese contacto, o Infinity si su calendario terminó (solo el de una llamada termina).
ScanCal.prototype.nextAt = function(nx) {
  var e = this.c.get(nx), k = _k();
  if (!e) return Infinity;
  if (e.n < TIMES.length) return e.t0 + TIMES[e.n] * k;
  if (e.why === 'llamada') return Infinity;
  return e.t0 + (TIMES[TIMES.length - 1] + (e.n - TIMES.length + 1) * SCAN_CAL_TAIL_MS) * k;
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
  this.c.forEach(function(e, nx) { out.push(nx + ': vuelta ' + e.n + (e.n > TIMES.length ? ' (cada 5 min mientras siga sin ✓✓)' : '/' + TIMES.length) + ' (' + e.why + ')'); });
  return out.join(', ');
};
