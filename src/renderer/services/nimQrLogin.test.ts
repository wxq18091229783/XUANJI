import { describe, expect, test } from 'vitest';

import {
  buildQrPayload,
  isPendingBindResult,
  NimQrLoginErrorCode,
  normalizeBindResult,
} from '../../shared/im/nimQrLogin';

describe('nimQrLogin helpers', () => {
  test('buildQrPayload returns raw uuid when no template is provided', () => {
    expect(buildQrPayload('uuid-1')).toBe('uuid-1');
  });

  test('buildQrPayload replaces template placeholder', () => {
    expect(buildQrPayload('uuid-1', 'nim://bind?uuid={uuid}')).toBe('nim://bind?uuid=uuid-1');
  });

  test('isPendingBindResult detects not found payload', () => {
    expect(isPendingBindResult({ code: 200, data: 'not found' })).toBe(true);
    expect(isPendingBindResult({ code: 404, msg: 'not found', data: null })).toBe(true);
  });

  test('normalizeBindResult returns credentials from success payload', () => {
    expect(normalizeBindResult({
      code: 200,
      data: {
        appkey: 'app-key',
        accid: 'bot-account',
        token: 'bot-token',
      },
    })).toEqual({
      appKey: 'app-key',
      account: 'bot-account',
      token: 'bot-token',
    });
  });

  test('normalizeBindResult throws on malformed payload', () => {
    expect(() => normalizeBindResult({ code: 200, data: {} })).toThrow(NimQrLoginErrorCode.InvalidPayload);
  });
});
