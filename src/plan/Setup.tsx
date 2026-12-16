/* Setting the calendar up, once for the whole team: the company's
   accounts, the kinds of post it makes, where and when it usually posts,
   its time zone and week. Asked the first time anyone opens the calendar
   (Later puts it off), and open any time from Settings. New posts take
   their network and time from it, so each post only asks what changes. */
import { useMemo, useState } from 'react';
import type { Network, TeamSetup } from './api';
import { celebrate } from './celebrate';
import { showTime } from './dates';
import { NET_LABEL, NetToggles } from './PlanBits';
import { TimePick } from './Pickers';
import { DEFAULT_SETUP, handleOf, kindOf, POST_KINDS } from './setup';
import { usePlan } from './store';
import { Seg } from '../ui/controls';

const STEPS = ['Your accounts', 'What you post', 'Where and when', 'Time zone and week'] as const;

export function SetupDialog() {
  const how = usePlan(s => s.setupOpen);
  if (!how) return null;
  return <Setup how={how} />;
}

function Setup({ how }: { how: 'first' | 'settings' }) {
  const saved = usePlan(s => s.setup);
  const savedZone = usePlan(s => s.zone);
  const [draft, setDraft] = useState<TeamSetup>(() => saved ?? { ...DEFAULT_SETUP, weekStart: usePlan.getState().weekStart });
  const [zone, setZone] = useState(savedZone);
  const [step, setStep] = useState(0);
  const [reached, setReached] = useState(how === 'settings' ? STEPS.length - 1 : 0);
  const [own, setOwn] = useState('');
  const [saving, setSaving] = useState(false);
  const zones = useMemo(() => {
    try {
      return (Intl as unknown as { supportedValuesOf: (k: string) => string[] }).supportedValuesOf('timeZone');
    } catch {
      return [savedZone];
    }
  }, [savedZone]);
  const close = () => usePlan.getState().openSetup(null);
  const go = (i: number) => {
    setStep(i);
    setReached(r => Math.max(r, i));
  };
  const put = (c: Partial<TeamSetup>) => setDraft(d => ({ ...d, ...c }));
  const custom = draft.kinds.filter(k => !POST_KINDS.some(p => p.id === k));
  const addOwn = () => {
    const k = own.trim().slice(0, 40);
    if (!k) return;
    if (!draft.kinds.some(x => kindOf(x)!.name.toLowerCase() === k.toLowerCase())) put({ kinds: [...draft.kinds, k] });
    setOwn('');
  };
  const finish = async () => {
    setSaving(true);
    const ok = await usePlan.getState().saveSetup({ ...draft, kinds: draft.kinds.length ? draft.kinds : POST_KINDS.map(k => k.id) }, zone);
    setSaving(false);
    if (!ok) return;
    close();
    celebrate(document.querySelector('.cal-main'));
    const nets = draft.networks.map(n => NET_LABEL[n]).join(' and ');
    const times = draft.networks.filter(n => draft.times[n]).map(n => `${NET_LABEL[n]} at ${showTime(draft.times[n]!)}`);
    usePlan.getState().say(how === 'first' ? `The calendar is set up for the team. New posts go out on ${nets}${times.length ? `, ${times.join(' and ')}` : ''}.` : 'Saved for the whole team.');
  };

  const summary = (i: number): string => {
    if (i === 0) {
      const h = (['x', 'linkedin'] as Network[]).map(n => handleOf(draft, n)).filter(Boolean);
      return h.length ? h.join(' · ') : 'Not added';
    }
    if (i === 1) return draft.kinds.map(k => kindOf(k)!.name).join(', ') || 'None picked';
    if (i === 2) return draft.networks.map(n => `${NET_LABEL[n]}${draft.times[n] ? ` at ${showTime(draft.times[n]!)}` : ''}`).join(', ');
    return `${zone.replace(/_/g, ' ')} · weeks start on ${draft.weekStart ? 'Monday' : 'Sunday'}`;
  };

  const body = (i: number) => {
    if (i === 0)
      return (
        <>
          <label className="cal-field">
            <span>X handle</span>
            <span className="text-with">
              <span className="text-pre">@</span>
              <input className="text" value={(draft.handles.x ?? '').replace(/^@+/, '')} onChange={e => put({ handles: { ...draft.handles, x: e.target.value.replace(/^@+/, '') } })} placeholder="strike" autoComplete="off" data-testid="setup-x" />
            </span>
          </label>
          <label className="cal-field">
            <span>LinkedIn page</span>
            <input className="text" value={draft.handles.linkedin ?? ''} onChange={e => put({ handles: { ...draft.handles, linkedin: e.target.value } })} placeholder="The page’s name, or its link" autoComplete="off" data-testid="setup-li" />
          </label>
          <p className="cal-help">Shown on each post, so everyone knows which account it goes out from.</p>
        </>
      );
    if (i === 1)
      return (
        <>
          <div className="cal-kinds" role="group" aria-label="The kinds of post the team makes">
            {[...POST_KINDS.map(k => k.id), ...custom].map(id => {
              const on = draft.kinds.includes(id);
              return (
                <button key={id} type="button" className={`chip${on ? ' on' : ''}`} aria-pressed={on} onClick={() => put({ kinds: on ? draft.kinds.filter(k => k !== id) : [...draft.kinds, id] })} data-testid={`setup-kind-${id}`}>
                  {kindOf(id)!.name}
                </button>
              );
            })}
          </div>
          <div className="setup-own">
            <input className="text" value={own} onChange={e => setOwn(e.target.value)} onKeyDown={e => e.key === 'Enter' && addOwn()} placeholder="Another kind, e.g. Weekly recap" data-testid="setup-own" />
            <button type="button" className="btn soft" onClick={addOwn} disabled={!own.trim()} data-testid="setup-own-add">
              Add
            </button>
          </div>
          <p className="cal-help">Each post picks one in its first step. A listing starts on the Listings designs, analytics on Data; a text-only tweet skips the design.</p>
        </>
      );
    if (i === 2)
      return (
        <>
          <div className="cal-field">
            <span>Where new posts go</span>
            <NetToggles value={draft.networks} onChange={networks => put({ networks })} />
          </div>
          {draft.networks.map(n => (
            <div key={n} className="cal-field">
              <span>Usual time on {NET_LABEL[n]}</span>
              <TimePick value={draft.times[n] ?? null} onChange={t => put({ times: { ...draft.times, [n]: t ?? undefined } })} placeholder="No usual time" testid={`setup-time-${n}`} />
            </div>
          ))}
          <p className="cal-help">New posts start with these; any post can change them.</p>
        </>
      );
    return (
      <>
        <label className="cal-field">
          <span>The team’s time zone</span>
          <select className="text" value={zone} onChange={e => setZone(e.target.value)} data-testid="setup-zone">
            {(zones.includes(zone) ? zones : [zone, ...zones]).map(z => (
              <option key={z} value={z}>
                {z.replace(/_/g, ' ')}
              </option>
            ))}
          </select>
        </label>
        <div className="cal-field">
          <span>Weeks start on</span>
          <Seg<'mon' | 'sun'>
            value={draft.weekStart ? 'mon' : 'sun'}
            options={[
              { value: 'mon', label: 'Monday' },
              { value: 'sun', label: 'Sunday' },
            ]}
            onChange={v => put({ weekStart: v === 'mon' ? 1 : 0 })}
          />
        </div>
        <p className="cal-help">Every day and time on the calendar is read in this time zone, for everyone.</p>
      </>
    );
  };

  const last = STEPS.length - 1;
  return (
    <div className="cal-modal-back" onMouseDown={e => e.target === e.currentTarget && how === 'settings' && close()}>
      <div className="cal-modal setup-modal" role="dialog" aria-label="Set up the calendar" data-testid="setup">
        <h3>{how === 'first' ? 'Set up the calendar' : 'Calendar settings'}</h3>
        <p className="cal-help">{how === 'first' ? 'Answered once, for the whole team, so each post only asks what changes from post to post. You can change it any time in Settings.' : 'For the whole team. New posts start from these.'}</p>
        <ol className="cal-steps">
          {STEPS.map((title, i) => {
            const on = i === step;
            const locked = i > reached;
            const done = !locked && !on && i < reached + 1 && (how === 'settings' || i < reached);
            return (
              <li key={title} className={`cal-step${on ? ' on' : ''}${done ? ' done' : ''}${locked ? ' locked' : ''}`} data-testid={`setup-step-${i}`}>
                <button className="cal-step-head" disabled={locked || on} onClick={() => go(i)} aria-expanded={on}>
                  <span className="cal-step-n" aria-hidden="true">
                    {done ? '✓' : i + 1}
                  </span>
                  <span className="cal-step-text">
                    <span className="cal-step-name">{title}</span>
                    {!on && !locked && <span className="cal-step-sum">{summary(i)}</span>}
                  </span>
                  {!on && !locked && <span className="cal-step-edit">Change</span>}
                </button>
                {on && (
                  <div className="cal-step-body">
                    {body(i)}
                    {i < last ? (
                      <button className="btn soft cal-next" onClick={() => go(i + 1)} data-testid="setup-next">
                        Next: {STEPS[i + 1]}
                      </button>
                    ) : null}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
        <div className="cal-modal-actions">
          <button className="btn soft" onClick={close} data-testid="setup-later">
            {how === 'first' ? 'Later' : 'Cancel'}
          </button>
          {(how === 'settings' || reached === last) && (
            <button className="btn primary" disabled={saving} onClick={() => void finish()} data-testid="setup-save">
              {saving ? 'Saving…' : how === 'first' ? 'Start planning' : 'Save'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
