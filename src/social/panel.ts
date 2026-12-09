import { create } from 'zustand';

/** Which part of the post panel is open. One at a time: clicking a part on the card opens its section, clicking the empty card closes it. */
export type PanelPart = 'words' | 'picture' | 'size' | 'extras' | 'xtext' | 'all';

interface PanelState {
  open: PanelPart | null;
  show: (p: PanelPart) => void;
  toggle: (p: PanelPart) => void;
  close: () => void;
}

export const usePanel = create<PanelState>(set => ({
  open: null,
  show: p => set({ open: p }),
  toggle: p => set(s => ({ open: s.open === p ? null : p })),
  close: () => set({ open: null }),
}));

/** A section's props for the panel: open when it is the chosen one, and the header switches it. */
export const sectionOf = (open: PanelPart | null, p: PanelPart) => ({ open: open === p, onToggle: () => usePanel.getState().toggle(p) });

/** A short line for a closed section: the first words, cut to fit. */
export const brief = (s: string, n = 34): string => {
  const t = s.replace(/\*/g, '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t;
};
