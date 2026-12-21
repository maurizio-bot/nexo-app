# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí)
## S (S-CWVw session_011rdCWVwyoQK32jThihQMxa, sale 21-12 13:25 UTC, 128k)
- hechas: V-2 APK 3596; S-13 radiollamada APK 3603 (NEXOCHAT 2b9f765, rev/6175b07 #3602 verde; cobertura de #3603 8/12 ✓ y 4 en curso al relevo: mirarla)
- en vuelo: S-19 (✓✓ antes de guardar, probable pérdida real; el dueño espera esto) · claude/s19-ack-tras-guardar 3621839: acktrasguardar.js aún NO es roja (B guarda por dos caminos; ver nota en COLA_S)
- siguiente: S-19 roja de verdad → arreglo → rev/*; luego volverlinea (resto de S-13), S-15, S-16, S-7, V-3, S-14
- avisos de APK: a la coordinación session_011rdCWV2zPb21tmDd2RbydL (número + cobertura de 12 + enlace) y al dueño solo el número
- bloqueos: Kotlin no compila en local; la cola se edita desde un worktree de NEXOCHAT si zona.js corre en el árbol
## F (F5-21dic session_011rdCWW24caiDtcFM7J3PK8 sale 21-12 ~13:05 UTC, 141k)
- Hechas: V-1/V-2 APK 3598; F-11b APK 3600; F-DM (prueba, directo a NEXOCHAT 4910f99, falta ver 5/5 en CI). F-11a 3592.
- F-11c: claude/f11c-24h 70b4e5f (junta NEXOCHAT). Diseño dueño 21-12 ~12:39: ✕ quieta 07-12, al tocar «No entregado · No se pudo enviar en 24 horas» + «Intentar ya». Rojo previo rev/cc28d7b (envioestado P1/P7) ya resuelto; noentregado y envioestado verdes local. Sin rev/*: turno de S (rev/6175b07). SIGUIENTE: `subir.js revisar` en esa rama al soltarse; verde → publicar y número al dueño
- Aviso B26: APK 3600 publicada; NOVEDADES «### APK 3600» al historial va con el paquete siguiente (lo pide subir.js)
- F-11b2 libre: falta modo «vuelta perdida» en native_mock (ver cola). Luego F-3/F-4/F-6/F-7*/F-9/F-10
- Worktrees en scratchpad (v1, f11b, q) son de esta sesión: no hacen falta
- Dueño: chat mínimo; raíz, no parches
