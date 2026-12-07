import React from 'react';

/**
 * One film-style color grade for event photos, defined once and used two ways: as an SVG
 * filter on the photo itself, and as a function for code that reads the photo's pixels.
 * It adds contrast with slightly lifted blacks, pulls color back a little, and splits the
 * tone: shadows lean teal, highlights lean warm.
 */
export const PHOTO_GRADE_ID = 'photo-grade';

const SATURATION = 0.88;
const STEPS = 32;

const clamp = (x: number) => Math.min(1, Math.max(0, x));
/** Contrast: halfway between a straight line and an S-curve, on blacks lifted off zero. */
const tone = (x: number) => 0.025 + 0.975 * (x + 0.5 * (x * x * (3 - 2 * x) - x));

const CURVES = {
  r: (x: number) => clamp(tone(x) + 0.045 * x * x - 0.035 * (1 - x) * (1 - x)),
  g: (x: number) => clamp(tone(x) + 0.008 * (1 - x) * (1 - x)),
  b: (x: number) => clamp(tone(x) - 0.05 * x * x + 0.045 * (1 - x) * (1 - x)),
};

const table = (curve: (x: number) => number) => Array.from({ length: STEPS + 1 }, (_, i) => curve(i / STEPS));
const TABLES = { r: table(CURVES.r), g: table(CURVES.g), b: table(CURVES.b) };

/** Reads a table the way the SVG filter does: straight lines between its points. */
const look = (t: number[], x: number) => {
  const at = clamp(x) * STEPS;
  const i = Math.min(STEPS - 1, Math.floor(at));
  return t[i] + (t[i + 1] - t[i]) * (at - i);
};

/** Grades one color in place. Channels are 0 to 255. */
export function gradePixel(data: Uint8ClampedArray, i: number) {
  const r = data[i] / 255;
  const g = data[i + 1] / 255;
  const b = data[i + 2] / 255;
  const gray = 0.213 * r + 0.715 * g + 0.072 * b;
  data[i] = Math.round(look(TABLES.r, gray + (r - gray) * SATURATION) * 255);
  data[i + 1] = Math.round(look(TABLES.g, gray + (g - gray) * SATURATION) * 255);
  data[i + 2] = Math.round(look(TABLES.b, gray + (b - gray) * SATURATION) * 255);
}

/** The filter's definition. Render it once on a page that uses `url(#photo-grade)`. */
export function PhotoGradeDefs() {
  const values = (t: number[]) => t.map((v) => v.toFixed(4)).join(' ');
  return (
    <svg width="0" height="0" className="absolute" aria-hidden="true">
      <defs>
        <filter id={PHOTO_GRADE_ID} colorInterpolationFilters="sRGB" x="0" y="0" width="100%" height="100%">
          <feColorMatrix type="saturate" values={String(SATURATION)} />
          <feComponentTransfer>
            <feFuncR type="table" tableValues={values(TABLES.r)} />
            <feFuncG type="table" tableValues={values(TABLES.g)} />
            <feFuncB type="table" tableValues={values(TABLES.b)} />
          </feComponentTransfer>
        </filter>
      </defs>
    </svg>
  );
}
