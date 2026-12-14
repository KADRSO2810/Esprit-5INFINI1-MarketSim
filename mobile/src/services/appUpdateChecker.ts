import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { GITHUB_REPO, WEB_APP_URL } from '../config/env';

const CACHE_KEY = 'ms_update_check_cache_v1';
const DISMISSED_TAG_KEY = 'ms_update_dismissed_tag_v1';
const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 heures (respecte la limite anonyme GitHub API 60 req/h)

export interface AppUpdateInfo {
  currentVersion: string;
  latestVersion: string;
  tagName: string;
  updateAvailable: boolean;
  releaseUrl: string;
  downloadPageUrl: string;
  publishedAt?: string;
  notesPreview?: string;
  checkedAt: number;
  status: 'up_to_date' | 'update_available' | 'no_release' | 'offline';
}

interface GitHubLatestReleasePayload {
  tag_name?: string;
  html_url?: string;
  published_at?: string;
  body?: string;
}

export function getInstalledAppVersion(): string {
  const fromEnv = (process.env.EXPO_PUBLIC_APP_VERSION || '').trim();
  const fromConfig = Constants.expoConfig?.version?.trim();
  const raw = fromEnv || fromConfig || '1.0.0';
  return raw.replace(/^v/i, '');
}

export function parseSemver(raw: string): [number, number, number] | null {
  const match = /^v?(\d+)\.(\d+)\.(\d+)/i.exec(raw.trim());
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

/** Retourne > 0 si `a > b`, < 0 si `a < b`, 0 si égales ou non comparables. */
export function compareSemver(a: string, b: string): number {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) return 0;
  for (let i = 0; i < 3; i += 1) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i];
  }
  return 0;
}

export function getDownloadPageUrl(): string {
  return `${WEB_APP_URL}/telecharger`;
}

export function getGitHubReleasesUrl(): string {
  return `https://github.com/${GITHUB_REPO}/releases`;
}

export async function isTagDismissed(tagName: string): Promise<boolean> {
  try {
    const saved = await AsyncStorage.getItem(DISMISSED_TAG_KEY);
    return Boolean(saved && saved === tagName);
  } catch {
    return false;
  }
}

export async function dismissUpdateTag(tagName: string): Promise<void> {
  try {
    await AsyncStorage.setItem(DISMISSED_TAG_KEY, tagName);
  } catch {
    // ignore storage errors
  }
}

/**
 * Vérifie la dernière release publique sur GitHub Releases.
 * Politique stricte PLAN ZERO : AUCUN téléchargement silencieux ni installation automatique.
 * L'utilisateur choisit explicitement d'ouvrir la page officielle `/telecharger` ou GitHub Releases.
 */
export async function checkForAppUpdate(options?: { force?: boolean }): Promise<AppUpdateInfo> {
  const force = Boolean(options?.force);
  const currentVersion = getInstalledAppVersion();
  const downloadPageUrl = getDownloadPageUrl();
  const fallbackReleaseUrl = getGitHubReleasesUrl();

  if (!force) {
    try {
      const rawCache = await AsyncStorage.getItem(CACHE_KEY);
      if (rawCache) {
        const parsed = JSON.parse(rawCache) as AppUpdateInfo;
        if (
          parsed &&
          parsed.currentVersion === currentVersion &&
          Date.now() - parsed.checkedAt < CACHE_TTL_MS
        ) {
          return parsed;
        }
      }
    } catch {
      // ignore invalid cache
    }
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);

  try {
    const resp = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/releases/latest`, {
      method: 'GET',
      headers: { Accept: 'application/vnd.github+json' },
      signal: controller.signal,
    });

    if (resp.status === 404) {
      const info: AppUpdateInfo = {
        currentVersion,
        latestVersion: currentVersion,
        tagName: `v${currentVersion}`,
        updateAvailable: false,
        releaseUrl: fallbackReleaseUrl,
        downloadPageUrl,
        checkedAt: Date.now(),
        status: 'no_release',
      };
      await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(info)).catch(() => {});
      return info;
    }

    if (!resp.ok) {
      return {
        currentVersion,
        latestVersion: currentVersion,
        tagName: `v${currentVersion}`,
        updateAvailable: false,
        releaseUrl: fallbackReleaseUrl,
        downloadPageUrl,
        checkedAt: Date.now(),
        status: 'offline',
      };
    }

    const data = (await resp.json()) as GitHubLatestReleasePayload;
    const tagName = (data.tag_name || '').trim() || `v${currentVersion}`;
    const latestVersion = tagName.replace(/^v/i, '');
    const updateAvailable = compareSemver(latestVersion, currentVersion) > 0;
    const notesPreview = (data.body || '')
      .replace(/\r/g, '')
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#') && !/^[a-f0-9]{64}/i.test(l))
      .slice(0, 2)
      .join(' · ')
      .slice(0, 140);

    const info: AppUpdateInfo = {
      currentVersion,
      latestVersion,
      tagName,
      updateAvailable,
      releaseUrl: data.html_url || fallbackReleaseUrl,
      downloadPageUrl,
      publishedAt: data.published_at,
      notesPreview: notesPreview || undefined,
      checkedAt: Date.now(),
      status: updateAvailable ? 'update_available' : 'up_to_date',
    };

    await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(info)).catch(() => {});
    return info;
  } catch {
    return {
      currentVersion,
      latestVersion: currentVersion,
      tagName: `v${currentVersion}`,
      updateAvailable: false,
      releaseUrl: fallbackReleaseUrl,
      downloadPageUrl,
      checkedAt: Date.now(),
      status: 'offline',
    };
  } finally {
    clearTimeout(timeoutId);
  }
}
