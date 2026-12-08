import type { MediaFile } from '../types';
import { REAL_QUALITIES, qualityDimensions, type RealQuality } from './qualityPlan';

export interface AutoQualityActor {
  id?: string;
  role?: string;
  email?: string;
}

export function canManageVideoQuality(item: MediaFile, actor?: AutoQualityActor | null): boolean {
  if (!actor) return false;
  const isAdmin = actor.role === 'admin';
  return Boolean(isAdmin || (actor.id && item.userId === actor.id));
}

export function getEligibleQualitiesForMedia(item: MediaFile): RealQuality[] {
  if (item.width && item.height) {
    return REAL_QUALITIES.filter(q => Boolean(qualityDimensions(item.width!, item.height!, q)));
  }
  return [...REAL_QUALITIES];
}

export function getSavedQualitiesForMedia(item: MediaFile): RealQuality[] {
  const files = item.qualityFiles || {};
  return REAL_QUALITIES.filter(q => Boolean(files[q]));
}

export function isVideoPendingQuality(item: MediaFile, actor?: AutoQualityActor | null): boolean {
  if (item.mediaType !== 'video') return false;
  if (item.storedName?.startsWith('external_')) return false;
  if (!canManageVideoQuality(item, actor)) return false;
  if (item.width && item.height && Math.min(item.width, item.height) < 260) return false;

  const eligible = getEligibleQualitiesForMedia(item);
  if (eligible.length === 0) return false;

  const files = item.qualityFiles || {};
  const hlsFiles = item.hlsFiles || {};
  const missingAny = eligible.some(q => !files[q] || !hlsFiles[q]?.playlist);
  if (item.qualityStatus === 'ready' && !missingAny) return false;

  return missingAny || item.qualityStatus === 'pending' || item.qualityStatus === 'failed' || !item.qualityStatus;
}

export function getNextPendingQualityVideo(
  media: MediaFile[],
  actor?: AutoQualityActor | null,
  skipIds?: Set<string>
): MediaFile | undefined {
  return media.find(item => !skipIds?.has(item.id) && isVideoPendingQuality(item, actor));
}

export function countVideoQualityStats(media: MediaFile[], actor?: AutoQualityActor | null) {
  const manageableVideos = media.filter(
    item => item.mediaType === 'video' && !item.storedName?.startsWith('external_') && canManageVideoQuality(item, actor)
  );
  let readyCount = 0;
  let pendingCount = 0;
  const failedCount = 0;

  for (const item of manageableVideos) {
    if (isVideoPendingQuality(item, actor)) {
      pendingCount++;
    } else {
      readyCount++;
    }
  }

  return {
    totalVideos: manageableVideos.length,
    readyCount,
    pendingCount,
    failedCount,
  };
}
