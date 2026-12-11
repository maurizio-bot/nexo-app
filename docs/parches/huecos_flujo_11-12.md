# Huecos por donde se para el flujo (11-12, revisora) — cerrar YA

**Orden del dueño (11-12 15:55):** «que no haya huecos: que hagan su trabajo sin parar y sin buscar excusas; que no los encuentre sin
hacer nada y sin resolver ningún problema». **Prioridad 1 del ejecutor** en cuanto publique la APK en curso (antes de G). Lo que toca
bloqueos (B5) se aplica en modo «Default» con el dueño en pantalla. Complementa A–I de `apk_9h_raiz_11-12.md` (aprobados).

Cada hueco: qué pasó HOY (medido) → cierre forzado (no confiado a que la sesión se acuerde).

| # | Hueco (evidencia 11-12, hora México) | Cierre |
|---|---|---|
| K1 | **El ejecutor se queda quieto con el CI en curso.** 15:20–15:50 sin hacer nada con #3305 corriendo; B22 lo dejó pasar porque acababa de hacer commit (< 20 min) y además frena **una sola vez** (`stop_hook_active`). | `gancho_stop.js` B22: con zona o CI en curso, cerrar el turno exige un **relleno vivo**: worktree o rama del paquete siguiente de la Cola con cambios POSTERIORES al último push. El commit del propio paquete no cuenta. La salida de emergencia (2.º cierre) queda, pero apunta en `builds/parado.log` y la revisora lo despierta en ≤ 10 min (K3). |
| K2 | **Rojo con «tope de seguridad»:** REVISION «Trabajo sin el dueño» 4 dice «dos CI rojos por la misma causa → se para». Es una excusa escrita para parar. | Se cambia a: **se revierte ese paquete, sale la APK con lo verde y se sigue con el siguiente de la Cola**; la causa se anota y se avisa al dueño en una línea. Nunca «se para». |
| K3 | **Nadie despierta al ejecutor.** Una sesión en la nube quieta solo despierta con un mensaje o un aviso programado; a la de trabajo le negaron `send_later` (límite de linaje 8) y quedó sin despertador. | La **revisora es el despertador**: en cada vuelta (≤ 10 min, REVISORA C2), ejecutor quieto > 10 min sin relleno vivo → `send_message` prioridad `now` con el paquete exacto que debe tomar. Si al ejecutor le niegan `send_later`, la revisora programa el aviso del CI a la hora de término. |
| K4 | **La vigilancia del CI muere con la sesión** (14:20 relevo; #3304 rojo 14:52 visto 14:58). | = H de `apk_9h_raiz_11-12.md`: TRASPASO con run + hora de término antes de relevar/archivar (`gancho_stop.js`); la revisora alinea su vuelta al fin de cada `rev/*`. |
| K5 | **El tope de 3 h solo avisa** (08:31 se pasó; nadie cambió de plan; 10 h sin APK). | = C de `apk_9h_raiz_11-12.md`: pasadas 3 h, solo se permite commit de la app lista, arreglo del rojo o `git revert`. |
| K6 | **Herramientas antes que la app** (06:50–10:55, 4 h sin commit de la app). | = B de `apk_9h_raiz_11-12.md` + REVISION «Cadencia» 2 forzada: con un paquete de la app en la Cola, `gancho_bash.js` niega el commit de herramientas que no sean arreglo de un bloqueo roto. |
| K7 | **Candado de sesión muerta traba 2 h** (`CADUCA_H = 2`). | `candado.js`: caduca a **45 min** sin refrescar; lo refrescan también cada commit y cada cierre de turno, no solo zona/subir. |
| K8 | **La sesión de trabajo se reconoce por el título «Sigue…».** La de las 14:20 (abierta desde el teléfono, «Información del ejecutor actual») tomó el candado: B25 (`gancho_sesiones.js`) y la revisora (REVISORA §3) la buscan por título y no la ven. | La sesión de trabajo es **la que tiene el candado** (`candado.js`), no la del título. B25 y la revisora la identifican por el candado. |
| K9 | **La revisora no leyó sus reglas:** el encargo de relevo decía «vueltas cada 30 min» contra REVISORA C2 (≤ 10 min); con eso el rojo de #3304 y la parada de 30 min pasaron sin verse. | El encargo de cada revisora nueva empieza siempre por «lee `docs/REVISORA.md`» y no repite números que ya estén ahí (REVISORA §7, corregido hoy). |
| K10 | **Reintento de `ci.js` (inestable) como parche** (#3304: Agregar 1,6 s con tope 1,5; en NEXOCHAT 1,4 s). | Queda como PARCHE dicho así; la raíz (pintado bimodal 0,5/1,5 s al abrir Agregar) entra a la Cola con causa en ≤ 24 h (F/I). La revisora lo vigila. |

## Orden de aplicación (ejecutor)
1. Publicar la APK en curso si está verde.
2. K2 y K8 (texto en REVISION.md y `gancho_sesiones.js`: chicos, B5) + K1 y K7 (ganchos, B5) con su prueba en `ganchos.test.js`
   (roja antes / verde). Luego A–I.
3. Vuelve a G y a la Cola. Todo esto es herramienta: sube con `[skip ci]` y su zona, sin APK y sin atarse a un paquete de la app (B).
