// Every data-* attribute the scripts use, so a typo is an error.
interface DOMStringMap {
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

type PhotoSize = "thumbnail" | "large" | "original";

interface DownloadOptions {
  signal?: AbortSignal;
  onProgress?: (share: number) => void;
}

interface HTMLAnchorElement {
  // private-photos.mts sets it, and lightbox.mts calls it.
  decryptPhoto?: (size: PhotoSize, options?: DownloadOptions) => Promise<string>;
}

interface Window {
  // inline/photography-head.ts asks for it, and private-photos.mts reads it.
  privateIndex?: Promise<Response>;
}

interface Document {
  // Only in Chromium.
  readonly prerendering?: boolean;
}
