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

// The built scripts, because their sources import each other by the built names. Their types come from there.
declare module "*/public/js/data.mjs" {
  type Data = typeof import("../ts/js/data.mts");
  export const listOf: Data["listOf"];
  export const numberIn: Data["numberIn"];
  export const textIn: Data["textIn"];
  export const valueIn: Data["valueIn"];
}

declare module "*/public/js/photo-index.mjs" {
  export const photosFrom: typeof import("../ts/js/photo-index.mts")["photosFrom"];
}

declare module "*/public/js/photo-key.mjs" {
  type PhotoKey = typeof import("../ts/js/photo-key.mts");
  export const PREFIX: PhotoKey["PREFIX"];
  export const checksum: PhotoKey["checksum"];
  export const problemOf: PhotoKey["problemOf"];
}
