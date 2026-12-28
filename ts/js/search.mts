import { listOf, optionalTextIn, textIn } from "./data.mjs";
import { find } from "./elements.mjs";
import Fuse, { type FuseResult, type FuseResultMatch, type RangeTuple } from "./fuse-7.5.0.min.mjs";
import { animateListChange } from "./motion.mjs";

interface Page {
  url: string;
  title: string;
  description: string;
  body: string;
}

interface Result {
  item: Page;
  score: number;
  matches: FuseResultMatch[];
}

type Indices = readonly RangeTuple[];

const INDEX_URL = new URL("../search_index.en.json", import.meta.url);
const EXCERPT_BEFORE = 60;
const EXCERPT_AFTER = 80;

const input = find(HTMLInputElement, "#search-input");
const status = find(HTMLElement, ".search-status");
const resultList = find(HTMLElement, ".search-results");

// Zola writes the index.
const pageFrom = (data: unknown): Page => ({
  url: textIn(data, "url"),
  title: textIn(data, "title"),
  description: optionalTextIn(data, "description") ?? "",
  body: textIn(data, "body"),
});

const fuse = new Fuse<Page>([], {
  keys: [{ name: "title", weight: 3 }, { name: "description", weight: 2 }, "body"],
  includeMatches: true,
  includeScore: true,
  ignoreLocation: true,
  threshold: 0.35,
  minMatchCharLength: 2,
});

let queryWords: string[] = [];

const searchAllWords = (words: string[]): Result[] => {
  const resultsPerWord = words.map((word) => new Map(fuse.search(word).map((result) => [result.refIndex, result])));
  const [firstWord = new Map<number, FuseResult<Page>>()] = resultsPerWord;

  return [...firstWord.values()]
    .map(({ item, refIndex }) => ({ item, results: resultsPerWord.map((results) => results.get(refIndex)).filter((result) => result !== undefined) }))
    .filter(({ results }) => results.length === words.length)
    .map(({ item, results }) => ({
      item,
      score: results.reduce((sum, { score = 0 }) => sum + score, 0),
      matches: results.flatMap(({ matches = [] }) => matches),
    }))
    .toSorted((a, b) => a.score - b.score);
};

const escapeRegExp = (text: string): string => text.replaceAll(/[.*+?^${}()|[\]\\]/gu, "\\$&");
const isWordCharacter = (character: string | undefined): boolean => /[\p{L}\p{N}]/u.test(character ?? "");

const exactRanges = (text: string): RangeTuple[] => queryWords.flatMap((word) =>
  [...text.matchAll(new RegExp(escapeRegExp(word), "giu"))].map((match): RangeTuple => [match.index, match.index + match[0].length]));

const wholeWordRanges = (text: string, fuzzyIndices: Indices): RangeTuple[] => fuzzyIndices.filter(([start, end]) => end > start).map(([first, last]): RangeTuple => {
  let start = first;
  let end = last;
  while (isWordCharacter(text[start - 1])) start--;
  while (isWordCharacter(text[end + 1])) end++;
  return [start, end + 1];
});

const mergeOverlapping = (ranges: RangeTuple[]): RangeTuple[] => ranges
  .toSorted((a, b) => a[0] - b[0])
  .reduce<RangeTuple[]>((merged, [start, end]) => {
    const previous = merged.at(-1);
    if (previous && start <= previous[1]) previous[1] = Math.max(previous[1], end);
    else merged.push([start, end]);
    return merged;
  }, []);

const highlightRanges = (text: string, fuzzyIndices: Indices = []): RangeTuple[] => {
  const exact = exactRanges(text);
  return mergeOverlapping(exact.length > 0 ? exact : wholeWordRanges(text, fuzzyIndices));
};

const highlight = (text: string, fuzzyIndices?: Indices): (string | Node)[] => {
  const nodes: (string | Node)[] = [];
  let last = 0;
  for (const [start, end] of highlightRanges(text, fuzzyIndices)) {
    nodes.push(text.slice(last, start), Object.assign(document.createElement("mark"), { textContent: text.slice(start, end) }));
    last = end;
  }
  nodes.push(text.slice(last));
  return nodes;
};

const excerpt = (body: string, fuzzyIndices: Indices): (string | Node)[] => {
  const [start = 0, end = 0] = highlightRanges(body, fuzzyIndices)[0] ?? [];
  const from = Math.max(0, body.lastIndexOf(" ", Math.max(0, start - EXCERPT_BEFORE)) + 1);
  const cut = body.indexOf(" ", end + EXCERPT_AFTER);
  const to = cut === -1 ? body.length : cut;
  const text = body.slice(from, to).replaceAll(/\s+/gu, " ");
  return [from > 0 ? "…" : "", ...highlight(text), to < body.length ? "…" : ""];
};

const pageKind = (path: string): "Blog post" | "Page" => (/\/blog\/[^/]+\/?$/u.test(path) ? "Blog post" : "Page");

const createElement = <Tag extends keyof HTMLElementTagNameMap>(tag: Tag, properties: Partial<HTMLElementTagNameMap[Tag]> = {}, children: (string | Node)[] = []): HTMLElementTagNameMap[Tag] => {
  const element = Object.assign(document.createElement(tag), properties);
  element.append(...children);
  return element;
};

const renderResult = ({ item, matches }: Result): HTMLLIElement => {
  const indicesFor = (key: keyof Page): RangeTuple[] => matches.filter((match) => match.key === key).flatMap((match) => match.indices);
  const matched = (key: keyof Page): boolean => matches.some((match) => match.key === key);

  // The index holds full addresses, which are wrong when the site runs somewhere else.
  const path = new URL(item.url, location.href).pathname;
  const result = createElement("li", {}, [
    createElement("span", { className: "search-kind", textContent: pageKind(path) }),
    createElement("h2", {}, [createElement("a", { href: path }, highlight(item.title, indicesFor("title")))]),
  ]);
  if (item.description !== "") {
    result.append(createElement("p", {}, highlight(item.description, indicesFor("description"))));
  }
  if (matched("body") && !matched("title") && !matched("description")) {
    result.append(createElement("p", { className: "search-excerpt" }, excerpt(item.body, indicesFor("body"))));
  }
  return result;
};

const statusText = (query: string, count: number): string => {
  if (count === 0) return `Nothing found for “${query}”. Try a shorter or different word.`;
  return `${count} ${count === 1 ? "result" : "results"} for “${query}”, best match first`;
};

const keepQueryInUrl = (query: string): void => {
  const url = new URL(location.href);
  if (query === "") url.searchParams.delete("q");
  else url.searchParams.set("q", query);
  history.replaceState(null, "", url);
};

const render = (): void => {
  const query = input.value.trim().replaceAll(/\s+/gu, " ");
  keepQueryInUrl(query);

  if (query === "") {
    status.textContent = "";
    resultList.replaceChildren();
    return;
  }

  queryWords = query.split(" ").filter((word) => word.length > 1);
  const results = queryWords.length > 0 ? searchAllWords(queryWords) : [];
  status.textContent = statusText(query, results.length);
  resultList.replaceChildren(...results.map(renderResult));
};

const start = async (): Promise<void> => {
  const index: unknown = await (await fetch(INDEX_URL)).json();
  fuse.setCollection(listOf(index, pageFrom));
  input.form?.addEventListener("submit", (event) => {
    event.preventDefault();
    resultList.querySelector("a")?.focus();
  });
  input.addEventListener("input", () => { animateListChange(resultList, render, (result) => result.querySelector("a")?.href); });
  // Keeps what was typed while this module was loading.
  input.value ||= new URLSearchParams(location.search).get("q") ?? "";
  render();
};

void start();
