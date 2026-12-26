/**
 * NEXO — Sustituto VACÍO de updater.js en la versión de Google Play (se actualiza por Play). Lo pone webpack.config.js con NEXO_STORE_WEB=1;
 * la APK de siempre lleva updater.js entero. Aquí tiene que estar todo lo que otros módulos importan de updater.js.
 */
export function updaterEnabled() { return false; }
export function updaterAvailable() { return null; }
export function updaterInit() {}
export function updaterInnerHtml() { return ''; }
export function renderUpdaterSection() {}
