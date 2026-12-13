// Canvas rendering for Emberwick. The board is drawn in layers: moss floor,
// breadcrumbs and the flare's lit path, pickups and the golden gate, cached
// hedges, dusk darkness pooled outside the lantern, then shades, the wisp
// and particles. The minimap is a parchment chart that fills as you explore.

import { WALL, cellXY, wallSegments } from './maze.js';
import { pointNoise } from './rng.js';

const PALETTE = {
  floorDark: '#141d42',
  floorDarkAlt: '#17224c',
  floorLit: '#27336e',
  floorLitAlt: '#2b3876',
  hedgeBase: '#0d2b1f',
  hedgeMid: '#1a5138',
  hedgeTop: '#2a7350',
  hedgeLeaf: '#4da873',
  hedgeBerry: '#e8b860',
  amber: '#f5b942',
  amberHot: '#ffd97a',
  gateGlow: '#7ee2a8',
  shadeBody: '#170f2e',
  shadeRim: '#b388ff',
  parchment: '#e9d9ae',
  parchmentEdge: '#c9b98f',
};

export function createRenderer(board, minimap) {
  const ctx = board.getContext('2d');
  const mapCtx = minimap.getContext('2d');
  let view = { cell: 32, ox: 0, oy: 0, w: 0, h: 0 };
  let hedgeCache = null;
  let hedgeCacheKey = '';

  function resize(maze) {
    const wrap = board.parentElement;
    const rect = wrap.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    board.width = Math.max(320, Math.floor(rect.width * dpr));
    board.height = Math.max(320, Math.floor(rect.height * dpr));
    const pad = 26 * dpr;
    const cell = Math.min(
      (board.width - pad * 2) / maze.width,
      (board.height - pad * 2) / maze.height,
    );
    view = {
      cell,
      ox: (board.width - cell * maze.width) / 2,
      oy: (board.height - cell * maze.height) / 2,
      w: board.width,
      h: board.height,
      dpr,
    };
    hedgeCache = null;
    sizeMinimap(maze);
  }

  function sizeMinimap(maze) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cssWidth = minimap.parentElement.clientWidth - 36;
    const cellCss = cssWidth / maze.width;
    minimap.style.height = `${Math.round(cellCss * maze.height)}px`;
    minimap.width = Math.floor(cssWidth * dpr);
    minimap.height = Math.floor(cellCss * maze.height * dpr);
  }

  function px(x) { return view.ox + x * view.cell; }
  function py(y) { return view.oy + y * view.cell; }

  function toCell(clientX, clientY) {
    const rect = board.getBoundingClientRect();
    const scaleX = board.width / rect.width;
    const scaleY = board.height / rect.height;
    const x = ((clientX - rect.left) * scaleX - view.ox) / view.cell;
    const y = ((clientY - rect.top) * scaleY - view.oy) / view.cell;
    return { x, y };
  }

  // ---- static hedge layer, cached per level and size ----

  function buildHedgeLayer(maze) {
    const key = `${maze.width}x${maze.height}@${board.width}x${board.height}`;
    if (hedgeCache && hedgeCacheKey === key) return hedgeCache;
    const layer = document.createElement('canvas');
    layer.width = board.width;
    layer.height = board.height;
    const g = layer.getContext('2d');
    const segments = wallSegments(maze);
    const cell = view.cell;

    const strokeAll = (width, color, dx = 0, dy = 0) => {
      g.strokeStyle = color;
      g.lineWidth = width;
      g.lineCap = 'round';
      g.beginPath();
      for (const s of segments) {
        g.moveTo(px(s.x1) + dx, py(s.y1) + dy);
        g.lineTo(px(s.x2) + dx, py(s.y2) + dy);
      }
      g.stroke();
    };

    // Soft shadow under the hedges, then three greens for depth.
    strokeAll(cell * 0.42, 'rgba(3,6,16,0.55)', cell * 0.05, cell * 0.09);
    strokeAll(cell * 0.38, PALETTE.hedgeBase);
    strokeAll(cell * 0.3, PALETTE.hedgeMid, -cell * 0.02, -cell * 0.03);
    strokeAll(cell * 0.19, PALETTE.hedgeTop, -cell * 0.035, -cell * 0.055);

    // Junction blobs where hedges meet, so corners read as one plant.
    const ends = new Map();
    for (const s of segments) {
      for (const [gx, gy] of [[s.x1, s.y1], [s.x2, s.y2]]) {
        const k = `${gx},${gy}`;
        ends.set(k, (ends.get(k) || 0) + 1);
      }
    }
    for (const [k, count] of ends) {
      if (count < 2) continue;
      const [gx, gy] = k.split(',').map(Number);
      g.fillStyle = PALETTE.hedgeMid;
      g.beginPath();
      g.arc(px(gx), py(gy), cell * 0.165, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = PALETTE.hedgeTop;
      g.beginPath();
      g.arc(px(gx) - cell * 0.03, py(gy) - cell * 0.045, cell * 0.11, 0, Math.PI * 2);
      g.fill();
    }

    // Deterministic leaf speckles and the odd amber berry.
    for (const s of segments) {
      for (let i = 0; i < 4; i++) {
        const t = 0.14 + i * 0.24;
        const n = pointNoise(s.x1 * 7 + i, s.y1 * 11 + s.x2, s.y2);
        const x = px(s.x1 + (s.x2 - s.x1) * t) + (n - 0.5) * cell * 0.16;
        const y = py(s.y1 + (s.y2 - s.y1) * t) + (pointNoise(s.y1, s.x1 + i, 5) - 0.5) * cell * 0.16;
        g.fillStyle = n > 0.972 ? PALETTE.hedgeBerry : PALETTE.hedgeLeaf;
        g.globalAlpha = 0.22 + n * 0.42;
        g.beginPath();
        g.arc(x, y, cell * (0.028 + n * 0.03), 0, Math.PI * 2);
        g.fill();
      }
    }
    g.globalAlpha = 1;
    hedgeCache = layer;
    hedgeCacheKey = key;
    return layer;
  }

  // ---- board layers ----

  function drawFloor(state) {
    const { maze, visited } = state;
    const cell = view.cell;
    const bg = ctx.createLinearGradient(0, 0, 0, view.h);
    bg.addColorStop(0, '#101838');
    bg.addColorStop(1, '#0a0f26');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, view.w, view.h);

    // Fireflies in the dusk beyond the hedges.
    for (let i = 0; i < 46; i++) {
      const fx = pointNoise(i, 3, 9) * view.w;
      const fy = pointNoise(i, 7, 4) * view.h;
      const tw = 0.35 + 0.65 * Math.abs(Math.sin(state.now * 0.7 + i * 1.7));
      ctx.fillStyle = `rgba(255, 217, 122, ${0.16 * tw})`;
      ctx.beginPath();
      ctx.arc(fx, fy, 1.6 * view.dpr, 0, Math.PI * 2);
      ctx.fill();
    }

    for (let y = 0; y < maze.height; y++) {
      for (let x = 0; x < maze.width; x++) {
        const seen = visited[y * maze.width + x];
        const alt = (x + y) % 2 === 0;
        ctx.fillStyle = seen
          ? (alt ? PALETTE.floorLit : PALETTE.floorLitAlt)
          : (alt ? PALETTE.floorDark : PALETTE.floorDarkAlt);
        ctx.fillRect(px(x), py(y), cell + 1, cell + 1);
      }
    }

    // A soft pool of light on the ground around the start lantern post.
    const start = cellXY(maze, state.layout.start);
    glow(px(start.x + 0.5), py(start.y + 0.5), cell * 1.5, 'rgba(245,185,66,0.20)');
  }

  function glow(x, y, radius, color) {
    const grad = ctx.createRadialGradient(x, y, 0, x, y, radius);
    grad.addColorStop(0, color);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawBreadcrumbs(state) {
    if (!state.breadcrumbsOn) return;
    const { maze, visited } = state;
    ctx.fillStyle = 'rgba(255, 217, 122, 0.4)';
    for (let cell = 0; cell < visited.length; cell++) {
      if (!visited[cell]) continue;
      const { x, y } = cellXY(maze, cell);
      ctx.beginPath();
      ctx.arc(px(x + 0.5), py(y + 0.5), view.cell * 0.055, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawFlarePath(state) {
    if (!state.flarePath || state.now > state.flareUntil) return;
    const fade = Math.min(1, (state.flareUntil - state.now) / 0.6);
    ctx.save();
    ctx.globalAlpha = 0.9 * fade;
    ctx.strokeStyle = PALETTE.amberHot;
    ctx.lineWidth = view.cell * 0.11;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.setLineDash([view.cell * 0.34, view.cell * 0.26]);
    ctx.lineDashOffset = -state.now * view.cell * 1.6;
    ctx.shadowColor = 'rgba(245,185,66,0.9)';
    ctx.shadowBlur = view.cell * 0.35;
    ctx.beginPath();
    state.flarePath.forEach((cell, i) => {
      const { x, y } = cellXY(state.maze, cell);
      if (i === 0) ctx.moveTo(px(x + 0.5), py(y + 0.5));
      else ctx.lineTo(px(x + 0.5), py(y + 0.5));
    });
    ctx.stroke();
    ctx.restore();
  }

  function drawShard(x, y, now, seed) {
    const bob = Math.sin(now * 2.4 + seed * 1.9) * view.cell * 0.05;
    const cx = px(x);
    const cy = py(y) + bob;
    const r = view.cell * 0.17;
    glow(cx, cy, r * 3.2, 'rgba(245,185,66,0.35)');
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(Math.sin(now * 1.8 + seed) * 0.25);
    const grad = ctx.createLinearGradient(0, -r, 0, r);
    grad.addColorStop(0, '#fff3c4');
    grad.addColorStop(0.55, PALETTE.amberHot);
    grad.addColorStop(1, '#d97b26');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.lineTo(r * 0.72, 0);
    ctx.lineTo(0, r);
    ctx.lineTo(-r * 0.72, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.lineTo(r * 0.34, -r * 0.1);
    ctx.lineTo(-r * 0.34, -r * 0.1);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawKey(x, y, now) {
    const bob = Math.sin(now * 2.1 + 1.3) * view.cell * 0.045;
    const cx = px(x);
    const cy = py(y) + bob;
    const s = view.cell;
    glow(cx, cy, s * 0.55, 'rgba(255,224,130,0.4)');
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.6 + Math.sin(now * 1.6) * 0.12);
    ctx.strokeStyle = '#ffe082';
    ctx.fillStyle = '#ffe082';
    ctx.lineWidth = s * 0.075;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(-s * 0.14, 0, s * 0.13, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-s * 0.02, 0);
    ctx.lineTo(s * 0.26, 0);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(s * 0.17, 0);
    ctx.lineTo(s * 0.17, s * 0.13);
    ctx.moveTo(s * 0.26, 0);
    ctx.lineTo(s * 0.26, s * 0.16);
    ctx.stroke();
    ctx.restore();
  }

  function drawBrambleGate(state, gate) {
    const { x, y } = cellXY(state.maze, gate.cell);
    const cx = px(x + 0.5);
    const cy = py(y + 0.5);
    const s = view.cell;
    if (gate.open) {
      // Opened bramble slumps to the edges of the corridor.
      ctx.strokeStyle = 'rgba(58, 36, 20, 0.85)';
      ctx.lineWidth = s * 0.07;
      ctx.lineCap = 'round';
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(cx + side * s * 0.42, cy - s * 0.4);
        ctx.quadraticCurveTo(cx + side * s * 0.2, cy, cx + side * s * 0.42, cy + s * 0.4);
        ctx.stroke();
      }
      return;
    }
    // Locked: a thorny lattice filling the cell, padlock at its heart.
    ctx.save();
    ctx.beginPath();
    ctx.rect(px(x) + s * 0.06, py(y) + s * 0.06, s * 0.88, s * 0.88);
    ctx.clip();
    ctx.fillStyle = 'rgba(24, 14, 30, 0.55)';
    ctx.fillRect(px(x), py(y), s, s);
    for (let i = 0; i < 7; i++) {
      const t = i / 6;
      ctx.strokeStyle = i % 2 ? '#3d5a2e' : '#2c4423';
      ctx.lineWidth = s * 0.085;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(px(x + t), py(y));
      ctx.bezierCurveTo(
        px(x + 1 - t), py(y + 0.33),
        px(x + t), py(y + 0.66),
        px(x + 1 - t), py(y + 1),
      );
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(px(x), py(y + t));
      ctx.bezierCurveTo(
        px(x + 0.33), py(y + 1 - t),
        px(x + 0.66), py(y + t),
        px(x + 1), py(y + 1 - t),
      );
      ctx.stroke();
    }
    // Thorns.
    ctx.fillStyle = '#c9b98f';
    for (let i = 0; i < 14; i++) {
      const tx = px(x + 0.12 + pointNoise(i, gate.cell, 3) * 0.76);
      const ty = py(y + 0.12 + pointNoise(gate.cell, i, 8) * 0.76);
      ctx.beginPath();
      ctx.moveTo(tx, ty - s * 0.07);
      ctx.lineTo(tx + s * 0.045, ty + s * 0.04);
      ctx.lineTo(tx - s * 0.045, ty + s * 0.04);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    // Padlock.
    const pulse = 1 + Math.sin(state.now * 3) * 0.05;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(pulse, pulse);
    ctx.strokeStyle = '#ffe082';
    ctx.lineWidth = s * 0.06;
    ctx.beginPath();
    ctx.arc(0, -s * 0.08, s * 0.13, Math.PI, 0);
    ctx.stroke();
    ctx.fillStyle = '#f5b942';
    roundRect(ctx, -s * 0.17, -s * 0.08, s * 0.34, s * 0.3, s * 0.06);
    ctx.fill();
    ctx.fillStyle = '#5a3a08';
    ctx.beginPath();
    ctx.arc(0, s * 0.05, s * 0.05, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(-s * 0.022, s * 0.05, s * 0.044, s * 0.1);
    ctx.restore();
  }

  function roundRect(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }

  function drawExitGate(state) {
    const { x, y } = cellXY(state.maze, state.layout.exit);
    const cx = px(x + 0.5);
    const cy = py(y + 0.5);
    const s = view.cell;
    const pulse = 0.5 + 0.5 * Math.sin(state.now * 2.6);

    glow(cx, cy, s * (1.7 + pulse * 0.35), 'rgba(126,226,168,0.34)');
    glow(cx, cy, s * 0.95, 'rgba(255,217,122,0.4)');

    // Stone arch with a door of light.
    ctx.save();
    ctx.translate(cx, cy);
    const w = s * 0.62;
    const h = s * 0.86;
    const door = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
    door.addColorStop(0, '#eafff2');
    door.addColorStop(0.55, '#9df0bd');
    door.addColorStop(1, '#3fae72');
    ctx.fillStyle = door;
    ctx.beginPath();
    ctx.moveTo(-w / 2, h / 2);
    ctx.lineTo(-w / 2, -h * 0.12);
    ctx.quadraticCurveTo(0, -h * 0.72, w / 2, -h * 0.12);
    ctx.lineTo(w / 2, h / 2);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#f5b942';
    ctx.lineWidth = s * 0.075;
    ctx.stroke();
    // Keystone gem.
    ctx.fillStyle = '#fff3c4';
    ctx.beginPath();
    ctx.arc(0, -h * 0.46, s * 0.07 + pulse * s * 0.015, 0, Math.PI * 2);
    ctx.fill();
    // Rising motes.
    for (let i = 0; i < 6; i++) {
      const t = (state.now * 0.35 + i / 6) % 1;
      const mx = Math.sin(i * 2.4 + state.now) * w * 0.32;
      const my = h / 2 - t * h * 1.25;
      ctx.fillStyle = `rgba(234,255,242,${0.85 * (1 - t)})`;
      ctx.beginPath();
      ctx.arc(mx, my, s * 0.035, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // A small label so the way out reads at a glance, even shrunk.
    ctx.save();
    ctx.font = `700 ${Math.max(11, s * 0.34)}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(6,10,24,0.72)';
    const label = 'GATE';
    const tw = ctx.measureText(label).width;
    roundRect(ctx, cx - tw / 2 - 8, py(y) - s * 0.52, tw + 16, s * 0.44, 8);
    ctx.fill();
    ctx.fillStyle = '#c9ffe0';
    ctx.fillText(label, cx, py(y) - s * 0.52 + s * 0.33);
    ctx.restore();
  }

  function drawStartPost(state) {
    const { x, y } = cellXY(state.maze, state.layout.start);
    const cx = px(x + 0.5);
    const cy = py(y + 0.5);
    const s = view.cell;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = '#6b4a26';
    ctx.lineWidth = s * 0.07;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-s * 0.3, s * 0.42);
    ctx.lineTo(-s * 0.3, -s * 0.34);
    ctx.lineTo(-s * 0.05, -s * 0.34);
    ctx.stroke();
    glow(-s * 0.05, -s * 0.16, s * 0.5, 'rgba(245,185,66,0.5)');
    ctx.fillStyle = '#ffd97a';
    roundRect(ctx, -s * 0.15, -s * 0.3, s * 0.2, s * 0.28, s * 0.04);
    ctx.fill();
    ctx.strokeStyle = '#3a2403';
    ctx.lineWidth = s * 0.035;
    ctx.stroke();
    ctx.restore();
  }

  function drawShade(shade, now) {
    const cx = px(shade.x);
    const cy = py(shade.y);
    const s = view.cell;
    const wob = Math.sin(now * 5 + shade.wobble) * s * 0.03;
    glow(cx, cy, s * 0.85, 'rgba(120,80,220,0.28)');
    ctx.save();
    ctx.translate(cx, cy + wob);
    // Smoky body: overlapping blobs with a torn hem.
    ctx.fillStyle = PALETTE.shadeBody;
    ctx.beginPath();
    const r = s * 0.34;
    ctx.arc(0, -r * 0.25, r, Math.PI * 0.95, Math.PI * 2.05);
    for (let i = 0; i <= 5; i++) {
      const t = i / 5;
      const hx = -r + t * r * 2;
      const hy = r * (0.72 + (i % 2 ? 0.34 : 0) + Math.sin(now * 7 + i * 1.8 + shade.wobble) * 0.08);
      ctx.lineTo(hx, hy);
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(179,136,255,0.75)';
    ctx.lineWidth = s * 0.035;
    ctx.stroke();
    // Eyes track the wisp.
    const look = shade.look || { x: 0, y: 0 };
    for (const side of [-1, 1]) {
      const ex = side * r * 0.36 + look.x * r * 0.16;
      const ey = -r * 0.32 + look.y * r * 0.16;
      ctx.fillStyle = '#f4efff';
      ctx.beginPath();
      ctx.ellipse(ex, ey, r * 0.17, r * 0.24, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#241243';
      ctx.beginPath();
      ctx.arc(ex + look.x * r * 0.07, ey + look.y * r * 0.09, r * 0.085, 0, Math.PI * 2);
      ctx.fill();
    }
    // Wispy arms reaching.
    ctx.strokeStyle = 'rgba(23,15,46,0.9)';
    ctx.lineWidth = s * 0.09;
    ctx.lineCap = 'round';
    for (const side of [-1, 1]) {
      const reach = Math.sin(now * 4.2 + shade.wobble + side) * s * 0.05;
      ctx.beginPath();
      ctx.moveTo(side * r * 0.8, r * 0.1);
      ctx.quadraticCurveTo(
        side * (r + s * 0.16), r * 0.3 + reach,
        side * (r + s * 0.2) + look.x * s * 0.1, r * 0.62 + reach,
      );
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawPlayer(state) {
    const p = state.player;
    const cx = px(p.x);
    const cy = py(p.y);
    const s = view.cell;
    const bob = Math.sin(state.now * 6) * s * 0.02;
    const blink = state.now < p.invulnUntil && Math.floor(state.now * 14) % 2 === 0;

    glow(cx, cy, s * 2.5, 'rgba(245,185,66,0.30)');
    glow(cx, cy, s * 1.15, 'rgba(255,217,122,0.42)');

    ctx.save();
    ctx.translate(cx, cy + bob);
    if (blink) ctx.globalAlpha = 0.45;
    const r = s * 0.3;
    const lean = Math.max(-0.22, Math.min(0.22, p.vx * 0.045));
    ctx.rotate(lean);
    // Cloak.
    const cloak = ctx.createLinearGradient(0, -r, 0, r * 1.5);
    cloak.addColorStop(0, '#ffb84d');
    cloak.addColorStop(1, '#d96f26');
    ctx.fillStyle = cloak;
    ctx.beginPath();
    ctx.moveTo(0, -r * 1.25);
    ctx.quadraticCurveTo(r * 1.05, -r * 0.5, r * 0.82, r * 1.05);
    ctx.quadraticCurveTo(r * 0.4, r * 0.82, 0, r * 1.12);
    ctx.quadraticCurveTo(-r * 0.4, r * 0.82, -r * 0.82, r * 1.05);
    ctx.quadraticCurveTo(-r * 1.05, -r * 0.5, 0, -r * 1.25);
    ctx.fill();
    // Face in the hood.
    ctx.fillStyle = '#fff1d6';
    ctx.beginPath();
    ctx.arc(0, -r * 0.28, r * 0.58, 0, Math.PI * 2);
    ctx.fill();
    const lookX = Math.max(-1, Math.min(1, p.vx)) * r * 0.12;
    const lookY = Math.max(-1, Math.min(1, p.vy)) * r * 0.1;
    ctx.fillStyle = '#33200a';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(side * r * 0.24 + lookX, -r * 0.32 + lookY, r * 0.1, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = '#33200a';
    ctx.lineWidth = r * 0.07;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(lookX, -r * 0.12 + lookY, r * 0.2, Math.PI * 0.15, Math.PI * 0.85);
    ctx.stroke();
    // Cheeks.
    ctx.fillStyle = 'rgba(244,140,90,0.55)';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(side * r * 0.42, -r * 0.1, r * 0.14, 0, Math.PI * 2);
      ctx.fill();
    }
    // The lantern, swinging ahead of the walk.
    const swing = Math.sin(state.now * 5.2) * 0.16 + lean * 1.4;
    const lx = r * 0.95;
    const ly = r * 0.55 + Math.sin(state.now * 5.2 + 1) * r * 0.08;
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(swing);
    glow(0, 0, s * 0.62, 'rgba(255,217,122,0.65)');
    ctx.fillStyle = '#ffd97a';
    roundRect(ctx, -r * 0.3, -r * 0.36, r * 0.6, r * 0.72, r * 0.12);
    ctx.fill();
    ctx.strokeStyle = '#5a3a08';
    ctx.lineWidth = r * 0.09;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-r * 0.3, -r * 0.12);
    ctx.lineTo(r * 0.3, -r * 0.12);
    ctx.moveTo(-r * 0.3, r * 0.14);
    ctx.lineTo(r * 0.3, r * 0.14);
    ctx.stroke();
    ctx.fillStyle = '#fff8e1';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.17, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.restore();
  }

  function drawDarkness(state) {
    const cx = px(state.player.x);
    const cy = py(state.player.y);
    const inner = view.cell * 3.4;
    const outer = view.cell * 9.5;
    const grad = ctx.createRadialGradient(cx, cy, inner, cx, cy, outer);
    grad.addColorStop(0, 'rgba(4,6,18,0)');
    grad.addColorStop(1, 'rgba(4,6,18,0.52)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, view.w, view.h);
    // The gate keeps its own light, findable across the dark.
    const exit = cellXY(state.maze, state.layout.exit);
    glow(px(exit.x + 0.5), py(exit.y + 0.5), view.cell * 1.9, 'rgba(126,226,168,0.30)');
  }

  function drawParticles(state) {
    for (const p of state.particles) {
      const t = p.life / p.maxLife;
      ctx.globalAlpha = Math.max(0, t);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(px(p.x), py(p.y), view.cell * p.size * (0.5 + t * 0.5), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center';
    for (const f of state.floaters) {
      const t = f.life / f.maxLife;
      ctx.globalAlpha = Math.max(0, Math.min(1, t * 1.6));
      ctx.font = `800 ${Math.max(13, view.cell * 0.52)}px "Segoe UI", system-ui, sans-serif`;
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(6,10,24,0.85)';
      const x = px(f.x);
      const y = py(f.y);
      ctx.strokeText(f.text, x, y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, x, y);
    }
    ctx.globalAlpha = 1;
  }

  function draw(state) {
    ctx.save();
    if (state.shake > 0.01) {
      const mag = state.shake * view.cell * 0.22;
      ctx.translate(
        (pointNoise(Math.floor(state.now * 60), 1, 2) - 0.5) * 2 * mag,
        (pointNoise(3, Math.floor(state.now * 60), 6) - 0.5) * 2 * mag,
      );
    }
    drawFloor(state);
    drawBreadcrumbs(state);
    drawFlarePath(state);
    drawStartPost(state);
    state.layout.shards.forEach((shard, i) => {
      if (shard.taken) return;
      const { x, y } = cellXY(state.maze, shard.cell);
      drawShard(x + 0.5, y + 0.5, state.now, i + 1);
    });
    for (const key of state.layout.keys) {
      if (key.taken) continue;
      const { x, y } = cellXY(state.maze, key.cell);
      drawKey(x + 0.5, y + 0.5, state.now);
    }
    for (const gate of state.layout.gates) drawBrambleGate(state, gate);
    ctx.drawImage(buildHedgeLayer(state.maze), 0, 0);
    drawExitGate(state);
    drawDarkness(state);
    for (const shade of state.shades) drawShade(shade, state.now);
    drawPlayer(state);
    drawParticles(state);
    ctx.restore();

    // Vignette and the red bite of a shade catch.
    const vig = ctx.createRadialGradient(
      view.w / 2, view.h / 2, Math.min(view.w, view.h) * 0.42,
      view.w / 2, view.h / 2, Math.max(view.w, view.h) * 0.78,
    );
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(2,4,12,0.5)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, view.w, view.h);
    if (state.now < state.flashUntil) {
      const t = (state.flashUntil - state.now) / 0.45;
      ctx.fillStyle = `rgba(190,40,60,${0.28 * t})`;
      ctx.fillRect(0, 0, view.w, view.h);
    }
  }

  // ---- minimap: parchment that fills as you explore ----

  function drawMinimap(state) {
    const { maze, visited, layout } = state;
    const g = mapCtx;
    const w = minimap.width;
    const h = minimap.height;
    const cell = w / maze.width;
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#0a0f24';
    g.fillRect(0, 0, w, h);

    for (let y = 0; y < maze.height; y++) {
      for (let x = 0; x < maze.width; x++) {
        const cellIndex = y * maze.width + x;
        if (!visited[cellIndex]) continue;
        g.fillStyle = (x + y) % 2 ? '#e9d9ae' : '#dfcd9c';
        g.fillRect(x * cell, y * cell, cell + 0.5, cell + 0.5);
      }
    }

    // Ink walls around explored ground.
    g.strokeStyle = 'rgba(74,56,28,0.9)';
    g.lineWidth = Math.max(1.2, cell * 0.14);
    g.lineCap = 'round';
    g.beginPath();
    for (let y = 0; y < maze.height; y++) {
      for (let x = 0; x < maze.width; x++) {
        const cellIndex = y * maze.width + x;
        if (!visited[cellIndex]) continue;
        const walls = maze.walls[cellIndex];
        if (walls & WALL.N) { g.moveTo(x * cell, y * cell); g.lineTo((x + 1) * cell, y * cell); }
        if (walls & WALL.W) { g.moveTo(x * cell, y * cell); g.lineTo(x * cell, (y + 1) * cell); }
        if (walls & WALL.S) { g.moveTo(x * cell, (y + 1) * cell); g.lineTo((x + 1) * cell, (y + 1) * cell); }
        if (walls & WALL.E) { g.moveTo((x + 1) * cell, y * cell); g.lineTo((x + 1) * cell, (y + 1) * cell); }
      }
    }
    g.stroke();

    const dot = (cellIndex, color, radius, square = false) => {
      const { x, y } = cellXY(maze, cellIndex);
      g.fillStyle = color;
      g.beginPath();
      if (square) g.rect((x + 0.5) * cell - radius, (y + 0.5) * cell - radius, radius * 2, radius * 2);
      else g.arc((x + 0.5) * cell, (y + 0.5) * cell, radius, 0, Math.PI * 2);
      g.fill();
    };

    for (const shard of layout.shards) {
      if (!shard.taken && visited[shard.cell]) dot(shard.cell, '#d97b26', cell * 0.16);
    }
    for (const gate of layout.gates) {
      if (!gate.open) dot(gate.cell, '#7a4a21', cell * 0.3, true);
    }
    for (const key of layout.keys) {
      if (!key.taken) dot(key.cell, '#e0a81e', cell * 0.24);
    }
    dot(layout.exit, '#2fae72', cell * 0.34, true);
    for (const shade of state.shades) {
      g.fillStyle = '#8e6fe8';
      g.beginPath();
      g.arc(shade.x * cell, shade.y * cell, cell * 0.26, 0, Math.PI * 2);
      g.fill();
    }
    // The wisp, pulsing amber.
    const pulse = 0.3 + Math.sin(state.now * 5) * 0.06;
    g.fillStyle = 'rgba(245,185,66,0.35)';
    g.beginPath();
    g.arc(state.player.x * cell, state.player.y * cell, cell * (pulse + 0.22), 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#f5b942';
    g.beginPath();
    g.arc(state.player.x * cell, state.player.y * cell, cell * pulse, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#5a3a08';
    g.lineWidth = Math.max(1, cell * 0.07);
    g.stroke();
  }

  return { resize, draw, drawMinimap, toCell, get view() { return view; } };
}
