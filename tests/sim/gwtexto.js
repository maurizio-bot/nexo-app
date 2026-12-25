// F-150: el texto de la persona gasta de los 50 KB vaya como vaya (edición, estado, perfil, sincronía); reacciones, votos y ✓✓ no gastan ni se
// frenan. Corre GwRecorte de verdad con paquetes como los de la app. Uso: node gwtexto.js
'use strict';
const { importSrc } = require('./srcmod');
const fin = (o) => { console.log('GWTEXTO ' + JSON.stringify(Object.assign({ prueba: 'gwtexto' }, o))); process.exit(o.resultado === 'OK' ? 0 : 1); };
(async () => {
  global.window = global;
  const { GwRecorte } = await importSrc('net/gw_recorte.js');
  const T = await importSrc('net/gw_texto.js').catch(() => null); // la build anterior no lo tiene
  const YO = 'nxaaaaaaaa', OTRO = 'nxbbbbbbbb';
  const ble = { localNexoId: YO, _quietOut: new Set(), _syncOut: new Set(), _estadoOut: new Set() };
  const rec = new GwRecorte({ ble, me: () => YO, _realOpenCount: () => 0 });
  rec.recortado = true; rec.queda = 0;
  const act = (o) => JSON.stringify(Object.assign({ type: 'nexo_act' }, o));
  const casos = [
    ['edición', act({ act: 'edit', id: 'm', t: 'otro texto' }), true], ['estado', act({ act: 'st', sid: 's', t: 'hoy' }), true],
    ['estado borrado', act({ act: 'st', sid: 's', t: '' }), false], ['comentario a un estado', act({ act: 'sc', sid: 's', t: 'bien' }), true],
    ['nombre', act({ act: 'nom', a: 'Ana', n: 'texto en el nombre' }), true], ['perfil', act({ act: 'prof', h: 'x', n: 'Ana', p: '1' }), true],
    ['reacción', act({ act: 'react', id: 'm', e: '👍' }), false], ['voto', act({ act: 'vote', id: 'm', o: [1] }), false],
    ['historial con algo mío', act({ act: 'gsy', g: 'g', it: [{ i: '1', f: OTRO, c: 'a' }, { i: '2', f: YO, c: 'b' }] }), true],
    ['historial de otros', act({ act: 'ghr', g: 'g', it: [{ i: '1', f: OTRO, c: 'a' }] }), false],
  ];
  const malos = [];
  const mira = (n, id, toca, q = 1) => {
    const uno = JSON.stringify({ v: 1, type: 'chat', msgId: id, from: YO, q, payload: { text: 'cifrado' } }), trozo = JSON.stringify({ v: 1, t: 'c', m: id, i: 0, fr: YO, q, d: 'x' });
    [uno, trozo].forEach((p, k) => { const ev = { id: id + k }; rec.marca(ev, [p]); if (rec.deja(ev) === toca) malos.push(n + (k ? ' (troceado)' : '')); });
    if (rec.frena(id) !== toca) malos.push(n + ' (camino)');
  };
  casos.forEach(([n, wire, toca], i) => { const id = 'msg' + i; ble._quietOut.add(id); if (T) T.miraTexto(ble, id, wire); mira(n, id, toca); });
  ble._quietOut.add('sinc'); ble._syncOut.add('sinc'); if (T) T.apuntaTexto(ble, 'sinc'); mira('mensaje mío por la sincronía', 'sinc', true);
  ble._quietOut.add('sinc2'); ble._syncOut.add('sinc2'); mira('acción por la sincronía', 'sinc2', false);
  // F-178: el aviso de un archivo del buzón, suelto o en un grupo, va con el archivo: pasa con los textos gastados y no gasta de ellos; si no presté, ni él
  const ptr = JSON.stringify({ type: 'attachment', attachmentType: 'image', payload: 'ptr', meta: { ptr: 1 }, ptr: { v: 1 } });
  [['aviso de una foto', ptr], ['aviso en un grupo', JSON.stringify({ type: 'nexo_grp', g: 'g', c: ptr })]].forEach(([n, wire], i) => {
    const id = 'foto' + i; if (T && T.miraAviso) T.miraAviso(ble, id, wire);
    rec.corte = false; mira(n, id, false, 0); rec.corte = true; mira(n + ', sin prestar', id, true, 0); rec.corte = false;
  });
  if (T && T.miraAviso) T.miraAviso(ble, 'habla', 'mira el ptr'); mira('un texto que dice ptr', 'habla', true, 0);
  fin({ casos: casos.length + 7, malos, resultado: malos.length ? 'FALLO' : 'OK' });
})().catch((e) => fin({ resultado: 'FALLO', error: String((e && e.stack) || e).slice(0, 300) }));
