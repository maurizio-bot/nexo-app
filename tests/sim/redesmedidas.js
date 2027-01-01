// 3259 (dueño 20-11: «revisar red por red: velocidad de conexión, de transporte, capacidad y fallas recurrentes; ya no es resolver, es pulir»):
// el diagnóstico lleva, por camino al salir, cuántos mensajes salieron, cuántos llegaron (✓✓) y en cuánto tiempo, y los síntomas del día por tipo.
//  R10 el que sigue sin ✓✓ dice a quién iba y hace cuánto salió (11-12)
//  R1  una ✓✓ en 0,4 s por Bluetooth y otra en 40 s por internet quedan en su cubeta y con su media; lo que sigue sin ✓✓ se cuenta aparte
//  R2  la ✓✓ con la app dormida no cuenta como tiempo de la red (solo «con la app dormida»)
//  R3  de punta a punta: diag_state anota «salió» al ver el primer estado y «llegó» con la primera ✓✓ (la repetida no suma otra vez)
//  R4  los síntomas del día se cuentan por tipo (nexo:diag:reporte: autoDiagReport, por donde pasan todos; F-92, el camino real en autodiag.js)
//  R5  basura: vía desconocida o tiempo raro no rompe ni suma
//  R7–R9 (resumen S23 05-12): la ✓✓ que llega tras reabrir la app o tras 40 mensajes cuenta en su camino (una vez); la ajena no
// Uso: node redesmedidas.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');

(async () => {
  const r = { prueba: 'redesmedidas' };
  const noop = () => {};
  const mem = {};
  global.localStorage = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
  global.window = global; global.window.removeEventListener = noop; global.window.dispatchEvent = noop;
  const listeners = {};
  global.window.addEventListener = (ev, fn) => { (listeners[ev] = listeners[ev] || []).push(fn); };
  global.document = { addEventListener: noop, removeEventListener: noop, visibilityState: 'visible' };
  global.window.Capacitor = { Plugins: {} };
  const olog = console.log; console.log = noop;
  try {
    const us = await importSrc('ui/usage_stats.js');
    const ds = await importSrc('ui/diag_state.js');
    const lines = () => us.usageSpeedLines().join('\n');
    // R1
    us.usageNoteSent('bluetooth'); us.usageNoteDelivered('bluetooth', 400);
    us.usageNoteSent('internet'); us.usageNoteDelivered('internet', 40000);
    us.usageNoteSent('internet'); // sin ✓✓ aún
    let L = lines();
    r.R1_bt = /Bluetooth: salieron 1, con ✓✓ 1 · <1 s 1, <5 s 0, <30 s 0, más 0 · media 0,4 s, máx\. 0,4 s/.test(L);
    r.R1_internet = /internet: salieron 2, con ✓✓ 1 \(1 sin ✓✓ aún\) · <1 s 0, <5 s 0, <30 s 0, más 1 · media 40 s, máx\. 40 s/.test(L);
    // R2
    us.usageNoteSent('wifi'); us.usageNoteDelivered('wifi', -1);
    L = lines();
    r.R2 = /Wi-Fi \(local o Wi-Fi Direct\): salieron 1, con ✓✓ 1 · con la app dormida 1/.test(L) && !/Wi-Fi \(local o Wi-Fi Direct\): salieron 1, con ✓✓ 1 · <1 s/.test(L);
    // R4
    ['zombi', 'zombi', 'enlace_abre_cierra'].forEach((k) => us.usageNoteSymptom(k));
    // el listener real
    us.usageInit(); (listeners['nexo:diag:reporte'] || []).forEach((fn) => fn({ detail: { kind: 'entrega_lenta' } }));
    L = lines();
    r.R4 = /síntomas de hoy: zombi ×2, enlace_abre_cierra ×1, entrega_lenta ×1/.test(L);
    // R3: diag_state de punta a punta
    const before = lines();
    window.bleInterface = { linkOf: () => 'bluetooth', _macToNexoId: new Map([['aabbccddee01', 'nx1aaaaaaa']]), ackSystem: { pendingAcks: new Map([['msg123456789abcd', { deviceId: 'AA:BB:CC:DD:EE:01' }]]) } };
    ds.diagStateInit();
    const st = listeners['nexo:ble:ackStatus'] || [];
    const fire = (status) => st.forEach((fn) => fn({ detail: { msgId: 'msg123456789abcd', status } }));
    fire('sending'); fire('delivered'); fire('delivered'); fire('read');
    L = lines();
    r.R3_hay_listener = st.length > 0;
    r.R3_salio_y_llego = /Bluetooth: salieron 2, con ✓✓ 2/.test(L) && /<1 s 2, <5 s 0/.test(L.split('\n').find((x) => /Bluetooth: salieron/.test(x)) || '');
    r.R3_repetida_no_suma = /Bluetooth: salieron 2, con ✓✓ 2/.test(L) && !/con ✓✓ 3/.test(L);
    // R6 (dueño 26-11: «sin camino al salir» con 13 sin ✓✓): salió sin camino y pasó directo a «leído» (el otro tenía el chat abierto): cuenta como llegado
    window.bleInterface.linkOf = () => 'none'; window.bleInterface.ackSystem.pendingAcks.set('msg6sincamino0001', { deviceId: 'AA:BB:CC:DD:EE:01' });
    st.forEach((fn) => fn({ detail: { msgId: 'msg6sincamino0001', status: 'pending' } })); st.forEach((fn) => fn({ detail: { msgId: 'msg6sincamino0001', status: 'read' } }));
    r.R6_leido_sin_entregado_cuenta = /sin camino al salir: salieron 1, con ✓✓ 1/.test(lines());
    // R7 (resumen S23 05-12: «sin camino al salir: salieron 7, con ✓✓ 0» con 25 de 27 llegados en total): la ✓✓ llegó cuando la línea
    // de tiempo ya no estaba en memoria (la app se reabrió o pasaron más de 40 mensajes): igual cuenta en su camino y como «app dormida»
    window.bleInterface.linkOf = () => 'none'; window.bleInterface.ackSystem.pendingAcks.set('msg7perdidatraz01', { deviceId: 'AA:BB:CC:DD:EE:01' });
    st.forEach((fn) => fn({ detail: { msgId: 'msg7perdidatraz01', status: 'pending' } }));
    window.bleInterface.linkOf = () => 'internet';
    for (let i = 0; i < 45; i++) st.forEach((fn) => fn({ detail: { msgId: 'msg7relleno' + String(i).padStart(6, '0'), status: 'sending' } }));
    window.bleInterface.ackSystem.pendingAcks.delete('msg7perdidatraz01');
    st.forEach((fn) => fn({ detail: { msgId: 'msg7perdidatraz01', status: 'delivered' } }));
    r.R7_desalojada_cuenta = /sin camino al salir: salieron \d+, con ✓✓ 2 .*con la app dormida 1/.test(lines());
    st.forEach((fn) => fn({ detail: { msgId: 'msg7perdidatraz01', status: 'read' } }));
    r.R7_no_cuenta_dos_veces = /sin camino al salir: salieron \d+, con ✓✓ 2 /.test(lines());
    // R11 (F-277: un texto que llegó a los 43 s salía como «máx. 2,6 s»): el reloj empieza cuando la persona toca enviar (la hora del número del mensaje)
    window.bleInterface.linkOf = () => 'jump'; const id11 = 'msg' + (Date.now() - 43000) + 'abcdefghi'; window.bleInterface.ackSystem.pendingAcks.set(id11, { deviceId: 'AA:BB:CC:DD:EE:01' });
    ['sent', 'delivered'].forEach((status) => st.forEach((fn) => fn({ detail: { msgId: id11, status } })));
    r.R11_desde_que_toca_enviar = /puente de otro NEXO: salieron \d+, con ✓✓ \d+.*más 1 .*máx\. 43/.test(lines());
    // R10 (diag_resumen_10-12 #4: «4 sin ✓✓ sin camino al salir» sin decir a quién): el que sigue sin ✓✓ sale con su destinatario y su edad;
    // los que ya llegaron (msg6, msg7) no
    window.bleInterface.linkOf = () => 'none'; window.bleInterface.ackSystem.pendingAcks.set('msg8sinpalomas01', { deviceId: 'AA:BB:CC:DD:EE:01' });
    st.forEach((fn) => fn({ detail: { msgId: 'msg8sinpalomas01', status: 'pending' } }));
    const l8 = lines().split('\n').find((x) => /sin camino al salir: salieron/.test(x)) || '';
    r.R10_sin_palomas_dice_a_quien = /sin ✓✓ \(los 8 últimos\): .*…aaaa hace 0 min$/.test(l8) && (l8.match(/hace /g) || []).length === 8; // tope: los 8 más nuevos
    // R8: reapertura (la memoria se pierde, lo guardado no)
    window.bleInterface.linkOf = () => 'none'; window.bleInterface.ackSystem.pendingAcks.set('msg8reabierta0001', { deviceId: 'AA:BB:CC:DD:EE:01' });
    st.forEach((fn) => fn({ detail: { msgId: 'msg8reabierta0001', status: 'pending' } }));
    ds._diagTraceResetForTest();
    st.forEach((fn) => fn({ detail: { msgId: 'msg8reabierta0001', status: 'read' } }));
    r.R8_tras_reabrir_cuenta = /sin camino al salir: salieron \d+, con ✓✓ 3 .*con la app dormida 2/.test(lines());
    // R9: una ✓✓ de un mensaje que no vimos salir (de otra sesión, sin guardar) sigue sin sumar
    st.forEach((fn) => fn({ detail: { msgId: 'msg9nuncavisto001', status: 'delivered' } }));
    r.R9_ajeno_no_suma = /sin camino al salir: salieron \d+, con ✓✓ 3 /.test(lines()) && /internet: salieron \d+, con ✓✓ 1 /.test(lines());
    window.bleInterface.linkOf = () => 'bluetooth';
    // R5
    const b5 = lines();
    us.usageNoteSent('marte'); us.usageNoteDelivered('marte', 5); us.usageNoteDelivered('bluetooth', NaN); us.usageNoteSymptom('');
    r.R5 = (() => { const l5 = lines(); return l5.replace(/con ✓✓ \d+/g, '') !== undefined && !/marte/.test(l5) && /Bluetooth: salieron 2, con ✓✓ 3/.test(l5); })();
    r.antes_vacio_de_marte = !/marte/.test(b5);
  } finally { console.log = olog; }
  const ok = Object.keys(r).filter((k) => k !== 'prueba' && k !== 'resultado').every((k) => r[k] === true);
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('REDESMEDIDAS ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('REDESMEDIDAS {"resultado":"FALLO","error":"' + String(e && e.stack || e).replace(/"/g, "'").slice(0, 500) + '"}'); process.exit(1); });
