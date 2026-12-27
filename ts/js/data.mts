// Reads data from outside the scripts. If it is not what the script expects, the error says so here, not somewhere later.

export const valueIn = (data: unknown, name: string): unknown => (typeof data === "object" && data ? Reflect.get(data, name) : undefined);

export const optionalTextIn = (data: unknown, name: string): string | undefined => {
  const value = valueIn(data, name) ?? undefined;
  if (value === undefined || typeof value === "string") return value;
  throw new TypeError(`${name} is not a text`);
};

export const textIn = (data: unknown, name: string): string => {
  const text = optionalTextIn(data, name);
  if (text === undefined) throw new TypeError(`${name} is missing`);
  return text;
};

export const numberIn = (data: unknown, name: string): number => {
  const value = valueIn(data, name);
  if (typeof value === "number") return value;
  throw new TypeError(`${name} is not a number`);
};

export const listOf = <Item,>(data: unknown, read: (item: unknown) => Item): Item[] => {
  if (Array.isArray(data)) return data.map((item: unknown) => read(item));
  throw new TypeError("Not a list");
};
