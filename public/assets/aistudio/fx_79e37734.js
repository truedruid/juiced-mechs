window.VB = window.VB || {};

window.VB.FX = {
  canvas: null,
  ctx: null,
  beams: [],
  particles: [],
  rings: [],
  texts: [],
  shake: 0,
  lastTime: 0,

  init() {
    this.canvas = document.getElementById('fx-canvas');
    this.ctx = this.canvas.getContext('2d');
    const resize = () => {
      this.canvas.width = window.innerWidth;
      this.canvas.height = window.innerHeight;
    };
    window.addEventListener('resize', resize);
    resize();
    this.lastTime = performance.now();
    requestAnimationFrame((t) => this.loop(t));
  },

  addShake(amount) {
    this.shake = Math.min(24, this.shake + amount);
  },

  flashScreen(color = '#ffffff', alpha = 0.35) {
    const el = document.getElementById('flash-overlay');
    if (!el) return;
    el.style.background = color;
    el.style.opacity = alpha;
    setTimeout(() => { el.style.opacity = 0; }, 90);
  },

  spawnBeam(x, y, color, tier) {
    this.beams.push({
      x, y, color,
      width: 14 + tier * 8,
      life: 1.0,
      decay: tier >= 5 ? 0.009 : 0.018
    });
    this.rings.push({ x, y, r: 8, maxR: 50 + tier * 24, color, life: 1.0 });

    const count = 10 + tier * 9;
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 2 + Math.random() * (3 + tier * 1.4);
      this.particles.push({
        x, y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 2.5,
        size: 2 + Math.random() * 3.5,
        color,
        life: 1.0
      });
    }

    if (tier >= 4) this.addShake(tier * 2.2);
    if (tier >= 5) this.flashScreen(color, tier >= 6 ? 0.45 : 0.25);
  },

  spawnFloatText(x, y, text, color = '#fde047') {
    this.texts.push({ x, y, text, color, life: 1.0, vy: -1.4 });
  },

  loop(now) {
    const dt = Math.min(3, Math.max(0.25, (now - this.lastTime) / 16.6667));
    this.lastTime = now;

    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      ctx.save();
      ctx.globalAlpha = Math.max(0, b.life);
      const grad = ctx.createLinearGradient(b.x - b.width, 0, b.x + b.width, 0);
      grad.addColorStop(0, 'transparent');
      grad.addColorStop(0.35, b.color);
      grad.addColorStop(0.5, '#ffffff');
      grad.addColorStop(0.65, b.color);
      grad.addColorStop(1, 'transparent');
      ctx.fillStyle = grad;
      ctx.fillRect(b.x - b.width, 0, b.width * 2, b.y + 18);
      ctx.restore();
      b.life -= b.decay * dt;
      if (b.life <= 0) this.beams.splice(i, 1);
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.r += (r.maxR - r.r) * (1 - Math.pow(0.84, dt));
      r.life -= 0.035 * dt;
      ctx.save();
      ctx.globalAlpha = Math.max(0, r.life);
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      if (r.life <= 0) this.rings.splice(i, 1);
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 0.16 * dt;
      p.life -= 0.024 * dt;
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x, p.y, p.size, p.size);
      ctx.restore();
      if (p.life <= 0) this.particles.splice(i, 1);
    }

    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i];
      t.y += t.vy * dt;
      t.life -= 0.018 * dt;
      ctx.save();
      ctx.globalAlpha = Math.max(0, t.life);
      ctx.font = '900 15px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 4;
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
      ctx.restore();
      if (t.life <= 0) this.texts.splice(i, 1);
    }

    const shell = document.getElementById('app-shell');
    if (this.shake > 0.3) {
      const dx = (Math.random() - 0.5) * this.shake;
      const dy = (Math.random() - 0.5) * this.shake;
      shell.style.transform = `translate(${dx}px, ${dy}px)`;
      this.shake *= Math.pow(0.84, dt);
    } else {
      this.shake = 0;
      shell.style.transform = '';
    }

    requestAnimationFrame((t) => this.loop(t));
  }
};