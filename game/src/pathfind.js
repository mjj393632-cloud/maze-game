// Breadth-first search over maze cells. One walker serves the click-to-move
// route, the flare's true path, shade hunting and solvability checks.

import { DIRS, cellIndex, openNeighbors } from './maze.js';

export function bfsDistances(maze, from, blocked = null) {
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

export function bfsPath(maze, from, to, blocked = null) {
  if (from === to) return [from];
  const prev = new Int32Array(maze.width * maze.height).fill(-2);
  prev[from] = -1;
  const queue = [from];
  for (let head = 0; head < queue.length; head++) {
    const cell = queue[head];
    if (cell === to) break;
    for (const next of openNeighbors(maze, cell)) {
      if (prev[next] !== -2) continue;
      if (blocked && blocked.has(next) && next !== to) continue;
      prev[next] = cell;
      queue.push(next);
    }
  }
  if (prev[to] === -2) return null;
  const path = [];
  for (let cell = to; cell !== -1; cell = prev[cell]) path.push(cell);
  return path.reverse();
}

// The next cell a hunter should step into to reach its prey, or -1 to wait.
export function nextStepToward(maze, from, to, blocked = null) {
  const path = bfsPath(maze, from, to, blocked);
  if (!path || path.length < 2) return -1;
  return path[1];
}

export function cellCenter(maze, cell) {
  return {
    x: (cell % maze.width) + 0.5,
    y: Math.floor(cell / maze.width) + 0.5,
  };
}

export function cellAtPoint(maze, x, y) {
  const cx = Math.max(0, Math.min(maze.width - 1, Math.floor(x)));
  const cy = Math.max(0, Math.min(maze.height - 1, Math.floor(y)));
  return cellIndex(maze, cx, cy);
}

export { DIRS };
