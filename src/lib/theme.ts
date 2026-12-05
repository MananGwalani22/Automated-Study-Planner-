export type PaletteKey =
  | 'nothing'
  | 'paper'
  | 'graphite'
  | 'midnight'
  | 'lagoon'
  | 'forest'
  | 'plum'
  | 'ember';

export interface Palette {
  name: string;
  bg: string;
  s1: string;
  s2: string;
  ink: string;
  ac: string;
}

export const PALETTES: Record<PaletteKey, Palette> = {
  nothing: {
    name: 'Nothing',
    bg: '#000000',
    s1: '#111111',
    s2: '#1d1d1d',
    ink: '#ffffff',
    ac: '#ff3b3b',
  },
  paper: {
    name: 'Paper',
    bg: '#f4f4f4',
    s1: '#ffffff',
    s2: '#e4e4e4',
    ink: '#0b0b0b',
    ac: '#d71921',
  },
  graphite: {
    name: 'Graphite',
    bg: '#101012',
    s1: '#1a1a1d',
    s2: '#262629',
    ink: '#f2f2f5',
    ac: '#7fb0ff',
  },
  midnight: {
    name: 'Midnight',
    bg: '#0b1020',
    s1: '#131a2e',
    s2: '#1d2742',
    ink: '#eef1fb',
    ac: '#9db4ff',
  },
  lagoon: {
    name: 'Lagoon',
    bg: '#0a1416',
    s1: '#112124',
    s2: '#1a3232',
    ink: '#eaf5f4',
    ac: '#5fd4c4',
  },
  forest: {
    name: 'Forest',
    bg: '#0c1411',
    s1: '#141f1b',
    s2: '#1e2d27',
    ink: '#eef5f0',
    ac: '#86d6a8',
  },
  plum: {
    name: 'Plum',
    bg: '#130f19',
    s1: '#1c1626',
    s2: '#281f36',
    ink: '#f4f0f9',
    ac: '#c8a8ff',
  },
  ember: {
    name: 'Ember',
    bg: '#15110e',
    s1: '#1f1915',
    s2: '#2d251f',
    ink: '#f6f1ec',
    ac: '#f0b27a',
  },
};

export function applyPalette(key: PaletteKey | string) {
  const palKey = (key in PALETTES ? key : 'nothing') as PaletteKey;
  const p = PALETTES[palKey] || PALETTES.nothing;
  const root = document.documentElement;

  root.style.setProperty('--bg', p.bg);
  root.style.setProperty('--s1', p.s1);
  root.style.setProperty('--s2', p.s2);
  root.style.setProperty('--ink', p.ink);
  root.style.setProperty('--ac', p.ac);
  root.style.setProperty('--on', p.bg);

  const isLight = parseInt(p.bg.slice(1, 3), 16) > 128;
  root.style.colorScheme = isLight ? 'light' : 'dark';
}
