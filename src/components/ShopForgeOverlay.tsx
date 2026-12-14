import React, { useState } from 'react';
import {
  ArrowRight,
  Ban,
  Dna,
  Egg,
  Map as MapIcon,
  PackageOpen,
  RefreshCw,
  Shield,
  ShoppingBag,
  Sparkles,
  Trash2,
  Zap,
} from 'lucide-react';
import { AtlasMapNode } from '../game/atlas';
import { CONFIG, WEAPON_DEFS } from '../game/data';
import { CasinoArenaEngine } from '../game/engine';
import {
  MUTATION_POOL,
  SPELL_GEMS,
  TRAIT_POOL,
  compilePetCombatStats,
  getUnlockedUnions,
} from '../game/pets';
import { RollState } from '../game/shop';

export type HideoutTab = 'kennel' | 'atlas' | 'shop' | 'forge';

interface ShopForgeOverlayProps {
  engine: CasinoArenaEngine;
  draftMap: AtlasMapNode;
  rollState: RollState;
  ticker: string;
  onSelectTier: (tier: number) => void;
  onAlchMap: () => void;
  onCorruptMap: () => void;
  onHatchEgg: (eggUid: number) => void;
  onSetMount: (petUid: number) => void;
  onToggleAlly: (petUid: number) => void;
  onBreedPets: (parentAUid: number, parentBUid: number) => void;
  onVaalMutatePet: (petUid: number) => void;
  onReleasePet: (petUid: number) => void;
  onReroll: () => void;
  onBuySlot: (slotIdx: number) => void;
  onBanishSlot: (slotIdx: number) => void;
  onSellWeapon: (uid: number) => void;
  onOpenCache: () => void;
  onSelectRelic: (relicId: string) => void;
  onCollectAllDrops: () => void;
  onClickMergeSlot: (slotIdx: number) => void;
  onAutoMerge: () => void;
  onVaalCorrupt: () => void;
  onSellForgeSlot: () => void;
  onSalvageLowTiers: () => void;
  onBuyVaalOrb: () => void;
  onNextWave: () => void;
}

export const ShopForgeOverlay: React.FC<ShopForgeOverlayProps> = ({
  engine,
  draftMap,
  rollState,
  ticker,
  onSelectTier,
  onAlchMap,
  onCorruptMap,
  onHatchEgg,
  onSetMount,
  onToggleAlly,
  onBreedPets,
  onVaalMutatePet,
  onReleasePet,
  onReroll,
  onBuySlot,
  onBanishSlot,
  onSellWeapon,
  onOpenCache,
  onSelectRelic,
  onCollectAllDrops,
  onClickMergeSlot,
  onAutoMerge,
  onVaalCorrupt,
  onSellForgeSlot,
  onSalvageLowTiers,
  onBuyVaalOrb,
  onNextWave,
}) => {
  const [activeTab, setActiveTab] = useState<HideoutTab>('kennel');
  const [parentA, setParentA] = useState<number | null>(engine.kennel.pets[0]?.uid ?? null);
  const [parentB, setParentB] = useState<number | null>(engine.kennel.pets[1]?.uid ?? null);

  const { shop, forge, kennel } = engine;
  const isSuspending = rollState === 'SUSPENSE';
  const selectedItem = forge.selectedSlot !== null ? forge.mergeGrid[forge.selectedSlot] : null;
  const unlockedUnions = getUnlockedUnions(kennel);

  return (
    <div className="fixed inset-0 z-20 bg-[#080d14]/96 overflow-y-auto p-4 md:p-6 flex flex-col">
      <div className="max-w-6xl w-full mx-auto flex flex-col gap-4">
        {/* Top Hideout Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 bg-[#111827] border border-slate-700/80 rounded-xl px-5 py-3.5">
          <div>
            <h2 className="font-display text-2xl font-bold text-white">
              Hideout Vault · Atlas Tier {engine.highestTier}/10
            </h2>
            <p className="text-sm text-slate-400">{ticker}</p>
          </div>

          <div className="flex flex-wrap items-center gap-3 sm:gap-5 w-full lg:w-auto">
            <div className="flex items-center flex-wrap gap-3 sm:gap-4 font-mono-num text-sm">
              <div>
                <span className="text-slate-400 mr-1">GOLD</span>
                <span className="text-amber-400 font-bold">{shop.gold}</span>
              </div>
              <div>
                <span className="text-slate-400 mr-1">SHARDS</span>
                <span className="text-sky-400 font-bold">{forge.shards}</span>
              </div>
              <div>
                <span className="text-slate-400 mr-1">VAAL</span>
                <span className="text-red-400 font-bold">{forge.vaalOrbs}</span>
              </div>
              <div>
                <span className="text-slate-400 mr-1">EGGS</span>
                <span className="text-emerald-400 font-bold">{kennel.eggs.length}</span>
              </div>
            </div>

            <button
              type="button"
              data-next-wave="true"
              onClick={onNextWave}
              className="inline-flex items-center justify-center gap-2 px-4 sm:px-5 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-display font-bold text-sm transition-colors w-full sm:w-auto max-w-full min-w-0 cursor-pointer"
            >
              <span className="truncate">Launch {draftMap.name}</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>
          </div>
        </div>

        {/* Relic Draft Banner (when offered) */}
        {shop.offeredRelics.length > 0 && (
          <div className="bg-[#111827] border border-amber-500/40 rounded-xl p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-display text-base font-bold text-amber-300">Choose 1 House Relic</h3>
              <span className="text-xs text-slate-400">Permanent endgame modifier</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {shop.offeredRelics.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => onSelectRelic(r.id)}
                  className="text-left p-3.5 rounded-lg bg-[#0b111b] border border-slate-700 hover:border-amber-400 transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="font-semibold text-white text-sm">{r.name}</span>
                    <span className="text-xs text-amber-400/90 font-medium">{r.inspiration}</span>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">{r.desc}</p>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Segmented Hideout Navigation Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 bg-[#0f172a] border border-slate-800 rounded-xl p-1.5">
          {[
            { id: 'kennel' as HideoutTab, label: `Kennel & Breeding (${kennel.pets.length})`, icon: Dna },
            { id: 'atlas' as HideoutTab, label: `Atlas Map Device (T${draftMap.tier})`, icon: MapIcon },
            { id: 'shop' as HideoutTab, label: `Slot Shop (${shop.weapons.length}/6)`, icon: ShoppingBag },
            { id: 'forge' as HideoutTab, label: `Vaal Loot Forge (${forge.altarDrops.length})`, icon: Zap },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* TAB 1: KENNEL, BREEDING & MUTATIONS */}
        {activeTab === 'kennel' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Left 7 cols: Active Kennel Roster */}
            <div className="lg:col-span-7 flex flex-col gap-4">
              <section className="bg-[#111827] border border-slate-700/80 rounded-xl p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div>
                    <h3 className="font-display text-lg font-bold text-white">Squad &amp; Mutation Kennel</h3>
                    <p className="text-xs text-slate-400">
                      Deploy 1 Mount + up to 3 Orbiting Battle Pets · Traits stack into Union Synergies
                    </p>
                  </div>
                  <div className="text-xs font-mono-num text-emerald-400">
                    Active Unions: {unlockedUnions.length}
                  </div>
                </div>

                {unlockedUnions.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-4">
                    {unlockedUnions.map((u) => (
                      <div key={u.id} className="rounded-lg bg-[#0b111b] border border-amber-500/40 p-2.5">
                        <div className="text-xs font-bold" style={{ color: u.color }}>
                          {u.name} ({u.reqTags.join(' + ')})
                        </div>
                        <div className="text-[11px] text-slate-300 mt-0.5">{u.desc}</div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {kennel.pets.map((pet) => {
                    const isMount = kennel.mountUid === pet.uid;
                    const isAlly = kennel.allyUids.includes(pet.uid);
                    const stats = compilePetCombatStats(pet);
                    const gem = SPELL_GEMS[pet.spellId];

                    return (
                      <div
                        key={pet.uid}
                        className={`rounded-lg border p-3.5 flex flex-col justify-between gap-2.5 ${
                          isMount
                            ? 'border-amber-400 bg-[#141a24]'
                            : isAlly
                            ? 'border-emerald-500/60 bg-[#0d1620]'
                            : 'border-slate-700/80 bg-[#0b111b]'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-display font-bold text-sm" style={{ color: pet.color }}>
                              {pet.name}
                            </span>
                            <span className="font-mono-num text-[11px] text-slate-400">
                              Gen {pet.generation} · {pet.element}
                            </span>
                          </div>

                          <div className="font-mono-num text-[11px] text-slate-300 mt-1">
                            ATK {stats.atk} · Shots {1 + stats.multishot} · Spell: {gem.name}
                          </div>

                          <div className="text-[11px] text-slate-400 mt-1.5">
                            Traits: {pet.traits.map((id) => TRAIT_POOL[id]?.name || id).join(' · ')}
                          </div>

                          {pet.mutations.length > 0 && (
                            <div className="text-[11px] text-fuchsia-300 mt-1 font-medium">
                              Mutations: {pet.mutations.map((id) => MUTATION_POOL[id]?.name || id).join(' · ')}
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() => onSetMount(pet.uid)}
                            className={`px-2.5 py-1 rounded text-[11px] font-bold cursor-pointer ${
                              isMount
                                ? 'bg-amber-400 text-slate-950'
                                : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                            }`}
                          >
                            {isMount ? 'Mounted' : 'Set Mount'}
                          </button>
                          <button
                            type="button"
                            onClick={() => onToggleAlly(pet.uid)}
                            disabled={isMount}
                            className={`px-2.5 py-1 rounded text-[11px] font-bold disabled:opacity-40 cursor-pointer ${
                              isAlly
                                ? 'bg-emerald-500 text-slate-950'
                                : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                            }`}
                          >
                            {isAlly ? 'Deployed' : 'Deploy Ally'}
                          </button>
                          <button
                            type="button"
                            onClick={() => onVaalMutatePet(pet.uid)}
                            disabled={pet.corrupted || forge.vaalOrbs <= 0}
                            className="px-2.5 py-1 rounded bg-red-600/80 hover:bg-red-500 disabled:bg-slate-800 disabled:text-slate-500 text-white text-[11px] font-bold cursor-pointer"
                          >
                            {pet.corrupted ? 'Corrupted' : 'Vaal Mutate'}
                          </button>
                          {kennel.pets.length > 2 && !isMount && (
                            <button
                              type="button"
                              onClick={() => onReleasePet(pet.uid)}
                              className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-sky-300 text-[11px] font-semibold cursor-pointer"
                            >
                              +4 Shards
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>

            {/* Right 5 cols: Genetics Breeder + Egg Hatchery */}
            <div className="lg:col-span-5 flex flex-col gap-4">
              {/* Splice / Breeding Incubator */}
              <section className="bg-[#111827] border border-slate-700/80 rounded-xl p-4 flex flex-col gap-3">
                <div>
                  <h3 className="font-display text-lg font-bold text-white">Genetics Breeder</h3>
                  <p className="text-xs text-slate-400">
                    Splice 2 pets (4 Gold) to pass down combined traits, boost Generation (+3 ATK/Gen), and roll mutations.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1" htmlFor="parent-a-select">
                      Parent A
                    </label>
                    <select
                      id="parent-a-select"
                      value={parentA ?? ''}
                      onChange={(e) => setParentA(Number(e.target.value))}
                      className="w-full rounded-lg bg-[#0b111b] border border-slate-700 px-2.5 py-2 text-xs text-white"
                    >
                      {kennel.pets.map((p) => (
                        <option key={p.uid} value={p.uid}>
                          {p.name} (G{p.generation})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1" htmlFor="parent-b-select">
                      Parent B
                    </label>
                    <select
                      id="parent-b-select"
                      value={parentB ?? ''}
                      onChange={(e) => setParentB(Number(e.target.value))}
                      className="w-full rounded-lg bg-[#0b111b] border border-slate-700 px-2.5 py-2 text-xs text-white"
                    >
                      {kennel.pets.map((p) => (
                        <option key={p.uid} value={p.uid}>
                          {p.name} (G{p.generation})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => parentA && parentB && onBreedPets(parentA, parentB)}
                  disabled={!parentA || !parentB || parentA === parentB || shop.gold < 4}
                  className="w-full py-2.5 px-4 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-display font-bold text-xs cursor-pointer"
                >
                  Breed Mutated Egg (4 Gold)
                </button>
              </section>

              {/* Egg Hatchery */}
              <section className="bg-[#111827] border border-slate-700/80 rounded-xl p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-base font-bold text-white">
                    Captured &amp; Bred Eggs ({kennel.eggs.length})
                  </h3>
                  <span className="text-xs text-slate-400">Free hatch</span>
                </div>

                {kennel.eggs.length === 0 ? (
                  <div className="text-xs text-slate-400 py-4 text-center border border-dashed border-slate-800 rounded-lg">
                    Weaken Cyan Wild Strays below 65% HP and press [E] Snare in combat, or breed parents above!
                  </div>
                ) : (
                  <div className="flex flex-col gap-2">
                    {kennel.eggs.map((egg) => (
                      <div
                        key={egg.uid}
                        className="rounded-lg bg-[#0b111b] border border-slate-700 p-3 flex items-center justify-between gap-3"
                      >
                        <div>
                          <div className="text-xs font-bold" style={{ color: egg.color }}>
                            {egg.name}
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            Gen {egg.generation} · Traits: {egg.inheritedTraits.map((id) => TRAIT_POOL[id]?.name || id).join(', ')}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onHatchEgg(egg.uid)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs shrink-0 cursor-pointer"
                        >
                          <Egg className="w-3.5 h-3.5" />
                          <span>Hatch</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </div>
        )}

        {/* TAB 2: POE ATLAS MAP DEVICE */}
        {activeTab === 'atlas' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <section className="lg:col-span-6 bg-[#111827] border border-slate-700/80 rounded-xl p-4">
              <h3 className="font-display text-lg font-bold text-white mb-1">Atlas Tier Progression</h3>
              <p className="text-xs text-slate-400 mb-3.5">
                Defeat Map Overlords to unlock higher Atlas Tiers with denser hordes and T4–T7 Loot Beams.
              </p>

              <div className="grid grid-cols-5 gap-2">
                {Array.from({ length: 10 }, (_, idx) => idx + 1).map((t) => {
                  const unlocked = t <= engine.highestTier;
                  const selected = draftMap.tier === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      disabled={!unlocked}
                      onClick={() => onSelectTier(t)}
                      className={`py-3 rounded-lg border font-mono-num text-xs font-bold transition-colors cursor-pointer ${
                        selected
                          ? 'border-amber-400 bg-amber-950/40 text-amber-300'
                          : unlocked
                          ? 'border-slate-700 bg-[#0b111b] text-slate-200 hover:border-emerald-400'
                          : 'border-slate-800/80 bg-[#080c12] text-slate-600 cursor-not-allowed'
                      }`}
                    >
                      Tier {t}
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="lg:col-span-6 bg-[#111827] border border-slate-700/80 rounded-xl p-4 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <h3
                    className={`font-display text-lg font-bold ${
                      draftMap.corrupted
                        ? 'text-red-400'
                        : draftMap.rarity === 'RARE'
                        ? 'text-amber-300'
                        : 'text-white'
                    }`}
                  >
                    {draftMap.name}
                  </h3>
                  <span className="font-mono-num text-xs text-emerald-400 font-bold">
                    IIQ {Math.round(draftMap.iiqMult * 100)}%
                  </span>
                </div>
                <p className="text-xs text-slate-400 mb-3">
                  Biome: {draftMap.biome.replace('_', ' ')} · Pack Size {Math.round(draftMap.packSizeMult * 100)}% · Enemy HP {Math.round(draftMap.enemyHpMult * 100)}%
                </p>

                <div className="rounded-lg bg-[#0b111b] border border-slate-800 p-3 space-y-1.5">
                  {draftMap.affixes.map((aff, i) => (
                    <div key={i} className="text-xs text-slate-200 flex items-center gap-2">
                      <Shield className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span>{aff}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={onAlchMap}
                  disabled={draftMap.corrupted || forge.shards < 6}
                  className="py-2.5 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-bold text-xs cursor-pointer"
                >
                  Alch / Chaos Map (6 Shards)
                </button>
                <button
                  type="button"
                  onClick={onCorruptMap}
                  disabled={draftMap.corrupted || forge.vaalOrbs <= 0}
                  className="py-2.5 px-3 rounded-lg bg-red-600 hover:bg-red-500 disabled:bg-slate-800 disabled:text-slate-500 text-white font-bold text-xs cursor-pointer"
                >
                  {draftMap.corrupted ? 'Map Corrupted' : `Vaal Corrupt Map (${forge.vaalOrbs})`}
                </button>
              </div>
            </section>
          </div>
        )}

        {/* TAB 3: ROGUE-SLOT SHOP */}
        {activeTab === 'shop' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <section className="lg:col-span-7 bg-[#111827] border border-slate-700/80 rounded-xl p-4">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-3.5">
                <div>
                  <h3 className="font-display text-lg font-bold text-white">Rogue-Slot Shop</h3>
                  <p className="text-xs text-slate-400">
                    Match 3 identical weapons to auto-merge up to 3★ · Banishes left: {shop.banishes}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {shop.pendingCaches > 0 && (
                    <button
                      type="button"
                      onClick={onOpenCache}
                      disabled={rollState !== 'IDLE'}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <PackageOpen className="w-3.5 h-3.5" />
                      <span>Open Cache ({shop.pendingCaches})</span>
                    </button>
                  )}
                  <button
                    type="button"
                    data-reroll="true"
                    onClick={onReroll}
                    disabled={rollState !== 'IDLE'}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isSuspending ? 'animate-spin' : ''}`} />
                    <span>
                      {shop.freeRerolls > 0
                        ? `Free Reroll (${shop.freeRerolls})`
                        : `Reroll (${CONFIG.REROLL_COST}g)`}
                    </span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {shop.shopSlots.map((id, idx) => {
                  const def = id ? WEAPON_DEFS[id] : null;
                  return (
                    <div
                      key={idx}
                      className={`rounded-lg border p-3.5 flex flex-col justify-between min-h-[118px] transition-opacity ${
                        isSuspending
                          ? 'opacity-50 border-amber-500/40 bg-[#0c1320]'
                          : def
                          ? 'border-slate-700 bg-[#0b111b]'
                          : 'border-slate-800/80 bg-[#090d15]'
                      }`}
                    >
                      {def ? (
                        <>
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-white text-sm">{def.name}</span>
                              <span className="font-mono-num text-xs font-bold text-amber-400">{def.cost}g</span>
                            </div>
                            <div className="text-xs text-slate-400 mt-1">
                              {def.element} · {def.role}
                            </div>
                            <div className="font-mono-num text-[11px] text-slate-400 mt-1">
                              DMG {def.baseDmg} · CD {def.cd.toFixed(2)}s
                            </div>
                          </div>
                          <div className="flex items-center gap-2 mt-3">
                            <button
                              type="button"
                              onClick={() => onBuySlot(idx)}
                              disabled={rollState !== 'IDLE' || shop.gold < def.cost}
                              className="flex-1 py-1.5 px-3 rounded bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-bold text-xs transition-colors cursor-pointer"
                            >
                              Buy
                            </button>
                            {shop.banishes > 0 && (
                              <button
                                type="button"
                                onClick={() => onBanishSlot(idx)}
                                className="py-1.5 px-2.5 rounded bg-slate-800 hover:bg-red-900/70 text-slate-300 hover:text-red-200 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Ban className="w-3 h-3" />
                                <span>Banish</span>
                              </button>
                            )}
                          </div>
                        </>
                      ) : (
                        <div className="m-auto text-xs text-slate-500 font-medium">
                          {isSuspending ? 'Spinning reel...' : 'Slot Sold'}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="lg:col-span-5 bg-[#111827] border border-slate-700/80 rounded-xl p-4 flex flex-col gap-4">
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <h3 className="font-display text-base font-bold text-white">
                    Equipped Arsenal ({shop.weapons.length}/{CONFIG.MAX_SLOTS})
                  </h3>
                  <span className="text-xs text-slate-400">Relics: {shop.relics.length}</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {shop.weapons.map((w) => {
                    const def = WEAPON_DEFS[w.id];
                    const refund = Math.max(1, Math.floor(def.cost * Math.pow(2.5, w.tier - 1) * 0.6));
                    return (
                      <div
                        key={w.uid}
                        className="rounded-lg bg-[#0b111b] border border-slate-700/80 p-2.5 flex flex-col justify-between gap-2"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-bold text-white truncate">{def.name}</span>
                            <span className="font-mono-num text-xs font-bold text-amber-400">{w.tier}★</span>
                          </div>
                          <div className="text-[11px] text-slate-400">{def.element}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onSellWeapon(w.uid)}
                          disabled={shop.weapons.length <= 1}
                          className="w-full py-1 px-2 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 text-[11px] font-semibold cursor-pointer"
                        >
                          Sell (+{refund}g)
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div>
                <h4 className="font-display text-sm font-bold text-slate-200 mb-2">Bound Relics</h4>
                {shop.relics.length === 0 ? (
                  <p className="text-xs text-slate-500">Clear a map to draft House Relics.</p>
                ) : (
                  <div className="space-y-1.5">
                    {shop.relics.map((r) => (
                      <div key={r.id} className="text-xs text-slate-300 bg-[#0b111b] border border-slate-800 rounded px-2.5 py-1.5">
                        <span className="font-bold text-amber-300">{r.name}:</span> {r.desc}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </div>
        )}

        {/* TAB 4: VAAL LOOT FORGE */}
        {activeTab === 'forge' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <section className="lg:col-span-5 bg-[#111827] border border-slate-700/80 rounded-xl p-4">
              <div className="flex items-center justify-between gap-2 mb-3">
                <h3 className="font-display text-base font-bold text-white">
                  Altar Loot Beams ({forge.altarDrops.length})
                </h3>
                <button
                  type="button"
                  onClick={onCollectAllDrops}
                  disabled={forge.altarDrops.length === 0}
                  className="px-3 py-1.5 rounded bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-bold text-xs cursor-pointer"
                >
                  Collect All
                </button>
              </div>
              {forge.altarDrops.length === 0 ? (
                <div className="text-xs text-slate-400 py-4 text-center border border-dashed border-slate-800 rounded-lg">
                  No unclaimed loot beams. Roll higher Atlas IIQ &amp; defeat Overlords!
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {forge.altarDrops.map((d) => (
                    <div
                      key={d.uid}
                      className="px-2.5 py-1.5 rounded border text-xs font-medium bg-[#0b111b]"
                      style={{ borderColor: d.color, color: d.color }}
                    >
                      T{d.tier} {d.name}
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="lg:col-span-7 bg-[#111827] border border-slate-700/80 rounded-xl p-4 flex flex-col gap-3.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-lg font-bold text-white">Vaal Loot Forge</h3>
                  <p className="text-xs text-slate-400">
                    Click two matching Tiers to merge · Vaal Orb gambles +1 Tier or 2.5× value
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onBuyVaalOrb}
                  disabled={forge.shards < 12}
                  className="px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-red-300 text-xs font-bold whitespace-nowrap cursor-pointer"
                >
                  +1 Vaal (12 Shards)
                </button>
              </div>

              <div className="grid grid-cols-4 gap-2.5">
                {forge.mergeGrid.map((item, idx) => {
                  const isSel = forge.selectedSlot === idx;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => onClickMergeSlot(idx)}
                      className={`h-20 rounded-lg border p-2 flex flex-col items-center justify-center text-center transition-colors cursor-pointer ${
                        isSel
                          ? 'border-amber-400 bg-amber-950/30'
                          : item
                          ? 'border-slate-700 bg-[#0b111b] hover:border-slate-500'
                          : 'border-slate-800 bg-[#090d14]'
                      }`}
                    >
                      {item ? (
                        <>
                          <span className="font-mono-num text-xs font-bold" style={{ color: item.color }}>
                            T{item.tier}
                            {item.corrupted ? ' · Vaal' : ''}
                          </span>
                          <span className="text-[11px] text-slate-200 leading-tight mt-1 line-clamp-2">
                            {item.name}
                          </span>
                        </>
                      ) : (
                        <span className="text-[11px] text-slate-600">Empty</span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <button
                  type="button"
                  onClick={onAutoMerge}
                  className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Auto-Merge</span>
                </button>
                <button
                  type="button"
                  onClick={onVaalCorrupt}
                  disabled={!selectedItem || selectedItem.corrupted || forge.vaalOrbs <= 0}
                  className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-red-600 hover:bg-red-500 disabled:bg-slate-800 disabled:text-slate-500 text-white text-xs font-bold cursor-pointer"
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span>Vaal ({forge.vaalOrbs})</span>
                </button>
                <button
                  type="button"
                  onClick={onSellForgeSlot}
                  disabled={!selectedItem}
                  className="py-2 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-amber-300 text-xs font-bold cursor-pointer"
                >
                  {selectedItem ? `Sell (+${Math.max(1, Math.round(selectedItem.value / 10))}g)` : 'Cash In'}
                </button>
                <button
                  type="button"
                  onClick={onSalvageLowTiers}
                  className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Salvage T1–T2</span>
                </button>
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  );
};
