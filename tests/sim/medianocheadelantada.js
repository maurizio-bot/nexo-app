// F-234 (28-12): el buzón por internet cambia de etiqueta con el día UTC. Quien tiene el reloj unos minutos adelantado escribe, justo antes de la
// medianoche UTC (18:00 de México), en la etiqueta de MAÑANA, y el otro solo escuchaba hoy y ayer: no llegaba hasta que cambiaba su día.
// Dos teléfonos de la build, solo por internet (relés de prueba reales), cada uno con su reloj:
//  M1  a mediodía B escucha solo hoy y ayer (ni una etiqueta más: nada que identificar de más);
//  M2  23:58 en B y A 5 min adelantado (00:03 de mañana): lo que A escribe le llega a B al momento;
//  M3  pasa la medianoche de B: lo siguiente de A también llega, y mañana ya es hoy (dos días otra vez);
//  M4  lo mismo para los sobres de grupo y para mi buzón de solicitudes: en los últimos minutos, también la etiqueta de mañana.
// Contraprueba: 3968 → M2 y M4 fallan.
// Uso: node medianocheadelantada.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { mundo } = require('./sim_base');
const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));

(async () => {
  const r = { prueba: 'medianocheadelantada', build: path.basename(buildDir) };
  const W = await mundo(buildDir), { A, B } = await W.pareja();
  const DIA = 86400000, MIN = 60000, netB = B.net;
  const irA = (msDia) => { const d = msDia - Date.now() % DIA; W.reloj.saltar(d > 0 ? d : d + DIA); };
  const vis = (c) => { const s = String(c == null ? '' : c); try { const o = JSON.parse(s); if (o && typeof o.t === 'string') return o.t; } catch (e) {} return s; };
  const llega = (texto, ms) => W.waitFor(async () => (await B.win.vaultLoadMessages(A.id)).some((m) => !m._own && vis(m.content).trim() === texto), ms);
  const deA = () => Array.from(netB.inTags.values()).filter((nx) => nx === A.id).length;
  // un grupo con la llave de A: qué días escucha (la suscripción sale de aquí)
  const K = Buffer.alloc(32, 7).toString('base64');
  const dias = () => { const g = netB.ble.groups, f = g.sobreListenKeys; g.sobreListenKeys = () => [{ gid: 'grabcdefgh', from: A.id, k: K, o: [0, -1] }, { gid: 'grabcdefgh', from: A.id, k: Buffer.alloc(32, 8).toString('base64'), o: [0] }]; try { return netB._grpTagsCalc().keys.length; } finally { g.sobreListenKeys = f; netB._grpTagsCalc(); } };

  irA(12 * 3600000); await netB.tick();
  r.M1_mediodia = [deA(), netB.reqTags.size, dias()].join();
  irA(DIA - 2 * MIN); await netB.tick(); await A.net.tick();
  r.M4_vispera = [deA(), netB.reqTags.size, dias()].join();
  const real = W.reloj.ahora; A.win.Date.now = () => real() + 5 * MIN; // A, 5 min adelantado: ya es mañana
  await A.net.tick();
  await W.openChatWith(A, ['B', 'A']);
  W.sendText(A, 'casi medianoche');
  r.M2_llega_s = await llega('casi medianoche', 20000);
  r.M2_hora_B = new Date(Date.now()).toISOString().slice(11, 19);
  irA(MIN); await netB.tick(); await A.net.tick();
  r.M3_dias = [deA(), netB.reqTags.size, dias()].join();
  W.sendText(A, 'ya es otro día');
  r.M3_llega_s = await llega('ya es otro día', 20000);

  const ok = r.M1_mediodia === '2,2,3' && r.M4_vispera === '3,3,4' && r.M2_llega_s !== null && /^23:5/.test(r.M2_hora_B) && r.M3_dias === '2,2,3' && r.M3_llega_s !== null;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('MEDIANOCHEADELANTADA ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_medianocheadelantada.txt'), W.logs.join('\n'));
  await W.fin();
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('MEDIANOCHEADELANTADA ' + JSON.stringify({ prueba: 'medianocheadelantada', resultado: 'FALLO', error: String(e && e.stack).slice(0, 400) })); process.exit(1); });
