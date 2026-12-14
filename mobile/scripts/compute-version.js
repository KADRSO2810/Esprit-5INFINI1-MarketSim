// Calcul déterministe de versionName et versionCode Android à partir d'un tag Git (ex: v1.2.3).
// Formule : MAJOR * 10000 + MINOR * 100 + PATCH (ex: 1.0.0 -> 10000, 1.0.1 -> 10001, 1.2.0 -> 10200).
// Garantit un versionCode strictement croissant entre chaque release, sans édition manuelle de fichiers.

const SEMVER_RE = /^v?(\d+)\.(\d+)\.(\d+)(?:-[0-9A-Za-z.-]+)?$/;

function computeAndroidVersion({ rawVersion, explicitVersionCode, fallbackVersion = '1.0.0', fallbackVersionCode = 1 } = {}) {
  const cleanedInput = typeof rawVersion === 'string' ? rawVersion.trim() : '';
  const cleanedFallback = typeof fallbackVersion === 'string' && fallbackVersion.trim() ? fallbackVersion.trim() : '1.0.0';

  const activeRaw = cleanedInput || cleanedFallback;
  const match = SEMVER_RE.exec(activeRaw);

  if (!match) {
    throw new Error(
      `[compute-version] Version invalide "${activeRaw}". Format semver attendu : MAJOR.MINOR.PATCH (ex: 1.0.0 ou v1.0.0).`
    );
  }

  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);

  if (minor >= 100 || patch >= 100 || major > 200000) {
    throw new Error(
      `[compute-version] Composants semver hors bornes pour versionCode automatique : ${major}.${minor}.${patch} (minor/patch < 100).`
    );
  }

  const versionName = `${major}.${minor}.${patch}`;

  let versionCode;
  if (explicitVersionCode !== undefined && explicitVersionCode !== null && String(explicitVersionCode).trim() !== '') {
    const parsed = Number.parseInt(String(explicitVersionCode).trim(), 10);
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > 2100000000) {
      throw new Error(`[compute-version] ANDROID_VERSION_CODE invalide : "${explicitVersionCode}".`);
    }
    versionCode = parsed;
  } else if (cleanedInput) {
    // Release pilotée par tag/APP_VERSION : calcul déterministe strictement croissant (>= 10000 pour v1.0.0)
    versionCode = major * 10000 + minor * 100 + patch;
    if (versionCode < 1) {
      versionCode = 1;
    }
  } else {
    versionCode = fallbackVersionCode;
  }

  return { versionName, versionCode };
}

module.exports = { computeAndroidVersion };

if (require.main === module) {
  const argVersion = process.argv[2] || process.env.APP_VERSION || '';
  const argCode = process.argv[3] || process.env.ANDROID_VERSION_CODE || '';
  const res = computeAndroidVersion({ rawVersion: argVersion, explicitVersionCode: argCode });
  console.log(JSON.stringify(res));
}
