// Fase 2 de Bluetooth, paso 3: el gemelo del simulador de la memoria del reconector (tests/sim/link_memory.js: fallos seguidos, espera
// Full Jitter, pausa por «sin servicio», «congelado», guardado) da lo que dicen los vectores comunes con el nativo
// (tests/vectores/link_memory.json; LinkMemoryTest.kt prueba LinkMemory.kt con el mismo archivo), y sus constantes son las de LinkConf.kt.
// CONTRAPRUEBA: una memoria que olvida los fallos al quedar listo (lo de antes, M7) falla.
'use strict';
const fs = require('fs');
const path = require('path');
const V = require('../vectores/link_memory.json');
const { LinkMemory, CONF } = require('./link_memory.js');

const CAMPOS = ['n', 'why', 'nextAt', 'frozen', 'frozenUntil', 'frozenMs', 'frozenCount', 'frozenWhy', 'noService', 'noServiceUntil'];

function run(Mem) {
  const fallos = [];
  for (const caso of V.casos) {
    // el azar de los vectores: cada paso trae los números que debe gastar, en orden
    const cola = []; let deMas = 0, fijo = null;
    const azar = () => { if (fijo !== null) return fijo; if (!cola.length) { deMas++; return 0; } return cola.shift(); };
    let m = new Mem(azar);
    caso.pasos.forEach((p, i) => {
      const [name, ...a] = p.ev;
      const donde = caso.nombre.slice(0, 50) + ' #' + (i + 1) + ' ' + name;
      cola.length = 0; deMas = 0; (p.azar || []).forEach((x) => cola.push(x));
      let sale, at, ret = null;
      switch (name) {
        case 'fail': at = a[2]; ret = m.fail(a[0], a[1], at, a[3]); break;
        case 'noService': case 'halfDead': case 'shortLife': at = a[1]; ret = m[name](a[0], at, a[2]); break;
        case 'stable': at = a[2]; sale = m.stable(a[0], a[1], at); break;
        case 'alive': at = a[1]; sale = m.alive(a[0], at); break;
        case 'btOn': at = a[0]; m.btOn(); break;
        case 'mira': at = a[0]; break;
        case 'nextAt': at = a[2]; sale = a[1] === null ? m.nextAt(a[0]) : m.nextAt(a[0], a[1]); break;
        case 'shortLived': at = a[1]; sale = Mem.shortLived(a[0], at); break;
        case 'reload': {
          at = a[1];
          const txt = a.length > 2 ? m.toJson(a[0], a[2]) : m.toJson(a[0]);
          m = new Mem(azar);
          sale = a.length > 2 ? m.fromJson(txt, at, a[3]) : m.fromJson(txt, at);
          break;
        }
        case 'fromJson': at = a[1]; sale = m.fromJson(a[0], at); break;
        case 'muchos': at = a[1]; fijo = 0; for (let k = 0; k < a[0]; k++) m.fail('a:' + k.toString(16).padStart(12, '0'), 'conexion', at + k, false); fijo = null; break;
        default: fallos.push(donde + ': evento desconocido en los vectores'); return;
      }
      if (cola.length || deMas) fallos.push(donde + ': azar sin gastar ' + cola.length + ', pedido de más ' + deMas);
      if ('sale' in p && sale !== p.sale) fallos.push(donde + ': devuelve ' + JSON.stringify(sale) + ', esperado ' + JSON.stringify(p.sale));
      // lo que devuelve un fallo es la vista de ese contacto a esa hora
      if (ret && ret.nx && JSON.stringify(ret) !== JSON.stringify(m.view(ret.nx, at))) fallos.push(donde + ': lo que devuelve no es la vista del contacto');
      for (const nx of Object.keys(p.ver || {})) {
        const s = m.view(nx, at);
        for (const k of Object.keys(p.ver[nx])) {
          if (!CAMPOS.includes(k)) fallos.push(donde + ': campo desconocido en los vectores: ' + k);
          else if (s[k] !== p.ver[nx][k]) fallos.push(donde + ': ' + nx + '.' + k + ' = ' + JSON.stringify(s[k]) + ', esperado ' + JSON.stringify(p.ver[nx][k]));
        }
        // las lecturas sueltas dicen lo mismo que la vista
        if (m.isFrozen(nx, at) !== s.frozen || m.frozenUntil(nx, at) !== s.frozenUntil || m.why(nx) !== s.why || m.nextAt(nx) !== s.nextAt) fallos.push(donde + ': ' + nx + ': las lecturas sueltas no dicen lo mismo que la vista');
      }
      if (p.foto || p.fotoN != null) {
        const foto = m.snapshot(at).map((s) => s.nx);
        if (p.foto && JSON.stringify(foto) !== JSON.stringify(p.foto)) fallos.push(donde + ': recordados ' + JSON.stringify(foto) + ', esperado ' + JSON.stringify(p.foto));
        if (p.fotoN != null && foto.length !== p.fotoN) fallos.push(donde + ': recordados ' + foto.length + ', esperado ' + p.fotoN);
      }
    });
  }
  return fallos;
}

const fallos = run(LinkMemory);

// las constantes: el archivo de vectores, LinkConf.kt y el gemelo dicen lo mismo (y el gemelo no tiene ninguna de más)
const kt = fs.readFileSync(path.join(__dirname, '../../plugins/nexo-ble/android/src/main/java/com/nexo/ble/LinkConf.kt'), 'utf8');
const conf_igual = Object.keys(CONF).every((k) => k in V.conf) && Object.keys(V.conf).every((k) => {
  const mm = kt.match(new RegExp('const val ' + k + ' = ([0-9_]+)L?'));
  return mm && Number(mm[1].replace(/_/g, '')) === V.conf[k] && CONF[k] === V.conf[k];
});

// sin azar inyectado usa el del sistema (dentro del rango), y un azar fuera de [0, 1] se recorta
const m0 = new LinkMemory(); const v0 = m0.fail('nxbbbbbbbb', 'conexion', 5000, true);
const m5 = new LinkMemory(() => 5); const mN = new LinkMemory(() => NaN); const mM = new LinkMemory(() => -1);
const azar_en_rango = v0.nextAt >= 5000 && v0.nextAt <= 7000 && m5.fail('nxbbbbbbbb', 'conexion', 5000, true).nextAt === 7000
  && mN.fail('nxbbbbbbbb', 'conexion', 5000, true).nextAt === 5000 && mM.fail('nxbbbbbbbb', 'conexion', 5000, true).nextAt === 5000;

// lo guardado es JSON pequeño con su versión, y lo caducado (más de 1 h sin novedad) ni se escribe
const mg = new LinkMemory(() => 0.5);
mg.halfDead('nxbbbbbbbb', 1000000, true); mg.fail('nxcccccccc', 'conexion', 4000000, false);
const og = JSON.parse(mg.toJson(5000000));
const guardado_limpio = og.v === 1 && og.w === 5000000 && Object.keys(og.c).join() === 'nxcccccccc';

// contraprueba: una memoria que olvida al quedar listo, sin esperar los 2 min (M7: lo que pasaba antes)
class OlvidaAlConectar extends LinkMemory { stable(nx, readySince, now) { return super.stable(nx, readySince > 0 ? now - CONF.T_STABLE_MS : readySince, now); } }
const contra = run(OlvidaAlConectar);

// el JSON de los vectores es lo que sale de su fuente (tests/vectores/link_memory.gen.cjs): no se cambió uno sin el otro
const vectores_al_dia = JSON.stringify(require('../vectores/link_memory.gen.cjs')) === JSON.stringify(V);

const R = { casos: V.casos.length, pasos: V.casos.reduce((n, c) => n + c.pasos.length, 0), fallos, conf_igual, azar_en_rango, guardado_limpio, vectores_al_dia, contraprueba_falla: contra.length > 0 };
console.log('LINKMEMVEC ' + JSON.stringify(R));
process.exit(fallos.length || !conf_igual || !azar_en_rango || !guardado_limpio || !vectores_al_dia || !contra.length ? 1 : 0);
