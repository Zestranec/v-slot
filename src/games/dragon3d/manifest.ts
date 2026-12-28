import type { GameManifest } from '@/engine/headless';

export const manifest: GameManifest = {
  id: 'dragon3d',
  title: 'Dragon Hoard 3D',
  subtitle: "3D · 4×5 · 20 lines · Dragon's Nest",
  thumbnail: 'games/dragon3d/thumb.jpg',
  loadingArt: 'games/dragon3d/symbols/egg.webp',
  accent: 0xFF9A1F,
  load: () => import('./index').then(m => m.default),
};
