import type { RetainedImPlatform } from '../dshEngine/hostConstants';

// The runtime still understands legacy channels for saved sessions and migrations.
export const IM_BOT_APPLICATIONS: readonly RetainedImPlatform[] = [];

export const ImIpcChannel = {
  ConfigGet: 'im:config:get',
  ConfigSet: 'im:config:set',
  GatewayStart: 'im:gateway:start',
  GatewayStop: 'im:gateway:stop',
  GatewayTest: 'im:gateway:test',
  StatusGet: 'im:status:get',
  StatusChange: 'im:status:change',
  MessageReceived: 'im:message:received',
  PairingList: 'im:pairing:list',
  PairingApprove: 'im:pairing:approve',
  PairingReject: 'im:pairing:reject',
} as const;
