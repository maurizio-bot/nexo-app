// Estado de la revisión previa que sobrevive a un reinicio del contenedor (dueño 07-12). Lo usan prepush.js y reanudar.js.
// Vive en tests/sim/builds/ (no se sube a git; el disco sí sobrevive al reinicio, los procesos no).
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execSync } = require('child_process');

const SIM = __dirname;
const ROOT = path.resolve(SIM, '../..');
const DIR = path.join(SIM, 'builds');
const FILE = path.join(DIR, 'prepush_estado.json');

// Llave del código que se revisa: HEAD + cambios sin confirmar + archivos nuevos (su contenido). Mismo código = misma llave.
function llave() {
  const sh = (c) => execSync(c, { cwd: ROOT, encoding: 'buffer', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 256 * 1024 * 1024 });
  const h = crypto.createHash('sha1');
  h.update(sh('git rev-parse HEAD'));
  h.update(sh('git diff HEAD --binary'));
  const nuevos = sh('git ls-files --others --exclude-standard').toString().split('\n').filter(Boolean).sort();
  for (const f of nuevos) { h.update(f); try { h.update(fs.readFileSync(path.join(ROOT, f))); } catch (e) { /* borrado entretanto */ } }
  return h.digest('hex');
}
const boot = () => { try { return fs.readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim(); } catch (e) { return ''; } };
const leer = () => { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (e) { return null; } };
function escribir(o) { fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(FILE + '.tmp', JSON.stringify(o, null, 1)); fs.renameSync(FILE + '.tmp', FILE); }
const logDe = (k) => { fs.mkdirSync(DIR, { recursive: true }); return path.join(DIR, 'prepush_' + k.slice(0, 12) + '.log'); };
const pasadas = (log) => { try { return fs.readFileSync(log, 'utf8').split('\n').filter((l) => /^✓ .* \(\d+ s\)$/.test(l)).length; } catch (e) { return 0; } };
const vivo = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return false; } };

module.exports = { llave, boot, leer, escribir, logDe, pasadas, vivo, FILE, ROOT };
