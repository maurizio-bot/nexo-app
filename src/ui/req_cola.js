/**
 * req_cola.js — las solicitudes, de 10 en 10 (dueño 2-01: «Que sean 500»: hasta 500 por hora sin perder ninguna; se ven y suenan 10, y al aceptar o rechazar entran las siguientes).
 * Pasan primero las que esperan desde antes. Lo que contesta a algo mío (acc: aceptó mi solicitud; inv: aceptó mi enlace) no hace cola: lo pedí yo.
 */
export var TANDA = 10, BANDEJA_MAX = 1500; // BANDEJA_MAX: tres horas seguidas a 500; cada una ocupa menos de 1 KB
/** { van: las que se ven, en el orden de la lista (lo nuevo primero); quedan: cuántas esperan calladas } */
export function tandaReq(arr) {
  var a = (Array.isArray(arr) ? arr : []).filter(Boolean), cola = a.filter(function(x) { return !x.acc && !x.inv; });
  if (cola.length <= TANDA) return { van: a, quedan: 0 };
  var pasa = new Set(cola.map(function(x, i) { return { x: x, i: i }; }).sort(function(p, q) { return (p.x.at || 0) - (q.x.at || 0) || q.i - p.i; }).slice(0, TANDA).map(function(p) { return p.x; }));
  return { van: a.filter(function(x) { return x.acc || x.inv || pasa.has(x); }), quedan: cola.length - TANDA };
}
/** ¿Esa persona está entre las que se ven? La que espera detrás no suena. */
export function suenaReq(arr, id) { return tandaReq(arr).van.some(function(x) { return x.id === id; }); }
