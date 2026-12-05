import { describe, it, expect } from 'vitest';
import { PALETTES, applyPalette } from '../src/lib/theme.ts';

describe('Theme & Palettes', () => {
  it('defines all 8 palettes from the prototype', () => {
    const keys = Object.keys(PALETTES);
    expect(keys).toHaveLength(8);
    expect(keys).toEqual(
      expect.arrayContaining([
        'nothing',
        'paper',
        'graphite',
        'midnight',
        'lagoon',
        'forest',
        'plum',
        'ember',
      ])
    );
  });

  it('correctly sets palette variables', () => {
    applyPalette('graphite');
    const root = document.documentElement;
    expect(root.style.getPropertyValue('--bg')).toBe('#101012');
    expect(root.style.getPropertyValue('--ac')).toBe('#7fb0ff');
  });
});
