// Locations. Each covers ten harbours, then the list repeats. No rendering code here.
export const HARBOURS_PER_THEME = 10;
export const THEMES = [
  {
    id: 'home', name: 'Home port',
    water: { base: '#49b3c4', light: '#7ed0d8', deep: '#3799b0', shallow: '#49b3c4', shore: 0 },
    sky: '#fff8ea', bounce: '#6fa6ad', ambient: 1.35, sun: '#fff0d2', sunlight: 2,
    ground: '#ece0c8', kerb: '#d9cfbb', lane: '#a99d88', path: '#5b6b78', pathEdge: '#f4e7c5', pier: '#b98150', post: '#8a5c38',
  },
  {
    id: 'lagoon', name: 'Tropical lagoon',
    water: { base: '#2fbdbd', light: '#a4efe2', deep: '#149bab', shallow: '#8fe6d2', shore: 1 },
    sky: '#fffbe8', bounce: '#7cc4b4', ambient: 1.4, sun: '#ffefc4', sunlight: 2.2,
    ground: '#f2d9a0', kerb: '#c99a62', lane: '#a08c6c', path: '#5a6c70', pathEdge: '#fff1cf', pier: '#c9935a', post: '#94643c',
  },
];
export const themeFor = (level) => THEMES[Math.floor((level - 1) / HARBOURS_PER_THEME) % THEMES.length];
