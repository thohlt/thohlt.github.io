import { find, findAll } from "./elements.mjs";

const RESET_AFTER_MS = 2000;

const icons = find(HTMLTemplateElement, "#copy-icons").content;
const copyIcon = find(SVGElement, "svg", icons);
const copiedIcon = find(SVGElement, ".copied-icon", icons);
const status = find(HTMLElement, ".copy-status");

const createCopyButton = (pre: HTMLElement): HTMLButtonElement => {
  const button = Object.assign(document.createElement("button"), {
    type: "button",
    className: "copy-button",
    title: "Copy code",
  });
  button.setAttribute("aria-label", "Copy code");
  button.append(copyIcon.cloneNode(true));

  let resetTimer: number | undefined;
  const reset = (): void => {
    button.replaceChildren(copyIcon.cloneNode(true));
    button.title = "Copy code";
    status.textContent = "";
  };

  const copy = async (): Promise<void> => {
    let message = "Copied";
    try {
      await navigator.clipboard.writeText(pre.innerText.trimEnd());
      button.replaceChildren(copiedIcon.cloneNode(true));
    } catch {
      message = "Copy failed";
    }
    status.textContent = message;
    button.title = message;
    clearTimeout(resetTimer);
    resetTimer = setTimeout(reset, RESET_AFTER_MS);
  };
  button.addEventListener("click", () => { void copy(); });

  return button;
};

const makeScrollableByKeyboard = (pre: HTMLElement): void => {
  if (pre.scrollWidth > pre.clientWidth) pre.tabIndex = 0;
  else pre.removeAttribute("tabindex");
};

const resizeObserver = new ResizeObserver((entries) => {
  for (const { target } of entries) if (target instanceof HTMLElement) makeScrollableByKeyboard(target);
});

const blocks = findAll(HTMLElement, ".prose pre");
for (const pre of blocks) {
  const wrapper = Object.assign(document.createElement("div"), { className: "code-block" });
  pre.replaceWith(wrapper);
  wrapper.append(pre, createCopyButton(pre));
  resizeObserver.observe(pre);
}
// The code font changes the width of the lines, not of the block.
void document.fonts.ready.then(() => { blocks.forEach(makeScrollableByKeyboard); });
