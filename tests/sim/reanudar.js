// Gancho SessionStart (.claude/settings.json), dueño 07-12: «ya son varias que se interrumpen por el contenedor… que no se vuelva a
// repetir». Si un reinicio del contenedor cortó la revisión previa (prepush.js) y el código es el mismo, la relanza sola en segundo
// plano; retoma donde iba (solo corre lo que faltaba). Lo que diga aquí lo lee Claude al arrancar. Sin revisión cortada: no dice nada.
// Uso manual: node tests/sim/reanudar.js
'use strict';
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const ST = require('./prepush_estado');

try {
  const s = ST.leer();
  if (!s || s.fin) process.exit(0);
  const n = ST.pasadas(s.log);
  if (s.boot === ST.boot() && ST.vivo(s.pid)) { console.log('Revisión previa en curso (' + n + ' ✓): ' + s.log); process.exit(0); }
  if (s.boot === ST.boot()) { console.log('Revisión previa sin terminar y sin reinicio de por medio (se paró o falló antes de probar): correr node tests/sim/prepush.js'); process.exit(0); }
  if (s.llave !== ST.llave()) { console.log('Un reinicio del contenedor cortó la revisión previa (' + n + ' ✓) y el código cambió desde entonces: correr node tests/sim/prepush.js de nuevo.'); process.exit(0); }
  const salida = path.join(path.dirname(ST.FILE), 'prepush_salida.log');
  const fd = fs.openSync(salida, 'a');
  const ch = spawn(process.execPath, [path.join(__dirname, 'prepush.js')], { cwd: ST.ROOT, detached: true, stdio: ['ignore', fd, fd] });
  ch.unref();
  console.log('Un reinicio del contenedor cortó la revisión previa (' + n + ' ✓). Se RELANZÓ sola y retoma donde iba (pid ' + ch.pid + '). Registro: ' + s.log + ' · veredicto al final de ' + salida);
} catch (e) {
  console.log('reanudar.js: no pude revisar la revisión previa cortada (' + (e && e.message) + ')');
}
process.exit(0);
