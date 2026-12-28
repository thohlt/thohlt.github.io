// The list of private photos and who may open it, as private-photos/manage.sh writes it.
import { listOf, numberIn, optionalTextIn, textIn, valueIn } from "./data.mjs";

export interface SealedFile {
  file: string;
  key: string;
  size: number;
  type: string;
}

export interface Photo {
  thumbnail: SealedFile;
  // Photos published before December 28, 2026 lack it and have their original beside them on the website.
  medium?: SealedFile;
  large: SealedFile;
  original?: SealedFile;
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

const photoFrom = (data: unknown): Photo => {
  const [medium, original] = [valueIn(data, "medium"), valueIn(data, "original")];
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
  };
};

export const photosFrom = (data: unknown): Photo[] => listOf(data, photoFrom);

// What the key with this ID opens, or nothing if it has no access.
export const accessFor = (index: unknown, id: string): string | undefined => {
  const access = valueIn(index, "access");
  if (typeof access === "object" && access) return optionalTextIn(access, id);
  throw new TypeError("access is missing");
};
