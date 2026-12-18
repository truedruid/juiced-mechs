import type { CameraPreset } from './renderer3d';

export type LauncherDestination = 'library' | 'workshop' | 'developer';

export type LibraryFilter =
  | 'all'
  | 'experiments'
  | 'favorites'
  | 'recently_played'
  | 'in_development'
  | 'archived';

export type GameStatus = 'released' | 'experiment' | 'in_development' | 'archived';

export type BaseStageId =
  | 'training_range'
  | 'standard'
  | 'boss_rush'
  | 'elemental_chaos'
  | 'pet_swarm'
  | 'blank'
  | 'heist_racer';

export type SkinPresetId = 'chassis_amber' | 'cyber_cyan' | 'crimson_heavy' | 'stealth_slate';

export interface MechanicConfig {
  baseStage: BaseStageId;
  heistTrack: boolean;
  floorAlchemy: boolean;
  comboAnchors: boolean;
  verticality3d: boolean;
  petSwarm: boolean;
  obstaclesPlayground: boolean;
  startingGold: number;
  startingWeapons: number;
  timeScale: number;
  skinPreset: SkinPresetId;
  cameraPreset: CameraPreset;
}

export interface LauncherGameEntry {
  id: string;
  title: string;
  subtitle: string;
  status: GameStatus;
  favorite: boolean;
  lastPlayedAt: number | null;
  builtIn: boolean;
  config: MechanicConfig;
}

export interface LauncherState {
  games: LauncherGameEntry[];
}

export const LAUNCHER_STORAGE_KEY = 'juiced_launcher_v1';

export const DEFAULT_GAMES: LauncherGameEntry[] = [
  {
    id: 'training_range',
    title: 'Training Range',
    subtitle: 'Static & moving dummies, crates, bouncy walls',
    status: 'experiment',
    favorite: false,
    lastPlayedAt: null,
    builtIn: true,
    config: {
      baseStage: 'training_range',
      heistTrack: false,
      floorAlchemy: true,
      comboAnchors: true,
      verticality3d: true,
      petSwarm: true,
      obstaclesPlayground: true,
      startingGold: 20,
      startingWeapons: 1,
      timeScale: 1,
      skinPreset: 'chassis_amber',
      cameraPreset: 'iso',
    },
  },
  {
    id: 'new_game',
    title: 'New Game',
    subtitle: 'mech x mech',
    status: 'in_development',
    favorite: true,
    lastPlayedAt: null,
    builtIn: true,
    config: {
      baseStage: 'blank',
      heistTrack: false,
      floorAlchemy: true,
      comboAnchors: true,
      verticality3d: true,
      petSwarm: false,
      obstaclesPlayground: false,
      startingGold: 0,
      startingWeapons: 1,
      timeScale: 1,
      skinPreset: 'cyber_cyan',
      cameraPreset: 'iso',
    },
  },
  {
    id: 'heist_racer',
    title: 'Apex Zoid: Heist-Racer',
    subtitle: 'Zoids x AcceleRacers x PoE Heist-Racer',
    status: 'in_development',
    favorite: true,
    lastPlayedAt: null,
    builtIn: true,
    config: {
      baseStage: 'heist_racer',
      heistTrack: true,
      floorAlchemy: true,
      comboAnchors: true,
      verticality3d: true,
      petSwarm: true,
      obstaclesPlayground: false,
      startingGold: 25,
      startingWeapons: 1,
      timeScale: 1,
      skinPreset: 'crimson_heavy',
      cameraPreset: 'chase',
    },
  },
  {
    id: 'standard',
    title: 'Standard Arena',
    subtitle: 'Atlas wave progression & Hideout crafting',
    status: 'released',
    favorite: false,
    lastPlayedAt: null,
    builtIn: true,
    config: {
      baseStage: 'standard',
      heistTrack: false,
      floorAlchemy: true,
      comboAnchors: true,
      verticality3d: true,
      petSwarm: true,
      obstaclesPlayground: false,
      startingGold: 14,
      startingWeapons: 1,
      timeScale: 1,
      skinPreset: 'chassis_amber',
      cameraPreset: 'iso',
    },
  },
  {
    id: 'boss_rush',
    title: 'Boss Rush',
    subtitle: 'Immediate Overlord + 30g + dual weapons',
    status: 'experiment',
    favorite: false,
    lastPlayedAt: null,
    builtIn: true,
    config: {
      baseStage: 'boss_rush',
      heistTrack: false,
      floorAlchemy: true,
      comboAnchors: true,
      verticality3d: true,
      petSwarm: true,
      obstaclesPlayground: false,
      startingGold: 30,
      startingWeapons: 2,
      timeScale: 1,
      skinPreset: 'crimson_heavy',
      cameraPreset: 'iso',
    },
  },
  {
    id: 'elemental_chaos',
    title: 'Elemental Chaos',
    subtitle: 'Pre-painted water & oil + bonus rerolls',
    status: 'experiment',
    favorite: false,
    lastPlayedAt: null,
    builtIn: true,
    config: {
      baseStage: 'elemental_chaos',
      heistTrack: false,
      floorAlchemy: true,
      comboAnchors: true,
      verticality3d: true,
      petSwarm: true,
      obstaclesPlayground: false,
      startingGold: 25,
      startingWeapons: 1,
      timeScale: 1,
      skinPreset: 'cyber_cyan',
      cameraPreset: 'iso',
    },
  },
  {
    id: 'pet_swarm',
    title: 'Pet Swarm',
    subtitle: '3 Wild Eggs + 3 Vaal Orbs + squad focus',
    status: 'experiment',
    favorite: false,
    lastPlayedAt: null,
    builtIn: true,
    config: {
      baseStage: 'pet_swarm',
      heistTrack: false,
      floorAlchemy: true,
      comboAnchors: true,
      verticality3d: true,
      petSwarm: true,
      obstaclesPlayground: false,
      startingGold: 20,
      startingWeapons: 1,
      timeScale: 1,
      skinPreset: 'stealth_slate',
      cameraPreset: 'iso',
    },
  },
  {
    id: 'legacy_prototype',
    title: 'Ground Zero (Legacy)',
    subtitle: 'Minimal early prototype without verticality',
    status: 'archived',
    favorite: false,
    lastPlayedAt: null,
    builtIn: true,
    config: {
      baseStage: 'blank',
      heistTrack: false,
      floorAlchemy: false,
      comboAnchors: false,
      verticality3d: false,
      petSwarm: false,
      obstaclesPlayground: false,
      startingGold: 0,
      startingWeapons: 1,
      timeScale: 1,
      skinPreset: 'stealth_slate',
      cameraPreset: 'top',
    },
  },
];

export function cloneDefaultGames(): LauncherGameEntry[] {
  return DEFAULT_GAMES.map((g) => ({
    ...g,
    config: { ...g.config },
  }));
}

export function loadLauncherGames(): LauncherGameEntry[] {
  try {
    if (typeof localStorage === 'undefined') return cloneDefaultGames();
    const raw = localStorage.getItem(LAUNCHER_STORAGE_KEY);
    if (!raw) return cloneDefaultGames();
    const parsed = JSON.parse(raw) as Partial<LauncherState>;
    if (!Array.isArray(parsed.games) || parsed.games.length === 0) {
      return cloneDefaultGames();
    }
    return parsed.games;
  } catch {
    return cloneDefaultGames();
  }
}

export function saveLauncherGames(games: LauncherGameEntry[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(LAUNCHER_STORAGE_KEY, JSON.stringify({ games }));
  } catch {
    // Ignore storage quota errors
  }
}

export function filterLauncherGames(
  games: LauncherGameEntry[],
  filter: LibraryFilter,
  query = ''
): LauncherGameEntry[] {
  const q = query.trim().toLowerCase();
  let list = games.filter((g) => {
    if (filter === 'all') return g.status !== 'archived';
    if (filter === 'experiments') return g.status === 'experiment';
    if (filter === 'favorites') return g.favorite && g.status !== 'archived';
    if (filter === 'recently_played') return g.lastPlayedAt !== null && g.status !== 'archived';
    if (filter === 'in_development') return g.status === 'in_development';
    if (filter === 'archived') return g.status === 'archived';
    return true;
  });

  if (q.length > 0) {
    list = list.filter(
      (g) => g.title.toLowerCase().includes(q) || g.subtitle.toLowerCase().includes(q)
    );
  }

  if (filter === 'recently_played') {
    list = [...list].sort((a, b) => (b.lastPlayedAt ?? 0) - (a.lastPlayedAt ?? 0));
  }
  return list;
}
