#!/usr/bin/env bash
# Génère la keystore Android release (PKCS12 RSA-2048, validité 10 000 jours)
# HORS du dépôt Git, puis produit un fichier Base64 temporaire pour GitHub Actions Secrets.

set -euo pipefail

OUTPUT_DIR="${1:-$HOME/marketsim-keystore-backup}"
KEYSTORE_NAME="${2:-marketsim-release.keystore}"
KEY_ALIAS="${3:-marketsim-release}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
mkdir -p "$OUTPUT_DIR"
RESOLVED_OUT="$(cd "$OUTPUT_DIR" && pwd)"

case "$RESOLVED_OUT" in
  "$REPO_ROOT"*)
    echo "ERREUR SECURITE : le dossier de sortie ($RESOLVED_OUT) est dans le depot Git ($REPO_ROOT)." >&2
    exit 1
    ;;
esac

if ! command -v keytool >/dev/null 2>&1; then
  echo "ERREUR : keytool introuvable. Installez un JDK 17+." >&2
  exit 1
fi

KEYSTORE_PATH="$RESOLVED_OUT/$KEYSTORE_NAME"
if [[ -f "$KEYSTORE_PATH" ]]; then
  echo "ERREUR : une keystore existe deja a $KEYSTORE_PATH (non ecrasee)." >&2
  exit 1
fi

echo "=== Generation de la keystore Android release — MarketSim Quant ==="
echo "Destination (HORS Git) : $KEYSTORE_PATH"
echo "Alias                  : $KEY_ALIAS"
echo ""

read -r -s -p "Mot de passe de la keystore (min 12 car., 16+ recommande) : " STOREPASS
echo ""
read -r -s -p "Confirmez le mot de passe : " STOREPASS_CONFIRM
echo ""

if [[ ${#STOREPASS} -lt 12 ]]; then
  echo "ERREUR : mot de passe trop court (minimum 12 caracteres)." >&2
  exit 1
fi
if [[ "$STOREPASS" != "$STOREPASS_CONFIRM" ]]; then
  echo "ERREUR : les mots de passe ne correspondent pas." >&2
  exit 1
fi

read -r -p "Nom / Organisation [MarketSim Quant] : " OWNER_NAME
OWNER_NAME="${OWNER_NAME:-MarketSim Quant}"
read -r -p "Code pays 2 lettres [TN] : " COUNTRY
COUNTRY="${COUNTRY:-TN}"

export MS_GEN_STOREPASS="$STOREPASS"
export MS_GEN_KEYPASS="$STOREPASS"
trap 'unset MS_GEN_STOREPASS MS_GEN_KEYPASS STOREPASS STOREPASS_CONFIRM' EXIT

keytool -genkeypair -v \
  -storetype PKCS12 \
  -keystore "$KEYSTORE_PATH" \
  -alias "$KEY_ALIAS" \
  -keyalg RSA \
  -keysize 2048 \
  -validity 10000 \
  -dname "CN=${OWNER_NAME}, OU=Mobile Release, O=MarketSim Quant, C=${COUNTRY^^}" \
  -storepass:env MS_GEN_STOREPASS \
  -keypass:env MS_GEN_KEYPASS

chmod 600 "$KEYSTORE_PATH"

echo ""
echo "=== Empreintes du certificat ==="
keytool -list -v -keystore "$KEYSTORE_PATH" -alias "$KEY_ALIAS" -storepass:env MS_GEN_STOREPASS | grep -E "SHA1:|SHA256:|Valid from:" || true

B64_PATH="${KEYSTORE_PATH}.b64.txt"
base64 < "$KEYSTORE_PATH" | tr -d '\r\n' > "$B64_PATH"
chmod 600 "$B64_PATH"

echo ""
echo "=== SUCCES ==="
echo "Keystore     : $KEYSTORE_PATH"
echo "Base64 temp  : $B64_PATH"
echo "Ajoutez les 4 secrets dans GitHub Actions (ANDROID_KEYSTORE_BASE64, ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS, ANDROID_KEY_PASSWORD),"
echo "puis supprimez le fichier temporaire : rm -f '$B64_PATH'"
echo "et sauvegardez '$KEYSTORE_PATH' en 3 copies (gestionnaire de mots de passe + cle USB hors-ligne + coffre chiffre)."
