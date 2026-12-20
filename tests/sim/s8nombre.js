// S8 texto (dueño 16-12 07:40): una solicitud que no es de cerca ni aceptación dice «Nombre sin comprobar» bajo el nombre (lo escribe quien manda).
const { JSDOM } = require('jsdom'); const { importSrc } = require('./srcmod');
(async () => {
  const dom = new JSDOM('<!doctype html><body><div id="app"></div></body>', { url: 'https://localhost/' });
  globalThis.window = dom.window; globalThis.document = dom.window.document;
  try { globalThis.navigator = dom.window.navigator; } catch (e) {}
  const { requestRow } = await importSrc('ui/req_cards.js');
  const self = { _twinByName: () => null, acceptRequest: () => Promise.resolve(), rejectRequest() {}, renderRequests() {}, renderContactsList() {} };
  const fila = (req) => requestRow(self, req);
  const tiene = (req) => /Nombre sin comprobar/.test(fila(req).textContent);
  const f = []; const ok = (n, c) => { if (!c) f.push(n); };
  ok('N1_internet_firmada_lo_dice', tiene({ id: 'nx11111111', name: 'Ana', sg: true }));
  ok('N2_buzon_sin_firma_lo_dice', tiene({ id: 'nx22222222', name: 'Beto' }));
  ok('N3_te_escribio_lo_dice', tiene({ id: 'nx33333333', name: 'Caro', msg: 'hola', sg: true }));
  ok('N4_de_cerca_no_lo_dice', !tiene({ id: 'nx44444444', name: 'Dani', near: true }));
  ok('N5_aceptacion_no_lo_dice', !tiene({ id: 'nx55555555', name: 'Eli', acc: true }));
  console.log('S8NOMBRE ' + JSON.stringify({ fallos: f, resultado: f.length ? 'FALLO' : 'OK' })); process.exit(f.length ? 1 : 0);
})().catch((e) => { console.log('S8NOMBRE ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack).slice(0, 400) })); process.exit(1); });
