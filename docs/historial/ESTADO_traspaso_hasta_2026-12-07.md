# TRASPASO (historial) — bloques del 07-12, sacados el 08-12

- **07-12 ~16:00 México — diag. automático S24 3239 14:58 (Vivo «ble→ninguno»): sin fallo de caminos.** El corte BT era de con la app
  detrás (Vivo con la app dormida) y entró al volver. Arreglo [skip ci] (próxima APK): `calidad_live` no lo cuenta si el corte real
  (evAt) es de antes de volver; el registro dice «cortado hace N s» (caminotarde C4). Apuntado en el privado. Nada pendiente.
- **07-12 ~19:15 México — CI 3246 ROJA (`ridsecreto.js`: al agregar un contacto con carga no se intercambiaban las claves) →
  ARREGLADA DE RAÍZ; sesión «Sesiones pendientes y responsabilidades» = ÚNICA responsable** («APK security testing» y «Diagnóstico
  cambio de camino» archivadas sin pendientes; sigue abierta solo «Fenix project completion»). Dos causas: **(1) nativo:** la regla 3059
  del reensamblado tomaba por «mensaje nuevo» el objeto interno `"b2":{"v":2,…}` del saludo (kx) cuando el corte del trozo caía justo
  delante (MTU 247 + nombre de 1 letra: SIEMPRE; en campo según MTU y largo del nombre): tiraba la cabeza del saludo y subía el b2
  suelto (los «Mensaje sin cifrar atribuido… tipo ?, ~2185 car.» de los diagnósticos). Arreglo a los dos lados: `Utf8Split.split` no
  deja que un trozo del medio empiece como un mensaje; `SafeJson.expectsValue` en `PluginRx`/`SinAppCore` (no resincroniza si lo
  pendiente acaba donde toca un valor); igual en `native_mock.js` (`opts.kotlin3246` = como antes). **(2) app:** un JSON sin cifrar y
  SIN id de un no-contacto lo agregaba como contacto SIN clave (`ble_receive.js`: el descarte exigía id; se saltaba la bandeja 7A) y
  `_onNearReq` ya no le ponía la clave («ya es contacto»). Prueba `kxcortado.js` K1–K4 (roja antes: nativo viejo K1/K2, app vieja
  K3/K4); Kotlin `SafeJsonTest`/`BinFrameTest`/`SinAppCoreTest`; `ridsecreto` 4/4 con carga; `trozocortado` verde.
  **CI APK 3247 (e1a647a) VERDE 07-12 21:35 México**, dueño avisado. Fénix Entorno fase 2 puntos 1–4 en NEXOCHAT (0e78151 [skip ci],
  462 verdes; entra en la PRÓXIMA APK); sesión «Fenix project completion» archivada. Falta de Fénix: (5) retrato/firma vivos (pantallas
  al dueño antes), fotos/archivos en el respaldo, (6) encenderlo (4 textos al dueño) y medir en teléfonos reales.
  **Dueño 08-12 ~23:00 México: «sí a todo»:** retrato vivo (cara + voz) Y firma viva, ambos (firma primero; pantallas al dueño
  antes de cada uno); los 4 textos `fe_claim_me`, `fe_yes_auth`, `fe_yes_nolock`, `fe_hold_send` APROBADOS tal cual.
