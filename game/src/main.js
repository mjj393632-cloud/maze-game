// Emberwick — game state and loop. The wisp walks with WASD or path-walks
// to a clicked corridor; shades hunt by breadth-first search; bramble gates
// want keys; flares light the true path; the map fills as you explore.

import { generateMaze, layoutLevel, wallSegments, cellXY, cellIndex } from './maze.js';
import { bfsPath, cellAtPoint, cellCenter } from './pathfind.js';
import { LEVELS, PLAYER_SPEED, SHADE_TOUCH_PENALTY } from './levels.js';
import { createRenderer } from './render.js';
import { createInput } from './input.js';
import { makeRng } from './rng.js';
import { wakeAudio, setMuted, isMuted, sfx } from './audio.js';

const $ = (id) => document.getElementById(id);
const board = $('board');
const renderer = createRenderer(board, $('minimap'));
const params = new URLSearchParams(location.search);
const shotMode = params.get('shot');

const state = {
  mode: 'title', // title | playing | paused | complete | victory
  runSeed: params.get('seed') || `ember-${Date.now().toString(36)}`,
  levelIndex: 0,
  config: LEVELS[0],
  maze: null,
  layout: null,
  segments: [],
  player: { x: 0.5, y: 0.5, vx: 0, vy: 0, cell: 0, invulnUntil: 0 },
  shades: [],
  visited: new Uint8Array(0),
  visitedCount: 0,
  time: 0,
  timerRunning: false,
  steps: 0,
  shardsGot: 0,
  keysHeld: 0,
  flares: 0,
  caught: 0,
  flarePath: null,
  flareUntil: 0,
  breadcrumbsOn: true,
  walkPath: null,
  walkTarget: null,
  particles: [],
  floaters: [],
  shake: 0,
  flashUntil: 0,
  now: 0,
  lastStepSound: 0,
  lastLockedSound: 0,
  records: { bestTotal: null, stars: new Array(LEVELS.length).fill(0), totalTime: 0 },
};

const input = createInput(board, renderer.toCell, onAction);

// ---------- level setup ----------

function loadLevel(index) {
  const config = LEVELS[index];
  const rng = makeRng(`${state.runSeed}-level-${index}`);
  const maze = generateMaze(config.width, config.height, rng, config.braid);
  const layout = layoutLevel(maze, config, rng);
  const start = cellCenter(maze, layout.start);

  state.levelIndex = index;
  state.config = config;
  state.maze = maze;
  state.layout = layout;
  state.segments = wallSegments(maze);
  state.player = { x: start.x, y: start.y, vx: 0, vy: 0, cell: layout.start, invulnUntil: 0 };
  state.shades = layout.shadeSpawns.map((cell, i) => {
    const c = cellCenter(maze, cell);
    return {
      x: c.x, y: c.y, cell, spawnCell: cell,
      path: null, pathAt: 0, repathAt: 0,
      wobble: i * 2.3, look: { x: 0, y: 1 },
    };
  });
  state.visited = new Uint8Array(maze.width * maze.height);
  state.visitedCount = 0;
  state.time = 0;
  state.timerRunning = false;
  state.steps = 0;
  state.shardsGot = 0;
  state.keysHeld = 0;
  state.flares = config.flares;
  state.caught = 0;
  state.flarePath = null;
  state.flareUntil = 0;
  state.walkPath = null;
  state.walkTarget = null;
  state.particles = [];
  state.floaters = [];
  state.shake = 0;
  state.flashUntil = 0;
  markVisited(layout.start);
  renderer.resize(maze);
  syncHud(true);
  $('level-kicker').textContent = `Level ${index + 1} of ${LEVELS.length}`;
  $('level-name').textContent = config.name;
  $('stat-par').textContent = formatTime(layout.parSeconds, false);
}

function markVisited(cell) {
  const reveal = [cell];
  const { x, y } = cellXY(state.maze, cell);
  const walls = state.maze.walls[cell];
  const around = [
    { dx: 0, dy: -1, wall: 1 }, { dx: 1, dy: 0, wall: 2 },
    { dx: 0, dy: 1, wall: 4 }, { dx: -1, dy: 0, wall: 8 },
  ];
  for (const dir of around) {
    if (walls & dir.wall) continue;
    const nx = x + dir.dx;
    const ny = y + dir.dy;
    if (nx < 0 || ny < 0 || nx >= state.maze.width || ny >= state.maze.height) continue;
    reveal.push(cellIndex(state.maze, nx, ny));
  }
  for (const c of reveal) {
    if (!state.visited[c]) {
      state.visited[c] = 1;
      state.visitedCount++;
    }
  }
}

function lockedGateCells() {
  const blocked = new Set();
  for (const gate of state.layout.gates) {
    if (!gate.open) blocked.add(gate.cell);
  }
  return blocked;
}

// ---------- flow ----------

function showOverlay(id) {
  for (const name of ['overlay-title', 'overlay-complete', 'overlay-pause']) {
    $(name).hidden = name !== id;
  }
}

function startRun() {
  wakeAudio();
  state.records.totalTime = 0;
  loadLevel(0);
  state.mode = 'playing';
  showOverlay(null);
  toast(state.config.intro);
  sfx.click();
}

function completeLevel() {
  state.mode = 'complete';
  const par = state.layout.parSeconds;
  const stars = state.time <= par ? 3 : state.time <= par * 1.65 ? 2 : 1;
  state.records.stars[state.levelIndex] = Math.max(state.records.stars[state.levelIndex], stars);
  state.records.totalTime += state.time;
  const last = state.levelIndex === LEVELS.length - 1;
  if (last) {
    state.mode = 'victory';
    if (state.records.bestTotal === null || state.records.totalTime < state.records.bestTotal) {
      state.records.bestTotal = state.records.totalTime;
    }
  }
  burst(state.player.x, state.player.y, 46, ['#ffd97a', '#7ee2a8', '#fff3c4', '#f5b942']);
  sfx.win();
  $('complete-kicker').textContent = last ? 'The last lantern is lit' : `Level ${state.levelIndex + 1} complete`;
  $('complete-title').textContent = last ? 'Every hedge, home!' : 'Through the hedge!';
  $('complete-stars').innerHTML = [1, 2, 3]
    .map((n) => (n <= stars ? '&#9733;' : '<span class="dim">&#9733;</span>'))
    .join('');
  $('complete-stats').innerHTML = [
    ['Time', formatTime(state.time, true)],
    ['Par', formatTime(par, false)],
    ['Steps', String(state.steps)],
    ['Shards', `${state.shardsGot} / ${state.layout.shards.length}`],
    ['Caught', String(state.caught)],
    ['Explored', `${exploredPercent()}%`],
    ...(last ? [['Total time', formatTime(state.records.totalTime, true)]] : []),
  ].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
  $('btn-next').textContent = last ? 'Walk it again' : 'Next maze';
  showOverlay('overlay-complete');
  syncHud(true);
}

function nextLevel() {
  wakeAudio();
  sfx.click();
  if (state.mode === 'victory') {
    state.runSeed = `ember-${Date.now().toString(36)}`;
    startRun();
    return;
  }
  loadLevel(state.levelIndex + 1);
  state.mode = 'playing';
  showOverlay(null);
  toast(state.config.intro);
}

let toastTimer = 0;
function toast(text, ms = 3400) {
  const el = $('toast');
  el.textContent = text;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, ms);
}

function onAction(action) {
  wakeAudio();
  if (action === 'confirm') {
    if (state.mode === 'title') startRun();
    else if (state.mode === 'complete' || state.mode === 'victory') nextLevel();
    else if (state.mode === 'paused') togglePause();
    return;
  }
  if (action === 'pointer') return;
  if (action === 'mute') {
    const muted = setMuted(!isMuted());
    $('btn-mute').innerHTML = muted ? '&#128263;' : '&#128266;';
    return;
  }
  if (state.mode === 'title' || state.mode === 'complete' || state.mode === 'victory') return;
  if (action === 'pause') togglePause();
  if (state.mode !== 'playing') return;
  if (action === 'flare') burnFlare();
  if (action === 'breadcrumbs') {
    state.breadcrumbsOn = !state.breadcrumbsOn;
    toast(state.breadcrumbsOn ? 'Breadcrumbs on' : 'Breadcrumbs off', 1400);
  }
  if (action === 'restart') {
    loadLevel(state.levelIndex);
    toast('The lantern returns to the start.', 1800);
  }
}

function togglePause() {
  if (state.mode === 'playing') {
    state.mode = 'paused';
    showOverlay('overlay-pause');
  } else if (state.mode === 'paused') {
    state.mode = 'playing';
    showOverlay(null);
  }
}

function burnFlare() {
  if (state.flares <= 0) {
    toast('No flares left — gather shards to earn one.', 2000);
    sfx.locked();
    return;
  }
  const blocked = state.keysHeld > 0 ? null : lockedGateCells();
  const path = bfsPath(state.maze, state.player.cell, state.layout.exit, blocked);
  if (!path) {
    toast('The way is barred. Find a key first.', 2200);
    sfx.locked();
    return;
  }
  state.flares--;
  state.flarePath = path;
  state.flareUntil = state.now + 3.2;
  state.timerRunning = true;
  burst(state.player.x, state.player.y, 18, ['#ffd97a', '#fff3c4']);
  sfx.flare();
  syncHud(true);
}

// ---------- effects ----------

function burst(x, y, count, colors) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 0.8 + Math.random() * 2.6;
    state.particles.push({
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 0.7,
      life: 0.7 + Math.random() * 0.8,
      maxLife: 1.5,
      size: 0.045 + Math.random() * 0.06,
      color: colors[i % colors.length],
    });
  }
}

function floater(x, y, text, color) {
  state.floaters.push({ x, y, text, color, life: 1.25, maxLife: 1.25 });
}

// ---------- simulation ----------

const PLAYER_RADIUS = 0.30;
const WALL_HALF = 0.10;

function collideWalls(p) {
  const reach = PLAYER_RADIUS + WALL_HALF;
  for (let pass = 0; pass < 2; pass++) {
    for (const s of state.segments) {
      if (p.x < Math.min(s.x1, s.x2) - reach || p.x > Math.max(s.x1, s.x2) + reach) continue;
      if (p.y < Math.min(s.y1, s.y2) - reach || p.y > Math.max(s.y1, s.y2) + reach) continue;
      const dx = s.x2 - s.x1;
      const dy = s.y2 - s.y1;
      const len2 = dx * dx + dy * dy;
      let t = len2 === 0 ? 0 : ((p.x - s.x1) * dx + (p.y - s.y1) * dy) / len2;
      t = Math.max(0, Math.min(1, t));
      const cx = s.x1 + dx * t;
      const cy = s.y1 + dy * t;
      let ox = p.x - cx;
      let oy = p.y - cy;
      const dist = Math.hypot(ox, oy);
      if (dist >= reach) continue;
      if (dist < 0.0001) {
        ox = -dy;
        oy = dx;
        const n = Math.hypot(ox, oy) || 1;
        ox /= n;
        oy /= n;
        p.x = cx + ox * reach;
        p.y = cy + oy * reach;
      } else {
        p.x = cx + (ox / dist) * reach;
        p.y = cy + (oy / dist) * reach;
      }
    }
    collideGates(p);
  }
}

function collideGates(p) {
  for (const gate of state.layout.gates) {
    if (gate.open) continue;
    const { x, y } = cellXY(state.maze, gate.cell);
    const minX = x + 0.04;
    const maxX = x + 0.96;
    const minY = y + 0.04;
    const maxY = y + 0.96;
    const cx = Math.max(minX, Math.min(maxX, p.x));
    const cy = Math.max(minY, Math.min(maxY, p.y));
    const dx = p.x - cx;
    const dy = p.y - cy;
    const dist = Math.hypot(dx, dy);
    const touching = dist < PLAYER_RADIUS + 0.06;
    if (!touching) continue;
    if (state.keysHeld > 0) {
      openGate(gate);
      continue;
    }
    if (state.now - state.lastLockedSound > 0.7) {
      state.lastLockedSound = state.now;
      sfx.locked();
      toast('Bramble gate — it wants a key.', 1600);
    }
    if (dist > 0.0001) {
      p.x = cx + (dx / dist) * PLAYER_RADIUS;
      p.y = cy + (dy / dist) * PLAYER_RADIUS;
    } else {
      // Center inside the gate cell: push back toward the nearest edge.
      const options = [
        { d: p.x - minX, x: minX - PLAYER_RADIUS, y: p.y },
        { d: maxX - p.x, x: maxX + PLAYER_RADIUS, y: p.y },
        { d: p.y - minY, x: p.x, y: minY - PLAYER_RADIUS },
        { d: maxY - p.y, x: p.x, y: maxY + PLAYER_RADIUS },
      ].sort((a, b) => a.d - b.d);
      p.x = options[0].x;
      p.y = options[0].y;
    }
  }
}

function openGate(gate) {
  gate.open = true;
  gate.openedAt = state.now;
  state.keysHeld--;
  const c = cellCenter(state.maze, gate.cell);
  burst(c.x, c.y, 30, ['#7ee2a8', '#4da873', '#c9b98f', '#ffd97a']);
  floater(c.x, c.y - 0.4, 'Gate open!', '#7ee2a8');
  sfx.gate();
  syncHud(true);
}

function updatePlayer(dt) {
  const p = state.player;
  const steer = input.steerVector();
  let wantX = 0;
  let wantY = 0;

  if (steer.x !== 0 || steer.y !== 0) {
    state.walkPath = null;
    state.walkTarget = null;
    wantX = steer.x;
    wantY = steer.y;
  } else if (input.mouseDown && input.mouseCell) {
    const target = cellAtPoint(state.maze, input.mouseCell.x, input.mouseCell.y);
    if (target !== state.walkTarget) {
      state.walkTarget = target;
      const blocked = state.keysHeld > 0 ? null : lockedGateCells();
      state.walkPath = bfsPath(state.maze, p.cell, target, blocked);
    }
  }

  if (state.walkPath && state.walkPath.length > 0) {
    const next = cellCenter(state.maze, state.walkPath[0]);
    const dx = next.x - p.x;
    const dy = next.y - p.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.09) {
      state.walkPath.shift();
      if (state.walkPath.length === 0) state.walkTarget = null;
    } else {
      wantX = dx / dist;
      wantY = dy / dist;
    }
  }

  const accel = 26;
  p.vx += (wantX * PLAYER_SPEED - p.vx) * Math.min(1, accel * dt / PLAYER_SPEED);
  p.vy += (wantY * PLAYER_SPEED - p.vy) * Math.min(1, accel * dt / PLAYER_SPEED);
  if (wantX === 0 && Math.abs(p.vx) < 0.02) p.vx = 0;
  if (wantY === 0 && Math.abs(p.vy) < 0.02) p.vy = 0;

  const beforeX = p.x;
  const beforeY = p.y;
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  p.x = Math.max(PLAYER_RADIUS, Math.min(state.maze.width - PLAYER_RADIUS, p.x));
  p.y = Math.max(PLAYER_RADIUS, Math.min(state.maze.height - PLAYER_RADIUS, p.y));
  collideWalls(p);

  const speed = Math.hypot(p.vx, p.vy);
  const moved = Math.hypot(p.x - beforeX, p.y - beforeY);
  if ((wantX !== 0 || wantY !== 0) && moved < speed * dt * 0.25 && speed > 2) {
    if (state.now - state.lastStepSound > 0.25) sfx.bump();
  }
  if (moved > 0.001) {
    state.timerRunning = true;
    if (state.now - state.lastStepSound > 0.34 && speed > 1.6) {
      state.lastStepSound = state.now;
      sfx.step();
    }
    if (Math.random() < 0.5) {
      state.particles.push({
        x: p.x + (Math.random() - 0.5) * 0.2,
        y: p.y + 0.24,
        vx: (Math.random() - 0.5) * 0.3,
        vy: -0.35 - Math.random() * 0.4,
        life: 0.55,
        maxLife: 0.55,
        size: 0.035,
        color: '#ffd97a',
      });
    }
  }

  const cell = cellAtPoint(state.maze, p.x, p.y);
  if (cell !== p.cell) {
    p.cell = cell;
    state.steps++;
    markVisited(cell);
  }
}

function updateShades(dt) {
  const p = state.player;
  for (const shade of state.shades) {
    shade.look = {
      x: Math.sign(p.x - shade.x) || shade.look.x,
      y: Math.sign(p.y - shade.y) || shade.look.y,
    };
    if (state.now >= shade.repathAt) {
      shade.repathAt = state.now + 0.45;
      shade.path = bfsPath(state.maze, shade.cell, p.cell, lockedGateCells());
      if (!shade.path || shade.path.length < 2) {
        // Barred by bramble: drift toward the gate and wait there, hungry.
        const gates = [...lockedGateCells()];
        shade.path = gates.length
          ? bfsPath(state.maze, shade.cell, gates[0], lockedGateCells())
          : null;
      }
    }
    if (shade.path && shade.path.length > 1) {
      const next = cellCenter(state.maze, shade.path[1]);
      const dx = next.x - shade.x;
      const dy = next.y - shade.y;
      const dist = Math.hypot(dx, dy);
      const step = state.config.shadeSpeed * dt;
      if (dist <= step) {
        shade.x = next.x;
        shade.y = next.y;
        shade.cell = shade.path[1];
        shade.path.shift();
      } else {
        shade.x += (dx / dist) * step;
        shade.y += (dy / dist) * step;
      }
    }
    const catchDist = Math.hypot(p.x - shade.x, p.y - shade.y);
    if (catchDist < 0.56 && state.now >= p.invulnUntil && state.mode === 'playing') {
      caughtByShade(shade);
    }
  }
}

function caughtByShade(shade) {
  const p = state.player;
  state.caught++;
  state.time += SHADE_TOUCH_PENALTY;
  state.shake = 1;
  state.flashUntil = state.now + 0.45;
  p.invulnUntil = state.now + 2.2;
  floater(p.x, p.y - 0.55, `+${SHADE_TOUCH_PENALTY}s`, '#ff8fa3');
  burst(p.x, p.y, 24, ['#b388ff', '#ff8fa3', '#170f2e']);
  sfx.caught();
  toast('A shade caught you — five seconds lost.', 2000);
  // The shade is banished to its spawn; the wisp keeps its ground.
  const home = cellCenter(state.maze, shade.spawnCell);
  shade.x = home.x;
  shade.y = home.y;
  shade.cell = shade.spawnCell;
  shade.path = null;
  shade.repathAt = state.now + 1.2;
  syncHud(true);
}

function updatePickups() {
  const p = state.player;
  for (const shard of state.layout.shards) {
    if (shard.taken) continue;
    const c = cellCenter(state.maze, shard.cell);
    if (Math.hypot(p.x - c.x, p.y - c.y) < 0.46) {
      shard.taken = true;
      state.shardsGot++;
      burst(c.x, c.y, 16, ['#ffd97a', '#fff3c4', '#f5b942']);
      floater(c.x, c.y - 0.4, 'Ember shard', '#ffd97a');
      if (state.shardsGot % 4 === 0) {
        state.flares++;
        floater(p.x, p.y - 0.7, '+1 flare', '#7ee2a8');
      }
      sfx.shard();
      syncHud(true);
    }
  }
  for (const key of state.layout.keys) {
    if (key.taken) continue;
    const c = cellCenter(state.maze, key.cell);
    if (Math.hypot(p.x - c.x, p.y - c.y) < 0.48) {
      key.taken = true;
      state.keysHeld++;
      burst(c.x, c.y, 20, ['#ffe082', '#fff3c4']);
      floater(c.x, c.y - 0.4, 'Bramble key!', '#ffe082');
      sfx.key();
      syncHud(true);
    }
  }
  const exit = cellCenter(state.maze, state.layout.exit);
  if (Math.hypot(p.x - exit.x, p.y - exit.y) < 0.42 && state.mode === 'playing') {
    completeLevel();
  }
}

function updateEffects(dt) {
  for (const p of state.particles) {
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy -= 1.6 * dt;
    p.vx *= 0.96;
  }
  state.particles = state.particles.filter((p) => p.life > 0);
  for (const f of state.floaters) {
    f.life -= dt;
    f.y -= dt * 0.55;
  }
  state.floaters = state.floaters.filter((f) => f.life > 0);
  state.shake = Math.max(0, state.shake - dt * 2.6);
}

function update(dt) {
  if (state.mode !== 'playing') {
    updateEffects(dt);
    return;
  }
  if (state.timerRunning) state.time += dt;
  updatePlayer(dt);
  updateShades(dt);
  updatePickups();
  updateEffects(dt);
  syncHud(false);
}

// ---------- HUD ----------

function formatTime(seconds, tenths) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  const base = `${m}:${String(s).padStart(2, '0')}`;
  return tenths ? `${base}.${Math.floor((seconds % 1) * 10)}` : base;
}

function exploredPercent() {
  return Math.round((state.visitedCount / (state.maze.width * state.maze.height)) * 100);
}

const hudCache = new Map();
function setText(id, value) {
  if (hudCache.get(id) === value) return;
  hudCache.set(id, value);
  $(id).textContent = value;
}

function syncHud(force) {
  if (force) hudCache.clear();
  setText('stat-time', formatTime(state.time, true));
  setText('stat-steps', String(state.steps));
  setText('stat-shards', `${state.shardsGot} / ${state.layout.shards.length}`);
  setText('stat-keys', String(state.keysHeld));
  setText('stat-caught', String(state.caught));
  setText('flare-count', state.flares === 1 ? '1 left' : `${state.flares} left`);
  $('btn-flare').disabled = state.flares <= 0;
  setText('map-progress', `${exploredPercent()}% explored`);
  setText('stat-best-total', state.records.bestTotal === null ? '—' : formatTime(state.records.bestTotal, true));
  setText('stat-levels-lit', `${state.records.stars.filter((s) => s > 0).length} / ${LEVELS.length}`);
  setText('stat-stars', `${state.records.stars.reduce((a, b) => a + b, 0)} / ${LEVELS.length * 3}`);
}

// ---------- screenshot states ----------
// ?shot=cover|start|play|win pins a deterministic, mid-story board so the
// entry's screenshots are real renders of exactly these states.

function placePlayerOnSolution(fraction) {
  const solution = state.layout.solution;
  const at = Math.min(solution.length - 1, Math.floor(solution.length * fraction));
  for (let i = 0; i <= at; i++) markVisited(solution[i]);
  const c = cellCenter(state.maze, solution[at]);
  state.player.x = c.x + 0.08;
  state.player.y = c.y - 0.05;
  state.player.cell = solution[at];
  state.steps = at + 13;
  return at;
}

function setupShot(kind) {
  state.now = 12.0;
  if (kind === 'start') {
    loadLevel(0);
    state.mode = 'title';
    showOverlay('overlay-title');
    return;
  }
  if (kind === 'cover') {
    loadLevel(2);
    state.mode = 'playing';
    showOverlay(null);
    const at = placePlayerOnSolution(0.52);
    state.time = 21.6;
    state.timerRunning = true;
    state.layout.shards.slice(0, 3).forEach((s) => { s.taken = true; });
    state.shardsGot = 3;
    state.layout.keys.forEach((k) => { k.taken = true; });
    state.keysHeld = 1;
    state.flares = 1;
    state.flarePath = bfsPath(state.maze, state.player.cell, state.layout.exit, null);
    state.flareUntil = state.now + 3;
    if (state.shades[0]) {
      const behind = state.layout.solution[Math.max(0, at - 5)];
      const c = cellCenter(state.maze, behind);
      state.shades[0].x = c.x;
      state.shades[0].y = c.y;
      state.shades[0].cell = behind;
    }
    burst(state.player.x, state.player.y, 10, ['#ffd97a', '#fff3c4']);
    syncHud(true);
    return;
  }
  if (kind === 'play') {
    loadLevel(5);
    state.mode = 'playing';
    showOverlay(null);
    placePlayerOnSolution(0.3);
    state.time = 28.4;
    state.timerRunning = true;
    state.layout.shards.slice(0, 2).forEach((s) => { s.taken = true; });
    state.shardsGot = 2;
    state.flares = 3;
    syncHud(true);
    return;
  }
  if (kind === 'win') {
    loadLevel(2);
    state.mode = 'playing';
    showOverlay(null);
    placePlayerOnSolution(1);
    const exit = cellCenter(state.maze, state.layout.exit);
    state.player.x = exit.x;
    state.player.y = exit.y;
    state.time = Math.min(72.4, state.layout.parSeconds - 4);
    state.layout.shards.forEach((s) => { s.taken = true; });
    state.shardsGot = state.layout.shards.length;
    state.layout.keys.forEach((k) => { k.taken = true; });
    state.layout.gates.forEach((g) => { g.open = true; });
    completeLevel();
    state.now = 12.0;
    syncHud(true);
  }
}

// ---------- wiring ----------

$('btn-start').addEventListener('click', startRun);
$('btn-next').addEventListener('click', nextLevel);
$('btn-resume').addEventListener('click', togglePause);
$('btn-quit-title').addEventListener('click', () => {
  state.mode = 'title';
  loadLevel(state.levelIndex);
  showOverlay('overlay-title');
});
$('btn-pause').addEventListener('click', () => onAction('pause'));
$('btn-restart').addEventListener('click', () => onAction('restart'));
$('btn-mute').addEventListener('click', () => onAction('mute'));
$('btn-flare').addEventListener('click', () => onAction('flare'));
window.addEventListener('resize', () => renderer.resize(state.maze));

loadLevel(0);
if (shotMode) setupShot(shotMode);
else showOverlay('overlay-title');

let lastFrame = performance.now();
function frame(nowMs) {
  const dt = Math.min(0.05, (nowMs - lastFrame) / 1000);
  lastFrame = nowMs;
  if (!shotMode) {
    state.now += dt;
    update(dt);
  }
  renderer.draw(state);
  renderer.drawMinimap(state);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
