import { type GraphResult, JingweiError, type JingweiResult } from '../../shared/jingwei/constants';
import { SettingsTabId } from '../components/settings/settingsTabs';
import { AppDeepLinkEvent } from './appDeepLink';

export function openModelSettings() {
  window.dispatchEvent(new CustomEvent(AppDeepLinkEvent.Navigate, { detail: { kind: 'settings', tab: SettingsTabId.Model } }));
}

export async function jingweiRequest<T>(request: Promise<GraphResult<T>>): Promise<GraphResult<T>>;
export async function jingweiRequest(request: Promise<JingweiResult>): Promise<JingweiResult>;
export async function jingweiRequest(request: Promise<JingweiResult>): Promise<JingweiResult> {
  try { return await request; }
  catch { return { ok: false, error: JingweiError.Unavailable }; }
}
