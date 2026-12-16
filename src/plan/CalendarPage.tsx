/* The content calendar: the team's posts for X and LinkedIn, by day.
   Ideas wait on the left until they get a day; a day shows what goes out,
   and how far along each post is (an idea, planned with no design yet,
   designed, ready, posted). Click a day to add a post; drag posts between
   days; hover a day to see everything on it. A post opens on the right:
   its day and time, where it goes, its design and its text, and the
   buttons to get it out. */
import { type DragEvent, type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { LogoWait } from '../ui/Loader';
import { copyImage, download, videoSupport } from '../anim/encode';
import { useSession } from '../auth/session';
import { Seg } from '../ui/controls';
import { cardPng, cardVideo, isMoving } from '../social/render';
import { CARD_SIZES, type CardSize } from '../social/layout';
import type { Thread } from '../social/types';
import { type Network, type PlanItem, planApi, type TeamSetup } from './api';
import { addDays, addMonths, type Day, longDay, monthGrid, monthName, shortDay, showTime, weekOf, weekdayName, whenLabel } from './dates';
import { cameBack, designAt, designOf, editDesign, NETWORK_SIZES, pickDesignFor, proFor, proOf, settledBack, sizeOn, startFromLook } from './designs';
import { cleanLook, lookName } from './look';
import { LookCard } from './LookCard';
import { docPng } from '../pro/draw';
import type { ProDoc } from '../pro/model';
import { dragsFiles, MeetingDialog, pasteMeeting, useMeeting } from './MeetingImport';
import { parsePasted } from './paste';
import { NET_LABEL } from './PlanBits';
import { PostReminders } from './RemindUI';
import { CaptionChoice, EmojiButton, KindCards, NOTES_FIGURE, NetCards, NetLogo, STEP_FIGURES } from './StepParts';
import { FigureIcon } from '../ui/FigureIcon';
import { warmFigureIcons } from '../ui/figureIcon';
import { MEETING_ACCEPT } from './meetingRead';
import { flyTo } from './celebrate';
import { DayPick, TimePick } from './Pickers';
import { SetupDialog } from './Setup';
import { handleOf, kindOf, POST_KINDS, usualTime, wordsOnly } from './setup';
import { byTime, isBlank, onDay, STAGE_LABEL, type Stage, stageOf, usePlan, usePlanToday, type View, watchPlan } from './store';

const DRAG = 'application/x-strike-plan';
const NET_SHORT: Record<Network, string> = { x: 'X', linkedin: 'in' };
const LIMIT: Record<Network, number> = { x: 280, linkedin: 3000 };
const SHELF_NAME: Record<string, string> = {
  data: 'Data',
  images: 'Images',
  words: 'Words',
  listings: 'Listings',
};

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
    /* the steps' pictures, drawn while the page settles */
    warmFigureIcons(STEP_FIGURES);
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
      <Side fileOver={fileOver} />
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
      <SetupDialog />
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
    'no-database': "The calendar can't reach the team's database right now. Try again in a minute; if it stays like this, check the database in Vercel.",
    'no-server': 'The calendar lives on the team’s site (strike-figures.vercel.app): it needs the server, which this copy of the tool doesn’t have.',
    offline: 'You seem to be offline. The calendar opens when you are back.',
    'signed-out': 'Your sign-in ended. Sign in again to open the calendar.',
    error: "The calendar didn't open. Try again in a moment.",
  };
  if (status === 'loading')
    return (
      <div className="cal-wait" data-testid="cal-wait">
        <LogoWait line="Opening the calendar" />
      </div>
    );
  return (
    <div className="cal-wait" data-testid="cal-wait">
      <p>{text[status]}</p>
      <button className="btn soft" onClick={() => (status === 'signed-out' ? (location.href = '/login?to=calendar') : void usePlan.getState().load())}>
        {status === 'signed-out' ? 'Sign in' : 'Try again'}
      </button>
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
        onClick={() => startPost(today)}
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
      <span className="cal-zone" title="Days and times on the calendar are in the team’s time zone">
        Times in {zone.replace(/_/g, ' ')}
      </span>
      <button className="btn soft small" onClick={() => usePlan.getState().openSetup('settings')} title="The team’s accounts, kinds of post, usual times, time zone and week" data-testid="cal-settings">
        Settings
      </button>
      <Seg<View>
        value={view}
        options={[
          { value: 'month', label: 'Month' },
          { value: 'week', label: 'Week' },
          {
            value: 'list',
            label: 'List',
            title: 'Everything coming up, day by day',
          },
        ]}
        onChange={setView}
      />
    </div>
  );
}


/* ---------- bringing ideas in: meeting notes, a list, one at a time; then the ideas, the filters and the key ---------- */

function Side({ fileOver }: { fileOver: boolean }) {
  const items = usePlan(s => s.items);
  const show = usePlan(s => s.show);
  const status = usePlan(s => s.status);
  const today = usePlanToday();
  const ideas = useMemo(() => Object.values(items).filter(i => !i.day).sort((a, b) => b.rank - a.rank), [items]);
  const counts = useMemo(() => {
    const c: Record<Stage, number> = {
      idea: 0,
      planned: 0,
      designed: 0,
      ready: 0,
      posted: 0,
      missed: 0,
    };
    for (const i of Object.values(items)) c[stageOf(i, today)]++;
    return c;
  }, [items, today]);
  const [text, setText] = useState('');
  const [pasting, setPasting] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const fileBox = useRef<HTMLInputElement>(null);
  const ready = status === 'ready';
  const add = () => {
    const t = text.trim();
    if (!t) return;
    usePlan.getState().add([{ title: t }]);
    setText('');
  };
  const shown = (['x', 'linkedin'] as Network[]).filter(n => show[n]);
  return (
    <aside className="cal-side" data-testid="cal-side">
      <section className={`cal-bring${fileOver ? ' over' : ''}`} data-testid="cal-bring">
        <h3>Bring ideas in</h3>
        <div className="cal-drop" data-testid="cal-dropzone">
          <FigureIcon id={NOTES_FIGURE} size={96} className="cal-drop-fig" />
          <b>Drop meeting notes here</b>
          <span className="cal-drop-sub">The Gemini notes from Meet, as Word, PDF or text. Each point becomes a post idea.</span>
          <div className="cal-drop-btns">
            <button className="btn small soft" disabled={!ready} onClick={() => fileBox.current?.click()} data-testid="cal-choose-file">
              Choose a file
            </button>
            <button className="btn small soft" disabled={!ready} onClick={() => setPasting('')} data-testid="cal-paste-many">
              Paste a list
            </button>
          </div>
          <input
            ref={fileBox}
            type="file"
            hidden
            accept={MEETING_ACCEPT}
            onChange={e => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              useMeeting.getState().open();
              void useMeeting.getState().takeFile(f);
            }}
            data-testid="cal-file-input"
          />
          <span className="cal-drop-note">Read on this computer; the file isn’t sent anywhere.</span>
        </div>
      </section>

      <section className={`cal-ideas${over ? ' over' : ''}`} {...dropProps(id => moveTo(id, null), setOver)} data-testid="cal-ideas">
        <div className="cal-side-head">
          <h3>Ideas</h3>
          <span className="cal-count">{ideas.length}</span>
        </div>
        <p className="cal-help">No day yet. Drag one onto a day when you know when it goes out.</p>
        <input
          className="text"
          value={text}
          disabled={!ready}
          placeholder="Type an idea, then Enter"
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
        <div className="cal-idea-list">
          {ideas.map(i => (
            <IdeaCard key={i.id} item={i} today={today} />
          ))}
          {!ideas.length && ready && <p className="cal-empty">None waiting. Type one above, drop meeting notes, or drag a post here to take it off its day.</p>}
        </div>
      </section>

      <details className="cal-side-more" data-testid="cal-side-more">
        <summary>
          <span>Showing {shown.length === 2 ? 'X and LinkedIn' : shown.length ? `${NET_LABEL[shown[0]!]} only` : 'nothing'}</span>
          <span className="cal-faint">· Key</span>
        </summary>
        <div className="cal-side-more-body">
          <div className="cal-side-block">
            <h3>Show</h3>
            {(['x', 'linkedin'] as Network[]).map(n => (
              <label key={n} className="cal-check">
                <input type="checkbox" checked={show[n]} onChange={() => usePlan.getState().toggleShow(n)} data-testid={`cal-show-${n}`} />
                <NetLogo n={n} size={13} /> {NET_LABEL[n]}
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
        </div>
      </details>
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
              usePlan.getState().add(
                rows.slice(0, 200).map(r => ({
                  title: r.title,
                  day: r.day,
                  time: r.day ? r.time : null,
                  networks: r.networks,
                  textX: r.text,
                  textLi: r.networks.includes('linkedin') ? r.text : '',
                })),
              );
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
  const [hover, setHover] = useState<{
    day: Day;
    rect: DOMRect;
    pinned: boolean;
  } | null>(null);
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
      <div
        className="cal-grid"
        style={{
          gridTemplateRows: `repeat(${days.length / 7}, minmax(0, 1fr))`,
        }}
      >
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
              onAdd={() => {
                clear();
                setHover(null);
                startPost(d);
              }}
            />
          );
        })}
      </div>
      {hover && (
        <Pop rect={hover.rect} onClose={() => setHover(null)} pinned={hover.pinned} onLeave={() => !hover.pinned && setHover(null)}>
          <DayCard
            day={hover.day}
            items={onDay(shown, hover.day)}
            today={today}
            onAdd={() => {
              setHover(null);
              startPost(hover.day);
            }}
          />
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
      data-chip={item.id}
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
/* ---------- week ---------- */

function WeekView() {
  const cursor = usePlan(s => s.cursor);
  const weekStart = usePlan(s => s.weekStart);
  const today = usePlanToday();
  const shown = useShown();
  const days = weekOf(cursor, weekStart);
  return (
    <div className="cal-week" data-testid="cal-week">
      {days.map(d => (
        <WeekColumn key={d} day={d} items={onDay(shown, d)} today={today} onAdd={() => startPost(d)} />
      ))}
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

/* ---------- a post, step by step ---------- */

type StepKey = 'kind' | 'about' | 'when' | 'where' | 'design' | 'text' | 'out';
const STEPS: { key: StepKey; title: string }[] = [
  { key: 'kind', title: 'What kind of post' },
  { key: 'about', title: 'What it’s about' },
  { key: 'when', title: 'When' },
  { key: 'where', title: 'Where it goes' },
  { key: 'design', title: 'Design' },
  { key: 'text', title: 'Text that goes with it' },
  { key: 'out', title: 'Get it out' },
];

const isThreadPost = (it: PlanItem) => (it.meta.posts ?? 0) > 1;
const textOf = (it: PlanItem, n: Network) => (n === 'x' ? it.textX : it.textLi);
/** What goes out with the post on a network: its thread, no text, or a caption (words only always has one). */
function captionOn(it: PlanItem, n: Network): 'thread' | 'none' | 'text' | null {
  if (n === 'x' && (isThreadPost(it) || it.meta.kind === 'thread')) return 'thread';
  if (wordsOnly(it)) return 'text';
  return it.meta.caption?.[n] ?? null;
}
/** The network's text is settled: its thread, no text, or a caption that isn't empty. */
const captionSet = (it: PlanItem, n: Network) => {
  const c = captionOn(it, n);
  return c === 'thread' || c === 'none' || (c === 'text' && !!textOf(it, n).trim());
};
/** The words to copy and post on a network ('' for image only). */
export const textToPost = (it: PlanItem, n: Network) => (captionOn(it, n) === 'none' ? '' : textOf(it, n));

function stepDone(key: StepKey, it: PlanItem): boolean {
  switch (key) {
    case 'kind':
      return !!it.meta.kind;
    case 'about':
      return !!it.title.trim();
    case 'when':
      return !!it.day;
    case 'where':
      return it.networks.length > 0;
    case 'design':
      return it.hasDesign || wordsOnly(it);
    case 'text':
      return !!it.meta.textOk && it.networks.every(n => captionSet(it, n));
    case 'out':
      return it.status === 'posted';
  }
}

/** Steps a post goes past: where it goes, once the team has set that up; the design, for words only. */
const skipped = (key: StepKey, it: PlanItem, setup: TeamSetup | null) => (key === 'where' && !!setup) || (key === 'design' && wordsOnly(it));

/** The step after `from` that the post needs (the last, when none is left). */
function nextStep(from: number, it: PlanItem, setup: TeamSetup | null): number {
  for (let i = from + 1; i < STEPS.length; i++) if (!skipped(STEPS[i]!.key, it, setup)) return i;
  return STEPS.length - 1;
}

/** Where a post opens: a new one at the start, any other on the first step it still needs. */
function firstStep(it: PlanItem, setup: TeamSetup | null): number {
  if (isBlank(it)) return 0;
  const i = STEPS.findIndex(s => s.key !== 'where' && !skipped(s.key, it, setup) && !stepDone(s.key, it));
  return i < 0 ? STEPS.length - 1 : i;
}

/** Ready to go out: a day, its card (or words only), and its words for every network. */
const isComplete = (it: PlanItem) => !!it.day && stepDone('design', it) && stepDone('text', it);

/** Posts seen unfinished in this tab: the one that gets finished is celebrated. */
const unfinished = new Set<string>();

/** Green dots on the post's day, and a line saying where it stands. */
function cheerPost(it: PlanItem, how: 'ready' | 'posted') {
  const nets = it.networks.map(n => NET_LABEL[n]).join(' and ');
  /* dots gather on the panel and fly to the post on its day */
  const to = document.querySelector(`[data-chip="${it.id}"]`) ?? document.querySelector(`[data-testid="cal-day-${it.day}"], [data-testid="cal-wday-${it.day}"]`);
  const from = document.querySelector('[data-testid="cal-steps"] .cal-step.on') ?? document.querySelector('[data-testid="cal-steps"]');
  flyTo(from ?? to, from ? to : null);
  const name = `“${it.title.trim() || 'Untitled'}”`;
  usePlan
    .getState()
    .say(how === 'posted' ? `Posted: ${name} is out on ${nets}.` : `All set: ${name} goes out ${it.day ? longDay(it.day) : ''}${it.time ? ` at ${showTime(it.time)}` : ''} on ${nets}.`);
}

function stepSummary(key: StepKey, it: PlanItem, today: Day, setup: TeamSetup | null): string {
  const nets = it.networks.map(n => NET_LABEL[n]).join(' and ');
  switch (key) {
    case 'kind':
      return kindOf(it.meta.kind)?.name ?? 'Not chosen yet';
    case 'about':
      return it.title.trim() || 'Not named yet';
    case 'when':
      return it.day ? `${whenLabel(it.day, today)}${it.time ? `, ${showTime(it.time)}` : ''}` : 'No day yet: an idea';
    case 'where':
      return it.networks.map(n => (handleOf(setup, n) ? `${NET_LABEL[n]} (${handleOf(setup, n)})` : NET_LABEL[n])).join(' and ');
    case 'design':
      return it.hasDesign ? (isThreadPost(it) ? `A thread of ${it.meta.posts}` : 'Made') : wordsOnly(it) ? 'Not needed: words only' : 'Not made yet';
    case 'text': {
      if (!it.meta.textOk) return 'Not set yet';
      const say = (n: Network) => {
        const c = captionOn(it, n);
        return c === 'thread' ? 'the thread' : c === 'none' ? 'image only' : c === 'text' && textOf(it, n).trim() ? 'a caption' : 'not written';
      };
      const all = it.networks.map(say);
      return all.every(a => a === all[0]) ? `${all[0]![0]!.toUpperCase()}${all[0]!.slice(1)} on ${nets}` : it.networks.map((n, i) => `${NET_LABEL[n]}: ${all[i]}`).join(' · ');
    }
    case 'out':
      return it.status === 'posted' ? 'Posted' : it.status === 'ready' ? 'Ready to post' : 'Not posted yet';
  }
}

/** A new post on a day (or today), opened on the right at its first step, going where and when the team usually posts. */
export function startPost(day: Day) {
  const setup = usePlan.getState().setup;
  const networks = setup?.networks.length ? setup.networks : (['x'] as Network[]);
  const [id] = usePlan.getState().add([{ day, title: '', networks, time: usualTime(setup, networks) }]);
  usePlan.getState().open(id!);
}

function ItemPanel({ id }: { id: string }) {
  const item = usePlan(s => s.items[id]);
  const people = usePlan(s => s.people);
  const zone = usePlan(s => s.zone);
  const setup = usePlan(s => s.setup);
  const weekStart = usePlan(s => s.weekStart);
  const items = usePlan(s => s.items);
  const today = usePlanToday();
  const me = useSession(s => (s.session.status === 'in' ? s.session.user.email : 'local'));
  const { change, open, remove } = usePlan.getState();
  const edit = (c: Parameters<typeof change>[1], wait = 700) => change(id, c, wait);
  const title = useDraft(item?.title ?? '', v => edit({ title: v }));
  const notes = useDraft(item?.notes ?? '', v => edit({ notes: v }));
  const textX = useDraft(item?.textX ?? '', v => edit({ textX: v }));
  const textLi = useDraft(item?.textLi ?? '', v => edit({ textLi: v }));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const xBox = useRef<HTMLTextAreaElement>(null);
  const liBox = useRef<HTMLTextAreaElement>(null);
  /* the open step, and how far this post has got: later steps wait, faint, until Next reaches them */
  const [step, setStep] = useState(() => (item ? firstStep(item, setup) : 0));
  const [reached, setReached] = useState(() => (item && !isBlank(item) ? STEPS.length - 1 : step));
  /* finishing a post is celebrated: when Next or Done finds it complete, or on coming back from making its design */
  const complete = !!item && isComplete(item);
  const cheerIfDone = () => {
    if (item && complete && unfinished.delete(id)) cheerPost(item, 'ready');
  };
  useEffect(() => {
    if (!item) return;
    if (!complete) unfinished.add(id);
    else cheerIfDone();
    // only when it opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!complete) unfinished.add(id);
  }, [complete, id]);
  /* moving on from a finished step: its number fills green, a line draws down, the next step slides in.
     Coming back from the editor with its design, the steps open that way too. */
  const [moved, setMoved] = useState<{ from: number; to: number } | null>(() => {
    if (!item || !cameBack(id)) return null;
    const d = STEPS.findIndex(s => s.key === 'design');
    return step > d ? { from: d, to: step } : { from: -1, to: step };
  });
  useEffect(() => settledBack(), []);
  useEffect(() => {
    if (!moved) return;
    const t = window.setTimeout(() => setMoved(null), 1100);
    return () => window.clearTimeout(t);
  }, [moved]);
  const go = (i: number) => {
    if (item && i > step && stepDone(STEPS[step]!.key, item)) setMoved({ from: step, to: i });
    else setMoved(null);
    cheerIfDone();
    setStep(i);
    setReached(r => Math.max(r, i));
  };
  const bodyRef = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  useEffect(() => {
    const el = bodyRef.current?.querySelector<HTMLElement>('.cal-step.on');
    if (!el) return;
    if (!first.current) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    /* the first box of the step takes the typing, unless it's a date (it would open its picker) */
    const box = el.querySelector<HTMLElement>('.cal-step-body input.text:not([type="date"]):not([type="time"]), .cal-step-body textarea');
    if (box && (step === 0 || !first.current)) box.focus({ preventScroll: true });
    first.current = false;
  }, [step]);
  const close = () => {
    cheerIfDone();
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
  const last = STEPS.length - 1;
  const after = nextStep(step, item, setup);
  const kinds = (setup?.kinds.length ? setup.kinds : POST_KINDS.map(k => k.id)).map(k => kindOf(k)!);
  const kind = kindOf(item.meta.kind);
  const usual = item.networks.flatMap(n => (setup?.times[n] ? [{ label: NET_LABEL[n], time: setup.times[n]! }] : []));
  const handle = (n: Network) => handleOf(setup, n);
  const next = (label?: string, disabled = false) =>
    step < last ? (
      <button className="btn soft cal-next" disabled={disabled} onClick={() => go(after)} data-testid="cal-step-next">
        {label ?? `Next: ${STEPS[after]!.title}`}
      </button>
    ) : (
      <button className="btn soft cal-next" onClick={close} data-testid="cal-done">
        Done
      </button>
    );

  const body = (key: StepKey) => {
    switch (key) {
      case 'kind':
        return (
          <>
            <KindCards
              kinds={kinds}
              value={item.meta.kind}
              onChange={k => {
                const { kind: _k, shelf: _s, ...rest } = item.meta;
                edit(
                  {
                    meta: {
                      ...rest,
                      kind: k.id,
                      ...(k.shelf ? { shelf: k.shelf } : item.meta.shelf && !kindOf(item.meta.kind) ? { shelf: item.meta.shelf } : {}),
                    },
                  },
                  0,
                );
              }}
            />
            <p className="cal-help">
              {kind
                ? kind.design
                  ? `${kind.name}: its design ${kind.shelf ? `starts on the ${SHELF_NAME[kind.shelf]} designs` : 'can be any design in the gallery'}.`
                  : `${kind.name}: no card to make, just the words.`
                : 'Pick one. It decides where its design starts in the gallery.'}
            </p>
            {next(undefined, !kind)}
          </>
        );
      case 'about':
        return (
          <>
            <label className="cal-field">
              <span>A name for the team</span>
              <input
                className="text cal-panel-title"
                placeholder="A few words, e.g. Options launch"
                {...title}
                onChange={e => title.onChange(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && title.value.trim() && go(after)}
                data-testid="cal-title"
              />
            </label>
            <p className="cal-help">The team sees this on the calendar. It doesn’t go out with the post.</p>
            <label className="cal-field">
              <span>
                Notes for the team <span className="cal-faint">(optional)</span>
              </span>
              <textarea className="text cal-text" rows={2} {...notes} onChange={e => notes.onChange(e.target.value)} placeholder="Sources, who checks it, anything to remember" data-testid="cal-notes" />
            </label>
            {next(undefined, !title.value.trim())}
          </>
        );
      case 'when':
        return (
          <>
            <div className="cal-field">
              <span>Day</span>
              <DayPick
                value={item.day}
                onChange={d =>
                  edit(
                    d
                      ? {
                          day: d,
                          ...(!item.day && !item.time ? { time: usualTime(setup, item.networks) } : {}),
                        }
                      : { day: null, time: null },
                    0,
                  )
                }
                today={today}
                weekStart={weekStart}
                count={d => Object.values(items).filter(i => i.day === d && i.id !== id).length}
                none="No day yet: keep it as an idea"
                testid="cal-day"
              />
            </div>
            <div className="cal-field">
              <span>
                Time <span className="cal-faint">(optional)</span>
              </span>
              <TimePick value={item.time} onChange={t => edit({ time: t }, 0)} usual={usual} disabled={!item.day} placeholder={item.day ? 'Any time that day' : 'Pick a day first'} testid="cal-time" />
            </div>
            <p className="cal-help">{item.day ? `Goes out ${longDay(item.day)}${item.time ? ` at ${showTime(item.time)}` : ''}. Times are in ${zone}.` : 'No day yet: it waits under Ideas until it gets one. Pick a day above, or drag it onto the calendar later.'}</p>
            <PostReminders item={item} onChange={meta => edit({ meta }, 0)} />
            {next()}
          </>
        );
      case 'where':
        return (
          <>
            <NetCards value={item.networks} onChange={v => edit({ networks: v }, 0)} handle={handle} />
            <p className="cal-help">
              {setup ? 'New posts go where the team usually posts (set in Settings). ' : ''}Each network gets its own text, and the design in its own size.
            </p>
            {next()}
          </>
        );
      case 'design':
        return (
          <>
            <DesignBox item={item} />
            {next(item.hasDesign ? undefined : `Skip for now: ${STEPS[step + 1]!.title}`)}
          </>
        );
      case 'text': {
        const ready = item.networks.every(n => captionSet(item, n));
        const missing = item.networks.filter(n => !captionSet(item, n));
        return (
          <>
            <p className="cal-help">{wordsOnly(item) ? 'Words only: write what goes out on each network.' : 'For each network: the image on its own, or with a caption above it. Nothing is filled in for you.'}</p>
            {item.networks.map(n => {
              const c = captionOn(item, n);
              const draft = n === 'x' ? textX : textLi;
              const limit = LIMIT[n];
              return (
                <div key={n} className="cal-caption" data-testid={`cal-caption-${n}`}>
                  <div className="cal-caption-head">
                    <NetLogo n={n} size={16} />
                    <b>{NET_LABEL[n]}</b>
                    {handle(n) && <span className="cal-faint">{n === 'x' ? `from ${handle(n)}` : `as ${handle(n)}`}</span>}
                  </div>
                  {c === 'thread' ? (
                    <p className="cal-help">{isThreadPost(item) ? `A thread of ${item.meta.posts}: each post’s words are in the design.` : 'A thread: each post’s words go in its design.'}</p>
                  ) : (
                    <>
                      {!wordsOnly(item) && (
                        <CaptionChoice
                          n={n}
                          value={c === 'none' || c === 'text' ? c : undefined}
                          onChange={v =>
                            edit(
                              {
                                meta: {
                                  ...item.meta,
                                  caption: { ...item.meta.caption, [n]: v },
                                },
                              },
                              0,
                            )
                          }
                        />
                      )}
                      {c === 'text' && (
                        <div className="cal-caption-box">
                          <textarea
                            ref={n === 'x' ? xBox : liBox}
                            className="text cal-text"
                            rows={n === 'x' ? 4 : 5}
                            {...draft}
                            onChange={e => draft.onChange(e.target.value)}
                            placeholder={n === 'x' ? 'Type the caption, or just an emoji' : 'LinkedIn takes longer text: say a little more'}
                            data-testid={`cal-text-${n === 'x' ? 'x' : 'li'}`}
                          />
                          <div className="cal-caption-tools">
                            <EmojiButton target={() => (n === 'x' ? xBox.current : liBox.current)} onPick={v => draft.onChange(v)} />
                            {n === 'linkedin' && captionOn(item, 'x') === 'text' && item.textX.trim() && (
                              <button className="btn small soft" onClick={() => draft.onChange(item.textX)} data-testid="cal-same-text">
                                Same as X
                              </button>
                            )}
                            <span className="spacer" />
                            <Count text={draft.value} limit={limit} />
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              );
            })}
            {step < last && (
              <button
                className="btn soft cal-next"
                disabled={!ready}
                onClick={() => {
                  const now = { ...item, meta: { ...item.meta, textOk: true } };
                  edit({ meta: now.meta }, 0);
                  if (isComplete(now) && unfinished.delete(id)) cheerPost(now, 'ready');
                  go(after);
                }}
                data-testid="cal-step-next"
              >
                {ready ? `Next: ${STEPS[after]!.title}` : `Choose for ${missing.map(n => NET_LABEL[n]).join(' and ')} first`}
              </button>
            )}
          </>
        );
      }
      case 'out':
        return (
          <>
            <p className="cal-help">
              On the day: {wordsOnly(item) && !item.hasDesign ? 'copy the text' : 'copy the text and the image (or download it)'}, open {item.networks.map(n => NET_LABEL[n]).join(' or ')} and post. Then mark it Posted.
            </p>
            <GetItOut item={item} />
            {next()}
          </>
        );
    }
  };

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
      <div className="cal-panel-body" ref={bodyRef}>
        <ol className="cal-steps" data-testid="cal-steps">
          {STEPS.map((s, i) => {
            const on = i === step;
            const locked = i > reached;
            const done = !locked && stepDone(s.key, item);
            return (
              <li
                key={s.key}
                className={`cal-step${on ? ' on' : ''}${done ? ' done' : ''}${locked ? ' locked' : ''}${moved?.from === i ? ' just-done' : ''}${moved && moved.from >= 0 && i > moved.from && i < moved.to ? ' passed' : ''}${moved?.to === i ? ' arrive' : ''}`}
                data-testid={`cal-step-${s.key}`}
              >
                <button className="cal-step-head" disabled={locked || on} onClick={() => go(i)} aria-expanded={on} aria-current={on ? 'step' : undefined}>
                  <span className="cal-step-n" aria-hidden="true">
                    {done && !on ? '✓' : i + 1}
                  </span>
                  <span className="cal-step-text">
                    <span className="cal-step-name">{s.title}</span>
                    {!on && !locked && <span className="cal-step-sum">{stepSummary(s.key, item, today, setup)}</span>}
                  </span>
                  {!on && !locked && <span className="cal-step-edit">{done ? 'Change' : 'Open'}</span>}
                </button>
                {on && <div className="cal-step-body">{body(s.key)}</div>}
              </li>
            );
          })}
        </ol>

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
  /* a thread is made of several cards: it starts from the threads in the gallery, not from one card's look */
  const look = item.hasDesign || item.meta.kind === 'thread' ? null : cleanLook(item.meta.look);
  if (look)
    return (
      <div className="cal-design none look">
        <button className="cal-look-pic" onClick={() => startFromLook(item)} title="Start from this look" data-testid="cal-look-pic">
          <LookCard look={look} title={item.title} width={150} />
        </button>
        <div className="cal-look-text">
          <span className="cal-faint">Suggested from the meeting</span>
          <b data-testid="cal-look-name">{lookName(look)}</b>
          <p className="cal-help">It opens in the editor with its title as the headline{look.sub ? ' and the line from the notes under it' : ''}. Change anything there; it saves here as you go.</p>
          <span className="cal-look-btns">
            <button className="btn soft" onClick={() => startFromLook(item)} data-testid="cal-start-look">
              Start from this look
            </button>
            <button className="btn soft" onClick={() => pickDesignFor(item)} data-testid="cal-make-design">
              Pick another
            </button>
          </span>
        </div>
      </div>
    );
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
            if (window.confirm('Take the design off this post? The words and the day stay.')) {
              /* the design's own facts go with it; the kind, captions, who posts it and reminders stay */
              const { posts: _p, headline: _h, moving: _m, ...keep } = item.meta;
              usePlan.getState().change(item.id, { design: null, thumb: null, meta: { ...keep, sizes: keep.sizes ?? {} } });
            }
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
/** A post's design, with its cards finished in Pro. */
async function loadDesign(id: string): Promise<{ t: Thread; pro: ProDoc[] } | null> {
  await usePlan.getState().settle(id);
  const raw = (await planApi.get(id)).design;
  const t = designOf(raw);
  return t ? { t, pro: proOf(raw) } : null;
}

const fileBase = (item: PlanItem, n: Network) => `${(item.day ?? 'idea').replace(/-/g, '')}-${(item.title || 'post').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'post'}-${n}`;

function GetItOut({ item }: { item: PlanItem }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [link, setLink] = useState(item.link ?? '');
  useEffect(() => setLink(item.link ?? ''), [item.link]);
  const say = usePlan.getState().say;
  const text = (n: Network) => textToPost(item, n);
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
    const png = loadDesign(item.id).then(d => {
      if (!d) throw new Error('no design');
      /* a card finished in Pro goes out as Pro made it, at its own size */
      const doc = proFor(d.pro, d.t.posts[0]?.id);
      if (doc) return docPng(doc);
      const at = designAt(d.t, sizeOn(d.t, item, n));
      return cardPng(at, at.posts[0]!, 0);
    });
    void copyImage(png).then(ok => say(ok ? `Copied the image${(item.meta.posts ?? 1) > 1 ? ' of the first post' : ''}. Paste it into the post on ${NET_LABEL[n]}.` : "Your browser won't copy images. Use Download, then attach the file.", ok ? 'info' : 'error'));
  };
  const save = (n: Network) =>
    run(`download-${n}`, async () => {
      const d = await loadDesign(item.id);
      if (!d) throw new Error('This post has no design yet.');
      const at = designAt(d.t, sizeOn(d.t, item, n));
      const video = at.posts.some(isMoving) ? await videoSupport(1600, 900) : null;
      for (const [i, p] of at.posts.entries()) {
        const suffix = at.posts.length > 1 ? `-${i + 1}` : '';
        const doc = proFor(d.pro, p.id);
        if (doc) download(await docPng(doc), `${fileBase(item, n)}${suffix}.png`);
        else if (isMoving(p) && video) {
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
            <NetLogo n={n} size={16} /> <b>{NET_LABEL[n]}</b>
            {captionOn(item, n) === 'none' && <span className="cal-faint">image only</span>}
            {/* a card finished in Pro keeps the size it was made at */}
            {item.hasDesign && !item.meta.pro && <SizePick item={item} n={n} />}
          </div>
          <div className="cal-out-actions">
            {captionOn(item, n) !== 'none' && (
              <button className="btn small soft" onClick={() => void copyText(n)} disabled={!text(n).trim()} data-testid={`cal-copy-text-${n}`}>
                Copy text
              </button>
            )}
            {!(wordsOnly(item) && !item.hasDesign) && (
              <>
                <button className="btn small soft" onClick={() => copyPic(n)} disabled={!item.hasDesign} data-testid={`cal-copy-image-${n}`}>
                  Copy image
                </button>
                <button className="btn small soft" onClick={() => void save(n)} disabled={!item.hasDesign || !!busy} data-testid={`cal-download-${n}`}>
                  {busy === `download-${n}` ? 'Making…' : item.meta.moving ? 'Download video' : 'Download'}
                </button>
              </>
            )}
            <button
              className="btn small soft"
              onClick={() => openOn(n)}
              title={captionOn(item, n) === 'none' ? `Opens ${NET_LABEL[n]}: attach the image, then post` : `Opens ${NET_LABEL[n]} with the text filled in: paste or attach the image, then post`}
              data-testid={`cal-open-${n}`}
            >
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
          onChange={v => {
            usePlan.getState().change(item.id, {
              status: v === 'not' ? (item.hasDesign ? 'draft' : 'idea') : v,
            });
            if (v === 'posted' && item.status !== 'posted') cheerPost({ ...item, status: 'posted' }, 'posted');
          }}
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
      onChange={e =>
        usePlan.getState().change(item.id, {
          meta: {
            ...item.meta,
            sizes: { ...item.meta.sizes, [n]: e.target.value || undefined },
          },
        })
      }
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
