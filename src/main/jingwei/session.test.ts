import { describe, expect, test, vi } from 'vitest';

import { JingweiError } from '../../shared/jingwei/constants';
import { JingweiSession, normalizeSettings, profileKey, type Transport } from './session';

const baseUrl = 'https://jingwei.example.com';
const config = { baseUrl, mcpUrl: baseUrl + '/mcp' };
const user = { account: ' employee ', password: '密碼 å+🌟' };

describe('Jingwei sign-in', () => {
  test('both URLs are optional, and login without MCP never contacts it', async () => {
    const empty = { baseUrl: '', mcpUrl: '' };
    expect(normalizeSettings(empty)).toEqual(empty);
    expect(normalizeSettings({ ...empty, mcpUrl: baseUrl + '/edge/mcp' })).toEqual({
      baseUrl: baseUrl + '/edge', mcpUrl: baseUrl + '/edge/mcp',
    });
    const transport = vi.fn<Transport>(async () => Response.json({ accessToken: 'access' }));
    await expect(JingweiSession.signIn(empty, user, transport, vi.fn())).rejects.toThrow(JingweiError.Configuration);
    expect(transport).not.toHaveBeenCalled();
    const session = await JingweiSession.signIn({ ...empty, baseUrl }, user, transport, vi.fn());
    expect(session.profile).toEqual({ baseUrl, mcpUrl: '', account: 'employee' });
    expect(transport.mock.calls[0][0]).toBe(baseUrl + '/api/v1/users/login');
    const init = transport.mock.calls[0][1];
    expect(init.redirect).toBe('error');
    expect(JSON.parse(String(init.body))).toEqual({
      email: 'employee', password: Buffer.from(user.password).toString('base64'),
    });
    expect(() => session.post({}, {}, 0)).toThrow(JingweiError.Configuration);
    expect(transport).toHaveBeenCalledTimes(1);
    session.close();
  });

  test('credentials never travel over HTTP or to another origin', async () => {
    const transport = vi.fn<Transport>();
    for (const settings of [
      { ...config, baseUrl: 'http://127.0.0.1:28585' }, { ...config, baseUrl: 'https://id:pwd@example.com' },
      { ...config, mcpUrl: 'https://elsewhere.example/mcp' }, { ...config, mcpUrl: baseUrl + '/mcp?token=secret' },
    ]) {
      await expect(JingweiSession.signIn(settings, user, transport, vi.fn())).rejects.toThrow(JingweiError.Address);
    }
    expect(transport).not.toHaveBeenCalled();
  });

  test('the local profile key separates users and platforms but ignores optional MCP', () => {
    const profile = { ...config, account: user.account };
    expect(profileKey(profile)).not.toEqual(profileKey({ ...profile, account: 'other' }));
    expect(profileKey(profile)).not.toEqual(profileKey({ ...profile, baseUrl: baseUrl + '/other' }));
    expect(profileKey(profile)).toEqual(profileKey({ ...profile, mcpUrl: '' }));
  });

  test('401 without a refresh token expires once, without repeating the password', async () => {
    const expired = vi.fn();
    const transport = vi.fn<Transport>().mockResolvedValueOnce(Response.json({ accessToken: 'a' }))
      .mockResolvedValueOnce(new Response(null, { status: 401 }));
    const login = await JingweiSession.signIn(config, user, transport, expired);
    await expect(login.post({}, {}, 0)).rejects.toThrow(JingweiError.Expired);
    await expect(login.ready()).rejects.toThrow(JingweiError.Expired);
    expect(expired).toHaveBeenCalledTimes(1);
    expect(transport).toHaveBeenCalledTimes(2);
  });

  test('ambiguous simultaneous refresh failure ends the session with one attempt', async () => {
    const expired = vi.fn();
    let refreshes = 0;
    const login = await JingweiSession.signIn(config, user, async url => {
      if (url.endsWith('/login')) return Response.json({ accessToken: 'a', refreshToken: 'one' });
      if (url.endsWith('/refresh')) { refreshes++; throw new Error('network'); }
      return new Response(null, { status: 401 });
    }, expired);
    await Promise.allSettled([login.post({}, {}, 0), login.post({}, {}, 0)]);
    expect(refreshes).toBe(1);
    expect(expired).toHaveBeenCalledTimes(1);
    expect(login.signal.aborted).toBe(true);
  });

  test('loads pagination with the user bearer and does not choose an ontology', async () => {
    const first = '11111111-2222-4333-8444-555555555555';
    const second = '22222222-2222-4333-8444-555555555555';
    const login = await JingweiSession.signIn(config, user, async (url, init) => {
      if (url.endsWith('/login')) return Response.json({ accessToken: 'test' });
      expect(new Headers(init.headers).get('Authorization')).toBe('Bearer test');
      expect(init.method).toBe('GET');
      if (url.endsWith('&after=a%2Bb')) return Response.json({ data: [{ id: second, name: 'two' }] });
      return Response.json({ data: [{ id: first, displayName: 'one', publicationStatus: { active: { releaseId: 'r' } } }],
        paging: { after: 'a+b' } });
    }, vi.fn());
    expect(await login.ontologies()).toEqual([
      { id: first, name: 'one', published: true }, { id: second, name: 'two', published: false },
    ]);
    login.close();
  });
});
