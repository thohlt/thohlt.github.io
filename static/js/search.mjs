// Imported by the address of its preload, which changes with the file, so an old copy never meets a new page.
const { createSearch } = await import(document.getElementById("search-engine").href);

const INDEX_URL = new URL("../search_index.en.json", import.meta.url);
const EXCERPT_BEFORE = 60;
const EXCERPT_AFTER = 80;

const input = document.getElementById("search-input");
const status = document.querySelector(".search-status");
const resultList = document.querySelector(".search-results");

// Text that Zola leaves out of its index: code blocks and photo captions.
const extraTexts = JSON.parse(document.getElementById("search-extra").textContent);

const ENTITIES = { "&nbsp;": " ", "&lt;": "<", "&gt;": ">", "&quot;": "\"", "&amp;": "&" };
const plainText = (text) => (text ?? "").replace(/&(?:nbsp|lt|gt|quot|amp);/g, (entity) => ENTITIES[entity]).replace(/\s+/g, " ");

const index = await fetch(INDEX_URL).then((response) => response.json());
const search = createSearch(index.map(({ url, title, description, body }) => ({
  url,
  title: title ?? "",
  description: description ?? "",
  body: plainText(body),
  extra: plainText(extraTexts[url]?.join(" ")),
})));

const mergeOverlapping = (ranges) => [...ranges]
  .sort((a, b) => a[0] - b[0])
  .reduce((merged, [start, end]) => {
    const previous = merged[merged.length - 1];
    if (previous && start <= previous[1]) previous[1] = Math.max(previous[1], end);
    else merged.push([start, end]);
    return merged;
  }, []);

const highlight = (text, matches) => {
  const nodes = [];
  let last = 0;
  for (const [start, end] of mergeOverlapping(matches.map((match) => [match.start, match.end]))) {
    nodes.push(text.slice(last, start), Object.assign(document.createElement("mark"), { textContent: text.slice(start, end) }));
    last = end;
  }
  nodes.push(text.slice(last));
  return nodes;
};

// The match with the most different and best matching words right after it.
const excerptStart = (matches) => {
  const quality = (first) => {
    const best = [];
    for (const { start, wordIndex, quality } of matches) {
      if (start >= first.start && start <= first.start + EXCERPT_AFTER) best[wordIndex] = Math.max(best[wordIndex] ?? 0, quality);
    }
    return best.reduce((sum, value) => sum + value, 0);
  };
  return matches
    .map((match) => ({ match, quality: quality(match) }))
    .reduce((best, candidate) => (candidate.quality > best.quality ? candidate : best)).match;
};

const excerpt = (text, matches, wantedMatches) => {
  const { start, end } = excerptStart(wantedMatches);
  const from = start <= EXCERPT_BEFORE ? 0 : text.lastIndexOf(" ", start - EXCERPT_BEFORE) + 1;
  const cut = text.indexOf(" ", end + EXCERPT_AFTER);
  const to = cut === -1 ? text.length : cut;
  const visible = matches
    .filter((match) => match.start >= from && match.end <= to)
    .map((match) => ({ start: match.start - from, end: match.end - from }));
  return [from > 0 ? "…" : "", ...highlight(text.slice(from, to), visible), to < text.length ? "…" : ""];
};

const pageKind = (url) => (/\/blog\/[^/]+\/?$/.test(new URL(url).pathname) ? "Blog post" : "Page");

const createElement = (tag, properties = {}, children = []) => {
  const element = Object.assign(document.createElement(tag), properties);
  element.append(...children);
  return element;
};

const renderResult = ({ page, matches }) => {
  const matchesIn = (...fields) => matches.filter((match) => fields.includes(match.field));

  const result = createElement("li", {}, [
    createElement("span", { className: "search-kind", textContent: pageKind(page.url) }),
    createElement("h2", {}, [createElement("a", { href: page.url }, highlight(page.title, matchesIn("title")))]),
  ]);
  if (page.description) {
    result.append(createElement("p", {}, highlight(page.description, matchesIn("description"))));
  }

  // An excerpt only for words that the title and description do not show.
  const shownWords = new Set(matchesIn("title", "description").map((match) => match.wordIndex));
  const missingIn = (field) => matchesIn(field).filter((match) => !shownWords.has(match.wordIndex));
  const field = ["body", "extra"].find((name) => missingIn(name).length);
  if (field) {
    result.append(createElement("p", { className: "search-excerpt" }, excerpt(page[field], matchesIn(field), missingIn(field))));
  }
  return result;
};

const statusText = (query, { results, partial, similar }) => {
  const count = `${results.length} ${results.length === 1 ? "result" : "results"}`;
  if (!results.length) return `Nothing found for “${query}”. Try a shorter or different word.`;
  if (partial) return `No page has all words of “${query}”. ${count} with some of them, best match first`;
  if (similar) return `No exact match for “${query}”. ${count} with similar words, best match first`;
  return `${count} for “${query}”, best match first`;
};

const keepQueryInUrl = (query) => {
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

  const found = search(query);
  status.textContent = statusText(query, found);
  resultList.replaceChildren(...found.results.map(renderResult));
};

input.form.addEventListener("submit", (event) => {
  event.preventDefault();
  resultList.querySelector("a")?.focus();
});
input.addEventListener("input", render);
// Keeps what was typed while this module was loading.
input.value ||= new URLSearchParams(location.search).get("q") ?? "";
render();
