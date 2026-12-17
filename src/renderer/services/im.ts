/**
 * IM Service
 * IPC wrapper for IM gateway operations
 */
import { IM_BOT_APPLICATIONS } from '@shared/im/constants';
import type { Platform } from '@shared/platform';

import { store } from '../store';
import { captureAccountContext } from '../store/accountSessionBoundary';
import { setConfig, setError, setLoading, setStatus } from '../store/slices/imSlice';
import type {
  IMConfigResult,
  IMConnectivityTestResponse,
  IMConnectivityTestResult,
  IMGatewayConfig,
  IMGatewayResult,
  IMGatewayStatus,
  IMStatusResult,
} from '../types/im';
import { LogReporterAction, reportYdAnalyzer } from './logReporter';

const captureCurrentAccount = () => captureAccountContext(() => store.getState().auth);

type IMConfigUpdateOptions = {
  syncGateway?: boolean;
  restartGatewayIfRunning?: boolean;
  markRestartOnSave?: boolean;
  reloadStatus?: boolean;
};

const IMAnalyticsSource = {
  Settings: 'settings_im',
} as const;

const IM_MULTI_INSTANCE_PLATFORMS = new Set<Platform>([
  'dingtalk',
  'feishu',
  'qq',
  'email',
  'nim',
  'wecom',
  'telegram',
  'discord',
  'popo',
]);

const getIMGatewayAnalyticsInstances = (platform: Platform) => {
  const platformConfig = store.getState().im.config[platform as keyof IMGatewayConfig] as { instances?: Array<{ enabled?: boolean }> } | undefined;
  return Array.isArray(platformConfig?.instances) ? platformConfig.instances : [];
};

const reportIMGatewayToggled = (
  platform: Platform,
  operation: 'start' | 'stop',
  result: 'success' | 'failed',
  failureReason?: string,
): void => {
  const instances = getIMGatewayAnalyticsInstances(platform);
  const isMultiInstance = IM_MULTI_INSTANCE_PLATFORMS.has(platform);
  void reportYdAnalyzer({
    action: LogReporterAction.ImGatewayToggled,
    source: IMAnalyticsSource.Settings,
    platform,
    operation,
    result,
    platformKind: isMultiInstance ? 'multi_instance' : 'single_instance',
    enabledInstanceCount: isMultiInstance
      ? instances.filter(instance => instance.enabled === true).length
      : undefined,
    failureReason,
  });
};

class IMService {
  private statusUnsubscribe: (() => void) | null = null;
  private messageUnsubscribe: (() => void) | null = null;
  private initPromise: Promise<void> | null = null;

  /**
   * Initialize IM service (with concurrency guard to prevent duplicate init)
   */
  async init(): Promise<void> {
    if (this.initPromise) return this.initPromise;
    this.initPromise = this._doInit();
    return this.initPromise;
  }

  private async _doInit(): Promise<void> {
    // Set up status change listener
    this.statusUnsubscribe = window.electron.im.onStatusChange((status: IMGatewayStatus) => {
      store.dispatch(setStatus(status));
    });

    // Set up message listener (for logging/monitoring)
    this.messageUnsubscribe = window.electron.im.onMessageReceived((message) => {
      console.log('[IM Service] Message received:', message);
    });

    // Load initial config and status
    await this.loadConfig();
    await this.loadStatus();
  }

  /**
   * Clean up listeners
   */
  destroy(): void {
    if (this.statusUnsubscribe) {
      this.statusUnsubscribe();
      this.statusUnsubscribe = null;
    }
    if (this.messageUnsubscribe) {
      this.messageUnsubscribe();
      this.messageUnsubscribe = null;
    }
    this.initPromise = null;
  }

  /**
   * Load configuration from main process
   */
  async loadConfig(): Promise<IMGatewayConfig | null> {
    const current = captureCurrentAccount();
    try {
      store.dispatch(setLoading(true));
      const result: IMConfigResult = await window.electron.im.getConfig();
      if (!current()) return null;
      if (result.success && result.config) {
        store.dispatch(setConfig(result.config));
        return result.config;
      } else {
        store.dispatch(setError(result.error || 'Failed to load IM config'));
        return null;
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to load IM config';
      if (current()) store.dispatch(setError(message));
      return null;
    } finally {
      if (current()) store.dispatch(setLoading(false));
    }
  }

  /**
   * Load status from main process
   */
  async loadStatus(): Promise<IMGatewayStatus | null> {
    const current = captureCurrentAccount();
    try {
      const result: IMStatusResult = await window.electron.im.getStatus();
      if (!current()) return null;
      if (result.success && result.status) {
        store.dispatch(setStatus(result.status));
        return result.status;
      }
      return null;
    } catch (error) {
      console.error('[IM Service] Failed to load status:', error);
      return null;
    }
  }

  /**
   * Persist configuration and optionally trigger gateway sync/restart.
   * Settings edits and settings auth flows default to save-only; non-settings
   * callers can explicitly opt into immediate gateway activation.
   */
  async updateConfig(
    config: Partial<IMGatewayConfig>,
    options: IMConfigUpdateOptions = {},
  ): Promise<boolean> {
    const current = captureCurrentAccount();
    try {
      store.dispatch(setLoading(true));
      const syncGateway = options.syncGateway ?? false;
      const result: IMGatewayResult = await window.electron.im.setConfig(config, {
        syncGateway,
        restartGatewayIfRunning: options.restartGatewayIfRunning ?? syncGateway,
        markRestartOnSave: options.markRestartOnSave,
      });
      if (!current()) return false;
      if (result.success) {
        // Reload config to get merged values
        await this.loadConfig();
        if (!current()) return false;
        if (syncGateway || options.reloadStatus) {
          await this.loadStatus();
          if (!current()) return false;
        }
        return true;
      } else {
        store.dispatch(setError(result.error || 'Failed to update IM config'));
        return false;
      }
    } catch (error) {
      if (!current()) return false;
      const message = error instanceof Error ? error.message : 'Failed to update IM config';
      store.dispatch(setError(message));
      return false;
    } finally {
      if (current()) store.dispatch(setLoading(false));
    }
  }

  /**
   * Persist configuration to DB without triggering gateway sync/restart.
   * Used by onBlur handlers to save field values silently.
   */
  async persistConfig(config: Partial<IMGatewayConfig>): Promise<boolean> {
    const current = captureCurrentAccount();
    try {
      const result: IMGatewayResult = await window.electron.im.setConfig(config, { syncGateway: false });
      if (!current()) return false;
      if (result.success) {
        return true;
      } else {
        console.error('[IM Service] Failed to persist config:', result.error);
        return false;
      }
    } catch (error) {
      if (!current()) return false;
      console.error('[IM Service] Failed to persist config:', error);
      return false;
    }
  }

  /**
   * Sync IM gateway config if IM-related settings changed.
   * Called from the global Settings Save button.
   */
  async saveAndSyncConfig(): Promise<boolean> {
    const current = captureCurrentAccount();
    try {
      const result: IMGatewayResult = await window.electron.im.syncConfig();
      if (!current()) return false;
      if (result.success) {
        await this.loadStatus();
        if (!current()) return false;
      }
      return result.success;
    } catch (error) {
      if (!current()) return false;
      console.error('[IM Service] Failed to sync IM config:', error);
      return false;
    }
  }

  /**
   * Start a gateway
   */
  async startGateway(platform: Platform): Promise<boolean> {
    const current = captureCurrentAccount();
    try {
      store.dispatch(setLoading(true));
      store.dispatch(setError(null));
      const result: IMGatewayResult = await window.electron.im.startGateway(platform);
      if (!current()) return false;
      if (result.success) {
        await this.loadStatus();
        if (!current()) return false;
        reportIMGatewayToggled(platform, 'start', 'success');
        return true;
      } else {
        store.dispatch(setError(result.error || `Failed to start ${platform} gateway`));
        reportIMGatewayToggled(platform, 'start', 'failed', result.error ? 'gateway_error' : 'unknown');
        return false;
      }
    } catch (error) {
      if (!current()) return false;
      const message = error instanceof Error ? error.message : `Failed to start ${platform} gateway`;
      store.dispatch(setError(message));
      reportIMGatewayToggled(platform, 'start', 'failed', 'unknown');
      return false;
    } finally {
      if (current()) store.dispatch(setLoading(false));
    }
  }

  /**
   * Stop a gateway
   */
  async stopGateway(platform: Platform): Promise<boolean> {
    const current = captureCurrentAccount();
    try {
      store.dispatch(setLoading(true));
      const result: IMGatewayResult = await window.electron.im.stopGateway(platform);
      if (!current()) return false;
      if (result.success) {
        await this.loadStatus();
        if (!current()) return false;
        reportIMGatewayToggled(platform, 'stop', 'success');
        return true;
      } else {
        store.dispatch(setError(result.error || `Failed to stop ${platform} gateway`));
        reportIMGatewayToggled(platform, 'stop', 'failed', result.error ? 'gateway_error' : 'unknown');
        return false;
      }
    } catch (error) {
      if (!current()) return false;
      const message = error instanceof Error ? error.message : `Failed to stop ${platform} gateway`;
      store.dispatch(setError(message));
      reportIMGatewayToggled(platform, 'stop', 'failed', 'unknown');
      return false;
    } finally {
      if (current()) store.dispatch(setLoading(false));
    }
  }

  /**
   * Test gateway connectivity and conversation readiness
   */
  async testGateway(
    platform: Platform,
    configOverride?: Partial<IMGatewayConfig>
  ): Promise<IMConnectivityTestResult | null> {
    const current = captureCurrentAccount();
    try {
      store.dispatch(setLoading(true));
      const result: IMConnectivityTestResponse = await window.electron.im.testGateway(platform, configOverride);
      if (!current()) return null;
      if (result.success && result.result) {
        return result.result;
      }
      store.dispatch(setError(result.error || `Failed to test ${platform} connectivity`));
      return null;
    } catch (error) {
      if (!current()) return null;
      const message = error instanceof Error ? error.message : `Failed to test ${platform} connectivity`;
      store.dispatch(setError(message));
      return null;
    } finally {
      if (current()) store.dispatch(setLoading(false));
    }
  }

  /**
   * Get current config from store
   */
  getConfig(): IMGatewayConfig {
    return store.getState().im.config;
  }

  /**
   * Get current status from store
   */
  getStatus(): IMGatewayStatus {
    return store.getState().im.status;
  }

  /**
   * Check if any gateway is connected
   */
  isAnyConnected(): boolean {
    const status = this.getStatus();
    return IM_BOT_APPLICATIONS.some(p => {
      const s = status[p];
      return 'instances' in s ? s.instances.some(instance => instance.connected) : s.connected;
    });
  }

  /**
   * List pending pairing requests and approved allowFrom for a platform
   */
  async listPairingRequests(platform: string) {
    return window.electron.im.listPairingRequests(platform);
  }

  /**
   * Approve a pairing code
   */
  async approvePairingCode(platform: string, code: string) {
    return window.electron.im.approvePairingCode(platform, code);
  }

  /**
   * Reject a pairing request
   */
  async rejectPairingRequest(platform: string, code: string) {
    return window.electron.im.rejectPairingRequest(platform, code);
  }

  /**
   * Fetch the OpenClaw config schema (JSON Schema + uiHints) from the gateway.
   */
  async getOpenClawConfigSchema(): Promise<{ schema: Record<string, unknown>; uiHints: Record<string, Record<string, unknown>> } | null> {
    try {
      const result = await window.electron.im.getOpenClawConfigSchema();
      if (result.success && result.result) {
        return result.result;
      }
      return null;
    } catch {
      return null;
    }
  }
}

export const imService = new IMService();
