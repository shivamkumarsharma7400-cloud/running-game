import type { UpgradeId } from '../types/game';

export const COIN_SVG = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none"><circle cx="12" cy="12" r="10" fill="url(#coinG)" stroke="#FFE89E" stroke-width="1.5"/><rect x="9" y="9" width="6" height="6" rx="1" stroke="#854D0E" stroke-width="1.6"/><defs><radialGradient id="coinG" cx="0.35" cy="0.3" r="0.7"><stop offset="0%" stop-color="#FFF3A8"/><stop offset="65%" stop-color="#F5B727"/><stop offset="100%" stop-color="#B77009"/></radialGradient></defs></svg>`;

export const HEART_FULL_SVG = `<svg viewBox="0 0 24 24" width="20" height="20" fill="#F43F5E"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>`;

export const HEART_EMPTY_SVG = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="rgba(255,255,255,0.3)" stroke-width="1.8"><path d="M12 20.5l-1.3-1.18C5.8 14.88 2.7 12.05 2.7 8.5 2.7 5.8 4.8 3.7 7.5 3.7c1.6 0 3.1.78 4.05 2.02L12 6.3l.45-.58C13.4 4.48 14.9 3.7 16.5 3.7c2.7 0 4.8 2.1 4.8 4.8 0 3.55-3.1 6.38-8 10.82L12 20.5z"/></svg>`;

export const SHIELD_SVG = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#38BDF8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`;

export const MAGNET_SVG = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#FBBF24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 15v-5a6 6 0 1 1 12 0v5"/><path d="M6 15h3v4H6zM15 15h3v4h-3z"/></svg>`;

export const MULTIPLIER_SVG = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#C084FC" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`;

export const AGILITY_SVG = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#34D399" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`;

export function getUpgradeIconSvg(id: UpgradeId): string {
  switch (id) {
    case 'magnet':
      return MAGNET_SVG;
    case 'shield':
      return SHIELD_SVG;
    case 'multiplier':
      return MULTIPLIER_SVG;
    case 'agility':
      return AGILITY_SVG;
  }
}
