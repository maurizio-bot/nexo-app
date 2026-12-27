// SEG-Q: el paso «Rotación de la llave (v3)» del CI, tal como está escrito en build-apk.yml, con apksigner y keytool de mentira:
//  - sin nada puesto, la APK sale como siempre;
//  - con una parte de los tres secretos, falla y no toca la APK (antes: salía sin rotar y sin error);
//  - una vez puesta la variable NEXO_APK_ROTADA=1, faltar cualquiera es un fallo: nunca vuelve a salir una firmada solo con la llave vieja;
//  - con los tres, firma y lo comprueba; si la firma no quedó como debe, falla.
// No sustituye a instalar una APK rotada en teléfonos de verdad. Uso: node llaveapk.js
'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const { spawnSync } = require('child_process');
const yml = fs.readFileSync(path.join(__dirname, '../../.github/workflows/build-apk.yml'), 'utf8').split('\n');
const i0 = yml.findIndex((l) => l.trim() === '- name: Rotación de la llave (v3)');
const i1 = yml.findIndex((l, i) => i > i0 && /^      - name:/.test(l));
const paso = yml.slice(i0, i1), ir = paso.findIndex((l) => /^ {8}run: \|/.test(l));
const guion = paso.slice(ir + 1).filter((l) => /^ {10}|^\s*$/.test(l)).map((l) => l.slice(10)).join('\n');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'llave-'));
process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }));
const bt = path.join(dir, 'sdk/build-tools/35.0.0'); fs.mkdirSync(bt, { recursive: true });
const pon = (f, s) => { fs.writeFileSync(f, '#!/bin/bash\n' + s, { mode: 0o755 }); };
pon(path.join(bt, 'apksigner'), 'if [ "$1" = sign ]; then while [ $# -gt 0 ]; do [ "$1" = --out ] && S="$2"; shift; done; echo rotada > "$S"; exit 0; fi\n' +
  'case "$*" in *"--max-sdk-version 27"*) D=aa11;; *) D=${NUEVA:-bb22};; esac; echo "Signer #1 certificate SHA-256 digest: $D"\n');
const bin = path.join(dir, 'bin'); fs.mkdirSync(bin); pon(path.join(bin, 'keytool'), 'echo "  SHA256: AA:11"\n');
const K = { NEXO_APK_KEYSTORE_BASE64: 'a2V5' }, P = { NEXO_APK_KEYSTORE_PASS: 'una-de-prueba' }, L = { NEXO_APK_LINEAGE_BASE64: 'bGlu' }, V = { NEXO_APK_ROTADA: '1' };
// [nombre, lo que hay puesto, ¿pasa?, ¿rotada?]
const C = [
  ['nada', {}, true, false], ['todo', { ...K, ...P, ...L }, true, true], ['todo_y_variable', { ...K, ...P, ...L, ...V }, true, true],
  ['solo_llave', { ...K }, false], ['solo_linaje', { ...L }, false], ['solo_clave', { ...P }, false], ['sin_linaje', { ...K, ...P }, false], ['sin_llave', { ...P, ...L }, false],
  ['sin_clave', { ...K, ...L }, false], ['variable_sin_nada', { ...V }, false], ['variable_sin_linaje', { ...K, ...P, ...V }, false], ['mal_firmada', { ...K, ...P, ...L, NUEVA: 'aa11' }, false],
];
const r = { prueba: 'llaveapk', fallos: [] };
if (i0 < 0 || i1 < 0 || ir < 0) r.fallos.push('no encuentro el paso');
// los tres secretos y la variable tienen que llegarle de GitHub
[...Object.keys({ ...K, ...P, ...L }).map((n) => n + ': ${{ secrets.' + n + ' }}'), 'NEXO_APK_ROTADA: ${{ vars.NEXO_APK_ROTADA }}'].forEach((l) => { if (!paso.some((x) => x.trim() === l)) r.fallos.push('el paso no recibe ' + l); });
C.forEach(([n, env, pasa, rotada]) => {
  const t = path.join(dir, n), rel = 'android/app/build/outputs/apk/debug/', a = path.join(t, rel, 'app-debug.apk'), b = path.join(t, rel, 'app-debug-arm64.apk');
  fs.mkdirSync(path.join(t, rel), { recursive: true }); fs.writeFileSync(a, 'vieja'); fs.writeFileSync(b, 'vieja'); fs.writeFileSync(path.join(t, 'env'), '');
  const s = spawnSync('bash', ['-e', '-c', guion], { cwd: t, encoding: 'utf8', timeout: 20000, env: Object.assign({ PATH: bin + ':' + process.env.PATH, ANDROID_HOME: path.join(dir, 'sdk'), RUNNER_TEMP: t, GITHUB_ENV: path.join(t, 'env'),
    NEXO_DEBUG_KEYSTORE: 'vieja.ks', APK64: rel + 'app-debug-arm64.apk' }, env) });
  const paso1 = s.status === 0, dice = /::error::/.test(s.stdout), rot = [a, b].every((f) => fs.readFileSync(f, 'utf8').trim() === 'rotada'), marca = /NEXO_ROTATED=1/.test(fs.readFileSync(path.join(t, 'env'), 'utf8'));
  if (paso1 !== pasa || (pasa ? rot !== rotada || marca !== rotada : !dice || marca)) r.fallos.push(n + ': salida ' + s.status + (dice ? ' con error' : ' sin error') + (rot ? ', rotada' : ', sin rotar'));
});
r.casos = C.length; r.resultado = r.fallos.length ? 'FALLO' : 'OK';
console.log('LLAVEAPK ' + JSON.stringify(r));
process.exit(r.fallos.length ? 1 : 0);
