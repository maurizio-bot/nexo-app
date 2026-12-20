// F1 E2 (CAMBIOS 5009bf8 / CONF m1–m2): roja ESTÁTICA que no depende de Gradle (la zona deja pasar «KOTLIN SIN COMPILAR» sin red y la roja de
// JVM salía verde). El código nativo debe: (m1) NO dejar que una escritura con acuse de enlace entre a LinkFsm (sin txAck en LinkFsm ni
// LinkHost.txAck en PluginGatt), (m2) tener LinkFsm.lpInFlight + el wakelock con tope LpWakeTope (LpWakeTope.kt).
'use strict';
const fs = require('fs');
const path = require('path');
const D = path.join(__dirname, '../../plugins/nexo-ble/android/src/main/java/com/nexo/ble');
const leer = (f) => { try { return fs.readFileSync(path.join(D, f), 'utf8'); } catch (e) { return ''; } };
const fallos = [];
const ok = (c, m) => { if (!c) fallos.push(m); };
ok(!/\btxAck\b/.test(leer('LinkFsm.kt')), 'm1: LinkFsm.txAck sigue');
ok(!/\btxAck\b/.test(leer('LinkCore.kt')), 'm1: LinkCore.txAck sigue');
ok(!/LinkHost\.txAck/.test(leer('PluginGatt.kt')), 'm1: PluginGatt llama LinkHost.txAck');
ok(/fun lpInFlight\(\)/.test(leer('LinkFsm.kt')), 'm2: falta LinkFsm.lpInFlight');
ok(/lpInFlight\(\)/.test(leer('LinkHost.kt')) && /awake/.test(leer('LinkHost.kt')), 'm2: LinkHost no avisa awake con lpInFlight');
ok(/MAX_POR_HORA/.test(leer('LpWakeTope.kt')), 'm2: falta LpWakeTope con tope por hora');
ok(/nexo:lp/.test(leer('PluginAwake.kt')), 'm2: falta el wakelock «nexo:lp»');
console.log('LPESTATICO ' + JSON.stringify({ prueba: 'lp_estatico', resultado: fallos.length ? 'FALLO' : 'OK', fallos }));
process.exit(fallos.length ? 1 : 0);
