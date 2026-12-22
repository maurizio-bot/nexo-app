# Identidad verificada con cuenta de Google (pendiente nuevo, tapa SEC-2)
Estado: DISEÑO (sin código). Entra después de cerrar 14 y 15 (FOCO). Lo revisa el validador (seguridad + cifrado).
Fuera de este plan: teléfono (Android no entrega número verificado; decidido por el dueño).

## 1. Causa / objetivo
- Hoy el Nexbeat ID sale de la llave pública (`nexoIdMatchesPk`): prueba que la llave es la del ID, pero NO que el ID sea «la persona
  que creo». Quien recibe una solicitud de contacto no tiene cómo saber a quién pertenece la llave (SEC-2: suplantación en la
  primera presentación; en el grep de `docs/` solo aparece SEC-2 como etiqueta, sin diseño previo: lo existente es «sin verificar»
  en `PUENTE_LLAMADA.md` y el aviso con QR de `ui/e2e_banner.js`).
- Objetivo: amarrar un correo reconocible a la llave Nexbeat con una prueba que cualquiera verifique SIN servidor propio, sin
  directorio enumerable y con el correo visible solo si el usuario quiere. Cierra SEC-2 si el usuario reconoce el correo.
- Decidido por el dueño: al instalar, Credential Manager «Iniciar sesión con Google» (un toque) + BiometricPrompt
  BIOMETRIC_STRONG|DEVICE_CREDENTIAL (rostro débil no). El `nonce` del ID token = hash de la llave pública Nexbeat (amarra correo↔llave).

## 2. Competencia (fuentes)
- Signal: usernames sin directorio enumerable, hay que conocer el nombre exacto; QR/enlace reiniciable; sigue exigiendo teléfono
  para registrar; SVR con PIN para recuperar datos. https://signal.org/blog/phone-number-privacy-usernames/ ·
  https://www.sophos.com/en-us/blog/signal-secure-messaging-can-now-identify-you-without-a-phone-number · safety numbers: no
  verificados en esta búsqueda (pendiente de fuente). Lección: no publicar directorio; solo invitación/enlace.
- Threema: rojo (llave bajada del servidor / ID escrito a mano), naranja (ID emparejado con teléfono/correo de la libreta,
  verificado por el servidor), verde (QR escaneado en persona). https://threema.com/faq/levels_expl ·
  https://threema.com/faq/qr_code_expl · https://threema.com/assets/documents/cryptography_whitepaper.pdf.
  Lección: tres niveles visibles; el nivel solo sube con prueba. Diferencia: Threema confía en SU servidor; Nexbeat usa la firma de Google.
- WhatsApp: Key Transparency (directorio auditable AKD, auditado por Cloudflare) como verificación automática de un solo usuario;
  el código de seguridad manual sigue siendo el respaldo sin servidores. https://engineering.fb.com/2023/04/13/security/whatsapp-key-transparency/ ·
  https://blog.cloudflare.com/key-transparency. Lección: lo automático complementa, no sustituye, la comparación en persona.
- Google ID token: verificar firma con las llaves públicas de Google, `iss`, `aud` (= client id propio), `exp`; el `nonce` es
  opcional pero recomendado y se compara con el valor esperado. https://developers.google.com/identity/sign-in/android/backend-auth ·
  https://developer.android.com/identity/legacy/one-tap/idtoken-auth (One Tap está obsoleto: usar Credential Manager).
- JWKS (`https://www.googleapis.com/oauth2/v3/certs`): llaves rotadas sin calendario fijo; práctica: respetar `Cache-Control`, y si el
  `kid` no está en caché, bajar de nuevo UNA vez antes de rechazar; cachés largas bloquean tokens nuevos tras una rotación.
  https://discuss.google.dev/t/oauth-2-0-jwk-rotate-period/133471 · https://github.com/jpadilla/pyjwt/issues/291.
- Comparación en persona: SAS de ZRTP (RFC 6189) y «numeric comparison» de Bluetooth LE Secure Connections (6 dígitos). Fuentes por
  citar en la revisión (no buscadas aquí).

## 3. Diseño
### 3.1 Instalación (un solo flujo, opcional y saltable)
1. Se genera la llave Nexbeat (ya existe). `nonce = SHA-256("nexo-id-v1" ‖ llave pública)` en base64url.
2. Credential Manager con opción Google ID (`nonce` fijado, `aud` = client id de Nexbeat, scopes mínimos openid+email).
3. BiometricPrompt BIOMETRIC_STRONG|DEVICE_CREDENTIAL confirma que el dueño del teléfono autoriza el amarre; sin biometría fuerte
   cae a PIN/patrón del dispositivo; sin nada de eso no se amarra (se queda en rojo).
4. La app verifica su propio token (misma rutina del §3.3) y lo guarda cifrado en el almacén de llaves; NO sube nada a servidor propio.
### 3.2 Envío (quién ve el correo)
- Por defecto NO se comparte. Ajuste «Mostrar mi correo verificado a mis contactos» (apagado). Al encenderlo, el token viaja
  SOLO dentro del canal cifrado de la solicitud de contacto o de la invitación (nunca en anuncios BLE ni en broadcast).
- Descubrimiento: SOLO invitación por correo/enlace/QR (el emisor ya conoce el correo del otro y pone el suyo en el enlace). Sin
  directorio ni búsqueda «correo → llave»: nada que enumerar. Si el receptor comparte el token tras ver la invitación, ambos se ven.
- El token es un JWT firmado completo: no se pueden quitar claims sin romper la firma. Contiene sub (id estable de Google, igual en
  todas las apps: correlacionable si se filtra), email, email_verified, aud, iss, iat, exp, nonce, y posiblemente name/picture.
  Mitigaciones: pedir scope mínimo, avisar al usuario qué ve el contacto, descartar de la UI name/picture, el receptor guarda solo
  {email, email_verified, kid, iat, hash(token)} y no reenvía el token a terceros (no es transferible: el nonce lo ata a la llave).
### 3.3 Verificación (receptor)
Orden obligatorio: (1) JWT bien formado, alg=RS256, `kid` presente; (2) firma con JWKS de Google; (3) `iss` ∈ {accounts.google.com,
https://accounts.google.com}; (4) `aud` = client id de Nexbeat; (5) `email_verified=true`; (6) `nonce` = hash de la llave que usó
ESA solicitud (si no coincide, rojo y aviso: es el control que tapa la suplantación); (7) `iat` ≤ ahora+tolerancia (futuro = rechazo)
y `iat` ≥ fecha de instalación de la llave no se exige. `exp` NO se usa para decidir: el token prueba el amarre en el instante de
emisión; sí se registra para mostrar «verificado hace N».
Resultado: nivel NARANJA con el correo mostrado; el usuario decide si reconoce ese correo (sin esto, SEC-2 sigue abierto).
### 3.4 Sin internet (a)
- Caché de JWKS con fecha de bajada y `kid`s; se refresca cuando hay internet, al abrir la app y ante un `kid` desconocido (una vez).
- Token con `kid` en caché → verificación inmediata sin red. `kid` desconocido sin red → estado «pendiente de verificar»
  (amarillo claro, NO naranja): se guarda el token y se verifica al volver internet (o por un puente con internet).
- Rotación que ya retiró el `kid` de un token viejo: si Google ya no publica esa llave, no se puede verificar; el emisor renueva su
  token en silencio (Credential Manager) cada ~30 días con internet y reenvía el nuevo por el canal cifrado. Receptor guarda el
  último verificado; si el siguiente no verifica, conserva el nivel mientras la llave Nexbeat no cambie y marca «a renovar».
- Un token que verificó una vez no se «des-verifica» por expirar ni por rotación posterior; solo por cambio de llave o revocación.
### 3.5 Niveles visibles (d) y código en persona (e)
- ROJO sin verificar · AMARILLO pendiente de verificar (opcional, transitorio) · NARANJA correo verificado por Google ·
  VERDE código en persona. El nivel solo sube con prueba y baja si cambia la llave (§3.6).
- Verde: por BT cercano (ambos presentes), cada teléfono calcula 6 dígitos = trunc(HMAC/SHA-256(llavesOrdenadas ‖ nonceSesión)) sobre
  las dos llaves públicas; ambos comparan en pantalla y pulsan «coinciden» (modelo SAS de ZRTP / numeric comparison de BLE). Si
  hay MITM, las llaves difieren y los códigos no coinciden. También QR como alternativa (estilo Threema). 6 dígitos = 1 en 10^6 de
  éxito por intento activo: un solo intento por sesión, nonce nuevo cada vez.
### 3.6 Cambio de llave, reinstalación, robo, revocación
- Reinstalación o llave nueva: el nonce cambia → token nuevo obligatorio; para los contactos el nivel baja a rojo con aviso
  «cambió la llave de X» hasta recibir token nuevo verificado (+ confirmar si el correo es el mismo). El verde se pierde siempre.
- Cuenta Google robada: el atacante puede generar llave propia + token válido del mismo correo → pasa por naranja. Mitigaciones:
  aviso «el correo ahora apunta a OTRA llave», el verde en persona no se hereda, y los contactos con verde NO se rebajan solos.
- Revocación: no hay lista central. El dueño publica un mensaje firmado «revoco llave X» (con la llave vieja si la tiene); sin la
  llave vieja, el contacto puede borrar el amarre manualmente. «Quitar correo» borra el token local y manda revocación a contactos.
- Privacidad con Google: al instalar, Google ve el inicio de sesión con el client id de Nexbeat (sabe que la cuenta usa Nexbeat; es
  inevitable con este diseño). Después NO hay llamadas a Google por mensaje ni por contacto: solo la bajada de JWKS (pública, sin identidad).

## 4. Decisiones abiertas para el dueño
1. Aceptar que Google sabe que la cuenta usa Nexbeat (client id en `aud`) y ve el inicio de sesión: ¿es aceptable para la marca?
2. ¿La identidad Google es opcional siempre, o obligatoria para activar algo (grupos grandes, puente)? Recomendado: opcional.
3. Texto de consentimiento y qué ve el contacto (solo correo vs correo + nombre).
4. Si el correo es de Workspace de una empresa: ¿se permite? (la empresa puede revocar/cambiar la cuenta).
5. Marca: ¿Google puede rechazar el cliente OAuth por su revisión de marca/verificación de app? Hay que tramitarlo.

## 5. Riesgos
- Dependencia de Google (cuenta suspendida, API/política de Credential Manager cambia, cliente OAuth rechazado) → la app sigue
  funcionando; solo no sube de rojo. Ningún camino de mensajería depende de esto (regla Nexbeat: no recortar caminos).
- Rotación de JWKS sin red (§3.4); reloj del teléfono mal puesto (usar tolerancia y no rechazar por `exp`).
- Si el usuario no reconoce el correo y lo da por bueno, se pierde el beneficio: la UI debe mostrar el correo, no solo «verificado».
- sub global filtrado correlaciona cuentas: no mostrarlo ni reenviarlo.
- Cuenta robada produce naranja falso (mitigaciones §3.6; verde en persona sigue siendo la garantía fuerte).

## 6. Etapas (cada una un APK)
- E1: nivel por contacto (rojo/naranja/verde) en datos y UI, sin Google; migración segura (todo queda rojo).
- E2: código de 6 dígitos en persona por BT (+ QR) → verde; cambio de llave baja el nivel.
- E3: Credential Manager + BiometricPrompt al instalar; nonce = hash(llave); token guardado local.
- E4: verificador de token (JWKS, caché con fechas, `kid` desconocido → una recarga) + estado «pendiente de verificar».
- E5: invitación por correo/enlace con token por canal cifrado; ajuste «mostrar mi correo» (apagado por defecto).
- E6: renovación silenciosa, cambio de llave/reinstalación, revocación y avisos de cuenta robada.

## 7. Pruebas rojas previstas (primero rojas)
Nonce distinto a la llave → rechazo; `aud` ajeno → rechazo; `iss` falso → rechazo; firma alterada → rechazo; `alg=none`/HS256 →
rechazo; `email_verified=false` → no naranja; token con `exp` vencido pero firma y nonce buenos → verificado; `iat` futuro →
rechazo; `kid` desconocido sin red → pendiente, con red → una sola recarga y luego verificado; JWKS rotada → token viejo
conservado; token reenviado por un tercero con otra llave → nonce no coincide; cambio de llave → baja a rojo y pierde verde;
códigos de 6 dígitos iguales con llaves iguales y distintos con MITM; el token jamás sale en anuncios BLE ni en claro; biometría
débil rechazada; sin directorio: no existe ninguna consulta correo→llave.

Entra después de cerrar 14 y 15 (FOCO); revisa el validador.
