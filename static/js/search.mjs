import Fuse from "./fuse-7.5.0.min.mjs";

const INDEX_URL = new URL("../search_index.en.json", import.meta.url);
const EXCERPT_BEFORE = 60;
const EXCERPT_AFTER = 80;
const ANNOUNCE_DELAY_MS = 500;

const input = document.getElementById("search-input");
const status = document.querySelector(".search-status");
const resultList = document.querySelector(".search-results");

// Set up the form before the index loads: keep what was typed while it loads,
// and never let Enter fall through to the no-JS DuckDuckGo search.
input.value ||= new URLSearchParams(location.search).get("q") ?? "";
input.form.addEventListener("submit", (event) => {
  event.preventDefault();
  resultList.querySelector("a")?.focus();
});

const loadIndex = async () => {
  const response = await fetch(INDEX_URL);
  if (!response.ok) throw new Error(`Search index: HTTP ${response.status}`);
  return response.json();
};

let index;
try {
  index = await loadIndex();
} catch (error) {
  status.textContent = "The search could not be loaded. Reload the page to try again.";
  throw error;
}

const fuse = new Fuse(index, {
  keys: [{ name: "title", weight: 3 }, { name: "description", weight: 2 }, "body"],
  includeMatches: true,
  includeScore: true,
  ignoreLocation: true,
  threshold: 0.35,
  minMatchCharLength: 2,
});

let queryWords = [];

const searchAllWords = (words) => {
  const resultsPerWord = words.map((word) => new Map(fuse.search(word).map((result) => [result.refIndex, result])));
  const matchesEveryWord = ({ refIndex }) => resultsPerWord.every((results) => results.has(refIndex));

  return [...resultsPerWord[0].values()]
    .filter(matchesEveryWord)
    .map(({ item, refIndex }) => ({
      item,
      score: resultsPerWord.reduce((sum, results) => sum + results.get(refIndex).score, 0),
      matches: resultsPerWord.flatMap((results) => results.get(refIndex).matches),
    }))
    .toSorted((a, b) => a.score - b.score);
};

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const isWordCharacter = (character) => /[\p{L}\p{N}]/u.test(character ?? "");

const exactRanges = (text) => queryWords.flatMap((word) =>
  [...text.matchAll(new RegExp(escapeRegExp(word), "giu"))].map((match) => [match.index, match.index + match[0].length]));

const wholeWordRanges = (text, fuzzyIndices) => fuzzyIndices.filter(([start, end]) => end > start).map(([start, end]) => {
  while (isWordCharacter(text[start - 1])) start--;
  while (isWordCharacter(text[end + 1])) end++;
  return [start, end + 1];
});

const mergeOverlapping = (ranges) => ranges
  .toSorted((a, b) => a[0] - b[0])
  .reduce((merged, [start, end]) => {
    const previous = merged.at(-1);
    if (previous && start <= previous[1]) previous[1] = Math.max(previous[1], end);
    else merged.push([start, end]);
    return merged;
  }, []);

const highlightRanges = (text, fuzzyIndices = []) => {
  const exact = exactRanges(text);
  return mergeOverlapping(exact.length ? exact : wholeWordRanges(text, fuzzyIndices));
};

const highlight = (text, fuzzyIndices) => {
  const nodes = [];
  let last = 0;
  for (const [start, end] of highlightRanges(text, fuzzyIndices)) {
    nodes.push(text.slice(last, start), Object.assign(document.createElement("mark"), { textContent: text.slice(start, end) }));
    last = end;
  }
  nodes.push(text.slice(last));
  return nodes;
};

const excerpt = (body, fuzzyIndices) => {
  const [start = 0, end = 0] = highlightRanges(body, fuzzyIndices)[0] ?? [];
  const from = Math.max(0, body.lastIndexOf(" ", Math.max(0, start - EXCERPT_BEFORE)) + 1);
  const cut = body.indexOf(" ", end + EXCERPT_AFTER);
  const to = cut === -1 ? body.length : cut;
  const text = body.slice(from, to).replace(/\s+/g, " ");
  return [from > 0 ? "…" : "", ...highlight(text), to < body.length ? "…" : ""];
};

const pageKind = (url) => (/\/blog\/[^/]+\/?$/.test(new URL(url).pathname) ? "Blog post" : "Page");

const createElement = (tag, properties = {}, children = []) => {
  const element = Object.assign(document.createElement(tag), properties);
  element.append(...children);
  return element;
};

const renderResult = ({ item, matches }) => {
  const indicesFor = (key) => matches.filter((match) => match.key === key).flatMap((match) => match.indices);
  const matched = (key) => matches.some((match) => match.key === key);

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

const statusText = (query, count) => {
  if (!count) return `Nothing found for “${query}”. Try a shorter or different word.`;
  return `${count} ${count === 1 ? "result" : "results"} for “${query}”, best match first`;
};

const keepQueryInUrl = (query) => {
  const url = new URL(location.href);
  if (query) url.searchParams.set("q", query);
  else url.searchParams.delete("q");
  history.replaceState(null, "", url);
};

let announcement;

const render = () => {
  const query = input.value.trim().replace(/\s+/g, " ");
  keepQueryInUrl(query);

  clearTimeout(announcement);
  if (!query) {
    status.textContent = "";
    resultList.replaceChildren();
    return;
  }

  queryWords = query.split(" ").filter((word) => word.length > 1);
  const results = queryWords.length ? searchAllWords(queryWords) : [];
  // Announce the count once typing pauses, not after every key.
  announcement = setTimeout(() => {
    status.textContent = statusText(query, results.length);
  }, ANNOUNCE_DELAY_MS);
  resultList.replaceChildren(...results.map(renderResult));
};

input.addEventListener("input", render);
render();
