// Every data-* attribute the scripts use, so a typo is an error.
interface DOMStringMap {
  app?: string;
  caption?: string;
  closing?: string;
  controls?: string;
  country?: string;
  done?: string;
  file?: string;
  filter?: string;
  height?: string;
  js?: string;
  openingPhoto?: string;
  original?: string;
  prerendering?: string;
  query?: string;
  ready?: string;
  releases?: string;
  scheme?: string;
  sizes?: string;
  srcset?: string;
  state?: string;
  theme?: string;
  themeChoice?: string;
  video?: string;
  visibility?: string;
  width?: string;
  year?: string;
}

type FilterName = "country" | "visibility" | "year";
type WantedFilters = Partial<Record<FilterName, string>>;

type PhotoSize = "thumbnail" | "medium" | "large" | "original";

// Tells how much of the original is there, from 0 to 1, if it has several parts.
type ShowProgress = (share: number) => void;
type DecryptPhoto = (size: PhotoSize, signal?: AbortSignal, showProgress?: ShowProgress) => Promise<string>;

interface HTMLAnchorElement {
  // private-photos.mts sets it, and lightbox.mts calls it.
  decryptPhoto?: DecryptPhoto;
  // Only of a video. The player loads until the signal stops it.
  createPlayer?: (signal: AbortSignal) => HTMLVideoElement;
}

interface Window {
  // Only in Safari, and on the iPhone the only one.
  readonly ManagedMediaSource?: typeof MediaSource;
  // inline/photos-head.ts asks for it, and private-photos.mts reads it.
  privateIndex?: Promise<Response>;
  // Each original of a private photo and each piece of a video is a script that calls it, see inline/original-frame.ts.
  original?: (text: string) => void;
  // From the address or the last visit. inline/photos-gallery.ts sets it, and gallery-filter.mts calls it.
  wantedFilters?: () => WantedFilters;
}

interface Navigator {
  // Not a standard yet: Chrome and Edge 158.
  install?: () => Promise<unknown>;
}

interface Document {
  // Only in Chromium.
  readonly prerendering?: boolean;
}
