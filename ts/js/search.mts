import Fuse, { type FuseResultMatch, type RangeTuple } from "./fuse-7.5.0.min.mjs";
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

const input = document.getElementById("search-input") as HTMLInputElement;
const status = document.querySelector(".search-status")!;
const resultList = document.querySelector(".search-results")!;

const index = await fetch(INDEX_URL).then((response) => response.json() as Promise<Page[]>);
const fuse = new Fuse(index, {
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
  const matchesEveryWord = ({ refIndex }: { refIndex: number }) => resultsPerWord.every((results) => results.has(refIndex));

  return [...resultsPerWord[0]!.values()]
    .filter(matchesEveryWord)
    .map(({ item, refIndex }) => ({
      item,
      score: resultsPerWord.reduce((sum, results) => sum + results.get(refIndex)!.score!, 0),
      matches: resultsPerWord.flatMap((results) => results.get(refIndex)!.matches!),
    }))
    .sort((a, b) => a.score - b.score);
};

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const isWordCharacter = (character: string | undefined) => /[\p{L}\p{N}]/u.test(character ?? "");

const exactRanges = (text: string) => queryWords.flatMap((word) =>
  [...text.matchAll(new RegExp(escapeRegExp(word), "giu"))].map((match): RangeTuple => [match.index, match.index + match[0].length]));

const wholeWordRanges = (text: string, fuzzyIndices: Indices) => fuzzyIndices.filter(([start, end]) => end > start).map(([start, end]): RangeTuple => {
  while (isWordCharacter(text[start - 1])) start--;
  while (isWordCharacter(text[end + 1])) end++;
  return [start, end + 1];
});

const mergeOverlapping = (ranges: RangeTuple[]) => [...ranges]
  .sort((a, b) => a[0] - b[0])
  .reduce<RangeTuple[]>((merged, [start, end]) => {
    const previous = merged[merged.length - 1];
    if (previous && start <= previous[1]) previous[1] = Math.max(previous[1], end);
    else merged.push([start, end]);
    return merged;
  }, []);

const highlightRanges = (text: string, fuzzyIndices: Indices = []) => {
  const exact = exactRanges(text);
  return mergeOverlapping(exact.length ? exact : wholeWordRanges(text, fuzzyIndices));
};

const highlight = (text: string, fuzzyIndices?: Indices) => {
  const nodes: (string | Node)[] = [];
  let last = 0;
  for (const [start, end] of highlightRanges(text, fuzzyIndices)) {
    nodes.push(text.slice(last, start), Object.assign(document.createElement("mark"), { textContent: text.slice(start, end) }));
    last = end;
  }
  nodes.push(text.slice(last));
  return nodes;
};

const excerpt = (body: string, fuzzyIndices: Indices) => {
  const [start = 0, end = 0] = highlightRanges(body, fuzzyIndices)[0] ?? [];
  const from = Math.max(0, body.lastIndexOf(" ", Math.max(0, start - EXCERPT_BEFORE)) + 1);
  const cut = body.indexOf(" ", end + EXCERPT_AFTER);
  const to = cut === -1 ? body.length : cut;
  const text = body.slice(from, to).replace(/\s+/g, " ");
  return [from > 0 ? "…" : "", ...highlight(text), to < body.length ? "…" : ""];
};

const pageKind = (path: string) => (/\/blog\/[^/]+\/?$/.test(path) ? "Blog post" : "Page");

const createElement = <Tag extends keyof HTMLElementTagNameMap>(tag: Tag, properties: Partial<HTMLElementTagNameMap[Tag]> = {}, children: (string | Node)[] = []) => {
  const element = Object.assign(document.createElement(tag), properties);
  element.append(...children);
  return element;
};

const renderResult = ({ item, matches }: Result) => {
  const indicesFor = (key: keyof Page) => matches.filter((match) => match.key === key).flatMap((match) => match.indices);
  const matched = (key: keyof Page) => matches.some((match) => match.key === key);

  // The index holds full addresses, which are wrong when the site runs somewhere else.
  const path = new URL(item.url, location.href).pathname;
  const result = createElement("li", {}, [
    createElement("span", { className: "search-kind", textContent: pageKind(path) }),
    createElement("h2", {}, [createElement("a", { href: path }, highlight(item.title, indicesFor("title")))]),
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

const render = () => {
  const query = input.value.trim().replace(/\s+/g, " ");
  keepQueryInUrl(query);

  if (!query) {
    status.textContent = "";
    resultList.replaceChildren();
    return;
  }

  queryWords = query.split(" ").filter((word) => word.length > 1);
  const results = queryWords.length ? searchAllWords(queryWords) : [];
  status.textContent = statusText(query, results.length);
  resultList.replaceChildren(...results.map(renderResult));
};

input.form!.addEventListener("submit", (event) => {
  event.preventDefault();
  resultList.querySelector("a")?.focus();
});
input.addEventListener("input", () => animateListChange(resultList, render, (result) => result.querySelector("a")!.href));
// Keeps what was typed while this module was loading.
input.value ||= new URLSearchParams(location.search).get("q") ?? "";
render();
