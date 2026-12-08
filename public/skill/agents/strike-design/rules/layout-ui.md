# Layout and UI

## Layout
- **Grid:** posters, social cards, slides and illustrations sit on a 50 px grid. Margins are 50 px on cards and posters, 24 px on mobile web, 64 px on desktop web.
- **Spacing:** 4, 8, 12, 16, 24, 32, 48, 64, 96, 128.
- **Space:** leave room. Fewer elements aligned to the grid beat more elements. Group by spacing before adding lines or boxes.
- **Logo:** in a corner of the grid.
- **Breaking the grid:** designers may break poster grids when the layout still holds together. Product UI keeps to the grid.

## Surfaces
- **Apps and tools (dark by default):**
  - a lighter frame #2E2E2E behind everything;
  - modules (chart, order book, ticket, tables) are #0C0C0C panels with 2–4 px gaps and an 8–12 px radius, so the frame reads as thin lines;
  - inside a module, raised controls #161616, hover #202020;
  - no shadows on dark.
- **Websites:** page #090B0A; alternate sections and cards #0F1110 with a 1 px line (white at 10%).
- About 80% of the screen is the darkest background, the lighter one about 20%.
- **Light mode (when asked):** cards #FFFFFF with a 1 px line (ground at 8%), and at most a soft shadow (0 1px 2px at 6%).

## Components
| Component | Spec |
|---|---|
| Primary button | Green #10B981 fill, ground text, Geist Medium 14–16 px, 40 px tall (32 small), 8 px radius. One per view |
| Secondary button | #161616 fill, ink text, 1 px line |
| Ghost button | Text only, ink-2 → ink on hover |
| Input | #161616 field, 1 px line at 18%, 8 px radius, 40 px tall; label above in Label style; focus ring 2 px green |
| Card | #0F1110 on websites; a #0C0C0C module on the #2E2E2E frame in apps. 12 px radius, 24 px padding |
| Pill / tag | Full radius, 24 px tall, Label style |
| Table | Rows 40 px, hairline dividers, numbers right-aligned in tabular figures, header in Label style ink-3 |
| Toast | #202020, 8 px radius, one line, 4 s |
| Modal | #0C0C0C with a 1 px line at 18%, 12 px radius, max 480 px wide, ground at 70% behind |

## Interface patterns
Same thing, same look, same place, on every screen of a product.
- **Filter bar:** every list or gallery has one, under its title.
  - On the left, chips choose what shows: All first, then each part, each with its count. Picking one leaves that part only, with its one-line note.
  - On the right: what changes how it shows (a switch for size or platform), search when the list is long, and the page's one action.
  - A menu's sub-items are the same chips, by the same names, and open the page with that chip picked.
- **Parts of a page:** with everything shown, each part has a heading and a one-line note in ink-3; filtered to one part, only the note.
- **Choosing a value:** a switch for two to five settings in a row; chips when there are more (they wrap); a select for long lists.
- **Selected** looks the same in switches, chips, tabs and tiles: ink text on a raised #202020 fill with a 1 px line. Green never marks a selection.
- **Filter chips:** pills 32 px tall (28 px in a narrow panel), a 1 px line, the label then its count in ink-3.
- **Tiles** (a design, a pattern, a figure): the picture with a 1 px line and 6 px radius, its name under it, a note in ink-3. Pointed at, the line lightens and the tile lifts 3 px; picked, the line turns ink.
- **Panels** beside a canvas:
  - a title row first: what it edits, with a small note on the right;
  - then sections that fold, all with one header style;
  - a label above each field, help in ink-3 under it; sliders show their value in a box on the right.
- **Actions:** each view's one primary action is green, at the right of the top bar (Download, Export, Use on a post). Everything else is a secondary or ghost button; actions on the thing shown sit in a bar under it.
- **Help, the same on every page:**
  - a How it works button in the top bar, just left of the primary action, starts the page's tour;
  - the tour starts by itself on a page's first visit: three to six steps, each pointing at the part it explains, with Skip on every step;
  - every panel section has a ? beside its name that opens one short explanation of what the section is for and how to use it.
- **Moving a picture:** a drawing or chart on a card can be dragged and scaled from a corner; it snaps to the margins, the grid, the middle, the words and the edges, and a guide shows the line. Nothing is placed over a big number.

- **States:** default, hover (one step lighter), active, focus (green ring), disabled (40% opacity), loading (no layout shift), error (loss color plus a line saying what happened and what to do).
- **Icons:** 24 px grid, 2 px stroke, round ends and corners, outline style; ink-2 by default.
- **Trading data:**
  - profit #3FD4AB, loss #EE5E74, always with a sign or an arrow;
  - prices in tabular figures;
  - time zones always shown (20:00 ET).
- **Empty, loading and error states** are designed, not left blank.
- **Accessibility:**
  - contrast per strike-design/rules/color.md;
  - focus is always visible;
  - targets at least 32 px;
  - honor reduced motion.
