// F-109, parte 3: los hallazgos de la lectura en frío, con los mismos dos teléfonos de updcerca.js (A la 4000, B la 3900).
//  C2 bloquear corta: A bloquea a B a la mitad, y B bloquea a A a la mitad. C3 B ya no espera (se reinició): A queda libre y contesta a lo nuevo.
//  C5 por Wi-Fi Direct también sigue desde lo que tenía; y si el otro no sabe seguir, empezar de cero cuenta como avance. C6 quien la da puede cancelar.
// Uso: node updcerca3.js <dir_build>
'use strict';
const fs = require('fs'), path = require('path');
const { prepara, fin, muere, sleep, hasta, click, updNativo } = require('./updcerca_tel');
const MB = 1048576;

(async () => {
  const { r, A, B, bfA, bfB, cerca, ajustes, boton, hoja, toast, limpia, pide } = await prepara({ wifiDirect: true });
  B.win.NEXO_UPDC_MS = { version: 600, otra: 2000 };
  const ms = (o) => { A.win.NEXO_UPDC_MS = Object.assign({ version: 300, descanso: 1 }, o); }; ms();
  const nat = (p, mode) => p.native.calls.filter((c) => c.name === 'updCerca' && c.args.mode === mode);
  const acta = (p, o, a) => p.win.bleInterface.sendChatMessage(o.id(), JSON.stringify(Object.assign({ type: 'nexo_act', act: 'uc' }, a)), 'mact' + Math.random().toString(36).slice(2), 0);
  const si = () => click(A.win, hoja() && hoja().querySelector('.updc-si'));
  const id = () => Object.keys(bfB.st).filter((k) => /^upd-/.test(k)).pop();
  const bajando = (mb) => hasta(() => { const s = bfB.st[id()]; return s && s.state === 'receiving' && s.bytes > mb * MB; }, 40);
  const copiaA = () => Array.from((A.native.big || new Map()).keys()).filter((k) => /^upd-/.test(k)).length;

  // C6
  A.upd.apk = updNativo.apk(4000, 120 * MB); limpia(); r.c6_pregunta = await pide(); si(); r.c6_iba = await bajando(5);
  await ajustes(A); const cA = Array.from(A.win.document.querySelectorAll('#nexo-updcerca-lista button')).find((b) => b.textContent === 'Cancelar');
  r.c6_cancelar_en_quien_da = !!cA && /B · Pasando/.test(A.win.document.getElementById('nexo-updcerca-lista').textContent); click(A.win, cA);
  r.c6_se_corta = await hasta(() => toast(B, /No la pasó/), 10) && !boton('Instalar') && copiaA() === 0; await sleep(1000);
  { const v = A.win.document.getElementById('nexo-settings-sheet'); if (v) v.remove(); }
  // el simulado corta cualquier envío; en Android solo se corta lo que está en bigOutSocks
  const kt = fs.readFileSync(path.join(__dirname, '../../plugins/nexo-ble/android/src/main/java/com/nexo/ble/PluginWifiDirect.kt'), 'utf8'), envia = kt.slice(kt.indexOf('fun NexoBlePlugin.wifiDirectSendImpl'));
  r.c6_nativo_wd_se_corta = /bigOutSocks\[bid\] = sk/.test(envia) && /bigOutSocks\.remove\(/.test(envia) && /BIG_CANCELLED/.test(envia);
  r.c5_nativo_have = /put\("have", BigFile\.partHaveOf\(/.test(kt) && /getDouble\("from"\)/.test(envia);

  // C3: B pregunta y ya no espera (el mensaje sale de B, pero B no tiene nada pedido)
  A.upd.apk = updNativo.apk(4000, 2 * MB); const viejo = 'upd-' + 'a1'.repeat(16), nuevo = 'upd-' + 'b2'.repeat(16), q0 = nat(A, 'quitar').length;
  await acta(B, A, { op: 'p', id: viejo }); r.c3_hoja = await hasta(() => !!hoja(), 10); si();
  r.c3_no_esperada_suelta = await hasta(() => nat(A, 'quitar').slice(q0).some((c) => c.args.id === viejo), 15) && copiaA() === 0;
  await acta(B, A, { op: 'p', id: viejo + 'x' }); await hasta(() => !!hoja(), 10); const h1 = hoja();
  await acta(B, A, { op: 'p', id: nuevo }); await sleep(1500); r.c3_misma_hoja = !!h1 && hoja() === h1; si();
  r.c3_vale_la_nueva = await hasta(() => nat(A, 'preparar').some((c) => c.args.id === nuevo), 5) && !nat(A, 'preparar').some((c) => c.args.id === viejo + 'x'); await sleep(2500);

  // C2
  const cierra = (p) => p.win.document.querySelectorAll('.nx-panel, #nexo-settings-sheet').forEach((e) => e.remove());
  const bloquea = (p, o, v) => p.win.__nexoBlock.set(o.id(), v);
  A.upd.apk = updNativo.apk(4000, 120 * MB); limpia(); r.c2_pregunta = await pide(); si(); r.c2_iba = await bajando(5); const idA = id();
  bloquea(A, B, true); r.c2_A_corta = await hasta(() => copiaA() === 0 && (bfB.st[idA] || {}).state !== 'receiving', 5);
  bloquea(A, B, false); if (boton('Cancelar')) click(B.win, boton('Cancelar')); await sleep(1500); await hasta(cerca, 30);
  limpia(); r.c2_pregunta2 = await pide(); si(); r.c2_iba2 = await bajando(5); const idB = id();
  bloquea(B, A, true); r.c2_B_corta = await hasta(() => nat(B, 'quitar').some((c) => c.args.id === idB) && !B.upd.pedido, 3); await sleep(500);
  bloquea(B, A, false); cierra(B); await sleep(1500); if (copiaA()) A.native.big.clear();

  // C5: sin Wi-Fi, por Wi-Fi Direct (2 MB/s); se corta a la mitad
  [A, B].forEach((p) => p.native.setWifi(null)); r.c5_por_wd = await hasta(() => bfA.route(B.id()) === 'wd' && bfB.route(A.id()) === 'wd', 40);
  // cancelar mientras el grupo se monta no es un fallo de Wi-Fi Direct: sigue valiendo para lo demás con ese contacto
  const wdA = () => A.win.bleInterface.wifiDirect.canReach(B.id()); A.upd.apk = updNativo.apk(4000, 24 * MB); limpia(); await pide(); const antesWd = wdA(); si(); await sleep(1200); await ajustes(A);
  const cW = Array.from(A.win.document.querySelectorAll('#nexo-updcerca-lista button')).find((b) => b.textContent === 'Cancelar'); r.c6_wd_se_puede = antesWd && !!cW; click(A.win, cW);
  await sleep(8000); r.c6_wd_sin_castigo = wdA(); { const v = A.win.document.getElementById('nexo-settings-sheet'); if (v) v.remove(); } await ajustes(B);
  const corte = async () => { B.native.offline = true; await sleep(700); B.native.offline = false; }; // solo se cae el grupo; el Bluetooth sigue
  A.upd.apk = updNativo.apk(4000, 24 * MB); limpia(); r.c5_pregunta = await pide(); si(); r.c5_iba = await bajando(8); const f0 = (A.native.stats.bigFrom || []).length;
  await corte(); r.c5_llega = await hasta(() => !!boton('Instalar'), 90); r.c5_siguio = (A.native.stats.bigFrom || []).slice(f0).some((x) => x > 6 * MB); B.upd.borraLista();
  // el otro no sabe seguir: empieza de cero, y eso no es estar quieto
  B.native.opts.wdSinHave = true; B.win.NEXO_UPDC_MS = { version: 600, otra: 500, quieto: 9000 }; await sleep(1000); await ajustes(B); limpia();
  A.upd.apk = updNativo.apk(4000, 40 * MB); r.c5b_pregunta = await pide(); si(); r.c5b_iba = await bajando(24); await corte();
  r.c5b_llega = await hasta(() => !!boton('Instalar'), 90);

  const mal = Object.keys(r).filter((k) => k !== 'lista' && r[k] !== true);
  fin('UPDCERCA3', r, mal);
})().catch(muere('UPDCERCA3'));
