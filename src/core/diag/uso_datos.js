/**
 * F-82 (dueño 23-12): en qué se van los DATOS MÓVILES: mensajes, archivos, llamadas, respaldo o actualización. Solo cuenta (tamaño de lo que se
 * manda y llega por internet mientras el teléfono está con datos): ni contenido, ni con quién. usage_power.js lo suma al día y lo escribe junto al
 * total que da Android; lo que falta hasta ese total es lo que añade la red (cifrado, copias en varios relés, avisos) o no pasa por aquí.
 */
import { redDentro } from './uso_red.js'; // F-191 (b)
// F-191 (26-12): el instalador mata la app en cuanto acaba la bajada; lo de las actualizaciones se escribe en el momento y se borra al tomarlo
var PEND = 'nexo_uso_pend', BAJA = 'nexo_uso_baja';
function lee(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
function pon(k, v) { try { if (v) localStorage.setItem(k, JSON.stringify(v)); else localStorage.removeItem(k); } catch (e) {} }
var acu = {}, act = 0, persona = 0;
(function() { var p = lee(PEND); if (p && p.act > 0) { act = p.act; if (p.mu > 0) acu.actualizacion = p.mu; } })();
function guarda() { pon(PEND, act > 0 ? { act: act, mu: acu.actualizacion || 0 } : null); }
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
export function usoNota(clase, bytes) { if (clase === 'respaldo' || clase === 'llamadas') redDentro(clase, bytes); if (USOS[clase] && bytes > 0 && conDatos()) acu[clase] = (acu[clase] || 0) + Math.round(bytes); }
export function usoPaquete(content) {
  if (typeof content !== 'string' || !content) return;
  var c = usoClase(content); usoNota(c, content.length);
  if (c === 'archivos' || c === 'llamadas' || /"t":"c"/.test(content.slice(0, 60))) persona += content.length;
}
/** 26-12 (gasto_version.js): textos, archivos y voz que pasaron por los relés desde la última vez, con cualquier red (lo de arriba, solo con datos móviles) */
export function usoPersonaToma() { var a = persona; persona = 0; return a; }
/** Lo contado desde la última vez */
export function usoToma() { var a = acu; acu = {}; guarda(); return a; }
/** F-32: lo bajado de actualizaciones de la app desde la última vez, por cualquier red (también Wi-Fi) */
export function usoActToma() { var a = act; act = 0; guarda(); return a; }
/** Empieza a bajarse la versión `build`: queda escrito con qué red, por si la bajada acaba con la app cerrada */
export function usoBajaEmpieza(build) { var b = lee(BAJA); if (!b || b.build !== build) pon(BAJA, { build: build, datos: conDatos() }); }
/** La versión `build` ya está bajada: se cuenta una vez, y solo si la bajada se empezó aquí */
export function usoBajaAcaba(build, bytes) {
  var b = lee(BAJA); if (!b || b.build !== build) return;
  pon(BAJA, null); if (!(bytes > 0)) return;
  act += Math.round(bytes); if (b.datos) acu.actualizacion = (acu.actualizacion || 0) + Math.round(bytes);
  guarda();
}
/** La línea del día: mu = lo sumado por uso; total = los datos móviles del día según Android */
export function usoLinea(mu, total, mb) {
  var ks = Object.keys(USOS).filter(function(k) { return mu && mu[k] > 0; }), suma = ks.reduce(function(a, k) { return a + mu[k]; }, 0);
  if (!ks.length) return '';
  ks.sort(function(a, b) { return mu[b] - mu[a]; });
  return 'datos móviles por uso: ' + ks.map(function(k) { return USOS[k] + ' ' + mb(mu[k]); }).join(' · ') + (total > suma ? ' · resto ' + mb(total - suma) : ''); // i18n-ok: texto para el desarrollador
}
