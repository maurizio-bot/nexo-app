// F-233: las llaves que la app aparta para contestar sin ella (ratchetReserva, e2e_ratchet.js de verdad): ninguna se repite, se guardan antes de
// darse, y lo cifrado con ellas lo abre el otro en cualquier orden. Con --mira no toca el vector (tests/vectores/resp_llaves.json, el de RespLlavesTest.kt).
'use strict';
process.argv.push('--mira');
require('../vectores/resp_llaves.gen.cjs');
