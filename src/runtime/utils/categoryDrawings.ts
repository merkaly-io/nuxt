export interface CategoryDrawing {
  background: string;
  body: string; // svg markup for a 0 0 64 64 viewBox, filled with the ink color
}

const CATEGORY_DRAWING_INK = '#36455a';

const SAND = '#e6dfcd';
const PINK = '#e6d8d2';
const BLUE = '#dae4ea';
const GREEN = '#dfe7d8';
const LILAC = '#e0dcea';

const stroke = (color: string, width: number) => `fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"`;

const line = (width: number) => stroke(CATEGORY_DRAWING_INK, width); // drawn
const cut = (background: string, width = 2.5) => stroke(background, width); // carved out of a filled shape

const fanBlade = (angle: number) => `<ellipse cx="32" cy="19.5" rx="4" ry="6.5" transform="rotate(${angle} 32 27)"/>`;

export const DEFAULT_CATEGORY_DRAWING = 'mk-general';

// Merkaly's own drawings. The `mk-` prefix tells them apart from the Font Awesome names a category may have saved
export const CATEGORY_DRAWINGS: Record<string, CategoryDrawing> = {
  'mk-home': {
    background: GREEN,
    body: `<path d="M32 11 9 31h6v21h34V31h6z"/><path fill="${GREEN}" d="M32 47c-7-3-9-9-8-15 5 1 8 4 8 8 0-4 3-7 8-8 1 6-1 12-8 15z"/><path ${cut(GREEN)} d="M32 40v12"/>`,
  },
  'mk-lighting': {
    background: BLUE,
    body: `<path d="M21 11h22l7 21H14z"/><path ${line(4)} d="M32 32v20M21 53h22"/>`,
  },
  'mk-appliances': {
    background: SAND,
    body: `<circle ${line(3.5)} cx="32" cy="27" r="17"/><path ${line(3.5)} d="M32 44v9M21 54h22"/>${fanBlade(0)}${fanBlade(120)}${fanBlade(240)}`,
  },
  'mk-tools': {
    background: PINK,
    body: `<path ${line(4)} d="M24 23v-6h16v6"/><rect x="9" y="22" width="46" height="30" rx="4"/><path ${cut(PINK)} d="M9 35h46"/><rect x="26" y="30" width="12" height="11" rx="2" fill="${PINK}"/><rect x="29" y="33" width="6" height="5" rx="1"/>`,
  },
  'mk-beauty': {
    background: LILAC,
    body: `<path d="M17 34h13v19H17zM19 32V19l9-7v20z"/><path ${cut(LILAC)} d="M17 38h13"/><rect x="36" y="32" width="14" height="21" rx="4"/><path d="M39.5 30 41 11h4l1.5 19z"/>`,
  },
  'mk-phones': {
    background: BLUE,
    body: `<rect x="19" y="9" width="26" height="46" rx="5"/><rect x="23" y="15" width="18" height="31" rx="1.5" fill="${BLUE}"/><circle cx="32" cy="50.5" r="1.8" fill="${BLUE}"/><path d="M34 19l-8 13h5l-2 10 9-14h-5z"/>`,
  },
  'mk-bags': {
    background: PINK,
    body: `<path ${line(4)} d="M23 28v-6a9 9 0 0 1 18 0v6"/><path d="M14 27h36l4 26H10z"/>`,
  },
  'mk-clothing': {
    background: SAND,
    body: '<path d="M23 11 8 20l6 12 5-3v25h26V29l5 3 6-12-15-9c-2 5-16 5-18 0z"/>',
  },
  'mk-jewelry': {
    background: LILAC,
    body: `<circle ${line(4)} cx="32" cy="40" r="14"/><path d="M25 8h14l5 7-12 13-12-13z"/><path ${cut(LILAC, 1.8)} d="M20 15h24M28 15l4 11 4-11"/>`,
  },
  'mk-underwear': {
    background: GREEN,
    body: `<path d="M24 10h18v23c0 3-1 5-3 7L27 52c-4 4-10 4-13 0s-2-9 1-12l9-8z"/><path ${cut(GREEN)} d="M24 18h18M15 40l12 12"/>`,
  },
  'mk-home-improvement': {
    background: SAND,
    body: `<rect x="10" y="11" width="38" height="14" rx="3"/><path ${line(3.5)} d="M48 18h6v13H31v6"/><rect x="27" y="36" width="8" height="18" rx="3"/>`,
  },
  'mk-watches': {
    background: BLUE,
    body: `<path d="M24 8h16l2 12H22zM22 44h20l-2 12H24z"/><circle cx="32" cy="32" r="17"/><circle cx="32" cy="32" r="12" fill="${BLUE}"/><path ${line(3)} d="M32 25v7l5 3"/>`,
  },
  'mk-sports': {
    background: GREEN,
    body: `<circle cx="32" cy="32" r="22"/><path ${cut(GREEN)} d="M32 10v44M10 32h44M17 16c8 8 8 24 0 32M47 16c-8 8-8 24 0 32"/>`,
  },
  'mk-sportswear': {
    background: PINK,
    body: `<path d="M9 21c5 4 10 3 13-2l5-1c5 10 12 15 22 17 5 1 7 4 7 8H9z"/><rect x="8" y="45" width="49" height="6" rx="3"/><path ${cut(PINK)} d="M28 29l5-4M33 34l5-4"/>`,
  },
  'mk-motorcycles': {
    background: LILAC,
    body: '<path d="M10 37C9 21 19 11 33 11c13 0 21 9 21 20H33c-3 0-4 2-3 5l2 6h22v4c0 4-3 7-7 7H22c-7 0-11-6-12-16z"/>',
  },
  [DEFAULT_CATEGORY_DRAWING]: {
    background: SAND,
    body: `<path d="M12 9h18l25 25a4 4 0 0 1 0 6L40 55a4 4 0 0 1-6 0L9 30V12a3 3 0 0 1 3-3z"/><circle cx="20" cy="20" r="4" fill="${SAND}"/>`,
  },
};

const FONT_AWESOME_NAMES: Record<string, string> = { // categories saved with the names of the old theme icons
  'activity': 'wave-pulse', 'auto': 'car', 'battery': 'battery-full', 'battery-charging': 'battery-bolt', 'delivery': 'truck-fast',
  'disc': 'compact-disc', 'grid': 'grid-2', 'layers': 'layer-group', 'navigation': 'location-arrow', 'package': 'cube',
  'paint': 'paintbrush', 'power': 'power-off', 'settings': 'gear', 'smartphone': 'mobile', 'target': 'bullseye',
  'thermometer': 'temperature-half', 'tool': 'wrench', 'volume-2': 'volume-high', 'zap': 'bolt',
};

export function categoryFontAwesomeName(icon?: string | null) { // '' when the category has no icon or has a drawing
  if (!icon || icon.startsWith('mk-')) return '';

  return FONT_AWESOME_NAMES[icon] ?? icon;
}

export function categoryDrawing(name?: string | null): CategoryDrawing { // an unknown name falls back to the general one
  return CATEGORY_DRAWINGS[name ?? ''] ?? CATEGORY_DRAWINGS[DEFAULT_CATEGORY_DRAWING]!;
}

export function categoryDrawingUrl({ body }: CategoryDrawing) { // css background: one drawing scales to any box
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><g fill="${CATEGORY_DRAWING_INK}">${body}</g></svg>`;

  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
