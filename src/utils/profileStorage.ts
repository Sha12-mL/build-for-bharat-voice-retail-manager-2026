import { BRAND_ASSETS } from '../data/initialData';
import { InventoryItem, StoreProfile } from '../types';

export const APP_STORAGE_KEY = 'voice_kirana_state_v1';
export const PROFILE_STORAGE_KEY = 'voice_kirana_profile_v1';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

interface StoredProfileRecord {
  profile: StoreProfile;
  updatedAt: number;
}

export interface ProfileSaveResult {
  profile: StoreProfile;
  profileSaved: boolean;
  appStateSaved: boolean;
  error?: string;
}

export function resolveProfileAvatar(avatar?: string | null): string {
  if (typeof avatar === 'string' && avatar.trim().length > 0) {
    return avatar.trim();
  }
  return BRAND_ASSETS.ownerPortrait;
}

function normalizeLoadedProfile(
  candidate: Partial<StoreProfile> | null | undefined,
  fallbackProfile: StoreProfile,
  explicitUpdatedAt?: number
): StoreProfile {
  const safeAvatar =
    typeof candidate?.avatar === 'string' && candidate.avatar.trim().length > 0
      ? candidate.avatar.trim()
      : resolveProfileAvatar(fallbackProfile.avatar);

  return {
    ownerName:
      typeof candidate?.ownerName === 'string' && candidate.ownerName.trim().length > 0
        ? candidate.ownerName
        : fallbackProfile.ownerName,
    storeNameEnglish:
      typeof candidate?.storeNameEnglish === 'string' && candidate.storeNameEnglish.trim().length > 0
        ? candidate.storeNameEnglish
        : fallbackProfile.storeNameEnglish,
    storeNameLocal:
      typeof candidate?.storeNameLocal === 'string'
        ? candidate.storeNameLocal
        : fallbackProfile.storeNameLocal,
    address:
      typeof candidate?.address === 'string' ? candidate.address : fallbackProfile.address,
    phone: typeof candidate?.phone === 'string' ? candidate.phone : fallbackProfile.phone,
    gstin: typeof candidate?.gstin === 'string' ? candidate.gstin : fallbackProfile.gstin,
    fssai: typeof candidate?.fssai === 'string' ? candidate.fssai : fallbackProfile.fssai,
    avatar: safeAvatar,
    updatedAt:
      typeof explicitUpdatedAt === 'number'
        ? explicitUpdatedAt
        : typeof candidate?.updatedAt === 'number'
        ? candidate.updatedAt
        : undefined,
  };
}

function readDedicatedProfileRecord(storage: StorageLike | null): StoredProfileRecord | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredProfileRecord> & Partial<StoreProfile>;
    if (parsed && parsed.profile && typeof parsed.profile === 'object') {
      const ts =
        typeof parsed.updatedAt === 'number'
          ? parsed.updatedAt
          : typeof parsed.profile.updatedAt === 'number'
          ? parsed.profile.updatedAt
          : 0;
      return {
        profile: parsed.profile,
        updatedAt: ts,
      };
    }
    if (parsed && typeof parsed.ownerName === 'string') {
      return {
        profile: parsed as StoreProfile,
        updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0,
      };
    }
  } catch {
    // Ignore corrupted dedicated profile JSON
  }
  return null;
}

export function loadLatestProfile(
  storage: StorageLike | null,
  fallbackProfile: StoreProfile,
  mainStateProfile?: StoreProfile | null
): StoreProfile {
  const dedicated = readDedicatedProfileRecord(storage);
  const hasMain = Boolean(mainStateProfile && typeof mainStateProfile === 'object');

  if (dedicated && hasMain && mainStateProfile) {
    const dedicatedTs = dedicated.updatedAt || dedicated.profile.updatedAt || 0;
    const mainTs = typeof mainStateProfile.updatedAt === 'number' ? mainStateProfile.updatedAt : 0;

    if (mainTs > dedicatedTs) {
      return normalizeLoadedProfile(mainStateProfile, fallbackProfile, mainTs);
    }
    return normalizeLoadedProfile(dedicated.profile, fallbackProfile, dedicatedTs || undefined);
  }

  if (dedicated) {
    return normalizeLoadedProfile(
      dedicated.profile,
      fallbackProfile,
      dedicated.updatedAt || undefined
    );
  }

  if (hasMain && mainStateProfile) {
    return normalizeLoadedProfile(mainStateProfile, fallbackProfile);
  }

  return normalizeLoadedProfile(fallbackProfile, fallbackProfile);
}

function compactInventoryForQuota(inventory: InventoryItem[]): InventoryItem[] {
  return inventory.map((item) => ({
    ...item,
    history: Array.isArray(item.history) ? item.history.slice(0, 12) : [],
    rateHistory: Array.isArray(item.rateHistory) ? item.rateHistory.slice(0, 5) : [],
  }));
}

export function persistFullAppState<
  T extends { inventory: InventoryItem[]; profile?: StoreProfile }
>(storage: StorageLike | null, payload: T): { ok: boolean; compacted: boolean; error?: string } {
  if (!storage) return { ok: false, compacted: false, error: 'Storage unavailable' };

  try {
    storage.setItem(APP_STORAGE_KEY, JSON.stringify(payload));
    return { ok: true, compacted: false };
  } catch (err) {
    try {
      const compactedPayload: T = {
        ...payload,
        inventory: compactInventoryForQuota(payload.inventory),
      };
      storage.setItem(APP_STORAGE_KEY, JSON.stringify(compactedPayload));
      return { ok: true, compacted: true };
    } catch (retryErr) {
      return {
        ok: false,
        compacted: true,
        error:
          retryErr instanceof Error
            ? retryErr.message
            : err instanceof Error
            ? err.message
            : 'Storage quota exceeded',
      };
    }
  }
}

export function saveProfileToStorage<
  T extends { inventory: InventoryItem[]; profile?: StoreProfile }
>(
  storage: StorageLike | null,
  nextProfile: StoreProfile,
  fullStatePayload?: T
): ProfileSaveResult {
  const stamp = Date.now();
  const normalized: StoreProfile = {
    ...nextProfile,
    avatar: resolveProfileAvatar(nextProfile.avatar),
    updatedAt: stamp,
  };

  if (!storage) {
    return {
      profile: normalized,
      profileSaved: false,
      appStateSaved: false,
      error: 'Browser localStorage is unavailable.',
    };
  }

  let profileSaved = false;
  let errorMsg: string | undefined;

  try {
    const record: StoredProfileRecord = {
      profile: normalized,
      updatedAt: stamp,
    };
    storage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(record));
    const readBack = readDedicatedProfileRecord(storage);
    profileSaved = Boolean(readBack && readBack.profile.avatar === normalized.avatar);
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : 'Failed to save profile photo';
  }

  let appStateSaved = false;
  if (fullStatePayload) {
    const res = persistFullAppState(storage, {
      ...fullStatePayload,
      profile: normalized,
    });
    appStateSaved = res.ok;
    if (!res.ok && !errorMsg) {
      errorMsg = res.error;
    }
  } else {
    try {
      const existingRaw = storage.getItem(APP_STORAGE_KEY);
      if (existingRaw) {
        const parsed = JSON.parse(existingRaw) as T;
        if (parsed && Array.isArray(parsed.inventory)) {
          const res = persistFullAppState(storage, {
            ...parsed,
            profile: normalized,
          });
          appStateSaved = res.ok;
        }
      }
    } catch {
      // Dedicated profile key already preserves the latest saved profile
    }
  }

  return {
    profile: normalized,
    profileSaved,
    appStateSaved,
    error: errorMsg,
  };
}

export function clearProfileStorage(storage: StorageLike | null): void {
  if (!storage) return;
  try {
    storage.removeItem(PROFILE_STORAGE_KEY);
  } catch {
    // Ignore storage removal errors
  }
}
