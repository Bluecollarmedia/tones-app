/** Apple-style dark layout with neon glow accents. */
export const T = {
  bg: '#000',
  card: '#1c1c1e',
  card2: '#2c2c2e',
  line: 'rgba(255,255,255,0.08)',
  text: '#fff',
  dim: '#8e8e93',
  dim2: 'rgba(235,235,245,0.6)',
  red: '#ff2d55',
  red2: '#ff453a',
  blue: '#0a84ff',
  purple: '#5e5ce6',
  violet: '#bf5af2',
  amber: '#ff9f0a',
  green: '#30d158',
};

/** Gradient + glow per bank, used when a button is playing. */
export const ACCENT = {
  regular: { grad: ['#ff2d55', '#c21a5e'] as const, glow: '#ff2d55', glyph: '#ff453a' },
  dispatcher: { grad: ['#ff9f0a', '#ff5e1a'] as const, glow: '#ff9f0a', glyph: '#ff9f0a' },
  custom: { grad: ['#0a84ff', '#5e5ce6'] as const, glow: '#0a84ff', glyph: '#0a84ff' },
};
