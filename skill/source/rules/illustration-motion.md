# Illustration and motion

## Illustration
Strike's visual language is precise and plain: strong type, line-art illustration and a modular grid.

- **Formats:** flat (straight down) by default, the simplest expression of an idea; isometric 2:1 when the idea needs depth. Flat pieces are thin plates, so they keep their look when turned to 2:1.
- **Lines first:** faces are the ground color, so a shape in front hides what's behind it, and every other outline shows.
- **Line strengths:** three of them. On dark: subject #D0D6E0, support #62666D, background #3E3E44. On light they swap tier for tier.
- **Scale presets:** each grid cell is 50 px. Large illustrations: 1 px lines, 10 × 10 px nodes. Small illustrations: 1 px lines, 20 × 20 px nodes. Lines are 1 px at every size; nodes (small squares or circles marking exact points) are what change.
- **Dashed lines** mean "not real yet": possible outcomes, ranges, construction circles, limits.
- **Dots** carry tone: halftones for amount, dots along a curve for data.
- **Color:** grays and one green focus. Data colors only in infographics.
- **Fills:** line art first. A partial fill (a pale gray face, a dotted area, one green focus) is fine when it adds contrast or meaning, as in the brand book's feature examples; never fill the whole illustration.
- **Labels:** Geist, a ticker in Medium over its value in Regular; at most three labels except in infographics.
- **Grid:** every illustration is built on one shared 50 px grid, so the set stays consistent.
- **Illustration is not the logo:** an illustration is always line art, flat or in the 2:1 view. Never use a solid color block or a screenshot as an illustration. To show Strike inside an illustration or a diagram, place the logo file itself (the version for the ground), never a drawing of it.
- **It supports the words:** next to a title, an illustration is quieter than the title: mostly the support line, one subject line, at most one green. The title stays the brightest thing on the card.
- **Whole:** never cut by a box or the card's edge; clear of the logo and the words. A drawing that only sets the scene is set back (about 60%) and drops its labels.
- **Never tiny:** no text under 12 px, no labels on small illustrations, no hairline detail that disappears at the size it's shown. Scale the illustration up or leave the detail out.
- **On cards and hover:** rest still; on hover make one move on the motion curves (gather, release), revealing detail (color as dots, the green focus) only then.
- **Making them:** use the Strike Figures tool (67 ready illustrations, exports SVG, PNG, MP4, GIF, animated SVG and Lottie) when it's available. Otherwise draw with these rules.
- **The only illustrations:** the linear figures in Strike Figures (its Figures library) are the only illustrations, in posts and in interfaces alike (pickers, cards, empty states, drop areas). Never make other pictures: no dot-grid icons, dot pictures, pixel art, ASCII art or emoji-style icons. A small one is the same figure drawn simpler and flat: its outline in 1 px lines, the shading and background lines left out, at most one green part.

## Coins for new tokens
Fliers and posts for a new token use the coin illustration: a short stack of the same coins face to face, like a roll; the front coin carries the token, its face tipped up and turned to the right, the stack running behind it down to the left and fading evenly coin by coin (the last at 20%), with grooves between the coins and their edges milled in dots; the token on its face is in the accent: its ticker in Geist (up to six letters) or its logo in one color (from the tool's logo shelf by ticker, or an SVG; never trace a PNG or JPG). The front coin is the center of the picture; the stack never pulls it to one side. The logo is the mark alone: a square or circle it sits on is taken away (the coin is its badge), its cut-outs show the coin's face, and it fills the face inside the rim. Logos drawn with strokes or live text must be outlined before export. Never a photo of a coin, a 3D render or the token's own colors; one coin per layout. In lines or in dots; in dots, the icon stays solid.

## Dotted illustrations
Any line illustration can be redrawn as halftone dots: the dark parts (lines and the sides away from the light) become large dots, the light tops small ones. Use it on posters and posts for a softer, printed look; one style per layout (all lines or all dots). The dots are the illustration's own color for the ground (light gray on black, near-black on white), and may flicker slightly in motion.

## Halftone dot patterns
A field of dots that grow and shrink to draw a shape: a wave or band, a twisted ribbon, discs shaded from one side, concentric rings swelling into blobs, a dotted isometric cube (or stack, steps, cylinder, sphere), any line figure redrawn in dots, or a photo turned into dots. They fill posts, posters, slides and headers that look empty; they are texture, never the message.
- **Quiet by default:** on black, dark gray dots (#2A2A2A, about 1.3:1 against #0C0C0C); on white, very light gray (#E8E8E9); on light gray (#E8E8E9), white; on the green gradient, white at about 16%. Another brand color only when asked, and then quiet enough that the headline stays first (under about 1.9:1 against the ground behind words).
- **Clear of the words:** dots shrink away behind the headline, the sub-line and the logo's clear space. One pattern per layout, and only behind words alone: never with an illustration, chart, screenshot or photo.
- **The screen:** a square grid, a staggered grid or concentric rings, 12–24 px apart on a 1600 px card; the largest dot about 0.9 of the spacing.
- **Dot shape:** only squares with soft corners (corner radius 30% of the side) or round dots, whichever the person picks. Always ask which before making dots. Every dotted thing in one piece uses the same shape.
- **Motion:** a slow drift (the band flows, the rings sway, light passes over the cube) and, if wanted, a light glitch (single dots flicker). Both loop seamlessly, 6–12 s.
- **Export:** SVG keeps every dot editable; PNG, MP4 or GIF for posts.

## Motion
- **Character:** calm and exact. One thing moves at a time and comes back to rest. The first frame is the still. No bounce, no flashing; honor reduced motion.
- **Logo motion:** the mark moves only as its three plates, one at a time, on the two curves, ending on the whole mark. *Reveal:* the plates arrive one by one (release), hold, and leave (gather), for the start or end of a video. *Idle loop:* the whole mark at rest, one plate at a time easing out and back. Use the team's files (strike-logo-reveal.mp4, strike-logo-loop.mp4); never invent other logo motion.

### The two curves
Every move has a meeting point: the moment shapes come together (or pass through their rest state). Shapes speed up into it and slow down out of it, so the fastest frame is the meeting.

| Name | Curve | Duration | Use |
|---|---|---|---|
| Gather (ease-in) | cubic-bezier(0.55, 0, 0.85, 0) | 400 ms | Into the meeting point; back to rest when a hover ends |
| Release (ease-out) | cubic-bezier(0.15, 1, 0.6, 1) | 320 ms | Out of it to the new state; hover-in |
| Rest | — | 280 ms | Still between moves |
| UI (standard) | cubic-bezier(0.2, 0, 0, 1) | 120 / 200 / 320 ms | Plain UI: color, small changes, panels, page transitions |

- **A loop** is rest → gather → release: 280 + 400 + 320 = 1000 ms.
- **Everything uses them:** a move between two still states gathers into its midpoint and releases out of it; a move out and back does that twice; turns go in eased steps (a rest, then a move, each beat), never at a constant speed; light sweeps ease the same way.
- **Press** (a click): gather in 240 ms, release out 200 ms.
- Small moves may shorten both, keeping the ratio (gather a little longer than release).

### Circle composition
- **Five equal circles, three over two.** Each touches its neighbors: centers 2r apart in a row, rows r·√3 apart, the lower two sitting in the gaps.
- **Drawn like every illustration:** thin plates with faces in the ground color (a circle in front hides the one behind), the subject line #D0D6E0 at rest size and up, the support line #62666D on circles giving way, and the one green focus as dots on the growing circle. No solid fills.
- **Flat or 2:1:** flat (straight down) to explain the composition, with the row centers as dashed construction lines; the 2:1 view to give the same plates depth. Mix them as the explanation needs.
- **Focus move:** one circle grows (up to 2×) while the others shrink (down to 0.5×) and stay packed against it. Changing focus always passes back through the five equal circles: gather into them, release out to the new focus.
- **Press move:** the five circles squeeze towards the center and back.
- **In a row** (e.g. icons): the hovered circle grows by about a third and its two neighbors give up the same width between them, so the row keeps its length.

### Video and loops
3–6 s in whole seconds, seamless, built from 1 s beats. Type fades in; it never flies in.
