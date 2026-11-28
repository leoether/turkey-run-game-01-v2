// Canvas renderer for Gobble Run. Everything is drawn in code: parallax hills, fences and
// barns that scroll at three depths, four zone palettes that crossfade as Penny crosses each
// boundary, the turkey and farmer as layered vector characters with run cycles, every hazard
// kind, corn pickups, HUD, banners, and the title, pause, caught and escaped screens.

import { DASH, FARMER, FONT_BODY, FONT_STACK, LETTERS, MUTE_BUTTON, RAIN, RUN_LENGTH, RUSH, SCORE, STAGE, TURKEY, ZONES } from './config.js';
import { gobbleGrade, HAZ_BALE, HAZ_FENCE, HAZ_KNIFE, HAZ_MUD, HAZ_OVEN } from './world.js';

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

/** How hard the rain squall is falling at a distance: nothing outside its stretch, a
 * fade over RAIN.fade metres at each edge, full strength in between. */
function rainIntensity(metres) {
  if (metres <= RAIN.from || metres >= RAIN.to) return 0;
  return Math.min(1, (metres - RAIN.from) / RAIN.fade, (RAIN.to - metres) / RAIN.fade);
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  canvas.width = STAGE.width;
  canvas.height = STAGE.height;
  // Per-frame atmosphere, set at the top of draw(): how deep into the golden-hour finale
  // the run is (0 until 750 m, 1 from 900 m), and whether the speaker button shows muted.
  let goldenNow = 0;
  let mutedNow = false;
  // How hard the rain is falling this frame, from rainIntensity on the run's metres.
  let rainNow = 0;

  function rr(x, y, w, h, r) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
  }

  // A little spiral, traced as a growing arc: the universal cartoon sign of a dizzy bird.
  function drawSpiral(cx, cy, maxR, turns) {
    ctx.beginPath();
    const steps = 26;
    for (let s = 0; s <= steps; s += 1) {
      const t = s / steps;
      const a = t * turns * Math.PI * 2;
      const r = t * maxR;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (s === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  function drawSky(art, metres, time, zoneIdx) {
    const grad = ctx.createLinearGradient(0, 0, 0, STAGE.horizonY);
    grad.addColorStop(0, art.sky[0]);
    grad.addColorStop(1, art.sky[1]);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, STAGE.width, STAGE.horizonY + 4);
    // Golden hour: in the last stretch the whole sky warms toward sunset amber, deeper
    // the closer Penny gets to the gate.
    if (goldenNow > 0) {
      const warm = ctx.createLinearGradient(0, 0, 0, STAGE.horizonY);
      warm.addColorStop(0, `rgba(255,116,44,${0.34 * goldenNow})`);
      warm.addColorStop(1, `rgba(255,176,84,${0.22 * goldenNow})`);
      ctx.fillStyle = warm;
      ctx.fillRect(0, 0, STAGE.width, STAGE.horizonY + 4);
    }
    // Sun, low and big, drifting slowly against the run. In the Coop Yard it throws soft
    // rays that breathe with the time of day; later zones keep the glow and a fainter
    // set of rays, so the sky stays alive all the way to the gate. In the
    // golden-hour finale it sinks toward the horizon and swells.
    const sunX = 1050 - (metres * 0.6) % 300;
    const sunY = lerp(128, 302, goldenNow);
    const sunR = lerp(52, 74, goldenNow);
    {
      ctx.save();
      ctx.translate(sunX, sunY);
      ctx.rotate(Math.sin(time * 0.24) * 0.05);
      ctx.fillStyle = zoneIdx === 0 ? 'rgba(255,240,190,0.16)' : 'rgba(255,240,190,0.08)';
      for (let i = 0; i < 8; i += 1) {
        const a = (i / 8) * Math.PI * 2 + time * 0.03;
        const len = 118 + Math.sin(time * 0.9 + i * 1.7) * 16;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a - 0.09) * 58, Math.sin(a - 0.09) * 58);
        ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len);
        ctx.lineTo(Math.cos(a + 0.09) * 58, Math.sin(a + 0.09) * 58);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.fillStyle = goldenNow > 0.4 ? 'rgba(255,196,110,0.95)' : 'rgba(255,236,170,0.9)';
    ctx.beginPath();
    ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,246,200,0.35)';
    ctx.beginPath();
    ctx.arc(sunX, sunY, sunR + 32 + goldenNow * 22, 0, Math.PI * 2);
    ctx.fill();
    // Clouds: five soft puffs on the slowest layer, drifting on the breeze as well as
    // scrolling against the run, each bobbing a little so the sky never sits still.
    ctx.fillStyle = 'rgba(255,244,224,0.75)';
    for (let i = 0; i < 5; i += 1) {
      const drift = metres * 1.2 + time * (7 + i * 2.3);
      const cx = ((i * 330 + 140 - drift) % (STAGE.width + 260) + STAGE.width + 260) % (STAGE.width + 260) - 130;
      const cy = 52 + (i % 3) * 46 + Math.sin(time * 0.5 + i * 2.1) * 5;
      const s = 0.75 + (i % 3) * 0.22;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 62 * s, 20 * s, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + 40 * s, cy + 6 * s, 44 * s, 16 * s, 0, 0, Math.PI * 2);
      ctx.ellipse(cx - 38 * s, cy + 8 * s, 36 * s, 13 * s, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // A second, smaller cloud layer riding lower and faster, so the sky has depth
    // instead of one flat row of puffs.
    ctx.fillStyle = 'rgba(255,238,210,0.5)';
    for (let i = 0; i < 3; i += 1) {
      const drift = metres * 2.4 + time * (11 + i * 3.1);
      const cx = ((i * 470 + 300 - drift) % (STAGE.width + 200) + STAGE.width + 200) % (STAGE.width + 200) - 100;
      const cy = 196 + (i % 2) * 52 + Math.sin(time * 0.7 + i * 2.8) * 4;
      const s = 0.55 + (i % 2) * 0.2;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 46 * s, 14 * s, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + 30 * s, cy + 5 * s, 30 * s, 11 * s, 0, 0, Math.PI * 2);
      ctx.ellipse(cx - 28 * s, cy + 6 * s, 26 * s, 10 * s, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // A loose flock crosses high up every so often, wings beating, Coop Yard and Hollow only.
    if (zoneIdx <= 1) {
      const cycle = 19;
      const phase = (time % cycle) / cycle;
      if (phase < 0.34) {
        const fx = -140 + phase / 0.34 * (STAGE.width + 320);
        const fy = 74 + Math.sin(time * 0.8) * 9;
        ctx.strokeStyle = 'rgba(70,44,26,0.8)';
        ctx.lineWidth = 2.6;
        ctx.lineCap = 'round';
        for (let b = 0; b < 4; b += 1) {
          const bx = fx - b * 44 + (b % 2) * 16;
          const by = fy + b * 15 + Math.sin(time * 3 + b) * 3;
          const flap = Math.sin(time * 11 + b * 1.3) * 6;
          ctx.beginPath();
          ctx.moveTo(bx - 11, by - flap);
          ctx.quadraticCurveTo(bx - 4, by + 3, bx, by);
          ctx.quadraticCurveTo(bx + 4, by + 3, bx + 11, by - flap);
          ctx.stroke();
        }
      }
    }
    // Zone weather: leaves shake loose and tumble through the Wild Thicket, and fine dust
    // motes hang and drift in the hot air of Kitchen Row.
    if (zoneIdx === 3) {
      for (let i = 0; i < 13; i += 1) {
        const fall = (i * 131 + time * (34 + (i % 4) * 9)) % (STAGE.horizonY + 90);
        const lx = ((i * 197 + Math.sin(time * 0.9 + i * 2.4) * 34 - metres * 2.2) % (STAGE.width + 60) + STAGE.width + 60) % (STAGE.width + 60) - 30;
        ctx.save();
        ctx.translate(lx, fall - 30);
        ctx.rotate(time * (1.1 + (i % 3) * 0.5) + i);
        ctx.fillStyle = i % 3 ? 'rgba(146,166,84,0.85)' : 'rgba(201,150,62,0.85)';
        ctx.beginPath();
        ctx.ellipse(0, 0, 9, 4.6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    } else if (zoneIdx === 2) {
      ctx.fillStyle = 'rgba(255,226,170,0.5)';
      for (let i = 0; i < 22; i += 1) {
        const mx = ((i * 89 + time * (9 + (i % 5) * 2.6)) % (STAGE.width + 30) + STAGE.width + 30) % (STAGE.width + 30) - 15;
        const my = 60 + ((i * 67 + Math.sin(time * 0.7 + i * 1.9) * 16) % 320);
        ctx.beginPath();
        ctx.arc(mx, my, 1.6 + (i % 3) * 0.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // The rain squall greys the whole sky down while it lasts: sun, clouds and birds
    // all sit behind a sheet of wet blue-grey, deeper the harder it falls.
    if (rainNow > 0) {
      ctx.fillStyle = `rgba(52,62,84,${0.24 * rainNow})`;
      ctx.fillRect(0, 0, STAGE.width, STAGE.horizonY + 4);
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

  // Far backdrop layer, scrolling at the slowest speed of all (1.5 against the hills' 3
  // and 6 and the props' 10), one landmark every 520 px of world. Each zone gets its own
  // silhouettes: a windmill over the Coop Yard, barn and silo over the Hollow, the
  // kitchen's back wall with shelves and hanging pans on Kitchen Row, and a pine tree
  // line with one last windmill in the Thicket.
  function drawBackdrop(art, metres, time, zoneIdx) {
    const spacing = 520;
    const offset = (metres * 1.5) % spacing;
    const base = STAGE.horizonY + 4;
    for (let x = -spacing; x < STAGE.width + spacing; x += spacing) {
      const worldX = Math.floor((metres * 1.5 + x) / spacing);
      const px = x - offset + (worldX % 2) * 60;
      if (zoneIdx === 0) {
        if (worldX % 2 === 0) drawWindmill(px + 90, base, time, 1, art.hill);
        else drawBarnSilhouette(px + 40, base, art.far, false);
      } else if (zoneIdx === 1) {
        drawBarnSilhouette(px + 30, base, art.far, worldX % 2 === 0);
      } else if (zoneIdx === 2) {
        drawKitchenWall(px, base, art, time);
      } else {
        drawTreeLine(px, base, art.far);
        if (worldX % 3 === 0) drawWindmill(px + 330, base, time, 0.62, art.hill);
      }
    }
  }

  function drawWindmill(x, base, time, scale, color) {
    ctx.save();
    ctx.translate(x, base);
    ctx.scale(scale, scale);
    ctx.fillStyle = color;
    // Tapered tower with a little cap, then four blades turning slow on the breeze.
    ctx.beginPath();
    ctx.moveTo(-17, 0);
    ctx.lineTo(-8, -118);
    ctx.lineTo(8, -118);
    ctx.lineTo(17, 0);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-14, -118);
    ctx.lineTo(0, -134);
    ctx.lineTo(14, -118);
    ctx.closePath();
    ctx.fill();
    ctx.save();
    ctx.translate(0, -112);
    ctx.rotate(time * 0.45);
    for (let b = 0; b < 4; b += 1) {
      ctx.save();
      ctx.rotate((b / 4) * Math.PI * 2);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(7, -12);
      ctx.lineTo(7, -52);
      ctx.lineTo(-3, -52);
      ctx.lineTo(-3, -12);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
    ctx.beginPath();
    ctx.arc(0, -112, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawBarnSilhouette(x, base, color, withSilo) {
    ctx.fillStyle = color;
    ctx.fillRect(x, base - 74, 150, 74);
    ctx.beginPath();
    ctx.moveTo(x - 12, base - 74);
    ctx.lineTo(x + 75, base - 112);
    ctx.lineTo(x + 162, base - 74);
    ctx.closePath();
    ctx.fill();
    if (withSilo) {
      ctx.fillRect(x + 178, base - 124, 42, 124);
      ctx.beginPath();
      ctx.arc(x + 199, base - 124, 21, Math.PI, 0);
      ctx.fill();
    }
  }

  // Kitchen Row's back wall: a long shelf line with jars, and pans hanging from a rail,
  // each swaying a breath. Pure silhouette, so it reads as depth behind the sheds.
  function drawKitchenWall(x, base, art, time) {
    ctx.fillStyle = art.far;
    ctx.globalAlpha = 0.75;
    ctx.fillRect(x, base - 128, 300, 10);
    ctx.fillRect(x, base - 84, 300, 8);
    // Jars and bottles standing on the top shelf.
    for (let j = 0; j < 5; j += 1) {
      const jx = x + 22 + j * 56;
      ctx.fillRect(jx, base - 152, 20, 24);
      ctx.fillRect(jx + 5, base - 158, 10, 7);
    }
    ctx.globalAlpha = 1;
    // Hanging pans under the rail: a handle line and an ellipse pan, swaying gently.
    ctx.strokeStyle = art.hill;
    ctx.fillStyle = art.hill;
    for (let p = 0; p < 3; p += 1) {
      const px = x + 52 + p * 96;
      const sway = Math.sin(time * 1.4 + p * 1.9 + x * 0.01) * 3;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(px, base - 76);
      ctx.lineTo(px + sway, base - 48);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(px + sway, base - 36, 17, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = art.far;
      ctx.beginPath();
      ctx.ellipse(px + sway, base - 37, 11, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = art.hill;
    }
  }

  // The Thicket's tree line: overlapping canopy blobs on short trunks, two sizes deep.
  function drawTreeLine(x, base, color) {
    ctx.fillStyle = color;
    for (let t = 0; t < 4; t += 1) {
      const tx = x + t * 118 + (t % 2) * 22;
      const h = 92 + (t % 3) * 24;
      ctx.fillRect(tx + 12, base - 30, 9, 30);
      ctx.beginPath();
      ctx.arc(tx + 16, base - h + 22, 40 - (t % 2) * 7, 0, Math.PI * 2);
      ctx.arc(tx - 14, base - h + 44, 27, 0, Math.PI * 2);
      ctx.arc(tx + 46, base - h + 46, 25, 0, Math.PI * 2);
      ctx.fill();
    }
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

  // Near layer, scrolling at full ground speed: a dense shuffle of small props so no stretch
  // of the run ever looks empty. The variant hash is stable per world slot, so props do not
  // flicker or change identity as they cross the screen.
  function drawGroundProps(metres, zoneIdx) {
    const spacing = 118;
    const base = STAGE.groundY + 52;
    const offset = (metres * 10) % spacing;
    for (let x = -spacing; x < STAGE.width + spacing; x += spacing) {
      const slot = Math.floor((metres * 10 + x) / spacing);
      const px = x - offset;
      const kind = ((slot * 2654435761) >>> 8) % 6;
      if (kind === 0) {
        // Grass tuft with seed heads.
        ctx.strokeStyle = zoneIdx === 3 ? '#5d7040' : '#7a6a34';
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.beginPath();
        for (let b = -2; b <= 2; b += 1) {
          ctx.moveTo(px + b * 5, base + 8);
          ctx.quadraticCurveTo(px + b * 8, base - 12, px + b * 11, base - 22 - Math.abs(b) * -2);
        }
        ctx.stroke();
      } else if (kind === 1) {
        // Wildflowers on thin stems.
        const cols = ['#e9b44c', '#e2703a', '#f3e9d2', '#c95d7b'];
        for (let f = 0; f < 3; f += 1) {
          const fx = px + f * 15 - 12;
          ctx.strokeStyle = '#5d7040';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(fx, base + 8);
          ctx.lineTo(fx + 2, base - 12);
          ctx.stroke();
          ctx.fillStyle = cols[(slot + f) % cols.length];
          ctx.beginPath();
          ctx.arc(fx + 2, base - 15, 4.6, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (kind === 2) {
        // A barrel, banded and shaded.
        ctx.fillStyle = '#8a5f36';
        ctx.beginPath();
        ctx.ellipse(px, base - 8, 17, 21, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#5f4023';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(px, base - 16, 16, 5, 0, 0, Math.PI * 2);
        ctx.ellipse(px, base + 1, 16.4, 5, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else if (kind === 3) {
        // A leaning wooden sign with a painted arrow onward.
        ctx.fillStyle = '#7c5a34';
        ctx.fillRect(px - 3, base - 34, 6, 42);
        ctx.save();
        ctx.translate(px, base - 38);
        ctx.rotate(-0.05);
        ctx.fillStyle = '#9a7443';
        rr(-24, -11, 48, 22, 4);
        ctx.fill();
        ctx.fillStyle = '#fff3d6';
        ctx.beginPath();
        ctx.moveTo(-13, -3);
        ctx.lineTo(7, -3);
        ctx.lineTo(7, -8);
        ctx.lineTo(17, 0);
        ctx.lineTo(7, 8);
        ctx.lineTo(7, 3);
        ctx.lineTo(-13, 3);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else if (kind === 4) {
        // A short fence run, rails and three posts.
        ctx.fillStyle = '#6f4e2c';
        for (let p = 0; p < 3; p += 1) ctx.fillRect(px - 26 + p * 24, base - 30, 7, 38);
        ctx.fillStyle = '#86643c';
        ctx.fillRect(px - 30, base - 26, 66, 6);
        ctx.fillRect(px - 30, base - 12, 66, 6);
      } else {
        // A pumpkin, big in the Hollow, modest elsewhere, with a curling vine.
        const r = zoneIdx === 1 ? 17 : 12;
        ctx.fillStyle = '#d96f26';
        ctx.beginPath();
        ctx.ellipse(px, base - r + 9, r + 5, r, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#b4562f';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(px, base - r + 9, (r + 5) / 2.4, r, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#5d7d3a';
        ctx.beginPath();
        ctx.moveTo(px, base - r * 2 + 8);
        ctx.quadraticCurveTo(px + 9, base - r * 2 - 2, px + 14, base - r * 2 + 5);
        ctx.stroke();
      }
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
    // Distance marker flags every 250 m: a striped pole and a pennant with the count.
    for (const mark of [250, 500, 750]) {
      const mx = TURKEY.x + (mark - metres) * 10;
      if (mx < -70 || mx > STAGE.width + 70) continue;
      ctx.fillStyle = '#5d4630';
      ctx.fillRect(mx, STAGE.groundY - 66, 6, 122);
      ctx.fillStyle = '#e5534b';
      ctx.beginPath();
      ctx.moveTo(mx + 6, STAGE.groundY - 66);
      ctx.lineTo(mx + 46, STAGE.groundY - 54);
      ctx.lineTo(mx + 6, STAGE.groundY - 42);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fff3d6';
      ctx.font = `bold 12px ${FONT_BODY}`;
      ctx.textAlign = 'left';
      ctx.fillText(`${mark}`, mx + 10, STAGE.groundY - 50);
      ctx.fillStyle = 'rgba(28,18,10,0.55)';
      rr(mx - 17, STAGE.groundY + 58, 44, 19, 5);
      ctx.fill();
      ctx.fillStyle = '#ffe9c9';
      ctx.font = `bold 11px ${FONT_BODY}`;
      ctx.fillText(`${mark} m`, mx - 12, STAGE.groundY + 71);
    }
    // Corn Rush signs: a tall board at the start of each stretch, corn painted on it, so
    // a player (and a screenshot) can see the bonus run coming.
    for (const stretch of RUSH.stretches) {
      const sx = TURKEY.x + (stretch.from - metres) * 10;
      if (sx < -190 || sx > STAGE.width + 60) continue;
      ctx.fillStyle = '#5d4630';
      ctx.fillRect(sx, STAGE.groundY - 96, 8, 152);
      ctx.fillRect(sx + 62, STAGE.groundY - 96, 8, 152);
      ctx.fillStyle = '#9a7443';
      rr(sx - 22, STAGE.groundY - 142, 114, 52, 7);
      ctx.fill();
      ctx.strokeStyle = '#5d4023';
      ctx.lineWidth = 3;
      rr(sx - 22, STAGE.groundY - 142, 114, 52, 7);
      ctx.stroke();
      ctx.fillStyle = '#f6c453';
      ctx.beginPath();
      ctx.ellipse(sx + 4, STAGE.groundY - 116, 6, 10, 0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff3d6';
      ctx.font = `bold 15px ${FONT_BODY}`;
      ctx.textAlign = 'left';
      ctx.fillText('CORN', sx + 18, STAGE.groundY - 122);
      ctx.fillText('RUSH', sx + 18, STAGE.groundY - 103);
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

  // The midground: the layer that used to be an empty band of dirt between the horizon
  // and the running line. A darker wash gives it depth, a second low hill line rolls
  // across it, and fence runs, haystacks, bushes and tall grass scroll past at 7x,
  // close enough to feel near, far enough to stay behind the action.
  function drawMidground(art, metres, zoneIdx) {
    const bandTop = STAGE.horizonY + 24;
    const bandBottom = STAGE.groundY - 34;
    ctx.fillStyle = 'rgba(30,16,6,0.22)';
    ctx.fillRect(0, bandTop, STAGE.width, bandBottom - bandTop);
    // A second, nearer hill line across the middle of the band.
    ctx.fillStyle = art.hill;
    ctx.globalAlpha = 0.55;
    ctx.beginPath();
    ctx.moveTo(0, bandTop + 46);
    for (let x = 0; x <= STAGE.width; x += 40) {
      const wx = x + metres * 7;
      ctx.lineTo(x, bandTop + 46 - Math.sin(wx * 0.013 + 4) * 22 - Math.sin(wx * 0.005) * 10);
    }
    ctx.lineTo(STAGE.width, bandBottom);
    ctx.lineTo(0, bandBottom);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
    const base = STAGE.groundY - 40;
    const spacing = 300;
    const offset = (metres * 7) % spacing;
    for (let x = -spacing; x < STAGE.width + spacing; x += spacing) {
      const slot = Math.floor((metres * 7 + x) / spacing);
      const px = x - offset + (slot % 2) * 40;
      const kind = ((slot * 2654435761) >>> 9) % 4;
      if (kind === 0) {
        // A fence run, rails and four posts, silhouetted in the hill colour.
        ctx.fillStyle = art.hill;
        for (let p = 0; p < 4; p += 1) ctx.fillRect(px - 66 + p * 44, base - 52, 10, 52);
        ctx.fillRect(px - 72, base - 46, 154, 8);
        ctx.fillRect(px - 72, base - 26, 154, 8);
      } else if (kind === 1) {
        // A big haystack with a darker ring, the same gold as the bales up close.
        ctx.fillStyle = '#c9930a';
        ctx.globalAlpha = 0.85;
        ctx.beginPath();
        ctx.ellipse(px, base - 34, 72, 46, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#8a6a20';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.ellipse(px, base - 34, 46, 28, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      } else if (kind === 2) {
        // A bush: three overlapping canopy blobs on a short dark trunk.
        ctx.fillStyle = art.hill;
        ctx.fillRect(px - 5, base - 22, 10, 22);
        ctx.beginPath();
        ctx.arc(px, base - 44, 34, 0, Math.PI * 2);
        ctx.arc(px - 30, base - 26, 22, 0, Math.PI * 2);
        ctx.arc(px + 30, base - 26, 22, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Tall grass tufts, swaying a breath, in the darker ground tone.
        ctx.strokeStyle = 'rgba(30,16,6,0.5)';
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        for (let g = -1; g <= 1; g += 1) {
          const gx = px + g * 26;
          const sway = Math.sin(metres * 0.02 + slot + g) * 5;
          ctx.beginPath();
          ctx.moveTo(gx, base + 2);
          ctx.quadraticCurveTo(gx + sway, base - 26, gx + sway * 1.6, base - 44 - Math.abs(g) * -6);
          ctx.stroke();
        }
      }
    }
    // A grass silhouette strip right above the running line, so the ground the
    // turkey runs on reads as the front of a field, not a flat board.
    ctx.fillStyle = 'rgba(30,16,6,0.35)';
    for (let x = 0; x < STAGE.width; x += 26) {
      const h = 10 + ((x * 7919) % 13);
      ctx.beginPath();
      ctx.moveTo(x, STAGE.groundY + 2);
      ctx.lineTo(x + 6, STAGE.groundY - h);
      ctx.lineTo(x + 12, STAGE.groundY + 2);
      ctx.closePath();
      ctx.fill();
    }
    void zoneIdx;
  }

  // Long shadows in the golden-hour finale: as the sun sinks, every runner and hazard
  // drags a soft shadow off to the left, stretching with the depth of the sunset.
  function drawLongShadows(state, world) {
    if (goldenNow <= 0.03) return;
    ctx.fillStyle = `rgba(46,20,8,${0.3 * goldenNow})`;
    const stretch = 26 + goldenNow * 120;
    const shadow = (cx, w) => {
      ctx.beginPath();
      ctx.ellipse(cx - stretch * 0.4, STAGE.groundY + 62, w + stretch, 7, 0, 0, Math.PI * 2);
      ctx.fill();
    };
    for (const h of world.hazards) if (h.active && h.kind !== HAZ_KNIFE) shadow(h.x + h.w / 2, h.w * 0.42);
    shadow(TURKEY.x - state.farmer.gap - FARMER.width / 2, 30);
    shadow(TURKEY.x + 43, 34);
  }

  // Fireflies in the last metres before the gate: drifting points of light that pulse
  // and wander, the Thicket waking up for the evening as Penny arrives.
  function drawFireflies(state) {
    if (state.metres < 820) return;
    const fadeIn = Math.min(1, (state.metres - 820) / 60);
    for (let i = 0; i < 14; i += 1) {
      const fx = ((i * 173 + Math.sin(state.time * 0.5 + i * 2.3) * 36) % (STAGE.width + 40) + STAGE.width + 40) % (STAGE.width + 40) - 20;
      const fy = 356 + ((i * 67) % 210) + Math.cos(state.time * 0.7 + i * 1.7) * 16;
      const pulse = 0.3 + 0.7 * Math.abs(Math.sin(state.time * 1.6 + i * 1.35));
      ctx.fillStyle = `rgba(255,233,138,${0.75 * pulse * fadeIn})`;
      ctx.beginPath();
      ctx.arc(fx, fy, 2.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(255,233,138,${0.16 * pulse * fadeIn})`;
      ctx.beginPath();
      ctx.arc(fx, fy, 7.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Rain on the ground: puddles sitting in the dirt at stable world slots while the
  // squall lasts, each with splash rings ticking outward where the drops land. When
  // Penny runs through the wet stretch on the ground, her own feet kick up spray.
  function drawRainPuddles(state) {
    if (rainNow <= 0.02) return;
    const spacing = 230;
    const base = STAGE.groundY + 50;
    const offset = (state.metres * 10) % spacing;
    for (let x = -spacing; x < STAGE.width + spacing; x += spacing) {
      const slot = Math.floor((state.metres * 10 + x) / spacing);
      const hash = ((slot * 2654435761) >>> 8) % 5;
      if (hash === 0) continue;
      const px = x - offset + hash * 17;
      const w = 30 + hash * 8;
      ctx.fillStyle = `rgba(196,220,244,${0.32 * rainNow})`;
      ctx.beginPath();
      ctx.ellipse(px, base, w, 6.5, 0, 0, Math.PI * 2);
      ctx.fill();
      // Splash rings: two per puddle, phased apart, growing and fading.
      for (let r = 0; r < 2; r += 1) {
        const phase = (state.time * 1.5 + (slot % 7) * 0.31 + r * 0.5) % 1;
        ctx.strokeStyle = `rgba(220,236,252,${0.55 * (1 - phase) * rainNow})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.ellipse(px + (r - 0.5) * w * 0.7, base, 3 + phase * 11, (3 + phase * 11) * 0.32, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    // Spray at Penny's feet while she runs through the rain on the ground.
    if (rainNow > 0.2 && state.turkey.jumps === 0 && !state.over) {
      ctx.fillStyle = `rgba(220,236,252,${0.7 * rainNow})`;
      for (let s = 0; s < 4; s += 1) {
        const phase = (state.time * 5 + s * 0.25) % 1;
        const sx = TURKEY.x + 14 + s * 16 + phase * 7;
        const sy = STAGE.groundY + 58 - phase * 13;
        ctx.beginPath();
        ctx.arc(sx, sy, 2.1 * (1 - phase) + 0.7, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Rain in the air: diagonal streaks slanting down against the run, their count and
  // strength following the squall's fade, drawn over the world but under the HUD.
  function drawRainStreaks(state) {
    if (rainNow <= 0.02) return;
    const n = Math.floor(120 * rainNow);
    ctx.strokeStyle = `rgba(203,224,248,${0.55 * rainNow})`;
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < n; i += 1) {
      const fall = 900 + (i % 5) * 60;
      const drift = 260 + (i % 3) * 40;
      const rx = (STAGE.width + 60) - ((i * 173 + state.time * drift) % (STAGE.width + 120));
      const ry = ((i * 269 + state.time * fall) % (STAGE.height + 60)) - 30;
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 6, ry + 17);
    }
    ctx.stroke();
  }

  function drawTurkey(state) {
    const t = state.turkey;
    const ducking = t.ducking && t.jumps === 0;
    const x = TURKEY.x;
    const y = t.y;
    const blink = t.invulnerable > 0 && Math.floor(state.time * 14) % 2 === 0;
    ctx.save();
    // Penny reads bigger than her collision box: the whole bird is drawn 1.22x
    // around her feet, so she stays planted on the running line while filling
    // more of the frame. The hitbox never changes, only the picture does.
    ctx.translate(x + 43, y + TURKEY.height);
    ctx.scale(1.22, 1.22);
    ctx.translate(-(x + 43), -(y + TURKEY.height));
    if (blink) ctx.globalAlpha = 0.35;
    if (state.glide > 0) {
      // Gliding on the Golden Feather: a warm glow around Penny and a trail of gold
      // sparkles streaming behind her, denser the fresher the feather.
      const glow = ctx.createRadialGradient(x + 46, y + 34, 8, x + 46, y + 34, 92);
      glow.addColorStop(0, 'rgba(255,217,77,0.4)');
      glow.addColorStop(1, 'rgba(255,217,77,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(x - 60, y - 60, 220, 190);
      ctx.fillStyle = '#ffd94d';
      for (let s = 0; s < 12; s += 1) {
        const back = ((state.time * 300 + s * 23) % 150);
        const sx = x + 30 - back;
        const sy = y + 40 + Math.sin(state.time * 9 + s * 1.7) * 13 - back * 0.08;
        ctx.globalAlpha = (blink ? 0.35 : 1) * (1 - back / 150) * 0.9;
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(state.time * 3 + s);
        ctx.fillRect(-3.4, -1.2, 6.8, 2.4);
        ctx.fillRect(-1.2, -3.4, 2.4, 6.8);
        ctx.restore();
      }
      ctx.globalAlpha = blink ? 0.35 : 1;
    }
    // Caught and netted, Penny no longer runs: she sits on the dirt with her legs tucked
    // out in front of her while the net settles (drawCaughtNet draws the net itself).
    const sitting = state.over && !state.escaped;
    const legSwing = Math.sin(t.runPhase) * (t.jumps === 0 ? 13 : 3);
    ctx.strokeStyle = '#e08a2e';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (sitting) {
      ctx.moveTo(x + 34, y + TURKEY.height - 2);
      ctx.lineTo(x + 16, y + TURKEY.height + 9);
      ctx.moveTo(x + 56, y + TURKEY.height - 2);
      ctx.lineTo(x + 74, y + TURKEY.height + 9);
    } else {
      ctx.moveTo(x + 34, y + TURKEY.height - 4);
      ctx.lineTo(x + 30 + legSwing, y + TURKEY.height + 13);
      ctx.moveTo(x + 56, y + TURKEY.height - 4);
      ctx.lineTo(x + 60 - legSwing, y + TURKEY.height + 13);
    }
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
    // Body. A sitting Penny slumps a few pixels lower on her tail feathers.
    const slump = sitting ? 7 : 0;
    ctx.fillStyle = '#8a5230';
    ctx.beginPath();
    ctx.ellipse(x + 46, y + 38 + slump, 34, ducking ? 19 : 25, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#a06438';
    ctx.beginPath();
    ctx.ellipse(x + 50, y + 42 + slump, 24, 15, 0, 0, Math.PI * 2);
    ctx.fill();
    // Wing: a run-cycle flap on the ground (two beats per stride), flapping harder airborne.
    // Gliding, both wings spread wide and hold, riding the feather's lift.
    const wingLift = t.jumps > 0
      ? Math.sin(state.time * 26) * 10
      : Math.sin(t.runPhase * 2) * 6 + Math.sin(t.runPhase) * 2;
    if (state.glide > 0) {
      const spread = Math.sin(state.time * 7) * 3;
      ctx.fillStyle = '#6f4525';
      ctx.beginPath();
      ctx.ellipse(x + 30, y + 20 + spread * 0.3, 27, 10, -0.95, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(x + 58, y + 16 - spread * 0.3, 24, 9, -0.55, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#7d5130';
      ctx.beginPath();
      ctx.ellipse(x + 34, y + 24 + spread * 0.3, 17, 7, -0.9, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = '#6f4525';
      ctx.beginPath();
      ctx.ellipse(x + 42, y + 36 + wingLift * 0.3, 19, 10, -0.5 - wingLift * 0.05, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#7d5130';
      ctx.beginPath();
      ctx.ellipse(x + 38, y + 40 + wingLift * 0.3, 13, 7, -0.4 - wingLift * 0.05, 0, Math.PI * 2);
      ctx.fill();
    }
    // Her lucky red scarf: a band at the neck and a tail that streams and flutters behind
    // her, harder the faster she runs, hardest of all mid-dash.
    const speedF = Math.min(2.2, (state.speed / TURKEY.runSpeed) * (state.dash > 0 ? DASH.speedFactor : 1));
    ctx.strokeStyle = '#d94f30';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x + 66, y + 26);
    for (let s = 1; s <= 3; s += 1) {
      const sx = x + 66 - s * 11;
      const sy = y + 26 + Math.sin(state.time * 15 - s * 1.1) * (2.5 + speedF * 3.4) + s * 1.6;
      ctx.lineTo(sx, sy);
    }
    ctx.stroke();
    ctx.strokeStyle = '#e2703a';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(x + 64, y + 23);
    ctx.lineTo(x + 44, y + 21 + Math.sin(state.time * 15 - 2.2) * (2 + speedF * 3));
    ctx.stroke();
    // Mid-dash the air itself streaks past her: three pale speed lines behind the bird.
    if (state.dash > 0) {
      ctx.strokeStyle = 'rgba(255,243,214,0.75)';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      for (let s = 0; s < 3; s += 1) {
        const ly = y + 18 + s * 16;
        const len = 34 + s * 12;
        const off = (state.time * 900 + s * 53) % 60;
        ctx.beginPath();
        ctx.moveTo(x - 18 - off, ly);
        ctx.lineTo(x - 18 - off - len, ly);
        ctx.stroke();
      }
    }
    // Neck and head. A sitting Penny's head droops toward her chest.
    const headY = y + (ducking ? 26 : sitting ? 16 : 8);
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
    // Eye, wide with determination. Netted and dizzy, it turns into a spiral, with
    // little stars circling her head for good measure.
    if (sitting && state.overTime > 0.55) {
      ctx.strokeStyle = '#1c1710';
      ctx.lineWidth = 1.8;
      drawSpiral(x + 86, headY + 2, 5.5, 2.2);
      ctx.fillStyle = '#ffd94d';
      for (let s = 0; s < 3; s += 1) {
        const a = state.time * 3.2 + s * 2.1;
        const sx = x + 84 + Math.cos(a) * 25;
        const sy = headY - 4 + Math.sin(a) * 9;
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(a);
        ctx.fillRect(-3.6, -1.3, 7.2, 2.6);
        ctx.fillRect(-1.3, -3.6, 2.6, 7.2);
        ctx.restore();
      }
    } else {
      ctx.fillStyle = '#1c1710';
      ctx.beginPath();
      ctx.arc(x + 86, headY + 2, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    // Squawk bubble after a close call: pops in, wobbles, and fades with squawkTime.
    if (state.squawkTime > 0) {
      const pop = Math.min(1, (1.15 - state.squawkTime) / 0.12 + 0.25);
      const bx = x + 118;
      const by = headY - 34 + Math.sin(state.time * 9) * 2;
      ctx.save();
      ctx.globalAlpha = Math.min(1, state.squawkTime * 2.4) * (blink ? 0.35 : 1);
      ctx.translate(bx, by);
      ctx.scale(pop, pop);
      ctx.fillStyle = '#fffaf0';
      ctx.beginPath();
      ctx.ellipse(0, 0, 52, 21, -0.06, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-30, 14);
      ctx.lineTo(-44, 30);
      ctx.lineTo(-14, 19);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#a03d2a';
      ctx.font = `bold ${state.squawkText.length > 8 ? 12.5 : 15}px ${FONT_BODY}`;
      ctx.textAlign = 'center';
      ctx.fillText(state.squawkText, 0, 5);
      ctx.restore();
    }
    ctx.restore();
  }

  // The caught sequence: Bramble's net falls out of the sky over Penny, lands with a
  // little bounce, and settles draped over her while she sits dizzy underneath.
  function easeOutBounce(t) {
    if (t < 1 / 2.75) return 7.5625 * t * t;
    if (t < 2 / 2.75) { const u = t - 1.5 / 2.75; return 7.5625 * u * u + 0.75; }
    if (t < 2.5 / 2.75) { const u = t - 2.25 / 2.75; return 7.5625 * u * u + 0.9375; }
    const u = t - 2.625 / 2.75;
    return 7.5625 * u * u + 0.984375;
  }

  function drawCaughtNet(state) {
    if (!state.over || state.escaped) return;
    const t = state.turkey;
    const cx = TURKEY.x + 43;
    const groundLine = STAGE.groundY + 58;
    const p = Math.min(1, state.overTime / 0.55);
    const drop = (1 - easeOutBounce(p)) * 300;
    const topY = groundLine - 118 - drop;
    ctx.save();
    // The rope still runs up out of frame while the net is falling.
    ctx.strokeStyle = 'rgba(120,90,55,0.85)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx, topY - 6);
    ctx.lineTo(cx, topY - 6 - Math.max(0, drop));
    ctx.stroke();
    // The draped net: a bell of mesh over Penny, weighted at the hem.
    ctx.strokeStyle = 'rgba(238,238,226,0.92)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, topY);
    ctx.quadraticCurveTo(cx - 62, topY + 52, cx - 58, groundLine);
    ctx.lineTo(cx + 58, groundLine);
    ctx.quadraticCurveTo(cx + 62, topY + 52, cx, topY);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(238,238,226,0.45)';
    for (let i = -3; i <= 3; i += 1) {
      ctx.beginPath();
      ctx.moveTo(cx + i * 8, topY + 4);
      ctx.quadraticCurveTo(cx + i * 17, topY + 58, cx + i * 15, groundLine);
      ctx.stroke();
    }
    for (let j = 1; j <= 3; j += 1) {
      const yy = topY + j * 27;
      const half = 20 + j * 13;
      ctx.beginPath();
      ctx.moveTo(cx - half, yy);
      ctx.quadraticCurveTo(cx, yy + 9, cx + half, yy);
      ctx.stroke();
    }
    ctx.fillStyle = '#8a6a42';
    for (let i = -3; i <= 3; i += 1) {
      ctx.beginPath();
      ctx.arc(cx + i * 16.5, groundLine + 2, 3.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    void t;
  }

  // Fireworks over the Freedom Gate for an escaped Penny: three shells on a looping
  // cycle, each bursting into rays and falling sparks, so the celebration never sits
  // still and a screenshot catches bursts mid-air.
  function drawFireworks(state) {
    const shells = [
      { x: 168, y: 128, color: '#ffd94d' },
      { x: 640, y: 84, color: '#e5534b' },
      { x: 1112, y: 122, color: '#7ec850' },
      { x: 392, y: 66, color: '#f3e9d2' },
      { x: 902, y: 62, color: '#e9b44c' },
    ];
    const cycle = 1.9;
    shells.forEach((shell, i) => {
      const local = (state.overTime + i * 0.47) % cycle;
      if (local > 1.15) return;
      const p = local / 1.15;
      const cy = shell.y - Math.sin(p * Math.PI) * 16 + p * p * 26;
      const radius = 12 + easeOutBounce(Math.min(1, p * 1.15)) * 96;
      ctx.save();
      ctx.globalAlpha = (1 - p) * 0.95;
      ctx.strokeStyle = shell.color;
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      for (let r = 0; r < 12; r += 1) {
        const a = (r / 10) * Math.PI * 2 + i * 0.6;
        ctx.beginPath();
        ctx.moveTo(shell.x + Math.cos(a) * radius * 0.36, cy + Math.sin(a) * radius * 0.36);
        ctx.lineTo(shell.x + Math.cos(a) * radius, cy + Math.sin(a) * radius);
        ctx.stroke();
        ctx.fillStyle = shell.color;
        ctx.beginPath();
        ctx.arc(shell.x + Math.cos(a) * radius * 1.12, cy + Math.sin(a) * radius * 1.12 + p * 14, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#fff6c9';
      ctx.beginPath();
      ctx.arc(shell.x, cy, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  }

  function drawFarmer(state) {
    const f = state.farmer;
    const x = TURKEY.x - f.gap - FARMER.width;
    const base = STAGE.groundY + 56;
    const riding = state.scooter === 'ride' || state.scooter === 'sputter';
    const sputtering = state.scooter === 'sputter';
    // On the scooter there is no running bob, just engine vibration through the frame.
    const bob = f.mode === 'stumble' ? 0 : riding ? Math.sin(state.time * 30) * 1.3 : Math.abs(Math.sin(state.time * 9)) * 6;
    const y = base - FARMER.height - bob;
    ctx.save();
    // Bramble reads bigger too: 1.18x around his boots, so the chase feels close
    // without his catch range ever changing.
    ctx.translate(x + 37, base);
    ctx.scale(1.18, 1.18);
    ctx.translate(-(x + 37), -base);
    if (f.mode === 'search') ctx.globalAlpha = 0.92;
    if (riding) {
      // The scooter, drawn under him: exhaust puffs trailing the rear wheel (grey and
      // healthy while it runs, dark and ragged while it sputters), two wheels, a deck,
      // and a little front cowl he leans over. His own scarf streams behind him.
      const jx = sputtering ? Math.sin(state.time * 44) * 1.6 : 0;
      for (let d = 0; d < 3; d += 1) {
        const dp = (state.time * 1.8 + d / 3) % 1;
        ctx.fillStyle = sputtering
          ? `rgba(88,82,78,${0.5 * (1 - dp)})`
          : `rgba(224,224,218,${0.42 * (1 - dp)})`;
        ctx.beginPath();
        ctx.ellipse(x - 4 - dp * 36 + jx, base - 14 - dp * 20, (sputtering ? 9 : 6) + dp * 13, (sputtering ? 7 : 5) + dp * 9, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = '#3f4750';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      for (const wx of [x + 10, x + 64]) {
        ctx.beginPath();
        ctx.arc(wx + jx, base - 11, 11, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(wx + jx, base - 11);
        ctx.lineTo(wx + jx + Math.cos(state.time * 9) * 8, base - 11 + Math.sin(state.time * 9) * 8);
        ctx.stroke();
      }
      ctx.fillStyle = '#7a8a99';
      ctx.beginPath();
      ctx.moveTo(x + 8 + jx, base - 20);
      ctx.lineTo(x + 66 + jx, base - 20);
      ctx.lineTo(x + 70 + jx, base - 52);
      ctx.lineTo(x + 56 + jx, base - 56);
      ctx.lineTo(x + 50 + jx, base - 24);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#93a5b5';
      ctx.fillRect(x + 55 + jx, base - 62, 17, 9);
      // His scarf, blue against Penny's red, flapping hard in the slipstream.
      ctx.strokeStyle = '#3a6ea5';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(x + 30, y + 26);
      for (let s = 1; s <= 3; s += 1) {
        ctx.lineTo(x + 30 - s * 12, y + 26 + Math.sin(state.time * 16 - s * 1.2) * 4.4 + s * 1.4);
      }
      ctx.stroke();
    }
    // Legs in overalls, pumping. On the scooter they rest bent on the deck instead.
    const stride = Math.sin(state.time * 9) * 15;
    ctx.strokeStyle = '#3a4d6b';
    ctx.lineWidth = 13;
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (riding) {
      ctx.moveTo(x + 28, y + 84);
      ctx.lineTo(x + 32, base - 26);
      ctx.moveTo(x + 50, y + 84);
      ctx.lineTo(x + 58, base - 26);
    } else {
      ctx.moveTo(x + 28, y + 84);
      ctx.lineTo(x + 22 + stride, base - 2);
      ctx.moveTo(x + 50, y + 84);
      ctx.lineTo(x + 56 - stride, base - 2);
    }
    ctx.stroke();
    // Boots.
    ctx.fillStyle = '#4e2e20';
    if (riding) {
      ctx.fillRect(x + 22, base - 30, 20, 8);
      ctx.fillRect(x + 48, base - 30, 20, 8);
    } else {
      ctx.fillRect(x + 12 + stride, base - 8, 20, 8);
      ctx.fillRect(x + 46 - stride, base - 8, 20, 8);
    }
    // Torso: plaid shirt and overall bib.
    ctx.fillStyle = '#b4462f';
    rr(x + 12, y + 30, 52, 58, 9);
    ctx.fill();
    ctx.fillStyle = '#3a4d6b';
    ctx.fillRect(x + 24, y + 52, 28, 36);
    // Dust puffs kick up at his boots while he lunges, three soft clouds trailing him.
    if (f.mode === 'lunge') {
      for (let d = 0; d < 3; d += 1) {
        const dp = ((state.time * 2.6 + d / 3) % 1);
        ctx.fillStyle = `rgba(196,164,110,${0.4 * (1 - dp)})`;
        ctx.beginPath();
        ctx.ellipse(x + 26 - dp * 34, base - 4 - dp * 13, 9 + dp * 13, 6 + dp * 8, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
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
      // The net swings on its handle: a wide hopeful arc while chasing, snapped forward
      // and trembling at the end of a lunge.
      const swing = f.mode === 'lunge'
        ? -0.5 + Math.sin(state.time * 34) * 0.07
        : Math.sin(state.time * 4.6) * 0.42;
      const hx = nx + Math.cos(swing - 0.7) * 26;
      const hy = ny + Math.sin(swing - 0.7) * 26;
      ctx.strokeStyle = '#8a6a42';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(nx, ny);
      ctx.lineTo(hx, hy);
      ctx.stroke();
      const cx2 = hx + Math.cos(swing) * 17;
      const cy2 = hy + Math.sin(swing) * 17;
      ctx.save();
      ctx.translate(cx2, cy2);
      ctx.rotate(swing + 0.5);
      ctx.strokeStyle = 'rgba(240,240,230,0.9)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, 22, 15, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(240,240,230,0.4)';
      ctx.beginPath();
      ctx.moveTo(-22, 0);
      ctx.lineTo(22, 0);
      ctx.moveTo(0, -15);
      ctx.lineTo(0, 15);
      ctx.stroke();
      ctx.restore();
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
    // Hazards read bigger than their hitboxes, 1.15x around their base, so an oven
    // or a fence looms in the frame while the collision box stays forgiving.
    ctx.translate(h.x + h.w / 2, h.y + h.h);
    ctx.scale(1.15, 1.15);
    ctx.translate(-(h.x + h.w / 2), -(h.y + h.h));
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
    if (p.letter) {
      // A GOBBLE tile: a glowing wooden letter block, gold halo pulsing, wood grain
      // lines across the face and the letter itself burned in bright.
      ctx.fillStyle = 'rgba(255,217,77,0.30)';
      ctx.beginPath();
      ctx.arc(0, 0, 27 + Math.sin(time * 5 + p.bob) * 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#9a7443';
      rr(-17, -17, 34, 34, 7);
      ctx.fill();
      ctx.strokeStyle = '#5d4023';
      ctx.lineWidth = 3;
      rr(-17, -17, 34, 34, 7);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(93,64,35,0.55)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-12, -6);
      ctx.lineTo(12, -6);
      ctx.moveTo(-12, 8);
      ctx.lineTo(12, 8);
      ctx.stroke();
      ctx.fillStyle = '#ffd94d';
      ctx.font = `bold 22px ${FONT_STACK}`;
      ctx.textAlign = 'center';
      ctx.fillText(LETTERS.word[p.letterIndex] || '?', 0, 8);
      ctx.restore();
      return;
    }
    if (p.feather) {
      // The Golden Feather, drawn big and glowing so it reads at a glance: a pulsing halo,
      // a bright gold plume with a pale quill, and sparkles orbiting it.
      const pulse = 1 + Math.sin(time * 5 + p.bob) * 0.08;
      ctx.fillStyle = 'rgba(255,217,77,0.28)';
      ctx.beginPath();
      ctx.arc(0, 0, 30 * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,236,160,0.5)';
      ctx.beginPath();
      ctx.arc(0, 0, 20 * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.rotate(-0.6 + Math.sin(time * 2.4 + p.bob) * 0.12);
      ctx.fillStyle = '#ffd94d';
      ctx.beginPath();
      ctx.ellipse(0, -4, 9, 20, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f2b53a';
      ctx.beginPath();
      ctx.ellipse(3.5, -2, 5.5, 15, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fff3d6';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(0, 18);
      ctx.lineTo(0, -22);
      ctx.stroke();
      ctx.restore();
      ctx.fillStyle = '#fff6c9';
      for (let s = 0; s < 3; s += 1) {
        const a = time * 2.6 + p.bob + s * 2.1;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 24, Math.sin(a) * 15, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      return;
    }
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
    ctx.fillText(`BEST ${Math.floor(best.score)}`, 1030, 40);
    // The GOBBLE word under the progress bar, one tile per letter: found letters sit
    // on lit wood with a gold edge, the rest wait dim until Penny runs them down.
    if (state.letters) {
      for (let i = 0; i < LETTERS.word.length; i += 1) {
        const lx = 578 + i * 36;
        const found = state.letters[i];
        ctx.fillStyle = found ? '#9a7443' : 'rgba(28,18,10,0.45)';
        rr(lx, 84, 31, 31, 6);
        ctx.fill();
        if (found) {
          ctx.strokeStyle = '#ffd94d';
          ctx.lineWidth = 1.6;
          rr(lx, 84, 31, 31, 6);
          ctx.stroke();
        }
        ctx.fillStyle = found ? '#ffd94d' : 'rgba(255,243,214,0.4)';
        ctx.font = `bold 19px ${FONT_STACK}`;
        ctx.textAlign = 'center';
        ctx.fillText(LETTERS.word[i], lx + 15.5, 107);
      }
      ctx.textAlign = 'left';
    }
    // Combo pill under the score box: the live multiplier, popping each time it grows,
    // with a shrinking bar showing how long the chain has left to live.
    if (state.combo >= 2 && state.comboTimer > 0) {
      const pop = state.comboPop < 0.28 ? 1 + (0.28 - state.comboPop) * 1.1 : 1;
      ctx.save();
      ctx.translate(96, 108);
      ctx.scale(pop, pop);
      ctx.fillStyle = 'rgba(28,18,10,0.6)';
      rr(-78, -20, 156, 40, 11);
      ctx.fill();
      ctx.fillStyle = '#ffd94d';
      ctx.font = `bold 21px ${FONT_BODY}`;
      ctx.textAlign = 'center';
      ctx.fillText(`COMBO x${state.combo}`, 0, 2);
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      rr(-58, 9, 116, 5, 2.5);
      ctx.fill();
      ctx.fillStyle = '#e9b44c';
      rr(-58, 9, Math.max(5, 116 * (state.comboTimer / 2.5)), 5, 2.5);
      ctx.fill();
      ctx.restore();
      ctx.textAlign = 'left';
    }
    // Glide pill beside it while the feather lasts, counting down the untouchable seconds.
    // The glide and dash pills are run information: they hide once the run is over,
    // so they never crowd the end-screen panel's top edge.
    if (!state.over && state.glide > 0) {
      ctx.fillStyle = 'rgba(28,18,10,0.6)';
      rr(196, 88, 168, 40, 11);
      ctx.fill();
      ctx.fillStyle = '#ffd94d';
      ctx.beginPath();
      ctx.ellipse(222, 108, 5.5, 12, -0.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = `bold 19px ${FONT_BODY}`;
      ctx.textAlign = 'left';
      ctx.fillText(`GLIDE ${state.glide.toFixed(1)}s`, 238, 115);
    }
    // Dash pill under the progress bar: gold DASH! while the burst runs, a grey
    // countdown while it recharges, gold DASH READY when it is free to fire.
    if (!state.over) {
      const dashing = state.dash > 0;
      const cooling = !dashing && state.dashCooldown > 0;
      ctx.fillStyle = dashing ? '#e9b44c' : 'rgba(28,18,10,0.6)';
      rr(380, 88, 150, 40, 11);
      ctx.fill();
      if (!dashing && !cooling) {
        ctx.strokeStyle = '#e9b44c';
        ctx.lineWidth = 2;
        rr(380, 88, 150, 40, 11);
        ctx.stroke();
      }
      ctx.fillStyle = dashing ? '#241a10' : '#ffd94d';
      ctx.font = `bold 18px ${FONT_BODY}`;
      ctx.textAlign = 'center';
      ctx.fillText(
        dashing ? 'DASH!' : cooling ? `DASH ${state.dashCooldown.toFixed(1)}s` : 'DASH READY',
        455, 115,
      );
      ctx.textAlign = 'left';
    }
    if (state.bannerTime > 0 && state.banner) {
      // The banner slides down into place over the first third of a second, holds, then
      // fades in its last half second. Zone changes announce themselves the same way.
      const dur = state.bannerDur || 2.2;
      const elapsed = dur - state.bannerTime;
      const slide = Math.min(1, elapsed / 0.32);
      const ease = 1 - (1 - slide) * (1 - slide);
      const by = 92 - (1 - ease) * 64;
      ctx.globalAlpha = Math.min(1, state.bannerTime * 2, slide + 0.15);
      ctx.fillStyle = 'rgba(28,18,10,0.6)';
      ctx.font = `bold 21px ${FONT_STACK}`;
      const w = ctx.measureText(state.banner).width + 190;
      rr((STAGE.width - w) / 2, by, w, 46, 12);
      ctx.fill();
      ctx.fillStyle = '#e9b44c';
      rr((STAGE.width - w) / 2, by, w, 5, 3);
      ctx.fill();
      ctx.fillStyle = '#ffe9c9';
      ctx.textAlign = 'center';
      ctx.fillText(state.banner, STAGE.width / 2, by + 30);
      ctx.globalAlpha = 1;
      ctx.textAlign = 'left';
    }
    // The speaker button in the top right corner: a real click target (input.js hit
    // tests the same MUTE_BUTTON box), waves when sound is on, crossed when muted.
    const mb = MUTE_BUTTON;
    ctx.fillStyle = 'rgba(28,18,10,0.55)';
    rr(mb.x, mb.y, mb.w, mb.h, 12);
    ctx.fill();
    ctx.fillStyle = mutedNow ? 'rgba(255,243,214,0.45)' : '#fff3d6';
    ctx.beginPath();
    ctx.moveTo(mb.x + 13, mb.y + 22);
    ctx.lineTo(mb.x + 21, mb.y + 22);
    ctx.lineTo(mb.x + 30, mb.y + 14);
    ctx.lineTo(mb.x + 30, mb.y + 40);
    ctx.lineTo(mb.x + 21, mb.y + 32);
    ctx.lineTo(mb.x + 13, mb.y + 32);
    ctx.closePath();
    ctx.fill();
    if (mutedNow) {
      ctx.strokeStyle = '#e5534b';
      ctx.lineWidth = 3.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(mb.x + 36, mb.y + 20);
      ctx.lineTo(mb.x + 46, mb.y + 34);
      ctx.moveTo(mb.x + 46, mb.y + 20);
      ctx.lineTo(mb.x + 36, mb.y + 34);
      ctx.stroke();
    } else {
      ctx.strokeStyle = '#fff3d6';
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      for (let wI = 0; wI < 2; wI += 1) {
        ctx.beginPath();
        ctx.arc(mb.x + 33, mb.y + 27, 6 + wI * 6, -0.9, 0.9);
        ctx.stroke();
      }
    }
  }

  function panel(w, h, cx = STAGE.width / 2, cy = STAGE.height / 2, alpha = 0.78) {
    ctx.fillStyle = `rgba(26,16,8,${alpha})`;
    rr(cx - w / 2, cy - h / 2, w, h, 22);
    ctx.fill();
    ctx.strokeStyle = '#e9b44c';
    ctx.lineWidth = 3;
    rr(cx - w / 2, cy - h / 2, w, h, 22);
    ctx.stroke();
  }

  function drawTitle(state, best) {
    // The panel is smaller and more see-through than it used to be, and it sits a
    // little high: the yard lives around it, Penny leaps at its lower left corner
    // and Bramble chases at the left edge, so the title frame is a scene first
    // and a menu second. The title itself stays big and gold.
    panel(680, 360, STAGE.width / 2, 336, 0.62);
    const peekBob = Math.sin(state.time * 1.6) * 4;
    const baleX = 1128;
    const baleBase = STAGE.groundY + 58;
    ctx.fillStyle = '#e8b48a';
    ctx.beginPath();
    ctx.arc(baleX, baleBase - 96 + peekBob, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1c1710';
    ctx.beginPath();
    ctx.arc(baleX - 7, baleBase - 98 + peekBob, 2.4, 0, Math.PI * 2);
    ctx.arc(baleX + 5, baleBase - 98 + peekBob, 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#5d4630';
    ctx.beginPath();
    ctx.ellipse(baleX - 1, baleBase - 86 + peekBob, 12, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e9b44c';
    ctx.fillRect(baleX - 26, baleBase - 108 + peekBob, 52, 7);
    ctx.fillRect(baleX - 13, baleBase - 121 + peekBob, 27, 14);
    ctx.fillStyle = '#d9a441';
    ctx.beginPath();
    ctx.ellipse(baleX, baleBase - 34, 62, 40, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#a8742a';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(baleX, baleBase - 34, 40, 26, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd94d';
    ctx.font = `bold 64px ${FONT_STACK}`;
    ctx.fillText('GOBBLE RUN', STAGE.width / 2, 246);
    ctx.fillStyle = '#ffe9c9';
    ctx.font = `italic 25px ${FONT_STACK}`;
    ctx.fillText('The Great Coop Breakout', STAGE.width / 2, 284);
    ctx.fillStyle = '#e9b44c';
    ctx.font = `bold 14px ${FONT_BODY}`;
    ctx.fillText('v7 - Dash & Depth Edition', STAGE.width / 2, 310);
    ctx.fillStyle = '#ffe9c9';
    ctx.font = `18px ${FONT_BODY}`;
    ctx.fillText('Penny has one hour before she becomes Thanksgiving dinner.', STAGE.width / 2, 338);
    ctx.fillText('Sprint 1,000 m past Farmer Bramble, his ovens and his falling knives,', STAGE.width / 2, 362);
    ctx.fillText('and slip through the Freedom Gate into the Wild Thicket.', STAGE.width / 2, 386);
    ctx.fillStyle = '#f6c453';
    ctx.font = `bold 15px ${FONT_BODY}`;
    ctx.fillText('SPACE jump x2  ·  DOWN duck  ·  SHIFT dash  ·  P pause  ·  M mute  ·  CLICK confirm', STAGE.width / 2, 418);
    ctx.fillStyle = '#fff3d6';
    ctx.font = `bold 24px ${FONT_BODY}`;
    // A gentle blink, slow enough to read as an invitation rather than an alarm.
    ctx.globalAlpha = 0.675 + Math.sin(state.time * 2.4) * 0.325;
    ctx.fillText('PRESS SPACE TO RUN', STAGE.width / 2, 456);
    ctx.globalAlpha = 1;
    if (best.score > 0) {
      ctx.font = `16px ${FONT_BODY}`;
      ctx.fillText(`BEST ${Math.floor(best.score)}  ·  ${Math.floor(best.metres)} m  ·  GRADE ${best.grade}`, STAGE.width / 2, 488);
    }
    ctx.textAlign = 'left';
  }

  function drawOver(state, best) {
    // An escaped Penny celebrates centre stage. A caught Penny sits in her net at the
    // left of the frame, so her panel shifts right to leave the net, the farmer and the
    // dizzy bird in plain view beside it. The panel is smaller and more see-through
    // than it used to be, so the celebration (or the comic catch) shows around it.
    const cx = state.escaped ? STAGE.width / 2 : 824;
    panel(700, 480, cx, 354, 0.66);
    ctx.textAlign = 'center';
    if (state.escaped) {
      ctx.fillStyle = '#ffd94d';
      ctx.font = `bold 52px ${FONT_STACK}`;
      ctx.fillText('PARDONED!', cx, 198);
      ctx.fillStyle = '#ffe9c9';
      ctx.font = `21px ${FONT_BODY}`;
      ctx.fillText('Penny bursts through the Freedom Gate and vanishes into the Thicket.', cx, 344);
      ctx.fillText('No roast, no gravy, just tall grass and glory.', cx, 372);
    } else {
      ctx.fillStyle = '#e5534b';
      ctx.font = `bold 52px ${FONT_STACK}`;
      ctx.fillText('CAUGHT!', cx, 198);
      ctx.fillStyle = '#ffe9c9';
      ctx.font = `21px ${FONT_BODY}`;
      ctx.fillText(`Farmer Bramble nets Penny at ${Math.floor(state.metres)} m, so close to freedom.`, cx, 344);
      ctx.fillText('The oven is lit, but there is always one more breakout...', cx, 372);
    }
    // The Gobble Grade, stamped big and tilted under the headline: a double ring seal in
    // gold for an S, silver for an A, bronze for a B, plain parchment for a C.
    const grade = gobbleGrade(state);
    const sealColor = grade === 'S' ? '#ffd94d' : grade === 'A' ? '#d7dce4' : grade === 'B' ? '#d98a4a' : '#cbb894';
    ctx.save();
    ctx.translate(cx, 272);
    ctx.rotate(-0.13);
    ctx.strokeStyle = sealColor;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, 0, 52, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 43, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = sealColor;
    ctx.font = `bold 44px ${FONT_STACK}`;
    ctx.fillText(grade, 0, 10);
    ctx.font = `bold 10.5px ${FONT_BODY}`;
    ctx.fillText('GOBBLE GRADE', 0, 30);
    ctx.restore();
    // The score breakdown, two columns of honest bookkeeping: where every point came from.
    const lines = [
      [`Distance, ${Math.floor(state.metres)} m`, `+${Math.floor(state.metres * SCORE.perMetre)}`],
      [`Corn, ${state.corn} cobs`, `+${state.cornScore}`],
      [`Close calls, ${state.closeCalls}`, `+${state.closeCalls * SCORE.closeCall}`],
      [`Best combo`, `x${state.comboBest}`],
      [`Corn Rush, ${state.rushClears} clear`, `+${state.rushScore}`],
      [`TOTAL SCORE`, `${Math.floor(state.score)}`],
    ];
    ctx.font = `18px ${FONT_BODY}`;
    lines.forEach(([label, value], i) => {
      const colX = i < 3 ? cx - 310 : cx + 60;
      const y = 414 + (i % 3) * 28;
      const last = i === lines.length - 1;
      ctx.fillStyle = last ? '#ffd94d' : '#ffe9c9';
      if (last) ctx.font = `bold 19px ${FONT_BODY}`;
      ctx.textAlign = 'left';
      ctx.fillText(label, colX, y);
      ctx.textAlign = 'right';
      ctx.fillText(value, colX + 250, y);
      if (last) ctx.font = `18px ${FONT_BODY}`;
    });
    // Which GOBBLE letters she found, spelled out under the breakdown: found letters
    // in gold, the missing ones ghosted, and the bonus named when the word is whole.
    ctx.textAlign = 'center';
    ctx.font = `bold 13px ${FONT_BODY}`;
    ctx.fillStyle = 'rgba(255,233,201,0.65)';
    ctx.fillText(state.gobbleScore > 0 ? `FULL GOBBLE! +${state.gobbleScore}` : 'GOBBLE LETTERS', cx, 506);
    ctx.font = `bold 25px ${FONT_STACK}`;
    const letterStep = 30;
    const letterStart = cx - ((LETTERS.word.length - 1) * letterStep) / 2;
    for (let i = 0; i < LETTERS.word.length; i += 1) {
      ctx.fillStyle = state.letters && state.letters[i] ? '#ffd94d' : 'rgba(255,243,214,0.30)';
      ctx.fillText(LETTERS.word[i], letterStart + i * letterStep, 532);
    }
    ctx.fillStyle = '#fff3d6';
    ctx.font = `15px ${FONT_BODY}`;
    if (best.score > 0) {
      ctx.fillText(`BEST ${Math.floor(best.score)}  ·  ${Math.floor(best.metres)} m  ·  GRADE ${best.grade}`, cx, 560);
    }
    // The NEW BEST stamp, slammed on at a tilt beside the headline when this very run
    // just rewrote the session record: red ink, double border, no mistaking it.
    if (best.fresh) {
      ctx.save();
      ctx.translate(cx + 258, 172);
      ctx.rotate(-0.16);
      ctx.strokeStyle = '#e5534b';
      ctx.lineWidth = 4;
      rr(-88, -25, 176, 50, 9);
      ctx.stroke();
      ctx.lineWidth = 1.6;
      rr(-80, -18, 160, 36, 6);
      ctx.stroke();
      ctx.fillStyle = '#e5534b';
      ctx.font = `bold 25px ${FONT_BODY}`;
      ctx.fillText('NEW BEST!', 0, 9);
      ctx.restore();
    }
    ctx.fillStyle = '#f6c453';
    ctx.font = `bold 22px ${FONT_BODY}`;
    ctx.fillText('Press SPACE or click to run again', cx, 584);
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

  // The PHOTO FINISH ribbon, flown under the HUD while the last 40 metres crawl by
  // in slow motion: a dark ribbon with checkered flag ends, so the frame itself says
  // the gate is close before the confetti proves it.
  function drawPhotoFinish(state) {
    void state;
    const label = 'PHOTO FINISH';
    ctx.font = `bold 22px ${FONT_STACK}`;
    const w = ctx.measureText(label).width + 168;
    const x = (STAGE.width - w) / 2;
    const y = 150;
    ctx.fillStyle = 'rgba(28,18,10,0.72)';
    rr(x, y, w, 44, 10);
    ctx.fill();
    ctx.strokeStyle = '#e9b44c';
    ctx.lineWidth = 2;
    rr(x, y, w, 44, 10);
    ctx.stroke();
    const sq = 11;
    for (const ex of [x + 12, x + w - 12 - sq * 2]) {
      for (let rI = 0; rI < 2; rI += 1) {
        for (let cI = 0; cI < 2; cI += 1) {
          ctx.fillStyle = (rI + cI) % 2 === 0 ? '#f3e9d2' : '#241a10';
          ctx.fillRect(ex + cI * sq, y + 11 + rI * sq, sq, sq);
        }
      }
    }
    ctx.fillStyle = '#ffd94d';
    ctx.textAlign = 'center';
    ctx.fillText(label, STAGE.width / 2, y + 30);
    ctx.textAlign = 'left';
  }

  // Confetti raining at the Freedom Gate once Penny is through, plus a few drifting
  // pieces teasing in the final metres as the gate comes into view.
  function drawGateConfetti(state) {
    const gateX = TURKEY.x + (RUN_LENGTH - state.metres) * 10 + 90;
    const colors = ['#d97b2f', '#a03d2a', '#e9b44c', '#5d7d3a', '#f3e9d2'];
    const n = state.escaped ? 42 : 14;
    for (let i = 0; i < n; i += 1) {
      const fall = (i * 83 + state.time * (60 + (i % 5) * 14)) % 330;
      const cx = gateX + ((i * 47) % 190) - 95 + Math.sin(state.time * 2.2 + i * 1.7) * 9;
      ctx.save();
      ctx.translate(cx, STAGE.groundY - 205 + fall);
      ctx.rotate(state.time * (2 + (i % 3)) + i);
      ctx.fillStyle = colors[i % colors.length];
      ctx.globalAlpha = state.escaped ? 0.95 : 0.6;
      ctx.fillRect(-4.5, -2.5, 9, 5);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  return {
    draw(world, particles, screen, best, muted) {
      const state = world.state;
      mutedNow = !!muted;
      goldenNow = Math.max(0, Math.min(1, (state.metres - 750) / 150));
      rainNow = rainIntensity(state.metres);
      // On the title screen the yard comes alive behind the panel: the world scrolls
      // slowly through the Coop Yard and Penny runs in place on the ground strip, even
      // though the run itself has not started and her metres are still zero.
      const titleMode = screen === SCREEN_TITLE;
      const metres = titleMode ? (state.time * 30) % 240 : state.metres;
      const zoneIdx = titleMode ? 0 : state.zoneIdx;
      const art = zoneArt(metres);
      // Impact feel: in the first instants after a hit (invulnerability just started) the
      // whole stage shakes a few pixels, decaying as the invulnerability runs down.
      const sinceHit = TURKEY.invulnerableSeconds - state.turkey.invulnerable;
      const shaking = state.turkey.invulnerable > 0 && sinceHit < 0.22 && screen === SCREEN_PLAY;
      ctx.save();
      if (shaking) {
        const mag = (0.22 - sinceHit) / 0.22 * 7;
        ctx.translate(Math.sin(state.time * 91) * mag, Math.cos(state.time * 113) * mag * 0.7);
      }
      drawSky(art, metres, state.time, zoneIdx);
      drawBackdrop(art, metres, state.time, zoneIdx);
      drawHills(art, metres);
      drawProps(art, metres, zoneIdx);
      drawGround(art, metres);
      drawMidground(art, metres, zoneIdx);
      drawGroundProps(metres, zoneIdx);
      drawRainPuddles(state);
      drawLongShadows(state, world);
      for (const h of world.hazards) if (h.active) drawHazard(h);
      for (const p of world.pickups) if (p.active) drawPickup(p, state.time);
      drawFarmer(state);
      if (titleMode) {
        const savedPhase = state.turkey.runPhase;
        state.turkey.runPhase = state.time * 11;
        // On the title she leaps at the panel's left edge, not under it: shift her
        // left so the whole jump reads beside the menu, Bramble right behind her.
        ctx.save();
        ctx.translate(-140, 0);
        drawTurkey(state);
        ctx.restore();
        state.turkey.runPhase = savedPhase;
      } else {
        drawTurkey(state);
      }
      if (screen === SCREEN_OVER) drawCaughtNet(state);
      drawFireflies(state);
      if (state.metres > RUN_LENGTH - 90) drawGateConfetti(state);
      if (particles) particles.draw(ctx);
      drawRainStreaks(state);
      ctx.restore();
      // A slow warm flash washes the screen just after a hit, fading over half a second.
      if (state.turkey.invulnerable > 0 && sinceHit < 0.5 && screen === SCREEN_PLAY) {
        ctx.fillStyle = `rgba(255,214,150,${0.34 * (1 - sinceHit / 0.5)})`;
        ctx.fillRect(0, 0, STAGE.width, STAGE.height);
      }
      if (screen === SCREEN_PLAY || screen === SCREEN_PAUSED) drawHud(state, best);
      if (screen === SCREEN_PLAY && state.photoFinish) drawPhotoFinish(state);
      if (screen === SCREEN_TITLE) {
        drawHud(state, best);
        drawTitle(state, best);
      }
      if (screen === SCREEN_OVER) {
        drawHud(state, best);
        drawOver(state, best);
        if (state.escaped) drawFireworks(state);
      }
      if (screen === SCREEN_PAUSED) drawPaused();
    },
  };
}

export { SCORE as HUD_SCORE };
