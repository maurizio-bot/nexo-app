// S9: se guarda la prueba de cerca (nearPk) y el chat avisa «Agregado sin prueba de cerca» cuando falta o la llave cambió; los contactos viejos no.
const fs = require('fs'); const path = require('path'); const { importSrc } = require('./srcmod');
(async () => {
  const f = []; const ok = (n, c, d) => { if (!c) f.push(n + (d !== undefined ? ' ' + JSON.stringify(d) : '')); };
  const { sinPruebaCerca: s, sinComprobar: sc, yaHablaron: yh } = await importSrc('ui/near_proof.js');
  ok('A_de_cerca_mismo_pk_sin_aviso', s({ s9: 1, publicKey: 'K1', nearPk: 'K1' }) === false);
  ok('B_internet_sin_prueba_aviso', s({ s9: 1, publicKey: 'K1' }) === true);
  ok('C_pk_cambiada_tras_cerca_aviso', s({ s9: 1, publicKey: 'K2', nearPk: 'K1' }) === true);
  ok('D_viejo_sin_s9_sin_aviso', s({ publicKey: 'K1' }) === false);
  ok('E_verificado_sin_aviso', s({ s9: 1, publicKey: 'K1', verified: 'K1' }) === false);
  ok('F_sin_clave_sin_aviso', s({ s9: 1 }) === false);
  // Dueño 2-01: se quita solo al día de agregarlo si los dos se escribieron; atado a su llave; y queda «sin comprobar en persona» al tocarlo
  const DIA = 86400000, T = 1.8e12, c = { s9: 1, publicKey: 'K1', addedAt: T - DIA }, dos = [{ _own: true }, { _own: false }];
  ok('J_un_dia_y_los_dos', yh && yh(c, dos, T) === true); ok('K_antes_del_dia_no', yh && yh(c, dos, T - 1) === false); ok('L_solo_uno_escribio_no', yh && yh(c, [{ _own: true }, { _system: true }], T) === false && yh(c, [{ _own: false }], T) === false);
  ok('M_con_llave_por_aceptar_no', yh && yh(Object.assign({ pendingKey: 'K2' }, c), dos, T) === false);
  ok('N_hablado_sin_aviso', s({ s9: 1, publicKey: 'K1', habladoPk: 'K1' }) === false); ok('O_cambia_la_llave_vuelve', s({ s9: 1, publicKey: 'K2', habladoPk: 'K1' }) === true); ok('P_sigue_sin_comprobar', !!sc && sc({ s9: 1, publicKey: 'K1', habladoPk: 'K1' }) === true);
  const r = (p) => fs.readFileSync(path.resolve(__dirname, '..', '..', 'src', 'ui', p), 'utf8');
  ok('G_alta_estampa_s9', /s9:\s*1/.test(r('ble_helpers.js')));
  ok('H_nearAdd_guarda_nearPk', /nearPk/.test(r('ble_near_req.js')));
  ok('I_banner_usa_sinPruebaCerca', /sinPruebaCerca\(c\)/.test(r('e2e_banner.js')) && /chat_e2e_nonear/.test(r('e2e_banner.js')));
  console.log('S9NEARPK ' + JSON.stringify({ fallos: f, resultado: f.length ? 'FALLO' : 'OK' })); process.exit(f.length ? 1 : 0);
})().catch((e) => { console.log('S9NEARPK ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack).slice(0, 400) })); process.exit(1); });
