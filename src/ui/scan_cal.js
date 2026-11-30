// Escalón 3 (docs/DECISIONES_30-11.md §3, dueño 30-11): calendario de escaneo Bluetooth POR CONTACTO. Módulo puro (sin radio ni
// tiempo propio): ble_connections.js le pregunta cuándo toca la siguiente vuelta y lleva UN solo temporizador.
// Mientras dure la falla de un contacto: cada 30 s los primeros 5 min; luego separaciones de 1, 2, 3… hasta 10 min; luego PARA.
// PORQUÉ: el Bluetooth es el camino de respaldo y el de cercanía; recibir no necesita escanear (anuncio + servidor GATT) y parar
// no pierde nada (el mensaje está en el relé). Antes la «re-búsqueda + presencia» escaneaba cada 15 s aunque no hubiera a quién
// buscar (S23 30-11: 83 escaneos en ~1 h con la lista vacía).

export const SCAN_CAL_FAST_MS = 30000;          // cada 30 s…
export const SCAN_CAL_FAST_FOR_MS = 300000;     // …los primeros 5 min
export const SCAN_CAL_NET_RESTART_MS = 300000;  // un cambio de red reinicia como mucho una vez cada 5 min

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

// Siguiente momento (absoluto) en que le toca a ese contacto, o Infinity si su calendario terminó.
ScanCal.prototype.nextAt = function(nx) {
  var e = this.c.get(nx);
  if (!e || e.n >= TIMES.length) return Infinity;
  return e.t0 + TIMES[e.n];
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
    while (e.n < TIMES.length && e.t0 + TIMES[e.n] <= now) e.n++;
  });
  this.c.forEach(function(e, nx) { if (e.n >= TIMES.length && due.indexOf(nx) < 0) self.c.delete(nx); });
  return due;
};

// Para el diagnóstico: «nx: vuelta 3/20 (falla)».
ScanCal.prototype.describe = function() {
  var out = [];
  this.c.forEach(function(e, nx) { out.push(nx + ': vuelta ' + e.n + '/' + TIMES.length + ' (' + e.why + ')'); });
  return out.join(', ');
};
