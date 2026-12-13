// Keyboard and mouse, translated into intentions. Held keys steer the wisp;
// a click or held mouse button asks it to path-walk to that corridor.
// One-shot actions (flare, pause, restart) fire through the callback.

const KEY_DIRS = {
  KeyW: [0, -1], ArrowUp: [0, -1],
  KeyS: [0, 1], ArrowDown: [0, 1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0],
  KeyD: [1, 0], ArrowRight: [1, 0],
};

const KEY_ACTIONS = {
  Space: 'flare',
  KeyF: 'flare',
  KeyB: 'breadcrumbs',
  KeyR: 'restart',
  KeyP: 'pause',
  Escape: 'pause',
  KeyM: 'mute',
  Enter: 'confirm',
};

export function createInput(board, toCell, onAction) {
  const held = new Set();
  const input = {
    held,
    mouseDown: false,
    mouseCell: null,
    mouseMovedAt: 0,
    steerVector() {
      let x = 0;
      let y = 0;
      for (const code of held) {
        const dir = KEY_DIRS[code];
        if (dir) {
          x += dir[0];
          y += dir[1];
        }
      }
      const len = Math.hypot(x, y);
      return len > 0 ? { x: x / len, y: y / len } : { x: 0, y: 0 };
    },
  };

  window.addEventListener('keydown', (event) => {
    if (KEY_DIRS[event.code] || event.code === 'Space') event.preventDefault();
    if (event.repeat) return;
    held.add(event.code);
    const action = KEY_ACTIONS[event.code];
    if (action) onAction(action);
  });
  window.addEventListener('keyup', (event) => held.delete(event.code));
  window.addEventListener('blur', () => {
    held.clear();
    input.mouseDown = false;
  });

  const updateMouse = (event) => {
    input.mouseCell = toCell(event.clientX, event.clientY);
    input.mouseMovedAt = performance.now();
  };
  board.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    input.mouseDown = true;
    updateMouse(event);
    board.setPointerCapture(event.pointerId);
    onAction('pointer');
  });
  board.addEventListener('pointermove', (event) => {
    if (input.mouseDown) updateMouse(event);
  });
  const release = () => { input.mouseDown = false; };
  board.addEventListener('pointerup', release);
  board.addEventListener('pointercancel', release);

  return input;
}
