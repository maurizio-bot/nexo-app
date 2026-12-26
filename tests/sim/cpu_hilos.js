'use strict';
const fs = require('fs'), HZ = 100;
// CPU por hilo de un navegador entero (todos sus procesos), en segundos
function hilos(pid) {
  const hijos = {}, m = {};
  for (const d of fs.readdirSync('/proc')) if (/^\d+$/.test(d)) { try { const s = fs.readFileSync('/proc/' + d + '/stat', 'utf8'); const p = s.slice(s.lastIndexOf(')') + 2).split(' ')[1]; (hijos[p] = hijos[p] || []).push(d); } catch (e) {} }
  const anda = (p) => { let cmd = ''; try { cmd = fs.readFileSync('/proc/' + p + '/cmdline', 'utf8'); } catch (e) {} const tipo = (/--type=([\w-]+)/.exec(cmd) || [0, 'navegador'])[1];
    try { for (const t of fs.readdirSync('/proc/' + p + '/task')) { const s = fs.readFileSync('/proc/' + p + '/task/' + t + '/stat', 'utf8'), n = s.slice(s.indexOf('(') + 1, s.lastIndexOf(')')).replace(/\d+$/, ''), c = s.slice(s.lastIndexOf(')') + 2).split(' '); const k = tipo + '/' + n; m[k] = (m[k] || 0) + (Number(c[11]) + Number(c[12])) / HZ; } } catch (e) {}
    (hijos[p] || []).forEach(anda); };
  anda(String(pid)); return m;
}
module.exports = { hilos };
