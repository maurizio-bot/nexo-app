// 3236 (diagnóstico del dueño 18-11: tres textos a un contacto salieron «entregado» y 8 s después «fallido»): un mensaje que el otro ya
// confirmó (entregado/leído) no puede pasar a «fallido» en pantalla; uno que aún no se confirmó sí. Función pura.
// Uso: node estadofallido.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');

(async () => {
  const r = { prueba: 'estadofallido' };
  const { _canUpgradeStatus } = await importSrc('ui/chat_format.js');
  r.entregado_no_pasa_a_fallido = _canUpgradeStatus('delivered', 'failed') === false;
  r.leido_no_pasa_a_fallido = _canUpgradeStatus('read', 'failed') === false;
  r.enviando_si_falla = _canUpgradeStatus('sending', 'failed') === true;
  r.enviado_si_falla = _canUpgradeStatus('sent', 'failed') === true;
  r.sin_estado_si_falla = _canUpgradeStatus(null, 'failed') === true;
  // L6 F31c / P-32c (16-12, c1 revisora): «fallido» es terminal para un envío viejo (sending/sent/pending/queued), pero un acuse REAL
  // (entregado/leído) sí lo corrige: el mensaje sí llegó. Prueba-cambiada: antes decía failed→sent = true.
  r.fallido_no_vuelve_a_enviado = _canUpgradeStatus('failed', 'sent') === false;
  r.fallido_no_vuelve_a_enviando = _canUpgradeStatus('failed', 'sending') === false;
  r.fallido_no_vuelve_a_pendiente = _canUpgradeStatus('failed', 'pending') === false && _canUpgradeStatus('failed', 'queued') === false;
  r.fallido_se_corrige_con_entregado = _canUpgradeStatus('failed', 'delivered') === true;
  r.fallido_se_corrige_con_leido = _canUpgradeStatus('failed', 'read') === true;
  // c1 (revisora 10:18): «Intentar ya» es un intento NUEVO: failed→sending SOLO con la bandera, nunca failed→sent; y retryNow la manda
  r.reintento_manual_vuelve_a_enviando = _canUpgradeStatus('failed', 'sending', true) === true && _canUpgradeStatus('failed', 'sent', true) === false;
  const fsx = require('fs'), pth = require('path'), SRC = pth.resolve(__dirname, '..', '..', 'src', 'ui');
  r.retryNow_pasa_la_bandera = /NEXO_updateMessageStatus\(msgId, 'sending', true\)/.test(fsx.readFileSync(pth.join(SRC, 'envio_estado.js'), 'utf8')) &&
    /_canUpgradeStatus\(current, status, nuevoIntento\)/.test(fsx.readFileSync(pth.join(SRC, 'render.js'), 'utf8'));
  r.fallido_sigue_fallido = _canUpgradeStatus('failed', 'failed') === true;
  r.no_degrada_entregado = _canUpgradeStatus('delivered', 'sent') === false;
  r.resultado = Object.keys(r).filter((k) => k !== 'prueba').every((k) => r[k] === true) ? 'OK' : 'FALLO';
  console.log('ESTADOFALLIDO ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})();
