// Lightweight particle pool: dust puffs at Penny's feet, corn sparkles, feather bursts when
// she is hurt, leaf confetti at the freedom gate. One fixed pool, no allocation in the loop.

import { POOL } from './config.js';

export function createParticles() {
  const pool = [];
  for (let i = 0; i < POOL.particles; i += 1) {
    pool.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 3, color: '#fff', gravity: 0, drag: 1 });
  }
  let cursor = 0;

  function spawn(x, y, vx, vy, life, size, color, gravity, drag) {
    const p = pool[cursor];
    cursor = (cursor + 1) % pool.length;
    p.active = true;
    p.x = x; p.y = y; p.vx = vx; p.vy = vy;
    p.life = life; p.maxLife = life; p.size = size; p.color = color;
    p.gravity = gravity; p.drag = drag;
  }

  return {
    pool,
    dust(x, y, speed) {
      spawn(x, y, -speed * 0.35 - 20, -28, 0.42, 5, 'rgba(196,164,110,0.55)', -60, 0.92);
    },
    sparkle(x, y, golden) {
      for (let i = 0; i < 7; i += 1) {
        const a = (i / 7) * Math.PI * 2;
        spawn(x, y, Math.cos(a) * 90, Math.sin(a) * 90 - 30, 0.4, golden ? 4.5 : 3.5, golden ? '#ffd94d' : '#f6c453', 120, 0.9);
      }
    },
    feathers(x, y) {
      // A proper burst on a hit: a fast ring of small feathers plus three big slow ones
      // that hang in the air a moment before they drift down.
      for (let i = 0; i < 20; i += 1) {
        spawn(x, y, (i - 10) * 24, -70 - (i % 5) * 36, 0.9, 6, i % 3 ? '#f3e9d2' : '#b4562f', 300, 0.96);
      }
      for (let i = 0; i < 3; i += 1) {
        spawn(x + (i - 1) * 16, y - 8, (i - 1) * 30, -34, 1.45, 10, '#e8dcc2', 130, 0.985);
      }
    },
    trail(x, y) {
      // Golden sparkles shed while Penny glides on the feather: two per step, drifting
      // back and fading fast, so the air behind her shimmers gold.
      spawn(x, y, -130, 16, 0.45, 4, '#ffd94d', 0, 0.94);
      spawn(x - 7, y + 11, -95, -18, 0.34, 3, '#fff3b0', 0, 0.94);
    },
    confetti(x, y) {
      const colors = ['#d97b2f', '#a03d2a', '#e9b44c', '#5d7d3a', '#f3e9d2'];
      for (let i = 0; i < 46; i += 1) {
        spawn(x + (i % 9) * 14 - 56, y - (i % 5) * 10, (i - 23) * 9, -140 - (i % 7) * 26, 1.5, 5, colors[i % colors.length], 260, 0.985);
      }
    },
    update(dt) {
      for (const p of pool) {
        if (!p.active) continue;
        p.life -= dt;
        if (p.life <= 0) { p.active = false; continue; }
        p.vy += p.gravity * dt;
        p.vx *= p.drag;
        p.vy *= p.drag;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }
    },
    draw(ctx) {
      for (const p of pool) {
        if (!p.active) continue;
        const alpha = Math.max(0, p.life / p.maxLife);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.5 + alpha * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    },
  };
}
