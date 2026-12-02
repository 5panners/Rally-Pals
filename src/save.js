// Local progress: coins, stickers, settings and which courts have been played.
const KEY = 'rallypals.save.v1';

export const STICKERS = [
  { id: 'first_match', icon: '🎾', name: 'First Serve', desc: 'Play your first match' },
  { id: 'first_win', icon: '🏆', name: 'Winner Winner', desc: 'Win a match' },
  { id: 'ace', icon: '⚡', name: 'Ace!', desc: 'Serve an ace' },
  { id: 'rally10', icon: '🔟', name: 'Super Rally', desc: 'Keep a rally going for 10 hits' },
  { id: 'rally20', icon: '🌈', name: 'Mega Rally', desc: 'Keep a rally going for 20 hits' },
  { id: 'sweet10', icon: '✨', name: 'Sweet Tooth', desc: 'Hit 10 sweet spots in one match' },
  { id: 'power5', icon: '🎁', name: 'Party Animal', desc: 'Collect 5 power-ups in one match' },
  { id: 'family30', icon: '⭐', name: 'Family Stars', desc: 'Earn 30 Rally Stars in one match' },
  { id: 'snow', icon: '⛄', name: 'Snow Day', desc: 'Play at the Snowy Lodge' },
  { id: 'night', icon: '🌙', name: 'Night Owl', desc: 'Play under the floodlights' },
  { id: 'moon', icon: '🚀', name: 'One Small Step', desc: 'Play on the Moonbase' },
  { id: 'tour', icon: '🗺️', name: 'World Tour', desc: 'Play on every court' },
  { id: 'champ', icon: '👑', name: 'Champion', desc: 'Beat a Champ CPU' },
  { id: 'love', icon: '💖', name: 'Love Game', desc: 'Win a game without dropping a point' },
];

const DEFAULTS = {
  coins: 0, stickers: {}, courts: {},
  settings: { master: 0.8, music: 0.5, sfx: 1, crowd: 0.7, voice: true, highContrast: false, reducedMotion: false, gameSpeed: 1, textSize: 1 },
};

export function loadSave() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) || '{}');
    return { ...DEFAULTS, ...d, settings: { ...DEFAULTS.settings, ...(d.settings || {}) } };
  } catch { return structuredClone(DEFAULTS); }
}
export function writeSave(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode */ } }
export function stickerCount(s) { return Object.keys(s.stickers).length; }
