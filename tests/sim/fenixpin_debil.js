// P7·S12 (P-21, 15-12) — PRUEBA DE UNIDAD «roja antes»: el PIN NUEVO de Fénix no puede ser trivial (NIST SP 800-63B §5.1.1.2; Signal PIN).
// Antes: fxPinOk aceptaba 12345678 / 00000000 / 12121212 (Argon2id frena pero un diccionario offline los prueba primero).
// Solo al CREAR (setPin): recuperar con el PIN de antes sigue aceptando cualquiera (fxPinOk intacto).
// Uso: node fenixpin_debil.js [dir_build]
'use strict';
const fs = require('fs');
const path = require('path');
const { importSrc, buildDir } = require('./srcmod');
(async () => {
  const R = await importSrc('fenix/fenix_regla.js');
  const fallos = [];
  const chk = (c, m) => { if (!c) fallos.push(m); };
  chk(typeof R.fxPinDebil === 'function', 'existe fxPinDebil');
  if (typeof R.fxPinDebil === 'function') {
    ['12345678', '87654321', '00000000', '11111111', '12121212', '12341234', '123123123', '98989898', '11223344', '01012000', '20202020', '1234567890', '123456789012', '121212121212'].forEach((p) => chk(R.fxPinDebil(p) === true, 'débil: ' + p));
    ['58301947', '739104826', '481516234267', '20830417', '90471386'].forEach((p) => chk(R.fxPinDebil(p) === false, 'bueno: ' + p));
    chk(R.fxPinDebil('1234 5678') === true, 'espacios no lo disfrazan');
  }
  chk(R.fxPinOk('12345678') === true, 'fxPinOk intacto (recuperar con el PIN de antes sigue aceptando cualquiera)');
  const f = fs.readFileSync(path.join(buildDir, 'src', 'fenix', 'fenix.js'), 'utf8');
  chk(/async setPin\(pin\) \{\s*if \(!fxPinOk\(pin\) \|\| fxPinDebil\(pin\)\) return false;/.test(f), 'setPin niega el PIN débil antes de tocar pz');
  console.log('FXPINDEBIL ' + JSON.stringify({ prueba: 'fenixpin_debil', resultado: fallos.length ? 'FALLO' : 'OK', fallos }));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('FXPINDEBIL ' + JSON.stringify({ prueba: 'fenixpin_debil', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 300) })); process.exit(1); });
