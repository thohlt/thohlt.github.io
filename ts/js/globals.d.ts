// Every data-* attribute the scripts use, so a typo is an error.
interface DOMStringMap {
  app?: string;
  caption?: string;
  closing?: string;
  controls?: string;
  country?: string;
  done?: string;
  filter?: string;
  height?: string;
  js?: string;
  lightboxOpen?: string;
  openingPhoto?: string;
  original?: string;
  originals?: string;
  prerendering?: string;
  privateDialog?: string;
  query?: string;
  ready?: string;
  scheme?: string;
  sizes?: string;
  srcset?: string;
  state?: string;
  theme?: string;
  themeChoice?: string;
  visibility?: string;
  width?: string;
  year?: string;
}

type FilterName = "country" | "visibility" | "year";
type WantedFilters = Partial<Record<FilterName, string>>;

type PhotoSize = "thumbnail" | "medium" | "large" | "original";

type DecryptPhoto = (size: PhotoSize, signal?: AbortSignal) => Promise<string>;

interface HTMLAnchorElement {
  // private-photos.mts sets it, and lightbox.mts calls it.
  decryptPhoto?: DecryptPhoto;
}

interface Window {
  // inline/photos-head.ts asks for it, and private-photos.mts reads it.
  privateIndex?: Promise<Response>;
  // Each original of a private photo is a script that calls it, see inline/original-frame.ts.
  original?: (text: string) => void;
  // From the address or the last visit. inline/photos-gallery.ts sets it, and gallery-filter.mts calls it.
  wantedFilters?: () => WantedFilters;
}

// Not a standard: Chromium offers the installation with it.
interface InstallOffer extends Event {
  prompt: () => Promise<unknown>;
}

interface WindowEventMap {
  beforeinstallprompt: InstallOffer;
}

interface Navigator {
  // Chrome and Edge 158.
  install?: () => Promise<unknown>;
}

interface Document {
  // Only in Chromium.
  readonly prerendering?: boolean;
}
