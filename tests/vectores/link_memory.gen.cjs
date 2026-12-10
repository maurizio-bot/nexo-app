// De aquí sale tests/vectores/link_memory.json (los vectores comunes de la memoria del reconector: LinkMemory.kt y su gemelo).
// PORQUÉ este archivo: el JSON tiene miles de líneas; aquí cada paso es UNA línea con su comentario, y cambiar o añadir un caso es barato.
// Los resultados esperados están ESCRITOS A MANO desde la especificación (docs/PLAN_BLUETOOTH_28-11.md §5.3), NO calculados con el
// gemelo: así los vectores prueban a los dos (Kotlin y gemelo) contra la especificación.
// Tras cambiar algo:  node tests/vectores/link_memory.gen.cjs   (reescribe el JSON; linkmemvec.js falla si uno y otro no dicen lo mismo)
'use strict';
const fs = require('fs');
const path = require('path');
const T0 = 10000000, H = 3600000;
const B = 'nxbbbbbbbb', C = 'nxcccccccc', D = 'nxdddddddd', E = 'nxeeeeeeee', F = 'nxffffffff';
const casos = [];
const caso = (nombre, pasos) => casos.push({ nombre, pasos });
// paso: evento, azar que consume, y lo esperado
const p = (ev, azar, extra) => Object.assign({ ev }, azar ? { azar } : {}, extra || {});
const ver = (o) => ({ ver: o });

// ───────────────────────────── espera Full Jitter ─────────────────────────────
caso('Full Jitter CON prisa: azar(0, min(60 s, 1 s · 2^n)); n cuenta el fallo que acaba de pasar', [
  p(['fail', B, 'conexion', T0, true], [0.5], ver({ [B]: { n: 1, why: 'conexion', nextAt: T0 + 1000, frozen: false, frozenUntil: 0, frozenCount: 0, noService: 0, noServiceUntil: 0 } })),
  p(['fail', B, 'conexion', T0 + 2000, true], [0.5], ver({ [B]: { n: 2, nextAt: T0 + 4000 } })),
  p(['fail', B, 'conexion', T0 + 5000, true], [0.25], ver({ [B]: { n: 3, nextAt: T0 + 7000 } })),
  p(['fail', B, 'conexion', T0 + 8000, true], [0.75], ver({ [B]: { n: 4, nextAt: T0 + 20000 } })),
  p(['fail', B, 'conexion', T0 + 21000, true], [0.5], ver({ [B]: { n: 5, nextAt: T0 + 37000 } })),
  p(['fail', B, 'conexion', T0 + 40000, true], [0.5], ver({ [B]: { n: 6, nextAt: T0 + 70000 } })),          // 2^6 = 64 s → tope 60 s
  p(['fail', B, 'conexion', T0 + 80000, true], [0.999], ver({ [B]: { n: 7, nextAt: T0 + 80000 + 59940 } })),
  p(['fail', B, 'conexion', T0 + 140000, true], [0], ver({ [B]: { n: 8, nextAt: T0 + 140000 } })),          // azar 0 = sin espera
  p(['fail', B, 'conexion', T0 + 150000, true], [1], ver({ [B]: { n: 9, nextAt: T0 + 210000, frozen: false } })), // azar 1 = el tope entero
  p(['nextAt', B, false, T0 + 150000], null, { sale: T0 + 450000 }),                                           // sin prisa serían 5 min
]);
caso('Full Jitter SIN prisa: tope 5 min; si la prisa llega durante la espera, se acorta al tope de 60 s (mismo sorteo)', [
  p(['fail', B, 'a_medias', T0, false], [0.5], ver({ [B]: { n: 1, why: 'a_medias', nextAt: T0 + 1000 } })),
  p(['fail', B, 'a_medias', T0 + 2000, false], [0.5], ver({ [B]: { n: 2, nextAt: T0 + 4000 } })),
  p(['fail', B, 'a_medias', T0 + 5000, false], [0.5], ver({ [B]: { n: 3, nextAt: T0 + 9000 } })),
  p(['fail', B, 'a_medias', T0 + 10000, false], [0.5], ver({ [B]: { n: 4, nextAt: T0 + 18000 } })),
  p(['fail', B, 'a_medias', T0 + 20000, false], [0.5], ver({ [B]: { n: 5, nextAt: T0 + 36000 } })),
  p(['fail', B, 'a_medias', T0 + 40000, false], [0.5], ver({ [B]: { n: 6, nextAt: T0 + 72000 } })),          // 64 s · 0,5 (con prisa serían 30 s)
  p(['nextAt', B, true, T0 + 40000], null, { sale: T0 + 70000 }),
  p(['fail', B, 'a_medias', T0 + 80000, false], [0.5], ver({ [B]: { n: 7, nextAt: T0 + 144000 } })),
  p(['fail', B, 'a_medias', T0 + 150000, false], [0.25], ver({ [B]: { n: 8, nextAt: T0 + 214000 } })),
  p(['fail', B, 'a_medias', T0 + 220000, false], [0.5], ver({ [B]: { n: 9, nextAt: T0 + 370000 } })),        // 2^9 = 512 s → tope 300 s
  p(['nextAt', B, true, T0 + 220000], null, { sale: T0 + 250000 }),
  p(['nextAt', B, false, T0 + 220000], null, { sale: T0 + 370000 }),
  p(['nextAt', B, null, T0 + 220000], null, { sale: T0 + 370000 }),                                            // sin decir: la prisa que había al fallar
  p(['fail', B, 'a_medias', T0 + 400000, false], [1], ver({ [B]: { n: 10, nextAt: T0 + 700000, why: 'a_medias', frozen: false } })),
  p(['nextAt', C, null, T0 + 400000], null, { sale: 0 }),                                                      // de quien no se sabe nada: sin espera
]);

// ───────────────────────────── n solo se borra con «listo» estable ─────────────────────────────
caso('M7: los fallos NO se borran al conectar ni al quedar listo; SÍ tras 2 min de listo estable', [
  p(['fail', B, 'conexion', T0, true], [0.5], ver({ [B]: { n: 1 } })),
  p(['halfDead', B, T0 + 3000, true], [0.5], ver({ [B]: { n: 2, why: 'medio_muerto', nextAt: T0 + 5000 } })),
  p(['stable', B, T0 + 10000, T0 + 10000], null, Object.assign({ sale: false }, ver({ [B]: { n: 2, why: 'medio_muerto' } }))),   // acaba de quedar listo
  p(['stable', B, T0 + 10000, T0 + 129999], null, Object.assign({ sale: false }, ver({ [B]: { n: 2 } }))),                       // 1 ms antes de los 2 min
  p(['stable', B, T0 + 10000, T0 + 130000], null, Object.assign({ sale: true }, ver({ [B]: { n: 0, why: '', nextAt: 0 } }), { foto: [] })),
  p(['stable', B, T0 + 10000, T0 + 131000], null, { sale: false }),                                                               // ya no había nada que olvidar
  p(['fail', B, 'conexion', T0 + 200000, true], [0.5], ver({ [B]: { n: 1, nextAt: T0 + 201000 } })),                              // empieza de cero
  p(['stable', B, 0, T0 + 999999], null, Object.assign({ sale: false }, ver({ [B]: { n: 1 } }))),                                // sin enlace listo no hay «estable»
  p(['stable', C, T0, T0 + 500000], null, { sale: false }),
]);

// ───────────────────────────── sin servicio (B16) ─────────────────────────────
caso('Sin servicio (B16): al 4.º seguido, pausa de 30 s que se dobla hasta 10 min; tras una pausa larga la racha sigue (3063) y caduca 10 min después del FIN de la pausa', [
  p(['noService', B, T0, false], [0], ver({ [B]: { n: 1, why: 'sin_servicio', noService: 1, noServiceUntil: 0, nextAt: T0 } })),
  p(['noService', B, T0 + 1000, false], [0], ver({ [B]: { noService: 2, noServiceUntil: 0 } })),
  p(['noService', B, T0 + 2000, false], [0], ver({ [B]: { noService: 3, noServiceUntil: 0, nextAt: T0 + 2000 } })),
  p(['noService', B, T0 + 3000, false], [0], ver({ [B]: { n: 4, noService: 4, noServiceUntil: T0 + 33000, nextAt: T0 + 33000, frozen: false } })),
  p(['noService', B, T0 + 34000, false], [0], ver({ [B]: { noService: 5, noServiceUntil: T0 + 94000 } })),
  p(['noService', B, T0 + 95000, false], [0], ver({ [B]: { noService: 6, noServiceUntil: T0 + 215000 } })),
  p(['noService', B, T0 + 216000, false], [0], ver({ [B]: { noService: 7, noServiceUntil: T0 + 456000 } })),
  p(['noService', B, T0 + 457000, false], [0], ver({ [B]: { noService: 8, noServiceUntil: T0 + 937000 } })),
  p(['noService', B, T0 + 938000, false], [0], ver({ [B]: { noService: 9, noServiceUntil: T0 + 1538000 } })),      // 960 s → tope 10 min
  p(['noService', B, T0 + 1539000, false], [0], ver({ [B]: { n: 10, noService: 10, noServiceUntil: T0 + 2139000, nextAt: T0 + 2139000 } })),
  p(['mira', T0 + 2139000], null, ver({ [B]: { noService: 10, noServiceUntil: 0 } })),                             // acabó la pausa; la racha sigue
  p(['noService', B, T0 + 2199000, false], [0], ver({ [B]: { noService: 11, noServiceUntil: T0 + 2799000 } })),   // 1 min después del fin (11 min tras el último): vuelve a pausar 10 min en el acto
  p(['mira', T0 + 3399000], null, ver({ [B]: { noService: 11 } })),                                                // 10 min justos tras el fin: aún cuenta
  p(['mira', T0 + 3399001], null, ver({ [B]: { noService: 0, n: 11 } })),                                          // caducó la racha (los fallos seguidos no)
  p(['noService', B, T0 + 3399001, false], [0], ver({ [B]: { n: 12, noService: 1, noServiceUntil: 0, nextAt: T0 + 3399001 } })),
]);
caso('Sin servicio: una racha sin pausa caduca a los 10 min del último; un fallo de otro tipo ni la corta ni la sube', [
  p(['noService', B, T0, false], [0], ver({ [B]: { noService: 1 } })),
  p(['fail', B, 'conexion', T0 + 1000, false], [0], ver({ [B]: { n: 2, noService: 1, why: 'conexion' } })),
  p(['noService', B, T0 + 2000, false], [0], ver({ [B]: { n: 3, noService: 2 } })),
  p(['noService', B, T0 + 602000, false], [0], ver({ [B]: { noService: 3, noServiceUntil: 0 } })),                 // 10 min justos: sigue
  p(['noService', B, T0 + 1202001, false], [0], ver({ [B]: { n: 5, noService: 1, noServiceUntil: 0 } })),          // 10 min y 1 ms: de cero
]);
caso('Sin servicio: se espera lo MAYOR de la espera sorteada y la pausa; no se borra al quedar listo, sí con listo estable', [
  p(['fail', B, 'conexion', T0, false], [0]), p(['fail', B, 'conexion', T0 + 1000, false], [0]), p(['fail', B, 'conexion', T0 + 2000, false], [0]),
  p(['fail', B, 'conexion', T0 + 3000, false], [0]), p(['fail', B, 'conexion', T0 + 4000, false], [0], ver({ [B]: { n: 5 } })),
  p(['noService', B, T0 + 5000, false], [0]), p(['noService', B, T0 + 6000, false], [0]), p(['noService', B, T0 + 7000, false], [0], ver({ [B]: { n: 8, noService: 3 } })),
  p(['noService', B, T0 + 8000, false], [0.5], ver({ [B]: { n: 9, noService: 4, noServiceUntil: T0 + 38000, nextAt: T0 + 158000 } })),  // sorteada 150 s > pausa 30 s
  p(['nextAt', B, true, T0 + 8000], null, { sale: T0 + 38000 }),                                                                       // con prisa: sorteada 30 s = pausa 30 s
  p(['stable', B, T0 + 10000, T0 + 20000], null, Object.assign({ sale: false }, ver({ [B]: { noService: 4, noServiceUntil: T0 + 38000 } }))),
  p(['stable', B, T0 + 10000, T0 + 130000], null, Object.assign({ sale: true }, ver({ [B]: { n: 0, noService: 0, noServiceUntil: 0, nextAt: 0 } }))),
]);

// ───────────────────────────── congelado ─────────────────────────────
caso('Congelado: 3 «medio muerto» en 10 min → 2 min sin intentos (dueño 28-11: pausas de 2 a 10 min); al acabar queda «a prueba» 30 min', [
  p(['halfDead', B, T0, true], [0.5], ver({ [B]: { n: 1, why: 'medio_muerto', nextAt: T0 + 1000, frozen: false, frozenCount: 0 } })),
  p(['halfDead', B, T0 + 60000, true], [0.5], ver({ [B]: { n: 2, nextAt: T0 + 62000, frozen: false } })),
  p(['halfDead', B, T0 + 120000, true], [0.5, 0.5], ver({ [B]: { n: 3, why: 'medio_muerto', frozen: true, frozenUntil: T0 + 240000, frozenMs: 120000, frozenCount: 1, frozenWhy: 'medio_muerto', nextAt: T0 + 240000 } })),
  p(['mira', T0 + 239999], null, ver({ [B]: { frozen: true, frozenUntil: T0 + 240000 } })),
  p(['mira', T0 + 240000], null, ver({ [B]: { frozen: false, frozenUntil: 0, frozenCount: 1, frozenMs: 120000, frozenWhy: 'medio_muerto', nextAt: T0 + 240000, n: 3 } })),
  p(['mira', T0 + 2040000], null, ver({ [B]: { frozenCount: 1 } })),                                           // 30 min justos: sigue a prueba
  p(['mira', T0 + 2040001], null, ver({ [B]: { frozenCount: 0, frozenWhy: '', frozenMs: 0, n: 3 } })),         // pasó la media hora sin recaer
]);
caso('Congelado: tres en MÁS de 10 min no congelan; a 10 min justos sí', [
  p(['halfDead', B, T0, false], [0]),
  p(['halfDead', B, T0 + 300000, false], [0]),
  p(['halfDead', B, T0 + 600001, false], [0], ver({ [B]: { n: 3, frozen: false, frozenCount: 0 } })),          // el primero quedó a 10 min y 1 ms
  p(['halfDead', B, T0 + 900000, false], [0, 0.5], ver({ [B]: { n: 4, frozen: true, frozenUntil: T0 + 1020000, frozenCount: 1 } })), // el de +300 s está a 10 min justos
]);
caso('Congelado: «vida corta» congela igual, pero las dos cuentas van APARTE (2 + 2 no congelan; la 3.ª vida corta sí)', [
  p(['halfDead', B, T0, false], [0]),
  p(['shortLife', B, T0 + 10000, false], [0], ver({ [B]: { n: 2, why: 'vida_corta' } })),
  p(['halfDead', B, T0 + 20000, false], [0]),
  p(['shortLife', B, T0 + 30000, false], [0], ver({ [B]: { n: 4, frozen: false, frozenCount: 0 } })),
  p(['shortLife', B, T0 + 40000, false], [0, 0], ver({ [B]: { n: 5, frozen: true, frozenUntil: T0 + 136000, frozenMs: 96000, frozenWhy: 'vida_corta', frozenCount: 1 } })), // azar 0 = −20 %: 1,6 min
]);
caso('Congelado: el azar es ±20 % (2 min → de 1,6 a 2,4)', [
  p(['shortLife', C, T0, false], [0]), p(['shortLife', C, T0 + 1000, false], [0]),
  p(['shortLife', C, T0 + 2000, false], [0, 1], ver({ [C]: { frozen: true, frozenUntil: T0 + 146000, frozenMs: 144000 } })),
  p(['halfDead', B, T0, false], [0]), p(['halfDead', B, T0 + 1000, false], [0]),
  p(['halfDead', B, T0 + 2000, false], [0, 0.25], ver({ [B]: { frozen: true, frozenUntil: T0 + 110000, frozenMs: 108000 } })),
]);
caso('Recaída: al salir, UN solo medio muerto o vida corta antes de 30 min vuelve a congelar más: 2 → 5 → 10 → 10 (como mucho; dueño 28-11); pasados los 30 min se empieza de nuevo', [
  p(['halfDead', B, T0, true], [0]),
  p(['halfDead', B, T0 + 30000, true], [0]),
  p(['halfDead', B, T0 + 60000, true], [0, 0.5], ver({ [B]: { n: 3, frozen: true, frozenUntil: T0 + 180000, frozenMs: 120000, frozenCount: 1 } })),
  p(['halfDead', B, T0 + 185000, true], [0, 0.5], ver({ [B]: { n: 4, frozen: true, frozenUntil: T0 + 485000, frozenMs: 300000, frozenCount: 2 } })),
  p(['halfDead', B, T0 + 486000, true], [0, 0.5], ver({ [B]: { n: 5, frozen: true, frozenUntil: T0 + 1086000, frozenMs: 600000, frozenCount: 3 } })),
  p(['shortLife', B, T0 + 1087000, true], [0, 0.5], ver({ [B]: { n: 6, frozen: true, frozenUntil: T0 + 1687000, frozenMs: 600000, frozenCount: 4, frozenWhy: 'vida_corta' } })),
  p(['halfDead', B, T0 + 1688000, true], [0, 1], ver({ [B]: { n: 7, frozen: true, frozenUntil: T0 + 2288000, frozenMs: 600000, frozenCount: 5, frozenWhy: 'medio_muerto' } })), // 10 min + 20 % → se queda en 10
  p(['halfDead', B, T0 + 4088000, true], [0, 0], ver({ [B]: { n: 8, frozen: true, frozenUntil: T0 + 4568000, frozenMs: 480000, frozenCount: 6 } })),                          // a 30 min justos de salir: recae (10 min − 20 % = 8)
  p(['halfDead', B, T0 + 6368001, true], [0], ver({ [B]: { n: 9, frozen: false, frozenCount: 0, frozenUntil: 0 } })),                                                           // 30 min y 1 ms: ya no es recaída
  p(['halfDead', B, T0 + 6378001, true], [0], ver({ [B]: { frozen: false } })),
  p(['halfDead', B, T0 + 6388001, true], [0, 0.5], ver({ [B]: { n: 11, frozen: true, frozenUntil: T0 + 6508001, frozenMs: 120000, frozenCount: 1 } })),                         // de nuevo 3 en 10 min → 2 min
]);
caso('Evidencia de vida: saca del congelado ya; no borra los fallos ni la espera sorteada; sigue «a prueba»', [
  p(['halfDead', B, T0, true], [0]),
  p(['halfDead', B, T0 + 30000, true], [0]),
  p(['halfDead', B, T0 + 60000, true], [0.875, 0.5], ver({ [B]: { n: 3, frozen: true, frozenUntil: T0 + 180000, nextAt: T0 + 180000 } })),
  p(['alive', C, T0 + 61000], null, { sale: false }),                                                                                     // de otro contacto: nada
  p(['alive', B, T0 + 61000], null, Object.assign({ sale: true }, ver({ [B]: { n: 3, frozen: false, frozenUntil: 0, frozenCount: 1, frozenMs: 1000, nextAt: T0 + 67000, why: 'medio_muerto' } }))),
  p(['alive', B, T0 + 62000], null, { sale: false }),                                                                                     // ya no estaba congelado
  p(['halfDead', B, T0 + 100000, true], [0.5, 0.5], ver({ [B]: { n: 4, frozen: true, frozenUntil: T0 + 400000, frozenCount: 2, frozenMs: 300000 } })), // recae a prueba: 5 min
  p(['alive', B, T0 + 200000], null, Object.assign({ sale: true }, ver({ [B]: { frozen: false, frozenCount: 2, frozenMs: 100000, n: 4 } }))),
  p(['stable', B, T0 + 201000, T0 + 321000], null, Object.assign({ sale: true }, ver({ [B]: { n: 0, frozenCount: 0, nextAt: 0 } }))),     // verificó y aguantó 2 min: todo olvidado
  p(['halfDead', B, T0 + 400000, true], [0], ver({ [B]: { n: 1, frozen: false, frozenCount: 0 } })),
]);
caso('Un fallo estando congelado (intento a mano o entrante que falla) sube los fallos y no toca la congelación', [
  p(['shortLife', B, T0, false], [0]), p(['shortLife', B, T0 + 10000, false], [0]),
  p(['shortLife', B, T0 + 20000, false], [0, 0.5], ver({ [B]: { n: 3, frozen: true, frozenUntil: T0 + 140000 } })),
  p(['halfDead', B, T0 + 100000, true], [0.5], ver({ [B]: { n: 4, why: 'medio_muerto', frozen: true, frozenUntil: T0 + 140000, frozenCount: 1, frozenWhy: 'vida_corta', nextAt: T0 + 140000 } })),
  p(['fail', B, 'conexion', T0 + 110000, true], [0], ver({ [B]: { n: 5, frozen: true, frozenUntil: T0 + 140000, frozenCount: 1 } })),
  p(['halfDead', B, T0 + 630000, true], [0, 0.5], ver({ [B]: { n: 6, frozen: true, frozenUntil: T0 + 930000, frozenCount: 2, frozenWhy: 'medio_muerto' } })),
]);

// ───────────────────────────── Bluetooth encendido, contactos, tamaño ─────────────────────────────
caso('Al encender el Bluetooth toda la memoria vuelve a 0', [
  p(['halfDead', B, T0, true], [0]), p(['halfDead', B, T0 + 1000, true], [0]), p(['halfDead', B, T0 + 2000, true], [0, 0.5]),
  p(['noService', C, T0, false], [0]), p(['noService', C, T0 + 1000, false], [0]), p(['noService', C, T0 + 2000, false], [0]), p(['noService', C, T0 + 3000, false], [0]),
  p(['fail', D, 'identidad', T0 + 4000, true], [0.5], Object.assign(ver({ [B]: { frozen: true, n: 3 }, [C]: { noService: 4, noServiceUntil: T0 + 33000 }, [D]: { n: 1, why: 'identidad', nextAt: T0 + 5000 } }), { foto: [B, C, D] })),
  p(['btOn', T0 + 5000], null, Object.assign(ver({ [B]: { n: 0, frozen: false, frozenUntil: 0, frozenCount: 0, nextAt: 0 }, [C]: { n: 0, noService: 0, noServiceUntil: 0, nextAt: 0 }, [D]: { n: 0, why: '' } }), { foto: [] })),
  p(['halfDead', B, T0 + 6000, true], [0], ver({ [B]: { n: 1, frozen: false } })),
]);
caso('Cada contacto su memoria; la clave se normaliza; sin contacto no se apunta nada; un tipo desconocido cuenta como «conexión»', [
  p(['fail', ' NXBBBBBBBB ', 'conexion', T0, true], [0.5], ver({ [B]: { n: 1, nextAt: T0 + 1000 } })),
  p(['fail', C, 'identidad', T0 + 1000, false], [0.5], ver({ [B]: { n: 1 }, [C]: { n: 1, why: 'identidad', nextAt: T0 + 2000, frozen: false } })),
  p(['fail', '', 'conexion', T0 + 1500, true], null, { foto: [B, C] }),
  p(['fail', B, 'raro', T0 + 2000, true], [0.5], ver({ [B]: { n: 2, why: 'conexion', nextAt: T0 + 4000 } })),
  p(['fail', 'a:aabbccddee01', 'a_medias', T0 + 3000, false], [0], Object.assign(ver({ 'a:aabbccddee01': { n: 1, why: 'a_medias' } }), { foto: ['a:aabbccddee01', B, C] })),
]);
caso('La memoria no crece sin fin: con 300 contactos recordados, uno más saca al de novedad más vieja', [
  p(['muchos', 300, T0], null, { fotoN: 300 }),
  p(['fail', B, 'conexion', T0 + 1000, true], [0], Object.assign(ver({ 'a:000000000000': { n: 0 }, 'a:000000000001': { n: 1 }, 'a:00000000012b': { n: 1 }, [B]: { n: 1 } }), { fotoN: 300 })),
  p(['fail', C, 'conexion', T0 + 1001, true], [0], Object.assign(ver({ 'a:000000000001': { n: 0 }, 'a:000000000002': { n: 1 }, [B]: { n: 1 }, [C]: { n: 1 } }), { fotoN: 300 })),
]);
caso('«Vida corta» = un enlace listo que cae antes de 1 min', [
  p(['shortLived', T0, T0 + 59999], null, { sale: true }),
  p(['shortLived', T0, T0 + 60000], null, { sale: false }),
  p(['shortLived', 0, T0], null, { sale: false }),
  p(['shortLived', 0, 30000], null, { sale: false }),                                                          // sin enlace listo no hay «vida corta»
]);

// ───────────────────────────── caducidad y guardado ─────────────────────────────
caso('En el proceso: 1 h sin novedad de un contacto y lo suyo se olvida (un congelado, 1 h después de acabar)', [
  p(['fail', B, 'conexion', T0, false], [0]),
  p(['fail', B, 'conexion', T0 + 1000, false], [0], ver({ [B]: { n: 2 } })),
  p(['fail', B, 'conexion', T0 + 1000 + H, false], [0], ver({ [B]: { n: 3 } })),                               // 1 h justa: sigue
  p(['fail', B, 'conexion', T0 + 1000 + 2 * H + 1, false], [0], ver({ [B]: { n: 1 } })),                       // 1 h y 1 ms: de cero
  p(['halfDead', C, T0, false], [0]), p(['halfDead', C, T0 + 1000, false], [0]),
  p(['halfDead', C, T0 + 2000, false], [0, 0.5], ver({ [C]: { n: 3, frozen: true, frozenUntil: T0 + 122000 } })),
  p(['mira', T0 + 122000 + H], null, ver({ [C]: { n: 3, frozen: false, frozenCount: 0 } })),
  p(['mira', T0 + 122000 + H + 1], null, ver({ [C]: { n: 0, why: '' } })),
  // una pausa por «sin servicio» también cuenta como novedad hasta que acaba
  p(['noService', D, T0, false], [0]), p(['noService', D, T0 + 1000, false], [0]), p(['noService', D, T0 + 2000, false], [0]),
  p(['noService', D, T0 + 3000, false], [0], ver({ [D]: { n: 4, noServiceUntil: T0 + 33000 } })),
  p(['mira', T0 + 3000 + H + 1], null, ver({ [D]: { n: 4 } })),                                                // 1 h tras el fallo, pero la pausa acabó hace menos
  p(['mira', T0 + 33000 + H], null, ver({ [D]: { n: 4 } })),
  p(['mira', T0 + 33000 + H + 1], null, ver({ [D]: { n: 0 } })),
  // la foto tampoco enseña lo caducado (B: su última novedad fue en T0 + 1 s + 2 h + 1 ms)
  p(['mira', T0 + 1000 + 3 * H + 1], null, { foto: [B] }),
  p(['mira', T0 + 1000 + 3 * H + 2], null, { foto: [] }),
]);
caso('Guardar y cargar (reinicio del proceso): no se olvida quién está congelado, ni las pausas, ni los fallos, ni que está «a prueba»', [
  p(['halfDead', B, T0, true], [0]), p(['halfDead', B, T0 + 1000, true], [0]),
  p(['halfDead', B, T0 + 2000, true], [0.5, 0.5], ver({ [B]: { n: 3, frozen: true, frozenUntil: T0 + 122000 } })),
  p(['noService', C, T0, false], [0]), p(['noService', C, T0 + 1000, false], [0]), p(['noService', C, T0 + 2000, false], [0]),
  p(['noService', C, T0 + 3000, false], [0], ver({ [C]: { noService: 4, noServiceUntil: T0 + 33000 } })),
  p(['halfDead', D, T0 + 4000, false], [0]),
  p(['halfDead', D, T0 + 5000, true], [0.5], ver({ [D]: { n: 2, nextAt: T0 + 7000 } })),
  p(['shortLife', E, T0 + 4100, false], [0]), p(['shortLife', E, T0 + 4200, false], [0], ver({ [E]: { n: 2, frozen: false } })),
  // F: seis fallos con prisa; el sexto sortea 0,5: con prisa espera 30 s (tope 60 s) y sin prisa 32 s (64 s)
  p(['fail', F, 'conexion', T0 + 5000, true], [0]), p(['fail', F, 'conexion', T0 + 5001, true], [0]), p(['fail', F, 'conexion', T0 + 5002, true], [0]),
  p(['fail', F, 'conexion', T0 + 5003, true], [0]), p(['fail', F, 'conexion', T0 + 5004, true], [0]),
  p(['fail', F, 'conexion', T0 + 5005, true], [0.5], ver({ [F]: { n: 6, nextAt: T0 + 35005 } })),
  p(['reload', T0 + 6000, T0 + 6500], null, Object.assign({ sale: 5 }, ver({
    [B]: { n: 3, why: 'medio_muerto', frozen: true, frozenUntil: T0 + 122000, frozenMs: 120000, frozenCount: 1, frozenWhy: 'medio_muerto', nextAt: T0 + 122000 },
    [C]: { n: 4, why: 'sin_servicio', noService: 4, noServiceUntil: T0 + 33000, nextAt: T0 + 33000 },
    [D]: { n: 2, nextAt: T0 + 7000, frozen: false },
    [E]: { n: 2, why: 'vida_corta', frozen: false },
    [F]: { n: 6, why: 'conexion', nextAt: T0 + 35005 },                                                                   // la prisa que había al fallar también se guarda
  }), { foto: [B, C, D, E, F] })),
  p(['nextAt', B, null, T0 + 6500], null, { sale: T0 + 122000 }),
  p(['nextAt', F, true, T0 + 6500], null, { sale: T0 + 35005 }),
  p(['nextAt', F, false, T0 + 6500], null, { sale: T0 + 37005 }),
  p(['halfDead', D, T0 + 8000, true], [0, 0.5], ver({ [D]: { n: 3, frozen: true, frozenUntil: T0 + 128000 } })),          // los dos «medio muerto» guardados cuentan: este es el 3.º
  p(['shortLife', E, T0 + 9000, false], [0, 0.5], ver({ [E]: { n: 3, frozen: true, frozenUntil: T0 + 129000, frozenWhy: 'vida_corta' } })), // y las dos «vida corta»
  p(['noService', C, T0 + 40000, false], [0], ver({ [C]: { noService: 5, noServiceUntil: T0 + 100000 } })),              // la racha guardada sigue
  p(['reload', T0 + 610000, T0 + 610000], null, Object.assign({ sale: 5 }, ver({ [B]: { frozen: false, frozenCount: 1 } }))),
  p(['halfDead', B, T0 + 620000, true], [0, 0.5], ver({ [B]: { n: 4, frozen: true, frozenUntil: T0 + 920000, frozenCount: 2 } })), // seguía a prueba: recae 5 min
]);
caso('Guardar y cargar: una racha de «sin servicio» que aún no llegó a pausa también sigue', [
  p(['noService', B, T0, false], [0]),
  p(['noService', B, T0 + 1000, false], [0], ver({ [B]: { noService: 2, noServiceUntil: 0 } })),
  p(['reload', T0 + 2000, T0 + 2000], null, Object.assign({ sale: 1 }, ver({ [B]: { n: 2, noService: 2 } }))),
  p(['noService', B, T0 + 3000, false], [0], ver({ [B]: { noService: 3, noServiceUntil: 0 } })),
  p(['noService', B, T0 + 4000, false], [0], ver({ [B]: { n: 4, noService: 4, noServiceUntil: T0 + 34000 } })),
]);
const X = T0 + H + 10000, Y = X + 2000 + H + 1000;
caso('Lo guardado caduca a 1 h: cada contacto por su última novedad, y entero si se guardó hace más de 1 h', [
  p(['fail', B, 'conexion', T0, false], [0.5]),
  p(['fail', C, 'conexion', T0 + 1800000, false], [0.5]),
  p(['reload', T0 + 1800000, T0 + H], null, Object.assign({ sale: 2 }, ver({ [B]: { n: 1 }, [C]: { n: 1 } }))),          // B a 1 h justa: sigue
  p(['reload', T0 + H, T0 + H + 1], null, Object.assign({ sale: 1 }, ver({ [B]: { n: 0 }, [C]: { n: 1, nextAt: T0 + 1801000 } }), { foto: [C] })),
  p(['halfDead', D, X, false], [0]), p(['halfDead', D, X + 1000, false], [0]),
  p(['halfDead', D, X + 2000, false], [0, 0.5], ver({ [D]: { n: 3, frozen: true, frozenUntil: X + 122000 } })),
  // guardado hace 1 h justa: se carga; C (novedad de hace más de 1 h) ya no; D sí (su congelación acabó hace 58 min)
  p(['reload', X + 2000, X + 2000 + H], null, Object.assign({ sale: 1 }, ver({ [C]: { n: 0 }, [D]: { n: 3, frozen: false, frozenCount: 0 } }), { foto: [D] })),
  p(['halfDead', D, Y, false], [0]), p(['halfDead', D, Y + 1000, false], [0]),
  p(['halfDead', D, Y + 2000, false], [0, 0.5], ver({ [D]: { n: 6, frozen: true, frozenUntil: Y + 122000, frozenCount: 1 } })),
  // guardado hace 1 h y 1 ms: no se carga nada, aunque a D le quedara media hora «a prueba»
  p(['reload', Y + 2000, Y + 2000 + H + 1], null, Object.assign({ sale: 0 }, ver({ [D]: { n: 0, frozenCount: 0 } }), { foto: [] })),
]);
const TEXTO = JSON.stringify({ v: 1, w: 20000000, c: {
  nxbbbbbbbb: { n: 3, y: 'medio_muerto', a: -5000, p: 1, dh: 4000, dc: 4000, lv: 1, fa: -5000, fu: 595000, fy: 'medio_muerto' },
  NXCCCCCCCC: { n: 5, y: 'sin_servicio', a: -1000, p: 0, dh: 0, dc: 0, ns: 5, nl: -1000, nu: 59000 },
  nxdddddddd: { n: 2, y: 'medio_muerto', a: -2000, p: 0, dh: 1500, dc: 1500, hd: [-90000, -2000] },
} });
const TEXTO_RARO = JSON.stringify({ v: 1, w: 20000000, c: { nxbbbbbbbb: { n: 1, y: 'conexion', a: 0, p: 0, dh: 0, dc: 0 }, '': { n: 1, a: 0 }, nxeeeeeeee: 5, nxffffffff: { n: 4 } } });
caso('El formato guardado (texto fijo, el mismo para Kotlin y el gemelo); lo ilegible o de otra versión no se carga', [
  p(['fromJson', TEXTO, 20010000], null, Object.assign({ sale: 3 }, ver({
    [B]: { n: 3, why: 'medio_muerto', frozen: true, frozenUntil: 20595000, frozenMs: 600000, frozenCount: 1, frozenWhy: 'medio_muerto', nextAt: 20595000 },
    [C]: { n: 5, why: 'sin_servicio', noService: 5, noServiceUntil: 20059000, nextAt: 20059000 },
    [D]: { n: 2, nextAt: 19999500, frozen: false },
  }), { foto: [B, C, D] })),
  p(['halfDead', D, 20020000, false], [0, 0.5], ver({ [D]: { n: 3, frozen: true, frozenUntil: 20140000 } })),
  // cargar SUSTITUYE lo que había; lo que no es un contacto con su hora se salta
  p(['fromJson', TEXTO_RARO, 20000000], null, Object.assign({ sale: 1 }, ver({ [B]: { n: 1, why: 'conexion', frozen: false }, [D]: { n: 0 } }), { foto: [B] })),
  p(['fromJson', 'esto no es JSON', 20010000], null, { sale: 0, foto: [] }),
  p(['fromJson', TEXTO, 20010000], null, { sale: 3 }),
  p(['fromJson', TEXTO.replace('"v":1', '"v":2'), 20010000], null, { sale: 0, foto: [] }),                                // otra versión
  p(['fromJson', TEXTO.replace('"w":20000000,', ''), 20010000], null, { sale: 0 }),                                       // sin la hora de guardado
  p(['fromJson', '{"v":1,"w":20000000}', 20010000], null, { sale: 0 }),
  p(['fromJson', TEXTO, 19999999], null, { sale: 0, foto: [] }),                                                          // guardado «en el futuro»
  // con un reloj que va por poco (5 s): quien no trae su hora no se carga
  p(['fromJson', '{"v":1,"w":4000,"c":{"nxbbbbbbbb":{"n":1,"y":"conexion","a":-100,"p":0,"dh":0,"dc":0},"nxffffffff":{"n":4}}}', 5000], null, Object.assign({ sale: 1 }, { foto: [B] })),
]);
const W = 1800000000000;
caso('Dos relojes: el de quien llama (para las esperas) y la hora del sistema (dice cuánto pasó de verdad entre guardar y cargar). Si el teléfono se reinició desde que se guardó, no se carga (como al encender el Bluetooth)', [
  p(['halfDead', B, T0, true], [0]), p(['halfDead', B, T0 + 30000, true], [0]),
  p(['halfDead', B, T0 + 60000, true], [0.5, 0.5], ver({ [B]: { n: 3, frozen: true, frozenUntil: T0 + 180000 } })),
  // se guarda en T0+70 s (le quedan 110 s congelado); pasa 1 min de verdad y el reloj de quien llama solo contó 30 s: al cargar le quedan 50 s
  p(['reload', T0 + 70000, T0 + 100000, W, W + 60000], null, Object.assign({ sale: 1 }, ver({ [B]: { n: 3, frozen: true, frozenUntil: T0 + 150000, frozenMs: 120000, frozenCount: 1, why: 'medio_muerto', nextAt: T0 + 150000 } }))),
  p(['mira', T0 + 150000], null, ver({ [B]: { frozen: false, frozenCount: 1 } })),
  p(['halfDead', B, T0 + 160000, true], [0, 0.5], ver({ [B]: { n: 4, frozen: true, frozenUntil: T0 + 460000, frozenCount: 2 } })),
  // el teléfono se reinició: el reloj de quien llama volvió a cero (va por 30 s) y pasaron 2 min de verdad → se guardó antes de este arranque
  p(['reload', T0 + 620000, 30000, W, W + 120000], null, Object.assign({ sale: 0 }, ver({ [B]: { n: 0, frozen: false } }), { foto: [] })),
  p(['fail', C, 'conexion', 40000, false], [0]),
  p(['reload', 50000, 60000, W + 500000, W + 499999], null, { sale: 0 }),                                                  // la hora del sistema fue hacia atrás: no se fía
  p(['fail', C, 'conexion', 70000, false], [0]),
  p(['reload', 80000, 5000000, W, W + H + 1], null, { sale: 0, foto: [] }),                                                // pasó más de 1 h
  p(['fail', C, 'conexion', 5000000, false], [0]),
  p(['reload', 5000000, 5010000, W, W + 10000], null, Object.assign({ sale: 1 }, ver({ [C]: { n: 1, nextAt: 5000000 } }))), // mismo arranque, los dos relojes de acuerdo
]);

const conf = {
  T_STABLE_MS: 120000,
  BACKOFF_BASE_MS: 1000, BACKOFF_CAP_HURRY_MS: 60000, BACKOFF_CAP_CALM_MS: 300000,
  NS_THRESHOLD: 4, NS_BASE_MS: 30000, NS_MAX_MS: 600000, NS_DECAY_MS: 600000,
  FREEZE_COUNT: 3, FREEZE_WINDOW_MS: 600000, FREEZE_BASE_MS: 120000, FREEZE_MID_MS: 300000, FREEZE_MAX_MS: 600000, FREEZE_RELAPSE_MS: 1800000, FREEZE_JITTER_PCT: 20,
  SHORT_LIFE_MS: 60000, MEM_TTL_MS: 3600000, MEM_MAX: 300,
};
const doc = {
  _: 'Fase 2 de Bluetooth, paso 3: vectores comunes de la memoria del reconector (plan §5.3). Los corren LinkMemoryTest.kt (LinkMemory.kt) y tests/sim/linkmemvec.js (tests/sim/link_memory.js). Cada paso: ev = [evento, argumentos…]; azar = los números (0 a 1) que ese paso saca del azar inyectado, en orden (uno por fallo para la espera y, si ese fallo congela, otro para el ±20 %): deben gastarse todos y ni uno más; sale = lo que devuelve el evento; ver = campos de la vista de cada contacto a la hora del evento; foto = contactos recordados a esa hora, en orden (fotoN = cuántos). Eventos: fail [nx, tipo, hora, prisa] · noService / halfDead / shortLife [nx, hora, prisa] · stable [nx, listo desde, hora] · alive [nx, hora] · btOn [hora] · mira [hora] (no hace nada: solo mira) · nextAt [nx, prisa o null, hora] · shortLived [listo desde, hora] · reload [hora al guardar, hora al cargar, (hora del sistema al guardar, al cargar)] = toJson y fromJson en una memoria nueva · fromJson [texto, hora] · muchos [cuántos, hora] = un fallo de conexión de «a:<12 hex de i>» a la hora + i, con azar 0.',
  conf, casos,
};
module.exports = doc;
if (require.main === module) {
  fs.writeFileSync(path.join(__dirname, 'link_memory.json'), JSON.stringify(doc, null, 1) + '\n');
  console.log('link_memory.json: ' + casos.length + ' casos, ' + casos.reduce((n, c) => n + c.pasos.length, 0) + ' pasos');
}
