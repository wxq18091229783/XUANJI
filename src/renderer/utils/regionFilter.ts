import type { RetainedImPlatform } from '@shared/dshEngine/hostConstants';
import { IM_BOT_APPLICATIONS } from '@shared/im/constants';
import { PlatformRegistry } from '@shared/platform';

export const getVisibleIMPlatforms = (
  language: 'zh' | 'en',
  applications = IM_BOT_APPLICATIONS,
): readonly RetainedImPlatform[] => {
  const candidates = language === 'zh'
    ? PlatformRegistry.platformsByRegion('china')
    : PlatformRegistry.platforms;
  return candidates.filter((platform): platform is RetainedImPlatform => applications.some(id => id === platform));
};
