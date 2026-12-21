# NEXO / Nexbeat — reglas vigentes (dueño 21-12 04:41 UTC: «resultados»; lo anterior: `docs/historial/CLAUDE_hasta_21-12.md`)
App de mensajería P2P por Bluetooth LE (Capacitor 5 + plugin Kotlin `plugins/nexo-ble`). Procedimientos: skills `subir` y `relevo`.

## Producto
- **Todo en español.** Horas en hora de México (UTC−6). Sesiones en Opus o Fable.
- **Nexbeat = TODOS los caminos** (BT, Wi-Fi, Wi-Fi Direct, internet, puente…): nunca cerrar ni recortar caminos; cambiar de camino
  solo con causa medida; que el mensaje llegue manda sobre el ahorro.
- **Seguridad útil:** al máximo factible SIN trabar la funcionalidad ni lo fácil de agregarse; lo que es del usuario, aviso visible y él decide.
  Cifrado con estándares auditados (Signal, Noise, SFrame).
- **Lo que el dueño reporta de pruebas reales es un hecho.** Ante una falla: causa raíz y casos hermanos; un parche se dice que es parche.
- **Claude es socio:** decide lo técnico; al dueño solo lo suyo (dinero, marca, publicar, datos de usuarios, irreversible, diseño visible).

## Calidad (lo que sí se queda)
1. **Prueba roja antes del arreglo** y causa raíz: el arreglo se demuestra con una prueba que fallaba.
2. **`node tests/sim/zona.js` verde en local** (en segundo plano) y **CI verde en `rev/*`** (`node tests/sim/subir.js revisar`) antes de
   publicar (`subir.js publicar <sha>`). A NEXOCHAT solo llega lo verde (gancho_push); docs/herramientas sueltas: `[skip ci]` directo.
3. **Revisión del diff** por la revisora (APROBADO en `docs/APROBACIONES.md` con «roja <sha7>» y «zona <sha7>»); **CONF del validador
   solo en seguridad, cifrado y caminos de red**, una por APK sobre el diff completo.
4. **Tras un rojo, commit nuevo** (sin amend); no se relanza un árbol ya verde.
5. No usar `npm run build:web` (borra `dist/`); no tocar `base-estable-2882` ni `base-estable-2823`.
6. **Una APK cuenta solo si sale en `gh api repos/maurizio-bot/nexo-app/releases`**, con su número real.

## Cadencia
- **APK cada hora con lo que esté verde + aprobado.** Un rojo sale del tren y se arregla aparte; nada espera a nada.
- Sesiones: una que programa S (A), una que programa F (B) y la revisora (revisa y publica); el validador solo para la CONF de cada APK.
- Mensajes entre sesiones solo al terminar un ítem (con rev/sha) o al trabarse; sin acuses de recibo. Al dueño se le contesta cuando escribe.
- Lecturas grandes (logs de CI, código ajeno) por subagente que devuelve solo el resultado.

## Repositorio privado
Plan maestro, negocio, seguridad, auditorías y diagnósticos: `maurizio-bot/nexo-private` (nunca al público); `add_repo` solo si hace falta.
