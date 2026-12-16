const RESET_AFTER_MS = 2000;

const [copyIcon, copiedIcon] = document.getElementById("copy-icons").content.children;
const status = document.querySelector(".copy-status");

const createCopyButton = (pre) => {
  const button = Object.assign(document.createElement("button"), {
    type: "button",
    className: "copy-button",
    title: "Copy code",
    ariaLabel: "Copy code",
  });
  button.append(copyIcon.cloneNode(true));

  let resetTimer;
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

// A code block that scrolls sideways needs to be focusable to scroll it with
// the keyboard. Its width changes when the web font loads or the window
// resizes, so check again whenever its size changes.
const keyboardScrolling = new ResizeObserver((entries) => {
  for (const { target: pre } of entries) {
    if (pre.scrollWidth > pre.clientWidth) pre.tabIndex = 0;
    else pre.removeAttribute("tabindex");
  }
});

// Change the DOM for all blocks first and measure afterwards (in the observer),
// so the loop does not force a layout per block.
for (const pre of document.querySelectorAll(".prose pre")) {
  const wrapper = Object.assign(document.createElement("div"), { className: "code-block" });
  pre.replaceWith(wrapper);
  wrapper.append(pre, createCopyButton(pre));
  keyboardScrolling.observe(pre);
}
