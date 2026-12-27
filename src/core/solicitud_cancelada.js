// Mis solicitudes canceladas (nexo_req_off; dueño 27-12): solo el apunte. Aparte de ui/req_cancela.js porque el transporte (net_req.js) lo pregunta
// antes de mandar, y no carga la interfaz (con ella, lo que corre sin pantalla no arrancaba: NetOutboxTest).
var DIAS_MS = 7 * 86400000, MAX = 100;
function _nx(id) { return String(id || '').trim().toLowerCase(); }
export function lee(k) { try { var a = JSON.parse(localStorage.getItem(k) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
export function pon(k, a) { try { localStorage.setItem(k, JSON.stringify(a.slice(0, MAX))); } catch (e) {} }
export function mias() { return lee('nexo_req_off').filter(function(x) { return x && Date.now() - x.at < DIAS_MS; }); }
/** La cancelación mía de esa solicitud, o null. desde: solo si se canceló de entonces en adelante (¿aún debe salir lo que se está armando?) */
export function cancelada(id, desde) { var nx = _nx(id); return mias().find(function(x) { return x.id === nx && !(x.at < (desde || 0)); }) || null; }
