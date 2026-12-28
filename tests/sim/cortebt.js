// F-259: por qué se cortó el Bluetooth, en la línea ENL- de los dos teléfonos (lpvida.js, caso CORTE; aquí para poder nombrarla sola).
'use strict';
process.argv[2] = process.argv[2] || require('path').join(__dirname, 'builds/wip');
process.argv[3] = 'CORTE';
require('./lpvida.js');
