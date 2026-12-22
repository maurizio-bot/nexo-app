// F1 E1 base (diseño APR + CONF g1–g6): oído por RELOJ REAL (módulo puro + NetLink.oidoAhora; aún NO cambia el ruteo). Fondo 5 h → no oído;
// una trama vieja/repetida no renueva; el reloj hacia atrás no da por oído; nunca baja el camino ni cambia la presencia visible. Uso: node presence_clock.js [dir_build]
'use strict';
const fs = require('fs'), path = require('path');
const { importSrc } = require('./srcmod');
(async () => {
  const P = await importSrc('net/presence_clock.js'), E = await importSrc('core/ruta/elegir.js');
  const r = {}, T = 1_700_000_000_000, H = 3600_000;
  // g: oído fresco por reloj real
  r.fresco_reciente = P.oidoFresco(T - 100_000, T, 0, P.OIDO_NET_MS) === true;
  r.fondo_5h = P.oidoFresco(T - 5 * H, T, 0, P.OIDO_NET_MS) === false;                // #42: 5 h «en línea» falsas
  r.un_aviso_perdido_no_lo_da_por_callado = P.oidoFresco(T - 250_000, T, 0, P.OIDO_NET_MS) === true;   // #27/#32/#35
  r.reloj_atras_vence = P.oidoFresco(T + 60_000, T, 0, P.OIDO_NET_MS) === false;       // g2
  r.mis_ratos_sin_reles_no_cuentan = P.oidoFresco(T - 400_000, T, 200_000, P.OIDO_NET_MS) === true;
  r.sin_oir_nunca = P.oidoFresco(0, T, 0, P.OIDO_NET_MS) === false;
  // g1: replay / futuro
  r.vieja_no_renueva = P.renuevaOido(T - 1000, T - 5000, T) === false;
  r.repetida_no_renueva = P.renuevaOido(T - 1000, T - 1000, T) === false;
  r.futura_no_renueva = P.renuevaOido(T - 1000, T + 60_000, T) === false;
  r.nueva_renueva = P.renuevaOido(T - 100_000, T - 1000, T) === true;
  r.detras_solo_con_otro_carril = P.netDetras(true, false, true) === true && P.netDetras(true, false, false) === false && P.netDetras(true, true, true) === false && P.netDetras(false, false, true) === false;
  // F1 no agrega ni cambia texto/íconos de presencia (dueño 20-12)
  r.sin_texto_visible = !/presence_clock[\s\S]{0,40}(t\(|i18n)/.test(fs.readFileSync(path.join(__dirname, '..', '..', 'src/net/presence_clock.js'), 'utf8'));
  r.oidoAhora_en_net_link = /oidoAhora\((?:self, )?nexoId\)[\s\S]{0,200}oidoFresco\(rx, now/.test(fs.readFileSync(path.join(__dirname, '..', '..', 'src/net/net_link.js'), 'utf8'));
  const ok = Object.keys(r).filter((k) => typeof r[k] === 'boolean').every((k) => r[k]);
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('PRESENCECLOCK ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('PRESENCECLOCK ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack).slice(0, 400) })); process.exit(1); });
