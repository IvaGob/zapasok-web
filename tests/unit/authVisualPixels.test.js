import { describe, expect, it } from 'vitest';
import pngjs from 'pngjs';
import { compareAuthPngs } from '../visual/authPixels.js';

const { PNG } = pngjs;

function image(changed = 0, width = 390, height = 844) {
  const png = new PNG({ width, height });
  png.data.fill(255);
  for (let i = 0; i < changed; i += 1) {
    png.data[i * 4] = 254;
  }
  return PNG.sync.write(png);
}

describe('auth capture reproducibility', () => {
  it.each([0, 3, 32])('accepts %i differing pixels', (changed) => {
    expect(compareAuthPngs(image(), image(changed))).toEqual({
      ok: true,
      changed,
      total: 329160,
      maximum: 32,
    });
  });

  it('rejects 33 differing pixels', () => {
    expect(compareAuthPngs(image(), image(33)).ok).toBe(false);
  });

  it('rejects different dimensions', () => {
    expect(() => compareAuthPngs(image(), image(0, 391))).toThrow(
      'PNG dimensions differ',
    );
  });
});
