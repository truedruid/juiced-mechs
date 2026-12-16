import React, { useState } from 'react';
import { AtlasMapNode } from '../game/atlas';
import { CONFIG, WEAPON_DEFS } from '../game/data';
import { CasinoArenaEngine } from '../game/engine';
import { MUTATION_POOL, SPELL_GEMS, TRAIT_POOL, compilePetCombatStats, getUnlockedUnions } from '../game/pets';
import { RollState } from '../game/shop';

export type HideoutTab = 'kennel' | 'atlas' | 'shop' | 'forge';

interface ShopForgeOverlayProps {
  engine: CasinoArenaEngine;
  draftMap: AtlasMapNode;
  rollState: RollState;
  ticker: string;
  canResumeArena: boolean;
  onResumeArena: () => void;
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
  canResumeArena,
  onResumeArena,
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
  const [activeTab, setActiveTab] = useState<HideoutTab>('shop');
  const [parentA, setParentA] = useState<number | null>(engine.kennel.pets[0]?.uid ?? null);
  const [parentB, setParentB] = useState<number | null>(engine.kennel.pets[1]?.uid ?? null);

  const { shop, forge, kennel } = engine;
  const isSuspending = rollState === 'SUSPENSE';
  const selectedItem = forge.selectedSlot !== null ? forge.mergeGrid[forge.selectedSlot] : null;
  const unlockedUnions = getUnlockedUnions(kennel);

  const btn = 'px-2 py-1 border border-slate-700 bg-slate-900 hover:border-slate-400 disabled:opacity-40 text-slate-200 cursor-pointer';

  return (
    <div className="fixed inset-0 z-20 bg-[#080c12]/95 overflow-y-auto p-3 font-mono-num text-xs">
      <div className="max-w-5xl mx-auto flex flex-col gap-3">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border border-slate-800 bg-[#0b0f17] px-3 py-2">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-bold text-white">
              {engine.heistMode ? `ZOID HANGAR (T${engine.highestTier}/10)` : `HIDEOUT (T${engine.highestTier}/10)`}
            </span>
            <span className="text-amber-300">G:{shop.gold}</span>
            <span className="text-sky-300">S:{forge.shards}</span>
            <span className="text-red-300">V:{forge.vaalOrbs}</span>
            <span className="text-emerald-300">Eggs:{kennel.eggs.length}</span>
            <span className="text-slate-400 truncate max-w-md">{ticker}</span>
          </div>
          <div className="flex items-center gap-1.5">
            {canResumeArena && (
              <button type="button" onClick={onResumeArena} className={btn}>
                {engine.heistMode ? 'Resume Track' : 'Resume Arena'}
              </button>
            )}
            <button
              type="button"
              data-next-wave="true"
              onClick={onNextWave}
              className="px-3 py-1 border border-emerald-500 bg-emerald-950/70 text-emerald-300 font-bold cursor-pointer"
            >
              Launch T{draftMap.tier} ({draftMap.name}) -&gt;
            </button>
          </div>
        </div>

        {/* Relic / AcceleCharger Draft */}
        {shop.offeredRelics.length > 0 && (
          <div className="border border-amber-500/40 bg-[#0b0f17] p-2.5">
            <div className="text-amber-300 font-bold mb-1.5">
              {engine.heistMode ? 'PICK 1 ACCELECHARGER' : 'PICK 1 RELIC'}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
              {shop.offeredRelics.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => onSelectRelic(r.id)}
                  className="text-left p-2 border border-slate-700 hover:border-amber-400 bg-slate-900/70 cursor-pointer"
                >
                  <div className="font-bold text-white">{r.name}</div>
                  <div className="text-[11px] text-slate-400">{r.desc}</div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Tabs */}
        <div className="flex flex-wrap gap-1 border-b border-slate-800 pb-2">
          {[
            { id: 'shop' as HideoutTab, label: `${engine.heistMode ? 'Arsenal' : 'Shop'} (${shop.weapons.length}/6)` },
            { id: 'kennel' as HideoutTab, label: `${engine.heistMode ? 'Zoid Cores' : 'Pets'} (${kennel.pets.length})` },
            { id: 'atlas' as HideoutTab, label: `${engine.heistMode ? 'Realm Bench' : 'Atlas'} (T${draftMap.tier})` },
            { id: 'forge' as HideoutTab, label: `${engine.heistMode ? 'Part Forge' : 'Forge'} (${forge.altarDrops.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-1 border cursor-pointer ${
                activeTab === tab.id
                  ? 'border-emerald-400 bg-emerald-950/60 text-emerald-300 font-bold'
                  : 'border-slate-800 bg-[#0b0f17] text-slate-400'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* SHOP TAB */}
        {activeTab === 'shop' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
            <div className="lg:col-span-7 border border-slate-800 bg-[#0b0f17] p-3 flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-slate-300 font-bold">SLOTS (Banish: {shop.banishes})</span>
                <div className="flex gap-1.5">
                  {shop.pendingCaches > 0 && (
                    <button type="button" onClick={onOpenCache} disabled={rollState !== 'IDLE'} className={btn}>
                      Cache ({shop.pendingCaches})
                    </button>
                  )}
                  <button
                    type="button"
                    data-reroll="true"
                    onClick={onReroll}
                    disabled={rollState !== 'IDLE'}
                    className="px-2.5 py-1 border border-amber-500 bg-amber-950/60 text-amber-300 font-bold cursor-pointer"
                  >
                    {shop.freeRerolls > 0 ? `Reroll Free (${shop.freeRerolls})` : `Reroll (${CONFIG.REROLL_COST}g)`}
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {shop.shopSlots.map((id, idx) => {
                  const def = id ? WEAPON_DEFS[id] : null;
                  return (
                    <div key={idx} className="border border-slate-800 p-2 flex flex-col justify-between gap-2 min-h-[84px]">
                      {def ? (
                        <>
                          <div>
                            <div className="flex justify-between">
                              <span className="font-bold text-white">{def.name}</span>
                              <span className="text-amber-300">{def.cost}g</span>
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {def.element} · DMG {def.baseDmg} · CD {def.cd.toFixed(2)}s
                            </div>
                          </div>
                          <div className="flex gap-1">
                            <button
                              type="button"
                              onClick={() => onBuySlot(idx)}
                              disabled={rollState !== 'IDLE' || shop.gold < def.cost}
                              className="flex-1 py-1 border border-emerald-500/70 text-emerald-300 disabled:opacity-40 cursor-pointer"
                            >
                              Buy
                            </button>
                            {shop.banishes > 0 && (
                              <button type="button" onClick={() => onBanishSlot(idx)} className={btn}>
                                Banish
                              </button>
                            )}
                          </div>
                        </>
                      ) : (
                        <div className="m-auto text-slate-600">{isSuspending ? '...' : 'Empty'}</div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-5 border border-slate-800 bg-[#0b0f17] p-3 flex flex-col gap-2">
              <div className="text-slate-300 font-bold">EQUIPPED ({shop.weapons.length}/{CONFIG.MAX_SLOTS})</div>
              <div className="grid grid-cols-2 gap-1.5">
                {shop.weapons.map((w) => {
                  const def = WEAPON_DEFS[w.id];
                  const refund = Math.max(1, Math.floor(def.cost * Math.pow(2.5, w.tier - 1) * 0.6));
                  return (
                    <div key={w.uid} className="border border-slate-800 p-2 flex flex-col gap-1">
                      <div className="flex justify-between">
                        <span className="text-white truncate">{def.name}</span>
                        <span className="text-amber-300">{w.tier}*</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onSellWeapon(w.uid)}
                        disabled={shop.weapons.length <= 1}
                        className={btn}
                      >
                        Sell +{refund}g
                      </button>
                    </div>
                  );
                })}
              </div>
              {shop.relics.length > 0 && (
                <div className="mt-1 space-y-1">
                  <div className="text-slate-400">RELICS</div>
                  {shop.relics.map((r) => (
                    <div key={r.id} className="text-[11px] text-slate-300 border border-slate-800 px-2 py-1">
                      <span className="text-amber-300">{r.name}:</span> {r.desc}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* KENNEL TAB */}
        {activeTab === 'kennel' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
            <div className="lg:col-span-7 border border-slate-800 bg-[#0b0f17] p-3 flex flex-col gap-2">
              <div className="flex justify-between text-slate-300 font-bold">
                <span>{engine.heistMode ? 'ZOID CORES (1 Mount + 3 Packmates)' : 'PETS (1 Mount + 3 Allies)'}</span>
                <span>Unions: {unlockedUnions.length}</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {kennel.pets.map((pet) => {
                  const isMount = kennel.mountUid === pet.uid;
                  const isAlly = kennel.allyUids.includes(pet.uid);
                  const stats = compilePetCombatStats(pet);
                  const gem = SPELL_GEMS[pet.spellId];
                  return (
                    <div key={pet.uid} className="border border-slate-800 p-2 flex flex-col justify-between gap-1.5">
                      <div>
                        <div className="flex justify-between">
                          <span style={{ color: pet.color }} className="font-bold">{pet.name}</span>
                          <span className="text-slate-400">G{pet.generation} {pet.element}</span>
                        </div>
                        <div className="text-[11px] text-slate-400">
                          ATK {stats.atk} · {gem.name}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {pet.traits.map((id) => TRAIT_POOL[id]?.name || id).join(', ')}
                          {pet.mutations.length > 0 ? ` | ${pet.mutations.map((id) => MUTATION_POOL[id]?.name || id).join(', ')}` : ''}
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        <button type="button" onClick={() => onSetMount(pet.uid)} className={btn}>
                          {isMount ? 'Mounted' : 'Mount'}
                        </button>
                        <button type="button" onClick={() => onToggleAlly(pet.uid)} disabled={isMount} className={btn}>
                          {isAlly ? 'Ally*' : 'Ally'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onVaalMutatePet(pet.uid)}
                          disabled={pet.corrupted || forge.vaalOrbs <= 0}
                          className={btn}
                        >
                          {pet.corrupted ? 'Corrupt' : 'Vaal'}
                        </button>
                        {kennel.pets.length > 2 && !isMount && (
                          <button type="button" onClick={() => onReleasePet(pet.uid)} className={btn}>
                            +4S
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-5 flex flex-col gap-3">
              <div className="border border-slate-800 bg-[#0b0f17] p-3 flex flex-col gap-2">
                <div className="text-slate-300 font-bold">BREED (4g)</div>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={parentA ?? ''}
                    onChange={(e) => setParentA(Number(e.target.value))}
                    className="bg-slate-900 border border-slate-700 px-2 py-1 text-white"
                  >
                    {kennel.pets.map((p) => (
                      <option key={p.uid} value={p.uid}>{p.name} (G{p.generation})</option>
                    ))}
                  </select>
                  <select
                    value={parentB ?? ''}
                    onChange={(e) => setParentB(Number(e.target.value))}
                    className="bg-slate-900 border border-slate-700 px-2 py-1 text-white"
                  >
                    {kennel.pets.map((p) => (
                      <option key={p.uid} value={p.uid}>{p.name} (G{p.generation})</option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  onClick={() => parentA && parentB && onBreedPets(parentA, parentB)}
                  disabled={!parentA || !parentB || parentA === parentB || shop.gold < 4}
                  className={btn}
                >
                  Breed Egg (4g)
                </button>
              </div>

              <div className="border border-slate-800 bg-[#0b0f17] p-3 flex flex-col gap-2">
                <div className="text-slate-300 font-bold">EGGS ({kennel.eggs.length})</div>
                {kennel.eggs.map((egg) => (
                  <div key={egg.uid} className="flex items-center justify-between border border-slate-800 p-1.5">
                    <span style={{ color: egg.color }}>{egg.name} (G{egg.generation})</span>
                    <button type="button" onClick={() => onHatchEgg(egg.uid)} className={btn}>
                      Hatch
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ATLAS TAB */}
        {activeTab === 'atlas' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
            <div className="lg:col-span-6 border border-slate-800 bg-[#0b0f17] p-3">
              <div className="text-slate-300 font-bold mb-2">TIERS</div>
              <div className="grid grid-cols-5 gap-1.5">
                {Array.from({ length: 10 }, (_, idx) => idx + 1).map((t) => {
                  const unlocked = t <= engine.highestTier;
                  const selected = draftMap.tier === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      disabled={!unlocked}
                      onClick={() => onSelectTier(t)}
                      className={`py-2 border cursor-pointer disabled:opacity-30 ${
                        selected ? 'border-amber-400 text-amber-300' : 'border-slate-700 text-slate-300'
                      }`}
                    >
                      T{t}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-6 border border-slate-800 bg-[#0b0f17] p-3 flex flex-col justify-between gap-2">
              <div>
                <div className="flex justify-between font-bold">
                  <span className={draftMap.corrupted ? 'text-red-400' : 'text-white'}>{draftMap.name}</span>
                  <span className="text-emerald-400">IIQ {Math.round(draftMap.iiqMult * 100)}%</span>
                </div>
                <div className="text-[11px] text-slate-400 mb-2">
                  {draftMap.biome} · Pack {Math.round(draftMap.packSizeMult * 100)}% · HP {Math.round(draftMap.enemyHpMult * 100)}% · Portal {draftMap.portalTimer}s · Breakers x{draftMap.roadblockFreq}
                </div>
                <div className="space-y-1 text-[11px] text-slate-300">
                  {draftMap.affixes.map((aff, i) => (
                    <div key={i}>· {aff}</div>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={onAlchMap} disabled={draftMap.corrupted || forge.shards < 6} className={btn}>
                  Alch (6S)
                </button>
                <button type="button" onClick={onCorruptMap} disabled={draftMap.corrupted || forge.vaalOrbs <= 0} className={btn}>
                  {draftMap.corrupted ? 'Corrupted' : `Vaal (${forge.vaalOrbs})`}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* FORGE TAB */}
        {activeTab === 'forge' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
            <div className="lg:col-span-5 border border-slate-800 bg-[#0b0f17] p-3 flex flex-col gap-2">
              <div className="flex justify-between items-center">
                <span className="text-slate-300 font-bold">DROPS ({forge.altarDrops.length})</span>
                <button type="button" onClick={onCollectAllDrops} disabled={forge.altarDrops.length === 0} className={btn}>
                  Collect All
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {forge.altarDrops.map((d) => (
                  <span key={d.uid} className="px-2 py-1 border text-[11px]" style={{ borderColor: d.color, color: d.color }}>
                    T{d.tier} {d.name}
                  </span>
                ))}
              </div>
            </div>

            <div className="lg:col-span-7 border border-slate-800 bg-[#0b0f17] p-3 flex flex-col gap-2">
              <div className="flex justify-between items-center">
                <span className="text-slate-300 font-bold">FORGE GRID</span>
                <button type="button" onClick={onBuyVaalOrb} disabled={forge.shards < 12} className={btn}>
                  +1 Vaal (12S)
                </button>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {forge.mergeGrid.map((item, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => onClickMergeSlot(idx)}
                    className={`h-14 border p-1 text-center cursor-pointer ${
                      forge.selectedSlot === idx ? 'border-amber-400 bg-amber-950/30' : 'border-slate-800 bg-slate-900/50'
                    }`}
                  >
                    {item ? (
                      <div style={{ color: item.color }} className="text-[11px] truncate">
                        T{item.tier} {item.name}
                      </div>
                    ) : (
                      <span className="text-[10px] text-slate-600">Empty</span>
                    )}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                <button type="button" onClick={onAutoMerge} className={btn}>Auto-Merge</button>
                <button
                  type="button"
                  onClick={onVaalCorrupt}
                  disabled={!selectedItem || selectedItem.corrupted || forge.vaalOrbs <= 0}
                  className={btn}
                >
                  Vaal ({forge.vaalOrbs})
                </button>
                <button type="button" onClick={onSellForgeSlot} disabled={!selectedItem} className={btn}>
                  {selectedItem ? `Sell +${Math.max(1, Math.round(selectedItem.value / 10))}g` : 'Sell'}
                </button>
                <button type="button" onClick={onSalvageLowTiers} className={btn}>Salvage T1-2</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
