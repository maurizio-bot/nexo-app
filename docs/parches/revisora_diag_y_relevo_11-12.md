# Para docs/REVISORA.md (y CLAUDE.md) — dueño 11-12 ~01:20

## REVISORA §9 nuevo: Diagnóstico que manda el dueño (esquema fijo)
1. Apuntarlo (ESTANDAR §7.5–7.7): `diagnosticos.json`, `tools/tiempos_conexion.cjs <archivo>`, `generar.py`, commit en el privado.
2. Por cada falla, en este orden: **¿ya corregida?** (git log/NOVEDADES de NEXOCHAT desde la build) → **¿planeada o en espera?** (grep en
   `docs/`, `docs/parches/`, TRASPASO, AREAS) → **¿nueva?** → causa raíz medida en el código + propuesta con prueba roja antes.
3. Entregar `docs/parches/diag_<síntoma>_<fecha>.md` en su rama (tabla: falla · estado · qué hace el ejecutor · tamaño) y un
   `send_message` al ejecutor con rama+commit. **El ejecutor se organiza**: decide el lugar en la Cola. La revisora no toca código de la app.

## CLAUDE.md «Sesión» y REVISORA §7: relevo por límite = cerrar la anterior (dueño 11-12)
- Quien abre la sesión siguiente por contexto o límite deja todo subido y el candado suelto ANTES del `create_session`; la nueva, al
  empezar, archiva la anterior (`archive_session`) si `unpushed_work` es false y no trabaja. Si no se puede, la revisora lo comprueba
  en su vuelta siguiente y la archiva ella en cuanto se cumpla. Nunca quedan dos sesiones de trabajo abiertas.
