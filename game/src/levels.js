// The eight hedge mazes, in order. Each one grows, braids more loops into
// the hedges, and adds pressure: shades that hunt, gates that want keys,
// shards that tempt you off the true path.

export const LEVELS = [
  {
    name: 'First Hedge',
    width: 11, height: 9, braid: 0.10,
    shades: 0, shadeSpeed: 0, gates: 0, shards: 3, flares: 2,
    intro: 'Find the golden gate. Your map fills as you walk.',
  },
  {
    name: 'Bramble Turn',
    width: 13, height: 11, braid: 0.14,
    shades: 1, shadeSpeed: 2.9, gates: 0, shards: 4, flares: 2,
    intro: 'A shade hunts here. Its touch costs five seconds.',
  },
  {
    name: 'The Locked Gate',
    width: 15, height: 11, braid: 0.14,
    shades: 1, shadeSpeed: 3.1, gates: 1, shards: 5, flares: 2,
    intro: 'Bramble bars the way. The key hides in a dead end.',
  },
  {
    name: 'Shade Hollow',
    width: 17, height: 13, braid: 0.16,
    shades: 2, shadeSpeed: 3.3, gates: 1, shards: 6, flares: 3,
    intro: 'Two shades, one key, and shards worth the detour.',
  },
  {
    name: 'Ember Deep',
    width: 19, height: 15, braid: 0.18,
    shades: 2, shadeSpeed: 3.55, gates: 1, shards: 7, flares: 3,
    intro: 'Deeper hedges, quicker shades. Burn flares wisely.',
  },
  {
    name: 'Twin Gates',
    width: 21, height: 15, braid: 0.18,
    shades: 3, shadeSpeed: 3.7, gates: 2, shards: 8, flares: 3,
    intro: 'Two bramble gates, two keys, three shades.',
  },
  {
    name: 'Night Garden',
    width: 25, height: 17, braid: 0.2,
    shades: 3, shadeSpeed: 3.9, gates: 1, shards: 10, flares: 4,
    intro: 'The garden is wide and the dark is patient.',
  },
  {
    name: 'The Last Lantern',
    width: 29, height: 19, braid: 0.22,
    shades: 4, shadeSpeed: 4.05, gates: 2, shards: 12, flares: 4,
    intro: 'Every hedge you have met, all at once. Light the way home.',
  },
];

export const PLAYER_SPEED = 4.7; // cells per second, a touch faster than any shade
export const SHADE_TOUCH_PENALTY = 5; // seconds added when a shade catches you
