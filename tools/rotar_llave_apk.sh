#!/usr/bin/env bash
# rotar_llave_apk.sh — Seguridad 07-12: PREPARA (no activa) el cambio de la llave que firma la APK, de la llave de depuración actual
# (secret DEBUG_KEYSTORE_BASE64, alias androiddebugkey, contraseña «android»: la conoce cualquiera que tenga ese archivo) a una llave
# nueva propia, con APK Signature Scheme v3 (rotación de llave con «linaje»: el teléfono acepta la nueva porque la vieja la firmó).
#
# LO HACE EL DUEÑO, en su computadora (no en el CI ni en una sesión de Claude). Necesita: JDK (keytool) y las build-tools de Android
# (apksigner), y el archivo de la llave de depuración actual (el mismo que está en el secret DEBUG_KEYSTORE_BASE64).
#
#   1) bash tools/rotar_llave_apk.sh /ruta/nexo-debug.keystore
#      Pide (sin mostrarla) la contraseña de la llave NUEVA. Deja en ./nexo-llave-nueva/:
#        nexo-release.keystore   la llave nueva          → GUARDARLA en 2 sitios seguros y fuera del repo (si se pierde, no hay
#                                                          más actualizaciones encima: todos tendrían que reinstalar)
#        nexo.lineage            el linaje vieja → nueva (no es secreto, pero va con la llave)
#        *.b64                   lo mismo en base64, para pegar en los secrets
#   2) En GitHub → Settings → Secrets and variables → Actions, crear:
#        NEXO_APK_KEYSTORE_BASE64  = contenido de nexo-release.keystore.b64
#        NEXO_APK_KEYSTORE_PASS    = la contraseña elegida
#        NEXO_APK_LINEAGE_BASE64   = contenido de nexo.lineage.b64
#      (DEBUG_KEYSTORE_BASE64 se QUEDA: la llave vieja sigue firmando v1/v2 y el linaje.)
#   3) Probar ANTES con «Run workflow» (workflow_dispatch) en una rama que no sea NEXOCHAT: el paso «Rotación de la llave (v3)» debe
#      decir «Firma con rotación correcta»; instalar esa APK ENCIMA de la actual en un Android 9+ y en uno 8 si hay.
#   4) Publicada la primera APK rotada, crear la VARIABLE (no secret) NEXO_APK_ROTADA = 1 en la misma página: desde entonces, si falta la
#      llave, el CI falla en vez de publicar una APK que ya no se instalaría encima.
#   5) Borrar ./nexo-llave-nueva/ de la computadora una vez guardada la llave en los sitios seguros.
#
# Qué pasa en cada teléfono (minSdk 26):
#   - Android 9 o más nuevo (API 28+): entiende v3 → valida con la llave NUEVA y acepta la actualización gracias al linaje.
#   - Android 8 / 8.1 (API 26-27): no entiende v3 → sigue validando la firma v1/v2, que va con la llave VIEJA. Actualizan encima sin
#     reinstalar, pero para ellos la protección sigue siendo la de la llave vieja. Si algún día se firma SOLO con la nueva (quitar
#     la vieja de v1/v2, p. ej. si se filtró), esos teléfonos tendrán que desinstalar y reinstalar (pierden lo que no se haya pasado).
#   - Una APK vieja (sin linaje) ya no se puede instalar ENCIMA de una con la llave nueva en Android 9+ (no se puede «volver atrás»
#     a una build anterior a la rotación sin reinstalar): las bases estables (2882/2823) habría que volver a firmarlas igual.
set -euo pipefail

OLD_KS="${1:-}"
if [ -z "$OLD_KS" ] || [ ! -f "$OLD_KS" ]; then
  echo "Uso: bash tools/rotar_llave_apk.sh /ruta/nexo-debug.keystore   (la llave de depuración actual)" >&2
  exit 2
fi
command -v keytool >/dev/null || { echo "Falta keytool (JDK)" >&2; exit 2; }
APKSIGNER="${APKSIGNER:-$(command -v apksigner || true)}"
if [ -z "$APKSIGNER" ] && [ -n "${ANDROID_HOME:-}" ]; then
  APKSIGNER="$(ls -d "$ANDROID_HOME"/build-tools/*/ 2>/dev/null | sort -V | tail -1)apksigner"
fi
[ -x "$APKSIGNER" ] || { echo "Falta apksigner (build-tools de Android; o APKSIGNER=/ruta/apksigner)" >&2; exit 2; }

OUT="./nexo-llave-nueva"
[ -e "$OUT" ] && { echo "Ya existe $OUT: no se pisa (muévelo o bórralo antes)" >&2; exit 2; }
mkdir -m 700 "$OUT"
NEW_KS="$OUT/nexo-release.keystore"
ALIAS="nexo"

read -r -s -p "Contraseña para la llave NUEVA (mín. 12 caracteres): " PASS; echo
read -r -s -p "Repítela: " PASS2; echo
[ "$PASS" = "$PASS2" ] || { echo "No coinciden" >&2; exit 2; }
[ "${#PASS}" -ge 12 ] || { echo "Muy corta" >&2; exit 2; }
export NEXO_NEW_PASS="$PASS"

# La llave nueva: RSA 4096, válida ~30 años (Google Play pide que dure más allá de 2033)
keytool -genkeypair -keystore "$NEW_KS" -storetype PKCS12 -alias "$ALIAS" -keyalg RSA -keysize 4096 -validity 11000 \
  -storepass:env NEXO_NEW_PASS -keypass:env NEXO_NEW_PASS -dname "CN=Nexbeat, O=Nexbeat" >/dev/null

# El linaje: la llave vieja (androiddebugkey / android) firma que la nueva la sucede
"$APKSIGNER" rotate --out "$OUT/nexo.lineage" \
  --old-signer --ks "$OLD_KS" --ks-key-alias androiddebugkey --ks-pass pass:android --key-pass pass:android \
  --new-signer --ks "$NEW_KS" --ks-key-alias "$ALIAS" --ks-pass env:NEXO_NEW_PASS --key-pass env:NEXO_NEW_PASS

"$APKSIGNER" lineage --in "$OUT/nexo.lineage" --print-certs -v || true
base64 -w0 "$NEW_KS" > "$OUT/nexo-release.keystore.b64"
base64 -w0 "$OUT/nexo.lineage" > "$OUT/nexo.lineage.b64"
chmod 600 "$OUT"/*
echo
echo "Listo en $OUT. Siguiente: guardar nexo-release.keystore (y su contraseña) en 2 sitios seguros y crear los 3 secrets (ver arriba)."
