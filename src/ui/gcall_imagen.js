/**
 * gcall_imagen.js — F-235: LA IMAGEN DEL OTRO, EN ORDEN Y SIN HUECOS, TAMBIÉN EN GRUPO (lo de F-232, por tramo). Por la conexión directa nada se repite y
 * cada imagen se apoya en la anterior: con una perdida, la siguiente no se puede abrir y la imagen de ese participante se queda quieta. Quien recibe
 * pide solo la que falta (dentro del 'k' de siempre) y espera un momento a las de detrás; quien manda repite ESA MISMA, ya cifrada (vf_bin.js).
 */
import { crearOrden, crearGuarda, pideTexto, vfPack, gastoSuma, gastoCamino } from './vf_bin.js';

var RTT_CADA_MS = 5000;

/** Lo que mando por este tramo. Solo lo sellado con SU llave: lo de la llave común no puede salir por la directa */
export function imagenGuarda(leg, s, sellado) { (leg.vGuarda || (leg.vGuarda = crearGuarda())).mete(s, sellado); }

/** Llegó una imagen suya, ya descifrada y sin repetir */
export function imagenLlega(gc, g, leg, s, b) {
  var viva = function() { return gc.gc === g && leg.state === 'active' && !g.held; };
  var now = Date.now(), p = gc._p2p;
  if (p && typeof p.rtt === 'function' && now - (leg.vRttAt || 0) > RTT_CADA_MS) { leg.vRttAt = now; Promise.resolve(p.rtt(leg.nx)).then(function(ms) { leg.vRtt = ms; }, function() {}); }
  if (!leg.vOrden) leg.vOrden = crearOrden({
    entrega: function(x) { if (viva() && g.hub && g.hub.playVideo) g.hub.playVideo(leg.nx, x); },
    pide: function(l) { if (viva()) gc._sendTo(leg, pideTexto(l), 'k'); },
    completa: function() { if (viva()) gc._askKey(leg.nx); },
    rtt: function() { return leg.vRtt; }
  });
  leg.vOrden.llega(s, b);
}

/** Su 'k': ¿pide que repita algunas mías? (si no, es «manda una completa») */
export function imagenOtraVez(gc, g, leg, pt, b64) {
  if (!(pt.length > 4 && pt[0] === 2)) return false;
  var link = gc._link(leg.nx);
  if (!leg.vGuarda || !gc._sendOk(link, 'v')) return true;
  var directa = /^p2p:/i.test(String(link));
  leg.vGuarda.saca(pt).forEach(function(x) {
    var t = (directa && gc._p2p.bin(leg.nx) && vfPack(leg.id, x.s, 'v', x.b)) || JSON.stringify({ type: 'vf', c: leg.id, s: x.s, d: b64(x.b), k: 'v' });
    g.gasto = gastoSuma(g.gasto, gastoCamino(link), 'v', t.length, false);
    if (directa) gc._p2p.send(leg.nx, t); else Promise.resolve(gc.ble._sendMessageNative(link, t, null)).catch(function() {});
  });
  return true;
}

/** Tramo abierto otra vez: su numeración empieza de nuevo */
export function imagenDeCero(leg) { if (leg.vOrden) leg.vOrden.cierra(); leg.vOrden = null; leg.vGuarda = null; }
