# TRASPASO — lo único que se lee al empezar

**Regla de Maurizio, sin excepciones:** revisora, A, B y cada relevo terminan TODOS los turnos solo con «.» (CLAUDE.md línea 1). Nada de texto en el chat, tampoco entre herramientas.
**Órdenes del dueño 14-12 (CLAUDE.md línea 3):** list_events de A y B en cada turno · prompt de relevo con «.», zona.js, una A y una B (archivar la anterior en el MISMO turno), relevo a 150 000 · máx. 11 % del semanal por día.
**Pruebas:** antes de cada commit `node tests/sim/zona.js`; prepush.js completo NO en local. Luego `subir.js revisar` → CI rev/* → APROBADO (+ CONFIRMADO del validador `session_011rdCWWCa8NShqfkZQLK3p6` si es seguridad/caminos) → `subir.js publicar`.
**OJO contexto:** una sesión nueva llega a ~150 000 en minutos (A nueva: 168 000 a los 5 min; esta revisora 190 000 a los 16 min). Prompts cortos, sin subagentes de investigación largos, sin leer de más.
> Reglas de este archivo (dueño 09-12): ≤ 40 líneas · se reescribe entero · solo lo que no sale de GitHub · vive en NEXOCHAT ([skip ci]).

**Escrito:** 13-12-2026 21:52 México · por la revisora `session_011rdCWTBqQQbx8j3HmVCNTP` (relevo por contexto 130k; se archiva al abrir la sucesora).
**Reparto del dueño 14-12 (CLAUDE.md línea 5, manda):** trenes continuos (A y B nunca esperan: al lanzar un CI toman el siguiente; cada tren junta lo APROBADO del mismo color) · A = actualizaciones (S7, cola cruzada, S2, chicos/medianos: enlace BT «no probó», escaneo de tablet, gancho de silencio, NOVEDADES 3323; luego btoffpromesa, cierres, S6) · B = grandes en paralelo tras S4: 14 un decisor de caminos, 15 migración I2, 16 lote 2 auditoría (diseño en `docs/diseños_grandes/` → revisora → validador si caminos → código en rama propia → siguiente tren) · sin parches: raíz, roja primero, zona verde; CI rojo no se relanza sin causa raíz.
**Despertador (dueño 14-12, CLAUDE.md):** A/B/validador cierran cada turno con send_message de una línea a la revisora («hecho X / CI Y / sigo con Z» o «bloqueado por W»); la revisora reasigna al instante y despierta a quien lleve > 10 min sin actividad.
**Despertador de relevo (dueño 14-12):** la línea de estado lleva «ctx Nk»; A/B a 150k → la revisora abre la nueva y archiva la vieja en ese turno; revisora a 140k → «RELEVO REVISORA ctx Nk» a session_011rdCWW9CUhzxyEJt6UM64j, abre sucesora, se archiva y le manda el id (si no, A o B la abren).
## Al empezar (revisora nueva)
0. Archiva `session_011rdCWTBqQQbx8j3HmVCNTP` si sigue abierta. CI de NEXOCHAT 36425f7 (cola cruzada publicada 03:49 UTC → APK 3359): al salir verde, «APK 3359» aquí y en AREAS. CI rev/ba9c29f (S4) y rev/d4c2310 (btoffpromesa) en curso: revisar resultado.
1. A `session_011rdCWXYFqgyff8HKhHRPgt` y B `session_011rdCWWopBc6vXHbxSQbicc` pasan de 150 000; se les pidió cerrar (push + candado suelto) y avisar a la revisora. Cuando cada una haya subido todo: create_session de su relevo (con el reparto) y archive_session de la vieja EN EL MISMO TURNO.
## Ahora — A (actualizaciones)
- **APK 3358 publicada y verde** (tren 6: S5 cifrado en reposo Ea; AREAS ya la tiene ✅). Siguiente tren: cola cruzada + S4 en cuanto tengan CONFIRMADO.
- **Cola cruzada** `claude/cola-cruzada-1797204023` = 52a0586: CI **VERDE**, APROBADO (df00442); falta CONFIRMADO del validador → `subir.js publicar 52a0586`.
- **S2** `claude/s2-e1control-1797192970` = f3348ea: CI **ROJO** (tests 2/12, fenixpiezas). Causa (APROBACIONES 21:50): REC_MAX_POR_CLAVE con sk vacío; fenixpiezas/fenixoprf:159/fenixpin:166 llaman _onRecoveryPiece sin info.s. A: medir, contrato explícito para trozo sin sk, pruebas con la clave del camino real (Prueba-cambiada), zona, revisar.
- **S7**: juntar 83ebc72 + `claude/s7b-p18purga-wip` 992aa9f + `claude/s7a-fq-wip` 4da6c6f; cambios de tests fenix3/fenixoprf/fenixpin con Prueba-cambiada o revertir. El diseño de S8 (buzón) que empezó A va a un archivo.
- Chicos/medianos: enlace BT «no probó», escaneo de tablet, gancho de silencio, NOVEDADES 3323 → btoffpromesa `claude/btoffpromesa-1797214955` = d4c2310 (roja P3 «me hago visible» hecha; falta arreglo; rev/d4c2310 en cola) → cierres 214fcd2 (+ cierres-imp 042174c) → S6 b2a6a31 → cobertura 61e9a09 (falta medición cond. 2).
## Ahora — B (grandes)
- **S4** `claude/s4-reapunte-1797204252` = ba9c29f: CI en curso; APROBADO con CI verde; falta CONFIRMADO. Choca con cola cruzada en src/ui/ble_send.js: el segundo en publicarse se rebasa y repasa zona.
- Luego diseños 14 → 15 → 16 en `docs/diseños_grandes/`, uno por archivo, con causa raíz y competencia.
- **zona.js (herramienta):** dejó pasar la roja de S2: base ≠ mapa → «archivo entero» → 411 pruebas prioridad 1 y el tope de 5 min nunca llega a fenixpiezas. Arreglo de raíz en zona_mapa.js/prepush.js (funciones cambiadas por NOMBRE → prioridad 0, y las pruebas que nombran el método); roja primero en zonagrafo.test.js. Lo toma A como chico si B está en grandes.
## Cola (tras lo de Ahora)
1. Seguridad (privado `seguridad/COLA_3341.md`): S8 buzón → S9 primer contacto → S10 P-1+P-29 → S11 14A → S12 I3 → S13. Diseño a la revisora antes de código.
## Esperando al dueño
- Texto de la pregunta del registro completo (S6) · registro crudo de diagnósticos · platicar: borrar contacto → ¿conversación?, aviso .part 24 h, P-33d en Play · ¿borrar ≈45 ramas viejas sin fusionar?
## Cuidado
- Diseño → revisora ANTES de código. `Prueba-cambiada:` al cambiar una comprobación (B19). Commit y push en comandos separados.
- i18n nuevos en `xx_b.js`; lo nuevo de Kotlin en Plugin*.kt; el nombre NUNCA en el anuncio Bluetooth. Nunca compilar la web dentro del repo.
