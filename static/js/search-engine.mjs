// Word search with typo tolerance. Works without a browser, so it can be tried in Node:
// createSearch(pages)("nixos instalation")

const FIELD_WEIGHTS = { title: 10, description: 4, body: 2, extra: 1 };
const QUALITY = { exact: 1, prefix: 0.8, stem: 0.6, typo: 0.5, inside: 0.3 };
const PHRASE_BONUS = 0.5;
// Partial results below this share of the best score are left out.
const PARTIAL_CUTOFF = 0.2;

const SYNONYMS = { mail: "email", mails: "email", picture: "photo", pictures: "photo", impressum: "legal" };

const STOP_WORDS = new Set(("a an and are as at be by can do does for from how i in is it my of on or that the this to "
  + "was what when where which who why will with you your").split(" "));

const WORD = /[\p{L}\p{N}]+(?:['’]\p{L}+)*/gu;
const CAMEL_CASE_PART = /\p{Lu}+(?!\p{Ll})|\p{Lu}?\p{Ll}+/gu;

const fold = (text) => text.normalize("NFKD").replace(/[\p{M}'’]/gu, "").toLowerCase().replace(/ß/g, "ss");

const stem = (word) => {
  const [, long, short] = /^(?:(.{5,})(?:ations?|ions?|ies|es)|(.{4,})(?:ings?|ed|s))$/.exec(word) ?? [];
  return long ?? short;
};

const maxTypos = (word) => {
  if (word.length < 4 || /\d/.test(word)) return 0;
  return word.length < 8 ? 1 : 2;
};

// Edits (insert, delete, replace, swap neighbours) that turn the word into the whole term, and into its closest prefix.
const countTypos = (word, term) => {
  let beforePrevious = [];
  let previous = Array.from({ length: word.length + 1 }, (_, index) => index);
  let prefix = previous[word.length];

  for (let row = 1; row <= term.length; row++) {
    const current = [row];
    for (let column = 1; column <= word.length; column++) {
      const same = term[row - 1] === word[column - 1];
      current[column] = Math.min(previous[column] + 1, current[column - 1] + 1, previous[column - 1] + (same ? 0 : 1));
      if (row > 1 && column > 1 && term[row - 1] === word[column - 2] && term[row - 2] === word[column - 1]) {
        current[column] = Math.min(current[column], beforePrevious[column - 2] + 1);
      }
    }
    prefix = Math.min(prefix, current[word.length]);
    beforePrevious = previous;
    previous = current;
  }
  return { whole: previous[word.length], prefix };
};

// Every term with the places it occurs. "NixOS" is also found as "os", and "Spring Boot" as "springboot".
const buildVocabulary = (pages) => {
  const vocabulary = new Map();
  const add = (term, place) => {
    if (!vocabulary.has(term)) vocabulary.set(term, []);
    vocabulary.get(term).push(place);
  };

  pages.forEach((page, pageIndex) => Object.keys(FIELD_WEIGHTS).forEach((field) => {
    const text = page[field] ?? "";
    let previous;
    [...text.matchAll(WORD)].forEach(({ 0: original, index: start }, position) => {
      const term = fold(original);
      const place = { pageIndex, field, position, start, end: start + original.length };
      add(term, place);

      for (const { 0: part, index } of original.matchAll(CAMEL_CASE_PART)) {
        if (index > 0 && part.length > 1) {
          add(fold(part), { ...place, start: start + index, end: start + index + part.length });
        }
      }
      if (previous && start - previous.end === 1) {
        add(previous.term + term, { ...place, position: position - 1, start: previous.start, joinedAfter: previous.term.length });
      }
      previous = { term, start, end: place.end };
    });
  }));
  return vocabulary;
};

export const createSearch = (pages) => {
  const vocabulary = buildVocabulary(pages);

  // Each match is a place with a quality; prefix matches cover only the typed letters.
  const literalMatches = (word, { prefixes = true } = {}) => {
    const root = prefixes ? stem(word) : undefined;
    const matches = [];
    for (const [term, places] of vocabulary) {
      const exact = term === word;
      const prefix = prefixes && term.startsWith(word);
      if (!exact && !prefix && !(root && term.startsWith(root))) continue;

      for (const place of places) {
        const { start, end, joinedAfter } = place;
        if (exact) {
          matches.push({ ...place, quality: QUALITY.exact });
        } else if (joinedAfter) {
          // "their" is not a match for "the irregular", but "springbo" is one for "Spring Boot".
          if (prefix && joinedAfter > 3 && word.length > joinedAfter + 1) matches.push({ ...place, quality: QUALITY.prefix });
        } else if (prefix) {
          matches.push({ ...place, end: end - start === term.length ? start + word.length : end, quality: QUALITY.prefix });
        } else {
          matches.push({ ...place, quality: QUALITY.stem });
        }
      }
    }
    return matches;
  };

  const typoMatches = (word) => {
    let fewest = maxTypos(word);
    if (!fewest) return [];

    let found = [];
    for (const [term, places] of vocabulary) {
      if (term.length < word.length - fewest || (word.length === 4 && term[0] !== word[0])) continue;
      const typos = countTypos(word, term);
      // Short words resemble the start of too many others.
      const count = word.length === 4 ? typos.whole : typos.prefix;
      if (count === 0 || count > fewest) continue;

      if (count < fewest) found = [];
      fewest = count;
      const quality = QUALITY.typo / count * (typos.whole === count ? 1 : 0.8);
      for (const place of places) {
        if (!place.joinedAfter || typos.whole === count) found.push({ ...place, quality, similar: true });
      }
    }
    return found;
  };

  const insideMatches = (word) => (word.length < 4 ? [] : [...vocabulary]
    .filter(([term]) => term.includes(word))
    .flatMap(([, places]) => places.filter((place) => !place.joinedAfter))
    .map((place) => ({ ...place, quality: QUALITY.inside })));

  const firstNonEmpty = (...searches) => {
    for (const search of searches) {
      const matches = search();
      if (matches.length) return matches;
    }
    return [];
  };

  const rank = (matchesPerWord) => {
    const results = new Map();
    matchesPerWord.forEach((matches, wordIndex) => matches.forEach((match) => {
      if (!results.has(match.pageIndex)) results.set(match.pageIndex, matchesPerWord.map(() => []));
      results.get(match.pageIndex)[wordIndex].push(match);
    }));

    return [...results].map(([pageIndex, pageMatches]) => {
      let score = 0;
      pageMatches.forEach((matches, wordIndex) => Object.keys(FIELD_WEIGHTS).forEach((field) => {
        const inField = matches.filter((match) => match.field === field);
        if (!inField.length) return;

        const best = Math.max(...inField.map((match) => match.quality));
        const nextPositions = new Set((pageMatches[wordIndex + 1] ?? [])
          .filter((match) => match.field === field)
          .map((match) => match.position));
        const phrase = inField.some((match) => nextPositions.has(match.position + 1));
        const repeated = Math.min(inField.length, 10) / 20;
        score += FIELD_WEIGHTS[field] * best * (1 + repeated + (phrase ? PHRASE_BONUS : 0));
      }));

      return {
        page: pages[pageIndex],
        score,
        matchedWords: pageMatches.filter((matches) => matches.length).length,
        matches: pageMatches.flatMap((matches, wordIndex) => matches.map((match) => ({ ...match, wordIndex }))),
      };
    }).sort((a, b) => b.score - a.score);
  };

  // Results have every word. Only if no page does, the search gets more tolerant step by step.
  return (query) => {
    const allWords = [...query.matchAll(WORD)].map(([word]) => fold(word));
    const isImportant = (word) => !STOP_WORDS.has(word);
    const onlyStopWords = !allWords.some(isImportant);
    const positions = allWords.map((_, index) => index).filter((index) => onlyStopWords || isImportant(allWords[index]));
    const words = positions.map((index) => allWords[index]);

    const literal = positions.map((index) => {
      const word = allWords[index];
      // "nix os" also finds "nixos".
      const joined = [allWords[index - 1] && allWords[index - 1] + word, allWords[index + 1] && word + allWords[index + 1]];
      return [
        ...literalMatches(word, { prefixes: word.length > 1 || allWords.length === 1 }),
        ...(SYNONYMS[word] ? literalMatches(SYNONYMS[word]).map((match) => ({ ...match, quality: QUALITY.stem })) : []),
        ...joined.filter(Boolean).flatMap((pair) => literalMatches(pair, { prefixes: false })),
      ];
    });
    const finish = (results, partial) => ({
      results,
      partial,
      similar: results.length > 0 && results.every(({ matches }) => matches.some((match) => match.similar)),
    });

    const corrected = words.map((word, index) =>
      firstNonEmpty(() => literal[index], () => typoMatches(word), () => insideMatches(word)));
    const strict = rank(corrected).filter((result) => result.matchedWords === words.length);
    if (strict.length) return finish(strict, false);

    const tolerant = rank(words.map((word, index) => [...literal[index], ...typoMatches(word)]))
      .filter((result) => result.matchedWords === words.length);
    if (tolerant.length) return finish(tolerant, false);

    const some = rank(corrected);
    return finish(some.filter(({ score }) => score >= some[0].score * PARTIAL_CUTOFF), some.length > 0);
  };
};
