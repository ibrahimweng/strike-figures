/* Plan from a meeting: drop or paste Gemini's notes from Google Meet, and
   each point becomes a post idea, on the day the meeting named, shown as the
   post it could be (a suggested look: a gallery design, a library figure,
   the headline and the line under, see look.ts). People tick the ones to
   keep, check each one's day and where it goes, then add the ticked ones to
   the calendar as ideas, or add and go straight to the editor with one.
   The notes are read here, by rules (meeting.ts); nothing is sent anywhere,
   and the notes themselves aren't kept: each post keeps the line it came
   from and its look. */
import { type DragEvent, useEffect, useMemo, useRef, useState } from 'react';
import { create } from 'zustand';
import { withLoader } from '../ui/Loader';
import type { PlanChanges } from './api';
import { addDays, type Day, longDay, shortDay, showTime, todayIn } from './dates';
import { startFromLook } from './designs';
import { type Look, lookFor, lookName, lookNote } from './look';
import { LookCard } from './LookCard';
import { type Block, looksLikeMeeting, type Meeting, type MeetingIdea, notesFor, readMeeting, SHELF_NAME, spreadDays } from './meeting';
import { blocksFromClipboard, blocksFromFile, MEETING_ACCEPT, NotesError } from './meetingRead';
import { DayPick, TimePick } from './Pickers';
import { NET_LABEL, NetToggles } from './PlanBits';
import { usualTime } from './setup';
import { usePlan } from './store';

interface Row extends MeetingIdea {
  on: boolean;
  look: Look;
  /** already on the calendar from these notes (read before): the day it's on, or null for an idea */
  had: { day: Day | null } | null;
}

/** Posts these notes already put on the calendar, by title: reading the same notes twice doesn't add them twice. */
function alreadyOn(m: Meeting): Map<string, { day: Day | null }> {
  const out = new Map<string, { day: Day | null }>();
  const from = `From “${m.title}”`;
  for (const it of Object.values(usePlan.getState().items)) if (!it.deleted && it.notes.startsWith(from)) out.set(it.title.trim().toLowerCase(), { day: it.day });
  return out;
}

const rowsOf = (m: Meeting): Row[] => {
  const have = alreadyOn(m);
  return m.ideas.map(i => {
    const had = have.get(i.title.trim().toLowerCase()) ?? null;
    return { ...i, on: i.pick && !had, look: lookFor(i), had };
  });
};

type Spread = 0 | 1 | 2 | 4;

interface MeetingState {
  stage: 'closed' | 'pick' | 'reading' | 'review';
  name: string;
  blocks: Block[];
  fileDay: Day | null;
  meeting: Meeting | null;
  rows: Row[];
  /** the idea shown on the right */
  sel: string | null;
  error: string | null;
  /** weeks to spread the posts with no day over; 0 keeps them as ideas */
  spread: Spread;
  open: () => void;
  close: () => void;
  take: (blocks: Block[], name: string, fileDay?: Day | null) => void;
  takeFile: (file: File) => Promise<void>;
  /** a meeting day other than the one read (when the notes didn't say) */
  setDay: (day: Day) => void;
  edit: (key: string, change: Partial<Row>) => void;
  choose: (key: string) => void;
  select: (how: 'suggested' | 'all' | 'none') => void;
  setSpread: (w: Spread) => void;
}

const today = () => todayIn(usePlan.getState().zone);

export const useMeeting = create<MeetingState>((set, get) => ({
  stage: 'closed',
  name: '',
  blocks: [],
  fileDay: null,
  meeting: null,
  rows: [],
  sel: null,
  error: null,
  spread: 2,
  open: () => set({ stage: 'pick', error: null }),
  close: () => set({ stage: 'closed', blocks: [], meeting: null, rows: [], sel: null, error: null }),
  take: (blocks, name, fileDay = null) => {
    const meeting = readMeeting(blocks, { today: today(), name, fileDay });
    const rows = rowsOf(meeting);
    set({ stage: 'review', name, blocks, fileDay, meeting, rows, sel: rows[0]?.key ?? null, error: null });
  },
  takeFile: async file => {
    set({ stage: 'reading', error: null, name: file.name });
    try {
      /* a PDF or a long document takes a moment: the logo shows while it's read */
      const blocks = await withLoader(`Reading ${file.name}`, () => blocksFromFile(file));
      if (get().stage !== 'reading') return;
      get().take(blocks, file.name, file.lastModified ? todayIn(usePlan.getState().zone, new Date(file.lastModified)) : null);
    } catch (e) {
      set({ stage: 'pick', error: e instanceof NotesError ? e.message : `${file.name} couldn't be read. Copy the notes in the Google Doc and paste them here instead.` });
    }
  },
  setDay: day => {
    const { blocks, name } = get();
    const meeting = readMeeting(blocks, { today: today(), name, fileDay: day });
    const rows = rowsOf(meeting);
    set(s => ({ meeting: { ...meeting, date: day, dateGuessed: true }, rows, sel: rows.some(r => r.key === s.sel) ? s.sel : (rows[0]?.key ?? null) }));
  },
  edit: (key, change) => set(s => ({ rows: s.rows.map(r => (r.key === key ? { ...r, ...change } : r)) })),
  choose: key => set({ sel: key }),
  /* Suggested leaves out what's already on the calendar; All means all */
  select: how => set(s => ({ rows: s.rows.map(r => ({ ...r, on: how === 'all' ? true : how === 'none' ? false : r.pick && !r.had })) })),
  setSpread: spread => set({ spread }),
}));

/** Pasted text that is a meeting's notes opens the window with them; anything else is left alone. */
export function pasteMeeting(data: DataTransfer | null): boolean {
  const blocks = blocksFromClipboard(data);
  if (!looksLikeMeeting(blocks)) return false;
  useMeeting.getState().take(blocks, 'Pasted notes');
  return true;
}

/** True when a drag carries files from the computer (not a post being moved). */
export const dragsFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files');

/** The days the ticked posts with no day of their own will get: weekdays after the meeting (or today), the emptiest first. */
function spreadFor(rows: Row[], meeting: Meeting, spread: Spread, items: Record<string, { day: Day | null; deleted: boolean }>, zone: string): Map<string, Day> {
  const out = new Map<string, Day>();
  if (!spread) return out;
  const undated = rows.filter(r => r.on && !r.day);
  if (!undated.length) return out;
  const now = todayIn(zone);
  const from = addDays(meeting.date > now ? meeting.date : now, 1);
  const busy = new Map<Day, number>();
  for (const it of Object.values(items)) if (it.day && !it.deleted) busy.set(it.day, (busy.get(it.day) ?? 0) + 1);
  for (const r of rows) if (r.on && r.day) busy.set(r.day, (busy.get(r.day) ?? 0) + 1);
  const days = spreadDays(undated.length, from, spread, d => busy.get(d) ?? 0);
  undated.forEach((r, i) => days[i] && out.set(r.key, days[i]!));
  return out;
}

function useSpreadDays(rows: Row[], meeting: Meeting | null, spread: Spread): Map<string, Day> {
  const items = usePlan(s => s.items);
  const zone = usePlan(s => s.zone);
  return useMemo(() => (meeting ? spreadFor(rows, meeting, spread, items, zone) : new Map<string, Day>()), [rows, meeting, spread, items, zone]);
}

const FROM_LABEL: Record<MeetingIdea['from'], string> = { decision: 'Decision', point: 'Point', summary: 'Summary', step: 'Next step' };

export function MeetingDialog() {
  const stage = useMeeting(s => s.stage);
  const close = useMeeting(s => s.close);
  useEffect(() => {
    if (stage === 'closed') return;
    const key = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [stage, close]);
  if (stage === 'closed') return null;
  return (
    <div className="cal-modal-back" onMouseDown={e => e.target === e.currentTarget && close()}>
      <div className={`cal-modal meet-modal${stage === 'review' ? ' wide' : ''}`} role="dialog" aria-modal="true" aria-label="Plan from a meeting" data-testid="meet-dialog">
        {stage === 'review' ? <Review /> : <Pick />}
      </div>
    </div>
  );
}

/* ---------- choosing the notes ---------- */

function Pick() {
  const stage = useMeeting(s => s.stage);
  const error = useMeeting(s => s.error);
  const name = useMeeting(s => s.name);
  const [over, setOver] = useState(false);
  const [text, setText] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const st = useMeeting.getState();
  const drop = (e: DragEvent) => {
    if (!dragsFiles(e)) return;
    e.preventDefault();
    setOver(false);
    const f = e.dataTransfer.files[0];
    if (f) void st.takeFile(f);
  };
  return (
    <>
      <h3>Plan from a meeting</h3>
      <p className="cal-help">Gemini’s notes from Google Meet become posts on the calendar. Each point and decision is one post, on the day the meeting named; you choose which go on. The notes are read here, by their headings (Summary, Details, Suggested next steps), and never sent anywhere.</p>
      <div
        className={`meet-drop${over ? ' over' : ''}`}
        onDragOver={e => {
          if (!dragsFiles(e)) return;
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={drop}
        data-testid="meet-drop"
      >
        {stage === 'reading' ? (
          <span className="meet-reading" data-testid="meet-reading">
            Reading {name}…
          </span>
        ) : (
          <>
            <b>Drop the notes here</b>
            <span className="cal-faint">Word (.docx), PDF or text</span>
            <button className="btn soft small" onClick={() => input.current?.click()} data-testid="meet-choose">
              Choose a file
            </button>
          </>
        )}
        <input
          ref={input}
          type="file"
          accept={MEETING_ACCEPT}
          hidden
          onChange={e => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void st.takeFile(f);
          }}
          data-testid="meet-file"
        />
      </div>
      {error && (
        <p className="meet-error" role="alert" data-testid="meet-error">
          {error}
        </p>
      )}
      <label className="meet-or">Or paste them</label>
      <textarea
        className="text cal-paste-box meet-paste"
        value={text}
        onChange={e => setText(e.target.value)}
        onPaste={e => {
          const blocks = blocksFromClipboard(e.clipboardData);
          if (!blocks.length) return;
          e.preventDefault();
          st.take(blocks, 'Pasted notes');
        }}
        placeholder={'In the Google Doc with the notes: ⌘A to select everything, ⌘C to copy, then click here and ⌘V.'}
        data-testid="meet-paste"
      />
      <p className="cal-help">To download them instead: in the Google Doc, File → Download → Microsoft Word (.docx). Use the notes, not the transcript: the notes have the headings to go by.</p>
      <div className="cal-modal-actions">
        <button className="btn soft" onClick={st.close}>
          Cancel
        </button>
        {text.trim() && (
          <button className="btn soft" onClick={() => st.take(blocksFromClipboardText(text), 'Pasted notes')} data-testid="meet-read-text">
            Read these notes
          </button>
        )}
      </div>
    </>
  );
}

function blocksFromClipboardText(text: string): Block[] {
  const dt = new DataTransfer();
  dt.setData('text/plain', text);
  return blocksFromClipboard(dt);
}

/* ---------- choosing the ideas ---------- */

/** Where an idea lands, in a few words: its own day, a spread day, or none. */
function whenOf(r: Row, spreadDay: Day | null): string {
  if (!r.on && r.had) return r.had.day ? `Added before: ${shortDay(r.had.day)}` : 'Added before, as an idea';
  if (!r.on) return 'Not ticked';
  if (r.day) return `${shortDay(r.day)}${r.time ? `, ${showTime(r.time)}` : ''}`;
  return spreadDay ? `${shortDay(spreadDay)}, spread` : 'An idea, no day yet';
}

/** Rows as calendar entries: the day (its own or a spread one), where it goes, where it came from, and its look. */
function entriesOf(rows: Row[], meeting: Meeting, spreadTo: Map<string, Day>): PlanChanges[] {
  const when = longDay(meeting.date);
  const setup = usePlan.getState().setup;
  return rows.map(r => {
    const day = r.day ?? spreadTo.get(r.key) ?? null;
    return {
      title: r.title.trim() || 'Untitled',
      notes: notesFor(r, meeting, when),
      day,
      /* a spread day gets the team's usual time, as a post added on a day does */
      time: day ? (r.time ?? usualTime(setup, r.networks)) : null,
      networks: r.networks,
      meta: { ...(r.shelf ? { shelf: r.shelf } : {}), look: { ...r.look } },
    };
  });
}

function Review() {
  const meeting = useMeeting(s => s.meeting)!;
  const rows = useMeeting(s => s.rows);
  const spread = useMeeting(s => s.spread);
  const sel = useMeeting(s => s.sel);
  const weekStart = usePlan(s => s.weekStart);
  const zone = usePlan(s => s.zone);
  const st = useMeeting.getState();
  const spreadTo = useSpreadDays(rows, meeting, spread);
  const on = rows.filter(r => r.on);
  const current = rows.find(r => r.key === sel) ?? rows[0] ?? null;
  const notes = meeting.kind === 'notes';

  const add = () => {
    const list = entriesOf(on, meeting, spreadTo);
    const ids = usePlan.getState().add(list);
    const dated = on.filter(r => r.day).length;
    const spreadCount = list.filter((c, i) => c.day && !on[i]!.day).length;
    const ideas = list.filter(c => !c.day).length;
    const parts = [dated && `${dated} on the ${dated === 1 ? 'day' : 'days'} the meeting named`, spreadCount && `${spreadCount} spread over the next ${spread === 1 ? 'week' : `${spread} weeks`}`, ideas && `${ideas} as ${ideas === 1 ? 'an idea' : 'ideas'}`].filter(Boolean);
    usePlan.getState().say(`Added ${ids.length} ${ids.length === 1 ? 'post' : 'posts'} from “${meeting.title}”${parts.length ? `: ${parts.join(', ')}` : ''}. Each one’s design starts from its look, in its Design step.`, 'info', {
      label: 'Undo',
      run: () => {
        for (const id of ids) usePlan.getState().remove(id);
        usePlan.getState().say(`Took the ${ids.length} ${ids.length === 1 ? 'post' : 'posts'} from “${meeting.title}” off the calendar.`);
      },
    });
    st.close();
  };

  /* this one (ticked now if it wasn't) and the other ticked ones go on the calendar; this one opens in the editor */
  const editThenAdd = (r: Row) => {
    const list = rows.map(x => (x.key === r.key ? { ...x, on: true } : x));
    const ticked = list.filter(x => x.on);
    const plan = usePlan.getState();
    const ids = plan.add(entriesOf(ticked, meeting, spreadFor(list, meeting, spread, plan.items, plan.zone)));
    const id = ids[ticked.findIndex(x => x.key === r.key)];
    const item = id ? usePlan.getState().items[id] : undefined;
    st.close();
    if (ids.length > 1) usePlan.getState().say(`Added ${ids.length} posts from “${meeting.title}”. The other ${ids.length - 1} wait on the calendar.`, 'info');
    if (item) startFromLook(item);
  };

  return (
    <>
      <div className="meet-head">
        <div className="meet-head-text">
          <h3 data-testid="meet-title">{meeting.title}</h3>
          {meeting.dateGuessed ? (
            <div className="meet-day">
              <span className="cal-faint">Met</span>
              <DayPick value={meeting.date} onChange={d => d && st.setDay(d)} today={todayIn(zone)} weekStart={weekStart} testid="meet-day" />
              <span className="cal-faint">The notes didn’t say: dates like “Tuesday” are read from this day.</span>
            </div>
          ) : (
            <span className="cal-faint" data-testid="meet-date">
              Met {longDay(meeting.date)}
            </span>
          )}
        </div>
        {notes && (
          <div className="meet-select">
            <span data-testid="meet-count">
              {on.length} of {rows.length} ticked
            </span>
            <span className="meet-select-btns">
              Tick
              <button className="btn small soft" onClick={() => st.select('suggested')} title="The ones with news in them: a date, a launch, a listing, numbers" data-testid="meet-suggested">
                Suggested
              </button>
              <button className="btn small soft" onClick={() => st.select('all')} data-testid="meet-all">
                All
              </button>
              <button className="btn small soft" onClick={() => st.select('none')} data-testid="meet-none">
                None
              </button>
            </span>
          </div>
        )}
      </div>
      {meeting.kind === 'transcript' ? (
        <p className="meet-error" data-testid="meet-transcript">
          This is the meeting’s transcript: people talking, with no headings to go by. In the Gemini doc, use the notes (the part with Summary, Details and Suggested next steps), then download or copy those.
        </p>
      ) : meeting.kind === 'empty' ? (
        <p className="meet-error" data-testid="meet-empty">
          Nothing to plan from in these notes. Gemini’s notes have the headings Summary, Details and Suggested next steps; check it’s that document.
        </p>
      ) : (
        <div className="meet-body">
          <div className="meet-grid" data-testid="meet-list">
            {rows.map(r => (
              <IdeaCard key={r.key} row={r} chosen={r.key === current?.key} spreadDay={spreadTo.get(r.key) ?? null} />
            ))}
          </div>
          {current && <IdeaDetail key={current.key} row={current} index={rows.indexOf(current)} count={rows.length} spreadDay={spreadTo.get(current.key) ?? null} others={on.filter(x => x.key !== current.key).length} onEdit={() => editThenAdd(current)} />}
        </div>
      )}
      <div className="cal-modal-actions">
        <button className="btn soft" onClick={st.open} data-testid="meet-back">
          Other notes
        </button>
        {notes && (
          <label className="meet-spread">
            Ticked with no day
            <select className="text" value={spread} onChange={e => st.setSpread(Number(e.target.value) as Spread)} data-testid="meet-spread">
              <option value={1}>spread over the next week</option>
              <option value={2}>spread over the next 2 weeks</option>
              <option value={4}>spread over the next 4 weeks</option>
              <option value={0}>stay as ideas</option>
            </select>
          </label>
        )}
        <span className="meet-gap" />
        <button className="btn soft" onClick={st.close}>
          Cancel
        </button>
        {notes && (
          <button className="btn primary" disabled={!on.length} onClick={add} data-testid="meet-add">
            {on.length ? `Add ${on.length} to the calendar` : 'Tick the ones to add'}
          </button>
        )}
      </div>
    </>
  );
}

/** How wide the previews are drawn. */
const CARD_W = 176;

const Check = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
    <path d="M2.5 6.2 5 8.6l4.6-5.2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

function IdeaCard({ row: r, chosen, spreadDay }: { row: Row; chosen: boolean; spreadDay: Day | null }) {
  const st = useMeeting.getState();
  return (
    <div className={`meet-card${r.on ? ' on' : ''}${chosen ? ' chosen' : ''}`} data-testid="meet-row">
      <button className="meet-card-main" onClick={() => st.choose(r.key)} aria-pressed={chosen} data-testid="meet-card">
        <span className="meet-card-pic">
          <LookCard look={r.look} title={r.title} width={CARD_W} />
        </span>
        <span className="meet-card-name">{r.title}</span>
        <span className="meet-card-when">{whenOf(r, spreadDay)}</span>
      </button>
      <label className="meet-tick" title={r.on ? 'Ticked: it goes on the calendar' : 'Tick it to put it on the calendar'}>
        <input type="checkbox" checked={r.on} onChange={e => st.edit(r.key, { on: e.target.checked })} aria-label={`Add “${r.title}” to the calendar`} data-testid="meet-tick" />
        <span className="meet-tick-box">
          <Check />
        </span>
      </label>
    </div>
  );
}

function IdeaDetail({ row: r, index, count, spreadDay, others, onEdit }: { row: Row; index: number; count: number; spreadDay: Day | null; others: number; onEdit: () => void }) {
  const st = useMeeting.getState();
  const edit = (c: Partial<Row>) => st.edit(r.key, c);
  const items = usePlan(s => s.items);
  const weekStart = usePlan(s => s.weekStart);
  const zone = usePlan(s => s.zone);
  const setup = usePlan(s => s.setup);
  const usual = r.networks.flatMap(n => (setup?.times[n] ? [{ label: NET_LABEL[n], time: setup.times[n]! }] : []));
  const note = lookNote(r.look);
  return (
    <aside className="meet-detail" aria-label={`Idea ${index + 1} of ${count}`} data-testid="meet-detail">
      <div className="meet-detail-top">
        <span className="meet-detail-n">
          Idea {index + 1} of {count}
        </span>
        <span className="meet-tags">
          <span className="meet-from">{r.from === 'step' && r.owner ? `Next step for ${r.owner}` : FROM_LABEL[r.from]}</span>
          {r.why.map(w => (
            <span key={w} className={`meet-why${w === 'sounds internal' || w === 'a to-do' || w === 'no news in it' ? ' off' : ''}`}>
              {w}
            </span>
          ))}
          {r.past && r.dateText && <span className="meet-why off">{r.dateText} has passed</span>}
        </span>
      </div>
      {r.had && (
        <p className="meet-had" data-testid="meet-had">
          Already on the calendar from these notes{r.had.day ? `, on ${longDay(r.had.day)}` : ', as an idea'}. {r.on ? 'Ticked, it goes on again.' : 'Tick it only to add it again.'}
        </p>
      )}
      <label className="cal-field">
        <span>Title</span>
        <input className="text" value={r.title} onChange={e => edit({ title: e.target.value })} data-testid="meet-name" />
      </label>
      <figure className="meet-quote">
        <figcaption>From the notes</figcaption>
        <blockquote data-testid="meet-said">{r.said}</blockquote>
        {r.owner && r.from !== 'step' && <span className="cal-faint">Taken on by {r.owner}</span>}
      </figure>
      <div className="meet-look">
        <span className="meet-look-label">The post</span>
        <b data-testid="meet-look">{lookName(r.look)}</b>
        <span className="cal-faint">
          Headline: its title.{r.look.sub ? ' Line under: from the notes.' : ''}
          {r.shelf ? ` From the ${SHELF_NAME[r.shelf]} designs.` : ''}
          {note ? ` ${note}` : ''}
        </span>
      </div>
      <div className="meet-fields">
        <div className="cal-field">
          <span>Day</span>
          <DayPick
            value={r.day}
            onChange={d => edit(d ? { day: d, past: false, ...(!r.day && !r.time ? { time: usualTime(setup, r.networks) } : {}) } : { day: null, time: null })}
            today={todayIn(zone)}
            weekStart={weekStart}
            count={d => Object.values(items).filter(i => i.day === d && !i.deleted).length}
            none={spreadDay ? `No day: spread to ${shortDay(spreadDay)}` : 'No day: an idea'}
            testid="meet-row-day"
          />
        </div>
        <div className="cal-field">
          <span>
            Time <span className="cal-faint">(optional)</span>
          </span>
          <TimePick value={r.time} onChange={t => edit({ time: t })} usual={usual} disabled={!r.day} placeholder={r.day ? 'Any time that day' : 'Pick a day first'} testid="meet-row-time" />
        </div>
      </div>
      {r.day && r.dateText && <p className="cal-faint meet-datetext">The notes said “{r.dateText}”.</p>}
      <div className="cal-field">
        <span>Goes to</span>
        <NetToggles value={r.networks} onChange={networks => edit({ networks })} />
      </div>
      <div className="meet-detail-actions">
        <button className={`btn soft meet-this${r.on ? ' on' : ''}`} aria-pressed={r.on} onClick={() => edit({ on: !r.on })} data-testid="meet-this">
          {r.on && <Check />}
          {r.on ? 'Ticked' : 'Tick it'}
        </button>
        <button className="btn soft" onClick={onEdit} data-testid="meet-edit">
          Edit, then add
        </button>
      </div>
      <p className="cal-help">{others ? `Edit, then add puts it and the ${others} other ticked on the calendar, then opens this one in the editor: change the words, the figure or the design there.` : 'Edit, then add puts it on the calendar, then opens it in the editor: change the words, the figure or the design there.'}</p>
    </aside>
  );
}
