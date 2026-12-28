// Downloads what private-photos/manage.sh and videos.sh uploaded to a release of GitHub.

// A frame that could not load itself sends no message.
const LONGEST_SILENCE = 10_000;

// The frame sends the content of the file, if it can load it, and then another message. See inline/original-frame.ts.
export const downloadFromRelease = async (file: string, signal?: AbortSignal): Promise<Uint8Array<ArrayBuffer>> => {
  signal?.throwIfAborted();
  const frame = document.createElement("iframe");
  frame.sandbox.add("allow-scripts");
  frame.hidden = true;
  frame.title = "Original photo or video";
  frame.src = `/original-frame/#${file}`;
  const listening = new AbortController();
  try {
    return await new Promise<Uint8Array<ArrayBuffer>>((resolve, reject) => {
      const fail = (): void => { reject(new Error("No original")); };
      addEventListener("message", ({ source, data }: MessageEvent<unknown>) => {
        if (source !== frame.contentWindow) return;
        if (data instanceof ArrayBuffer) resolve(new Uint8Array(data));
        else fail();
      }, { signal: listening.signal });
      frame.addEventListener("load", () => { setTimeout(fail, LONGEST_SILENCE); });
      signal?.addEventListener("abort", fail);
      document.body.append(frame);
    });
  } finally {
    listening.abort();
    frame.remove();
  }
};
