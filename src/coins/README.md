# The logo shelf for coins

Type a ticker in **Icon on the coin** (ETH, NVDA) and the coin gets its logo
from here. One SVG file per ticker, in `logos/`.

## Add a logo for everyone

1. Get the logo as an SVG (from the company's brand page, or the
   **Download for the shared shelf** link under a logo you fixed in the tool).
2. Name the file by the ticker, in capitals: `ARB.svg`.
3. Give it a title, which is the name people can search by:
   `<svg …><title>Arbitrum</title>…</svg>`.
4. Put it in `src/coins/logos/`, run `npm test` (it checks every logo reads
   cleanly), and push.

Any SVG works: a background square or a badge circle is taken away, and parts
in the background's color become holes (see `src/engine/logo.ts`). Logos drawn
with lines (strokes) or live text need outlining first ("Outline stroke",
"Create outlines").

`XYZ` is the templates' placeholder ticker: never add `XYZ.svg`.

## Just for you

A logo uploaded in the tool, or fixed part by part, is kept for its ticker in
that browser and wins over the shared one ("Use the shelf's logo" goes back).

## Where the starter logos come from

Both sets are public domain (CC0). The logos themselves are their companies'
trademarks: use them to name the asset a post is about, never to suggest a
partnership.

- [Simple Icons](https://simpleicons.org) 16.39: AAPL ABNB ADA ALGO AMD ARM
  AVGO BA BABA BCH BNB BTC COIN CSCO DASH (DoorDash) DDOG DELL DOGE DOT EA ETH
  F GM GOOGL GS HBAR HOOD HPQ ICP INTC KO LINK LTC LYFT MA MANA MCD MDB META
  NEAR NET NFLX NKE NVDA OKB OP PANW PINS PLTR POL PYPL QCOM RBLX RDDT SAP
  SBUX SHOP SNAP SNOW SOL SONY SPOT SUI TEAM TM TON TSLA UBER USDT V XLM XMR
  XRP ZEC ZM
- [cryptocurrency-icons](https://github.com/spothq/cryptocurrency-icons) 0.18.1:
  AAVE ATOM AVAX CRV DAI ETC FIL GRT LEO MKR SAND STX TRX UNI USDC XTZ

Not in either set (brands that asked to be left out, or newer tokens), so
upload them: Microsoft, Amazon, Disney, Oracle, Adobe, Salesforce, ARB, PEPE,
SHIB, APT, HYPE and others.
