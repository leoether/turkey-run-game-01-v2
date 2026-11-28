// Canvas renderer for Gobble Run. Everything is drawn in code: parallax hills, fences and
// barns that scroll at three depths, four zone palettes that crossfade as Penny crosses each
// boundary, the turkey and farmer as layered vector characters with run cycles, every hazard
// kind, corn pickups, HUD, banners, and the title, pause, caught and escaped screens.

import { FARMER, FONT_BODY, FONT_STACK, RUN_LENGTH, SCORE, STAGE, TURKEY, ZONES } from './config.js';
import { HAZ_BALE, HAZ_FENCE, HAZ_KNIFE, HAZ_MUD, HAZ_OVEN } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const ZONE_ART = [
  { sky: ['#f7b267', '#f4845f'], hill: '#c96f3f', far: '#e09f5a', ground: '#8a5a33', dirt: '#6f4525', name: '#fff3d6' },
  { sky: ['#f2a65a', '#d95f43'], hill: '#a8502f', far: '#cf7a3d', ground: '#7c4c28', dirt: '#5f3a1e', name: '#ffe9c9' },
  { sky: ['#e2703a', '#9c3848'], hill: '#7c3a34', far: '#a5503a', ground: '#68402c', dirt: '#4e2e20', name: '#ffd9b0' },
  { sky: ['#7d8c5c', '#42563a'], hill: '#37492f', far: '#54683f', ground: '#4c3d28', dirt: '#38291a', name: '#e8f0c9' },
];

function lerp(a, b, t) { return a + (b - a) * t; }

function hexToRgb(hex) {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}

function mixColor(a, b, t) {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  return `rgb(${Math.round(lerp(ca[0], cb[0], t))},${Math.round(lerp(ca[1], cb[1], t))},${Math.round(lerp(ca[2], cb[2], t))})`;
}

function zoneArt(metres) {
  let idx = 0;
  for (let i = 0; i < ZONES.length; i += 1) if (metres >= ZONES[i].from) idx = i;
  const next = ZONE_ART[Math.min(idx + 1, ZONE_ART.length - 1)];
  const cur = ZONE_ART[idx];
  const spanStart = ZONES[idx].from;
  const spanEnd = idx + 1 < ZONES.length ? ZONES[idx + 1].from : RUN_LENGTH;
  const fade = idx === ZONE_ART.length - 1 ? 0 : Math.min(1, Math.max(0, (metres - (spanEnd - 60)) / 60));
  if (fade <= 0) return cur;
  const out = {};
  for (const key of Object.keys(cur)) {
    if (Array.isArray(cur[key])) out[key] = cur[key].map((c, i) => mixColor(c, next[key][i], fade));
    else out[key] = mixColor(cur[key], next[key], fade);
  }
  return out;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  canvas.width = STAGE.width;
  canvas.height = STAGE.height;

  function rr(x, y, w, h, r) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
  }

  function drawSky(art, metres) {
    const grad = ctx.createLinearGradient(0, 0, 0, STAGE.horizonY);
    grad.addColorStop(0, art.sky[0]);
    grad.addColorStop(1, art.sky[1]);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, STAGE.width, STAGE.horizonY + 4);
    // Sun, low and big, drifting slowly against the run.
    const sunX = 1050 - (metres * 0.6) % 300;
    ctx.fillStyle = 'rgba(255,236,170,0.9)';
    ctx.beginPath();
    ctx.arc(sunX, 128, 52, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,246,200,0.35)';
    ctx.beginPath();
    ctx.arc(sunX, 128, 84, 0, Math.PI * 2);
    ctx.fill();
    // Clouds: three soft puffs on the slowest layer.
    ctx.fillStyle = 'rgba(255,244,224,0.75)';
    for (let i = 0; i < 3; i += 1) {
      const cx = ((i * 470 + 140 - metres * 1.2) % (STAGE.width + 260) + STAGE.width + 260) % (STAGE.width + 260) - 130;
      const cy = 66 + i * 44;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 62, 20, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + 40, cy + 6, 44, 16, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawHills(art, metres) {
    ctx.fillStyle = art.far;
    ctx.beginPath();
    ctx.moveTo(0, STAGE.horizonY);
    for (let x = 0; x <= STAGE.width; x += 40) {
      const wx = x + metres * 3;
      ctx.lineTo(x, STAGE.horizonY - 52 - Math.sin(wx * 0.011) * 30 - Math.sin(wx * 0.004) * 18);
    }
    ctx.lineTo(STAGE.width, STAGE.horizonY);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = art.hill;
    ctx.beginPath();
    ctx.moveTo(0, STAGE.horizonY + 2);
    for (let x = 0; x <= STAGE.width; x += 40) {
      const wx = x + metres * 6;
      ctx.lineTo(x, STAGE.horizonY - 18 - Math.sin(wx * 0.017 + 2) * 20);
    }
    ctx.lineTo(STAGE.width, STAGE.horizonY + 2);
    ctx.closePath();
    ctx.fill();
  }

  function drawProps(art, metres, zoneIdx) {
    // Mid layer: barns and silos in the yard, pumpkin rows in the Hollow, kitchen sheds and
    // chimneys on Kitchen Row, pine trees in the Thicket. One prop every 210 px of world.
    const spacing = 210;
    const offset = (metres * 10) % spacing;
    for (let x = -spacing; x < STAGE.width + spacing; x += spacing) {
      const worldX = Math.floor((metres * 10 + x) / spacing);
      const px = x - offset + (worldX % 3) * 23;
      const base = STAGE.horizonY + 6;
      if (zoneIdx === 0) drawBarn(px, base, worldX);
      else if (zoneIdx === 1) drawPumpkins(px, base, worldX);
      else if (zoneIdx === 2) drawKitchenShed(px, base, worldX);
      else drawPines(px, base, worldX);
    }
    void art;
  }

  function drawBarn(x, base, variant) {
    ctx.fillStyle = '#9c3d2e';
    ctx.fillRect(x, base - 86, 108, 86);
    ctx.fillStyle = '#7e2f23';
    ctx.beginPath();
    ctx.moveTo(x - 10, base - 86);
    ctx.lineTo(x + 54, base - 128);
    ctx.lineTo(x + 118, base - 86);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f3e9d2';
    ctx.fillRect(x + 38, base - 58, 32, 58);
    ctx.strokeStyle = '#5d2318';
    ctx.lineWidth = 4;
    ctx.strokeRect(x + 38, base - 58, 32, 58);
    if (variant % 2 === 0) {
      ctx.fillStyle = '#c8c2b4';
      ctx.fillRect(x + 128, base - 118, 34, 118);
      ctx.fillStyle = '#8f8a7c';
      ctx.beginPath();
      ctx.arc(x + 145, base - 118, 17, Math.PI, 0);
      ctx.fill();
    }
  }

  function drawPumpkins(x, base, variant) {
    for (let i = 0; i < 3; i += 1) {
      const px = x + i * 52 + (variant % 2) * 9;
      const r = 20 - i * 3;
      ctx.fillStyle = '#d96f26';
      ctx.beginPath();
      ctx.ellipse(px, base - r + 8, r + 6, r, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#5d7d3a';
      ctx.fillRect(px - 3, base - r * 2 + 6, 6, 9);
    }
  }

  function drawKitchenShed(x, base, variant) {
    ctx.fillStyle = '#6e4a3a';
    ctx.fillRect(x, base - 74, 120, 74);
    ctx.fillStyle = '#3f2c22';
    ctx.fillRect(x - 6, base - 88, 132, 16);
    ctx.fillStyle = '#57433a';
    ctx.fillRect(x + 82, base - 122, 18, 40);
    ctx.fillStyle = 'rgba(240,230,210,0.5)';
    ctx.beginPath();
    ctx.arc(x + 91, base - 136 - (variant % 3) * 4, 10 + (variant % 3) * 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffd98a';
    ctx.fillRect(x + 16, base - 56, 26, 26);
    ctx.strokeStyle = '#3f2c22';
    ctx.lineWidth = 3;
    ctx.strokeRect(x + 16, base - 56, 26, 26);
  }

  function drawPines(x, base, variant) {
    const h = 120 + (variant % 3) * 26;
    ctx.fillStyle = '#4a3826';
    ctx.fillRect(x + 16, base - 26, 10, 26);
    ctx.fillStyle = '#2f4a2a';
    for (let tier = 0; tier < 3; tier += 1) {
      const w = 74 - tier * 18;
      const y = base - 20 - tier * (h / 3.4);
      ctx.beginPath();
      ctx.moveTo(x + 21 - w / 2, y);
      ctx.lineTo(x + 21, y - h / 3);
      ctx.lineTo(x + 21 + w / 2, y);
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawGround(art, metres) {
    ctx.fillStyle = art.ground;
    ctx.fillRect(0, STAGE.horizonY, STAGE.width, STAGE.height - STAGE.horizonY);
    ctx.fillStyle = art.dirt;
    ctx.fillRect(0, STAGE.groundY + 40, STAGE.width, STAGE.height - STAGE.groundY - 40);
    ctx.fillStyle = 'rgba(255,235,190,0.16)';
    const dash = 64;
    const off = (metres * 10) % (dash * 2);
    for (let x = -dash * 2; x < STAGE.width; x += dash * 2) {
      ctx.fillRect(x - off, STAGE.groundY + 22, dash, 7);
    }
    // Fence posts ticking past on the near layer.
    ctx.fillStyle = 'rgba(70,45,25,0.85)';
    const postSpacing = 150;
    const postOff = (metres * 10) % postSpacing;
    for (let x = -postSpacing; x < STAGE.width; x += postSpacing) {
      ctx.fillRect(x - postOff, STAGE.groundY + 66, 9, 34);
    }
    // Freedom gate in the last metres.
    if (metres > RUN_LENGTH - 90) {
      const gateX = TURKEY.x + (RUN_LENGTH - metres) * 10;
      ctx.fillStyle = '#5d7d3a';
      ctx.fillRect(gateX, STAGE.groundY - 190, 16, 246);
      ctx.fillRect(gateX + 170, STAGE.groundY - 190, 16, 246);
      ctx.fillStyle = '#e9b44c';
      ctx.fillRect(gateX - 8, STAGE.groundY - 206, 202, 26);
      ctx.fillStyle = '#4e2e20';
      ctx.font = `bold 17px ${FONT_BODY}`;
      ctx.textAlign = 'center';
      ctx.fillText('FREEDOM', gateX + 93, STAGE.groundY - 188);
    }
  }

  function drawTurkey(state) {
    const t = state.turkey;
    const ducking = t.ducking && t.jumps === 0;
    const x = TURKEY.x;
    const y = t.y;
    const blink = t.invulnerable > 0 && Math.floor(state.time * 14) % 2 === 0;
    ctx.save();
    if (blink) ctx.globalAlpha = 0.35;
    const legSwing = Math.sin(t.runPhase) * (t.jumps === 0 ? 13 : 3);
    ctx.strokeStyle = '#e08a2e';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x + 34, y + TURKEY.height - 4);
    ctx.lineTo(x + 30 + legSwing, y + TURKEY.height + 13);
    ctx.moveTo(x + 56, y + TURKEY.height - 4);
    ctx.lineTo(x + 60 - legSwing, y + TURKEY.height + 13);
    ctx.stroke();
    // Tail fan.
    const fan = ['#a03d2a', '#d97b2f', '#e9b44c', '#7a4a26', '#b4562f'];
    for (let i = 0; i < fan.length; i += 1) {
      const a = -0.5 + i * 0.27 + Math.sin(state.time * 6 + i) * 0.03;
      ctx.strokeStyle = fan[i];
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(x + 16, y + 36);
      ctx.lineTo(x + 16 + Math.sin(a) * 34, y + 36 - Math.cos(a) * (ducking ? 26 : 40));
      ctx.stroke();
    }
    // Body.
    ctx.fillStyle = '#8a5230';
    ctx.beginPath();
    ctx.ellipse(x + 46, y + 38, 34, ducking ? 19 : 25, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#a06438';
    ctx.beginPath();
    ctx.ellipse(x + 50, y + 42, 24, 15, 0, 0, Math.PI * 2);
    ctx.fill();
    // Wing, flapping harder when airborne.
    const wingLift = t.jumps > 0 ? Math.sin(state.time * 26) * 10 : Math.sin(t.runPhase) * 4;
    ctx.fillStyle = '#6f4525';
    ctx.beginPath();
    ctx.ellipse(x + 42, y + 36 + wingLift * 0.3, 19, 10, -0.5 - wingLift * 0.03, 0, Math.PI * 2);
    ctx.fill();
    // Neck and head.
    const headY = y + (ducking ? 26 : 8);
    ctx.strokeStyle = '#7a4a26';
    ctx.lineWidth = 11;
    ctx.beginPath();
    ctx.moveTo(x + 70, y + 30);
    ctx.lineTo(x + 80, headY + 10);
    ctx.stroke();
    ctx.fillStyle = '#c9d2e3';
    ctx.beginPath();
    ctx.arc(x + 83, headY + 4, 13, 0, Math.PI * 2);
    ctx.fill();
    // Wattle and beak.
    ctx.fillStyle = '#e5534b';
    ctx.beginPath();
    ctx.ellipse(x + 88, headY + 15, 5, 9, 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f2c94c';
    ctx.beginPath();
    ctx.moveTo(x + 94, headY + 1);
    ctx.lineTo(x + 108, headY + 6);
    ctx.lineTo(x + 94, headY + 10);
    ctx.closePath();
    ctx.fill();
    // Eye, wide with determination.
    ctx.fillStyle = '#1c1710';
    ctx.beginPath();
    ctx.arc(x + 86, headY + 2, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawFarmer(state) {
    const f = state.farmer;
    const x = TURKEY.x - f.gap - FARMER.width;
    const base = STAGE.groundY + 56;
    const bob = f.mode === 'stumble' ? 0 : Math.abs(Math.sin(state.time * 9)) * 6;
    const y = base - FARMER.height - bob;
    ctx.save();
    if (f.mode === 'search') ctx.globalAlpha = 0.92;
    // Legs in overalls, pumping.
    const stride = Math.sin(state.time * 9) * 15;
    ctx.strokeStyle = '#3a4d6b';
    ctx.lineWidth = 13;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x + 28, y + 84);
    ctx.lineTo(x + 22 + stride, base - 2);
    ctx.moveTo(x + 50, y + 84);
    ctx.lineTo(x + 56 - stride, base - 2);
    ctx.stroke();
    // Boots.
    ctx.fillStyle = '#4e2e20';
    ctx.fillRect(x + 12 + stride, base - 8, 20, 8);
    ctx.fillRect(x + 46 - stride, base - 8, 20, 8);
    // Torso: plaid shirt and overall bib.
    ctx.fillStyle = '#b4462f';
    rr(x + 12, y + 30, 52, 58, 9);
    ctx.fill();
    ctx.fillStyle = '#3a4d6b';
    ctx.fillRect(x + 24, y + 52, 28, 36);
    // Arm reaching with the net when lunging, pumping otherwise.
    ctx.strokeStyle = '#b4462f';
    ctx.lineWidth = 11;
    ctx.beginPath();
    ctx.moveTo(x + 58, y + 42);
    if (f.mode === 'lunge') ctx.lineTo(x + 96, y + 56);
    else ctx.lineTo(x + 74, y + 66 + Math.sin(state.time * 9) * 7);
    ctx.stroke();
    if (f.mode === 'lunge' || f.mode === 'chase') {
      const nx = f.mode === 'lunge' ? x + 96 : x + 74;
      const ny = f.mode === 'lunge' ? y + 56 : y + 66;
      ctx.strokeStyle = '#8a6a42';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(nx, ny);
      ctx.lineTo(nx + 20, ny - 16);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(240,240,230,0.85)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(nx + 34, ny - 28, 21, 15, 0.5, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Head, straw hat, big moustache.
    ctx.fillStyle = '#e8b48a';
    ctx.beginPath();
    ctx.arc(x + 38, y + 18, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#5d4630';
    ctx.beginPath();
    ctx.ellipse(x + 40, y + 27, 12, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e9b44c';
    ctx.fillRect(x + 12, y + 6, 52, 7);
    ctx.fillRect(x + 24, y - 8, 28, 15);
    if (f.mode === 'stumble') {
      ctx.fillStyle = '#fff3d6';
      ctx.font = `bold 20px ${FONT_BODY}`;
      ctx.textAlign = 'center';
      ctx.fillText('*', x + 14, y - 14);
      ctx.fillText('*', x + 62, y - 18);
    }
    if (f.mode === 'search') {
      ctx.fillStyle = '#fff3d6';
      ctx.font = `bold 26px ${FONT_STACK}`;
      ctx.textAlign = 'center';
      ctx.fillText('?', x + 40, y - 18);
    }
    ctx.restore();
    return x;
  }

  function drawHazard(h) {
    ctx.save();
    if (h.kind === HAZ_BALE) {
      ctx.fillStyle = '#d9a441';
      ctx.beginPath();
      ctx.ellipse(h.x + h.w / 2, h.y + h.h / 2, h.w / 2, h.h / 2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#a8742a';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(h.x + h.w / 2, h.y + h.h / 2, h.w / 3.4, h.h / 3.4, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(h.x + 6, h.y + h.h / 2);
      ctx.lineTo(h.x + h.w - 6, h.y + h.h / 2);
      ctx.stroke();
    } else if (h.kind === HAZ_FENCE) {
      ctx.fillStyle = '#8a6a42';
      for (let i = 0; i < 4; i += 1) ctx.fillRect(h.x + 6 + i * 26, h.y, 10, h.h);
      ctx.fillStyle = '#75582f';
      ctx.fillRect(h.x, h.y + 14, h.w, 11);
      ctx.fillRect(h.x, h.y + 48, h.w, 11);
      ctx.fillStyle = '#e5534b';
      ctx.font = `bold 13px ${FONT_BODY}`;
      ctx.textAlign = 'center';
      ctx.fillText('KEEP OUT', h.x + h.w / 2, h.y + 40);
    } else if (h.kind === HAZ_OVEN) {
      ctx.fillStyle = '#3c3f45';
      rr(h.x, h.y, h.w, h.h, 8);
      ctx.fill();
      ctx.fillStyle = '#26282d';
      ctx.fillRect(h.x + 10, h.y + 34, h.w - 20, 52);
      const flicker = 0.75 + Math.sin(performance.now() * 0.02 + h.wobble) * 0.25;
      ctx.fillStyle = `rgba(255,${Math.floor(120 * flicker)},40,0.95)`;
      ctx.beginPath();
      ctx.moveTo(h.x + 24, h.y + 84);
      ctx.quadraticCurveTo(h.x + 34, h.y + 52, h.x + 48, h.y + 44);
      ctx.quadraticCurveTo(h.x + 62, h.y + 54, h.x + 70, h.y + 84);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#c9ced6';
      ctx.fillRect(h.x + 12, h.y + 10, h.w - 24, 8);
      for (let i = 0; i < 3; i += 1) {
        ctx.beginPath();
        ctx.arc(h.x + 24 + i * 24, h.y + 26, 5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#ffb37a';
      ctx.font = `bold 12px ${FONT_BODY}`;
      ctx.textAlign = 'center';
      ctx.fillText('ROAST-O-MATIC', h.x + h.w / 2, h.y + 100);
    } else if (h.kind === HAZ_KNIFE) {
      ctx.translate(h.x + h.w / 2, h.y + h.h / 2);
      ctx.rotate(Math.sin(h.wobble) * 0.16);
      ctx.fillStyle = '#d7dce4';
      ctx.beginPath();
      ctx.moveTo(-7, -h.h / 2 + 26);
      ctx.lineTo(9, -h.h / 2 + 26);
      ctx.lineTo(3, h.h / 2);
      ctx.lineTo(-4, h.h / 2 - 16);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#7a4a26';
      rr(-6, -h.h / 2, 13, 30, 5);
      ctx.fill();
    } else if (h.kind === HAZ_MUD) {
      ctx.fillStyle = '#5f4630';
      ctx.beginPath();
      ctx.ellipse(h.x + h.w / 2, h.y + 6, h.w / 2, 13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#77572f';
      ctx.beginPath();
      ctx.ellipse(h.x + h.w / 3, h.y + 4, 22, 6, 0, 0, Math.PI * 2);
      ctx.ellipse(h.x + (h.w * 2) / 3, h.y + 7, 16, 5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawPickup(p, time) {
    const bobY = p.y + Math.sin(p.bob) * 5;
    ctx.save();
    ctx.translate(p.x + 14, bobY + 14);
    if (p.golden) {
      ctx.fillStyle = 'rgba(255,217,77,0.35)';
      ctx.beginPath();
      ctx.arc(0, 0, 24 + Math.sin(time * 5) * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = p.golden ? '#ffd94d' : '#f6c453';
    ctx.beginPath();
    ctx.ellipse(0, 0, 10, 15, 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = p.golden ? '#c9930a' : '#c9930a';
    ctx.lineWidth = 2;
    for (let i = -1; i <= 1; i += 1) {
      ctx.beginPath();
      ctx.moveTo(-8 + i * 2, -8 + i * 6);
      ctx.lineTo(8 + i * 2, -2 + i * 6);
      ctx.stroke();
    }
    ctx.fillStyle = '#5d7d3a';
    ctx.beginPath();
    ctx.ellipse(-9, -13, 8, 4, -0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawHud(state, best) {
    ctx.fillStyle = 'rgba(28,18,10,0.55)';
    rr(18, 16, 474, 58, 12);
    ctx.fill();
    ctx.fillStyle = '#fff3d6';
    ctx.font = `bold 24px ${FONT_BODY}`;
    ctx.textAlign = 'left';
    ctx.fillText(`SCORE ${Math.floor(state.score)}`, 36, 53);
    ctx.font = `bold 20px ${FONT_BODY}`;
    ctx.fillText(`${Math.floor(state.metres)} m`, 218, 53);
    ctx.fillText(`x${state.corn}`, 356, 53);
    ctx.fillStyle = '#f6c453';
    ctx.beginPath();
    ctx.ellipse(338, 45, 7, 10, 0.5, 0, Math.PI * 2);
    ctx.fill();
    // Lives as turkey hearts.
    for (let i = 0; i < 3; i += 1) {
      const x = 428 + i * 0;
      void x;
      ctx.fillStyle = i < state.lives ? '#e5534b' : 'rgba(255,255,255,0.25)';
      ctx.font = `22px ${FONT_BODY}`;
      ctx.fillText(i < state.lives ? '♥' : '♡', 420 + i * 24, 54);
    }
    // Progress bar to freedom.
    ctx.fillStyle = 'rgba(28,18,10,0.55)';
    rr(560, 16, 560, 58, 12);
    ctx.fill();
    ctx.fillStyle = '#fff3d6';
    ctx.font = `bold 15px ${FONT_BODY}`;
    ctx.fillText(ZONES[state.zoneIdx].name.toUpperCase(), 578, 40);
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    rr(578, 48, 524, 12, 6);
    ctx.fill();
    ctx.fillStyle = '#e9b44c';
    rr(578, 48, Math.max(12, 524 * Math.min(1, state.metres / RUN_LENGTH)), 12, 6);
    ctx.fill();
    ctx.fillStyle = '#fff3d6';
    ctx.font = `12px ${FONT_BODY}`;
    ctx.fillText(`BEST ${Math.floor(best)}`, 1030, 40);
    if (state.bannerTime > 0 && state.banner) {
      ctx.globalAlpha = Math.min(1, state.bannerTime);
      ctx.fillStyle = 'rgba(28,18,10,0.6)';
      const w = ctx.measureText(state.banner).width + 190;
      rr((STAGE.width - w) / 2, 92, w, 46, 12);
      ctx.fill();
      ctx.fillStyle = '#ffe9c9';
      ctx.font = `bold 21px ${FONT_STACK}`;
      ctx.textAlign = 'center';
      ctx.fillText(state.banner, STAGE.width / 2, 122);
      ctx.globalAlpha = 1;
      ctx.textAlign = 'left';
    }
  }

  function panel(w, h) {
    ctx.fillStyle = 'rgba(26,16,8,0.78)';
    rr((STAGE.width - w) / 2, (STAGE.height - h) / 2, w, h, 22);
    ctx.fill();
    ctx.strokeStyle = '#e9b44c';
    ctx.lineWidth = 3;
    rr((STAGE.width - w) / 2, (STAGE.height - h) / 2, w, h, 22);
    ctx.stroke();
  }

  function drawTitle(state, best) {
    panel(760, 430);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd94d';
    ctx.font = `bold 64px ${FONT_STACK}`;
    ctx.fillText('GOBBLE RUN', STAGE.width / 2, 268);
    ctx.fillStyle = '#ffe9c9';
    ctx.font = `italic 25px ${FONT_STACK}`;
    ctx.fillText('The Great Coop Breakout', STAGE.width / 2, 308);
    ctx.font = `19px ${FONT_BODY}`;
    ctx.fillText('Penny the turkey has one hour before she becomes Thanksgiving dinner.', STAGE.width / 2, 356);
    ctx.fillText('Sprint 1,000 m past Farmer Bramble, his ovens and his falling carving knives,', STAGE.width / 2, 384);
    ctx.fillText('and slip through the Freedom Gate into the Wild Thicket.', STAGE.width / 2, 412);
    ctx.fillStyle = '#f6c453';
    ctx.font = `bold 20px ${FONT_BODY}`;
    ctx.fillText('SPACE / CLICK: jump x2      DOWN: duck      P: pause      M: mute', STAGE.width / 2, 456);
    ctx.fillStyle = '#fff3d6';
    ctx.font = `bold 23px ${FONT_BODY}`;
    const pulse = 0.75 + Math.sin(state.time * 4) * 0.25;
    ctx.globalAlpha = pulse;
    ctx.fillText('Press SPACE or click to break out', STAGE.width / 2, 506);
    ctx.globalAlpha = 1;
    if (best > 0) {
      ctx.font = `16px ${FONT_BODY}`;
      ctx.fillText(`Best score so far: ${Math.floor(best)}`, STAGE.width / 2, 540);
    }
    ctx.textAlign = 'left';
  }

  function drawOver(state, best) {
    panel(720, 400);
    ctx.textAlign = 'center';
    if (state.escaped) {
      ctx.fillStyle = '#ffd94d';
      ctx.font = `bold 52px ${FONT_STACK}`;
      ctx.fillText('PARDONED!', STAGE.width / 2, 262);
      ctx.fillStyle = '#ffe9c9';
      ctx.font = `21px ${FONT_BODY}`;
      ctx.fillText('Penny bursts through the Freedom Gate and vanishes into the Thicket.', STAGE.width / 2, 306);
      ctx.fillText('No roast, no gravy, just tall grass and glory.', STAGE.width / 2, 336);
    } else {
      ctx.fillStyle = '#e5534b';
      ctx.font = `bold 52px ${FONT_STACK}`;
      ctx.fillText('CAUGHT!', STAGE.width / 2, 262);
      ctx.fillStyle = '#ffe9c9';
      ctx.font = `21px ${FONT_BODY}`;
      ctx.fillText(`Farmer Bramble nets Penny at ${Math.floor(state.metres)} m, so close to freedom.`, STAGE.width / 2, 306);
      ctx.fillText('The oven is lit, but there is always one more breakout...', STAGE.width / 2, 336);
    }
    ctx.fillStyle = '#fff3d6';
    ctx.font = `bold 26px ${FONT_BODY}`;
    ctx.fillText(`Score ${Math.floor(state.score)}    Corn ${state.corn}    Close calls ${state.closeCalls}`, STAGE.width / 2, 392);
    ctx.font = `18px ${FONT_BODY}`;
    ctx.fillText(`Best ${Math.floor(Math.max(best, state.score))}`, STAGE.width / 2, 424);
    ctx.fillStyle = '#f6c453';
    ctx.font = `bold 22px ${FONT_BODY}`;
    ctx.fillText('Press SPACE or click to run again', STAGE.width / 2, 478);
    ctx.textAlign = 'left';
  }

  function drawPaused() {
    ctx.fillStyle = 'rgba(20,12,6,0.55)';
    ctx.fillRect(0, 0, STAGE.width, STAGE.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff3d6';
    ctx.font = `bold 48px ${FONT_STACK}`;
    ctx.fillText('PAUSED', STAGE.width / 2, 340);
    ctx.font = `20px ${FONT_BODY}`;
    ctx.fillText('Penny holds her breath behind a pumpkin. Press P to keep running.', STAGE.width / 2, 384);
    ctx.textAlign = 'left';
  }

  return {
    draw(world, particles, screen, best) {
      const state = world.state;
      const art = zoneArt(state.metres);
      drawSky(art, state.metres);
      drawHills(art, state.metres);
      drawProps(art, state.metres, state.zoneIdx);
      drawGround(art, state.metres);
      for (const h of world.hazards) if (h.active) drawHazard(h);
      for (const p of world.pickups) if (p.active) drawPickup(p, state.time);
      drawFarmer(state);
      drawTurkey(state);
      if (particles) particles.draw(ctx);
      if (screen === SCREEN_PLAY || screen === SCREEN_PAUSED) drawHud(state, best);
      if (screen === SCREEN_TITLE) {
        drawHud(state, best);
        drawTitle(state, best);
      }
      if (screen === SCREEN_OVER) {
        drawHud(state, best);
        drawOver(state, best);
      }
      if (screen === SCREEN_PAUSED) drawPaused();
    },
  };
}

export { SCORE as HUD_SCORE };
