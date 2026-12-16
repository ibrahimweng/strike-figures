/* A library figure, small and flat, for the tool's own screens (pickers,
   cards, drop areas). Lines follow the text colour, so a chosen white card
   turns them dark; the green part stays green. */
import { useFigureIcon } from './figureIcon';

export function FigureIcon({ id, size = 48, className = '' }: { id: string; size?: number; className?: string }) {
  const f = useFigureIcon(id);
  /* 1 px on screen, whatever the figure's own scale */
  const w = f ? f.side / size : 1;
  return (
    <svg className={`fig-icon${f ? ' ready' : ''}${className ? ` ${className}` : ''}`} width={size} height={size} viewBox={f?.viewBox ?? '0 0 1 1'} fill="none" aria-hidden="true" data-figure={id}>
      {f?.paths.map((p, i) =>
        p.fill ? (
          <path key={i} d={p.d} className={`${p.tone} fill${p.soft ? ' soft' : ''}`} strokeWidth={w} strokeLinejoin="round" />
        ) : (
          <path key={i} d={p.d} className={`${p.tone} line`} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" pathLength={1} />
        ),
      )}
    </svg>
  );
}
