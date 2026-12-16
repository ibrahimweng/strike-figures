import { type ReactElement, useEffect, useState } from 'react';
import { Account, SignInPage } from '../auth/SignIn';
import { TeamPage } from '../auth/TeamPage';
import { canUse, useSession } from '../auth/session';
import { renderScene } from '../engine/render';
import { KINDS, type Kind } from '../model/defaults';
import { useStore } from '../model/store';
import { useThread } from '../social/store';
import { PatternActions, PatternTool } from '../pattern/PatternTool';
import { ModeSwitch, ThreadActions, ThreadTool } from '../social/ThreadTool';
import { ProActions, ProTitle, ProTool } from '../pro/ProTool';
import { GITHUB, IconGitHub, SkillPage } from '../skill/SkillPage';
import { BackToGallery, Gallery } from '../gallery/Gallery';
import '../gallery/recent';
import { Canvas } from './Canvas';
import { ExportDialog, saveFigure } from './ExportDialog';
import { IconBox, IconChevron, IconCylinder, IconDownload, IconFin, IconHex, IconRedo, IconSlab, IconUndo, StrikeLockup } from './icons';
import { Inspector } from './Inspector';
import { LeftPanel } from './Panels';
import { fitCamera, VIEWS } from './view';
import { HowItWorks, PageTour } from './tours';
import { CalendarActions, CalendarPage } from '../plan/CalendarPage';
import { Bell } from '../plan/RemindUI';
import { resumePlanEdit } from '../plan/designs';
import { FigureToPost, FlowBar, useFlow } from '../plan/FlowBar';

const ADD: { kind: Kind; icon: () => ReactElement }[] = [
  { kind: 'box', icon: IconBox },
  { kind: 'slab', icon: IconSlab },
  { kind: 'fin', icon: IconFin },
  { kind: 'cylinder', icon: IconCylinder },
  { kind: 'hexagon', icon: IconHex },
  { kind: 'chevron', icon: IconChevron },
];

export function App() {
  const scene = useStore(s => s.scene());
  const previewing = useStore(s => !!s.preview);
  const advanced = useStore(s => s.advanced);
  const canUndo = useStore(s => !s.preview && (s.past[s.activeId]?.length ?? 0) > 0);
  const canRedo = useStore(s => !s.preview && (s.future[s.activeId]?.length ?? 0) > 0);
  const { add, undo, redo, setAdvanced, update } = useStore.getState();
  const [exporting, setExporting] = useState(false);
  const mode = useThread(s => s.mode);
  const threadMode = mode === 'thread';
  /* designing for a calendar post: a bar under the top bar on every page that changes it */
  const flow = useFlow();
  const withFlow = flow ? ' has-flow' : '';
  const session = useSession(s => s.session);
  const signedIn = canUse(session);
  /* a reload while working on a calendar post opens it again */
  useEffect(() => {
    if (signedIn) resumePlanEdit();
  }, [signedIn]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest('input, select, textarea, [contenteditable]')) return;
      if (exporting || useThread.getState().mode !== 'figures' || !canUse(useSession.getState().session)) return;
      const st = useStore.getState();
      const mod = e.metaKey || e.ctrlKey;
      const sel = st.selection.objectId;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) st.redo();
        else st.undo();
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        st.redo();
      } else if (mod && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        st.duplicate();
      } else if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        saveFigure(st.scene());
      } else if (mod && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        setExporting(true);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && sel) {
        e.preventDefault();
        st.remove();
      } else if (e.key === 'Escape') {
        st.select(null);
      } else if (e.key.startsWith('Arrow') && sel && st.advanced) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : e.altKey ? 0.1 : 1;
        const d: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
        const [dx, dz] = d[e.key]!;
        st.updateObject(sel, o => void (o.position = [o.position[0] + dx, o.position[1], o.position[2] + dz]), 'nudge');
      } else if ((e.key === 'PageUp' || e.key === 'PageDown') && sel && st.advanced) {
        e.preventDefault();
        const step = (e.shiftKey ? 10 : 1) * (e.key === 'PageUp' ? 1 : -1);
        st.updateObject(sel, o => void (o.position = [o.position[0], o.position[1] + step, o.position[2]]), 'nudge');
      } else if (e.key === '[' || e.key === ']') {
        st.update(s => void (s.camera.yaw = ((s.camera.yaw + (e.key === ']' ? 15 : -15) + 540) % 360) - 180), 'turn');
      } else if (!mod && e.key.toLowerCase() === 'f') {
        const sc = st.scene();
        const cam = fitCamera(sc, renderScene(sc));
        if (cam) st.update(s => void (s.camera = cam));
      } else if (!mod && e.key.toLowerCase() === 'p') {
        st.setPlaying(!st.playing);
      } else if (!mod) {
        const v = VIEWS.find(x => x.key === e.key);
        if (v)
          st.update(s => {
            s.camera.yaw = v.yaw;
            s.camera.pitch = v.pitch;
          });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [exporting]);

  /* Skill: the Strike design skill, where everyone lands */
  if (mode === 'skill')
    return (
      <div className="app app-page">
        <header className="top">
          <div className="brand">
            <StrikeLockup height={18} />
          </div>
          <ModeSwitch />
          <span className="spacer" />
          <HowItWorks page="skill" />
          <a className="top-link" href={GITHUB} target="_blank" rel="noreferrer" data-testid="github">
            <IconGitHub /> GitHub
          </a>
          <Bell />
          <Account />
        </header>
        <SkillPage />
        <PageTour page="skill" />
      </div>
    );

  /* Everything past the Skill page is for the team: sign in first (src/auth, server/auth.ts) */
  if (!canUse(session))
    return (
      <div className="app app-page">
        <header className="top">
          <div className="brand">
            <StrikeLockup height={18} />
          </div>
          <ModeSwitch />
          <span className="spacer" />
        </header>
        <SignInPage session={session} />
      </div>
    );

  /* Team: who can open the tool, managed by the owners (src/auth/TeamPage.tsx, server/team.ts) */
  if (mode === 'team')
    return (
      <div className="app app-page">
        <header className="top">
          <div className="brand">
            <StrikeLockup height={18} />
          </div>
          <ModeSwitch />
          <BackToGallery />
          <span className="spacer" />
          <Bell />
          <Account />
        </header>
        <TeamPage />
      </div>
    );

  /* Calendar: the team's posts for X and LinkedIn, by day (src/plan, server/plan.ts) */
  if (mode === 'calendar')
    return (
      <div className="app app-page app-cal">
        <header className="top">
          <div className="brand">
            <StrikeLockup height={18} />
          </div>
          <ModeSwitch />
          <span className="spacer" />
          <HowItWorks page="calendar" />
          <CalendarActions />
          <Bell />
          <Account />
        </header>
        <CalendarPage />
        <PageTour page="calendar" />
      </div>
    );

  /* Gallery: start from a design, or pick up what you were working on (src/gallery) */
  if (mode === 'gallery')
    return (
      <div className={`app app-page${withFlow}`}>
        <header className="top">
          <div className="brand">
            <StrikeLockup height={18} />
          </div>
          <ModeSwitch />
          <span className="spacer" />
          <HowItWorks page="gallery" />
          <Bell />
          <Account />
        </header>
        <FlowBar />
        <Gallery />
        <PageTour page="gallery" />
      </div>
    );

  /* Patterns: halftone dot patterns (src/pattern) */
  if (mode === 'patterns')
    return (
      <div className={`app${withFlow}`}>
        <header className="top">
          <div className="brand">
            <StrikeLockup height={18} />
          </div>
          <ModeSwitch />
          <BackToGallery />
          <span className="spacer" />
          <HowItWorks page="patterns" />
          <PatternActions />
        </header>
        <FlowBar />
        <PatternTool />
        <PageTour page="patterns" />
      </div>
    );

  /* Pro: a design as layers on a free canvas (src/pro) */
  if (mode === 'pro')
    return (
      <div className={`app app-pro${withFlow}`}>
        <header className="top">
          <div className="brand">
            <StrikeLockup height={18} />
          </div>
          <ModeSwitch />
          <BackToGallery />
          <ProTitle />
          <span className="pro-badge">Pro</span>
          <span className="spacer" />
          <HowItWorks page="pro" />
          <ProActions />
          <Bell />
          <Account />
        </header>
        <FlowBar />
        <ProTool />
        <PageTour page="pro" />
      </div>
    );

  /* Thread mode: the X thread maker (src/social) in place of the editor */
  if (threadMode)
    return (
      <div className={`app${withFlow}`}>
        <header className="top">
          <div className="brand">
            <StrikeLockup height={18} />
          </div>
          <ModeSwitch />
          {/* designing for a calendar post: the bar under this one has the ways back */}
          <BackToGallery />
          <span className="spacer" />
          <HowItWorks page="post" />
          <Bell />
          <ThreadActions />
        </header>
        <FlowBar />
        <ThreadTool />
      </div>
    );

  return (
    <div className={`app${withFlow}`}>
      <header className="top">
        <div className="brand">
          <StrikeLockup height={18} />
        </div>
        <ModeSwitch />
        <BackToGallery />
        <input
          key={scene.id}
          className="title-field"
          defaultValue={scene.name}
          aria-label="Figure name"
          onBlur={e => e.target.value.trim() && e.target.value !== scene.name && update(s => void (s.name = e.target.value.trim()))}
          onKeyDown={e => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        />
        {previewing && <span className="preview-pill">From the Library · your changes save to My figures</span>}
        <span className="spacer" />
        <HowItWorks page="figures" />
        {advanced && (
          <div className="tools" role="toolbar" aria-label="Add a shape">
            {ADD.map(({ kind, icon: Icon }) => (
              <button key={kind} className="btn small" onClick={() => add(kind)} title={`Add a ${KINDS[kind].label.toLowerCase()}`} data-testid={`add-${kind}`}>
                <Icon /> <span>{KINDS[kind].label}</span>
              </button>
            ))}
          </div>
        )}
        <button className="btn icon" onClick={undo} disabled={!canUndo} title="Undo (⌘Z)" aria-label="Undo">
          <IconUndo />
        </button>
        <button className="btn icon" onClick={redo} disabled={!canRedo} title="Redo (⇧⌘Z)" aria-label="Redo">
          <IconRedo />
        </button>
        <button className={`adv${advanced ? ' on' : ''}`} onClick={() => setAdvanced(!advanced)} role="switch" aria-checked={advanced} title="Show every setting">
          Advanced <span className={`switch${advanced ? ' on' : ''}`} />
        </button>
        {advanced && (
          <button className="btn soft" onClick={() => saveFigure(scene)} title="Save this figure as a file (⌘S)">
            Save file
          </button>
        )}
        {/* designing for a calendar post: the figure goes on the card, and that's the one green action */}
        <button className={`btn ${flow?.stage === 'design' ? 'soft' : 'primary'}`} onClick={() => setExporting(true)} data-testid="export" title="Download as SVG or PNG (⌘E)">
          <IconDownload /> Export
        </button>
        <FigureToPost />
      </header>
      <FlowBar />
      <LeftPanel />
      <Canvas />
      <Inspector />
      {exporting && <ExportDialog scene={scene} onClose={() => setExporting(false)} />}
      <PageTour page="figures" />
    </div>
  );
}
