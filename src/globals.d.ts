/** The tool's public address (e.g. https://strike-figures.vercel.app), or '' when unknown. Set in vite.config.ts. */
declare const __STRIKE_SITE__: string;

/* libheif (LGPL-3.0), built for the web with its decoder inside: opens iPhone HEIC photos in browsers that can't. Loaded only when one is added. */
declare module 'libheif-js/libheif-wasm/libheif-bundle.mjs' {
  interface HeifImage {
    get_width(): number;
    get_height(): number;
    is_primary(): boolean;
    has_alpha_channel(): boolean;
    display(target: { data: Uint8ClampedArray; width: number; height: number }, done: (result: unknown) => void): void;
    free(): void;
  }
  const factory: () => { HeifDecoder: new () => { decode(bytes: Uint8Array): HeifImage[] } };
  export default factory;
}
