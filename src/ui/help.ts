/* What each section of a right panel is for, opened from the ? beside its name (the interface rule: every section explains itself).
   Keyed by editor and section name. Plain words: what it does, and how to use it. */
export const HELP: Record<string, string> = {
  /* the post editor */
  'post:Profile picture': 'The Strike mark on one of its grounds, for your X or LinkedIn profile. Pick the ground; the mark is the logo file itself.',
  'post:Words': 'What the card says. The headline is the biggest thing: 3 to 8 words read best, and *stars* round a phrase show it in green. The line under it is optional and quieter.',
  'post:Picture': 'What goes with the words: a drawing, the drawing in dots, a chart from your numbers, a screenshot, a photo, or the words alone. Drag the drawing or chart on the card to move it, and pull a corner to scale it.',
  'post:Size and layout': 'The card’s size (16:9, 1:1, 4:5, article headers) and how the words and the picture are arranged. Each size keeps its own place for a picture you moved.',
  'post:Size': 'Which profile header: X or LinkedIn. The words keep clear of where your profile picture sits.',
  'post:Extras': 'Small additions: a label above the headline, details along the foot, and motion with the length of its loop.',
  'post:Text for X': 'The words that go with the card in the post on X, with their character count. Copy text copies them; paste them with the image.',
  'post:All posts': 'Settings for every post at once: the usual ground and size.',
  'post:Whole thread': 'Settings for the whole thread at once: the usual ground and size, and numbering.',
  /* the pattern maker */
  'pattern:Artboard': 'The pattern’s size and its ground. Pick the size of the post it will go behind.',
  'pattern:Pattern': 'Its shape: a wave, a ribbon, discs, rings, a solid, a figure from the library, or a picture turned into dots. The sliders below shape it.',
  'pattern:Dots': 'How the dots are laid out: the screen (grid, stagger or rings), their shape, spacing and size, and how strongly they shade.',
  'pattern:Place': 'Where the pattern sits on the card: across, down, its size and its turn.',
  'pattern:Color': 'The dots’ color: gray on dark by default; green only for the one highlight.',
  'pattern:Motion': 'How it moves on a moving post: a slow drift, and a glitch if you want one. Calm: one thing moves at a time.',
  /* the figure editor */
  'figure:Turn the view': 'Drag the ball to turn the figure, or pick a set view: Standard, Iso, Front or Flat. Fit to frame centers it.',
  'figure:Animate': 'How the figure moves: its own loop, a turn, a build, a drift, or still, and how long the loop lasts. Export it as a video, a GIF, an animated SVG or a Lottie file.',
  'figure:Labels': 'The words on the figure, like a price or a name. Click a label in the figure to change it.',
  'figure:Ground': 'What the figure sits on: black, white or green. Its lines and dots are made for that ground.',
  'figure:Colors': 'The figure’s colors: green dots, gray dots or green lines, always one green focus. You can also export it with a see-through background.',
  'figure:Lines': 'How strongly the selected shape is drawn: the subject, a support, or the background.',
  'figure:Size': 'The selected shape’s height. Duplicate or delete it below.',
  'figure:Artboard': 'The figure’s artboard: its size and the theme’s colors.',
  'figure:Pan': 'Move the view without turning it.',
  'figure:Colors & lines': 'The theme for every shape: fill, outline, crease and dot colors, and the line width.',
  'figure:Shape': 'The selected shape: its kind and its size.',
  'figure:Place': 'Where the selected shape sits, and how it is turned.',
  'figure:Faces & dotted fills': 'Each face of the selected shape: its fill, and dots that shade it.',
  'figure:Shadow': 'A soft shadow under the selected shape.',
  'figure:Repeat': 'Copies of the selected shape in a row or a grid.',
  'figure:Visibility': 'Show or hide the selected shape.',
  'figure:Top decal': 'A mark laid flat on the top face: the Strike logo, a mark from an SVG file, or a few words.',
};
