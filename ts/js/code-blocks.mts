const RESET_AFTER_MS = 2000;

const [copyIcon, copiedIcon] = (document.getElementById("copy-icons") as HTMLTemplateElement).content.children as unknown as [Element, Element];
const status = document.querySelector(".copy-status")!;

const createCopyButton = (pre: HTMLElement) => {
  const button = Object.assign(document.createElement("button"), {
    type: "button",
    className: "copy-button",
    title: "Copy code",
  });
  button.setAttribute("aria-label", "Copy code");
  button.append(copyIcon.cloneNode(true));

  let resetTimer: number | undefined;
  const reset = () => {
    button.replaceChildren(copyIcon.cloneNode(true));
    button.title = "Copy code";
    status.textContent = "";
  };

  button.addEventListener("click", async () => {
    let message = "Copied";
    try {
      await navigator.clipboard.writeText(pre.innerText.trimEnd());
      button.replaceChildren(copiedIcon.cloneNode(true));
    } catch {
      message = "Copy failed";
    }
    button.title = status.textContent = message;
    clearTimeout(resetTimer);
    resetTimer = setTimeout(reset, RESET_AFTER_MS);
  });

  return button;
};

const makeScrollableByKeyboard = (pre: HTMLElement) => {
  if (pre.scrollWidth > pre.clientWidth) pre.tabIndex = 0;
  else pre.removeAttribute("tabindex");
};

const resizeObserver = new ResizeObserver((entries) => entries.forEach(({ target }) => makeScrollableByKeyboard(target as HTMLElement)));

const blocks = [...document.querySelectorAll<HTMLElement>(".prose pre")];
for (const pre of blocks) {
  const wrapper = Object.assign(document.createElement("div"), { className: "code-block" });
  pre.replaceWith(wrapper);
  wrapper.append(pre, createCopyButton(pre));
  resizeObserver.observe(pre);
}
// The code font changes the width of the lines, not of the block.
void document.fonts.ready.then(() => blocks.forEach(makeScrollableByKeyboard));
