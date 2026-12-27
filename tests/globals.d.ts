declare namespace NodeJS {
  interface ProcessEnv {
    COVERAGE?: string;
    ENGINES?: string;
    PATH?: string;
    PUBLIC?: string;
    SITE_URL?: string;
    USER?: string;
    WEBKIT_SKIA_ENABLE_CPU_RENDERING?: string;
  }
}

// What the tests record in the page.
interface Window {
  exits: number;
  fades: number;
  hasFade: boolean;
  photoMoves: Animation[];
  shifts: number;
  transitions: string[];
}

// The built script, because the oldest Playwright cannot load its source.
declare module "*/public/js/photo-key.mjs" {
  type PhotoKey = typeof import("../ts/js/photo-key.mts");
  export const PREFIX: PhotoKey["PREFIX"];
  export const checksum: PhotoKey["checksum"];
  export const problemOf: PhotoKey["problemOf"];
}
