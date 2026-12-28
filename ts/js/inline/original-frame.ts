// GitHub does not let a page read the files of a release, but anyone may run them as a script. So manage.sh and
// videos.sh write originals and videos as scripts, and they run here: release-files.mts opens this page in a frame
// without access to the website and the saved key. private-photos.mts checks the signature of what it gets.
{
  const file = location.hash.slice(1);
  const isIsolated = origin === "null";
  if (isIsolated && /^(?:private-originals|public-videos)\/[\da-f]{32}$/u.test(file)) {
    window.original = (text): void => {
      const characters = atob(text);
      const bytes = new Uint8Array(characters.length);
      for (let index = 0; index < bytes.length; index += 1) bytes[index] = characters.charCodeAt(index);
      parent.postMessage(bytes.buffer, "*", [bytes.buffer]);
    };
    const script = document.createElement("script");
    // After the original, if there was one, so the page need not guess how long it takes.
    const end = (): void => { parent.postMessage("end", "*"); };
    script.addEventListener("load", end);
    script.addEventListener("error", end);
    script.src = (document.body.dataset.releases ?? "") + file;
    document.head.append(script);
  }
}
