// El saludo sugerido del primer chat (F-94), solo su apunte. Aparte de enviadas.js: lo usa req_cancela.js, que el transporte carga (sin_mi.js), y
// enviadas.js trae la interfaz entera.
var K_SALUDO = 'nexbeat_saludo';
function _ids() { try { var a = JSON.parse(localStorage.getItem(K_SALUDO) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
function _guarda(a) { try { if (a.length) localStorage.setItem(K_SALUDO, JSON.stringify(a.slice(0, 20))); else localStorage.removeItem(K_SALUDO); } catch (e) {} }
/** Salió la solicitud por la invitación de un amigo: su chat, la primera vez que se abra, lleva el saludo listo. */
export function saludoPendiente(id) { _guarda([id].concat(_ids().filter(function(x) { return x !== id; }))); }
/** ¿Le toca el saludo a este chat que se abre? Solo la primera vez. */
export function saludoToca(id) {
  var a = _ids(); if (a.indexOf(id) < 0) return false;
  _guarda(a.filter(function(x) { return x !== id; }));
  return true;
}
