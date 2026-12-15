import { childrenOf, required, requiredAll } from "./dom.mts";

const RESET_AFTER_MS = 2000;

const [copyIcon, copiedIcon] = childrenOf(required("#copy-icons", HTMLTemplateElement).content, SVGSVGElement);
if (!copyIcon || !copiedIcon) throw new Error("#copy-icons needs two icons: copy and copied");
const status = required(".copy-status", HTMLElement);

const createCopyButton = (pre: HTMLPreElement) => {
  const button = Object.assign(document.createElement("button"), {
    type: "button",
    className: "copy-button",
    title: "Copy code",
    ariaLabel: "Copy code",
  });
  button.append(copyIcon.cloneNode(true));

  let resetTimer: ReturnType<typeof setTimeout> | undefined;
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

const makeScrollableByKeyboard = (pre: HTMLPreElement) => {
  if (pre.scrollWidth > pre.clientWidth) pre.tabIndex = 0;
};

for (const pre of requiredAll(".prose pre", HTMLPreElement)) {
  const wrapper = Object.assign(document.createElement("div"), { className: "code-block" });
  pre.replaceWith(wrapper);
  wrapper.append(pre, createCopyButton(pre));
  makeScrollableByKeyboard(pre);
}
