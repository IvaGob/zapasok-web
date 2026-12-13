import pngjs from 'pngjs';

const { PNG } = pngjs;

// Count all differing RGBA pixels (no perceptual or antialiasing exemption).
// Only independent render reproducibility uses this 0.01% allowance.
export const AUTH_MAX_DIFF_PIXEL_RATIO = 0.0001;

export function compareAuthPngs(first, repeat) {
  const a = PNG.sync.read(first, { checkCRC: true });
  const b = PNG.sync.read(repeat, { checkCRC: true });
  if (a.width !== b.width || a.height !== b.height) {
    throw new Error('PNG dimensions differ');
  }
  let changed = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    if (
      a.data[i] !== b.data[i] ||
      a.data[i + 1] !== b.data[i + 1] ||
      a.data[i + 2] !== b.data[i + 2] ||
      a.data[i + 3] !== b.data[i + 3]
    ) {
      changed += 1;
    }
  }
  const total = a.width * a.height;
  const maximum = Math.floor(total * AUTH_MAX_DIFF_PIXEL_RATIO);
  return { ok: changed <= maximum, changed, total, maximum };
}
