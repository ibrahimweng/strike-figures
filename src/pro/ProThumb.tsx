/* A Pro design, small: for the gallery's Recent shelf. */
import { useEffect, useRef } from 'react';
import { drawDoc, onLoaded } from './draw';
import type { ProDoc } from './model';

export function ProThumb({ doc, width }: { doc: ProDoc; width: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const height = Math.round((width * doc.h) / doc.w);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const k = (width / doc.w) * dpr;
    c.width = Math.round(width * dpr);
    c.height = Math.round(height * dpr);
    const draw = () => {
      const ctx = c.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(k, 0, 0, k, 0, 0);
      drawDoc(ctx, doc, k);
    };
    draw();
    return onLoaded(draw);
  }, [doc, width, height]);
  return <canvas ref={ref} style={{ width, height, display: 'block' }} aria-hidden="true" />;
}
