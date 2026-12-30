// Rink and stone skins: cosmetic sets the player picks on the title screen.
// An ice skin repaints the whole sheet (backdrop, ice, boards, lantern light,
// house rings); a stone skin restyles the caps and handles. Choices persist
// in localStorage. Skins never touch physics — the same shot plays the same
// on every sheet, only the lights change.

export const ICE_SKINS = [
  {
    id: 'aurora',
    name: 'Aurora Night',
    backdropTop: '#050d1d',
    backdropBottom: '#0d2138',
    board: '#142a42',
    boardEdge: '#274b6e',
    iceTop: '#3d6f9e',
    iceMid: '#2c5684',
    iceBottom: '#1e4066',
    ribbons: ['rgba(52,255,170,0.42)', 'rgba(56,189,248,0.34)', 'rgba(192,132,252,0.28)'],
    reflections: ['rgba(52,255,170,0.20)', 'rgba(56,189,248,0.17)', 'rgba(192,132,252,0.14)', 'rgba(52,255,170,0.12)'],
    lantern: '255,190,90',
    ringOuter: '#1d6fe0',
    ringMid: '#f2f7fc',
    ringInner: '#e8263f',
    swatch: ['#0d2138', '#2c5684', '#34ffb0'],
  },
  {
    id: 'cabin',
    name: 'Cabin Amber',
    backdropTop: '#160d08',
    backdropBottom: '#2b1a10',
    board: '#3a2417',
    boardEdge: '#5c3a22',
    iceTop: '#7d94a8',
    iceMid: '#5d768c',
    iceBottom: '#42586c',
    ribbons: ['rgba(255,176,66,0.30)', 'rgba(255,120,60,0.22)', 'rgba(255,220,150,0.20)'],
    reflections: ['rgba(255,176,66,0.20)', 'rgba(255,140,70,0.16)', 'rgba(255,220,150,0.13)', 'rgba(255,176,66,0.12)'],
    lantern: '255,170,70',
    ringOuter: '#b45309',
    ringMid: '#fdf6ec',
    ringInner: '#b91c1c',
    swatch: ['#2b1a10', '#5d768c', '#ffb020'],
  },
  {
    id: 'glacier',
    name: 'Glacier Day',
    backdropTop: '#7fb2d9',
    backdropBottom: '#cfe6f5',
    board: '#5b7d99',
    boardEdge: '#7d9db8',
    iceTop: '#e8f3fa',
    iceMid: '#cfe4f2',
    iceBottom: '#a9cbe4',
    ribbons: ['rgba(255,255,255,0.35)', 'rgba(190,225,250,0.30)', 'rgba(255,244,214,0.30)'],
    reflections: ['rgba(255,255,255,0.30)', 'rgba(160,210,245,0.22)', 'rgba(255,240,200,0.20)', 'rgba(255,255,255,0.18)'],
    lantern: '255,220,150',
    ringOuter: '#2563eb',
    ringMid: '#ffffff',
    ringInner: '#dc2626',
    swatch: ['#cfe6f5', '#e8f3fa', '#2563eb'],
  },
  {
    id: 'neon',
    name: 'Neon Arena',
    backdropTop: '#0d0218',
    backdropBottom: '#1d0533',
    board: '#1c0b33',
    boardEdge: '#3b1470',
    iceTop: '#2a1450',
    iceMid: '#1e0e3e',
    iceBottom: '#140830',
    ribbons: ['rgba(255,45,170,0.40)', 'rgba(0,229,255,0.36)', 'rgba(160,80,255,0.34)'],
    reflections: ['rgba(255,45,170,0.22)', 'rgba(0,229,255,0.20)', 'rgba(160,80,255,0.18)', 'rgba(255,45,170,0.14)'],
    lantern: '255,80,200',
    ringOuter: '#00b8d9',
    ringMid: '#f5f0ff',
    ringInner: '#ff2daa',
    swatch: ['#1d0533', '#2a1450', '#ff2daa'],
  },
];

export const STONE_SKINS = [
  { id: 'classic', name: 'Classic Caps', swatch: ['#ffb020', '#a855f7'] },
  { id: 'gold', name: 'Gold Trim', swatch: ['#1f2937', '#fbbf24'] },
  { id: 'aurora', name: 'Aurora Glass', swatch: ['#34ffb0', '#c084fc'] },
  { id: 'granite', name: 'Raw Granite', swatch: ['#9aa7b5', '#3d4756'] },
];

const ICE_KEY = 'northlight-curling.iceSkin';
const STONE_KEY = 'northlight-curling.stoneSkin';

function loadIndex(key, count) {
  try {
    const value = Number.parseInt(window.localStorage.getItem(key) ?? '', 10);
    return Number.isInteger(value) && value >= 0 && value < count ? value : 0;
  } catch {
    return 0;
  }
}

function saveIndex(key, value) {
  try {
    window.localStorage.setItem(key, String(value));
  } catch {
    // Private mode: the choice just will not persist.
  }
}

export function loadSkins() {
  return {
    iceSkin: loadIndex(ICE_KEY, ICE_SKINS.length),
    stoneSkin: loadIndex(STONE_KEY, STONE_SKINS.length),
  };
}

export function saveSkins(state) {
  saveIndex(ICE_KEY, state.iceSkin);
  saveIndex(STONE_KEY, state.stoneSkin);
}
