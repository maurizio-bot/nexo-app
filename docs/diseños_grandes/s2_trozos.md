# S2 — mínimo de atestaciones según guardianes (A22, 16-12)
- **Decisión vigente (dueño 16-12 07:40):** el mínimo depende del nº de guardianes: `fxRule` (fenix_regla.js) n=10/6/4/contactos, t=min(n,4); t=1 solo con PIN (n=1).
- **Causa raíz:** `fenix_entorno.js:226/424` usaba `minT = cfg.t||6`, fijo y sin mirar guardianes: con 1–5 guardianes exigía 6 (recuperación imposible) o, si cfg.t se tocaba, ignoraba la regla.
- **Arreglo:** `fxMinT(nReal, r.t)` (pura, fenix_regla.js): nReal = max(r.n del registro, guardianes de la lista firmada por la llave vieja); piso = fxRule(nReal).t, y ≥ 2 si nReal ≥ 2; need = max(piso, r.t).
- **Amenazas (c1–c3):** n/t salen del registro firmado y de la lista firmada, nunca de lo que diga un peer al recuperar: nadie baja el umbral mintiendo (r.n=1/r.t=1 con lista de 5 → sigue 4). t=1 solo con n=1 (PIN).
- **Pruebas rojas (tests/sim/s2trozos.js):** 1,3,5,8,12 guardianes → piso = min(n,4) y ≤ n; registro con t=1 y lista de 5 → 4; r.t=4 y peer n=1 → 4; n=1 → 1 (PIN); n≥2 nunca 1.
- **Sin cambios:** cripto, firmas, rangos; el umbral nunca baja del vigente.
