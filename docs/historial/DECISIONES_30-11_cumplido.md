# Decisiones del dueño 29/30-11 — partes cumplidas o integradas (movidas el 04-12 desde `docs/DECISIONES_30-11.md`)

> **Estado del documento (04-12):** HISTORIA. §1 = plan de esa noche (cumplido: pasos del Bluetooth subidos en las APK 3190 y siguientes);
> §2 = reglas de pruebas, integradas en `docs/ESTANDAR.md` §5.2. Lo vigente (§3–§7) sigue en `docs/DECISIONES_30-11.md`.

## 1. Esta noche (dueño dormido: gastar el límite a fondo, por escalones; cada escalón verificado y subido antes del siguiente)
1. Verificar el paso 3 (web, tipos, `gradle test`, escenarios Bluetooth de `ci.js`), arreglar, batería, **APK**.
2. Paso 5 (app oculta = mismo núcleo `LinkHost`; fuera `closeAll` al abrir). Batería, **APK**.
3. Paso 4 CORTO = las reglas de escaneo de §3 (no el `ScanPlan` completo) + texto por Bluetooth (§4) + arreglo del vídeo doble (§6.1). **APK**.
4. Del paso 6 solo los restos que estorben. Si sobra: arreglos sueltos de internet (§6).
Si el límite se acaba a mitad de un escalón: NO se sube nada a medias; queda la APK del escalón anterior y el TRASPASO al día.
Orden después: arreglos sueltos de internet (~1 sesión) → Wi-Fi Direct (Bluetooth como puente) → cambio entre caminos.
PORQUÉ del orden: el plan de producto del dueño (P0 = nada se pierde, el estado no miente) pone internet (✓ que miente, castigos de
relés) antes que la velocidad de lo pesado cerca. El dueño lo aceptó.

## 2. Pruebas (dueño 30-11: «lo mejor al menor precio»; las pruebas no deben costar más que el cambio) — integrado en `docs/ESTANDAR.md` §5.2
- SIEMPRE: compilar web + tipos de Android antes de subir (un error ahí tira 85 min de CI). Batería completa UNA vez por APK (corre sola).
- UNA prueba por cambio: la que reproduce el fallo. Sin contrapruebas salvo arreglo delicado. Gemelos JS↔Kotlin con vectores solo
  para las máquinas de estado centrales. Segunda lectura del Kotlin solo de lo arriesgado. Diseño en media página, no documentos largos.
- Prueba seria solo donde el diagnóstico después NO alcanza: mensajes perdidos/duplicados, cifrado/seguridad, que la app abra.
- Lo de tiempos y reconexiones: con las pruebas reales del dueño y el diagnóstico.

