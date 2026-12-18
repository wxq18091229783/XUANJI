import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import type { JingweiProfile } from '../../../shared/jingwei/constants';
import { i18nService } from '../../services/i18n';

export default function JingweiAccount({ collapsed }: { collapsed: boolean }) {
  const [profile, setProfile] = useState<JingweiProfile | null>();
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  useEffect(() => { void window.electron.jingwei.account().then(setProfile); }, []);
  useEffect(() => {
    if (!open) return;
    const close = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [open]);
  if (profile === undefined) return null;
  const label = profile?.account ?? i18nService.t('jingweiLocalProfile');
  const rect = anchor.current?.getBoundingClientRect();
  return <>
    <button ref={anchor} title={label} aria-expanded={open} type="button" onClick={() => { setConfirm(false); setOpen(true); }}
      className="flex max-w-full items-center gap-2 rounded-lg p-1 hover:bg-surface-raised">
      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-sm font-semibold text-indigo-700">
        {Array.from(label)[0]?.toUpperCase()}
      </span>
      {!collapsed && <span className="max-w-28 truncate text-sm text-foreground">{label}</span>}
    </button>
    {open && rect && createPortal(
      <div className="fixed inset-0 z-[9999]" onMouseDown={() => setOpen(false)}>
        <div className="fixed w-72 rounded-2xl border border-border bg-surface p-4 text-sm text-foreground shadow-xl"
          style={{ left: Math.max(8, rect.left), bottom: window.innerHeight - rect.top + 6 }}
          onMouseDown={e => e.stopPropagation()}>
          <div className="flex items-center gap-3">
            <img className="size-8" src="./connector-icons/jingwei.png" alt="" />
            <div className="min-w-0">
              <div className="truncate font-semibold" title={label}>{label}</div>
              <div className="truncate text-xs text-secondary" title={profile?.baseUrl}>{profile?.baseUrl}</div>
            </div>
          </div>
          {confirm && <p className="mt-3 text-xs text-secondary">{i18nService.t('jingweiLeave')}</p>}
          <button className="mt-4 w-full rounded-lg border border-border py-2 hover:bg-surface-raised"
            onClick={() => { if (confirm) void window.electron.jingwei.signOut(); else setConfirm(true); }}>
            {i18nService.t(confirm ? 'jingweiRestart' : profile ? 'jingweiSignOut' : 'jingweiUseLogin')}
          </button>
        </div>
      </div>, document.body)}
  </>;
}
