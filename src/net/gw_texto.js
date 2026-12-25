// F-150: ¿lo que viaja callado (acciones, estados, sincronía) lleva texto escrito por la persona? PORQUÉ: editar un mensaje una y otra vez, o
// dejar que lo escrito saliera por la sincronía, era texto por el internet de otro sin gastar de los 50 KB. Se mira antes de cifrar, que
// después ya no se ve; el id queda en ble._textoOut y lo lee gw_recorte.js. Reacciones, votos, borrados y ✓✓ no llevan texto.
import { blobPointerIn } from './blob_tope.js'; // no de blob_mailbox.js: arrastra @noble (ver blob_tope.js)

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

// El aviso de un archivo del buzón (dónde están sus trozos y su clave), suelto o en el sobre de un grupo, es parte del archivo y no un texto: con
// los textos de hoy gastados, una cuenta nueva subía la foto y su aviso se quedaba esperando. Lo mira gw_recorte.js (ble._avisoOut)
export function miraAviso(ble, id, wire) {
  if (!id || typeof wire !== 'string' || wire.indexOf('ptr') < 0) return;
  var w = wire; if (w.slice(0, 40).indexOf('"nexo_grp"') >= 0) { try { w = JSON.parse(w).c; } catch (e) { return; } }
  if (!blobPointerIn(w)) return;
  var s = ble._avisoOut || (ble._avisoOut = new Set());
  s.add(id); if (s.size > MAX) s.delete(s.values().next().value);
}
