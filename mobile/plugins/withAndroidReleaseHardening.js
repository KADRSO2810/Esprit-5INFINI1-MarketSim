const { withAppBuildGradle, withAndroidManifest } = require('@expo/config-plugins');

const SIGNING_MARKER = '// [MARKETSIM_RELEASE_SIGNING]';
const ABI_SPLIT_MARKER = '// [MARKETSIM_ABI_SPLITS]';

/**
 * Config plugin Expo déterministe pour les builds Android Release (PLAN ZERO) :
 * 1. Configure `signingConfigs.release` dans `android/app/build.gradle` via variables
 *    d'environnement uniquement (aucun secret ni chemin sensible en dur dans le dépôt).
 * 2. Active un garde-fou strict (`REQUIRE_RELEASE_SIGNING=true`) empêchant toute
 *    génération accidentelle d'un APK de release signé avec la clé debug.
 * 3. Optionnellement active les splits ABI (`ANDROID_SPLIT_APKS=true`) pour produire
 *    à la fois un APK léger `arm64-v8a` et un APK universel.
 * 4. Durcit `AndroidManifest.xml` (`allowBackup="false"` et `usesCleartextTraffic="false"`
 *    en build production uniquement, sans casser le dev local Metro/émulateur).
 */
function withAndroidReleaseHardening(config, options = {}) {
  const isProduction = options.isProduction !== false;
  const enableAbiSplits = Boolean(options.enableAbiSplits);

  config = withAppBuildGradle(config, (mod) => {
    let contents = mod.modResults.contents;

    if (!contents.includes(SIGNING_MARKER)) {
      const releaseSigningBlock = `
        release {
            ${SIGNING_MARKER}
            def ksPath = System.getenv("ANDROID_KEYSTORE_FILE") ?: findProperty("MARKETS_KEYSTORE_FILE")
            def ksPass = System.getenv("ANDROID_KEYSTORE_PASSWORD") ?: findProperty("MARKETS_KEYSTORE_PASSWORD")
            def kAlias = System.getenv("ANDROID_KEY_ALIAS") ?: findProperty("MARKETS_KEY_ALIAS")
            def kPass = System.getenv("ANDROID_KEY_PASSWORD") ?: findProperty("MARKETS_KEY_PASSWORD")
            if (ksPath && ksPass && kAlias && kPass) {
                storeFile file(ksPath)
                storePassword ksPass
                keyAlias kAlias
                keyPassword kPass
            }
        }`;

      // Injecter signingConfigs.release juste après le bloc signingConfigs.debug
      const signingConfigsRe = /(signingConfigs\s*\{\s*debug\s*\{[\s\S]*?\}\s*)(\})/;
      if (signingConfigsRe.test(contents)) {
        contents = contents.replace(signingConfigsRe, `$1${releaseSigningBlock}\n    $2`);
      }

      // Remplacer `signingConfig signingConfigs.debug` dans buildTypes.release par une sélection sécurisée
      const releaseBlockRe = /(buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?)(signingConfig\s+signingConfigs\.debug)/;
      const safeReleaseSigning = `def hasReleaseKeystore = [
                System.getenv("ANDROID_KEYSTORE_FILE") ?: findProperty("MARKETS_KEYSTORE_FILE"),
                System.getenv("ANDROID_KEYSTORE_PASSWORD") ?: findProperty("MARKETS_KEYSTORE_PASSWORD"),
                System.getenv("ANDROID_KEY_ALIAS") ?: findProperty("MARKETS_KEY_ALIAS"),
                System.getenv("ANDROID_KEY_PASSWORD") ?: findProperty("MARKETS_KEY_PASSWORD"),
            ].every { it != null && it.toString().trim().length() > 0 }
            def requireReleaseSigning = (System.getenv("REQUIRE_RELEASE_SIGNING") ?: "false").toBoolean()
            if (requireReleaseSigning && !hasReleaseKeystore) {
                throw new GradleException("Signature release obligatoire : définissez ANDROID_KEYSTORE_FILE, ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS et ANDROID_KEY_PASSWORD.")
            }
            if (hasReleaseKeystore) {
                def ksFile = file(System.getenv("ANDROID_KEYSTORE_FILE") ?: findProperty("MARKETS_KEYSTORE_FILE"))
                if (!ksFile.exists()) {
                    throw new GradleException("Fichier keystore introuvable : " + ksFile.absolutePath)
                }
                signingConfig signingConfigs.release
            } else {
                signingConfig signingConfigs.debug
            }`;

      if (releaseBlockRe.test(contents)) {
        contents = contents.replace(releaseBlockRe, `$1${safeReleaseSigning}`);
      }
    }

    if (enableAbiSplits && !contents.includes(ABI_SPLIT_MARKER)) {
      const abiSplitBlock = `
    ${ABI_SPLIT_MARKER}
    splits {
        abi {
            reset()
            enable true
            universalApk true
            include "arm64-v8a", "armeabi-v7a"
        }
    }`;
      const androidBlockRe = /(android\s*\{)/;
      if (androidBlockRe.test(contents)) {
        contents = contents.replace(androidBlockRe, `$1${abiSplitBlock}`);
      }
    }

    mod.modResults.contents = contents;
    return mod;
  });

  if (isProduction) {
    config = withAndroidManifest(config, (mod) => {
      const application = mod.modResults.manifest.application?.[0];
      if (application && application.$) {
        application.$['android:usesCleartextTraffic'] = 'false';
        application.$['android:allowBackup'] = 'false';
      }
      return mod;
    });
  }

  return config;
}

module.exports = withAndroidReleaseHardening;
