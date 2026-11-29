// 29-11 (contrato F7 y A.6.2 «toque y esperar»; revisión adversaria G3): cuando el camino contesta que la app del otro CALLA (duerme), el
// calendario volvía a intentar cada 60 s sin tope: 480 intentos en 8 h a quien no puede contestar (lo que recrea el «zombi»).
//  D1  8 h dormido: los intentos se espacian (1 min, 2, 4, 8, 16 y luego cada 30 min): como mucho 25 en 8 h;
//  D2  entre un intento y el siguiente nunca pasan más de 30 min (no se abandona: al despertar sale en ≤ 30 min, o al instante con el
//      aviso «contacto visto» de cualquier camino);
//  D3  en cuanto un envío se acepta, la espera vuelve a empezar desde 1 min.
// Contraprueba (build anterior): D1 falla (480 intentos).
// Uso: node dormido.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');
(async () => {
  const r = { prueba: 'dormido' };
  const C = await importSrc('core/ruta/calendario.js');
  const cal = new C.Calendario({ rnd: () => 0.5 });
  const T0 = 1800000000000, FIN = T0 + 8 * 3600000, CALLA = { error: { tipo: 'DORMIDO', causa: 'APP_CALLA' } };
  cal.crear({ msgId: 'm1', nx: 'nxb0000002', tipo: 'TEXTO', chars: 40 }, T0);
  let now = T0, n = 0, maxGap = 0, last = T0; const gaps = [];
  while (now < FIN) {
    const d = cal.debidos(now);
    if (d.length) {
      cal.salidas = {};                       // (el cupo por contacto no es lo que se mide aquí)
      cal.salir('m1', 'ble.gatt', now); cal.resultado('m1', 'ble.gatt', CALLA, now);
      n++; if (n > 1) { gaps.push(Math.round((now - last) / 60000)); maxGap = Math.max(maxGap, now - last); } last = now;
    }
    now += 10000;
  }
  r.intentos_8h = n; r.primeros_min = gaps.slice(0, 8); r.max_hueco_min = Math.round(maxGap / 60000);
  r.D1 = n <= 25 && n >= 10;
  if (process.env.CONTRA) { console.log('DORMIDO_CONTRA ' + JSON.stringify({ intentos_8h: n })); process.exit(r.D1 ? 1 : 0); }
  r.D2 = maxGap <= 30 * 60000 + 10000 && gaps.slice(0, 5).join() === '1,2,4,8,16';
  // D3
  cal.salidas = {}; cal.salir('m1', 'net.relay', now); cal.resultado('m1', 'net.relay', { aceptado: true, donde: { tipo: 'rele', url: 'wss://a' } }, now);
  cal.republicar('m1', 'LISTA_NUEVA', now);
  cal.salidas = {}; cal.salir('m1', 'ble.gatt', now); cal.resultado('m1', 'ble.gatt', CALLA, now);
  r.tras_aceptar_min = Math.round((cal.get('m1').proximoAt - now) / 60000);
  r.D3 = r.tras_aceptar_min === 1;
  r.resultado = r.D1 && r.D2 && r.D3 ? 'OK' : 'FALLO';
  console.log('DORMIDO ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('DORMIDO {"resultado":"FALLO","error":' + JSON.stringify(String(e && e.stack)) + '}'); process.exit(1); });
