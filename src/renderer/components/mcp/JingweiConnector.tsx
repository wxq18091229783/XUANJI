import React, { useEffect, useState } from 'react';

import {
  type GraphAnswer, GraphVersion, isOntologyId, type JingweiError, type Ontology, QuestionLimit,
} from '../../../shared/jingwei/constants';
import { i18nService } from '../../services/i18n';
import { jingweiRequest } from '../../services/jingwei';

const button = 'rounded-lg border border-border px-3 py-2 text-sm hover:bg-surface-raised disabled:opacity-50';
const field = 'min-w-0 rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground';
const Manual = 'manual';

function Answer({ answer }: { answer: GraphAnswer }) {
  const table = answer.result;
  return <div aria-live="polite" className="space-y-2 break-words text-sm">
    <p className="whitespace-pre-wrap">{answer.reply}</p>
    {table && <>
      {table.context && <p className="text-secondary">{table.context}</p>}
      <div className="max-h-64 overflow-auto rounded-lg border border-border">
        <table className="w-full border-collapse text-left text-sm">
          <thead className="sticky top-0 bg-surface-raised"><tr>{table.headers.map((h, i) =>
            <th key={i} className="whitespace-nowrap px-3 py-2 font-semibold">{h}</th>)}</tr></thead>
          <tbody>{table.rows.map((row, i) => <tr key={i} className="border-t border-border">
            {row.map((value, j) => <td key={j} className="whitespace-pre-wrap px-3 py-2 tabular-nums">{value}</td>)}
          </tr>)}</tbody>
        </table>
      </div>
      {table.note && <p className="text-xs text-secondary">{table.note}</p>}
    </>}
  </div>;
}

function GraphPanel() {
  const [items, setItems] = useState<Ontology[]>([]);
  const [loading, setLoading] = useState(true);
  const [selection, setSelection] = useState('');
  const [manual, setManual] = useState('');
  const [version, setVersion] = useState<GraphVersion>(GraphVersion.Published);
  const [question, setQuestion] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<JingweiError>();
  const [answer, setAnswer] = useState<GraphAnswer>();
  const api = window.electron.jingwei;
  const ontology = selection === Manual ? manual.trim() : selection;
  const length = Array.from(question).length;
  const valid = isOntologyId(ontology) && !!question.trim() && length <= QuestionLimit;
  useEffect(() => {
    let active = true;
    void jingweiRequest(api.ontologies()).then(res => {
      if (!active) return;
      if (res.ok) setItems(res.value);
      else setError(res.error);
      if (!res.ok || !res.value.length) setSelection(Manual);
      setLoading(false);
    });
    return () => { active = false; void api.reset(); };
  }, [api]);
  function reset() {
    setAnswer(undefined);
    setError(undefined);
    setQuestion('');
    void api.reset();
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid || pending) return;
    setPending(true);
    setError(undefined);
    const res = await jingweiRequest(api.ask({ ontology, version, question, followUp: !!answer?.canFollowUp }));
    setPending(false);
    if (res.ok) {
      setAnswer(res.value);
      setQuestion('');
    } else {
      setAnswer(undefined);
      setError(res.error);
    }
  }
  return <form className="mt-4 space-y-3 border-t border-border pt-4" onSubmit={submit}>
    <fieldset className="flex min-w-0 flex-wrap items-center gap-2" disabled={pending || loading}>
      <select aria-label={i18nService.t('jingweiNoOntology')} value={selection} className={field + ' flex-1'}
        onChange={e => { reset(); setSelection(e.target.value); setVersion(GraphVersion.Published); }}>
        <option value="" disabled>{i18nService.t(loading ? 'jingweiLoading' : 'jingweiNoOntology')}</option>
        {items.map(item => <option key={item.id} value={item.id}>
          {item.name}{item.published ? '' : ' · ' + i18nService.t('jingweiNoRelease')}
        </option>)}
        <option value={Manual}>{i18nService.t('jingweiManual')}</option>
      </select>
      <select className={field} value={version} aria-label={i18nService.t('jingweiGraph')}
        onChange={e => { reset(); setVersion(e.target.value as GraphVersion); }}>
        <option value={GraphVersion.Published}>{i18nService.t('jingweiPublished')}</option>
        <option value={GraphVersion.Draft}>{i18nService.t('jingweiDraft')}</option>
      </select>
      {selection === Manual && <input className={field + ' w-full'} value={manual} placeholder={i18nService.t('jingweiId')}
        aria-invalid={!!manual && !isOntologyId(ontology)} onChange={e => { reset(); setManual(e.target.value); }} />}
    </fieldset>
    {!loading && !items.length && !error && <p className="text-xs text-secondary">{i18nService.t('jingweiNone')}</p>}
    {answer && <Answer answer={answer} />}
    {error && <div role="alert" className="text-sm text-red-500">{i18nService.t(error)}</div>}
    <textarea className={field + ' w-full resize-y'} value={question} rows={3} disabled={pending}
      placeholder={i18nService.t('jingweiQuestion')} onChange={e => setQuestion(e.target.value)} />
    <div className="flex items-center justify-end gap-2">
      <span className="mr-auto text-xs text-secondary">{length} / {QuestionLimit}</span>
      {answer && <button type="button" className={button} disabled={pending} onClick={reset}>{i18nService.t('jingweiNew')}</button>}
      <button type="submit" disabled={pending || !valid} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm text-white disabled:opacity-50">
        {i18nService.t(pending ? 'jingweiAsking' : answer?.canFollowUp ? 'jingweiFollowUp' : 'jingweiAsk')}
      </button>
    </div>
  </form>;
}

export default function JingweiConnector() {
  const [open, setOpen] = useState(false);
  const [linked, setLinked] = useState<boolean>();
  useEffect(() => { void window.electron.jingwei.account().then(profile => setLinked(!!profile?.mcpUrl)); }, []);
  const [checking, setChecking] = useState(false);
  const [status, setStatus] = useState<JingweiError | 'jingweiConnected'>();
  async function check() {
    setChecking(true);
    const res = await jingweiRequest(window.electron.jingwei.check());
    setStatus(res.ok ? 'jingweiConnected' : res.error);
    setChecking(false);
  }
  if (linked === undefined) return null;
  return <section className="mb-4 rounded-2xl border border-border bg-surface p-4 text-foreground">
    <div className="flex flex-wrap items-center gap-3">
      <img src="./connector-icons/jingwei.png" alt="" className="size-10" />
      <div className="min-w-0 flex-1">
        <h3 className="text-sm font-semibold">{i18nService.t('jingweiConnector')}</h3>
        <p className="mt-1 text-xs text-secondary">{i18nService.t(linked ? 'jingweiLinked' : 'jingweiNoLink')}</p>
      </div>
      {linked && <>
      <button className={button} type="button" disabled={checking} onClick={check}>
        {i18nService.t(checking ? 'jingweiChecking' : 'jingweiCheck')}
      </button>
      <button className={button} type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        {i18nService.t(open ? 'close' : 'jingweiGraph')}
      </button>
      </>}
    </div>
    {status && <div role="status" className="mt-2 text-sm text-secondary">{i18nService.t(status)}</div>}
    {open && <GraphPanel />}
  </section>;
}
