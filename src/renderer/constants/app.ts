import { APP_ID } from '@shared/app/constants';

export { APP_ID };
export { APP_NAME } from '@shared/app/constants';
export const EXPORT_FORMAT_TYPE = `${APP_ID}.providers` as const;
export const LEGACY_EXPORT_FORMAT_TYPE = 'lobsterai.providers';
export type ProviderExportFormat = typeof EXPORT_FORMAT_TYPE | typeof LEGACY_EXPORT_FORMAT_TYPE;

export const isProviderExportFormat = (value: unknown): value is ProviderExportFormat => (
  value === EXPORT_FORMAT_TYPE || value === LEGACY_EXPORT_FORMAT_TYPE
);
