type Kind<Type extends Element> = new () => Type;

// What the templates promise. If it is missing, the error says what.
export const find = <Type extends Element>(kind: Kind<Type>, selector: string, parent: ParentNode = document): Type => {
  const element = parent.querySelector(selector);
  if (element instanceof kind) return element;
  throw new TypeError(`No ${kind.name} for ${selector}`);
};

export const findAll = <Type extends Element>(kind: Kind<Type>, selector: string, parent: ParentNode = document): Type[] => (
  [...parent.querySelectorAll(selector)].filter((element): element is Type => element instanceof kind)
);

// What an event happened on, or the closest match around it.
export const findAround = <Type extends Element>(kind: Kind<Type>, { target }: Event, selector: string): Type | undefined => {
  const element = target instanceof Element ? target.closest(selector) : null;
  return element instanceof kind ? element : undefined;
};
