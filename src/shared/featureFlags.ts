/**
 * Feature flags for controlling experimental or incomplete features.
 * Toggle these to enable/disable features globally.
 */

/**
 * Whether to enable OpenClaw skill sync (auto-detect + manual sync entry).
 * Deleting a synced skill only removes LobsterAI's copy, so the next sync
 * imports it again; handle that before turning this back on.
 */
export const ENABLE_OPENCLAW_SKILL_SYNC = false;

// Only the dedicated offline distribution enables this at build time.
declare const __XUANJI_OFFLINE__: boolean;
export const OFFLINE_EDITION = typeof __XUANJI_OFFLINE__ !== 'undefined' && __XUANJI_OFFLINE__;

// The offline bundle is assembled on Windows for both Windows and Kylin.
export function isJingweiLoginEnabled(target: { platform: string; arch: string }, offline = OFFLINE_EDITION) {
  return !offline || (target.platform === 'linux' && target.arch === 'arm64');
}

/**
 * Whether to show Expert Plaza entry points in the renderer.
 */
export const ENABLE_EXPERT_PLAZA_UI = true;

/** Jingwei credentials are never valid for the previous cloud account, phone or sync services. */
export const ENABLE_LEGACY_CLOUD_AUTH = false;
export const ENABLE_MOBILE_REMOTE_AND_CLOUD_SYNC = ENABLE_LEGACY_CLOUD_AUTH;
