// The list of private photos and who may open it, as private-photos/manage.sh writes it.
import { listOf, numberIn, optionalTextIn, textIn, valueIn } from "./data.mjs";

export interface SealedFile {
  file: string;
  key: string;
  size: number;
  type: string;
}

// Each piece can be played on its own.
export interface VideoPiece extends SealedFile {
  duration: number;
}

export interface Video {
  type: string;
  pieces: VideoPiece[];
  // The file from the camera has this name and is the parts one after another.
  file: string;
  parts: SealedFile[];
}

// Or a video, which has its first picture in these sizes.
export interface Photo {
  thumbnail: SealedFile;
  // Photos published before December 28, 2026 lack it and have their original beside them on the website.
  medium?: SealedFile;
  large: SealedFile;
  original?: SealedFile;
  video?: Video;
  name: string;
  year: string;
  caption: string;
  width: number;
  height: number;
}

const sealedFileFrom = (data: unknown): SealedFile => ({
  file: textIn(data, "file"),
  key: textIn(data, "key"),
  size: numberIn(data, "size"),
  type: textIn(data, "type"),
});

const videoFrom = (data: unknown): Video => ({
  type: textIn(data, "type"),
  pieces: listOf(valueIn(data, "pieces"), (piece) => ({ ...sealedFileFrom(piece), duration: numberIn(piece, "duration") })),
  file: textIn(data, "file"),
  parts: listOf(valueIn(data, "parts"), sealedFileFrom),
});

const photoFrom = (data: unknown): Photo => {
  const [medium, original, video] = [valueIn(data, "medium"), valueIn(data, "original"), valueIn(data, "video")];
  return {
    name: textIn(data, "name"),
    year: textIn(data, "year"),
    caption: textIn(data, "caption"),
    width: numberIn(data, "width"),
    height: numberIn(data, "height"),
    thumbnail: sealedFileFrom(valueIn(data, "thumbnail")),
    ...medium !== undefined && { medium: sealedFileFrom(medium) },
    large: sealedFileFrom(valueIn(data, "large")),
    ...original !== undefined && { original: sealedFileFrom(original) },
    ...video !== undefined && { video: videoFrom(video) },
  };
};

export const photosFrom = (data: unknown): Photo[] => listOf(data, photoFrom);

// What the key with this ID opens, or nothing if it has no access.
export const accessFor = (index: unknown, id: string): string | undefined => {
  const access = valueIn(index, "access");
  if (typeof access === "object" && access) return optionalTextIn(access, id);
  throw new TypeError("access is missing");
};
