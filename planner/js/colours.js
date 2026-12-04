// The palette rule, in two parts:
//   1. FILLS always use the bright brand colour, untouched.
//   2. TEXT on a pale tint uses a darkened partner — butter on butter tint is
//      1.6:1 and cannot be read. Text ON a bright fill takes plum or white.
// tests/colours.test.mjs enforces >= 4.5:1 for every pair, so a palette change
// that breaks readability fails the build instead of shipping.

export const PAGE_BG = '#FFF6F2';

export const PALETTE = {
  ink: '#3A1024',
  muted: '#87616F',
  surface: '#FFFFFF',
  primary: '#DE3566',
  overdue: '#C22753',
  done: '#628A2C',
  // One colour per thing that can own a task. Five distinct hues: the pink
  // palette supplies four families, powder blue comes from the brand bible.
  owner: {
    lo: '#DE3566',        // Liquid Orange — raspberry
    kingpod: '#FF9B3D',   // Kingpod — tangerine
    auto: '#5B87B8',      // Auto Builders — powder blue
    brand: '#FCCC60',     // Personal Brand — butter
    personal: '#628A2C',  // Personal — olive
  },
};

const INK = {
  '#DE3566': '#B81F4B',
  '#FF9B3D': '#9C5400',
  '#FCCC60': '#87610D',
  '#BAC664': '#5C6A1E',
  '#628A2C': '#4E7020',
  '#FF98AE': '#B33A57',
  '#5B87B8': '#2F5480',
};

/** The darkened partner for text on a pale tint. Unknown colours pass through. */
export function ink(hex) {
  return INK[String(hex).toUpperCase()] ?? hex;
}

function channels(hex) {
  const h = String(hex).replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}

export function relativeLuminance(hex) {
  const [r, g, b] = channels(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a, b) {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Composite `hex` at `alpha` over an opaque background, returning the flat hex. */
export function flatten(hex, alpha, over) {
  const fg = channels(hex);
  const bg = channels(over);
  const out = fg.map((v, i) => Math.round(v * alpha + bg[i] * (1 - alpha)));
  return `#${out.map((v) => v.toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}

/**
 * How to paint a solid pill for an owner colour: `{ fill, text }`.
 *
 * Light colours (tangerine 0.45, butter 0.65) keep their bright fill and take
 * plum text — 7.8:1 and 10.9:1.
 *
 * Deeper colours cannot carry 10px text at all on the bright value: raspberry
 * tops out at 4.37:1 with white and 3.76:1 with plum, blue at 4.38, olive at
 * 4.06. Those pills use the ink twin instead, giving 6.30, 7.78 and 5.73 — and
 * the twin stays on-hue (raspberry stays raspberry, blue stays blue).
 *
 * The two colours that would go muddy if darkened are exactly the two that are
 * light enough never to need it, so this rule cannot produce mustard.
 */
export function fillAndText(hex) {
  if (relativeLuminance(hex) > 0.35) return { fill: hex, text: PALETTE.ink };
  return { fill: ink(hex), text: '#FFFFFF' };
}
