// F-92 (dueño 25-12): lo que se manda solo al desarrollador no lleva ninguna cuenta de uso (mensajes, fotos, chats, contactos, tiempo con la app a la
// vista); dice si las funciones trabajan. Un día con mensajes, fotos, chats y acciones ocultas, por los contadores de verdad, y se mira lo que SALE.
//  U1  el resumen diario no lleva ninguna cuenta de uso
//  U2  y sí lo técnico: porcentaje que llegó y en cuánto, rapidez, fallos con causa, batería, temperatura y datos de la app
//  U3  el aviso de un fallo, tampoco: ni mensajes por contacto, ni lista de contactos, ni último mensaje; lo que falló sí sale
//  U4  el máximo de avisos al día que dice Ajustes es el del código, en los 18 idiomas; ninguno habla ya de «resumen de uso»
//  U6  el resto del Wi-Fi por horas (F-226), solo en lo que la persona copia a mano
// Uso: node sinuso.js [dir_build]
'use strict';
const fs = require('fs'), path = require('path');
const { importSrc } = require('./srcmod');
(async () => {
  const r = { prueba: 'sinuso' }, fallos = [];
  const ok = (k, v, info) => { r[k] = !!v; if (!v) fallos.push(k + ' ' + String(info || '').slice(0, 900)); };
  const noop = () => {}, mem = {}, L = {}, nada = () => ({ style: {}, classList: { add: noop, remove: noop }, setAttribute: noop, appendChild: noop, remove: noop });
  global.localStorage = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
  global.window = global;
  window.addEventListener = (n, f) => { (L[n] = L[n] || []).push(f); }; window.removeEventListener = noop; window.dispatchEvent = noop;
  global.CustomEvent = global.CustomEvent || function CE(n, o) { this.type = n; this.detail = o && o.detail; };
  global.document = { visibilityState: 'visible', addEventListener: noop, removeEventListener: noop, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], createElement: nada, body: nada() };
  const realSI = global.setInterval; global.setInterval = () => 0;
  const ol = console.log; console.log = noop;
  const USO = [/mensajes enviados|recibidos: \d/, /leídos \d/, /acciones ocultas[^\n]*(enviadas|salieron) \d/, /por tipo/, /\bimage\b|\bfotos? /, /\baudios? por|vídeo por/, /chats? con actividad|de \d+ chats/, /\d+ (contactos|grupos)\b/, /Contactos \(\d/,
    /tiempo con la app/, /· (llamadas|mensajes por la red local|buzón de archivos|archivos de teléfono a teléfono) \d/, /a la vista [^\n·]*\(en \d/, /a la vista \d+ (min|h|s)\b/, /paquetes[^\n]*(enviados|recibidos) \d/, /pantalla encendida/, /salieron \d/, /(enviados|recibidos) \d/, /llegaron \d/, /\d+ de \d+ enviados/, /últ\. msj/, /mensajes [\d,]+ [KM]B/, /internet al abrir el chat[^·\n]*\d+ ve(z|ces)/, /abierta la app/, /elegido por [^\n]*×\d/, /(enviar|recibir) \d+ \(/];
  const lleva = (t) => USO.filter((x) => x.test(t)).map((x) => String(x) + ' → ' + x.exec(t)[0]);
  try {
    const AD = await importSrc('ui/autodiag.js'), us = await importSrc('ui/usage_stats.js'), ds = await importSrc('ui/diag_state.js'), pw = await importSrc('ui/usage_power.js');
    const yo = 'nxyoyo0001', ana = 'nxaaaa1111', beto = 'nxbbbb2222', leo = 'nxcccc3333', dest = new Map(), quiet = new Set(), ahora = Date.now();
    window.NEXO_DIAG_DEV = yo;
    window.bleInterface = { localNexoId: yo, _quietOut: quiet, _msgDest: dest, linkOf: (n) => (n === leo ? 'none' : 'wifi'), groups: { all: () => [{}, {}], list: {} } };
    const contactos = [ana, beto, leo].map((n, i) => ({ nexoId: n, name: ['Ana', 'Beto', 'Leo'][i], lastMessageAt: ahora - 600000 }));
    window.vaultGetAllContacts = window.vaultLoadContacts = () => contactos; mem.nexo_ble_contacts = JSON.stringify(contactos);
    ds.diagStateInit(); us.usageInit();
    const H = window.__nexoUsage.hook, st = (id, s, a) => { dest.set(id, a); (L['nexo:ble:ackStatus'] || []).forEach((f) => f({ detail: { msgId: id, status: s } })); };
    const manda = (id, nx, x, s) => { const m = Object.assign({ msgId: id, _own: true, timestamp: ahora, status: 'sent', text: 'hola' }, x); H('msg', nx, m); st(id, 'sent', nx); if (s) { const a = m.status; m.status = s; H('status', nx, m, a); st(id, s, nx); } };
    for (let i = 0; i < 9; i++) manda('m_txt_' + i, ana, {}, i < 8 ? 'read' : '');
    manda('m_foto', beto, { attachmentType: 'image' }, 'delivered'); manda('m_aud', beto, { attachmentType: 'audio' }, 'delivered');
    for (let i = 0; i < 6; i++) H('msg', ana, { msgId: 'r' + i, _own: false, timestamp: ahora, text: 'x', attachmentType: i ? undefined : 'image' });
    quiet.add('m_oc'); manda('m_oc', ana, { hidden: true }, '');
    [900, 3000, 40000].forEach((ms, i) => { us.usageNoteSent('internet', ana, 'n' + i); us.usageNoteDelivered('internet', ms, 'n' + i); });
    us.usageNoteSpeed('buzon', 'out', 26000, 900); us.usageNoteSpeed('buzon', 'in', 90000, 800); us.usageNoteSpeed('buzon', 'in', 90000, 900);
    us.usageNoteConnect('internet', 800); us.usageNoteConnect('ruta', 700); us.usageNoteConnect('ruta', 900);
    us.usageNotePathFail('internet', 'sin relés'); for (let i = 0; i < 30; i++) us.usageNoteLog('[JUMP] No se pudo reenviar sxab' + (i % 3) + ': ACK timeout (queda en espera)'); us.usageNoteSymptom('cambio_camino');
    ['try', 'try', 'try'].forEach((e) => us.usageNoteWd(e, { dir: 'out' })); us.usageNoteWd('ok', { dir: 'out', act: 60000 }); us.usageNoteWd('ok', { dir: 'out', act: 60000 }); us.usageNoteWd('fail', { dir: 'out', cause: 'el otro no llegó a conectar (90 s)' });
    us.usageNoteWd('use', { why: 'tamaño' }); us.usageNoteWd('ap', { before: 5180, after: 5180 }); us.usageNoteWd('listo', { ms: 60000, usado: true }); us.usageNoteWd('listo', { ms: 60000 });
    const hoy = window.__nexoUsage.key(), h = 3600000;
    mem.nexo_power = JSON.stringify({ [hoy]: { fg: 67 * 60000, fm: 35 * 60000, fd: 10, bm: 12 * h, bd: 107, tmx: 40, tmxAt: ahora, nw: 281e6, nm: 2.7e6, no: 0, mu: { mensajes: 360000, respaldo: 5000 },
      f: { ms: 12 * h, cpu: 32 * 60000, desp: 9 * h, nb: 5e6, k: { pantalla: [7.2 * h, 40], wifi: [12 * h, 1], esc_normal: [13000, 3], esc_rapido: [8000, 2], candados: [21 * 60000, 600], recibir: [19 * 60000, 534] } },
      c: { v: { ms: 0.5 * h, cpu: 0.75 * h, h: { RenderThread: 0.25 * h } }, a: { ms: 10 * h, cpu: 0.5 * h, h: { 'nexo-ws': 0.2 * h } } },
      r: { w: { e: 700000, r: 701731, c: { latido: [497000, 32e6], rele_app: [90000, 9e6], llamada: [1000, 1e6], local: [13000, 1e6], buzon: [14000, 1e6] } } }, hw: { 9: [100000, 40000, h, 0, 900, 1800, 1700, 1700 * 340, 1080, 360, 270, 90, 0, 0, 0, 1700], 10: [50000, 5000, h, h, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] } } });
    // U1 y U2: lo que queda en la bandeja del desarrollador (el mismo texto que sale por el canal)
    AD.setAutoDiagEnabled(true);
    const e1 = AD.autoDiagSendSummary(hoy, us.usageSummaryText(hoy)), res = (AD.autoDiagInbox()[0] || {}).text || '';
    if (process.env.SINUSO_VER) ol(res);
    ok('U1_resumen_sin_uso', e1 === 'local' && res.length > 200 && !lleva(res).length, lleva(res).join(' | ') || e1 + ' ' + res);
    const pide = [/llegó el \d+ %/, /llegó el 91 %/, /en menos de 1 s \d+ %, de 5 s \d+ %/, /buzón de archivos: al mandar, media/, /conexión lista en/, /sin relés ×1/, /no se pudo reenviar: ACK timeout ×30 \(10 por envío\)/, /cambio_camino ×1/, /en segundo plano 8,9 %\/h/, /a la vista 17,1 %\/h/, /40,0 °C/,
      /datos de NEXO: [^\n]*MB/, /datos móviles por uso[^\n]*mensajes \d+ %/, /salió el 67 % \(fallos: el otro no llegó a conectar \(90 s\) ×1\)/, /teléfono despierto 75 %/, /recibir 3 %, 45 por hora/, /preparado al abrir el chat: se usó el 50 %/,
      /procesador de Nexbeat[^\n]*a la vista 150 % \(RenderThread 50 %\) · detrás 5 % \(nexo-ws 2 %\)/, /paquetes por Wi-Fi: 1,4 millones[^\n]*latido de la red local 35 %[^\n]*mensajes, archivos y llamadas 2 %[^\n]*resto 5\d %/];
    ok('U2_lo_tecnico', pide.every((x) => x.test(res)), pide.filter((x) => !x.test(res)).join(' | ') + '\n' + res);
    // U6 (F-226): el resto del Wi-Fi por horas diría a qué horas hubo tráfico y cuántos teléfonos hay en casa: está en lo que se copia a mano, nunca en lo que se manda solo
    const HORAS = /por horas|en el Wi-Fi local|Tor \d+ % del rato/;
    ok('U6_a_mano_si', /resto del Wi-Fi por horas: 9 h 40000 de 100000 \(2 en el Wi-Fi local/.test(us.usageSummaryText(hoy)), us.usageSummaryText(hoy));
    ok('U6_solo_no', !HORAS.test(res), (/^.*(?:por horas|en el Wi-Fi local).*$/m.exec(res) || [''])[0]);
    // U3: un aviso suelto, con uno que de verdad no llegó
    const e3 = AD.autoDiagReport('error', 'prueba'), av = (AD.autoDiagInbox()[0] || {}).text || '';
    if (process.env.SINUSO_VER) ol(av);
    ok('U3_aviso_sin_uso', e3 === 'local' && /ESTADO|CUADRE/.test(av) && !lleva(av).length, lleva(av).join(' | ') || e3 + ' ' + av);
    ok('U6_aviso_no', !HORAS.test(av), av);
    ok('U3_lo_que_fallo', /⇄ [^\n]*llegó el \d+ %[^\n]*pendientes 1/.test(av), av);
    void pw;
    // U5 (F-193): el resumen dice con qué contacto fue cada «congelado» y por qué, por la vista de verdad (ble_link_view.js); abreviado y sin cuentas de uso
    const LV = (await importSrc('ui/ble_link_view.js')).BLE_LINK_VIEW_METHODS, vista = Object.assign({}, LV, { _linkFrozenSeen: new Map(), _linkView: new Map(), net: { peers: new Map([[ana, { up: true, lastRx: ahora }]]) } });
    const real = window.dispatchEvent; window.dispatchEvent = (e) => { (L[e.type] || []).forEach((f) => f(e)); return true; };
    const cg = (nx, why, lostAt, abrir) => { vista._linkFrozen(nx, { frozenUntil: ahora + 120000, why, fails: 3, lostWhy: 'sin_respuesta', lostAt }, abrir); vista._linkFrozen(nx, { frozenUntil: ahora + 180000, why, fails: 4 }); vista._linkFrozen(nx, {}); };
    cg(ana, 'medio_muerto', ahora - 3600000); cg(ana, 'medio_muerto', 0); cg(ana, 'medio_muerto', Date.now()); cg(beto, 'vida_corta', 0); cg(beto, 'medio_muerto', 0, true);
    window.dispatchEvent = real;
    AD.autoDiagSendSummary(hoy, us.usageSummaryText(hoy)); const rc = (AD.autoDiagInbox()[0] || {}).text || '', lc = (/^.*Bluetooth congelado.*$/m.exec(rc) || [''])[0];
    if (process.env.SINUSO_VER) ol(lc);
    ok('U5_congelado_con_quien', /…1111 ×2 \(no terminó de conectar, versión desconocida, por internet se le oye\)/.test(lc) && /…1111 ×1 \(no contestó la prueba de vida, versión desconocida, por internet se le oye\)/.test(lc) && /…2222 ×1 \(se cae enseguida, versión desconocida\)/.test(lc) && /…2222 ×1 \(visto al abrir o volver a la app, versión desconocida\)/.test(lc) && lc.indexOf(ana) < 0 && !lleva(rc).length, lc || rc);
    // U4
    const src = path.join(__dirname, '..', '..', 'src', 'ui'), ad = fs.readFileSync(path.join(src, 'autodiag.js'), 'utf8'), tope = (n) => +new RegExp('\\b' + n + ' = (\\d+)').exec(ad)[1], total = String(tope('MAX_PER_DAY') + tope('CAM_MAX_DAY'));
    const html = AD.autoDiagInnerHtml(), dir = path.join(src, 'i18n'), mal = [];
    fs.readdirSync(dir).filter((f) => /^[a-z]{2}\.js$/.test(f)).forEach((f) => {
      const t = fs.readFileSync(path.join(dir, f), 'utf8') + (fs.existsSync(path.join(dir, f.replace('.js', '_b.js'))) ? fs.readFileSync(path.join(dir, f.replace('.js', '_b.js')), 'utf8') : ''), de = (k) => (new RegExp('^\\s*' + k + ': "([^"]*)"', 'm').exec(t) || [])[1] || '';
      if (!/\{n\}/.test(de('autodiag_sub')) || /30/.test(de('autodiag_sub'))) mal.push(f);
    });
    ok('U4_tope_en_ajustes', total === '22' && html.indexOf(total) >= 0 && html.indexOf('{n}') < 0 && !mal.length, total + ' ' + mal.join(' ') + ' ' + html.slice(0, 700));
    const es = fs.readFileSync(path.join(dir, 'es.js'), 'utf8'), priv = fs.readFileSync(path.join(__dirname, '..', '..', 'web', 'privacidad.html'), 'utf8');
    ok('U4_sin_resumen_de_uso', !/resumen de uso|resúmenes de uso/i.test(es + priv) && /resumen técnico/.test(priv) && /diag_ask_text: "[^"]*resumen técnico/.test(es), 'es.js o privacidad.html');
  } catch (e) { fallos.push('error ' + String((e && e.stack) || e).slice(0, 700)); }
  console.log = ol; global.setInterval = realSI;
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('SINUSO ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})();
