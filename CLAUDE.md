# Working on Strike Figures

Standing rules for anyone (person or AI) changing this repo. They come from the brand owner and are not optional.

## The logo
- Always use the logo files in `skill/assets/logo/`, as they are. Never draw, retype or approximate the Strike mark or the lockup, not even inside an illustration, a diagram or an icon tile.
- Pick the file for the ground (see `skill/source/rules/logo.md`): 3D green on black, 3D black on light, flat white on the green gradient and on photos. Keep its clear space (0.37 × the mark's height): no line or text touches it.
- If no file fits, ask. Never guess what the logo looks like.
- Never leave a small label or short sentence directly under the logo (no counters, eyebrows or captions there): the headline or open space comes next.

## The illustration style
- Every illustration, chart and diagram is Strike line art: 1 px lines in the three grays (subject #D0D6E0, support #62666D, background #3E3E44 on dark), faces in the ground color, small nodes, dashed lines only for "not real yet".
- One green focus: the mark that matters, drawn in green lines with green dots on its face. No solid color fills, no gradients, no colored blocks.
- Drawings are whole: never cut by a box or the card's edge, clear of the logo and the words. A drawing that only sets the scene is set back (about 60%) and carries no labels.
- Dot patterns only behind words alone. No stray marks (dots, rings) on empty space.
- New pictures come from the library or follow `skill/source/rules/illustration-motion.md` and `data.md`. Don't invent another style.

## Type on posters
- Never underline text: no rules, bars or progress lines under labels or words.

## Checking work
- After every change to how posts look, render the templates at 4:5, 1:1 and 16:9 and look at them: contrast (the headline first), balance, nothing cut, nothing overlapping, no noise.
- Run `npx tsc --noEmit`, `npx vitest run`, `npx vite build`, and for skill changes `npm run skill:build` and `npm --prefix skill test`.
