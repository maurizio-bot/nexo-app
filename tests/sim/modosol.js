// Modo sol (dueño 01-12: «bajo el sol directo la pantalla se ve muy oscura»): S1 al sol (≥ 15 000 lux) pasa a colores claros AL
// INSTANTE (dueño 02-12); S2 una sombra corta (bajo un árbol) NO lo quita; S3 al volver a interior (≤ 5 000 lux 3 s) vuelve a oscuro; S4 «Siempre
// claro» y «Siempre oscuro» mandan sobre el sensor; S5 la clase nx-sol en <html>, SIN filtro de inversión (02-12: sol_pintor.js; fotos, emojis y tus burbujas no se tocan);
// S6 la opción en Ajustes en los 5 idiomas y el método nativo `lightSensor` (PluginLight.kt) declarado en el plugin; S7 (dueño 02-12)
// el modo sol NUNCA quita el fondo que eligió el usuario (en la 3204 _paintEl lo quitaba): se pinta con un velo claro y sus colores.
// Uso: node modosol.js [dir_build]
'use strict';
const fs = require('fs');
const path = require('path');
const { importSrc } = require('./srcmod');
(async () => {
  const cls = new Set();
  global.window = global; global.CustomEvent = class { constructor(n, o) { this.type = n; this.detail = o && o.detail; } }; global.dispatchEvent = () => true;
  global.document = { documentElement: { classList: { contains: (c) => cls.has(c), toggle: (c, on) => { if (on) cls.add(c); else cls.delete(c); } } }, visibilityState: 'visible', addEventListener: () => {} };
  const { decidir, notaLux, setModoSol, solActivo } = await importSrc('ui/modo_sol.js');
  const r = { prueba: 'modosol' };
  let e = null, t = 0; const paso = (lux, dt) => { t += dt; e = decidir(e, lux, t); return e.on; };
  r.S1_sol_al_instante = [paso(9000, 0), paso(20000, 500)].join(',') === 'false,true';
  r.S2_sombra_corta = [paso(3000, 1000), paso(3000, 1500), paso(20000, 1000)].join(',') === 'true,true,true';
  r.S3_vuelve_oscuro = [paso(2000, 1000), paso(2000, 2000), paso(2000, 1100)].join(',') === 'true,true,false';
  r.S3_entre_umbrales_no_cambia = (e = { on: true }, paso(9000, 60000));
  setModoSol('claro'); r.S4_siempre_claro = solActivo() && cls.has('nx-sol');
  setModoSol('oscuro'); notaLux(50000, 1); notaLux(50000, 99999); r.S4_siempre_oscuro = !solActivo() && !cls.has('nx-sol');
  setModoSol('auto'); notaLux(50000, 1000); notaLux(50000, 6000); r.S4_auto_sigue_al_sensor = solActivo() && cls.has('nx-sol');
  const css = fs.readFileSync(path.join(__dirname, '../../src/styles/nexo_theme.css'), 'utf8');
  // 02-12 (dueño: «cambiar solo algunas cosas, no todo»): sin filtro de inversión; los colores claros los escribe sol_pintor.js (solcontraste.js)
  const ms = fs.readFileSync(path.join(__dirname, '../../src/ui/modo_sol.js'), 'utf8'), sp = fs.readFileSync(path.join(__dirname, '../../src/ui/sol_pintor.js'), 'utf8');
  r.S5_css = !/filter:\s*invert/.test(css) && !/html \{ transition: filter/.test(css) && /solAplicar\(true\)/.test(ms) && /'\.message\.own'/.test(sp) && /'\.emoji-jumbo'/.test(sp);
  const wp = fs.readFileSync(path.join(__dirname, '../../src/ui/wallpaper.js'), 'utf8');
  const pe = wp.slice(wp.indexOf('function _paintEl('), wp.indexOf('function _paint('));
  r.S7_fondo_elegido_se_queda = /var ok = !!\(img && IMG_RE\.test\(img\)\);/.test(pe) && !/&& !sol/.test(pe) && /SOL_VELO/.test(pe) && !/_solImg|invert/.test(wp) &&
    /\[data-nexo-wp\]:not\(\[data-nexo-wp=""\]\)/.test(sp);
  const keys = ['sol_title', 'sol_sub', 'sol_auto', 'sol_dark', 'sol_light', 'cq_weak_alt', 'cq_weak_none'];
  r.S6_idiomas = ['es', 'it', 'en', 'pt', 'fr'].every((l) => { const s = fs.readFileSync(path.join(__dirname, '../../src/ui/i18n', l + '_b.js'), 'utf8'); return keys.every((k) => new RegExp('\\n  ' + k + ': "').test(s)); });
  const kt = fs.readFileSync(path.join(__dirname, '../../plugins/nexo-ble/android/src/main/java/com/nexo/ble/NexoBlePlugin.kt'), 'utf8');
  r.S6_nativo = /@PluginMethod fun lightSensor\(call: PluginCall\) = lightSensorImpl\(call\)/.test(kt) && /lightPause\(\)/.test(kt) && /lightResume\(\)/.test(kt);
  r.resultado = Object.keys(r).filter((k) => /^S\d/.test(k)).every((k) => r[k] === true) ? 'OK' : 'FALLO';
  console.log('MODOSOL ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('MODOSOL ' + JSON.stringify({ prueba: 'modosol', resultado: 'FALLO', error: String(e && e.stack || e) })); process.exit(1); });
