/**
 * F-82 (dueño 23-12): en qué se van los DATOS MÓVILES: mensajes, archivos, llamadas, respaldo o actualización. Solo cuenta (tamaño de lo que se
 * manda y llega por internet mientras el teléfono está con datos): ni contenido, ni con quién. usage_power.js lo suma al día y lo escribe junto al
 * total que da Android; lo que falta hasta ese total es lo que añade la red (cifrado, copias en varios relés, avisos) o no pasa por aquí.
 */
import { redCambia } from './uso_red.js'; // F-191 (b)
var acu = {}, act = 0;
export var USOS = { mensajes: 'mensajes', archivos: 'archivos', llamadas: 'llamadas', respaldo: 'respaldo', actualizacion: 'actualización' }; // i18n-ok: texto para el desarrollador
/** De qué es un paquete. Basta su principio: un trozo lleva su id sin cifrar, y la voz su tipo */
export function usoClase(content) {
  var s = String(content || '').slice(0, 400);
  if (/"type":"vf"/.test(s)) return 'llamadas';
  if (/"m(sgId)?":"fx[a-z]?_/.test(s)) return 'respaldo';
  if (/"t":"f"/.test(s)) return 'archivos';
  return 'mensajes';
}
function conDatos() { try { var n = window.bleInterface && window.bleInterface.net; return !!n && n.wifi === false && n._metered !== false && !(typeof n.gwOnly === 'function' && n.gwOnly()); } catch (e) { return false; } }
export function usoNota(clase, bytes) { if (clase === 'actualizacion' && bytes > 0) act += Math.round(bytes); if (clase === 'respaldo') redCambia('respaldo', bytes); else if (clase === 'llamadas') redCambia('llamada', bytes); if (USOS[clase] && bytes > 0 && conDatos()) acu[clase] = (acu[clase] || 0) + Math.round(bytes); }
export function usoPaquete(content) { if (typeof content === 'string' && content) usoNota(usoClase(content), content.length); }
/** Lo contado desde la última vez */
export function usoToma() { var a = acu; acu = {}; return a; }
/** F-32: lo bajado de actualizaciones de la app desde la última vez, por cualquier red (también Wi-Fi) */
export function usoActToma() { var a = act; act = 0; return a; }
/** La línea del día: mu = lo sumado por uso; total = los datos móviles del día según Android */
export function usoLinea(mu, total, mb) {
  var ks = Object.keys(USOS).filter(function(k) { return mu && mu[k] > 0; }), suma = ks.reduce(function(a, k) { return a + mu[k]; }, 0);
  if (!ks.length) return '';
  ks.sort(function(a, b) { return mu[b] - mu[a]; });
  return 'datos móviles por uso (lo mandado y recibido): ' + ks.map(function(k) { return USOS[k] + ' ' + mb(mu[k]); }).join(' · ') + (total > suma ? ' · resto (red, copias y avisos) ' + mb(total - suma) : ''); // i18n-ok: texto para el desarrollador
}
