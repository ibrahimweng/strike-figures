/* Plan from a meeting: drop or paste Gemini's notes from Google Meet, and
   each point becomes a post idea, on the day the meeting named. People
   check the list (tick, rename, change the day, where it goes and the kind
   of design), then add the ticked ones to the calendar. The notes are read
   here, by rules (meeting.ts); nothing is sent anywhere, and the notes
   themselves aren't kept: each post keeps the line it came from. */
import { type DragEvent, useEffect, useMemo, useRef, useState } from 'react';
import { create } from 'zustand';
import type { PlanChanges } from './api';
import { addDays, type Day, longDay, shortDay, showTime, todayIn } from './dates';
import { type Block, looksLikeMeeting, type Meeting, type MeetingIdea, notesFor, type PostShelf, readMeeting, SHELF_NAME, spreadDays } from './meeting';
import { blocksFromClipboard, blocksFromFile, MEETING_ACCEPT, NotesError } from './meetingRead';
import { NetToggles } from './PlanBits';
import { usePlan } from './store';

interface Row extends MeetingIdea {
  on: boolean;
}

type Spread = 0 | 1 | 2 | 4;

interface MeetingState {
  stage: 'closed' | 'pick' | 'reading' | 'review';
  name: string;
  blocks: Block[];
  fileDay: Day | null;
  meeting: Meeting | null;
  rows: Row[];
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
  error: null,
  spread: 2,
  open: () => set({ stage: 'pick', error: null }),
  close: () => set({ stage: 'closed', blocks: [], meeting: null, rows: [], error: null }),
  take: (blocks, name, fileDay = null) => {
    const meeting = readMeeting(blocks, { today: today(), name, fileDay });
    set({ stage: 'review', name, blocks, fileDay, meeting, rows: meeting.ideas.map(i => ({ ...i, on: i.pick })), error: null });
  },
  takeFile: async file => {
    set({ stage: 'reading', error: null, name: file.name });
    try {
      const blocks = await blocksFromFile(file);
      if (get().stage !== 'reading') return;
      get().take(blocks, file.name, file.lastModified ? todayIn(usePlan.getState().zone, new Date(file.lastModified)) : null);
    } catch (e) {
      set({ stage: 'pick', error: e instanceof NotesError ? e.message : `${file.name} couldn't be read. Copy the notes in the Google Doc and paste them here instead.` });
    }
  },
  setDay: day => {
    const { blocks, name } = get();
    const meeting = readMeeting(blocks, { today: today(), name, fileDay: day });
    set({ meeting: { ...meeting, date: day, dateGuessed: true }, rows: meeting.ideas.map(i => ({ ...i, on: i.pick })) });
  },
  edit: (key, change) => set(s => ({ rows: s.rows.map(r => (r.key === key ? { ...r, ...change } : r)) })),
  select: how => set(s => ({ rows: s.rows.map(r => ({ ...r, on: how === 'all' ? true : how === 'none' ? false : r.pick })) })),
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

/** The days the ticked posts with no day of their own will get. */
function useSpreadDays(rows: Row[], meeting: Meeting | null, spread: Spread): Map<string, Day> {
  const items = usePlan(s => s.items);
  const zone = usePlan(s => s.zone);
  return useMemo(() => {
    const out = new Map<string, Day>();
    if (!meeting || !spread) return out;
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
  }, [rows, meeting, spread, items, zone]);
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
      <div className={`cal-modal meet-modal${stage === 'review' ? ' wide' : ''}`} role="dialog" aria-label="Plan from a meeting" data-testid="meet-dialog">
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

/* ---------- checking the list ---------- */

function Review() {
  const meeting = useMeeting(s => s.meeting)!;
  const rows = useMeeting(s => s.rows);
  const spread = useMeeting(s => s.spread);
  const st = useMeeting.getState();
  const spreadTo = useSpreadDays(rows, meeting, spread);
  const on = rows.filter(r => r.on);
  const dated = on.filter(r => r.day).length;
  const spreadCount = on.filter(r => !r.day && spreadTo.has(r.key)).length;

  const add = () => {
    const when = longDay(meeting.date);
    const list: PlanChanges[] = on.map(r => {
      const day = r.day ?? spreadTo.get(r.key) ?? null;
      return {
        title: r.title.trim() || 'Untitled',
        notes: notesFor(r, meeting, when),
        day,
        time: day ? r.time : null,
        networks: r.networks,
        ...(r.shelf ? { meta: { shelf: r.shelf } } : {}),
      };
    });
    const ids = usePlan.getState().add(list);
    const ideas = list.filter(c => !c.day).length;
    const parts = [dated && `${dated} on the ${dated === 1 ? 'day' : 'days'} the meeting named`, spreadCount && `${spreadCount} spread over the next ${spread === 1 ? 'week' : `${spread} weeks`}`, ideas && `${ideas} as ${ideas === 1 ? 'an idea' : 'ideas'}`].filter(Boolean);
    usePlan.getState().say(`Added ${ids.length} ${ids.length === 1 ? 'post' : 'posts'} from “${meeting.title}”${parts.length ? `: ${parts.join(', ')}` : ''}.`, 'info', {
      label: 'Undo',
      run: () => {
        for (const id of ids) usePlan.getState().remove(id);
        usePlan.getState().say(`Took the ${ids.length} ${ids.length === 1 ? 'post' : 'posts'} from “${meeting.title}” off the calendar.`);
      },
    });
    st.close();
  };

  return (
    <>
      <div className="meet-head">
        <h3 data-testid="meet-title">{meeting.title}</h3>
        <div className="meet-when">
          {meeting.dateGuessed ? (
            <label className="meet-day">
              Meeting day
              <input type="date" className="text" value={meeting.date} onChange={e => e.target.value && st.setDay(e.target.value)} data-testid="meet-day" />
              <span className="cal-faint">the notes didn’t say: dates like “Tuesday” are read from it</span>
            </label>
          ) : (
            <span className="cal-faint" data-testid="meet-date">
              Met {longDay(meeting.date)}
            </span>
          )}
        </div>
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
        <>
          <div className="meet-bar">
            <span data-testid="meet-count">
              {rows.length} found, {on.length} ticked
            </span>
            <span className="meet-select">
              Tick
              <button className="btn small soft" onClick={() => st.select('suggested')} data-testid="meet-suggested">
                Suggested
              </button>
              <button className="btn small soft" onClick={() => st.select('all')} data-testid="meet-all">
                All
              </button>
              <button className="btn small soft" onClick={() => st.select('none')} data-testid="meet-none">
                None
              </button>
            </span>
            <label className="meet-spread">
              Posts with no day
              <select className="text" value={spread} onChange={e => st.setSpread(Number(e.target.value) as Spread)} data-testid="meet-spread">
                <option value={1}>spread over the next week</option>
                <option value={2}>spread over the next 2 weeks</option>
                <option value={4}>spread over the next 4 weeks</option>
                <option value={0}>keep as ideas</option>
              </select>
            </label>
          </div>
          <div className="meet-list" data-testid="meet-list">
            {rows.map(r => (
              <IdeaRow key={r.key} row={r} spreadDay={spreadTo.get(r.key) ?? null} />
            ))}
          </div>
        </>
      )}
      <div className="cal-modal-actions">
        <button className="btn soft" onClick={st.open} data-testid="meet-back">
          Other notes
        </button>
        <span className="meet-gap" />
        <button className="btn soft" onClick={st.close}>
          Cancel
        </button>
        {meeting.kind === 'notes' && (
          <button className="btn primary" disabled={!on.length} onClick={add} data-testid="meet-add">
            Add {on.length || ''} to the calendar
          </button>
        )}
      </div>
    </>
  );
}

/** The line from the notes, without the topic it starts with when that is the title. */
function saidAfter(r: MeetingIdea): string {
  const lead = r.said.match(/^(.{2,80}?)[.:]\s+/);
  return lead && r.title.toLowerCase().startsWith(lead[1]!.toLowerCase()) ? r.said.slice(lead[0].length) : r.said;
}

function IdeaRow({ row: r, spreadDay }: { row: Row; spreadDay: Day | null }) {
  const edit = (c: Partial<Row>) => useMeeting.getState().edit(r.key, c);
  return (
    <div className={`meet-row${r.on ? ' on' : ''}`} data-testid="meet-row">
      <input type="checkbox" checked={r.on} onChange={e => edit({ on: e.target.checked })} aria-label={`Add “${r.title}”`} data-testid="meet-tick" />
      <div className="meet-what">
        <input className="text meet-name" value={r.title} onChange={e => edit({ title: e.target.value })} aria-label="Title" data-testid="meet-name" />
        <div className="meet-said" title={r.said}>
          {saidAfter(r)}
        </div>
        <div className="meet-tags">
          <span className="meet-from">{r.from === 'step' && r.owner ? `Next step for ${r.owner}` : FROM_LABEL[r.from]}</span>
          {r.why.map(w => (
            <span key={w} className={`meet-why${w === 'sounds internal' || w === 'a to-do' || w === 'no news in it' ? ' off' : ''}`}>
              {w}
            </span>
          ))}
          {r.past && r.dateText && <span className="meet-why off">{r.dateText} has passed</span>}
        </div>
      </div>
      <div className="meet-when-cell">
        <input type="date" className="text" value={r.day ?? ''} onChange={e => edit({ day: e.target.value || null, past: false })} aria-label="Day" data-testid="meet-row-day" />
        {r.day ? (
          <input type="time" className="text" value={r.time ?? ''} onChange={e => edit({ time: e.target.value || null })} aria-label="Time (optional)" data-testid="meet-row-time" />
        ) : (
          <span className="cal-faint meet-later" data-testid="meet-row-later">
            {r.on ? (spreadDay ? `${shortDay(spreadDay)}, spread` : 'an idea, no day') : ''}
          </span>
        )}
        {r.day && r.dateText && <span className="cal-faint meet-later">“{r.dateText}”{r.time ? `, ${showTime(r.time)}` : ''}</span>}
      </div>
      <NetToggles value={r.networks} onChange={networks => edit({ networks })} />
      <select className="text meet-shelf" value={r.shelf ?? ''} onChange={e => edit({ shelf: (e.target.value || null) as PostShelf | null })} aria-label="Kind of design" data-testid="meet-shelf">
        <option value="">Any design</option>
        {(Object.keys(SHELF_NAME) as PostShelf[]).map(s => (
          <option key={s} value={s}>
            {SHELF_NAME[s]}
          </option>
        ))}
      </select>
    </div>
  );
}
