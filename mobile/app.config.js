const appJson = require('./app.json');
const { computeAndroidVersion } = require('./scripts/compute-version');

// Mode développement conservé par défaut si EXPO_PUBLIC_APP_ENV=development
const appEnv = (process.env.EXPO_PUBLIC_APP_ENV || process.env.APP_ENV || 'production').trim().toLowerCase();
const isDevBuild = appEnv === 'development' || appEnv === 'dev';

// Versionnage automatique à partir de APP_VERSION (tag vX.Y.Z en CI) et ANDROID_VERSION_CODE
const { versionName, versionCode } = computeAndroidVersion({
  rawVersion: process.env.APP_VERSION || '',
  explicitVersionCode: process.env.ANDROID_VERSION_CODE || '',
  fallbackVersion: appJson.expo.version,
  fallbackVersionCode: appJson.expo.android.versionCode,
});

// Architectures Android : en production on exclut x86/x86_64 pour réduire l'APK (~40% plus léger)
// tout en gardant les 4 ABI en dev pour les émulateurs Android Studio.
const explicitArchs = (process.env.ANDROID_BUILD_ARCHS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const releaseBuildArchs = explicitArchs.length > 0 ? explicitArchs : ['arm64-v8a', 'armeabi-v7a'];

const enableAbiSplits = String(process.env.ANDROID_SPLIT_APKS || '').toLowerCase() === 'true';

// Règles R8 / ProGuard sûres pour Expo, React Native, biométrie, Keystore et STOMP WebSockets.
// Le fichier mapping.txt est automatiquement produit dans android/app/build/outputs/mapping/release/mapping.txt.
const EXTRA_PROGUARD_RULES = `
# MarketSim Quant — Règles R8/ProGuard de release
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile

# Préserver les modules Expo, la biométrie Android et SecureStore (Keystore)
-keep class expo.modules.** { *; }
-keep class androidx.biometric.** { *; }
-keep class androidx.security.crypto.** { *; }
-keep class com.marketsimulator.quant.** { *; }

# Préserver les interfaces JNI / OkHttp / WebSocket utilisées par React Native & STOMP
-dontwarn okhttp3.**
-dontwarn okio.**
-dontwarn javax.annotation.**
`.trim();

module.exports = () => {
  const baseExpo = appJson.expo;

  return {
    ...baseExpo,
    version: versionName,
    android: {
      ...baseExpo.android,
      package: baseExpo.android.package, // Définitif : com.marketsimulator.quant
      versionCode,
      // Supprimer en production les permissions héritées du template React Native/Expo non utilisées
      ...(isDevBuild
        ? {}
        : {
            blockedPermissions: [
              'android.permission.READ_EXTERNAL_STORAGE',
              'android.permission.WRITE_EXTERNAL_STORAGE',
              'android.permission.SYSTEM_ALERT_WINDOW',
              'android.permission.RECORD_AUDIO',
            ],
          }),
    },
    plugins: [
      ...(baseExpo.plugins || []),
      [
        'expo-build-properties',
        {
          android: {
            // Vérifié le 14/12/2026 : Expo SDK 58 exige compileSdkVersion 37 (Android 17)
            // tandis que targetSdkVersion 36 (Android 16) répond à l'exigence Android actuelle.
            minSdkVersion: 24,
            compileSdkVersion: 37,
            targetSdkVersion: 36,
            enableMinifyInReleaseBuilds: !isDevBuild,
            enableShrinkResourcesInReleaseBuilds: !isDevBuild,
            enablePngCrunchInReleaseBuilds: !isDevBuild,
            usesCleartextTraffic: isDevBuild,
            useDayNightTheme: true,
            ...(isDevBuild ? {} : { buildArchs: releaseBuildArchs }),
            extraProguardRules: EXTRA_PROGUARD_RULES,
          },
        },
      ],
      [
        './plugins/withAndroidReleaseHardening',
        {
          isProduction: !isDevBuild,
          enableAbiSplits,
        },
      ],
    ],
  };
};
