import { DEFAULT_COMPANION_SKIN, DesktopCompanionSize } from './constants';

export const CompanionSkinKind = {
  /** The app icon on a disc; task status appears in a small badge. */
  Brand: 'brand',
  Image: 'image',
} as const;
export type CompanionSkinKind = typeof CompanionSkinKind[keyof typeof CompanionSkinKind];

export interface CompanionSkin {
  id: string;
  nameKey: string;
  kind: CompanionSkinKind;
  /** Relative to the companion page; null unless the kind is image. */
  asset: string | null;
  /** Optional Codex-compatible pet.json manifest path (relative to companion page). */
  petManifest?: string;
  /** Accent used for skin selection highlights. */
  accent: string;
}

export const COMPANION_SKINS: readonly CompanionSkin[] = [
  { id: DEFAULT_COMPANION_SKIN, nameKey: 'desktopCompanionSkinLobster', kind: CompanionSkinKind.Brand, asset: null, accent: '#8538B7' },
];

export function normalizeCompanionSkin(value: unknown): string {
  return typeof value === 'string' && COMPANION_SKINS.some(skin => skin.id === value) ? value : DEFAULT_COMPANION_SKIN;
}

export function getCompanionSkin(id: string): CompanionSkin {
  return COMPANION_SKINS.find(skin => skin.id === id) ?? COMPANION_SKINS[0];
}

export function skinHasPetAtlas(id: string): boolean {
  const skin = getCompanionSkin(id);
  return skin.kind === CompanionSkinKind.Image && !!skin.petManifest;
}

/** The orb window for a skin. */
export function companionOrbSize(id: string): { width: number; height: number } {
  return getCompanionSkin(id).kind === CompanionSkinKind.Brand ? DesktopCompanionSize.BrandOrb : DesktopCompanionSize.Orb;
}
