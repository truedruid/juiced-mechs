import { CasinoArenaEngine, Enemy, Projectile } from './engine';
import { getActiveSquadPets } from './pets';

export function renderArenaFrame(
  ctx: CanvasRenderingContext2D,
  engine: CasinoArenaEngine,
  aimWorld: { x: number; y: number } | null,
  isTitleDemo = false
): void {
  const { width, height } = engine;
  const camX = isTitleDemo ? 0 : engine.player.x - width / 2;
  const camY = isTitleDemo ? 0 : engine.player.y - height / 2;

  ctx.save();

  if (engine.shakeTrauma > 0.01) {
    const mag = engine.shakeTrauma * engine.shakeTrauma * 14;
    const ox = (Math.random() - 0.5) * 2 * mag;
    const oy = (Math.random() - 0.5) * 2 * mag;
    ctx.translate(ox, oy);
  }

  // 1. Biome-tinted Infinite Floor + Scrolling World Grid
  ctx.fillStyle =
    engine.currentMap.biome === 'ASHEN_CALDERA'
      ? '#140e12'
      : engine.currentMap.biome === 'VERDANT_FEN'
      ? '#0a1416'
      : '#0c131d';
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle =
    engine.currentMap.corrupted
      ? 'rgba(239, 68, 68, 0.09)'
      : engine.currentMap.biome === 'ASHEN_CALDERA'
      ? 'rgba(249, 115, 22, 0.07)'
      : 'rgba(16, 185, 129, 0.07)';
  ctx.lineWidth = 1;
  const step = 44;
  const startX = -((camX % step) + step) % step;
  const startY = -((camY % step) + step) % step;
  ctx.beginPath();
  for (let x = startX; x <= width; x += step) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
  }
  for (let y = startY; y <= height; y += step) {
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
  }
  ctx.stroke();

  // Enter centered world space
  ctx.save();
  ctx.translate(-camX, -camY);

  // Subtle origin hub landmark ring (world origin starting zone)
  ctx.strokeStyle = engine.currentMap.corrupted ? 'rgba(239, 68, 68, 0.22)' : 'rgba(245, 158, 11, 0.16)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(width / 2, height / 2, 115, 0, Math.PI * 2);
  ctx.stroke();

  // 2. Sparse Infinite Elemental Floor Grid (single cull pass, batched by material)
  const fg = engine.floor;
  const cs = fg.cellSize;
  const pulse = 0.5 + 0.5 * Math.sin(engine.elapsed * 9);
  const minGx = Math.floor((camX - cs) / cs);
  const maxGx = Math.ceil((camX + width + cs) / cs);
  const minGy = Math.floor((camY - cs) / cs);
  const maxGy = Math.ceil((camY + height + cs) / cs);

  const scorchCells: Array<{ x: number; y: number }> = [];
  const waterCells: Array<{ x: number; y: number }> = [];
  const shockCells: Array<{ x: number; y: number }> = [];
  const oilCells: Array<{ x: number; y: number }> = [];
  const burnCells: Array<{ x: number; y: number }> = [];

  for (const cell of fg.cells.values()) {
    if (cell.gx < minGx || cell.gx > maxGx || cell.gy < minGy || cell.gy > maxGy) continue;
    const wx = cell.gx * cs;
    const wy = cell.gy * cs;
    if (cell.material === 'none') {
      if (cell.scorch > 0.08) scorchCells.push({ x: wx, y: wy });
    } else if (cell.material === 'water') {
      if (cell.shockTimer > 0) shockCells.push({ x: wx, y: wy });
      else waterCells.push({ x: wx, y: wy });
    } else if (cell.material === 'oil') {
      oilCells.push({ x: wx, y: wy });
    } else if (cell.material === 'burning_oil') {
      burnCells.push({ x: wx, y: wy });
    }
  }

  if (scorchCells.length > 0) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
    for (const c of scorchCells) ctx.fillRect(c.x, c.y, cs, cs);
  }
  if (waterCells.length > 0) {
    ctx.fillStyle = 'rgba(14, 165, 233, 0.45)';
    for (const c of waterCells) ctx.fillRect(c.x, c.y, cs + 0.5, cs + 0.5);
  }
  if (shockCells.length > 0) {
    ctx.fillStyle = pulse > 0.5 ? 'rgba(56, 189, 248, 0.78)' : 'rgba(250, 204, 21, 0.72)';
    for (const c of shockCells) ctx.fillRect(c.x, c.y, cs + 0.5, cs + 0.5);
  }
  if (oilCells.length > 0) {
    ctx.fillStyle = 'rgba(88, 28, 135, 0.72)';
    for (const c of oilCells) ctx.fillRect(c.x, c.y, cs + 0.5, cs + 0.5);
  }
  if (burnCells.length > 0) {
    ctx.fillStyle = Math.floor(engine.elapsed * 12) % 2 === 0 ? 'rgba(249, 115, 22, 0.85)' : 'rgba(250, 204, 21, 0.85)';
    for (const c of burnCells) ctx.fillRect(c.x, c.y, cs + 0.5, cs + 0.5);
  }

  // 2b. Shrines
  for (const sh of engine.shrines) {
    ctx.save();
    ctx.strokeStyle = sh.color;
    ctx.lineWidth = 2.5;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.arc(sh.x, sh.y, sh.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    if (sh.progress > 0) {
      ctx.fillStyle = sh.color + '33';
      ctx.beginPath();
      ctx.arc(sh.x, sh.y, sh.radius * Math.min(1, sh.progress / 2.0), 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = sh.color;
    ctx.beginPath();
    ctx.moveTo(sh.x, sh.y - 10);
    ctx.lineTo(sh.x + 8, sh.y);
    ctx.lineTo(sh.x, sh.y + 10);
    ctx.lineTo(sh.x - 8, sh.y);
    ctx.closePath();
    ctx.fill();

    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(sh.name, sh.x, sh.y - sh.radius - 6);
    ctx.restore();
  }

  // 2c. Extraction Portal
  if (engine.portalPos && !isTitleDemo) {
    const pt = engine.portalPos;
    ctx.save();
    ctx.translate(pt.x, pt.y);
    ctx.rotate(engine.elapsed * 2.4);
    ctx.strokeStyle = '#10b981';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, Math.PI * 1.6);
    ctx.stroke();
    ctx.rotate(-engine.elapsed * 4.5);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, 17, 0, Math.PI * 1.4);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.font = '700 12px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#34d399';
    ctx.fillText('EXTRACT PORTAL', pt.x, pt.y - 34);
    ctx.restore();
  }

  // 3. Pickups & Vertical PoE Loot Beams
  for (const pk of engine.pickups) {
    if (pk.kind === 'LOOT_BEAM') {
      const tier = pk.tier || 1;
      const beamW = 8 + tier * 4;
      const beamH = 65 + tier * 28;
      const grad = ctx.createLinearGradient(pk.x, pk.y - beamH, pk.x, pk.y + 8);
      grad.addColorStop(0, 'rgba(255,255,255,0)');
      grad.addColorStop(0.65, pk.color + '88');
      grad.addColorStop(1, pk.color);
      ctx.fillStyle = grad;
      ctx.fillRect(pk.x - beamW / 2, pk.y - beamH, beamW, beamH);

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(pk.x, pk.y - 8);
      ctx.lineTo(pk.x + 6, pk.y);
      ctx.lineTo(pk.x, pk.y + 8);
      ctx.lineTo(pk.x - 6, pk.y);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = pk.color;
      ctx.lineWidth = 2;
      ctx.stroke();
    } else if (pk.kind === 'EGG') {
      ctx.fillStyle = '#0ea5e9';
      ctx.beginPath();
      ctx.ellipse(pk.x, pk.y, 6, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 1.8;
      ctx.stroke();
    } else if (pk.kind === 'CHIP') {
      ctx.fillStyle = '#10b981';
      ctx.beginPath();
      ctx.arc(pk.x, pk.y, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ecfdf5';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    } else if (pk.kind === 'GOLD') {
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.arc(pk.x, pk.y, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fef3c7';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  // 4. Shock Rings
  for (const sr of engine.shockRings) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, sr.life / sr.maxLife);
    ctx.strokeStyle = sr.color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(sr.x, sr.y, sr.r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // 5. Enemies & Telegraphs
  for (const e of engine.enemies) {
    drawEnemy(ctx, e, engine.elapsed);
  }

  // 6. Player + Mount + Battle Pets
  if (!isTitleDemo) {
    drawPlayerAndPets(ctx, engine, aimWorld);
  }

  // 7. Projectiles
  for (const pr of engine.projectiles) {
    drawProjectile(ctx, pr);
  }

  // 8. Lightning Arcs
  for (const arc of engine.lightningArcs) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, arc.life / arc.maxLife);
    ctx.strokeStyle = arc.color || '#fde047';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    for (const s of arc.segments) {
      const mx = (s.x1 + s.x2) / 2 + (Math.random() - 0.5) * 14;
      const my = (s.y1 + s.y2) / 2 + (Math.random() - 0.5) * 14;
      ctx.moveTo(s.x1, s.y1);
      ctx.lineTo(mx, my);
      ctx.lineTo(s.x2, s.y2);
    }
    ctx.stroke();
    ctx.restore();
  }

  // 9. Pooled Particles
  for (let i = 0; i < engine.particles.length; i++) {
    const pt = engine.particles[i];
    if (!pt.active) continue;
    ctx.save();
    ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
    ctx.fillStyle = pt.color;
    ctx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
    ctx.restore();
  }

  // 10. Floating Numbers & Reaction Labels
  ctx.textAlign = 'center';
  ctx.font = '700 13px "JetBrains Mono", monospace';
  for (const ft of engine.floatingTexts) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, (ft.life / ft.maxLife) * 1.4);
    ctx.fillStyle = '#020617';
    ctx.fillText(ft.text, ft.x + 1.5, ft.y + 1.5);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, ft.x, ft.y);
    ctx.restore();
  }

  // Exit centered world space
  ctx.restore();

  if (isTitleDemo) {
    const cx = width * 0.68;
    const cy = height * 0.5;
    for (let k = 0; k < 5; k++) {
      const a = engine.elapsed * (0.7 + k * 0.15) + (k * Math.PI * 2) / 5;
      const rx = cx + Math.cos(a) * (75 + k * 24);
      const ry = cy + Math.sin(a * 1.2) * (55 + k * 18);
      ctx.fillStyle = k % 2 === 0 ? '#f59e0b' : '#38bdf8';
      ctx.beginPath();
      ctx.arc(rx, ry, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    const scrim = ctx.createLinearGradient(0, 0, width * 0.6, 0);
    scrim.addColorStop(0, 'rgba(11, 15, 23, 0.97)');
    scrim.addColorStop(0.75, 'rgba(11, 15, 23, 0.82)');
    scrim.addColorStop(1, 'rgba(11, 15, 23, 0)');
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, width * 0.6, height);
  } else {
    // Off-screen compass indicators for Overlord Boss & Extraction Portal on the infinite map
    const activeBoss = engine.enemies.find((e) => e.archetype === 'boss' && !e.dying);
    if (activeBoss) {
      drawOffscreenMarker(ctx, width, height, camX, camY, activeBoss.x, activeBoss.y, '#ef4444', 'OVERLORD');
    }
    if (engine.portalPos) {
      drawOffscreenMarker(ctx, width, height, camX, camY, engine.portalPos.x, engine.portalPos.y, '#10b981', 'PORTAL');
    }
  }

  // 11. Screen Flash
  if (engine.flashAlpha > 0.01) {
    ctx.save();
    ctx.globalAlpha = engine.flashAlpha;
    ctx.fillStyle = engine.flashColor;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  ctx.restore();
}

function drawOffscreenMarker(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  camX: number,
  camY: number,
  wx: number,
  wy: number,
  color: string,
  label: string
): void {
  const sx = wx - camX;
  const sy = wy - camY;
  if (sx >= 24 && sx <= width - 24 && sy >= 24 && sy <= height - 24) return;
  const dx = sx - width / 2;
  const dy = sy - height / 2;
  const ang = Math.atan2(dy, dx);
  const pad = 28;
  const scaleX = Math.abs(Math.cos(ang)) > 0.001 ? (width / 2 - pad) / Math.abs(Math.cos(ang)) : 99999;
  const scaleY = Math.abs(Math.sin(ang)) > 0.001 ? (height / 2 - pad) / Math.abs(Math.sin(ang)) : 99999;
  const t = Math.min(scaleX, scaleY);
  const ix = width / 2 + Math.cos(ang) * t;
  const iy = height / 2 + Math.sin(ang) * t;

  ctx.save();
  ctx.translate(ix, iy);
  ctx.save();
  ctx.rotate(ang);
  ctx.fillStyle = color;
  ctx.strokeStyle = '#020617';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(10, 0);
  ctx.lineTo(-7, -6);
  ctx.lineTo(-4, 0);
  ctx.lineTo(-7, 6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  ctx.font = '700 10px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = color;
  ctx.fillText(label, 0, iy < height / 2 ? 18 : -12);
  ctx.restore();
}

function drawPlayerAndPets(
  ctx: CanvasRenderingContext2D,
  engine: CasinoArenaEngine,
  aimWorld: { x: number; y: number } | null
): void {
  const p = engine.player;
  const { mount, allies } = getActiveSquadPets(engine.kennel);

  // Aim reticle line
  if (aimWorld) {
    ctx.save();
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.22)';
    ctx.setLineDash([4, 6]);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(aimWorld.x, aimWorld.y);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.strokeStyle =
      engine.activeArm === 'warp_spear'
        ? '#ef4444'
        : engine.activeArm === 'aegis_shield'
        ? '#38bdf8'
        : engine.activeElemTool === 'water'
        ? '#38bdf8'
        : engine.activeElemTool === 'oil'
        ? '#a855f7'
        : engine.activeElemTool === 'fire'
        ? '#f97316'
        : '#facc15';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(aimWorld.x, aimWorld.y, 11, 0, Math.PI * 2);
    ctx.stroke();

    if (engine.activeArm === 'warp_spear' && p.chargeTime > 0) {
      const ratio = Math.min(1, p.chargeTime / Math.max(0.01, p.chargeMax));
      const ang = Math.atan2(aimWorld.y - p.y, aimWorld.x - p.x);
      const maxDist = Math.max(130, Math.min(340, Math.hypot(aimWorld.x - p.x, aimWorld.y - p.y)));
      const destX = p.x + Math.cos(ang) * maxDist;
      const destY = p.y + Math.sin(ang) * maxDist;
      const startDist = 18;
      const tipDist = startDist + (maxDist - startDist) * ratio;
      const tipX = p.x + Math.cos(ang) * tipDist;
      const tipY = p.y + Math.sin(ang) * tipDist;
      const startX = p.x + Math.cos(ang) * startDist;
      const startY = p.y + Math.sin(ang) * startDist;

      // Faint preview of full max-charge warp distance
      ctx.strokeStyle = ratio >= 1 ? 'rgba(239, 68, 68, 0.85)' : 'rgba(239, 68, 68, 0.32)';
      ctx.setLineDash([5, 5]);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(tipX, tipY);
      ctx.lineTo(destX, destY);
      ctx.stroke();
      ctx.setLineDash([]);

      // Red loaded arrow shaft growing from player toward teleport destination
      ctx.strokeStyle = ratio >= 1 ? '#ef4444' : '#dc2626';
      ctx.lineWidth = ratio >= 1 ? 6 : 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.lineTo(tipX - Math.cos(ang) * 10, tipY - Math.sin(ang) * 10);
      ctx.stroke();

      if (ratio >= 1) {
        ctx.strokeStyle = '#fecaca';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(startX, startY);
        ctx.lineTo(tipX - Math.cos(ang) * 10, tipY - Math.sin(ang) * 10);
        ctx.stroke();
      }

      // Red arrowhead at current charge tip (at ratio >= 1, tip === teleport destination)
      ctx.save();
      ctx.translate(tipX, tipY);
      ctx.rotate(ang);
      ctx.fillStyle = ratio >= 1 ? '#ef4444' : '#f87171';
      ctx.strokeStyle = ratio >= 1 ? '#fde047' : '#7f1d1d';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-16, -8);
      ctx.lineTo(-11, 0);
      ctx.lineTo(-16, 8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Teleport destination reticle (subtle while charging, locked-in when maxed)
      const pulseR = 14 + (ratio >= 1 ? Math.sin(engine.elapsed * 16) * 2.5 : 0);
      ctx.strokeStyle = ratio >= 1 ? '#fde047' : 'rgba(239, 68, 68, 0.45)';
      ctx.lineWidth = ratio >= 1 ? 2.5 : 1.5;
      ctx.beginPath();
      ctx.arc(destX, destY, pulseR, 0, Math.PI * 2);
      ctx.stroke();
      if (ratio >= 1) {
        ctx.font = '700 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#fecaca';
        ctx.fillText('WARP DEST', destX, destY - 20);
      }
    }
    ctx.restore();
  }

  // Orbiting Battle Pets
  for (const pet of allies) {
    const pos = engine.allyPositions.get(pet.uid);
    if (!pos) continue;
    ctx.save();
    ctx.translate(pos.x, pos.y + Math.sin(engine.elapsed * 5 + pet.uid) * 2.5);
    if (pet.mutations.length > 0) {
      ctx.strokeStyle = pet.corrupted ? '#e879f9' : '#38bdf8';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(0, 0, 12, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = pet.color;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    if (pet.shape === 'WYRM' || pet.shape === 'IMP') {
      ctx.moveTo(0, -9);
      ctx.lineTo(9, 7);
      ctx.lineTo(-9, 7);
      ctx.closePath();
    } else if (pet.shape === 'GOLEM') {
      ctx.rect(-8, -8, 16, 16);
    } else {
      ctx.arc(0, 0, 8, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  const bob = Math.sin(p.walkDist * 0.14) * 2.2;
  ctx.translate(p.x, p.y + bob);
  ctx.scale(p.squashX, p.squashY);

  if (p.invulnTimer > 0 && Math.floor(engine.elapsed * 20) % 2 === 0) {
    ctx.globalAlpha = 0.55;
  }

  // Mount Trample Aura Ring
  if (mount) {
    ctx.strokeStyle = mount.color + '99';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, p.radius + 7, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.ellipse(0, 14, 13, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#10b981';
  ctx.strokeStyle = mount ? mount.color : '#fde047';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(p.facing > 0 ? 2 : -11, -5, 9, 5);
  ctx.fillStyle = '#fde047';
  ctx.fillRect(p.facing > 0 ? 5 : -8, -4, 4, 3);

  if (p.chargeTime > 0) {
    const chargeRatio = Math.min(1, p.chargeTime / Math.max(0.01, p.chargeMax));
    ctx.strokeStyle =
      engine.activeArm === 'warp_spear'
        ? chargeRatio >= 1
          ? '#fde047'
          : '#ef4444'
        : chargeRatio >= 1
        ? '#fde047'
        : '#e879f9';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(0, 0, p.radius + 11, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * chargeRatio);
    ctx.stroke();
  }

  ctx.restore();
}

function drawEnemy(ctx: CanvasRenderingContext2D, e: Enemy, elapsed: number): void {
  if (!e.dying && e.aiState === 'windup') {
    ctx.save();
    if (e.archetype === 'charger') {
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.72)';
      ctx.fillStyle = 'rgba(239, 68, 68, 0.14)';
      ctx.lineWidth = 2;
      const len = 175;
      const ang = Math.atan2(e.chargeDirY, e.chargeDirX);
      ctx.translate(e.x, e.y);
      ctx.rotate(ang);
      ctx.fillRect(0, -e.radius, len, e.radius * 2);
      ctx.strokeRect(0, -e.radius, len, e.radius * 2);
    } else if (e.archetype === 'kiter') {
      ctx.strokeStyle = 'rgba(244, 63, 94, 0.65)';
      ctx.setLineDash([5, 5]);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(e.x, e.y);
      ctx.lineTo(e.x + e.chargeDirX * 260, e.y + e.chargeDirY * 260);
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.save();
  ctx.translate(e.x, e.y);
  if (e.dying) {
    const t = Math.max(0, e.koTimer / 0.26);
    ctx.globalAlpha = t;
    ctx.rotate((1 - t) * 1.4 * e.facing);
    ctx.scale(1 - (1 - t) * 0.35, 1 - (1 - t) * 0.35);
  }

  // Cyan Wild Stray Halo + Snare Ready pulse
  if (e.archetype === 'wild' && !e.dying) {
    const snareReady = e.hp / e.maxHp <= 0.65;
    ctx.strokeStyle = snareReady ? '#38bdf8' : 'rgba(56, 189, 248, 0.45)';
    ctx.lineWidth = snareReady ? 2.5 : 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, e.radius + 6 + (snareReady ? Math.sin(elapsed * 10) * 2 : 0), 0, Math.PI * 2);
    ctx.stroke();
    if (snareReady) {
      ctx.font = '700 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#38bdf8';
      ctx.fillText('SNARE [E]', 0, -e.radius - 13);
    }
  }

  const fill =
    e.flashTimer > 0
      ? '#ffffff'
      : e.archetype === 'wild'
      ? '#0ea5e9'
      : e.archetype === 'boss'
      ? '#dc2626'
      : e.archetype === 'charger'
      ? '#d97706'
      : e.archetype === 'kiter'
      ? '#8b5cf6'
      : e.archetype === 'pylon'
      ? '#e879f9'
      : '#e11d48';

  ctx.fillStyle = fill;
  ctx.strokeStyle = e.wetTimer > 0 ? '#38bdf8' : e.burnTimer > 0 ? '#fb923c' : '#0f172a';
  ctx.lineWidth = e.wetTimer > 0 || e.burnTimer > 0 ? 2.5 : 2;

  if (e.archetype === 'kiter') {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i + elapsed * 1.5;
      const rx = Math.cos(a) * e.radius;
      const ry = Math.sin(a) * e.radius;
      if (i === 0) ctx.moveTo(rx, ry);
      else ctx.lineTo(rx, ry);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (e.archetype === 'charger') {
    const r = e.radius;
    ctx.fillRect(-r, -r, r * 2, r * 2);
    ctx.strokeRect(-r, -r, r * 2, r * 2);
  } else if (e.archetype === 'swarmer') {
    const r = e.radius + 1;
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.lineTo(r, 0);
    ctx.lineTo(0, r);
    ctx.lineTo(-r, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fde047';
    ctx.fillRect(e.facing > 0 ? 1 : -5, -2, 3, 3);
  } else {
    ctx.beginPath();
    ctx.arc(0, 0, e.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  if (e.archetype === 'boss') {
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.moveTo(-12, -e.radius - 2);
    ctx.lineTo(-6, -e.radius - 13);
    ctx.lineTo(0, -e.radius - 5);
    ctx.lineTo(6, -e.radius - 13);
    ctx.lineTo(12, -e.radius - 2);
    ctx.closePath();
    ctx.fill();
  }

  if (!e.dying && (e.hp < e.maxHp || e.archetype === 'boss' || e.archetype === 'wild')) {
    const bw = e.radius * 2.1;
    const ratio = Math.max(0, e.hp / e.maxHp);
    ctx.fillStyle = 'rgba(2, 6, 23, 0.8)';
    ctx.fillRect(-bw / 2, -e.radius - 9, bw, 4);
    ctx.fillStyle = e.archetype === 'boss' ? '#f59e0b' : e.archetype === 'wild' ? '#38bdf8' : '#ef4444';
    ctx.fillRect(-bw / 2, -e.radius - 9, bw * ratio, 4);
  }

  ctx.restore();
}

function drawProjectile(ctx: CanvasRenderingContext2D, pr: Projectile): void {
  ctx.save();
  ctx.translate(pr.x, pr.y);
  ctx.fillStyle = pr.color;
  if (pr.shape === 'ENEMY_LASER') {
    const ang = Math.atan2(pr.vy, pr.vx);
    ctx.rotate(ang);
    ctx.fillRect(-8, -2.5, 16, 5);
  } else if (pr.shape === 'ARROW' || pr.shape === 'BOLT') {
    const ang = Math.atan2(pr.vy, pr.vx);
    ctx.rotate(ang);
    ctx.fillRect(-7, -2.5, 14, 5);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(2, -1.5, 4, 3);
  } else if (pr.shape === 'SPEAR') {
    const ang = Math.atan2(pr.vy, pr.vx);
    ctx.rotate(ang);
    if (pr.warpOnEnd || pr.chainOnEnd) {
      ctx.fillStyle = 'rgba(239, 68, 68, 0.34)';
      ctx.fillRect(-18, -5.5, 32, 11);
    }
    ctx.fillStyle = pr.color;
    ctx.fillRect(-14, -2, 20, 4);
    ctx.fillStyle = pr.warpOnEnd ? '#fde047' : pr.chainOnEnd ? '#fecaca' : '#ffffff';
    ctx.beginPath();
    ctx.moveTo(15, 0);
    ctx.lineTo(4, -5.5);
    ctx.lineTo(6, 0);
    ctx.lineTo(4, 5.5);
    ctx.closePath();
    ctx.fill();
  } else if (pr.shape === 'SHIELD') {
    ctx.rotate(pr.life * 16);
    ctx.beginPath();
    ctx.arc(0, 0, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.2;
    ctx.stroke();

    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, 6.2, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(0, 0, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(-9.5, -1.5, 3, 3);
    ctx.fillRect(6.5, -1.5, 3, 3);
  } else if (pr.shape === 'MALLET' || pr.shape === 'SCYTHE') {
    ctx.rotate(pr.life * 14);
    ctx.fillRect(-7, -7, 14, 14);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-7, -7, 14, 14);
  } else {
    ctx.beginPath();
    ctx.arc(0, 0, pr.shape === 'RING' ? 7 : 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  ctx.restore();
}
