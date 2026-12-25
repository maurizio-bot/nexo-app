/**
 * fenix_plazo.js — SEG-M2 (dueño 25-12): plazos que no se acortan cambiando la fecha del teléfono. PORQUÉ: diez respuestas malas cierran la
 * pregunta 7 días; si los contara la fecha, bastaría adelantarla para tener otras diez cuantas veces se quisiera.
 *  - z = { ms, e, b }: tiempo ya contado, el reloj del arranque (elapsedRealtime) en la última mirada y qué arranque era (BOOT_COUNT);
 *  - si el reloj del arranque no ha vuelto atrás, solo cuenta lo que avanzó, diga lo que diga BOOT_COUNT (con adb se puede cambiar);
 *  - tras reiniciar solo cuenta lo que lleva encendido: lo que estuvo apagado no se sabe, y la espera se alarga, nunca se acorta;
 *  - si el nativo no contesta, no se suma nada.
 * También suelta el hueco de quien ya dio su parte en persona (recDieron) y el de quien no contesta (recCalla).
 */
import { _nid } from './fenix_util.js';

export var FX_REABRE_MS = 7 * 24 * 3600000;
export async function fxMarca() {
  try {
    var pl = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE, m = await pl.fxTiempo({});
    return m && m.ms >= 0 && isFinite(m.ms) ? { e: Number(m.ms), b: Number(m.arranque) } : null;
  } catch (e) { return null; }
}
// Suma a c.z lo pasado desde la última mirada → lo que falta para `plazo` (0 = cumplido)
export function fxFalta(c, m, plazo) {
  var z = c.z && c.z.ms >= 0 ? c.z : (c.z = { ms: 0 });
  if (m) { if (z.e >= 0) z.ms += m.e >= z.e ? m.e - z.e : z.b !== m.b || m.b < 0 ? m.e : 0; z.e = m.e; z.b = m.b; }
  return Math.max(0, plazo - z.ms);
}

// Quién ya dio su parte en persona: su conexión de paso se suelta para el siguiente. Caben 3, y con 4 en persona el cuarto nunca entraba
// (25-12, preguntapersona.js). Solo con su NEXO ID probado: si no, cualquiera cerca haría soltar al de verdad. Con PIN no: al guardián se le pide después evaluarlo por ese enlace. Con las que hacen falta ya juntas, tampoco
export function recDieron(r, o, grupos) {
  var pcs = (o && r.pieces[o]) || {}, ya = {}, gs = grupos(pcs);
  if (o && !(r.pz && r.pz[o]) && !Object.keys(gs).some(function(g) { return gs[g].nums >= gs[g].t; })) Object.keys(pcs).forEach(function(k) { if (pcs[k].kb && !pcs[k].net && pcs[k].idOk) ya[_nid(pcs[k].by)] = 1; });
  return function(nx) { return !!ya[_nid(nx)]; };
}
// Quien guarda una parte contesta solo, al momento, aunque su dueño tarde en escribir el código. Quien no contesta en este rato no guarda nada (o su app
// duerme): se le puede quitar el hueco si otro lo necesita, y se le vuelve a llamar detrás de los demás, el que más lleva esperando primero
var REC_CALLA_MS = 12000;
export function recCalla(r) {
  var now = Date.now(), fq = r.fq || {};
  return function(nx) { var a = r.asked[nx]; return a && !fq[_nid(nx)] && !fq[nx] && now - a > REC_CALLA_MS ? a : 0; };
}
export function recOrden(vistos, calla) { return Array.from(vistos.entries()).filter(function(e) { return calla(e[0]); }).sort(function(a, b) { return calla(a[0]) - calla(b[0]); }); }
