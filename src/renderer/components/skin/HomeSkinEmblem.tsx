import React, { useState } from 'react';

import { i18nService } from '@/services/i18n';

import { SkinAssetSlot } from '../../../shared/skin/constants';
import { useSkinAsset } from '../../providers/SkinProvider';

interface HomeSkinEmblemProps {
  className?: string;
  /** When true, render only if the active skin provides a custom emblem asset. */
  onlyWhenCustom?: boolean;
}

const HomeSkinEmblem: React.FC<HomeSkinEmblemProps> = ({ className, onlyWhenCustom = false }) => {
  const assetUrl = useSkinAsset(SkinAssetSlot.HomeEmblem);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const shouldUseSkinAsset = Boolean(assetUrl && failedUrl !== assetUrl);
  if (onlyWhenCustom && !shouldUseSkinAsset) {
    return null;
  }
  const imageClassName = [
    className,
    shouldUseSkinAsset ? 'rounded-xl object-cover' : 'scale-[1.18]',
  ].filter(Boolean).join(' ');

  return (
    <img
      src={shouldUseSkinAsset ? assetUrl ?? 'logo.png' : 'logo.png'}
      alt={i18nService.t('appName')}
      draggable={false}
      onError={() => {
        if (assetUrl) setFailedUrl(assetUrl);
      }}
      className={imageClassName}
    />
  );
};

export default HomeSkinEmblem;
