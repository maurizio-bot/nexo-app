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
  chk(/async setPin\(pin, o\) \{\s*if \(!fxPinOk\(pin\) \|\| fxPinTrivial\(pin\) \|\| !\(await this\.puertaPin\(\)\)\) return false;\s*[^\n]*\s*if \(fxPinAdivinable\(pin\) && !\(o && o\.ok === true\)\) return false;/.test(f), 'setPin niega lo trivial siempre, pide la puerta (SEG-M2) y lo adivinable solo sin «usar de todos modos»');
  // c1 (revisora): {ok:true} nunca deja pasar un trivial (el rechazo trivial va ANTES y sin mirar o) y el KDF no cambia (mismo Argon2id FX_PIN_A2)
  const sp = f.slice(f.indexOf('async setPin(pin, o)'), f.indexOf('async setPin(pin, o)') + 700);
  chk(sp.indexOf('fxPinTrivial(pin) || !(await this.puertaPin())) return false') > 0 && sp.indexOf('fxPinTrivial(pin) || !(await this.puertaPin())) return false') < sp.indexOf('o.ok') && (sp.match(/o\.ok/g) || []).length === 1, 'setPin: lo trivial se niega antes de mirar o.ok, y o.ok solo se mira una vez');
  chk(/fxPinKey\(pin, salt, FX_PIN_A2\)/.test(sp) && /kdf: 'argon2id'/.test(sp), 'setPin: el KDF sigue siendo Argon2id con FX_PIN_A2 (el aviso no lo cambia)');
  // P-21 (15-12, FOCO 0): fechas y teclado se AVISAN (la persona decide); lo trivial se niega
  ['15031985', '03151985', '19850315', '29021988', '25122000', '74108520'].forEach((p) => chk(R.fxPinAdivinable(p) === true && R.fxPinTrivial(p) === false, 'adivinable (aviso, no bloqueo): ' + p));
  // bisiesto: 29-02-2000 existe (2000 sí es bisiesto); 29-02-2001 y 30-02-2000 no son fecha
  chk(R.fxPinAdivinable('29022000') === true, 'bisiesto 29022000 sí es fecha');
  ['29022001', '30022000'].forEach((p) => chk(R.fxPinAdivinable(p) === false, 'no es fecha: ' + p));
  ['31021990', '58301947', '19250315', '99991231'].forEach((p) => chk(R.fxPinAdivinable(p) === false, 'no es fecha ni lista: ' + p));
  ['12345678', '00000000', '12121212'].forEach((p) => chk(R.fxPinTrivial(p) === true, 'trivial (bloquea): ' + p));
  const ui = fs.readFileSync(path.join(buildDir, 'src', 'ui', 'fenix_aviso_ui.js'), 'utf8');
  chk(/fxPinAdivinable\(pin\)\) \{[\s\S]*fx3_pin_use[\s\S]*\{ ok: true \}/.test(ui), 'la UI avisa y deja «usar de todos modos» (setPin con ok:true)');
  console.log('FXPINDEBIL ' + JSON.stringify({ prueba: 'fenixpin_debil', resultado: fallos.length ? 'FALLO' : 'OK', fallos }));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('FXPINDEBIL ' + JSON.stringify({ prueba: 'fenixpin_debil', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 300) })); process.exit(1); });
