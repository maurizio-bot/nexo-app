// P1 (diagnóstico real 01-11, pedido del dueño): la VIDEOLLAMADA por INTERNET no transmitía vídeo. Causa: calls.js solo
// dejaba salir los fotogramas de vídeo por Wi-Fi (lan:); por net: se descartaban TODOS (en el log: audio 4172 frames OK
// pero «vídeo enviado 0»). Arreglo: el vídeo sale por lan: y por net: cuando es Tor DIRECTO (net.via==='tor'); por relés
// no (los inundaría y llegaría con retraso), ni por Bluetooth. Esta prueba comprueba el gate `_videoLinkOk` de forma
// determinista (sin red real). Uso: node netvideo.js
'use strict';
const { importSrc } = require('./srcmod');
(async () => {
  const r = { prueba: 'netvideo' };
  const { createCalls } = await importSrc('ui/calls.js');

  // net.via(nx) controlable; el resto del ble, lo mínimo que toca el gate.
  var viaVal = 'relés';
  const ble = {
    localNexoId: 'nxa0000001',
    net: { via: function () { return viaVal; }, canReach: function () { return true; } },
    lan: { canReach: function () { return false; }, quality: function () { return { up: false }; } },
    _bleReadyFor: function () { return null; },
  };
  const calls = createCalls(ble, function () { return { start: function () { return Promise.resolve({}); } }; });

  // Wi-Fi misma red: el vídeo SIEMPRE puede
  r.lan_ok = calls._videoLinkOk('lan:nxb0000002', 'nxb0000002') === true;
  // Internet por Tor DIRECTO: el vídeo puede
  viaVal = 'tor';
  r.net_tor_ok = calls._videoLinkOk('net:nxb0000002', 'nxb0000002') === true;
  // Internet por RELÉS: el vídeo NO (inservible con 15 fps); el audio seguiría aparte
  viaVal = 'relés';
  r.net_reles_no = calls._videoLinkOk('net:nxb0000002', 'nxb0000002') === false;
  // Bluetooth (una MAC): el vídeo NO cabe
  r.bt_no = calls._videoLinkOk('aa:bb:cc:dd:ee:ff', 'nxb0000002') === false;
  // Sin enlace: NO
  r.sin_enlace_no = calls._videoLinkOk(null, 'nxb0000002') === false;
  // canVideo sigue permisivo por internet (para PODER iniciar la videollamada; el audio va enseguida)
  // (no dependemos de _link aquí; solo comprobamos el gate de fotogramas, que es lo que fallaba)

  // Compartir pantalla parte 3 (3055, dueño 13-11): donde el vídeo no va, la pantalla va en DIAPOSITIVAS: por Bluetooth y por
  // relés (antes, por relés no salía ninguna imagen); por Wi-Fi y por Tor directo, no (va el vídeo)
  viaVal = 'relés';
  r.diapos_reles = typeof calls._slidesLinkOk === 'function' && calls._slidesLinkOk('net:nxb0000002', 'nxb0000002') === true;
  r.diapos_bt = typeof calls._slidesLinkOk === 'function' && calls._slidesLinkOk('aa:bb:cc:dd:ee:ff', 'nxb0000002') === true;
  viaVal = 'tor';
  r.diapos_no_tor = typeof calls._slidesLinkOk === 'function' && calls._slidesLinkOk('net:nxb0000002', 'nxb0000002') === false;
  r.diapos_no_wifi = typeof calls._slidesLinkOk === 'function' && calls._slidesLinkOk('lan:nxb0000002', 'nxb0000002') === false;
  r.diapos_no_sin_enlace = typeof calls._slidesLinkOk === 'function' && calls._slidesLinkOk(null, 'nxb0000002') === false;

  // La CÁMARA en imágenes pequeñas (3055, dueño 13-11: «sí, la cámara también en baja calidad por relés»): solo por relés
  const cs = (l) => typeof calls._camSlidesLinkOk === 'function' && calls._camSlidesLinkOk(l, 'nxb0000002');
  viaVal = 'relés';
  r.camara_reles = cs('net:nxb0000002') === true;
  r.camara_no_bt = cs('aa:bb:cc:dd:ee:ff') === false && typeof calls._camSlidesLinkOk === 'function';
  r.camara_no_wifi = cs('lan:nxb0000002') === false && typeof calls._camSlidesLinkOk === 'function';
  viaVal = 'tor';
  r.camara_no_tor = cs('net:nxb0000002') === false && typeof calls._camSlidesLinkOk === 'function';
  // 3058 (diagnóstico 07:28): en una VIDEOLLAMADA que sigue por Bluetooth, la cámara también en imágenes (cada 4 s; por relés 2 s);
  // en una llamada de voz, no
  calls.call = { nx: 'nxb0000002', video: true };
  // dueño 27-12 («o es video o no es video»): con el video por Bluetooth encendido, ninguna foto suelta; apagado, como antes. Por relés, igual
  const w0 = global.window; global.window = Object.assign({}, w0, { NEXO_VIDEO_BT: false }); const apagado = calls._camSlideMs('aa:bb:cc:dd:ee:ff'); global.window = { NEXO_VIDEO_BT: true }; const prendido = calls._camSlideMs('aa:bb:cc:dd:ee:ff'); if (w0) global.window = w0; else delete global.window;
  r.camara_bt_en_videollamada = cs('aa:bb:cc:dd:ee:ff') === true && apagado === 4000 && prendido === Infinity && calls._camSlideMs('net:nxb0000002') === 2000;
  r.camara_no_wifi_en_videollamada = cs('lan:nxb0000002') === false;
  calls.call = { nx: 'nxb0000002', video: false };
  r.camara_no_bt_en_voz = cs('aa:bb:cc:dd:ee:ff') === false;
  calls.call = null;

  const ok = r.lan_ok && r.net_tor_ok && r.net_reles_no && r.bt_no && r.sin_enlace_no &&
    r.diapos_reles && r.diapos_bt && r.diapos_no_tor && r.diapos_no_wifi && r.diapos_no_sin_enlace &&
    r.camara_reles && r.camara_no_bt && r.camara_no_wifi && r.camara_no_tor &&
    r.camara_bt_en_videollamada && r.camara_no_wifi_en_videollamada && r.camara_no_bt_en_voz;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('NETVIDEO ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error('NETVIDEO FALLO:', e && e.stack); process.exit(1); });
