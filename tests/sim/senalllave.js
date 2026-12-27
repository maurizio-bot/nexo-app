// F-104, paso 2: «B ve 0» con V y B conectados, sin que nadie escriba. Dos teléfonos de verdad por internet: V quita a A de sus contactos y su
//  llave nueva tiene que llegar sola a B (a un contacto que sabe de presencia ya no se le saluda uno a uno: antes solo le llegaba al escribirse).
//  L1 B tiene la llave de V · L2 V quita a A y B recibe la nueva · L3 lo mismo al bloquear · L4 por cada cambio, un saludo a B, no más
'use strict';
const path = require('path');
const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const { mundo } = require('./sim_base');
(async () => {
  const r = { prueba: 'senalllave' }, W = await mundo(buildDir), { A: V, B } = await W.pareja();
  const fin = (extra) => { Object.assign(r, extra); r.resultado = r.L1 && r.L2 && r.L3 && r.L4 ? 'OK' : 'FALLO'; console.log('SENALLLAVE ' + JSON.stringify(r)); process.exit(r.resultado === 'OK' ? 0 : 1); };
  if (!V) return fin({ error: 'no empareja' });
  const nv = V.win.bleInterface.net, nb = B.win.bleInterface.net, tiene = () => (nb.state.peerPres || {})[V.id] === nv.state.presK;
  r.L1 = await W.waitFor(() => tiene() && (nv.tick(), (nv.peers.get(B.id) || {}).up), 30000) !== null;
  let saludos = 0; const h = nv._hello; nv._hello = function(nx) { if (nx === B.id) saludos++; return h.apply(this, arguments); };
  const cambia = async (ev, detail) => { const k = nv.state.presK; V.win.dispatchEvent(new V.win.CustomEvent(ev, { detail })); return nv.state.presK !== k && await W.waitFor(tiene, 15000) !== null; };
  r.L2 = await cambia('nexo:ble:contactRemoved', { nexoId: 'nxaaaaaaa9' });
  r.L3 = await cambia('nexo:block', { id: 'nxaaaaaaa9', blocked: true });
  r.saludos = saludos; r.L4 = saludos <= 2; // (ninguno, si entretanto ya le salió algo con ella)
  fin();
})().catch((e) => { console.log('SENALLLAVE ' + JSON.stringify({ resultado: 'FALLO', error: String((e && e.stack) || e).slice(0, 400) })); process.exit(1); });
