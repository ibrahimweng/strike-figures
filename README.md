# Strike Figures

Figures is Strike's design tool. It has four parts: the Strike design skill for AI tools, an illustration maker, a post and thread maker, and a dot pattern maker.

The illustration maker makes Strike's illustrations: line-art figures, flat or in 3D, that move. The post maker lays out posts for X and Instagram from the brand book's rules and posters. The pattern maker makes halftone dot patterns for posts and posters that look empty.

Every figure is a real 3D scene. You can:
- turn it to any angle, or look straight down for the flat version;
- paint dotted fills and halftones on its faces;
- play its animation;
- export it as SVG, PNG, MP4, GIF, animated SVG or Lottie.

It comes with a library of 67 illustrations, all drawn by the same house rules:
- 17 data visualisations;
- 17 options-trading scenes;
- 16 tech scenes;
- 16 brand: 15 from Strike's brand book and the motion system's circles.

## Skill: the Strike design skill

The tool opens on **Skill**. It's the Strike brand packaged for AI tools: give any AI the link on that page and everything it makes follows the brand.
- **Copy link:** a file any AI that can read a web page can follow.
- **Install it:** steps and files for Claude, ChatGPT, Cursor, Codex and other AGENTS.md tools, Copilot, Gemini, Perplexity and Figma.
- **Downloads:** CSS variables, the Tailwind presets and the design tokens.
- **Logo, color and type:** at a glance, with each logo file ready to download.

The skill's source lives in `skill/` (see `skill/README.md`):
- the rules: `skill/source/`;
- the logos, fonts and posters: `skill/assets/`;
- the build: `skill/scripts/build.mjs`;
- a brand checker: `skill/scripts/check.mjs`;
- a sub-brand lockup generator: `skill/scripts/lockup.mjs`.

`npm run skill:build` writes the files the page serves into `public/skill/`. Commit them, and Vercel serves them at `/skill/` on your domain.

| Command | What it does |
| --- | --- |
| `npm run skill:build` | Rebuild the skill's files into `public/skill/` after changing anything in `skill/source` or `skill/assets` |
| `npm run skill:check -- <files>` | Check pages, CSS or SVGs against the brand |
| `npm run skill:lockup -- --name "Markets" --layout horizontal --version 3d-green` | Build a sub-brand lockup (only when one is asked for) |
| `npm run skill:test` | Run the skill's tests |

The top bar has two tabs, **Skill** and **Gallery**; the editors open from the gallery, and **Back** returns to it. Links: `#gallery`, `#figures`, `#thread` and `#patterns` open those parts directly.

## Using it (no setup knowledge needed)

1. **Pick** an illustration from the Library on the left. You can filter by Data, Options, Tech or Brand, or search.
2. **Turn it**: drag the ball under "Turn the view", or drag the picture itself. "Standard" brings back the usual angle.
3. **Change it**: click a shape to set how bright its lines are, and its dots (Off, Even, Fade, Wave or Glow; Emerald, Mint or Gray; spacing, size and strength). Click empty space to choose the colors, or to edit the labels.
4. **Animate**: under Animate, press Play.
   - Loop is the illustration's own motion.
   - Turn, Build and Drift work on any figure.
   - Length sets how many seconds one loop takes.
5. **Ground**: Black, White or Green. The figure is redrawn for the ground you choose.
6. **Export**:
   - pictures: SVG (sharp at any size, opens in Figma) or PNG;
   - animations: MP4, GIF, animated SVG or Lottie.

Looking at a library illustration doesn't save anything. The first change you make saves a copy under **My figures**, and your changes keep saving as you go.

The **Advanced** switch in the top bar shows every setting:
- adding shapes;
- dragging shapes to move them;
- exact positions and rotations;
- per-face fills, decals and label placement.

## The gallery

Click **Gallery** in the top bar: one page to start from or pick up from. The menu at the left shows only the collections' names; point at one and its parts open beside it:
- **Recent** (first): everything you've worked on, newest first: posts, your thread, your figures and your pattern. Click one to open it.
- **Posts:** pick the size at the top (16:9, 1:1, 4:5, X article or LinkedIn article), then the designs by what they show: **Data**, **Images**, **Words only** and **Listings** (a new market: first the coin with its logo or ticker on its face, then the four panels). At each size every design on a shelf looks different: where two would be arranged alike (the same logo place, the same headline place and alignment, the same kind of picture in the same place, such as a wheel and a network), only one shows; change the chart or the drawing in the editor.
- **Every page filters the same way:** chips at the top choose what shows (All, then each part, with counts); the size or platform switch, search and the page's one button sit on the right. The left menu's flyouts list the same parts and open the page with that chip picked.
- **Threads and profiles:** a filter at the top shows **All**, or one part at a time, each with its count; the **Headers for X / LinkedIn** switch sits beside it. **Threads** are listed one to a row, what each is for beside its posts (a few posts that tell one story); **Profile headers** (X 1500 × 500 or LinkedIn 1584 × 396: the title only, kept clear of your profile picture) and **Profile pictures** (the Strike mark on black, green or white). Headers keep quiet: charts on them are drawn as shapes, with no labels or numbers too small to read.
- **Patterns** (the looks), **Pattern maker** (opens the tool) and **Figures**: filter at the top by All, Data, Options, Tech, Brand or My figures, or search by name.

Click a collection's name to see all of it, or one of its parts to see just that. Point at a design to see it move; click it to open it in its editor. Designs that need your pictures show finished samples from the brand kit in the gallery (a Strike terminal screenshot, two photos); they open with empty frames for your own. The **Card** takes two: a screenshot at the top and a photo underneath (**Add a photo underneath**, under Picture).

## Making posts and threads

Posts open from the gallery. A single post fills the screen: the card, and the panel on the right; **Back** returns to the gallery. A thread also shows its posts down the left, in order.

1. **A new post:** pick a design in the gallery, then change the words. In a thread, **Add a post** opens the gallery to pick the next one. (A first visit starts in the gallery, then a four-step tour points at the controls.)
2. **Change it on the card:** click the headline to change the words; click **+ Add a line under the headline** to add the smaller line; click **Change the picture** to pick another one. Each jumps to its field in the panel on the right.
3. **The panel on the right** holds every setting once, the most used at the top: the words; the picture (drawing, dots, data, screenshot, photo, or words alone) and its settings; size and layout; then **Extras** (label above, details, motion, logo, risk line). Its sections start closed, each with a short summary ("Data · Wheel, 6 rows"); clicking the picture on the card opens Picture, clicking the headline opens Words, and clicking empty card closes them.
4. **Coins for new tokens:** pick the coin drawing, then type the ticker under **Icon on the coin**. If the logo shelf has it (about 90 tokens and stocks: ETH, BTC, SOL, NVDA, TSLA…), its logo goes on the coin; typing part of a name shows the matches as tiles, and the letters tile keeps the ticker in letters. For one the shelf hasn't got, **Upload SVG**: the tool takes away a square or circle the logo sat on, turns parts in that background's color into holes, and keeps the logo for that ticker on your computer. Click any part of the logo in the preview to hide it, or a faded one to bring it back; **Reset** undoes that. To give everyone a logo, add its SVG to `src/coins/logos/` (named by ticker, see `src/coins/README.md`); **Download for the shared shelf** saves the fixed one ready to add.
   **Moving a drawing:** drag the drawing on the card to move it, and pull a corner to scale it. It snaps to the margins, the 50 px grid, the middle of the card, the words (the text column's edges, the headline's top, the last baselines) and the edges, including a stop where a quarter of it runs off the right or bottom; a green guide shows what it lined up with. Under **Place on the card** in the Picture section: nine spots inside the margins, a Size slider (30–300% of the layout's), and **Put it back** (or double-click the drawing). Each size keeps its own place. It may go anywhere: a tip says when it covers the words or the logo or is cut at the top or left, and the words always stay on top of it.
   **Listings for new markets:** four panels split by a gray cross. The wider column holds the headline (in its taller panel) and the company's logo in gray dots, large and running off the edge; the narrower column holds the trading screen (top) and Strike's mark with STRIKE under it (bottom). Under **Logo and screen**: type the ticker for the logo from the shelf (or **Upload SVG**; with no logo the ticker's letters show), **Add the trading screen** (a screenshot of the ticker on Strike: it fills its panel from the side by the cross; drag it on the card to show the part that matters), **The words** (the corner they start in), and **Split into panels** (off: the lockup top left, the words under it, the logo in dots off the bottom right). Drag the cross on the card to move both bars, or a bar alone: it snaps to where the layout put it, the middle, the thirds and the quarters, and the panels change places as it passes the middle (at the middle, the words keep their corner). Each size keeps its own place; double-click the cross or **Put the cross back** to return it. Dropping an SVG on a listing makes it the logo; any other picture is the trading screen.
   **Charts move too:** the charts on the Data posters (wheel, network, burst, layers, week, flow, table) move and scale the same way. Two stay put: the rays drawn round the logo, and anything behind a big number, which shows only quiet bars, a line or an area as hairlines.
   **Coins start large:** each coin design draws its coin at a designed size and place per size (src/social/place.ts, `DESIGNED_PLACES`); *Coin, headline on top* uses the brand owner's own placements and comes first. Put it back returns to the design's place.
   **Help:** How it works, in the top bar of every page, starts that page's short tour (it also starts on a first visit, and can be skipped at every step); the ? beside each panel section says what the section is for.
5. **Data:** charts and diagrams (wheel, bars, line, rings, network, burst, layers, table, flow, week) redraw from rows you type or paste.
6. **Tips** sit in a badge on the card: what could read better or breaks a brand rule. Apply them, dismiss them, or turn them off.
7. **Download** gives a PNG, or an MP4 when the post moves; **More** has the other formats. **Try another look** sits beside it.

Posts follow a poster system, always on black: the logo top left, the picture in the middle, the headline at the foot, sized by how many words it has. Screenshots fill the card edge to edge. Drawings, charts and diagrams are Strike line art (outlines, one green focus in lines and dots, no solid fills), always whole; a drawing that only sets the scene is set back. Diagrams that show Strike use the logo file itself. Small mono details sit top right when the words stand alone, and at the foot otherwise (off by default). Dot patterns go only behind words alone. The brand book's layouts (big number, tagline, split, card, cover) are in the Layout menu. Everything saves as you go, in your browser. Standing rules for changing the tool are in `CLAUDE.md`.

## Adding photos and screenshots

Any way works: **choose a file**, **drop it** on the card, or **paste it** (⌘V). That includes iPhone photos (HEIC) sent by AirDrop, copied on the iPhone and pasted on the Mac, dragged out of Photos, or saved from WhatsApp, Drive or Slack. JPG, PNG, WebP, AVIF and GIF work too. Opening a HEIC takes a second or two outside Safari.

Every picture is saved fresh: where and when a photo was taken, and on which phone, never stay in it. Pictures are kept up to 3200 px on their long side, sharp on any post even zoomed in.

If dragging from the Photos app does nothing, copy the photo (⌘C) and paste it on the card (⌘V) instead.

## Clips (MP4, MOV, moving GIFs)

A post's photo or screenshot, a listing's screen, or the picture under a campaign card can be a clip: add an MP4, a MOV from an iPhone, or a moving GIF the same ways as a photo. The card loops it.

- **Up to a minute.** A longer clip opens a window to choose the minute you want. Under **Picture**, drag the ends of the strip to loop a shorter part.
- **Sound.** MP4 downloads carry the clip's sound; switch **Sound in the video** off for a silent one. GIFs never have sound. X and LinkedIn play videos muted until someone taps.
- **Saved fresh.** Clips are kept at 1080p at most and 30 frames a second, upright, with no location, date or phone details.
- **iPhone HEVC clips** open in Safari. In Chrome, export them from QuickTime Player (File → Export As → 1080p) first; the tool says so when it happens.
- **Kept in the browser that added them.** On the calendar, teammates see the clip's first frame; the video downloads from the browser where it was added.
- **Pro** shows a clip as its first frame for now.

## The content calendar

**Calendar** (in the top bar) is the team's plan for X and LinkedIn: one calendar for everyone on the Team page, saved on the server behind sign-in.

- **Set up once for the team.** The first time anyone opens the calendar, four short steps ask what doesn't change from post to post: the X handle and LinkedIn page, the kinds of post you make (single post, thread, new listing, options analytics, product update, meme, article, text-only tweet, or your own), where new posts go and the usual time on each, and the time zone and first day of the week. **Later** skips it for now; **Settings** (above the calendar) changes it any time.

- **Ideas** (left) are posts with no day yet. Type one and press Enter, or **Paste many at once**: one idea per line, a day at the start of a line (`17 Dec: Launch post`), or rows copied from a sheet with Date, Time, Network (X, LinkedIn or Both), Title and Text columns.
- **Month, Week, List.** Click a day to start a post on it. Drag posts between days, or back to Ideas. Hold the pointer over a day to see everything on it. Week shows each post's design; List shows everything coming up, and anything whose day passed before it was posted.
- **Where each post is**, by its mark: idea (dashed), planned with no design yet (ring), designed (half), ready to post (full), posted (tick), day passed and not posted (red).
- **A post, step by step.** **New post**, or a click on a day, opens the steps on the right, one at a time. Each step waits for **Next**, so nothing is taken as done until you say so:
  1. **What kind of post**: large cards for the team's kinds (single post, thread, new listing, options analytics, and so on). The chosen card fills white with a check.
  2. **What it's about**: a few words the team sees on the calendar, and notes for the team.
  3. **When**: the day from a month drop-down (each day shows a dot for every post already on it; Today, Tomorrow and Next Monday are one click), and the time on two scroll wheels, like setting a clock, with the team's usual times one click away. Times are in the team's time zone, shown above the calendar. Here too: **Who posts it** (anyone on the team; you, unless you change it) and when they're reminded.
  4. **Where it goes**: two large cards, X and LinkedIn, with the accounts. Skipped when the team setup already says, and shown done.
  5. **Design**: **Make the design**, or skip for now. A text-only tweet skips it.
  6. **Text that goes with it**: for X and for LinkedIn, **Image only** or **With a caption**. The caption box starts empty (the words on the card are not copied in), with an emoji button and the character count.
  7. **Get it out**: **See how it looks live** any time, copy the text, copy or download the image (a video if it moves), open X or LinkedIn with the text filled in, then mark it **Posted** and add its link.

  The steps still to come show faint; a finished one folds to one line you can click to change, and the next opens with a short green line drawn down to it. An existing post opens on its first step not done yet. When a post has its day, design and text, a window shows **how it looks live**: the post as it sits in an X feed, and a LinkedIn one when it goes there too, with its caption, its picture (or the whole thread) and example numbers. It warns when the caption is over X’s 280 characters or a feed crops the picture. Beside the post: its day and time (change them right there), the buttons to post it on X or LinkedIn, and **Mark as posted**. A finished post reads Ready to post. **Looks good** (or ✕, Escape or a click outside) flies the post back onto its day: it shrinks along a curve into its place, the day presses in, the days around it are pushed out a little and settle, and green dots burst there, with a line saying when it goes out. **Edit** glides the window into the steps on the right, where you click the step to change. Clicking a finished post later, on the calendar (month, week or list), in the bell, or from a reminder, opens the same window; a post still being made opens on its steps. Marking it Posted in Get it out sends green dots from the steps to its day. A new post left empty is removed when you leave it.
- **The design:** **Make the design** opens the gallery; pick any design, a ready-made thread, or one of your own posts (under Recent). It opens in the post editor and saves to the calendar as you go, pictures included, so anyone on the team can open it and carry on. Your own posts in this browser are kept apart and never change.
- **You stay on the post until you're done.** While you design, a bar under the top bar says which calendar post it is and its day, on every page, and the top bar's tabs become **Post · Patterns · Figures · Pro**, all working on that post:
  - **Patterns**: a dot pattern behind the card; **Use on the post** puts it there and brings you back.
  - **Figures**: the card's figure, to change; **Use on the post** puts it on the card (a library figure you change goes as your own, with a copy for the team).
  - **Pro**: the card as layers to move, rotate, stack and add to (pictures, figures, words, shapes). The Pro design is saved with the post for the whole team, the calendar shows and downloads Pro's picture, and anyone can open it in Pro again. Your own Pro designs are kept apart.
  - **Back to the post** returns to the editor; **Use this design** takes you to the post's steps with the design done; **Choose another** (in the editor) goes back to the gallery.
  - **✕** stops, after one question; the work so far stays on the post. A reload brings you back to the same post, on the same page.
- **From the gallery or the editor:** **Add to calendar** (under the card) puts the design you're making on the calendar as a new post and opens its steps on the right, with the design already done; carry on from When.
- Two people changing the same post: the later change goes on top, and an open calendar picks up others' changes within 15 seconds.

### Reminders and the bell

Every design is made to go out on a day, so the tool reminds whoever posts it.

- **The first time** you open the calendar, a short window asks how you want to be reminded: **when** (2 h and 30 min before, unless you pick other times, or add your own), **how** (in the bell always; a pop-up and a sound while the tool is open in any tab; email; this computer or phone even with the tool closed) and **the sound** (Chime, Drops, Bell, or none; click one to hear it). **Later** skips it; the bell's **Change** opens it again. These are yours only.
- **A post's own times.** In a post's When step, **Change** gives that post its own reminder times (say, 1 day before for a launch). **Use my usual times** goes back.
- **The bell** (top bar) lists what's coming up, with what's still to do on each ("Needs the design and its text", "Ready to post"): late posts first (time passed, not posted), then today, tomorrow, this week and next week. **Yours** or **Everyone's**. The number on it counts posts that are late (red) and yours due today. Click a row to open the post.
- **While the tool is open**, a reminder drops in under the top bar with **Open the post**, plays your sound, and shows as a computer notification if you're in another tab. It goes by itself after 20 seconds (it stays while the pointer is on it); opening the bell puts it away.
- **With the tool closed**, reminders come by email and as a notification on the computer or phone (turn on **This computer or phone** in the window, then **Send a test here**). On an iPhone, first add the tool to the Home Screen (Share, then Add to Home Screen), open it from there, and turn it on.
- Someone taken off the Team page isn't reminded any more. A reminder is sent once, even if the timer runs twice.

**Setting up email and closed-tool reminders (owners, once).** The bell, the pop-up and the sound need nothing. Email and closed-tool notifications need a timer that runs every 5 minutes, and email needs Resend:

1. **The secret for the timer.** In a terminal, run `openssl rand -hex 32` and copy what it prints. In Vercel (Project, Settings, Environment Variables), add `CRON_SECRET` with that value, for Production.
2. **The timer.** Vercel's free plan runs its own timers only once a day, so use [cron-job.org](https://cron-job.org) (free). Make an account, then **Create cronjob**:
   - URL: `https://<your domain>/api/remind`
   - Schedule: every 5 minutes
   - Advanced, Headers: key `Authorization`, value `Bearer ` followed by the same secret (one space after Bearer)
   - Save, then **Test run**: it should answer `{"ok":true,…}`. `401` means the secret doesn't match; `503` means Vercel doesn't have `CRON_SECRET` yet (redeploy after adding it).
3. **Email.** Make a [Resend](https://resend.com) account (free for 3,000 emails a month). Under **Domains**, add `strikelabs.app` and add the DNS records it shows where the domain is managed; wait for **Verified**. Under **API Keys**, make a key with **Sending access**. In Vercel, add `RESEND_API_KEY` (the key, secret) and `REMIND_FROM` (who the emails are from, like `Strike <reminders@strikelabs.app>`).
4. **Redeploy** (Deployments, the latest one, **Redeploy**). Open `/api/health`: under `reminders`, `email` and `timer` say `on`, and `lastRun` shows the time of the timer's last call.
5. In the tool, the bell's **Change**, then **How**: turn on **Email**, then **Send me a test email**.

### Plan from a meeting

After a Google Meet, Gemini writes notes in a Google Doc. Those notes can become the calendar's plan, with no AI in the tool: the notes are read in the browser, by their headings, and never sent anywhere.

1. Get the notes in, one of three ways: drop the file anywhere on the calendar (in the Google Doc, **File → Download → Microsoft Word (.docx)**, or PDF), or click **From a meeting**, or copy the whole doc (⌘A, ⌘C) and paste it on the calendar (⌘V).
2. A window opens with one post idea per point under **Details**, per decision, and per **Suggested next step**, each drawn as the post it could be: the idea's title as the headline, the line from the notes under it, and a look picked from the words (a ticker the notes name on the coin, numbers on a chart or set large, an event or a partner with the library figure that suits it). Each idea has the day the meeting named ("on Thursday", "December 21", "next Tuesday", read from the meeting's own date), a time if one was said, and X and/or LinkedIn.
3. Ticked: news with a date, a launch, a listing, a partner, an event or numbers. Not ticked: points that sound internal (hiring, budget, the database), next steps (they're usually to-dos), and ideas these notes already put on the calendar (reading the same notes twice doesn't add them twice). Click a post to see it on the right: what the notes said, its title, day, time and networks. Tick or untick on the post's corner.
4. Ticked posts with no day are spread over the next 1, 2 or 4 weeks, one per weekday on the emptiest days, or stay as ideas.
5. **Add to the calendar** puts the ticked ones on as ideas, each with its look: in its **Design** step, **Start from this look** opens it in the editor (or **Pick another** opens the gallery). **Edit, then add** on the right puts them on and goes straight to the editor with the one you're looking at. Each post keeps the line it came from in its notes. **Undo** takes them all off again.

Use the notes, not the transcript: a transcript is people talking, with no headings to go by, and the tool says so. Old Word files (.doc), Pages and pictures aren't read; save as .docx or PDF, or copy and paste.

## Pro: a design as layers

For designers who want every detail: under the card in the post editor, **Open in Pro** turns the design into layers on a free canvas, with the same look (the logo, each block of words, the chart with its numbers, the illustration, the screenshot, the panel; the rest stays as a locked background). The quick version stays as it was: **Back to the quick editor** returns to it, and the post's button then reads **Carry on in Pro**. Pro designs show in the gallery under **Recent → Pro**.

- **Layers** on the left, top first: drag a row to put it in front or behind, double-click to rename, the eye hides it, the lock keeps it still and lets clicks go through it.
- **On the card:** click to choose, shift-click or drag across empty space for more. Drag to move; pull a handle to resize (corners keep the shape, shift doesn't); pull the round handle to turn (shift: 15° steps). Moves snap to the card's edges, middle and margins and to the other layers, with a pink guide; alt doesn't snap.
- **Add:** Words, a Picture from your computer, an Illustration from the library, a Shape (box, panel with the grid, circle, line), a Chart from your numbers, and **Dots**: Strike dots made from words, the Strike mark, a picture or an illustration. It asks round or square first, every time. A picture or illustration layer can also be made in dots.
- **On the right:** the chosen layer's settings (words, font, size, colours from the brand's swatches; picture zoom; chart rows; dot spacing and contrast), then its place, size, turn and opacity, and To front / Forward / Back / To back. With several chosen: line up and space evenly. With none: the card's size and colour, **Start again from the post**, **Delete design**.
- **Keys:** ⌘Z / ⇧⌘Z undo and redo, ⌘D duplicate, ⌘C / ⌘X / ⌘V, ⌘A, ⌘] / ⌘[ forward and back (with shift: front and back), arrows nudge (shift: 10 px), ⌫ delete, T adds words, + / − / 0 zoom.
- **Download PNG** at the card's full size, or **Copy image**. Pro is still for now; moving designs come later.

## Making dot patterns

In the gallery, open **Pattern maker** (or a look under **Patterns**). Start from a look (wave, soft wave, ribbon, halftone discs, rings, cube, stack, steps, sphere), from an image, or from any figure. Then set:
- the **dots**: grid, staggered or rings; spacing, size; squares with soft corners (the default) or round;
- the **color**: Quiet by default (dark gray on black, very light gray on white), or any color you pick;
- the **motion**: a slow drift and a glitch that flickers single dots;
- the **artboard**: post sizes, a 9:16 story, an A-series poster, a slide or an X header.

Download a PNG, an SVG (every dot editable), an MP4 or a GIF, or **Use on a post** to put it behind the post you're working on.

## Run it

```sh
npm install
npm run dev        # http://localhost:5173
```

With no WorkOS keys on your computer, sign-in is off and every part is open (the top bar says "Sign-in off (local)"). To try sign-in locally, put the values from the next section in a file called `.env.local` (it is never committed), or run `npx vercel env pull .env.local`.

Other commands:

| Command | What it does |
| --- | --- |
| `npm run build` | Typecheck, then build the site into `dist/` (on Vercel, the `api/` folder runs alongside it) |
| `npm test` | Run the engine and editor tests |
| `npm run typecheck` | Typecheck only |
| `npm run render -- out` | Write every library illustration and the built-in figure to `out/*.svg` (add `--clip` to cut hidden lines) |
| `npm run glyphs` | Rebuild the Geist outlines used by labels |

## Sign-in

The Skill page is open to everyone. Everything else (the gallery, the editors, and the team's posts and calendar as they arrive) needs a sign-in with WorkOS, and only the owners and the people on the Team page get in.

**Team page** (account menu, top right, owners only): type an email and **Add**; that person can sign in right away. **Remove** shuts them out on their next click and ends their WorkOS sessions. Owners are set in Vercel, so they can't be removed there. Every change is listed under Recent changes.

Set these in Vercel (Project, Settings, Environment Variables), for Production and Preview:

| Name | What it is |
| --- | --- |
| `VITE_WORKOS_CLIENT_ID` | The WorkOS Client ID (`client_…`). Not secret. |
| `WORKOS_API_KEY` | The WorkOS API key (`sk_…`). Secret: paste it in Vercel only. |
| `WORKOS_COOKIE_PASSWORD` | Any random text, at least 32 characters, used to lock the sign-in cookie. Secret. Make one with `openssl rand -base64 32`. |
| `ALLOWED_EMAILS` | The owners: emails (or whole domains, like `@example.com`), split by commas. Owners are always in and manage the Team page. Empty means only people on the Team page get in, and nobody can manage it. |
| `DATABASE_URL` | Added by Vercel's Neon integration (Storage tab). |
| `CRON_SECRET` | For reminders with the tool closed: random text, at least 16 characters (`openssl rand -hex 32`), also given to cron-job.org. Secret. See **Reminders and the bell**. |
| `RESEND_API_KEY` | For reminder emails: the Resend API key (`re_…`). Secret. |
| `REMIND_FROM` | Who reminder emails come from, on a domain verified in Resend, like `Strike <reminders@strikelabs.app>`. |

In WorkOS (Redirects), the redirect URIs are `https://<your domain>/callback` and `http://localhost:5173/callback`, and the sign-out redirect is the site's address.

To see what a deployment has set up (never the values), open `/api/health`; `missing` names any setting it can't see.

How it works: `/login` sends people to WorkOS; WorkOS sends them back to `/callback`, which puts a locked, script-proof cookie on the browser; `/api/me` says who is signed in and whether they are an owner or on the team list (checked on every request); `/api/team` is the Team page (owners only, changes only from the tool's own pages); `/api/prefs` and `/api/push` keep each person's reminder choices and the browsers they allowed; `/api/remind` sends the reminders that fell due (only with the `CRON_SECRET`); the Sign out button posts to `/logout`. The code is in `server/` (shared by Vercel's `api/` functions and the local dev server) and `src/auth/`.

## The house rules

Strike's brand book and the 3D figures follow one direction. It is written down in `src/library/kit.ts`, and the tests check it.

1. **Two formats, one scene.**
   - Flat (straight down) is the simplest expression of an idea.
   - The 2:1 view (yaw 45°, pitch 30°) gives depth when the idea needs it.
   - Flat figures are thin plates in 3D, so they keep their look when turned to 2:1.
   - Every figure uses a 320 × 320 frame, fitted with a 14% margin.
2. **Lines first.**
   - Faces are the ground color, so a shape in front hides what's behind it. Every other outline shows.
   - Lines are 0.5 wide (1 px at 2×), and 1 px on screen at every size: the subject #D0D6E0, what supports it #62666D, the background #3E3E44.
   - Creases are #3E3E44 (#2E2E32 on background shapes), stopping just short of the outline.
3. **Dashed means not real yet.** Possible outcomes, ranges, construction circles and limits are dashed.
4. **Dots carry tone.**
   - Halftones show amount; dots that follow a curve show data.
   - Nodes (small squares or circles) mark exact points. They lie in their plane, so they're square when flat and diamond-shaped in 2:1.
5. **Color.**
   - Grays and Strike Green (#10B981), with one green focus per figure.
   - Infographics may also use the brand's data colors, each with one meaning: Loss #EE5E74, Profit #3FD4AB, and Yellow #FFEF3C, Sky #0788F7 and Purple #976FE6 to tell series apart.
   - Use the fewest colors that work.
6. **Labels.**
   - Set in Geist, with a ticker in Medium over its value in Regular ("AMD" over "IV 106.2%").
   - Three at most, and never on the focus. Infographics name every series.
7. **Grounds.** Ground #0C0C0C, White #F9F9F9 or Strike Green. The grays swap tier for tier, so the subject stays the strongest line.
8. **Motion.**
   - Calm, exact, never hyped.
   - One idea moves at a time, eased, and comes back to rest.
   - The first frame is the still picture.
9. **Corners and floating shapes.**
   - Side corners are nearly sharp; front and back corners are softly rounded.
   - Floating shapes get a soft shadow and dotted guides down to what's below.

## What's in it

### The library

| Group | Illustrations |
| --- | --- |
| Data (D·01–17) | bar chart, stacked bars, candlesticks, heat grid, volatility surface, order book depth, area chart, line chart, pie chart, distribution, scatter, waterfall, dot-matrix chart, gauge, dashboard tiles, A versus B, treemap |
| Options (O·01–17) | long call, long put, straddle, iron condor, butterfly, strike ladder, option chain, expiry calendar, always open (24/7), time decay, the greeks, vertical spread, volatility smile, premium, every market, cash settlement, leverage |
| Tech (T·01–16) | server rack, GPU compute, network, database, the stack, self-custody vault, blocks, wallet, terminal, phone, matching engine, low latency, pipeline, modules, time zones, distributed |
| Brand (B·01–15) | radar, unified margin, volatility segments, stacked frames, orbit, rising blocks, always on, payoff outcomes, volatility circles, share bubbles, feature radar, Strike mark drawn, week in lines, market rays, globe |

The Brand group redraws the illustrations from the brand book's Visual Language pages in the house look. Most are flat; press Standard to see the same figure in 2:1.

To add an illustration:
1. Write a `make()` with the kit's helpers (`box`, `cyl`, `sector`, `band`, `shape`, `wall`, `dots`, `line`, `ring`, `ticker`, `label`, `figure`).
2. Write a `loop(scene, t)` with the motion helpers in `src/anim/kit.ts`.
3. Add both to one of the lists in `src/library`.
4. Run `npm test`. The tests check the house rules, and that the loop starts and ends on the figure as drawn.

### Built-in figure

"Strike mark" stacks the chevrons of Strike's logo in 3D. It's the one figure in My figures when you first open the tool.

### Shapes

You can add these from the top bar (in Advanced):
- box
- slab
- fin
- cylinder
- hexagon (any polygon)
- chevron

The library also uses:
- free-form outlines: gears, arrows, payoff curves, depth steps. A concave outline is cut into convex pieces automatically.
- pie slices;
- ring slices (for radial charts).

Every shape is a plan outline pushed straight up by its height. Corners are rounded as true circles in 3D, either all at once or each corner on its own. Objects can be moved, lifted, turned and tilted, and copied in a row with Repeat (fins, stacks, stairs).

### Lines

Lines come in these kinds:
- **Outline:** the silhouette.
- **Crease:** where two faces you can see meet. Creases are dim, stop a few units short of the outline (crease trim), and on curved sides fade out where the side turns away from you (crease taper).
- **Contact:** an edge resting on, or sinking into, another object. It's dimmed like a crease, as on FIG 0.1's stack.
- **Guide:** dotted uprights from a floating object down to whatever is under it.
- **Construction:** paths and circles that hide nothing: dashed circles, spokes, orbits, rays out to labels, arrows. They carry nodes, and are drawn exactly, because a circle seen through the camera is drawn as true béziers.

Any shape can be dashed, or see-through (just its lines).

### Faces

Any face can take a solid color and a dotted fill:
- An even grid, or staggered dots.
- Square dots with soft corners (the default), or round ones.
- A halftone, whose dots grow, shrink or fade with a linear, radial, wave or noise gradient.
- A fill on just part of a face.

"All sides" wraps one fill round every side, so the pattern flows round the corners. Alt-click a face on the canvas to open it in the inspector.

### Decals and labels

A mark can be laid flat on a top face: the Strike logo (the flat version, as on FIG 0.1), any SVG, or a few words.

Labels can float upright or lie on the floor or a wall. Both are set in Geist Mono and drawn as outlines, so they look the same in every viewer, whether or not the font is installed. To rebuild the outlines, run `npm run glyphs`.

### Dots that follow a curve

A dotted fill can keep to one side of a curve, with the dots on the other side shown in a dim gray. This is how the payoff, area and terminal charts are drawn, like the dot-matrix payoff chart in Strike's app.

### Animation

Each illustration has its own loop, written next to it (`src/library/loops.ts` and `brand.ts`). Any figure can also use a shared motion:
- **Turn:** the view goes once round.
- **Build:** the shapes sink away and rise back into place, one after another.
- **Drift:** a band of light passes across the dots.

Loops change the figure relatively (heights scaled, positions nudged, dots lit) and find shapes by name. So a loop still works on a figure you've edited, and every loop rests at its start.

### Export

| Format | Use it for | Notes |
| --- | --- | --- |
| SVG | Figma, the website | Hidden lines are cut away and arcs stay as arcs, so the file is small and edits cleanly |
| PNG | slides, chats, docs | 1×, 2× or 4× |
| MP4 | X, LinkedIn, slides, the website | H.264, 540–1620 px, 30 fps; WebM in browsers that can't make MP4 |
| GIF | email, chat | 320–640 px, 20 fps, loops forever |
| Animated SVG | the website | Plays in browsers (CSS keyframes); parts that don't move are written once |
| Lottie | app and web developers | lottie-web / LottieFiles JSON; shadows are left out |

Pictures and animated SVGs can be exported with or without the background.

### Files and history

- **Save figure** writes a `.figure.json` file, and the upload button in Figures opens one.
- Figures also save as you go in your browser.
- Undo and redo work per figure.

## Using it

| Do this | To |
| --- | --- |
| Drag empty space | Turn the camera (hold Shift to snap to 15°) |
| Drag an object | Slide it along the ground (Alt moves it freely; Shift lifts it) |
| Alt-click a face | Paint that face |
| Right-drag, or Space + drag | Pan |
| Scroll | Zoom |
| `1`–`5` | 2:1, isometric, front, side and flat views |
| `[` / `]` | Turn by 15° |
| `F` | Fit the figure to the artboard |
| `P` | Play or pause the animation |
| Arrow keys / PageUp, PageDown | Nudge the selected object (Shift ×10) |
| ⌘D / ⌫ | Duplicate / delete |
| ⌘Z / ⇧⌘Z | Undo / redo |
| ⌘S / ⌘E | Save the figure / export |

## How it works

The engine is in `src/engine`. It turns a scene into an SVG in four steps:

1. **Camera** (`math.ts`). The camera is orthographic and set by yaw and pitch. At yaw 45° and pitch 30°, both ground axes leave at a 2:1 slope.
2. **Shapes** (`shapes.ts`). Each outline is made of lines and circular arcs. Concave outlines (the chevron) are cut into convex pieces along seams that are never drawn.
3. **Drawing** (`render.ts`, `curves.ts`). For each piece, the engine works out:
   - which faces turn towards you;
   - which edges are outlines, creases or contacts;
   - the visible stretch of each curved side, where a projected circle becomes an exact elliptical arc;
   - the fills, the dots (`dots.ts`) and any decal (`decal.ts`).
4. **Order and output** (`order.ts`, `svg.ts`). Pieces are convex, so one ray through the overlap of any two tells which is in front. The pieces are painted back to front, and the SVG can cut away the lines hidden behind nearer pieces.

The editor (`src/ui`, `src/model`) is React with a small zustand store. The canvas draws the same SVG that the export writes. The library is in `src/library`.

The post tool is in `src/social`:
- `layout.ts`: the card layouts (standard and the poster layouts), used by the preview and every export;
- `render.ts`: draws cards on a canvas, still or moving;
- `chart.ts`, `chartDraw.ts`: chart data and drawing;
- `advice.ts`, `voice.ts`: the suggestions and the brand's word rules;
- `templates.ts`: the brand book's posters as posts;
- `text.ts`: X's character count, highlights and line breaking.

The server is in `server/`: sign-in (`auth.ts`), the database (`db.ts`), the routes (`routes.ts`) and the same routes inside `npm run dev` (`dev.ts`). Vercel runs them from `api/`; `vercel.json` points `/login`, `/callback` and `/logout` at them.

The pattern maker is in `src/pattern`: tone fields (`field.ts`), the dot screen (`halftone.ts`), drawing and SVG (`draw.ts`), and tone from images and figures (`sources.ts`).

The animation code is in `src/anim`:
- `motion.ts`: a figure at moment t of its loop;
- `kit.ts`: the loop helpers;
- `encode.ts`: MP4 and GIF;
- `svgAnim.ts`: the animated SVG;
- `lottie.ts`: the Lottie file.

Fonts are Geist and Geist Mono (SIL Open Font License), from Fontsource. Labels are drawn as Geist outlines (`npm run glyphs`), so they look the same in every file.

iPhone photos (HEIC) are opened with [libheif](https://github.com/strukturag/libheif) (LGPL-3.0), through the unmodified `libheif-js` build, loaded as its own file only when such a photo is added.
