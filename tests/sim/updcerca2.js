// F-109, parte 3: los hallazgos de la lectura en frío, con los mismos dos teléfonos de updcerca.js (A la 4000, B la 3900).
//  C1 tras un «Ahora no» (o pedir y cancelar) no se le vuelve a preguntar a A por ese contacto hasta pasado un descanso, que crece.
//  C4 «Instalar» en una llamada: espera. C7 buscar dos veces seguidas no borra lo encontrado, y mientras contesta dice «Buscando…».
//  C8 cancelar en «Comprobando…» no saca un error. C9 clave en mayúsculas: vale. C10 «atrás» en la hoja es un «Ahora no». (C2, C3, C5 y C6: updcerca3.js)
// Uso: node updcerca2.js <dir_build>
'use strict';
const { prepara, fin, muere, sleep, hasta, click, updNativo } = require('./updcerca_tel');
const MB = 1048576;

(async () => {
  const { r, A, B, ajustes, lista, boton, hoja, toast, limpia, busca, pide } = await prepara({ wifiDirect: true });
  B.win.NEXO_UPDC_MS = { version: 600, otra: 2000 };
  const ms = (o) => { A.win.NEXO_UPDC_MS = Object.assign({ version: 300, descanso: 1 }, o); }; ms();
  const si = () => click(A.win, hoja() && hoja().querySelector('.updc-si')), no = () => click(A.win, hoja() && hoja().querySelector('.updc-no'));
  const otra = async () => { if (!boton('Pedírsela') && !(await busca())) return false; click(B.win, boton('Pedírsela')); return true; };
  A.upd.apk = updNativo.apk(4000, 2 * MB);

  // C1
  ms({ descanso: 3000 }); r.c1_pregunta = await pide(); no(); await hasta(() => toast(B, /No la pasó/), 15); let t0 = Date.now(); limpia();
  await otra(); r.c1_enseguida_no = await hasta(() => toast(B, /No la pasó/), 5) && !hoja(); limpia();
  await sleep(Math.max(0, 3500 - (Date.now() - t0))); await otra(); r.c1_pasado_si = await hasta(() => !!hoja(), 5);
  click(B.win, boton('Cancelar')); r.c1_cancelada_se_quita = await hasta(() => !hoja(), 5); await sleep(3500); limpia(); // ya cuenta dos: el descanso es mayor que el primero
  await otra(); r.c1_crece = await hasta(() => toast(B, /No la pasó/), 5) && !hoja(); limpia(); ms();
  await sleep(9500); // pasa el segundo descanso

  // C10
  r.c10_pregunta = await pide(); A.win.__nexoHandleBack(); r.c10_atras_es_no = await hasta(() => toast(B, /No la pasó/), 5) && !hoja(); limpia(); await sleep(200);

  // C7
  await sleep(700); await ajustes(B); click(B.win, B.win.document.getElementById('nexo-updcerca-busca')); r.c7_buscando = /Buscando…/.test(lista()) && !/Ningún contacto/.test(lista());
  await hasta(() => !!boton('Pedírsela'), 10); click(B.win, B.win.document.getElementById('nexo-updcerca-busca')); await sleep(100); r.c7_sigue = !!boton('Pedírsela'); await sleep(1500); r.c7_y_luego = !!boton('Pedírsela');

  // C9 y C4
  A.upd.mayus = true; r.c9_pregunta = await pide(); si(); r.c9_llega = await hasta(() => !!boton('Instalar'), 40); A.upd.mayus = false; limpia();
  if (!r.c9_llega) { await pide(); si(); await hasta(() => !!boton('Instalar'), 40); limpia(); }
  B.win.bleInterface.calls.call = { state: 'active' }; click(B.win, boton('Instalar')); await sleep(800);
  r.c4_en_llamada_espera = B.upd.instaladas === 0 && toast(B, /llamada en curso/); B.win.bleInterface.calls.call = null; click(B.win, boton('Instalar')); r.c4_luego_si = await hasta(() => B.upd.instaladas === 1, 5);
  B.upd.borraLista();

  // C8
  await ajustes(B); B.upd.tarda = 3000; limpia(); r.c8_pregunta = await pide(); si(); r.c8_comprobando = await hasta(() => /Comprobando…/.test(lista()), 40);
  click(B.win, boton('Cancelar')); await sleep(4000); r.c8_sin_error = !toast(B, /No se pudo recibir/) && !boton('Instalar'); B.upd.tarda = 0;

  const mal = Object.keys(r).filter((k) => k !== 'lista' && r[k] !== true);
  fin('UPDCERCA2', r, mal);
})().catch(muere('UPDCERCA2'));
