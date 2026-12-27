type KeyOf = (element: Element) => unknown;

interface State {
  box: DOMRect;
  opacity: string;
}

const DURATION = 300;
const FROM_AFAR = { opacity: "0", transform: "scale(0.9)" };

// Without it, the page is an older copy whose styles do not have the curve yet.
const curve = getComputedStyle(document.documentElement).getPropertyValue("--ease-move").trim();
const easing = curve === "" ? "ease-out" : curve;

const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

const isOnScreen = ({ top, bottom, height }: DOMRect): boolean => height > 0 && bottom > 0 && top < innerHeight;

const visibleStates = (elements: Element[], keyOf: KeyOf): Map<unknown, State> => new Map(elements
  .map((element): [unknown, State] => [keyOf(element), { box: element.getBoundingClientRect(), opacity: getComputedStyle(element).opacity }])
  .filter(([, { box }]) => isOnScreen(box)));

const centerOf = ({ left, top, width, height }: DOMRect): { x: number; y: number } => ({ x: left + width / 2, y: top + height / 2 });

const startOf = (box: DOMRect, previous?: State): typeof FROM_AFAR => {
  if (!previous) return FROM_AFAR;
  const [from, to] = [centerOf(previous.box), centerOf(box)] as const;
  return { opacity: previous.opacity, transform: `translate(${from.x - to.x}px, ${from.y - to.y}px) scale(${previous.box.width / box.width})` };
};

// Runs a change of a list, then moves the entries from where they were and fades in the new ones.
export const animateListChange = (list: Element, change: () => void, keyOf: KeyOf = (element) => element): void => {
  if (reducedMotion.matches) {
    change();
    return;
  }
  const before = visibleStates([...list.children], keyOf);
  change();
  const entries = [...list.children];
  for (const animation of entries.flatMap((entry) => entry.getAnimations())) animation.cancel();
  const after = visibleStates(entries, keyOf);
  for (const entry of entries) {
    const state = after.get(keyOf(entry));
    if (!state) continue;
    const start = startOf(state.box, before.get(keyOf(entry)));
    const { transform } = getComputedStyle(entry);
    const tilt = transform === "none" ? "" : ` ${transform}`;
    entry.animate(
      { transform: [start.transform + tilt, transform], opacity: [start.opacity, "1"] },
      { duration: DURATION, easing },
    );
  }
};
