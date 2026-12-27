// F-222: lo que ya sé de alguien a quien busqué por su ID y aún no es contacto (nexo_fichas): su nombre, su foto, los últimos dígitos, el principio de
// su correo y su clave, contestado y firmado por su teléfono. Solo el apunte, sin pantallas ni red. Caduca con la solicitud (6 días).
import { SOLICITUD_DIAS } from './solicitud_dias.js';
var K = 'nexo_fichas', MAX = 20, VIVE = 2 * SOLICITUD_DIAS * 86400000; // (cada foto, hasta 11 KB)
function _nx(id) { return String(id || '').trim().toLowerCase(); }
function _lee() { try { var a = JSON.parse(localStorage.getItem(K) || '[]'); return Array.isArray(a) ? a.filter(function(x) { return x && Date.now() - x.at < VIVE; }) : []; } catch (e) { return []; } }
function _pon(a) { for (var n = Math.min(a.length, MAX); n >= 0; n = n > 1 ? n >> 1 : n - 1) { try { localStorage.setItem(K, JSON.stringify(a.slice(0, n))); return; } catch (e) {} } } // sin sitio: menos
/** { id, pk, nombre, tel, co, foto, at } o null */
export function fichaDe(id) { var nx = _nx(id); return _lee().find(function(x) { return x.id === nx; }) || null; }
export function fichaGuarda(f) { var nx = _nx(f.id); _pon([Object.assign({}, f, { id: nx, at: Date.now() })].concat(_lee().filter(function(x) { return x.id !== nx; }))); }
export function fichaQuita(id) { var nx = _nx(id), a = _lee(), q = a.filter(function(x) { return x.id !== nx; }); if (q.length !== a.length) _pon(q); }
