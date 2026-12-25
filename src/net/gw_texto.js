// F-150: ¿lo que viaja callado (acciones, estados, sincronía) lleva texto escrito por la persona? PORQUÉ: editar un mensaje una y otra vez, o
// dejar que lo escrito saliera por la sincronía, era texto por el internet de otro sin gastar de los 50 KB. Se mira antes de cifrar, que
// después ya no se ve; el id queda en ble._textoOut y lo lee gw_recorte.js. Reacciones, votos, borrados y ✓✓ no llevan texto.
var MAX = 2000;
var CAMPOS = { edit: ['t'], st: ['t'], sc: ['t'], prof: ['n', 'p', 'e'], nom: ['n'] };

export function textoDePersona(wire, me) {
  if (typeof wire !== 'string' || wire.slice(0, 60).indexOf('"nexo_act"') < 0) return false;
  var o; try { o = JSON.parse(wire); } catch (e) { return false; }
  if (CAMPOS[o.act]) return CAMPOS[o.act].some(function(k) { return typeof o[k] === 'string' && !!o[k]; });
  // Historial de un grupo: cuenta si va algo escrito por mí; lo que solo lleva de otros, no
  if (o.act === 'gsy' || o.act === 'ghr') return Array.isArray(o.it) && o.it.some(function(x) { return x && !!x.c && String(x.f || '').toLowerCase() === String(me || '').toLowerCase(); });
  return false;
}

export function apuntaTexto(ble, id) {
  var s = ble._textoOut || (ble._textoOut = new Set());
  s.add(id); if (s.size > MAX) s.delete(s.values().next().value);
}
// Lo oculto que se manda (o que se repone al arrancar)
export function miraTexto(ble, id, wire) { if (textoDePersona(wire, ble.localNexoId)) apuntaTexto(ble, id); }
