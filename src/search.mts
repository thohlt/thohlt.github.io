import Fuse from "./fuse-7.5.0.min.mjs";
import type { FuseResult, FuseResultMatch, RangeTuple } from "./fuse-7.5.0.min.mjs";
import { required } from "./dom.mts";

/** One entry of Zola's search_index.en.json (index_format = "fuse_json"). */
interface IndexEntry {
  url: string;
  title: string;
  description: string | null;
  body: string;
}

type Key = "title" | "description" | "body";
type Range = [start: number, end: number];

interface Result {
  item: IndexEntry;
  score: number;
  matches: FuseResultMatch[];
}

const INDEX_URL = new URL("../search_index.en.json", import.meta.url);
const EXCERPT_BEFORE = 60;
const EXCERPT_AFTER = 80;

const input = required("#search-input", HTMLInputElement);
if (!input.form) throw new Error("#search-input must be inside a form");
const form = input.form;
const status = required(".search-status", HTMLElement);
const resultList = required(".search-results", HTMLOListElement);

const index: IndexEntry[] = await fetch(INDEX_URL).then((response) => response.json());
const fuse = new Fuse(index, {
  keys: [{ name: "title", weight: 3 }, { name: "description", weight: 2 }, "body"],
  includeMatches: true,
  includeScore: true,
  ignoreLocation: true,
  threshold: 0.35,
  minMatchCharLength: 2,
});

let queryWords: string[] = [];

const searchAllWords = ([firstWord, ...otherWords]: [string, ...string[]]): Result[] => {
  const resultsFor = (word: string) =>
    new Map(fuse.search(word).map((result): [number, FuseResult<IndexEntry>] => [result.refIndex, result]));
  const firstResults = resultsFor(firstWord);
  const resultsPerWord = [firstResults, ...otherWords.map(resultsFor)];

  return [...firstResults.values()].flatMap(({ item, refIndex }) => {
    const perWord = resultsPerWord.map((results) => results.get(refIndex));
    if (!perWord.every((result) => result !== undefined)) return [];
    return [{
      item,
      score: perWord.reduce((sum, result) => sum + (result.score ?? 0), 0),
      matches: perWord.flatMap((result) => result.matches ?? []),
    }];
  }).toSorted((a, b) => a.score - b.score);
};

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const isWordCharacter = (character: string | undefined) => /[\p{L}\p{N}]/u.test(character ?? "");

const exactRanges = (text: string): Range[] => queryWords.flatMap((word) =>
  [...text.matchAll(new RegExp(escapeRegExp(word), "giu"))].map((match): Range => [match.index, match.index + match[0].length]));

const wholeWordRanges = (text: string, fuzzyIndices: readonly RangeTuple[]): Range[] =>
  fuzzyIndices.filter(([start, end]) => end > start).map(([start, end]) => {
    while (isWordCharacter(text[start - 1])) start--;
    while (isWordCharacter(text[end + 1])) end++;
    return [start, end + 1];
  });

const mergeOverlapping = (ranges: Range[]) => ranges
  .toSorted((a, b) => a[0] - b[0])
  .reduce<Range[]>((merged, [start, end]) => {
    const previous = merged.at(-1);
    if (previous && start <= previous[1]) previous[1] = Math.max(previous[1], end);
    else merged.push([start, end]);
    return merged;
  }, []);

const highlightRanges = (text: string, fuzzyIndices: readonly RangeTuple[] = []) => {
  const exact = exactRanges(text);
  return mergeOverlapping(exact.length ? exact : wholeWordRanges(text, fuzzyIndices));
};

const highlight = (text: string, fuzzyIndices?: readonly RangeTuple[]) => {
  const nodes: (string | HTMLElement)[] = [];
  let last = 0;
  for (const [start, end] of highlightRanges(text, fuzzyIndices)) {
    nodes.push(text.slice(last, start), Object.assign(document.createElement("mark"), { textContent: text.slice(start, end) }));
    last = end;
  }
  nodes.push(text.slice(last));
  return nodes;
};

const excerpt = (body: string, fuzzyIndices: readonly RangeTuple[]) => {
  const [start = 0, end = 0] = highlightRanges(body, fuzzyIndices)[0] ?? [];
  const from = Math.max(0, body.lastIndexOf(" ", Math.max(0, start - EXCERPT_BEFORE)) + 1);
  const cut = body.indexOf(" ", end + EXCERPT_AFTER);
  const to = cut === -1 ? body.length : cut;
  const text = body.slice(from, to).replace(/\s+/g, " ");
  return [from > 0 ? "…" : "", ...highlight(text), to < body.length ? "…" : ""];
};

const pageKind = (url: string) => (/\/blog\/[^/]+\/?$/.test(new URL(url).pathname) ? "Blog post" : "Page");

const createElement = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  properties: Partial<HTMLElementTagNameMap[K]> = {},
  children: (string | Node)[] = [],
) => {
  const element = Object.assign(document.createElement(tag), properties);
  element.append(...children);
  return element;
};

const renderResult = ({ item, matches }: Result) => {
  const indicesFor = (key: Key) => matches.filter((match) => match.key === key).flatMap((match) => match.indices);
  const matched = (key: Key) => matches.some((match) => match.key === key);

  const result = createElement("li", {}, [
    createElement("span", { className: "search-kind", textContent: pageKind(item.url) }),
    createElement("h2", {}, [createElement("a", { href: item.url }, highlight(item.title, indicesFor("title")))]),
  ]);
  if (item.description) {
    result.append(createElement("p", {}, highlight(item.description, indicesFor("description"))));
  }
  if (matched("body") && !matched("title") && !matched("description")) {
    result.append(createElement("p", { className: "search-excerpt" }, excerpt(item.body, indicesFor("body"))));
  }
  return result;
};

const statusText = (query: string, count: number) => {
  if (!count) return `Nothing found for “${query}”. Try a shorter or different word.`;
  return `${count} ${count === 1 ? "result" : "results"} for “${query}”, best match first`;
};

const keepQueryInUrl = (query: string) => {
  const url = new URL(location.href);
  if (query) url.searchParams.set("q", query);
  else url.searchParams.delete("q");
  history.replaceState(null, "", url);
};

const isNotEmpty = <T,>(items: T[]): items is [T, ...T[]] => items.length > 0;

const render = () => {
  const query = input.value.trim().replace(/\s+/g, " ");
  keepQueryInUrl(query);

  if (!query) {
    status.textContent = "";
    resultList.replaceChildren();
    return;
  }

  queryWords = query.split(" ").filter((word) => word.length > 1);
  const results = isNotEmpty(queryWords) ? searchAllWords(queryWords) : [];
  status.textContent = statusText(query, results.length);
  resultList.replaceChildren(...results.map(renderResult));
};

form.addEventListener("submit", (event) => {
  event.preventDefault();
  resultList.querySelector("a")?.focus();
});
input.addEventListener("input", render);
input.value = new URLSearchParams(location.search).get("q") ?? "";
render();
