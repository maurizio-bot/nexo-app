// F-176 (dueño 25-12): una solicitud de contacto dura 3 días, igual para quien la manda y para quien la recibe. Va en la etiqueta del DÍA (UTC) en
// que salió, así que se cuenta por días: hoy y los 3 anteriores. Lo usan el buzón (net_req.js), la bandeja y mis enviadas (ble_links.js) y la lista
// (enviadas.js). Quien la mandó ve «caducó» otros 3 días (en ellos puede llegar un «sí» de última hora) y luego se quita sola: «a 30 días no quiero
// nada». El plazo es el de todo lo que no se entrega (VENCE_MS).
import { VENCE_MS } from './late_ts.js';
var DIA = 86400000;
export var SOLICITUD_DIAS = VENCE_MS / DIA;
function _dias(at, ahora) { return Math.floor(ahora / DIA) - Math.floor(at / DIA); }
/** ¿Ya no la recoge nadie? at = cuándo se mandó. */
export function solicitudCaducada(at, ahora) { return !!at && _dias(at, ahora) > SOLICITUD_DIAS; }
/** «Aceptó tu solicitud» y «te escribió»: 3 días desde que se vio (vista = cuándo; sin verla, no se quita). */
export function vistaCaducada(vista, ahora) { return !!vista && ahora - vista > SOLICITUD_DIAS * DIA; }
/** ¿Tampoco vale ya un «sí» tardío, ni sale en la lista? */
export function solicitudOlvidada(at, ahora) { return !!at && _dias(at, ahora) > 2 * SOLICITUD_DIAS; }

// Mis solicitudes canceladas (nexo_req_off; dueño 27-12): solo el apunte. Aquí y no en ui/req_cancela.js porque el transporte (net_req.js) lo pregunta
// antes de mandar, y no carga la interfaz (con ella, lo que corre sin pantalla no arrancaba: NetOutboxTest).
var CANC_MS = 7 * 86400000, CANC_MAX = 100;
function _nx(id) { return String(id || '').trim().toLowerCase(); }
export function lee(k) { try { var a = JSON.parse(localStorage.getItem(k) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
export function pon(k, a) { try { localStorage.setItem(k, JSON.stringify(a.slice(0, CANC_MAX))); } catch (e) {} }
export function mias() { return lee('nexo_req_off').filter(function(x) { return x && Date.now() - x.at < CANC_MS; }); }
/** La cancelación mía de esa solicitud, o null. desde: solo si se canceló de entonces en adelante (¿aún debe salir lo que se está armando?) */
export function cancelada(id, desde) { var nx = _nx(id); return mias().find(function(x) { return x.id === nx && !(x.at < (desde || 0)); }) || null; }
