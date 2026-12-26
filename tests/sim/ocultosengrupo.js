// D-11 (dueño 26-12): en un grupo que NO está oculto todo sigue normal: la llamada de grupo que inicia un contacto oculto SÍ suena y avisa, como
// llamada de ese grupo. Es la otra mitad de ocultosgrupo.js (mismos teléfonos, mismos pasos), aparte para que cada una dure poco.
'use strict';
process.env.NEXO_OC_PERSONA = '1';
require('./ocultosgrupo.js');
