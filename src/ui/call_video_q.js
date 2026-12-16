/**
 * NEXO — F20 (16-12, 3464 F4.3/F4.6): calidad del vídeo de la llamada que BAJA con el calor del teléfono y con el atasco del codificador, y SUBE
 * cuando pasa (antes: 300–600 kb/s a 15 fps fijos, sin mirar nada). Lógica pura (sin DOM) para probarla con Date.now() falso.
 * Niveles del emisor (local, no viaja): 0 = 15 fps y 300–600 kb/s · 1 = 10 fps y 200 kb/s · 2 = 5 fps, 100 kb/s y lado largo ≤ 240.
 * Baja un nivel: estado térmico ≥ 2 (nivel mínimo 1) o ≥ 3 (nivel 2), o atasco del codificador seguido ≥ 2 s. Sube un nivel solo tras 30 s limpios
 * (histéresis: sin oscilar) y nunca por debajo de lo que pide el calor. Solo cambia el vídeo: la voz y los caminos no se tocan.
 */
export var VQ_NIVELES = [{ fps: 15, kbps: 0, lado: 0 }, { fps: 10, kbps: 200000, lado: 0 }, { fps: 5, kbps: 100000, lado: 240 }];
export var VQ_ATASCO_MS = 2000, VQ_LIMPIO_MS = 30000, VQ_SONDEO_MS = 15000;

/** Nivel mínimo que pide el estado térmico del teléfono (Android ThermalStatus: 2 = moderado, 3 = severo). */
export function vqPisoTermico(th) { return typeof th === 'number' ? (th >= 3 ? 2 : th >= 2 ? 1 : 0) : 0; }

/** onCambio(nivel, 'degrada' | 'recupera') se llama solo cuando el nivel cambia. */
export function crearVq(onCambio) {
  var nivel = 0, piso = 0, atascoDesde = -1, limpioDesde = -1, ultimoSondeo = -Infinity, enCurso = false;
  function cambiar(n, que) { nivel = n; atascoDesde = -1; limpioDesde = -1; try { if (onCambio) onCambio(n, que); } catch (e) {} }
  var q = {
    nivel: function() { return nivel; },
    /** now: Date.now(); atasco: ¿el codificador está atascado ahora? Devuelve el nivel. */
    tick: function(now, atasco) {
      if (nivel < piso) { cambiar(piso, 'degrada'); return nivel; }                   // el calor manda al instante
      if (atasco) {
        limpioDesde = -1;
        if (atascoDesde < 0) atascoDesde = now;
        else if (now - atascoDesde >= VQ_ATASCO_MS && nivel < 2) cambiar(nivel + 1, 'degrada');
      } else {
        atascoDesde = -1;
        if (nivel > piso) { if (limpioDesde < 0) limpioDesde = now; else if (now - limpioDesde >= VQ_LIMPIO_MS) cambiar(nivel - 1, 'recupera'); }
        else limpioDesde = -1;
      }
      return nivel;
    },
    setTermico: function(th) { piso = vqPisoTermico(th); },
    /** Lectura del estado térmico como mucho cada VQ_SONDEO_MS y nunca dos a la vez; null o falla = se queda como estaba (no apila ni sube solo). */
    sondear: function(now, leer) {
      if (enCurso || now - ultimoSondeo < VQ_SONDEO_MS || typeof leer !== 'function') return;
      ultimoSondeo = now; enCurso = true;
      var fin = function() { enCurso = false; };
      try { Promise.resolve(leer()).then(function(s) { if (s && typeof s.thermal === 'number') q.setTermico(s.thermal); }).catch(function() {}).then(fin); }
      catch (e) { fin(); }
    }
  };
  return q;
}
