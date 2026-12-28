// Gives the public videos of the gallery a player for the viewer. videos.sh cuts and uploads them.
import { listOf, numberIn, textIn, valueIn } from "./data.mjs";
import { findAll } from "./elements.mjs";
import { type VideoSource, createPlayer } from "./video-player.mjs";
import { downloadFromRelease } from "./release-files.mjs";

const sourceFrom = (data: unknown): VideoSource => {
  const pieces = listOf(valueIn(data, "pieces"), (piece) => ({ file: textIn(piece, "file"), duration: numberIn(piece, "duration") }));
  return {
    type: textIn(data, "type"),
    durations: pieces.map(({ duration }) => duration),
    loadPiece: async (index, signal): Promise<ArrayBuffer> => {
      const piece = pieces[index];
      if (!piece) throw new RangeError(`There is no piece ${index}`);
      return (await downloadFromRelease(`public-videos/${piece.file}`, signal)).buffer;
    },
  };
};

// Not in the page, which would become too large with many videos.
const loadSource = async (address: string, signal: AbortSignal): Promise<VideoSource> => {
  const response = await fetch(address, { signal });
  if (!response.ok) throw new Error(`${address} answered ${response.status}`);
  return sourceFrom(await response.json());
};

for (const link of findAll(HTMLAnchorElement, ".gallery a[data-video]")) {
  link.createPlayer = (stop): HTMLVideoElement => createPlayer((signal) => loadSource(link.dataset.video ?? "", signal), stop);
}
