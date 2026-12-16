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
- Dots are squares with soft corners (corner radius 30% of the side), or round where a person picks round; never ASCII characters. Every square dot is drawn with `src/engine/square.ts`, as heavy as the round dot it replaces. The pixel display face is Geist Pixel Square.
- Drawings are whole: never cut by a box or the card's edge, clear of the logo and the words. A drawing that only sets the scene is set back (about 60%) and carries no labels.
- One exception, by the brand owner's design: on a listing, the company's logo in gray dots runs off its panel and the card's edge. It is the company's logo, never the Strike mark (the Strike mark is never redrawn in dots).
- Dot patterns only behind words alone. No stray marks (dots, rings) on empty space.
- New pictures come from the library or follow `skill/source/rules/illustration-motion.md` and `data.md`. Don't invent another style.
- The brand owner's rule, until they say otherwise: the linear figures in Figures (the library in `src/library`, drawn by the engine) are the only illustrations, in posts and in the tool's own screens alike (cards to pick from, empty states, drop areas, windows). Never make other pictures for the interface: no dot-grid icons, dot pictures, pixel art, ASCII art or emoji-style icons. A small one is the same figure drawn simpler and flat (fewer lines, the same 1 px line style), not a new drawing.

## Type on posters
- Never underline text: no rules, bars or progress lines under labels or words.

## The interface: same thing, same look, same place
The tool follows the interface patterns in `skill/source/rules/layout-ui.md`; keep them when adding a page, panel or control.
- **Filters:** every gallery page uses `FilterBar` (src/gallery/Gallery.tsx): chips on the left (All first, each with its count), switches, search and the page's one action on the right. Each part is a `Part` (heading and one-line note with everything shown; the note alone when filtered). The menu's flyout items are the page's chips, by the same names, and pick that chip.
- **Choosing:** a switch (`.seg`, `.tp-seg-mini`, `.gl-sizes`) for two to five settings; chips (`.chip`) for more; filter chips (`.gl-chips`) for what a list shows, in the gallery and in editor side lists alike.
- **Selected looks the same everywhere:** ink text on a raised fill with a 1 px line (the shared block at the end of `src/ui/styles.css`). Green is only for the view's one main action, focus rings, switches that are on, and the design itself.
- **Panels:** a title row first (what it edits, a small note on the right), then `Section`s; labels above fields, help in gray under them.
- **Actions:** the one green action is at the right of the top bar in every editor (Download, Use on a post, Export); the rest are soft buttons, those for the thing shown in the bar under it.
- **Help:** every page has `HowItWorks` in its top bar (just left of the main action) and its own tour in `src/ui/tours.tsx` (the post editor's is in `social/Simple.tsx`): three to six steps, skippable, starting on the page's first visit. Every `Section` gets `help={HELP['editor:Name']}` from `src/ui/help.ts`: a test fails if one is missing.
- Before adding a new control, use one of these; if none fits, ask.

## Pictures people add
- Every picture goes through `addImage` (src/social/images.ts), however it comes (file picker, drop, paste, Pro, Patterns): never store a file as it was given. `addImage` opens iPhone HEIC photos (natively in Safari; elsewhere with libheif in a worker, loaded only then), reads iPhone P3 colours as P3, scales to 3200 px at most and draws the picture afresh, so no location, date or phone details survive. Photos are kept as JPEG; screenshots and see-through pictures as PNG.
- Drops and pastes go through `src/social/dropPaste.ts`; the bytes, not the name or type, say what a file is (`pictureFile.ts`).
- Clips (src/social/clips.ts) come through `addImage` with `clips: true`: a `PostImage` whose `id` is a JPEG still of the loop's first frame and whose `clip.file` (an id starting `clip-`) is the video, re-encoded with mediabunny (H.264 at 30 fps, 1080p at most, AAC sound, `tags: {}` and rotation baked in, so nothing about the phone or place survives). Everything that draws a still (PNG, thumbnails, Pro, the calendar) uses the still; only `clipsOf`/`cardFrames` and the editor's players read the clip. Change the trim, make a new still (`restill`).
- Clip files stay in the browser's IndexedDB and are never sent to the team store (`sharePictures` only sends stills). mediabunny and its AAC encoder load only when a clip is opened; keep them out of the main bundle.

## Pro (src/pro)
- A Pro design (`ProDoc`) is a list of layers, bottom to top, each in card pixels with its own turn and opacity. `docFromPost` (src/pro/fromPost.ts) makes one from a post with the same look: what has an editable form comes out as its own layer (words, chart, illustration, screenshot, panel, card, logo); the rest stays in a locked background picture. When a post's look changes in src/social, open the templates in Pro and compare them with the post (the downloads should match pixel for pixel).
- Dots in Pro are Strike dots only, round or square, and the user is asked which every time.
- Designs save in the browser (`strike-figures:pro`); their pictures live with the posts' pictures in IndexedDB.

## The content calendar (src/plan, server/plan.ts)
- One calendar for the team: `plan_items` (an entry, its design as the editor's `Thread` JSON, a preview image), `settings.zone` (the team's time zone; days are `YYYY-MM-DD` and times `HH:MM` in it) and `images` (the designs' pictures, so a teammate's browser can draw them). `/api/plan` and `/api/image` check `auth.member` and same-site on every write.
- Changes carry the entry's `version`; a stale one gets 409 with the current entry, and `src/plan/store.ts` puts the change on top of it and sends it again. Deletes are tombstones so open calendars hear of them (`?since=`).
- A calendar post's design is edited through `useThread.planEdit`: this browser's own posts wait in `planEdit.saved`, are what gets saved to localStorage, and come back on `closePlan`. Its cards finished in Pro work the same way: `usePro.holdPlan` swaps in the post's Pro designs (your own wait in `usePro.kept` and are the only ones saved to localStorage), `releasePlan` brings yours back, and the post's Pro designs are saved with its design (`design.pro`, one per card, by `from.postId`). Never let a calendar design reach the user's own lists, Recent or Pro list.
- Designing for a calendar post is one flow (src/plan/FlowBar.tsx) from picking its design until Use this design or ✕: the post editor, Patterns, Figures and Pro all work on that post, a bar under the top bar says which post it is, and the top bar's tabs become Post · Patterns · Figures · Pro. `onMove` in designs.ts decides what moving to a page does (keep going, pick again, back to the steps, or end); only ✕ (with one question) or the address bar leaves it. A reload comes back to the same post on the same page (sessionStorage), with what was on screen even if its last change hadn't been saved yet (`keepDraft` on pagehide). The Team page is hidden meanwhile. A pattern goes behind words alone, so a figure takes a pattern's place and a pattern takes a picture's: the page says so next to Use on the post, and the bar then offers to bring the other back (`SwapHint`, `SwapNote`). Don't add a way off these pages that skips the bar.
- `src/plan/designs.ts` saves the open design (pictures first, via `sharePictures`) and a new preview each time; the server drops the preview it replaces.
- Stage marks are shapes in the interface grays; red only for a day that passed unposted. The calendar's green action is **New post** in the top bar.
- What doesn't change from post to post is asked once: `settings.setup` (`TeamSetup`: handles, kinds, networks, usual times, weekStart), cleaned by `cleanSetup` in server/plan.ts and set in `src/plan/Setup.tsx` (first open, then **Settings**). A post never asks again for what the setup already answers; the Where step is skipped (shown done) when a setup exists, and new posts take its networks and usual time.
- The post panel is steps (`STEPS` in CalendarPage.tsx: kind, about, when, where, design, text, out). One step open at a time; later steps faint; a finished step folds to its summary. A step only counts as done when **Next** confirms it; choosing something never moves on by itself. The caption is never filled in for the user: `meta.caption` (per network, `none` or `text`) and `meta.textOk` record their choice. A post's kind is `meta.kind` (src/plan/setup.ts `POST_KINDS`); `text` means words only (`wordsOnly`), which skips Design and counts as designed once it has text. Send the whole `meta` on every change (the server replaces it).
- Days and times are picked with `DayPick` and `TimePick` (src/plan/Pickers.tsx), never the browser's own date or time inputs. Fields keep the skill's input spec (`.text`: dark field, 1px line, green focus ring).
- `celebrate()` (src/plan/celebrate.ts) is the one celebration: round green dots that gather (GATHER, 400ms) and release (RELEASE, 320ms), no bounce, skipped for reduced motion. `flyTo()` is its traveling form (from the step panel to the post's day). Only when a post first becomes complete (day, design, text) and when it's marked Posted, plus once when the setup is saved. Always with a line in the note saying what happened.
- `metaOf` in src/plan/designs.ts keeps the rest of `meta` (caption, textOk, owner, remind) when it saves a design; anything that rewrites `meta` must spread the old one.
- Reminders: the rules are pure and shared by the server and the tool (server/remindRules.ts: who posts it is `meta.owner ?? createdBy`; times are `meta.remind ?? the person's prefs ?? [120, 30]`; a post with no time counts as 9:00). Each person's choices are `member_prefs` (`/api/prefs`); `src/plan/remind.ts` runs a 20-second clock while the tool is open (toast, sound made with WebAudio, a Notification only when the tab is hidden). With the tool closed, cron-job.org calls `/api/remind` every 5 minutes with `Bearer CRON_SECRET` (Vercel's free plan has no 5-minute timers); `runReminders` claims each reminder once per channel in `reminders_sent`, then emails through Resend's REST API and pushes with web-push (VAPID keys made once, kept in `settings.vapid`; public/sw.js shows them). Only people still on the team are reminded. The wording is `reminderTitle`, the same everywhere.
- Plan from a meeting: no AI in the tool, ever (no model API calls); Gemini's notes are read by rules. `src/plan/meeting.ts` is pure and tested (sections by heading, dates relative to the meeting's own date, network, design shelf, what gets ticked); `src/plan/meetingRead.ts` turns files and the clipboard into blocks in the browser (fflate for .docx, pdfjs-dist loaded only when a PDF comes in) and sends nothing anywhere. The notes aren't stored; each post keeps its line in `notes`, and its suggested shelf in `meta.shelf`, which `pickDesignFor` opens the gallery on.

## Sign-in and the team's data
- The Skill page is the only public part. Everything else is behind sign-in (`src/auth`, `server/auth.ts`). Only the owners (`ALLOWED_EMAILS`, in Vercel) and the people on the Team page (`server/team.ts`, the `team` table) get in, checked on every request.
- Owners can't be removed from the Team page; only owners can see or change it; every change is logged. Never put owners' or members' emails in the repo (it is public).
- Every server route that reads or writes the team's data calls `auth.member(req)` first and returns its answer when that is a Response. Team content never goes in the static files, the bundle or a public URL.
- Secrets (the WorkOS API key, the cookie password, database and storage tokens) live in Vercel only. Never in the repo, never in a `VITE_` variable (those reach the browser), never asked for in chat.

## Checking work
- After every change to how posts look, render the templates at 4:5, 1:1 and 16:9 and look at them: contrast (the headline first), balance, nothing cut, nothing overlapping, no noise.
- After every change to the interface, screenshot each gallery page and each editor and compare them: the same filter bar, the same selected look, the same panel title row, the one green action in the same place.
- Run `npx tsc --noEmit`, `npx vitest run`, `npx vite build`, and for skill changes `npm run skill:build` and `npm --prefix skill test`.
