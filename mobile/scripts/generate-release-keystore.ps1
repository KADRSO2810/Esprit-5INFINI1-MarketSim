<#
.SYNOPSIS
  Génère la clé de signature Android release (PKCS12 RSA-2048, validité 10 000 jours)
  HORS du dépôt Git, puis exporte la version Base64 prête pour GitHub Actions Secrets.

.DESCRIPTION
  PLAN ZERO — MarketSim Quant (com.marketsimulator.quant)
  IMPORTANT :
  - Ne placez JAMAIS la keystore ni ses mots de passe dans le dépôt Git.
  - Conservez immédiatement 3 copies chiffrées (ex. gestionnaire de mots de passe + clé USB hors-ligne + coffre cloud chiffré).
  - Hors Google Play, une keystore perdue = impossible de mettre à jour l'app chez vos utilisateurs existants.
#>

[CmdletBinding()]
param(
  [string]$OutputDir = (Join-Path $HOME "marketsim-keystore-backup"),
  [string]$KeystoreName = "marketsim-release.keystore",
  [string]$KeyAlias = "marketsim-release"
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

# 1. Garde-fou : refuser d'écrire la keystore dans le dépôt Git
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$resolvedOutDir = [System.IO.Path]::GetFullPath($OutputDir)
if ($resolvedOutDir.StartsWith($repoRoot, [System.StringComparison]::OrdinalIgnoreCase)) {
  throw "SECURITE : le dossier de sortie ($resolvedOutDir) est à l'intérieur du dépôt Git ($repoRoot). Choisissez un dossier externe (ex: $HOME\marketsim-keystore-backup)."
}

# 2. Localiser keytool (JAVA_HOME, JDK 22 connu sur Windows, ou PATH)
$keytool = $null
$candidates = @(
  $(if ($env:JAVA_HOME) { Join-Path $env:JAVA_HOME "bin\keytool.exe" }),
  "C:\Program Files\Java\jdk-22\bin\keytool.exe",
  "C:\Program Files\Java\jdk-21\bin\keytool.exe",
  "C:\Program Files\Java\jdk-17\bin\keytool.exe"
)
foreach ($c in $candidates) {
  if ($c -and (Test-Path $c)) {
    $keytool = $c
    break
  }
}
if (-not $keytool) {
  $cmd = Get-Command keytool -ErrorAction SilentlyContinue
  if ($cmd) { $keytool = $cmd.Source }
}
if (-not $keytool) {
  throw "keytool introuvable. Installez un JDK 17+ ou définissez JAVA_HOME avant de relancer ce script."
}

New-Item -ItemType Directory -Force -Path $resolvedOutDir | Out-Null
$keystorePath = Join-Path $resolvedOutDir $KeystoreName

if (Test-Path $keystorePath) {
  throw "Une keystore existe déjà à $keystorePath. Par sécurité, ce script ne l'écrase jamais."
}

Write-Host ""
Write-Host "=== Generation de la keystore Android release — MarketSim Quant ===" -ForegroundColor Cyan
Write-Host "Destination (HORS Git) : $keystorePath"
Write-Host "Alias                  : $KeyAlias"
Write-Host "keytool                : $keytool"
Write-Host ""
Write-Host "Choisissez un mot de passe robuste (minimum 16 caracteres) et enregistrez-le" -ForegroundColor Yellow
Write-Host "immediatement dans votre gestionnaire de mots de passe (Bitwarden, KeePassXC, etc.)." -ForegroundColor Yellow
Write-Host ""

function Convert-SecureToPlain([System.Security.SecureString]$Sec) {
  $bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($Sec)
  try { return [System.Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr) }
  finally { [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
}

$secStore1 = Read-Host "Mot de passe de la keystore (ANDROID_KEYSTORE_PASSWORD)" -AsSecureString
$secStore2 = Read-Host "Confirmez le mot de passe de la keystore" -AsSecureString
$storePass = Convert-SecureToPlain $secStore1
$storePassConfirm = Convert-SecureToPlain $secStore2

if ($storePass.Length -lt 12) {
  throw "Mot de passe trop court (minimum 12 caracteres, 16+ recommande)."
}
if ($storePass -ne $storePassConfirm) {
  throw "Les deux mots de passe de keystore ne correspondent pas."
}

# Avec PKCS12, le mot de passe de cle (ANDROID_KEY_PASSWORD) est identique au mot de passe keystore.
$keyPass = $storePass

$ownerName = Read-Host "Nom / Organisation pour le certificat (ex: MarketSim Quant) [defaut: MarketSim Quant]"
if ([string]::IsNullOrWhiteSpace($ownerName)) { $ownerName = "MarketSim Quant" }
$country = Read-Host "Code pays 2 lettres (ex: TN ou FR) [defaut: TN]"
if ([string]::IsNullOrWhiteSpace($country)) { $country = "TN" }

$dname = "CN=$ownerName, OU=Mobile Release, O=MarketSim Quant, C=$($country.ToUpper())"

try {
  # Passage des mots de passe via variables d'environnement keytool (:env) pour ne pas les exposer dans la ligne de commande
  $env:MS_GEN_STOREPASS = $storePass
  $env:MS_GEN_KEYPASS = $keyPass

  & $keytool -genkeypair -v `
    -storetype PKCS12 `
    -keystore $keystorePath `
    -alias $KeyAlias `
    -keyalg RSA `
    -keysize 2048 `
    -validity 10000 `
    -dname $dname `
    -storepass:env MS_GEN_STOREPASS `
    -keypass:env MS_GEN_KEYPASS

  if ($LASTEXITCODE -ne 0) {
    throw "keytool a echoue avec le code $LASTEXITCODE."
  }

  Write-Host ""
  Write-Host "=== Empreintes du certificat (a noter pour verification) ===" -ForegroundColor Green
  & $keytool -list -v -keystore $keystorePath -alias $KeyAlias -storepass:env MS_GEN_STOREPASS | Select-String -Pattern "SHA1:|SHA256:|Valid from:"

  # Export Base64 pour le secret GitHub Actions ANDROID_KEYSTORE_BASE64
  $bytes = [System.IO.File]::ReadAllBytes($keystorePath)
  $b64 = [System.Convert]::ToBase64String($bytes)
  $b64Path = "$keystorePath.b64.txt"
  [System.IO.File]::WriteAllText($b64Path, $b64, [System.Text.Encoding]::ASCII)

  Write-Host ""
  Write-Host "=== SUCCES ===" -ForegroundColor Green
  Write-Host "1. Keystore generee    : $keystorePath"
  Write-Host "2. Fichier Base64 temp : $b64Path"
  Write-Host ""
  Write-Host "Secrets a ajouter dans GitHub -> Settings -> Secrets and variables -> Actions :" -ForegroundColor Cyan
  Write-Host "  - ANDROID_KEYSTORE_BASE64   : contenu complet de $b64Path"
  Write-Host "  - ANDROID_KEYSTORE_PASSWORD : le mot de passe saisi"
  Write-Host "  - ANDROID_KEY_ALIAS         : $KeyAlias"
  Write-Host "  - ANDROID_KEY_PASSWORD      : le meme mot de passe (PKCS12)"
  Write-Host ""
  Write-Host "OBLIGATOIRE IMMEDIATEMENT APRES COPIE DANS GITHUB :" -ForegroundColor Yellow
  Write-Host "  1. Supprimez le fichier temporaire : Remove-Item '$b64Path'"
  Write-Host "  2. Sauvegardez '$keystorePath' en 3 copies (gestionnaire de mots de passe + cle USB hors-ligne + coffre chiffre)."
} finally {
  Remove-Item Env:\MS_GEN_STOREPASS -ErrorAction SilentlyContinue
  Remove-Item Env:\MS_GEN_KEYPASS -ErrorAction SilentlyContinue
  $storePass = $null
  $storePassConfirm = $null
  $keyPass = $null
}
