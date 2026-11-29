// Fase 2 de Bluetooth, paso 4 (un solo escáner): el gemelo del simulador del planificador de escaneos (tests/sim/scan_plan.js) da lo
// que dicen los vectores comunes con el nativo (tests/vectores/scan_plan.json; ScanPlanTest.kt prueba ScanPlan.kt con el mismo
// archivo), sus constantes son las de LinkConf.kt y, en una tanda larga de entradas al azar (misma receta que en Kotlin), nunca
// arranca un 6.º escaneo en 30 s ni uno de fondo en el hueco del usuario, y su resumen es el apuntado en los vectores.
// CONTRAPRUEBA: un planificador que deja al fondo usar el hueco del usuario falla en los vectores y en la tanda al azar.
// Uso: node scanplanvec.js     (tras cambiar una regla A PROPÓSITO en los dos lados: «node scanplanvec.js --apunta» deja en los
// vectores el resumen nuevo de la tanda al azar; ScanPlanTest.kt tiene que dar ese mismo)
'use strict';
const fs = require('fs');
const path = require('path');
const { ScanPlan, CONF, WHO, texto } = require('./scan_plan.js');

const NOW = { request: 3, cancel: 2, failed: 2, transferencia: 2 }; // en qué argumento va la hora (si no, en el 1)

function vectores(Plan, V) {
  const fallos = [];
  for (const caso of V.casos) {
    let azar = 0.5;
    const p = new Plan(() => azar);
    caso.pasos.forEach((s, i) => {
      if (s.azar != null) azar = s.azar;
      const [name, ...args] = s.ev;
      const out = p[name](...args).map(texto);
      const donde = caso.nombre.slice(0, 50) + ' #' + (i + 1) + ' ' + name;
      if (JSON.stringify(out) !== JSON.stringify(s.act)) fallos.push(donde + ': da ' + JSON.stringify(out) + ', esperado ' + JSON.stringify(s.act));
      if (s.foto) {
        const f = p.foto(s.at != null ? s.at : s.ev[NOW[name] || 1]);
        for (const k of Object.keys(s.foto)) if (f[k] !== s.foto[k]) fallos.push(donde + ': foto.' + k + ' = ' + JSON.stringify(f[k]) + ', esperado ' + JSON.stringify(s.foto[k]));
      }
    });
  }
  return fallos;
}

// Una tanda larga de entradas sacadas de una semilla. La MISMA receta está en ScanPlanTest.kt (alAzar): si se cambia aquí, allí también.
function alAzar(Plan, semilla, pasos) {
  let x = semilla >>> 0, y = (semilla ^ 0x5bd1e995) >>> 0;
  const rnd = () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x >>> 8; };
  const p = new Plan(() => { y = (Math.imul(y, 1103515245) + 12345) >>> 0; return (y >>> 8) / 16777216; });
  let h = 2166136261;
  const mezcla = (s) => { for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } };
  const DUR = [0, 3000, 90000, 900000], HUECO = [0, 20000, 40000, 120000], COD = [1, 2, 3, 4, 5, 6, 7];
  const fallos = [], marcas = [];
  let now = 1000, wake = 0, esc = false, bt = true, sinConfirmar = false, arranques = 0, arr = [];
  const fallo = (i, t) => { if (fallos.length < 20) fallos.push('paso ' + i + ' (hora ' + now + '): ' + t); };
  const hace = (i, ev) => {
    const [name, ...args] = ev;
    // lo que sabe quien llama (para comprobar): un arranque de fuera cuenta; parar o fallar deja de escanear
    if (name === 'started') { if (sinConfirmar) sinConfirmar = false; else arr.push(now); }
    if (name === 'stopped' || (name === 'failed' && args[0] !== 1)) { esc = false; sinConfirmar = false; }
    if (name === 'failed' && args[0] === 1) sinConfirmar = false;
    if (name === 'btOff') bt = false;
    if (name === 'btOn') bt = true;
    const acts = p[name](...args);
    let arranco = false; wake = 0;
    acts.forEach((a, j) => {
      if (a.t === 'start') {
        const usuario = p.foto(now).ultimoQuien === 'USUARIO';
        const n = arr.filter((t) => now - t < 30000).length;
        if (esc) fallo(i, 'arranca con un escaneo en marcha');
        if (!bt) fallo(i, 'arranca con el Bluetooth apagado');
        if (n >= (usuario ? 5 : 4)) fallo(i, 'arranque nº ' + (n + 1) + ' en 30 s' + (usuario ? '' : ' sin ser del usuario'));
        arr.push(now); esc = true; sinConfirmar = true; arranques++; arranco = true;
      } else if (a.t === 'stop') {
        if (!esc) fallo(i, 'para sin escaneo en marcha');
        esc = false; sinConfirmar = false;
      } else if (a.t === 'extend') {
        if (!esc || a.hasta <= now) fallo(i, 'alarga sin escaneo en marcha o hacia atrás');
      } else {
        if (a.at <= now || j !== acts.length - 1) fallo(i, 'despertador en el pasado o no al final');
        wake = a.at;
      }
    });
    const f = p.foto(now);
    if (f.escaneando !== esc) fallo(i, 'la foto dice escaneando=' + f.escaneando);
    mezcla(ev.join(',') + '>' + acts.map(texto).join(' ') + '|' + [f.en30, f.max30, f.porHora, f.ultimoQuien, f.ultimoArranque, f.bloqueado ? 1 : 0, f.bloqueadoHasta, f.motivo,
      f.escaneando ? 1 : 0, f.filtrado ? 1 : 0, f.hasta, f.piden, f.deseos, f.ocultos, f.transferencia ? 1 : 0].join(',') + '\n');
    return arranco;
  };
  for (let i = 0; i < pasos; i++) {
    const k = rnd() % 100, antes = now;
    now += 1 + (rnd() % 4000);
    let ev;
    if (k < 25) { if (k < 15 && wake > antes) now = wake; ev = ['tick', now]; }
    else if (k < 40) ev = ['request', 'USUARIO', DUR[rnd() % 4], now, 0, rnd() % 2 === 0];
    else if (k < 47) ev = ['request', 'PRESENCIA', 0, now];
    else if (k < 57) ev = ['request', 'DESEO', 0, now];
    else if (k < 65) ev = ['request', 'OCULTO', 0, now, HUECO[rnd() % 4]];
    else if (k < 72) ev = ['request', 'PUENTE', 0, now];
    else if (k < 80) ev = ['cancel', WHO[rnd() % 5], now];
    else if (k < 85) ev = ['started', now];
    else if (k < 88) ev = ['stopped', now];
    else if (k < 93) ev = ['failed', COD[rnd() % 7], now];
    else if (k < 96) ev = ['transferencia', rnd() % 2 === 0, now];
    else if (k < 97) ev = ['btOff', now];
    else if (k < 99) ev = ['btOn', now];
    else { // el reloj salta hacia atrás (quien comprueba corre sus horas igual)
      const d = rnd() % 120000;
      if (now - d >= 1000) { now -= d; arr = arr.map((t) => t - d); }
      ev = ['tick', now];
    }
    if (hace(i, ev) && rnd() % 5 !== 0) { now += rnd() % 20; hace(i, ['started', now]); } // casi siempre, Android confirma el arranque
    if ((i + 1) % Math.max(1, Math.floor(pasos / 10)) === 0) marcas.push(h);
  }
  return { hash: h, marcas, fallos, arranques };
}

module.exports = { vectores, alAzar };

if (require.main === module) {
  const V = require('../vectores/scan_plan.json');
  const fallos = vectores(ScanPlan, V);
  // las constantes: el archivo de vectores y LinkConf.kt dicen lo mismo que el gemelo
  const kt = fs.readFileSync(path.join(__dirname, '../../plugins/nexo-ble/android/src/main/java/com/nexo/ble/LinkConf.kt'), 'utf8');
  const conf_igual = Object.keys(CONF).length === Object.keys(V.conf).length && Object.keys(V.conf).every((k) => {
    const m = kt.match(new RegExp('const val ' + k + ' = ([0-9_]+)L?'));
    return m && Number(m[1].replace(/_/g, '')) === V.conf[k] && CONF[k] === V.conf[k];
  });
  // al azar: sin romper ninguna regla y con el mismo resumen que apuntan los vectores (el que también saca Kotlin)
  const az = alAzar(ScanPlan, V.al_azar.semilla, V.al_azar.pasos);
  if (process.argv.includes('--apunta')) {
    const f = path.join(__dirname, '../vectores/scan_plan.json');
    const nuevo = JSON.stringify({ semilla: V.al_azar.semilla, pasos: V.al_azar.pasos, hash: az.hash, marcas: az.marcas });
    fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace(/"al_azar": \{.*\}/, '"al_azar": ' + nuevo));
    console.log('SCANPLANVEC apuntado el resumen del gemelo (' + az.hash + '): ScanPlanTest.kt debe dar el mismo');
    process.exit(az.fallos.length ? 1 : 0);
  }
  const marca = az.marcas.findIndex((m, i) => m !== V.al_azar.marcas[i]);
  const azar_igual = az.hash === V.al_azar.hash && marca < 0;
  // contraprueba: un planificador que deja al fondo usar el hueco reservado al usuario
  class FondoEnElHueco extends ScanPlan { _cuando(usuario, now) { return super._cuando(true, now); } }
  const contra = vectores(FondoEnElHueco, V), contraAz = alAzar(FondoEnElHueco, V.al_azar.semilla, V.al_azar.pasos);

  const R = {
    casos: V.casos.length, pasos: V.casos.reduce((n, c) => n + c.pasos.length, 0), fallos: fallos.slice(0, 12), conf_igual,
    azar_pasos: V.al_azar.pasos, azar_arranques: az.arranques, azar_fallos: az.fallos, azar_igual,
    contraprueba_falla: contra.length > 0 && contraAz.fallos.length > 0,
  };
  if (!azar_igual) R.azar_primera_marca_distinta = marca;
  console.log('SCANPLANVEC ' + JSON.stringify(R));
  process.exit(fallos.length || !conf_igual || az.fallos.length || !azar_igual || !R.contraprueba_falla ? 1 : 0);
}
