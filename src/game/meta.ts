export interface MetaUpgrades {
  bankedShards: number;
  extraDashCharges: number; // 0..2
  startingWeaponTier: number; // 1..3
  cooldownHasteRank: number; // 0..3
}

const META_STORAGE_KEY = 'juiced_sandbox_meta_v1';

export const DEFAULT_META_UPGRADES: MetaUpgrades = {
  bankedShards: 0,
  extraDashCharges: 0,
  startingWeaponTier: 1,
  cooldownHasteRank: 0,
};

export function loadMetaUpgrades(): MetaUpgrades {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { ...DEFAULT_META_UPGRADES };
  }
  try {
    const raw = window.localStorage.getItem(META_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_META_UPGRADES };
    const parsed = JSON.parse(raw);
    return {
      bankedShards: Math.max(0, Number(parsed.bankedShards) || 0),
      extraDashCharges: Math.min(2, Math.max(0, Number(parsed.extraDashCharges) || 0)),
      startingWeaponTier: Math.min(3, Math.max(1, Number(parsed.startingWeaponTier) || 1)),
      cooldownHasteRank: Math.min(3, Math.max(0, Number(parsed.cooldownHasteRank) || 0)),
    };
  } catch {
    return { ...DEFAULT_META_UPGRADES };
  }
}

export function saveMetaUpgrades(meta: MetaUpgrades): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(META_STORAGE_KEY, JSON.stringify(meta));
  } catch {
    // Ignore storage errors
  }
}

export function clearMetaUpgrades(): MetaUpgrades {
  const fresh = { ...DEFAULT_META_UPGRADES };
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.removeItem(META_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }
  return fresh;
}

export function getDashChargeUpgradeCost(currentExtra: number): number {
  return currentExtra === 0 ? 10 : currentExtra === 1 ? 20 : 0;
}

export function getStartTierUpgradeCost(currentTier: number): number {
  return currentTier === 1 ? 15 : currentTier === 2 ? 30 : 0;
}

export function getHasteUpgradeCost(currentRank: number): number {
  return currentRank < 3 ? (currentRank + 1) * 8 : 0;
}
