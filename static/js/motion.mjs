const DURATION = 250;
const FROM_AFAR = { opacity: 0, transform: "scale(0.9)" };

const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

const isOnScreen = ({ top, bottom, height }) => height > 0 && bottom > 0 && top < innerHeight;

const visibleBoxes = (elements, keyOf) => new Map(elements
  .map((element) => [keyOf(element), element.getBoundingClientRect()])
  .filter(([, box]) => isOnScreen(box)));

const centerOf = ({ left, top, width, height }) => ({ x: left + width / 2, y: top + height / 2 });

const startOf = (box, previousBox) => {
  if (!previousBox) return FROM_AFAR;
  const [from, to] = [centerOf(previousBox), centerOf(box)];
  return { transform: `translate(${from.x - to.x}px, ${from.y - to.y}px) scale(${previousBox.width / box.width})` };
};

// Runs a change of a list, then moves the entries from where they were and fades in the new ones.
export const animateListChange = (list, change, keyOf = (element) => element) => {
  if (reducedMotion.matches) {
    change();
    return;
  }
  const before = visibleBoxes([...list.children], keyOf);
  change();
  const entries = [...list.children];
  for (const entry of entries) entry.getAnimations().forEach((animation) => animation.cancel());
  const after = visibleBoxes(entries, keyOf);
  for (const entry of entries) {
    const box = after.get(keyOf(entry));
    if (!box) continue;
    const start = startOf(box, before.get(keyOf(entry)));
    const { transform } = getComputedStyle(entry);
    const tilt = transform === "none" ? "" : ` ${transform}`;
    entry.animate(
      { transform: [start.transform + tilt, transform], opacity: [start.opacity ?? 1, 1] },
      { duration: DURATION, easing: "ease-out" },
    );
  }
};
