type ElementType<T extends Element> = abstract new (...args: never[]) => T;

/**
 * Returns the first element that matches `selector`, checked to be a `type`.
 * Throws with the selector in the message if it is missing or of another type,
 * so a template change that breaks a script is easy to find.
 */
export const required = <T extends Element>(selector: string, type: ElementType<T>, parent: ParentNode = document): T => {
  const element = parent.querySelector(selector);
  if (!(element instanceof type)) throw new Error(`Expected ${type.name} for "${selector}", found ${element?.constructor.name ?? "nothing"}`);
  return element;
};

/** Returns all elements that match `selector`, checked to be a `type`. */
export const requiredAll = <T extends Element>(selector: string, type: ElementType<T>, parent: ParentNode = document): T[] => {
  const elements = [...parent.querySelectorAll(selector)];
  const wrong = elements.find((element) => !(element instanceof type));
  if (wrong) throw new Error(`Expected only ${type.name} for "${selector}", found ${wrong.constructor.name}`);
  return elements as T[];
};

/** Returns the children of `parent`, checked to be a `type`. */
export const childrenOf = <T extends Element>(parent: ParentNode, type: ElementType<T>): T[] => {
  const children = [...parent.children];
  const wrong = children.find((child) => !(child instanceof type));
  if (wrong) throw new Error(`Expected only ${type.name} children, found ${wrong.constructor.name}`);
  return children as T[];
};

/** The element an event happened on, or null if it was not an element (e.g. a text node or the window). */
export const eventElement = (event: Event): Element | null => (event.target instanceof Element ? event.target : null);
