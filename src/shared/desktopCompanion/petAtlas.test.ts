import { describe, expect, test } from 'vitest';

import { DEFAULT_COMPANION_SKIN } from './constants';
import {
  computePetAtlasLayout,
  findVerticalAlphaBounds,
  normalizePetManifest,
  PET_ATLAS_CELL_HEIGHT,
  PET_ATLAS_CELL_WIDTH,
  PET_ATLAS_COLUMNS,
  PET_ATLAS_STANDING_BOTTOM_RATIO,
  PET_ATLAS_STANDING_TOP_RATIO,
  PET_ATLAS_V1_ROWS,
  PET_ATLAS_V2_ROWS,
  PetAction,
  type PetActionResolutionInput,
  PetAtlasVersion,
  PetDragDirection,
  PetHoverBeat,
  resolvePetAction,
} from './petAtlas';
import { COMPANION_SKINS, CompanionSkinKind, normalizeCompanionSkin, skinHasPetAtlas } from './skins';

const base: PetActionResolutionInput = {
  skinKind: CompanionSkinKind.Image,
  hasAtlas: true,
  mood: 'idle',
  dragDirection: PetDragDirection.None,
  landing: false,
  hovering: false,
  launcherOpen: false,
  panelOpen: false,
  reducedMotion: false,
  hoverBeat: PetHoverBeat.Waving,
};

describe('Codex pet atlas manifest', () => {
  test('parses Codex v1 and v2 manifests and resolves relative spritesheet paths', () => {
    const v2 = normalizePetManifest(
      { id: 'ruanruanxia', displayName: '软软虾', spriteVersionNumber: 2, spritesheetPath: 'spritesheet.webp' },
      './desktop-companion/pets/ruanruanxia/pet.json',
    );
    expect(v2).not.toBeNull();
    expect(v2!.version).toBe(PetAtlasVersion.V2);
    expect(v2!.rows).toBe(PET_ATLAS_V2_ROWS);
    expect(v2!.columns).toBe(PET_ATLAS_COLUMNS);
    expect(v2!.cellWidth).toBe(PET_ATLAS_CELL_WIDTH);
    expect(v2!.cellHeight).toBe(PET_ATLAS_CELL_HEIGHT);
    expect(v2!.spritesheetUrl).toBe('./desktop-companion/pets/ruanruanxia/spritesheet.webp');

    const v1 = normalizePetManifest(
      { id: 'classic', spriteVersionNumber: 1 },
      './desktop-companion/pets/classic/pet.json',
    );
    expect(v1!.version).toBe(PetAtlasVersion.V1);
    expect(v1!.rows).toBe(PET_ATLAS_V1_ROWS);
  });
});

describe('Codex pet action state machine', () => {
  test('stays completely still in calm idle, brand skin, reduced motion, snooze, and file-drop states', () => {
    expect(resolvePetAction(base)).toBeNull();
    expect(resolvePetAction({ ...base, skinKind: CompanionSkinKind.Brand, hovering: true })).toBeNull();
    expect(resolvePetAction({ ...base, reducedMotion: true, hovering: true })).toBeNull();
    expect(resolvePetAction({ ...base, hasAtlas: false, hovering: true })).toBeNull();
    expect(resolvePetAction({ ...base, mood: 'snooze', hovering: true })).toBeNull();
    expect(resolvePetAction({ ...base, mood: 'catch', hovering: true })).toBeNull();
    expect(resolvePetAction({ ...base, mood: 'curious', hovering: true })).toBeNull();
  });

  test('maps agent moods to failed, waiting, working, and review rows', () => {
    expect(resolvePetAction({ ...base, mood: 'error' })).toBe(PetAction.Failed);
    expect(resolvePetAction({ ...base, mood: 'attention' })).toBe(PetAction.Waiting);
    expect(resolvePetAction({ ...base, mood: 'working' })).toBe(PetAction.Working);
    expect(resolvePetAction({ ...base, mood: 'done' })).toBe(PetAction.Review);
  });

  test('plays only waving and jumping on hover/launcher and prioritizes drag and landing', () => {
    expect(resolvePetAction({ ...base, hovering: true, mood: 'working', hoverBeat: PetHoverBeat.Waving })).toBe(PetAction.Waving);
    expect(resolvePetAction({ ...base, launcherOpen: true, hoverBeat: PetHoverBeat.Jumping })).toBe(PetAction.Jumping);
    expect(resolvePetAction({ ...base, launcherOpen: true, panelOpen: true, hoverBeat: PetHoverBeat.Waving })).toBeNull();
    expect(resolvePetAction({ ...base, hovering: true, landing: true })).toBeNull();
    expect(resolvePetAction({ ...base, landing: true, dragDirection: PetDragDirection.Right })).toBe(PetAction.RunningRight);
    expect(resolvePetAction({ ...base, dragDirection: PetDragDirection.Left })).toBe(PetAction.RunningLeft);
    expect(resolvePetAction({ ...base, dragDirection: PetDragDirection.Hold })).toBe(PetAction.Jumping);
  });
});

describe('Codex pet atlas layout calibration', () => {
  test('scans RGBA alpha channel to locate vertical standing bounds', () => {
    const w = 4;
    const h = 10;
    const rgba = new Uint8ClampedArray(w * h * 4);
    // Faint fringe at row 1 (below threshold 16) should be ignored.
    rgba[(1 * w + 2) * 4 + 3] = 10;
    // Opaque pixels from row 3 through row 7 -> [3, 8).
    rgba[(3 * w + 1) * 4 + 3] = 200;
    rgba[(7 * w + 0) * 4 + 3] = 255;

    expect(findVerticalAlphaBounds(rgba, w, h)).toEqual({ top: 3, bottom: 8 });
    expect(findVerticalAlphaBounds(new Uint8ClampedArray(w * h * 4), w, h)).toBeNull();
    expect(findVerticalAlphaBounds(rgba, 0, h)).toBeNull();
  });

  test('matches standing character height and vertical center to the static skin box', () => {
    // Tall skin (e.g. xingxingxing 220x256): static fills full 64px height.
    const tall = computePetAtlasLayout({
      boxSize: 64,
      cellWidth: PET_ATLAS_CELL_WIDTH,
      cellHeight: PET_ATLAS_CELL_HEIGHT,
      staticWidth: 220,
      staticHeight: 256,
    });
    expect(tall).toEqual({ displayWidth: 81, displayHeight: 88, offsetY: -6 });
    const tallRenderedStandingHeight = tall.displayHeight * (PET_ATLAS_STANDING_BOTTOM_RATIO - PET_ATLAS_STANDING_TOP_RATIO);
    expect(Math.abs(tallRenderedStandingHeight - 64)).toBeLessThan(0.5);

    // Wide skin (e.g. ruanruanxia 276x256): static fits width=64, height=59.36px.
    const wide = computePetAtlasLayout({
      boxSize: 64,
      cellWidth: PET_ATLAS_CELL_WIDTH,
      cellHeight: PET_ATLAS_CELL_HEIGHT,
      staticWidth: 276,
      staticHeight: 256,
    });
    expect(wide).toEqual({ displayWidth: 75, displayHeight: 81, offsetY: -5.5 });
    const wideStaticHeight = 64 * (256 / 276);
    const wideRenderedStandingHeight = wide.displayHeight * (PET_ATLAS_STANDING_BOTTOM_RATIO - PET_ATLAS_STANDING_TOP_RATIO);
    expect(Math.abs(wideRenderedStandingHeight - wideStaticHeight)).toBeLessThan(0.5);
  });

  test('respects custom standing bounds and falls back cleanly on invalid input', () => {
    const custom = computePetAtlasLayout({
      boxSize: 64,
      cellWidth: 100,
      cellHeight: 200,
      standingBounds: { top: 40, bottom: 140 }, // height 100, center 90 (10px above cell center 100)
    });
    // target 64 / 100 * 200 = 128 height; center offset = -(90 - 100) * (128/200) = +6.4 -> +6.5
    expect(custom).toEqual({ displayWidth: 64, displayHeight: 128, offsetY: 6.5 });

    const fallback = computePetAtlasLayout({
      boxSize: 64,
      cellWidth: PET_ATLAS_CELL_WIDTH,
      cellHeight: PET_ATLAS_CELL_HEIGHT,
      standingBounds: { top: 200, bottom: 100 },
    });
    expect(fallback).toEqual({ displayWidth: 81, displayHeight: 88, offsetY: -6 });

    expect(computePetAtlasLayout({ boxSize: 0, cellWidth: 192, cellHeight: 208 })).toEqual({
      displayWidth: 0,
      displayHeight: 0,
      offsetY: 0,
    });
  });
});

describe('companion character catalog', () => {
  test('only exposes the brand and maps saved sea characters back to it', () => {
    expect(COMPANION_SKINS).toHaveLength(1);
    expect(COMPANION_SKINS[0]).toMatchObject({ id: DEFAULT_COMPANION_SKIN, kind: CompanionSkinKind.Brand });
    expect(skinHasPetAtlas(DEFAULT_COMPANION_SKIN)).toBe(false);
    for (const id of ['ruanruanxia', 'xingxingxing', 'shaee', 'zhangduoduo', 'jingyiming', 'liuliuyu', 'danpapa', 'qingqingpiao']) {
      expect(normalizeCompanionSkin(id)).toBe(DEFAULT_COMPANION_SKIN);
      expect(skinHasPetAtlas(id)).toBe(false);
    }
  });
});
