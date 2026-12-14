window.VB = window.VB || {};

(function (VB) {
  const { TIERS, AFFIXES } = VB.Config;

  VB.Forge = {
    spawnDropsToAltar(drops) {
      if (!drops || drops.length === 0) return;
      VB.Game.altarDrops.push(...drops);
      VB.UI.renderAltar();

      requestAnimationFrame(() => {
        const stage = document.getElementById('altar-stage');
        drops.forEach((d) => {
          VB.Audio.playLootBeam(d.tier);
          const targetNode = stage.querySelector(`[data-uid="${d.uid}"]`);
          if (targetNode) {
            const r = targetNode.getBoundingClientRect();
            VB.FX.spawnBeam(r.left + r.width / 2, r.top + r.height / 2, d.color, d.tier);
          }
        });
      });
      VB.State.save();
    },

    _collectSingleInternal(item) {
      const g = VB.Game;
      const emptySlot = g.mergeGrid.findIndex((s) => s === null);
      if (emptySlot === -1) {
        g.gold += item.value;
        g.shards += item.tier * 2;
        return false;
      }
      g.mergeGrid[emptySlot] = item;
      return true;
    },

    collectDrop(uid) {
      const g = VB.Game;
      const idx = g.altarDrops.findIndex((d) => d.uid === uid);
      if (idx === -1) return;

      const [item] = g.altarDrops.splice(idx, 1);
      const stored = this._collectSingleInternal(item);
      if (!stored) {
        VB.UI.setTicker(`Tray full! Auto-sold ${item.name} for ${item.value.toLocaleString()}g + ${item.tier * 2}\u{1F52E}`);
      }
      VB.Audio.playCoin(1);
      VB.UI.renderAll();
      VB.State.save();
    },

    collectAllDrops() {
      const g = VB.Game;
      if (g.altarDrops.length === 0) return;

      let storedCount = 0;
      let autoSoldGold = 0;
      let autoSoldShards = 0;

      while (g.altarDrops.length > 0) {
        const item = g.altarDrops.shift();
        if (this._collectSingleInternal(item)) {
          storedCount++;
        } else {
          autoSoldGold += item.value;
          autoSoldShards += item.tier * 2;
        }
      }

      VB.Audio.playCoin(3);
      if (autoSoldGold > 0) {
        VB.UI.setTicker(`Looted ${storedCount} to Forge; auto-sold overflow for +${autoSoldGold.toLocaleString()}g & +${autoSoldShards}\u{1F52E}.`);
      }
      VB.UI.renderAll();
      VB.State.save();
    },

    clickMergeSlot(slotIdx) {
      const g = VB.Game;
      if (g.isAutoMerging) return;

      const item = g.mergeGrid[slotIdx];
      if (g.selectedSlot === null) {
        if (!item) return;
        g.selectedSlot = slotIdx;
        VB.UI.renderMergeGrid();
        return;
      }

      if (g.selectedSlot === slotIdx) {
        g.selectedSlot = null;
        VB.UI.renderMergeGrid();
        return;
      }

      const prev = g.mergeGrid[g.selectedSlot];
      if (!item && prev) {
        g.mergeGrid[slotIdx] = prev;
        g.mergeGrid[g.selectedSlot] = null;
        g.selectedSlot = slotIdx;
        VB.Audio.playCoin(0);
        VB.UI.renderMergeGrid();
        VB.State.save();
        return;
      }

      if (prev && item && prev.tier === item.tier && prev.tier < 7) {
        this.performMerge(g.selectedSlot, slotIdx);
        g.selectedSlot = null;
      } else {
        g.selectedSlot = item ? slotIdx : null;
        VB.UI.renderMergeGrid();
      }
    },

    performMerge(idxA, idxB) {
      const g = VB.Game;
      const a = g.mergeGrid[idxA];
      const b = g.mergeGrid[idxB];
      if (!a || !b || a.tier !== b.tier || a.tier >= 7) return false;

      const nextTier = a.tier + 1;
      const base = TIERS[nextTier];
      const inheritedCorrupt = a.corrupted || b.corrupted;
      const val = Math.round(base.baseVal * VB.State.getFavorMult() * (inheritedCorrupt ? 2.2 : 1.0));

      g.mergeGrid[idxA] = null;
      g.mergeGrid[idxB] = {
        uid: g.uidCounter++,
        tier: nextTier,
        name: base.name + (nextTier >= 4 ? ' ' + VB.PRNG.pick(AFFIXES) : ''),
        icon: base.icon,
        color: base.color,
        value: val,
        corrupted: inheritedCorrupt
      };

      g.mergeCombo++;
      clearTimeout(g._comboTimer);
      g._comboTimer = setTimeout(() => { g.mergeCombo = 0; }, 2200);

      VB.Audio.playMerge(nextTier, g.mergeCombo);
      VB.Meta.addPassXp(nextTier * 8);

      VB.UI.renderAll();
      VB.State.save();

      const slotEl = document.getElementById(`slot-${idxB}`);
      if (slotEl) {
        const r = slotEl.getBoundingClientRect();
        VB.FX.spawnBeam(r.left + r.width / 2, r.top + r.height / 2, base.color, nextTier);
        VB.FX.spawnFloatText(r.left + r.width / 2, r.top, `MERGED T${nextTier}!`, base.color);
      }
      return true;
    },

    autoMergeAll() {
      VB.Audio.init();
      const g = VB.Game;
      if (g.isAutoMerging || g.fsm !== 'IDLE') return;

      g.isAutoMerging = true;
      g.selectedSlot = null;

      const step = () => {
        for (let t = 1; t < 7; t++) {
          const indices = [];
          g.mergeGrid.forEach((it, idx) => {
            if (it && it.tier === t) indices.push(idx);
          });
          if (indices.length >= 2) {
            this.performMerge(indices[0], indices[1]);
            setTimeout(step, 130);
            return;
          }
        }
        g.isAutoMerging = false;
        VB.UI.renderMergeGrid();
      };
      step();
    },

    vaalCorruptSelected() {
      const g = VB.Game;
      if (g.fsm !== 'IDLE' || g.isAutoMerging || g.selectedSlot === null) return;

      const slotIdx = g.selectedSlot;
      const item = g.mergeGrid[slotIdx];
      if (!item || item.corrupted) return;

      const slotEl = document.getElementById(`slot-${slotIdx}`);
      const rect = slotEl.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;

      const tx = VB.State.commitTransaction('VAAL_CORRUPT', (ctx) => {
        const r = VB.PRNG.next();

        if (r < 0.25 && !ctx.noBrick) {
          const shardRescue = item.tier * 5;
          g.shards += shardRescue;
          g.mergeGrid[slotIdx] = null;
          g.selectedSlot = null;
          return { result: 'BRICK', shardRescue, summary: `Vaal bricked ${item.name} (+${shardRescue} Shards)` };
        }

        let bonusShards = 0;
        if (r < 0.25 && ctx.noBrick) {
          bonusShards = item.tier * 4;
          g.shards += bonusShards;
        }

        if (r < 0.55) {
          item.corrupted = true;
          item.value = Math.round(item.value * 2.5);
          return { result: 'IMPLICIT', bonusShards, summary: `Vaal Implicit 2.5x on ${item.name}` };
        }

        if (item.tier < 7) {
          const nt = TIERS[item.tier + 1];
          item.tier = nt.tier;
          item.name = `${nt.name} (Vaal)`;
          item.icon = nt.icon;
          item.color = nt.color;
          item.value = Math.round(nt.baseVal * 1.4 * VB.State.getFavorMult());
          item.corrupted = true;
          return { result: 'UPGRADE', bonusShards, tier: item.tier, color: item.color, summary: `Vaal +1 Tier -> ${item.name}` };
        }

        item.corrupted = true;
        item.value = Math.round(item.value * 2);
        return { result: 'IMPLICIT_T7', bonusShards, summary: `Vaal Doubled Mirror ${item.name}` };
      });

      if (!tx) return;
      const o = tx.outcome;

      if (o.result === 'BRICK') {
        VB.Audio.playVaal(true);
        VB.FX.addShake(10);
        VB.FX.spawnFloatText(cx, cy, `BRICKED! +${o.shardRescue}\u{1F52E}`, '#ef4444');
        VB.UI.setTicker(`Vaal Orb bricked ${item.name} -> salvaged +${o.shardRescue} Shards.`);
      } else if (o.result === 'UPGRADE') {
        VB.Audio.playLootBeam(o.tier);
        VB.FX.spawnBeam(cx, cy, o.color, o.tier);
        VB.FX.spawnFloatText(cx, cy, 'CORRUPT +1 TIER!', o.color);
        VB.UI.setTicker(`VAAL ASCENSION! Upgraded to ${item.name}!`);
      } else {
        VB.Audio.playVaal(false);
        VB.FX.spawnBeam(cx, cy, '#ef4444', 5);
        const msg = o.bonusShards > 0 ? `VAAL 2.5x + ${o.bonusShards}\u{1F52E}!` : 'VAAL IMPLICIT 2.5x!';
        VB.FX.spawnFloatText(cx, cy, msg, '#fca5a5');
        VB.UI.setTicker(`VAAL HIT! ${item.name} gained Corrupted Implicit!`);
      }

      VB.State.setFSM('IDLE');
      VB.UI.renderAll();
      VB.State.save();
    },

    sellSelected() {
      const g = VB.Game;
      if (g.isAutoMerging || g.selectedSlot === null) return;
      const item = g.mergeGrid[g.selectedSlot];
      if (!item) return;

      g.gold += item.value;
      g.mergeGrid[g.selectedSlot] = null;
      g.selectedSlot = null;
      VB.Audio.playCoin(3);
      VB.UI.renderAll();
      VB.State.save();
    },

    salvageSelected() {
      const g = VB.Game;
      if (g.isAutoMerging || g.selectedSlot === null) return;
      const item = g.mergeGrid[g.selectedSlot];
      if (!item) return;

      const gain = item.tier * 6 + (item.corrupted ? 8 : 0);
      g.shards += gain;
      g.mergeGrid[g.selectedSlot] = null;
      g.selectedSlot = null;
      VB.Audio.playCoin(4);
      VB.UI.setTicker(`Salvaged ${item.name} into +${gain}\u{1F52E} Shards!`);
      VB.UI.renderAll();
      VB.State.save();
    },

    salvageLowTiers() {
      const g = VB.Game;
      if (g.isAutoMerging) return;

      let goldGain = 0;
      let shardGain = 0;
      g.mergeGrid.forEach((it, idx) => {
        if (it && it.tier <= 2) {
          shardGain += it.tier * 5;
          goldGain += Math.round(it.value * 0.4);
          g.mergeGrid[idx] = null;
        }
      });

      if (shardGain > 0) {
        g.shards += shardGain;
        g.gold += goldGain;
        g.selectedSlot = null;
        VB.Audio.playCoin(3);
        VB.UI.setTicker(`Salvaged T1-T2 items for +${goldGain.toLocaleString()}g & +${shardGain}\u{1F52E} Shards.`);
        VB.UI.renderAll();
        VB.State.save();
      } else {
        VB.UI.setTicker('No Tier 1\u20132 items in Forge to salvage.');
      }
    }
  };
})(window.VB);