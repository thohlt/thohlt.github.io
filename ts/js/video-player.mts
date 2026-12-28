// Plays a video while it is still loading. The scripts that upload it cut it into pieces, because a page can neither
// read a part of a file at GitHub nor decrypt one. Safari would not play the whole file from there: GitHub calls it
// "application/octet-stream".
export interface VideoSource {
  type: string;
  durations: number[];
  loadPiece: (index: number, signal: AbortSignal) => Promise<ArrayBuffer>;
}

type LoadSource = (signal: AbortSignal) => Promise<VideoSource>;

// In seconds. Browsers keep about 100 MB of a video, and phones less.
const LOADED_AHEAD = 20;
const KEPT_BEHIND = 10;
// Sound and picture of a piece do not start and end at exactly the same time.
const TOLERANCE = 0.25;
// Before each new attempt, in milliseconds. What is loaded ahead plays on in the meantime.
const WAITS = [1000, 4000];
// At one place, after the browser could not decode the video.
const RESTARTS = 3;

const once = (target: EventTarget, type: string): Promise<void> => new Promise((resolve) => {
  target.addEventListener(type, () => { resolve(); }, { once: true });
});

const wait = (milliseconds: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, milliseconds); });

// A phone can lose its connection for a moment.
const withRetries = async <Result,>(attempt: () => Promise<Result>, signal: AbortSignal): Promise<Result> => {
  for (const pause of WAITS) {
    try {
      return await attempt();
    } catch {
      await wait(pause);
      signal.throwIfAborted();
    }
  }
  return attempt();
};

// Like an error of the browser itself.
const fail = (video: HTMLVideoElement, signal: AbortSignal): void => { if (!signal.aborted) video.dispatchEvent(new Event("error")); };

const isBuffered = ({ buffered }: SourceBuffer, start: number, end: number): boolean => (
  Array.from({ length: buffered.length }, (_, index) => index).some((index) => (
    buffered.start(index) <= start + TOLERANCE && buffered.end(index) >= end - TOLERANCE
  ))
);

const append = async (buffer: SourceBuffer, piece: ArrayBuffer): Promise<void> => {
  const done = once(buffer, "updateend");
  buffer.appendBuffer(piece);
  await done;
};

const removeUntil = async (buffer: SourceBuffer, end: number): Promise<void> => {
  if (end <= 0 || buffer.buffered.length === 0 || buffer.buffered.start(0) >= end) return;
  const done = once(buffer, "updateend");
  buffer.remove(0, end);
  await done;
};

const createElement = (): HTMLVideoElement => {
  const video = document.createElement("video");
  // Safari plays a ManagedMediaSource only without AirPlay.
  return Object.assign(video, { controls: true, disableRemotePlayback: true, playsInline: true, tabIndex: 0 });
};

const mediaSourceType = (): typeof MediaSource => window.ManagedMediaSource ?? MediaSource;

const loadPieces = (video: HTMLVideoElement, media: MediaSource, { type, durations, loadPiece }: VideoSource, signal: AbortSignal): void => {
  const pieces = durations.map((duration, index) => {
    const start = durations.slice(0, index).reduce((sum, before) => sum + before, 0);
    return { index, start, end: start + duration };
  });
  let loading: Promise<void> | undefined;

  const nextPiece = (buffer: SourceBuffer): typeof pieces[number] | undefined => pieces.find(({ start, end }) => (
    end > video.currentTime && start < video.currentTime + LOADED_AHEAD && !isBuffered(buffer, start, end)
  ));

  const loadInto = async (buffer: SourceBuffer): Promise<void> => {
    for (let piece = nextPiece(buffer); piece; piece = nextPiece(buffer)) {
      const { index, start, end } = piece;
      const content = await withRetries(() => loadPiece(index, signal), signal);
      if (signal.aborted) return;
      await removeUntil(buffer, Math.min(video.currentTime, start) - KEPT_BEHIND);
      await append(buffer, content);
      if (!isBuffered(buffer, start, end)) throw new Error("The browser did not take the piece");
    }
    const last = pieces.at(-1);
    if (last && media.readyState === "open" && isBuffered(buffer, last.start, last.end)) media.endOfStream();
  };

  if (!mediaSourceType().isTypeSupported(type)) throw new Error(`The browser cannot play ${type}`);
  const buffer = media.addSourceBuffer(type);
  media.duration = pieces.at(-1)?.end ?? 0;
  const load = (): void => {
    loading ??= loadInto(buffer).catch(() => { fail(video, signal); }).finally(() => { loading = undefined; });
  };
  for (const event of ["timeupdate", "seeking"]) video.addEventListener(event, load, { signal });
  load();
};

const loadVideo = (video: HTMLVideoElement, loadSource: LoadSource, signal: AbortSignal): void => {
  const media = new (mediaSourceType())();
  const address = URL.createObjectURL(media);
  const open = async (): Promise<void> => {
    URL.revokeObjectURL(address);
    const source = await withRetries(() => loadSource(signal), signal);
    if (!signal.aborted) loadPieces(video, media, source, signal);
  };
  media.addEventListener("sourceopen", () => { open().catch(() => { fail(video, signal); }); }, { once: true });
  video.src = address;
};

export const createPlayer = (loadSource: LoadSource, signal: AbortSignal): HTMLVideoElement => {
  const video = createElement();
  let current = new AbortController();
  let failures = { place: 0, count: 0 };
  const start = (): void => { loadVideo(video, loadSource, AbortSignal.any([signal, current.signal])); };

  // Decoders can give up, and in WebKitGTK they often do after a jump. A new start at the same place helps.
  video.addEventListener("error", (event) => {
    const { currentTime, error, paused } = video;
    const isSamePlace = Math.abs(currentTime - failures.place) < 1;
    failures = { place: currentTime, count: isSamePlace ? failures.count + 1 : 1 };
    // The errors of this file have no code.
    if (!error || failures.count > RESTARTS) return;
    event.stopImmediatePropagation();
    current.abort();
    current = new AbortController();
    start();
    video.currentTime = currentTime;
    if (!paused) video.play().catch(() => undefined);
  }, { signal });
  signal.addEventListener("abort", () => {
    video.pause();
    video.removeAttribute("src");
    video.load();
  }, { once: true });
  start();
  return video;
};
