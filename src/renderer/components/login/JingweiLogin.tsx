import './jingweiLogin.css';

import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';

import { JingweiError, type JingweiLoginApi } from '../../../shared/jingwei/constants';
import { jingweiTranslations } from '../../../shared/jingwei/copy';

declare global {
  interface Window { jingweiLogin: JingweiLoginApi }
}

const locale = navigator.language.startsWith('zh') ? 'zh' : 'en';
const t = (key: keyof typeof jingweiTranslations.zh) => jingweiTranslations[locale][key];

function Brand() {
  return <aside>
    <div className="identity">
      <img src="./logo.png" alt="" />
      <div><strong>{t('jingweiAppName')}</strong><small>XUANJI</small></div>
    </div>
    <svg className="globe" viewBox="0 0 440 440" aria-hidden="true">
      <defs>
        <radialGradient id="a" cx=".3" cy=".2" r=".8">
          <stop stopColor="#f4f7ff" stopOpacity=".8" />
          <stop offset=".56" stopColor="#8793ff" stopOpacity=".45" />
          <stop offset="1" stopColor="#6f58df" stopOpacity=".06" />
        </radialGradient>
        <linearGradient id="b" x2="1" y2="1">
          <stop stopColor="#fff" /><stop offset=".6" stopColor="#e3edff" /><stop offset="1" stopColor="#f9bb88" />
        </linearGradient>
      </defs>
      <g transform="translate(220 220) rotate(-21)" fill="none" stroke="#fff">
        <circle r="189" opacity=".26" strokeDasharray="2 6" />
        <circle r="158" opacity=".22" />
        <circle r="128" fill="url(#a)" strokeOpacity=".8" />
        <g opacity=".48">
          {[35, 68, 96, 117].map(radius => <ellipse key={radius} rx={radius} ry="128" />)}
          {[-103, -77, -42, 0, 42, 77, 103].map(y => {
            const rx = Math.sqrt(128 ** 2 - y ** 2);
            return <ellipse key={y} rx={rx} ry={rx * .16} cy={y * .987} />;
          })}
        </g>
        <g stroke="url(#b)" strokeWidth="2">
          <ellipse rx="210" ry="59" transform="rotate(-12)" />
          <ellipse rx="168" ry="54" transform="rotate(77)" opacity=".68" />
        </g>
        <circle cx="180" cy="-62" r="5" fill="#ffdb9e" />
        <circle cx="-176" cy="63" r="4" fill="white" />
        <circle cx="41" cy="161" r="3" fill="white" />
        <path d="M -115 -136 h24 M -103 -148 v24 M 122 112 h14 M 129 105 v14" />
      </g>
    </svg>
    <div className="tagline">{t('jingweiBrand')}</div>
  </aside>;
}

const empty = { baseUrl: '', mcpUrl: '' };

function JingweiLogin() {
  const [settings, setSettings] = useState(empty);
  const [draft, setDraft] = useState(empty);
  const [editing, setEditing] = useState(false);
  const [account, setAccount] = useState('');
  const [password, setPassword] = useState('');
  const [ready, setReady] = useState(false);
  const [visible, setVisible] = useState(false);
  const [pending, setPending] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<JingweiError>();
  useEffect(() => {
    window.jingweiLogin.defaults().then(defaults => {
      setSettings({ baseUrl: defaults.baseUrl, mcpUrl: defaults.mcpUrl });
      if (defaults.expired) setError(JingweiError.Expired);
      setReady(true);
    }).catch(() => setError(JingweiError.Unavailable));
  }, []);

  const disabled = !ready || pending || starting;
  function configure(open: boolean) {
    setVisible(false);
    setPassword('');
    setError(undefined);
    setDraft(settings);
    setEditing(open);
  }
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (disabled) return;
    setPending(true);
    setError(undefined);
    try {
      const result = await window.jingweiLogin.configure(draft);
      if (result.ok) {
        setSettings(result.value);
        setEditing(false);
      } else setError(result.error);
    } catch { setError(JingweiError.Save); }
    finally { setPending(false); }
  }
  async function enter(local: boolean) {
    if (disabled) return;
    if (!local && !settings.baseUrl) {
      // Only platform settings can change where a password is sent.
      configure(true);
      setError(JingweiError.Configuration);
      return;
    }
    setError(undefined);
    setVisible(false);
    setPending(true);
    setPassword('');
    try {
      const result = local ? await window.jingweiLogin.local() : await window.jingweiLogin.signIn({ account, password });
      if (result.ok) setStarting(true);
      else setError(result.error);
    } catch { setError(JingweiError.Unavailable); }
    finally { setPending(false); }
  }

  return <main>
    <Brand />
    {editing ? <form key="settings" onSubmit={save} autoComplete="off">
      <h1>{t('jingweiSettings')}</h1>
      <p>{t('jingweiSettingsHint')}</p>
      <fieldset disabled={disabled}>
        <label htmlFor="url">{t('jingweiPlatform')}</label>
        <input id="url" type="url" placeholder="https://jingwei.example.com" value={draft.baseUrl}
          autoCapitalize="none" onChange={e => setDraft({ ...draft, baseUrl: e.target.value })} />
        <label htmlFor="mcp">{t('jingweiMcp')}</label>
        <input id="mcp" type="url" placeholder="https://jingwei.example.com/mcp" value={draft.mcpUrl}
          autoCapitalize="none" onChange={e => setDraft({ ...draft, mcpUrl: e.target.value })} />
        <p className="hint">{t('jingweiOptional')}</p>
        <div className="feedback" role="alert">{error && t(error)}</div>
        <button className="submit">{t(pending ? 'jingweiSaving' : 'jingweiSave')}</button>
        <button type="button" className="local" onClick={() => configure(false)}>{t('jingweiBack')}</button>
      </fieldset>
    </form> : <form key="login" onSubmit={e => { e.preventDefault(); void enter(false); }} autoComplete="off">
      <div className="heading">
        <h1>{t('jingweiLoginTitle')}</h1>
        <button className="settings" type="button" disabled={disabled} onClick={() => configure(true)}>
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            <path d="M3 6h4m5 0h9M3 17h10m5 0h3" /><circle cx="9.5" cy="6" r="2.5" /><circle cx="15.5" cy="17" r="2.5" />
          </svg>
          {t('jingweiSettings')}
        </button>
      </div>
      <p className="platform" title={settings.baseUrl}>{settings.baseUrl || t('jingweiLocalHint')}</p>
      <fieldset disabled={disabled}>
        <label htmlFor="account">{t('jingweiAccount')}</label>
        <input id="account" value={account} autoCapitalize="none" required
          placeholder={t('jingweiAccountHint')} onChange={e => setAccount(e.target.value)} />
        <label htmlFor="password">{t('jingweiPassword')}</label>
        <div className="secret">
          <input id="password" type={visible ? 'text' : 'password'} value={password} required
            autoComplete="off" placeholder={t('jingweiPasswordHint')} onChange={e => setPassword(e.target.value)} />
          <button type="button" className="eye" aria-label={t(visible ? 'jingweiConceal' : 'jingweiReveal')}
            onClick={() => setVisible(!visible)}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round">
              <path d="M2 12Q12 -3 22 12Q12 27 2 12Z" /><circle cx="12" cy="12" r="3" />
              {!visible && <path d="M4 4L20 20" />}
            </svg>
          </button>
        </div>
        <div className="feedback" role="alert">{error && t(error)}</div>
        <button className="submit" disabled={!account.trim() || !password}>
          {t(starting ? 'jingweiStarting' : pending ? 'jingweiSigningIn' : 'jingweiLogin')}
        </button>
        <button className="local" type="button" onClick={() => void enter(true)}>{t('jingweiLocal')}</button>
      </fieldset>
      <footer>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
          <rect x="5" y="10" width="14" height="11" rx="3" /><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" />
        </svg>{t('jingweiPrivacy')}
      </footer>
    </form>}
  </main>;
}

document.documentElement.lang = locale;
createRoot(document.getElementById('root')!).render(<JingweiLogin />);
