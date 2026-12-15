/* The content calendar: the team's posts for X and LinkedIn, by day.
   Ideas wait on the left until they get a day; a day shows what goes out,
   and how far along each post is (an idea, planned with no design yet,
   designed, ready, posted). Click a day to add a post; drag posts between
   days; hover a day to see everything on it. A post opens on the right:
   its day and time, where it goes, its design and its text, and the
   buttons to get it out. */
import { type DragEvent, type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { copyImage, download, videoSupport } from '../anim/encode';
import { useSession } from '../auth/session';
import { Section, Seg } from '../ui/controls';
import { HELP } from '../ui/help';
import { cardPng, cardVideo, isMoving } from '../social/render';
import { CARD_SIZES, type CardSize } from '../social/layout';
import type { Thread } from '../social/types';
import { type Network, type PlanItem, planApi } from './api';
import { addDays, addMonths, type Day, longDay, monthGrid, monthName, parseDay, parseTime, shortDay, showTime, weekOf, weekdayName, whenLabel } from './dates';
import { designAt, designOf, editDesign, NETWORK_SIZES, pickDesignFor, sizeOn } from './designs';
import { dragsFiles, MeetingDialog, pasteMeeting, useMeeting } from './MeetingImport';
import { parsePasted } from './paste';
import { NET_LABEL, NetToggles } from './PlanBits';
import { byTime, onDay, STAGE_LABEL, type Stage, stageOf, usePlan, usePlanToday, type View, watchPlan } from './store';

const DRAG = 'application/x-strike-plan';
const NET_SHORT: Record<Network, string> = { x: 'X', linkedin: 'in' };
const LIMIT: Record<Network, number> = { x: 280, linkedin: 3000 };

/** Shown items: those going out on a network that is switched on. */
function useShown(): PlanItem[] {
  const items = usePlan(s => s.items);
  const show = usePlan(s => s.show);
  return useMemo(() => Object.values(items).filter(i => i.networks.some(n => show[n])), [items, show]);
}

/* ---------- small parts ---------- */

/** How far along a post is, as a mark: shapes, not colours (green stays for the main action). */
export function StageMark({ stage }: { stage: Stage }) {
  return <span className={`cal-mark ${stage}`} title={STAGE_LABEL[stage]} aria-label={STAGE_LABEL[stage]} />;
}

function Nets({ item }: { item: PlanItem }) {
  return (
    <span className="cal-nets">
      {item.networks.map(n => (
        <span key={n} className={`cal-net ${n}`} title={NET_LABEL[n]}>
          {NET_SHORT[n]}
        </span>
      ))}
    </span>
  );
}

/** The design's small picture, or a dashed frame saying there is none yet. */
function Thumb({ item, big }: { item: PlanItem; big?: boolean }) {
  const [failed, setFailed] = useState(false);
  if (!item.thumb || failed)
    return <span className={`cal-thumb none${big ? ' big' : ''}`}>{item.hasDesign ? 'Designed' : 'No design yet'}</span>;
  return <img className={`cal-thumb${big ? ' big' : ''}`} src={`/api/image?id=${item.thumb}`} alt="" loading="lazy" onError={() => setFailed(true)} />;
}

const startDrag = (e: DragEvent, id: string) => {
  e.dataTransfer.setData(DRAG, id);
  e.dataTransfer.effectAllowed = 'move';
};
const dropProps = (onDrop: (id: string) => void, setOver?: (on: boolean) => void) => ({
  onDragOver: (e: DragEvent) => {
    if (!e.dataTransfer.types.includes(DRAG)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setOver?.(true);
  },
  onDragLeave: () => setOver?.(false),
  onDrop: (e: DragEvent) => {
    const id = e.dataTransfer.getData(DRAG);
    setOver?.(false);
    if (!id) return;
    e.preventDefault();
    onDrop(id);
  },
});

/** Moves a post to a day (or back to the ideas), keeping its time. */
function moveTo(id: string, day: Day | null) {
  const it = usePlan.getState().items[id];
  if (!it || it.day === day) return;
  usePlan.getState().change(id, day ? { day } : { day: null, time: null });
  usePlan.getState().say(day ? `Moved “${it.title || 'Untitled'}” to ${shortDay(day)}.` : `“${it.title || 'Untitled'}” is an idea again, with no day.`);
}

/* ---------- the page ---------- */

export function CalendarPage() {
  const status = usePlan(s => s.status);
  const view = usePlan(s => s.view);
  const openId = usePlan(s => s.openId);
  const [fileOver, setFileOver] = useState(false);
  useEffect(() => {
    if (usePlan.getState().status !== 'ready') void usePlan.getState().load();
    else void usePlan.getState().refresh();
    watchPlan(true);
    return () => watchPlan(false);
  }, []);
  /* Meeting notes pasted anywhere on the page (not into a box) open the meeting window. */
  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (useMeeting.getState().stage !== 'closed' || usePlan.getState().status !== 'ready') return;
      if (pasteMeeting(e.clipboardData)) e.preventDefault();
    };
    document.addEventListener('paste', paste);
    return () => document.removeEventListener('paste', paste);
  }, []);
  /* A file dropped anywhere on the calendar is read as a meeting's notes. */
  const fileDrop = {
    onDragOver: (e: DragEvent) => {
      if (!dragsFiles(e)) return;
      /* never let the browser open a dropped file in place of the tool */
      e.preventDefault();
      if (useMeeting.getState().stage !== 'closed' || usePlan.getState().status !== 'ready') {
        e.dataTransfer.dropEffect = 'none';
        return;
      }
      e.dataTransfer.dropEffect = 'copy';
      setFileOver(true);
    },
    onDragLeave: (e: DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFileOver(false);
    },
    onDrop: (e: DragEvent) => {
      setFileOver(false);
      if (!dragsFiles(e)) return;
      e.preventDefault();
      if (useMeeting.getState().stage !== 'closed') return;
      const f = e.dataTransfer.files[0];
      if (!f || usePlan.getState().status !== 'ready') return;
      useMeeting.getState().open();
      void useMeeting.getState().takeFile(f);
    },
  };
  return (
    <div className={`cal${openId ? ' with-panel' : ''}`} {...fileDrop} data-testid="calendar">
      <Side />
      <main className="cal-main">
        <Toolbar />
        {status === 'ready' ? (
          view === 'month' ? <MonthView /> : view === 'week' ? <WeekView /> : <ListView />
        ) : (
          <Waiting />
        )}
      </main>
      {openId && <ItemPanel key={openId} id={openId} />}
      <NoteBar />
      <MeetingDialog />
      {fileOver && (
        <div className="meet-over" data-testid="meet-over">
          <b>Drop the meeting’s notes</b>
          <span>Each point becomes a post idea, on the day the meeting named</span>
        </div>
      )}
    </div>
  );
}

function Waiting() {
  const status = usePlan(s => s.status);
  const text: Record<string, ReactNode> = {
    loading: 'Opening the calendar…',
    'no-database': "The calendar can't reach the team's database right now. Try again in a minute; if it stays like this, check the database in Vercel.",
    'no-server': 'The calendar lives on the team’s site (strike-figures.vercel.app): it needs the server, which this copy of the tool doesn’t have.',
    offline: 'You seem to be offline. The calendar opens when you are back.',
    'signed-out': 'Your sign-in ended. Sign in again to open the calendar.',
    error: "The calendar didn't open. Try again in a moment.",
  };
  return (
    <div className="cal-wait" data-testid="cal-wait">
      <p>{text[status]}</p>
      {status !== 'loading' && (
        <button className="btn soft" onClick={() => (status === 'signed-out' ? (location.href = '/login?to=calendar') : void usePlan.getState().load())}>
          {status === 'signed-out' ? 'Sign in' : 'Try again'}
        </button>
      )}
    </div>
  );
}

/** The top bar's green action: a new post, on today unless a day is being looked at. */
export function CalendarActions() {
  const saving = usePlan(s => s.saving);
  const ready = usePlan(s => s.status === 'ready');
  const today = usePlanToday();
  return (
    <div className="tp-actions-top">
      <span className="tp-top-note" data-testid="cal-saving">{saving > 0 ? 'Saving…' : ready ? 'Saved for the team' : ''}</span>
      <button
        className="btn primary"
        disabled={!ready}
        onClick={() => {
          const [id] = usePlan.getState().add([{ day: today, title: '' }]);
          usePlan.getState().open(id!);
        }}
        title="A new post on today; change its day in the panel"
        data-testid="cal-new"
      >
        New post
      </button>
    </div>
  );
}

function Toolbar() {
  const view = usePlan(s => s.view);
  const cursor = usePlan(s => s.cursor);
  const weekStart = usePlan(s => s.weekStart);
  const zone = usePlan(s => s.zone);
  const today = usePlanToday();
  const { setView, setCursor } = usePlan.getState();
  const step = (n: number) => setCursor(view === 'month' ? addMonths(cursor, n) : addDays(cursor, 7 * n));
  const week = weekOf(cursor, weekStart);
  const label = view === 'month' ? monthName(cursor) : view === 'week' ? `${shortDay(week[0]!)} – ${shortDay(week[6]!)}` : 'Coming up';
  return (
    <div className="cal-bar">
      <button className="btn soft" onClick={() => setCursor(today)} data-testid="cal-today">
        Today
      </button>
      {view !== 'list' && (
        <>
          <button className="btn soft icon" onClick={() => step(-1)} aria-label={view === 'month' ? 'Last month' : 'Last week'} data-testid="cal-prev">
            ‹
          </button>
          <button className="btn soft icon" onClick={() => step(1)} aria-label={view === 'month' ? 'Next month' : 'Next week'} data-testid="cal-next">
            ›
          </button>
        </>
      )}
      <h2 className="cal-title" data-testid="cal-label">
        {label}
      </h2>
      <span className="spacer" />
      <ZoneSetting zone={zone} />
      <Seg<View>
        value={view}
        options={[
          { value: 'month', label: 'Month' },
          { value: 'week', label: 'Week' },
          { value: 'list', label: 'List', title: 'Everything coming up, day by day' },
        ]}
        onChange={setView}
      />
    </div>
  );
}

function ZoneSetting({ zone }: { zone: string }) {
  const [open, setOpen] = useState(false);
  const zones = useMemo(() => {
    try {
      return (Intl as unknown as { supportedValuesOf: (k: string) => string[] }).supportedValuesOf('timeZone');
    } catch {
      return [zone];
    }
  }, [zone]);
  if (!open)
    return (
      <button className="btn small cal-zone" onClick={() => setOpen(true)} title="Days and times on the calendar are in the team’s time zone. Click to change it for everyone.">
        Times in {zone.replace(/_/g, ' ')}
      </button>
    );
  return (
    <select
      className="text cal-zone-pick"
      autoFocus
      value={zone}
      onBlur={() => setOpen(false)}
      onChange={e => {
        const z = e.target.value;
        setOpen(false);
        if (z !== zone && window.confirm(`Read every day and time on the calendar in ${z.replace(/_/g, ' ')}? This changes it for the whole team.`)) usePlan.getState().setZone(z);
      }}
      aria-label="The team’s time zone"
    >
      {zones.map(z => (
        <option key={z} value={z}>
          {z.replace(/_/g, ' ')}
        </option>
      ))}
    </select>
  );
}

/* ---------- ideas, filters and the key ---------- */

function Side() {
  const items = usePlan(s => s.items);
  const show = usePlan(s => s.show);
  const status = usePlan(s => s.status);
  const today = usePlanToday();
  const ideas = useMemo(() => Object.values(items).filter(i => !i.day).sort((a, b) => b.rank - a.rank), [items]);
  const counts = useMemo(() => {
    const c: Record<Stage, number> = { idea: 0, planned: 0, designed: 0, ready: 0, posted: 0, missed: 0 };
    for (const i of Object.values(items)) c[stageOf(i, today)]++;
    return c;
  }, [items, today]);
  const [text, setText] = useState('');
  const [pasting, setPasting] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const add = () => {
    const t = text.trim();
    if (!t) return;
    usePlan.getState().add([{ title: t }]);
    setText('');
  };
  return (
    <aside className="cal-side" data-testid="cal-side">
      <div className={`cal-ideas${over ? ' over' : ''}`} {...dropProps(id => moveTo(id, null), setOver)} data-testid="cal-ideas">
        <div className="cal-side-head">
          <h3>Ideas</h3>
          <span className="cal-count">{ideas.length}</span>
        </div>
        <p className="cal-help">Posts with no day yet. Drag one onto a day when you know when it goes out.</p>
        <input
          className="text"
          value={text}
          disabled={status !== 'ready'}
          placeholder="Add an idea, then Enter"
          onChange={e => setText(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && add()}
          onPaste={e => {
            const raw = e.clipboardData.getData('text/plain');
            if (raw.includes('\n')) {
              e.preventDefault();
              if (!pasteMeeting(e.clipboardData)) setPasting(raw);
            }
          }}
          data-testid="cal-idea-input"
        />
        <div className="cal-side-btns">
          <button className="btn small cal-paste" disabled={status !== 'ready'} onClick={() => setPasting('')} data-testid="cal-paste-many">
            Paste many at once
          </button>
          <button className="btn small cal-paste" disabled={status !== 'ready'} onClick={() => useMeeting.getState().open()} data-testid="cal-from-meeting">
            From a meeting
          </button>
        </div>
        <div className="cal-idea-list">
          {ideas.map(i => (
            <IdeaCard key={i.id} item={i} today={today} />
          ))}
          {!ideas.length && status === 'ready' && <p className="cal-empty">No ideas waiting. Add one above, or drag a post here to take it off its day.</p>}
        </div>
      </div>
      <div className="cal-side-block">
        <h3>Show</h3>
        {(['x', 'linkedin'] as Network[]).map(n => (
          <label key={n} className="cal-check">
            <input type="checkbox" checked={show[n]} onChange={() => usePlan.getState().toggleShow(n)} data-testid={`cal-show-${n}`} />
            <span className={`cal-net ${n}`}>{NET_SHORT[n]}</span> {NET_LABEL[n]}
          </label>
        ))}
      </div>
      <div className="cal-side-block" data-testid="cal-key">
        <h3>Where each post is</h3>
        {(['idea', 'planned', 'designed', 'ready', 'posted', 'missed'] as Stage[]).map(s => (
          <div key={s} className="cal-key-row">
            <StageMark stage={s} /> <span>{STAGE_LABEL[s]}</span>
            <span className="cal-count">{counts[s]}</span>
          </div>
        ))}
      </div>
      {pasting !== null && <PasteDialog initial={pasting} onClose={() => setPasting(null)} />}
    </aside>
  );
}

function IdeaCard({ item, today }: { item: PlanItem; today: Day }) {
  const open = usePlan(s => s.openId === item.id);
  return (
    <button className={`cal-idea${open ? ' on' : ''}`} draggable onDragStart={e => startDrag(e, item.id)} onClick={() => usePlan.getState().open(item.id)} data-testid="cal-idea">
      <StageMark stage={stageOf(item, today)} />
      <span className="cal-idea-title">{item.title || 'Untitled'}</span>
      <Nets item={item} />
    </button>
  );
}

function PasteDialog({ initial, onClose }: { initial: string; onClose: () => void }) {
  const [raw, setRaw] = useState(initial);
  const today = usePlanToday();
  const rows = useMemo(() => parsePasted(raw, today), [raw, today]);
  const dated = rows.filter(r => r.day).length;
  return (
    <div className="cal-modal-back" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div className="cal-modal" role="dialog" aria-label="Paste many ideas" data-testid="cal-paste-dialog">
        <h3>Paste many at once</h3>
        <p className="cal-help">One idea per line, or rows copied from a sheet. A date at the start of a line (“17 Dec: …”) or a Date column puts it on that day; Time, Network (X, LinkedIn or Both) and Text columns are read too.</p>
        <textarea className="text cal-paste-box" autoFocus value={raw} onChange={e => setRaw(e.target.value)} placeholder={'17 Dec: Options on every market\nWeekly recap\nYear in numbers'} data-testid="cal-paste-text" />
        {rows.length > 0 && (
          <div className="cal-paste-preview" data-testid="cal-paste-preview">
            <table>
              <thead>
                <tr>
                  <th>Post</th>
                  <th>Day</th>
                  <th>Time</th>
                  <th>Where</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, 50).map((r, i) => (
                  <tr key={i}>
                    <td>{r.title || r.text.slice(0, 60)}</td>
                    <td>{r.day ? shortDay(r.day) : <span className="cal-faint">Idea</span>}</td>
                    <td>{showTime(r.time)}</td>
                    <td>{r.networks.map(n => NET_LABEL[n]).join(', ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length > 50 && <p className="cal-help">…and {rows.length - 50} more.</p>}
          </div>
        )}
        <div className="cal-modal-actions">
          <button className="btn soft" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn soft"
            disabled={!rows.length}
            onClick={() => {
              usePlan.getState().add(rows.slice(0, 200).map(r => ({ title: r.title, day: r.day, time: r.day ? r.time : null, networks: r.networks, textX: r.text, textLi: r.networks.includes('linkedin') ? r.text : '' })));
              usePlan.getState().say(`Added ${rows.length} ${rows.length === 1 ? 'post' : 'posts'}${dated ? `: ${dated} on their days, ${rows.length - dated} as ideas` : ' as ideas'}.`);
              onClose();
            }}
            data-testid="cal-paste-add"
          >
            Add {rows.length || ''} {rows.length === 1 ? 'post' : 'posts'}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------- month ---------- */

const MAX_CHIPS = 3;

function MonthView() {
  const cursor = usePlan(s => s.cursor);
  const weekStart = usePlan(s => s.weekStart);
  const today = usePlanToday();
  const shown = useShown();
  const days = useMemo(() => monthGrid(cursor, weekStart), [cursor, weekStart]);
  const month = cursor.slice(0, 7);
  const [hover, setHover] = useState<{ day: Day; rect: DOMRect; pinned: boolean } | null>(null);
  const [adding, setAdding] = useState<{ day: Day; rect: DOMRect } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => clear, []);
  return (
    <div className="cal-month" data-testid="cal-month" onMouseLeave={() => !hover?.pinned && setHover(null)}>
      <div className="cal-weekdays">
        {days.slice(0, 7).map(d => (
          <span key={d}>{weekdayName(d)}</span>
        ))}
      </div>
      <div className="cal-grid" style={{ gridTemplateRows: `repeat(${days.length / 7}, minmax(0, 1fr))` }}>
        {days.map(d => {
          const list = onDay(shown, d);
          return (
            <DayCell
              key={d}
              day={d}
              items={list}
              today={today}
              other={d.slice(0, 7) !== month}
              onHover={rect => {
                clear();
                if (hover?.pinned) return;
                if (!list.length || !rect) return setHover(null);
                timer.current = setTimeout(() => setHover({ day: d, rect, pinned: false }), 350);
              }}
              onMore={rect => setHover({ day: d, rect, pinned: true })}
              onAdd={rect => {
                clear();
                setHover(null);
                setAdding({ day: d, rect });
              }}
            />
          );
        })}
      </div>
      {hover && (
        <Pop rect={hover.rect} onClose={() => setHover(null)} pinned={hover.pinned} onLeave={() => !hover.pinned && setHover(null)}>
          <DayCard day={hover.day} items={onDay(shown, hover.day)} today={today} onAdd={() => setAdding({ day: hover.day, rect: hover.rect })} />
        </Pop>
      )}
      {adding && (
        <Pop rect={adding.rect} onClose={() => setAdding(null)} pinned>
          <QuickAdd day={adding.day} onDone={() => setAdding(null)} />
        </Pop>
      )}
    </div>
  );
}

function DayCell({ day, items, today, other, onHover, onMore, onAdd }: { day: Day; items: PlanItem[]; today: Day; other: boolean; onHover: (rect: DOMRect | null) => void; onMore: (rect: DOMRect) => void; onAdd: (rect: DOMRect) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [over, setOver] = useState(false);
  const extra = items.length - MAX_CHIPS;
  const rect = () => ref.current!.getBoundingClientRect();
  return (
    <div
      ref={ref}
      className={`cal-day${other ? ' other' : ''}${day === today ? ' today' : ''}${day < today ? ' past' : ''}${over ? ' over' : ''}`}
      onMouseEnter={() => onHover(rect())}
      onMouseLeave={() => onHover(null)}
      onClick={e => {
        if ((e.target as HTMLElement).closest('.cal-chip, .cal-more')) return;
        onAdd(rect());
      }}
      {...dropProps(id => moveTo(id, day), setOver)}
      data-testid={`cal-day-${day}`}
      aria-label={`${longDay(day)}: ${items.length ? `${items.length} ${items.length === 1 ? 'post' : 'posts'}` : 'nothing planned'}. Click to add a post.`}
    >
      <span className="cal-dnum">{Number(day.slice(8))}</span>
      {items.slice(0, extra > 0 ? MAX_CHIPS - 1 : MAX_CHIPS).map(i => (
        <Chip key={i.id} item={i} today={today} />
      ))}
      {extra > 0 && (
        <button
          className="cal-more"
          onClick={e => {
            e.stopPropagation();
            onMore(rect());
          }}
          data-testid="cal-more"
        >
          {extra + 1} more
        </button>
      )}
    </div>
  );
}

function Chip({ item, today }: { item: PlanItem; today: Day }) {
  const open = usePlan(s => s.openId === item.id);
  const stage = stageOf(item, today);
  return (
    <button
      className={`cal-chip ${stage}${open ? ' on' : ''}`}
      draggable
      onDragStart={e => startDrag(e, item.id)}
      onClick={e => {
        e.stopPropagation();
        usePlan.getState().open(item.id);
      }}
      title={`${item.title || 'Untitled'} · ${STAGE_LABEL[stage]}`}
      data-testid="cal-chip"
    >
      <StageMark stage={stage} />
      {item.time && <span className="cal-time">{showTime(item.time)}</span>}
      <span className="cal-chip-title">{item.title || 'Untitled'}</span>
      <Nets item={item} />
    </button>
  );
}

/** Everything on a day, with each post's picture and how far along it is. */
function DayCard({ day, items, today, onAdd }: { day: Day; items: PlanItem[]; today: Day; onAdd: () => void }) {
  return (
    <div className="cal-daycard" data-testid="cal-daycard">
      <div className="cal-daycard-head">
        <b>{whenLabel(day, today)}</b>
        <span className="cal-faint">{longDay(day)}</span>
      </div>
      {items.map(i => {
        const stage = stageOf(i, today);
        return (
          <button key={i.id} className="cal-dayrow" onClick={() => usePlan.getState().open(i.id)} draggable onDragStart={e => startDrag(e, i.id)}>
            <Thumb item={i} />
            <span className="cal-dayrow-text">
              <span className="cal-dayrow-title">{i.title || 'Untitled'}</span>
              <span className="cal-dayrow-meta">
                <StageMark stage={stage} /> {STAGE_LABEL[stage]}
                {i.time ? ` · ${showTime(i.time)}` : ''}
              </span>
            </span>
            <Nets item={i} />
          </button>
        );
      })}
      <button className="btn small soft cal-daycard-add" onClick={onAdd}>
        Add a post on this day
      </button>
    </div>
  );
}

/** A floating card beside a day: on the right of it, or the left when there's no room. */
function Pop({ rect, children, onClose, pinned, onLeave }: { rect: DOMRect; children: ReactNode; onClose: () => void; pinned: boolean; onLeave?: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const left = rect.right + 8 + w < innerWidth ? rect.right + 8 : Math.max(8, rect.left - 8 - w);
    const top = Math.max(60, Math.min(rect.top, innerHeight - h - 12));
    setPos({ left, top });
  }, [rect, children]);
  useEffect(() => {
    if (!pinned) return;
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    const down = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && onClose();
    window.addEventListener('keydown', key);
    const t = setTimeout(() => window.addEventListener('mousedown', down));
    return () => {
      clearTimeout(t);
      window.removeEventListener('keydown', key);
      window.removeEventListener('mousedown', down);
    };
  }, [pinned, onClose]);
  return (
    <div ref={ref} className="cal-pop" style={pos ? { left: pos.left, top: pos.top } : { visibility: 'hidden', left: 0, top: 0 }} onMouseLeave={onLeave}>
      {children}
    </div>
  );
}

/** Click a day: a title, a time and where it goes, and it's on the calendar. */
function QuickAdd({ day, onDone }: { day: Day; onDone: () => void }) {
  const [title, setTitle] = useState('');
  const [time, setTime] = useState('');
  const [nets, setNets] = useState<Network[]>(['x']);
  const save = (more: boolean) => {
    const [id] = usePlan.getState().add([{ title: title.trim(), day, time: parseTime(time), networks: nets.length ? nets : ['x'] }]);
    onDone();
    if (more || !title.trim()) usePlan.getState().open(id!);
  };
  return (
    <div className="cal-quick" data-testid="cal-quick">
      <div className="cal-daycard-head">
        <b>New post</b>
        <span className="cal-faint">{longDay(day)}</span>
      </div>
      <input className="text" autoFocus placeholder="What is it about?" value={title} onChange={e => setTitle(e.target.value)} onKeyDown={e => e.key === 'Enter' && save(false)} data-testid="cal-quick-title" />
      <div className="cal-quick-row">
        <input className="text cal-quick-time" type="time" value={time} onChange={e => setTime(e.target.value)} aria-label="Time (optional)" data-testid="cal-quick-time" />
        <NetToggles value={nets} onChange={setNets} />
      </div>
      <div className="cal-modal-actions">
        <button className="btn small soft" onClick={() => save(true)} data-testid="cal-quick-more">
          More options
        </button>
        <button className="btn small soft" onClick={() => save(false)} data-testid="cal-quick-save">
          Add
        </button>
      </div>
    </div>
  );
}

/* ---------- week ---------- */

function WeekView() {
  const cursor = usePlan(s => s.cursor);
  const weekStart = usePlan(s => s.weekStart);
  const today = usePlanToday();
  const shown = useShown();
  const days = weekOf(cursor, weekStart);
  const [adding, setAdding] = useState<{ day: Day; rect: DOMRect } | null>(null);
  return (
    <div className="cal-week" data-testid="cal-week">
      {days.map(d => (
        <WeekColumn key={d} day={d} items={onDay(shown, d)} today={today} onAdd={rect => setAdding({ day: d, rect })} />
      ))}
      {adding && (
        <Pop rect={adding.rect} onClose={() => setAdding(null)} pinned>
          <QuickAdd day={adding.day} onDone={() => setAdding(null)} />
        </Pop>
      )}
    </div>
  );
}

function WeekColumn({ day, items, today, onAdd }: { day: Day; items: PlanItem[]; today: Day; onAdd: (rect: DOMRect) => void }) {
  const [over, setOver] = useState(false);
  return (
    <div className={`cal-wcol${day === today ? ' today' : ''}${day < today ? ' past' : ''}${over ? ' over' : ''}`} {...dropProps(id => moveTo(id, day), setOver)} data-testid={`cal-wday-${day}`}>
      <div className="cal-whead">
        <span>{weekdayName(day)}</span>
        <b>{Number(day.slice(8))}</b>
      </div>
      {items.map(i => (
        <PostCard key={i.id} item={i} today={today} />
      ))}
      <button className="cal-wadd" onClick={e => onAdd((e.currentTarget as HTMLElement).getBoundingClientRect())} aria-label={`Add a post on ${longDay(day)}`}>
        + Add
      </button>
    </div>
  );
}

function PostCard({ item, today, wide }: { item: PlanItem; today: Day; wide?: boolean }) {
  const open = usePlan(s => s.openId === item.id);
  const stage = stageOf(item, today);
  return (
    <button className={`cal-card ${stage}${open ? ' on' : ''}${wide ? ' wide' : ''}`} draggable onDragStart={e => startDrag(e, item.id)} onClick={() => usePlan.getState().open(item.id)} data-testid="cal-card">
      <Thumb item={item} />
      <span className="cal-card-text">
        <span className="cal-card-top">
          {item.time ? <span className="cal-time">{showTime(item.time)}</span> : <span className="cal-faint">Any time</span>}
          <Nets item={item} />
        </span>
        <span className="cal-card-title">{item.title || 'Untitled'}</span>
        <span className="cal-card-stage">
          <StageMark stage={stage} /> {STAGE_LABEL[stage]}
        </span>
      </span>
    </button>
  );
}

/* ---------- list ---------- */

function ListView() {
  const today = usePlanToday();
  const shown = useShown();
  const missed = shown.filter(i => i.day && i.day < today && i.status !== 'posted').sort((a, b) => (a.day! < b.day! ? -1 : 1));
  const coming = shown.filter(i => i.day && i.day >= today).sort((a, b) => (a.day! < b.day! ? -1 : a.day! > b.day! ? 1 : byTime(a, b)));
  const byDay = new Map<Day, PlanItem[]>();
  for (const i of coming) byDay.set(i.day!, [...(byDay.get(i.day!) ?? []), i]);
  return (
    <div className="cal-list" data-testid="cal-list">
      {missed.length > 0 && (
        <section>
          <h3 className="cal-list-day missed">Day passed, not posted</h3>
          {missed.map(i => (
            <ListRow key={i.id} item={i} today={today} showDay />
          ))}
        </section>
      )}
      {[...byDay].map(([day, list]) => (
        <section key={day}>
          <h3 className="cal-list-day">
            {whenLabel(day, today)} <span className="cal-faint">{longDay(day)}</span>
          </h3>
          {list.map(i => (
            <ListRow key={i.id} item={i} today={today} />
          ))}
        </section>
      ))}
      {!coming.length && !missed.length && <p className="cal-empty">Nothing planned from today on. Click a day in Month or Week, or give one of your ideas a day.</p>}
    </div>
  );
}

function ListRow({ item, today, showDay }: { item: PlanItem; today: Day; showDay?: boolean }) {
  const stage = stageOf(item, today);
  const open = usePlan(s => s.openId === item.id);
  return (
    <div className={`cal-row${open ? ' on' : ''}`} data-testid="cal-row">
      <button className="cal-row-main" onClick={() => usePlan.getState().open(item.id)}>
        <span className="cal-row-when">{showDay ? shortDay(item.day!) : item.time ? showTime(item.time) : 'Any time'}</span>
        <Thumb item={item} />
        <span className="cal-row-title">{item.title || 'Untitled'}</span>
        <Nets item={item} />
        <span className="cal-row-stage">
          <StageMark stage={stage} /> {STAGE_LABEL[stage]}
        </span>
      </button>
      {item.hasDesign ? (
        <button className="btn small soft" onClick={() => void editDesign(item.id)}>
          Edit the design
        </button>
      ) : (
        <button className="btn small soft" onClick={() => pickDesignFor(item)}>
          Make the design
        </button>
      )}
    </div>
  );
}

/* ---------- one post ---------- */

/** A text box that saves once typing stops, and takes the team's newer text when it isn't being typed in. */
function useDraft(value: string, save: (v: string) => void) {
  const [text, setText] = useState(value);
  const typing = useRef(false);
  useEffect(() => {
    if (!typing.current) setText(value);
  }, [value]);
  return {
    value: text,
    onChange: (v: string) => {
      typing.current = true;
      setText(v);
      save(v);
    },
    onBlur: () => {
      typing.current = false;
    },
  };
}

function ItemPanel({ id }: { id: string }) {
  const item = usePlan(s => s.items[id]);
  const people = usePlan(s => s.people);
  const today = usePlanToday();
  const me = useSession(s => (s.session.status === 'in' ? s.session.user.email : 'local'));
  const { change, open, remove } = usePlan.getState();
  const edit = (c: Parameters<typeof change>[1], wait = 700) => change(id, c, wait);
  const title = useDraft(item?.title ?? '', v => edit({ title: v }));
  const notes = useDraft(item?.notes ?? '', v => edit({ notes: v }));
  const textX = useDraft(item?.textX ?? '', v => edit({ textX: v }));
  const textLi = useDraft(item?.textLi ?? '', v => edit({ textLi: v }));
  const [dayText, setDayText] = useState(item?.day ?? '');
  useEffect(() => setDayText(item?.day ?? ''), [item?.day]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (item && !item.title) titleRef.current?.focus();
    // only when it opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /* closing a post that was never filled in takes it away again */
  const close = () => {
    const it = usePlan.getState().items[id];
    if (it && !it.title.trim() && !it.hasDesign && !it.textX.trim() && !it.textLi.trim() && !it.notes.trim()) remove(id);
    open(null);
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && !(e.target as HTMLElement).closest('input, textarea, select') && close();
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  if (!item) return null;
  const stage = stageOf(item, today);
  const nameOf = (email: string) => (email === me ? 'you' : people.find(p => p.email === email)?.name || email.split('@')[0] || email);
  const isThread = (item.meta.posts ?? 0) > 1;
  return (
    <aside className="cal-panel" data-testid="cal-panel" aria-label="The post">
      <div className="cal-panel-head">
        <span className="cal-stage-pill">
          <StageMark stage={stage} /> {STAGE_LABEL[stage]}
        </span>
        <span className="spacer" />
        <button className="btn icon small" onClick={close} aria-label="Close" data-testid="cal-panel-close">
          ✕
        </button>
      </div>
      <div className="cal-panel-body">
        <input ref={titleRef} className="text cal-panel-title" placeholder="What is it about?" {...title} onChange={e => title.onChange(e.target.value)} data-testid="cal-title" />

        <Section title="When and where" help={HELP['calendar:When and where']}>
          <div className="cal-field-row">
            <label className="cal-field">
              <span>Day</span>
              <input
                className="text"
                type="date"
                value={dayText}
                onChange={e => {
                  setDayText(e.target.value);
                  const d = parseDay(e.target.value, today);
                  if (d) edit({ day: d }, 0);
                }}
                data-testid="cal-day"
              />
            </label>
            <label className="cal-field">
              <span>Time</span>
              <input className="text" type="time" value={item.time ?? ''} disabled={!item.day} onChange={e => edit({ time: parseTime(e.target.value) }, 0)} data-testid="cal-time" />
            </label>
          </div>
          {item.day ? (
            <button className="btn small soft" onClick={() => edit({ day: null, time: null }, 0)} data-testid="cal-unschedule">
              Back to ideas (no day)
            </button>
          ) : (
            <p className="cal-help">An idea: no day yet. Pick a day above, or drag it onto the calendar.</p>
          )}
          <label className="cal-field">
            <span>Goes out on</span>
            <NetToggles value={item.networks} onChange={v => edit({ networks: v }, 0)} />
          </label>
        </Section>

        <Section title="Design" help={HELP['calendar:Design']}>
          <DesignBox item={item} />
        </Section>

        <Section title="Text" help={HELP['calendar:Text']}>
          {item.networks.includes('x') && (
            <label className="cal-field">
              <span>
                For X {isThread && <span className="cal-faint">· a thread of {item.meta.posts}: each post’s text is in the design</span>}
              </span>
              <textarea className="text cal-text" rows={4} readOnly={isThread} {...textX} onChange={e => textX.onChange(e.target.value)} placeholder="The words that go with the card" data-testid="cal-text-x" />
              {!isThread && <Count text={textX.value} limit={LIMIT.x} />}
            </label>
          )}
          {item.networks.includes('linkedin') && (
            <label className="cal-field">
              <span>
                For LinkedIn{' '}
                {item.networks.includes('x') && (
                  <button className="btn small" onClick={() => edit({ textLi: item.textX }, 0)} disabled={!item.textX.trim()} data-testid="cal-same-text">
                    Same as X
                  </button>
                )}
              </span>
              <textarea className="text cal-text" rows={5} {...textLi} onChange={e => textLi.onChange(e.target.value)} placeholder="LinkedIn takes longer text: say a little more" data-testid="cal-text-li" />
              <Count text={textLi.value} limit={LIMIT.linkedin} />
            </label>
          )}
          <label className="cal-field">
            <span>Notes for the team</span>
            <textarea className="text cal-text" rows={2} {...notes} onChange={e => notes.onChange(e.target.value)} placeholder="Sources, who checks it, anything to remember" data-testid="cal-notes" />
          </label>
        </Section>

        <Section title="Get it out" help={HELP['calendar:Get it out']}>
          <GetItOut item={item} />
        </Section>

        <div className="cal-panel-foot">
          <span className="cal-faint">
            Added by {nameOf(item.createdBy)}
            {item.updatedBy !== item.createdBy ? ` · last changed by ${nameOf(item.updatedBy)}` : ''}
          </span>
          {confirmDelete ? (
            <span className="cal-confirm">
              Delete for everyone?
              <button
                className="btn small soft danger"
                onClick={() => {
                  remove(id);
                  usePlan.getState().say(`Deleted “${item.title || 'Untitled'}”.`);
                }}
                data-testid="cal-delete-yes"
              >
                Delete
              </button>
              <button className="btn small soft" onClick={() => setConfirmDelete(false)}>
                Keep
              </button>
            </span>
          ) : (
            <button className="btn small soft danger" onClick={() => setConfirmDelete(true)} data-testid="cal-delete">
              Delete
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}

function Count({ text, limit }: { text: string; limit: number }) {
  const n = [...text].length;
  return <span className={`cal-countline${n > limit ? ' over' : ''}`}>{n > limit ? `${n - limit} over the limit of ${limit}` : `${n} / ${limit}`}</span>;
}

function DesignBox({ item }: { item: PlanItem }) {
  const [busy, setBusy] = useState(false);
  if (!item.hasDesign)
    return (
      <div className="cal-design none">
        <span className="cal-thumb none big">No design yet</span>
        <p className="cal-help">Start from any design in the gallery, or from one of your own posts. It opens in the editor and saves here as you go.</p>
        <button className="btn soft" onClick={() => pickDesignFor(item)} data-testid="cal-make-design">
          Make the design
        </button>
      </div>
    );
  return (
    <div className="cal-design">
      <button className="cal-design-pic" onClick={() => void editDesign(item.id)} title="Edit the design" disabled={busy}>
        <Thumb item={item} big />
      </button>
      <p className="cal-help">
        {item.meta.posts && item.meta.posts > 1 ? `A thread of ${item.meta.posts} posts. ` : ''}
        {item.meta.moving ? 'It moves: it downloads as a video. ' : ''}
        Anyone on the team can open it and carry on.
      </p>
      <div className="cal-design-actions">
        <button
          className="btn soft"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await editDesign(item.id);
            setBusy(false);
          }}
          data-testid="cal-edit-design"
        >
          {busy ? 'Opening…' : 'Edit the design'}
        </button>
        <button className="btn soft" onClick={() => pickDesignFor(item)} title="Start again from another design" data-testid="cal-replace-design">
          Choose another
        </button>
        <button
          className="btn soft danger"
          onClick={() => {
            if (window.confirm('Take the design off this post? The words and the day stay.')) usePlan.getState().change(item.id, { design: null, thumb: null, meta: { sizes: item.meta.sizes ?? {} } });
          }}
          data-testid="cal-remove-design"
        >
          Remove
        </button>
      </div>
    </div>
  );
}

/** The design, loaded when a button needs it. */
async function loadDesign(id: string): Promise<Thread | null> {
  await usePlan.getState().settle(id);
  return designOf((await planApi.get(id)).design);
}

const fileBase = (item: PlanItem, n: Network) => `${(item.day ?? 'idea').replace(/-/g, '')}-${(item.title || 'post').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'post'}-${n}`;

function GetItOut({ item }: { item: PlanItem }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [link, setLink] = useState(item.link ?? '');
  useEffect(() => setLink(item.link ?? ''), [item.link]);
  const say = usePlan.getState().say;
  const text = (n: Network) => (n === 'x' ? item.textX : item.textLi.trim() || item.textX);
  const run = async (label: string, f: () => Promise<void>) => {
    setBusy(label);
    try {
      await f();
    } catch (e) {
      say(e instanceof Error ? e.message : String(e), 'error');
    } finally {
      setBusy(null);
    }
  };
  const copyText = async (n: Network) => {
    try {
      await navigator.clipboard.writeText(text(n));
      say(`Copied the text for ${NET_LABEL[n]}.`);
    } catch {
      say("Your browser didn't let the text be copied. Select it in the box and copy it.", 'error');
    }
  };
  const copyPic = (n: Network) => {
    /* the picture is made inside the click, so the browser allows the copy */
    const png = loadDesign(item.id).then(t => {
      if (!t) throw new Error('no design');
      const at = designAt(t, sizeOn(t, item, n));
      return cardPng(at, at.posts[0]!, 0);
    });
    void copyImage(png).then(ok => say(ok ? `Copied the image${(item.meta.posts ?? 1) > 1 ? ' of the first post' : ''}. Paste it into the post on ${NET_LABEL[n]}.` : "Your browser won't copy images. Use Download, then attach the file.", ok ? 'info' : 'error'));
  };
  const save = (n: Network) =>
    run(`download-${n}`, async () => {
      const t = await loadDesign(item.id);
      if (!t) throw new Error('This post has no design yet.');
      const at = designAt(t, sizeOn(t, item, n));
      const video = at.posts.some(isMoving) ? await videoSupport(1600, 900) : null;
      for (const [i, p] of at.posts.entries()) {
        const suffix = at.posts.length > 1 ? `-${i + 1}` : '';
        if (isMoving(p) && video) {
          const v = await cardVideo(at, p, i, {});
          download(v.blob, `${fileBase(item, n)}${suffix}.${v.ext}`);
        } else download(await cardPng(at, p, i), `${fileBase(item, n)}${suffix}.png`);
      }
      say(`Downloaded ${at.posts.length > 1 ? `${at.posts.length} files` : 'the file'} for ${NET_LABEL[n]}. Attach ${at.posts.length > 1 ? 'them' : 'it'} to the post.`);
    });
  const openOn = (n: Network) => {
    const t = text(n);
    /* a thread opens with its first post; the rest go in as replies */
    const first = n === 'x' && (item.meta.posts ?? 1) > 1 ? t.split(/\n\n\n/)[0]! : t;
    const url = n === 'x' ? `https://x.com/intent/post?text=${encodeURIComponent(first)}` : `https://www.linkedin.com/feed/?shareActive=true&text=${encodeURIComponent(t)}`;
    window.open(url, '_blank', 'noopener');
  };
  return (
    <div className="cal-out">
      {item.networks.map(n => (
        <div key={n} className="cal-out-net" data-testid={`cal-out-${n}`}>
          <div className="cal-out-head">
            <span className={`cal-net ${n}`}>{NET_SHORT[n]}</span> <b>{NET_LABEL[n]}</b>
            {item.hasDesign && <SizePick item={item} n={n} />}
          </div>
          <div className="cal-out-actions">
            <button className="btn small soft" onClick={() => void copyText(n)} disabled={!text(n).trim()} data-testid={`cal-copy-text-${n}`}>
              Copy text
            </button>
            <button className="btn small soft" onClick={() => copyPic(n)} disabled={!item.hasDesign} data-testid={`cal-copy-image-${n}`}>
              Copy image
            </button>
            <button className="btn small soft" onClick={() => void save(n)} disabled={!item.hasDesign || !!busy} data-testid={`cal-download-${n}`}>
              {busy === `download-${n}` ? 'Making…' : item.meta.moving ? 'Download video' : 'Download'}
            </button>
            <button className="btn small soft" onClick={() => openOn(n)} title={`Opens ${NET_LABEL[n]} with the text filled in: paste or attach the image, then post`} data-testid={`cal-open-${n}`}>
              Open {NET_LABEL[n]}
            </button>
          </div>
        </div>
      ))}
      <div className="cal-field">
        <span>How far along</span>
        <Seg<'not' | 'ready' | 'posted'>
          value={item.status === 'ready' ? 'ready' : item.status === 'posted' ? 'posted' : 'not'}
          options={[
            { value: 'not', label: 'Not ready' },
            { value: 'ready', label: 'Ready to post' },
            { value: 'posted', label: 'Posted' },
          ]}
          onChange={v => usePlan.getState().change(item.id, { status: v === 'not' ? (item.hasDesign ? 'draft' : 'idea') : v })}
        />
      </div>
      {item.status === 'posted' && (
        <label className="cal-field">
          <span>Link to the post (optional)</span>
          <input
            className="text"
            value={link}
            placeholder="https://x.com/…"
            onChange={e => setLink(e.target.value)}
            onBlur={() => {
              const l = link.trim();
              if (l === (item.link ?? '')) return;
              if (l && !/^https:\/\/\S+$/i.test(l)) return say('A link starts with https://', 'error');
              usePlan.getState().change(item.id, { link: l || null });
            }}
            data-testid="cal-link"
          />
          {item.link && (
            <a className="cal-link" href={item.link} target="_blank" rel="noreferrer noopener">
              Open the post
            </a>
          )}
        </label>
      )}
    </div>
  );
}

function SizePick({ item, n }: { item: PlanItem; n: Network }) {
  const own = item.meta.sizes?.[n] as CardSize | undefined;
  return (
    <select
      className="text cal-size"
      value={own ?? ''}
      onChange={e => usePlan.getState().change(item.id, { meta: { ...item.meta, sizes: { ...item.meta.sizes, [n]: e.target.value || undefined } } })}
      aria-label={`Size on ${NET_LABEL[n]}`}
      data-testid={`cal-size-${n}`}
    >
      <option value="">The design’s size</option>
      {NETWORK_SIZES.map(s => (
        <option key={s} value={s}>
          {CARD_SIZES[s].width}×{CARD_SIZES[s].height}
        </option>
      ))}
    </select>
  );
}

function NoteBar() {
  const note = usePlan(s => s.note);
  if (!note) return null;
  return (
    <div className={`cal-note ${note.tone}`} role="status" data-testid="cal-note">
      {note.text}
      {note.action && (
        <button className="btn small soft" onClick={note.action.run}>
          {note.action.label}
        </button>
      )}
      <button className="btn small icon" onClick={() => usePlan.setState({ note: null })} aria-label="Dismiss">
        ✕
      </button>
    </div>
  );
}
