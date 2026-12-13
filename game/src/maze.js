// Maze carving and feature placement. A maze is a grid of cells, each cell a
// wall bitmask (N=1, E=2, S=4, W=8). Generation is a recursive backtracker
// with braiding: some dead ends are opened into loops, so a wrong turn is a
// detour with a price, not always a dead stop.

export const WALL = { N: 1, E: 2, S: 4, W: 8 };

export const DIRS = [
  { dx: 0, dy: -1, wall: WALL.N, opposite: WALL.S, name: 'north' },
  { dx: 1, dy: 0, wall: WALL.E, opposite: WALL.W, name: 'east' },
  { dx: 0, dy: 1, wall: WALL.S, opposite: WALL.N, name: 'south' },
  { dx: -1, dy: 0, wall: WALL.W, opposite: WALL.E, name: 'west' },
];

export function cellIndex(maze, x, y) {
  return y * maze.width + x;
}

export function cellXY(maze, cell) {
  return { x: cell % maze.width, y: Math.floor(cell / maze.width) };
}

export function openNeighbors(maze, cell) {
  const { x, y } = cellXY(maze, cell);
  const walls = maze.walls[cell];
  const out = [];
  for (const dir of DIRS) {
    if (walls & dir.wall) continue;
    const nx = x + dir.dx;
    const ny = y + dir.dy;
    if (nx < 0 || ny < 0 || nx >= maze.width || ny >= maze.height) continue;
    out.push(cellIndex(maze, nx, ny));
  }
  return out;
}

export function generateMaze(width, height, rng, braid = 0.12) {
  const walls = new Uint8Array(width * height).fill(15);
  const visited = new Uint8Array(width * height);
  const maze = { width, height, walls };
  const stack = [cellIndex(maze, 0, height - 1)];
  visited[stack[0]] = 1;

  while (stack.length > 0) {
    const cell = stack[stack.length - 1];
    const { x, y } = cellXY(maze, cell);
    const options = [];
    for (const dir of DIRS) {
      const nx = x + dir.dx;
      const ny = y + dir.dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const next = cellIndex(maze, nx, ny);
      if (!visited[next]) options.push({ dir, next });
    }
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const { dir, next } = rng.pick(options);
    walls[cell] &= ~dir.wall;
    walls[next] &= ~dir.opposite;
    visited[next] = 1;
    stack.push(next);
  }

  // Braid: open a share of dead ends into loops.
  for (let cell = 0; cell < walls.length; cell++) {
    const open = openNeighbors(maze, cell);
    if (open.length !== 1 || !rng.chance(braid)) continue;
    const { x, y } = cellXY(maze, cell);
    const closed = DIRS.filter((dir) => {
      if (!(walls[cell] & dir.wall)) return false;
      const nx = x + dir.dx;
      const ny = y + dir.dy;
      return nx >= 0 && ny >= 0 && nx < width && ny < height;
    });
    if (closed.length === 0) continue;
    const dir = rng.pick(closed);
    const next = cellIndex(maze, x + dir.dx, y + dir.dy);
    walls[cell] &= ~dir.wall;
    walls[next] &= ~dir.opposite;
  }

  return maze;
}

function distancesFrom(maze, from, blocked = null) {
  const dist = new Int32Array(maze.width * maze.height).fill(-1);
  const queue = [from];
  dist[from] = 0;
  for (let head = 0; head < queue.length; head++) {
    const cell = queue[head];
    for (const next of openNeighbors(maze, cell)) {
      if (dist[next] !== -1) continue;
      if (blocked && blocked.has(next)) continue;
      dist[next] = dist[cell] + 1;
      queue.push(next);
    }
  }
  return dist;
}

function pathBetween(maze, from, to) {
  const prev = new Int32Array(maze.width * maze.height).fill(-2);
  prev[from] = -1;
  const queue = [from];
  for (let head = 0; head < queue.length; head++) {
    const cell = queue[head];
    if (cell === to) break;
    for (const next of openNeighbors(maze, cell)) {
      if (prev[next] !== -2) continue;
      prev[next] = cell;
      queue.push(next);
    }
  }
  const path = [];
  for (let cell = to; cell !== -1; cell = prev[cell]) path.push(cell);
  return path.reverse();
}

function deadEnds(maze) {
  const out = [];
  for (let cell = 0; cell < maze.walls.length; cell++) {
    if (openNeighbors(maze, cell).length === 1) out.push(cell);
  }
  return out;
}

// Spread picks across the maze: repeatedly take the candidate farthest from
// everything already chosen, so shards and shades never clump.
function spreadPicks(candidates, count, distFromStart, rng) {
  const pool = candidates.slice();
  const chosen = [];
  while (chosen.length < count && pool.length > 0) {
    let best = -1;
    let bestScore = -Infinity;
    for (let i = 0; i < pool.length; i++) {
      const cell = pool[i];
      let nearest = distFromStart[cell];
      for (const other of chosen) {
        nearest = Math.min(nearest, Math.abs(cell - other) % 97);
      }
      const score = nearest + rng.next() * 6;
      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    }
    chosen.push(pool.splice(best, 1)[0]);
  }
  return chosen;
}

// Lay out one level: start, exit, the true path, bramble gates on that path,
// keys reachable before their gate, ember shards in the tempting corners,
// and shade spawns far from the start.
export function layoutLevel(maze, config, rng) {
  const start = cellIndex(maze, 0, maze.height - 1);
  const dist = distancesFrom(maze, start);

  let exit = start;
  for (let cell = 0; cell < dist.length; cell++) {
    if (dist[cell] > dist[exit]) exit = cell;
  }
  const solution = pathBetween(maze, start, exit);
  const onSolution = new Set(solution);
  const ends = deadEnds(maze).filter((cell) => cell !== start && cell !== exit);

  // Gates sit on the true path; each key hides where the player can reach it
  // with every gate still locked.
  const gates = [];
  const gateCells = new Set();
  const fractions = config.gates === 2 ? [0.42, 0.74] : config.gates === 1 ? [0.58] : [];
  for (const fraction of fractions) {
    let at = Math.floor(solution.length * fraction);
    while (at < solution.length - 2 && gateCells.has(solution[at])) at++;
    const cell = solution[at];
    gates.push({ cell, open: false, openedAt: 0 });
    gateCells.add(cell);
  }

  const keys = [];
  if (gates.length > 0) {
    const reach = distancesFrom(maze, start, gateCells);
    const keySpots = ends
      .filter((cell) => reach[cell] > 4)
      .sort((a, b) => reach[b] - reach[a]);
    const fallback = [];
    for (let cell = 0; cell < reach.length; cell++) {
      if (reach[cell] > 4 && cell !== exit && !gateCells.has(cell)) fallback.push(cell);
    }
    const spots = spreadPicks(keySpots.length >= gates.length ? keySpots : fallback, gates.length, reach, rng);
    for (const cell of spots) keys.push({ cell, taken: false });
  }

  const shardSpots = ends.filter((cell) => !keys.some((key) => key.cell === cell));
  const shardCells = spreadPicks(
    shardSpots.length >= config.shards ? shardSpots : [...shardSpots, ...solution.slice(4, -4)],
    config.shards,
    dist,
    rng,
  );
  const shards = shardCells.map((cell) => ({ cell, taken: false }));

  const shadeSpawns = [];
  if (config.shades > 0) {
    const far = [];
    for (let cell = 0; cell < dist.length; cell++) {
      if (dist[cell] >= Math.floor(solution.length * 0.45) && cell !== exit && !gateCells.has(cell)) {
        far.push(cell);
      }
    }
    for (const cell of spreadPicks(far, config.shades, dist, rng)) shadeSpawns.push(cell);
  }

  return {
    start,
    exit,
    solution,
    onSolution,
    gates,
    keys,
    shards,
    shadeSpawns,
    parSeconds: Math.max(12, Math.round(solution.length / 3.1)),
  };
}

// Every wall as a segment in cell units, for collision and hedge drawing.
// Each interior wall is emitted once (north and west of each cell, plus the
// far south and east borders).
export function wallSegments(maze) {
  const segments = [];
  for (let y = 0; y < maze.height; y++) {
    for (let x = 0; x < maze.width; x++) {
      const walls = maze.walls[cellIndex(maze, x, y)];
      if (walls & WALL.N) segments.push({ x1: x, y1: y, x2: x + 1, y2: y });
      if (walls & WALL.W) segments.push({ x1: x, y1: y, x2: x, y2: y + 1 });
      if (y === maze.height - 1 && walls & WALL.S) {
        segments.push({ x1: x, y1: y + 1, x2: x + 1, y2: y + 1 });
      }
      if (x === maze.width - 1 && walls & WALL.E) {
        segments.push({ x1: x + 1, y1: y, x2: x + 1, y2: y + 1 });
      }
    }
  }
  return segments;
}
