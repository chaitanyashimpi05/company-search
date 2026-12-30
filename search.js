// Finds a company by name, old name or company number, even with a small spelling mistake.
// It needs no libraries, so the same file runs on the web page and in the tests.

const COLUMNS = 'company_number,name,old_name,state,incorporated,status,paid_up_capital_inr';
const NO_MATCH = Infinity;

// Most names contain these words, so they never rule a company out. They only affect the order.
const COMMON_WORDS = new Map([
  ['india', 'india'],
  ['private', 'private'],
  ['pvt', 'private'],
  ['limited', 'limited'],
  ['ltd', 'limited'],
]);
const IGNORED_WORDS = new Set(['the', 'and', 'company', 'co']);

export function parseCompanies(csv) {
  const [header, ...rows] = csv.replace(/^\uFEFF/, '').trim().split(/\r?\n/);
  if (header !== COLUMNS) throw new Error(`The company list has unexpected columns: ${header}`);

  return rows.map((row, index) => {
    const cells = row.split(',');
    if (cells.length !== 7) {
      throw new Error(`Line ${index + 2} of the company list has ${cells.length} columns instead of 7`);
    }
    const [number, name, oldName, state, incorporated, status, capital] = cells;
    return { number, name, oldName, state, incorporated, status, capital: Number(capital) };
  });
}

// Returns search(text), which gives a list of { company, matchedOn, mistakes }, best match first.
// matchedOn is 'name', 'old name' or 'company number'. mistakes is 0 when the spelling was right.
export function createSearch(companies) {
  const names = companies.flatMap((company) => [
    describeName(company, 'name', company.name),
    ...(company.oldName ? [describeName(company, 'old name', company.oldName)] : []),
  ]);
  const mostWords = Math.max(...names.map((name) => name.words.length));
  const singleWords = new Set(names.flatMap((name) => [...name.words, ...name.common]));
  const joinedNames = new Set(names.map((name) => name.joined));

  function searchNumbers(text) {
    const typed = text.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const fullNumber = typed.match(/[LU]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}/); // may sit inside pasted text
    const wanted = fullNumber ? fullNumber[0] : typed;

    const hasIt = companies.some(({ number }) => number.includes(wanted));
    return companies.map((company) => {
      const { number } = company;
      const mistakes = hasIt ? (number.includes(wanted) ? 0 : NO_MATCH) : numberMistakes(wanted, number);
      const atAnEnd = number.startsWith(wanted) || number.endsWith(wanted);
      return { company, matchedOn: 'company number', text: company.name, rank: [mistakes, atAnEnd ? 0 : 1] };
    });
  }

  function searchNames(text) {
    const typed = toWords(text);
    const typedCommon = typed.filter((word) => COMMON_WORDS.has(word));
    const typedWords = typed.filter((word) => !COMMON_WORDS.has(word));
    if (typed.length === 0 || typedWords.length > 2 * mostWords) return []; // too long to be a name in the list
    if (typedWords.length === 0) {
      return names
        .filter((name) => typedCommon.every((word) => name.common.includes(word)))
        .map((name) => ({ ...name, rank: rankName(name, typedCommon, 0, 0, false) }));
    }

    // A single word may be a whole name typed without spaces, like "manthaninfra".
    const listWords = typedWords.length === 1 ? [...singleWords, ...joinedNames] : [...singleWords];
    const readings = waysToRead(typedWords).map((words) => words.map((word) => findInList(word, listWords)));
    return names.flatMap((name) =>
      readings.map((reading) => ({ ...name, rank: matchName(name, reading, typedCommon) })),
    );
  }

  return function search(text) {
    const isMatch = (match) => match.rank[0] !== NO_MATCH;
    let matches = /\d/.test(text) ? searchNumbers(text).filter(isMatch) : [];
    if (matches.length === 0) matches = searchNames(text).filter(isMatch);

    // When something matches without a mistake, close spellings would only be noise.
    const correct = matches.filter((match) => match.rank[0] === 0);
    if (correct.length > 0) matches = correct;

    const shown = new Set();
    return matches
      .sort(byBestMatch)
      .filter(({ company }) => !shown.has(company) && shown.add(company))
      .map(({ company, matchedOn, rank }) => ({ company, matchedOn, mistakes: rank[0] }));
  };
}

function toWords(text) {
  return text
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/\bm\/s\b/g, ' ')
    .split(/[^a-z0-9]+/)
    .filter((word) => word && !IGNORED_WORDS.has(word))
    .map((word) => COMMON_WORDS.get(word) ?? word);
}

function describeName(company, matchedOn, text) {
  const all = toWords(text);
  const words = all.filter((word) => !COMMON_WORDS.has(word));
  const common = all.filter((word) => COMMON_WORDS.has(word));
  return { company, matchedOn, text, words, joined: words.join(''), common };
}

// People split words, so neighbours are also joined: "Blue Peak Infra" is read as "BluePeak Infra" too.
function waysToRead(words) {
  if (words.length < 2) return [words];
  const [first, second, ...rest] = words;
  return [
    ...waysToRead([second, ...rest]).map((others) => [first, ...others]),
    ...waysToRead(rest).map((others) => [first + second, ...others]),
  ];
}

function findInList(typed, listWords) {
  const found = new Map();
  for (const word of listWords) {
    const mistakes = wordMistakes(typed, word);
    if (mistakes !== NO_MATCH) found.set(word, mistakes);
  }
  return found;
}

// Every typed word must match a word in the name, and at least one must be a main word.
function matchName(name, reading, typedCommon) {
  const fewest = (found, words) => Math.min(NO_MATCH, ...words.map((word) => found.get(word) ?? NO_MATCH));
  const mainWords = [...name.words, name.joined];
  let mistakes = 0;
  let onlyCommon = 0;
  for (const found of reading) {
    const main = fewest(found, mainWords);
    const common = fewest(found, name.common);
    mistakes += Math.min(main, common);
    if (mistakes === NO_MATCH) return [NO_MATCH];
    if (common < main) onlyCommon += 1;
  }
  if (onlyCommon === reading.length) return [NO_MATCH];
  const startsName = reading[0].has(name.words[0]) || reading[0].has(name.joined);
  return rankName(name, typedCommon, mistakes, onlyCommon, startsName);
}

// The order of results. The first number that differs decides, and lower is better.
function rankName(name, typedCommon, mistakes, onlyCommon, startsName) {
  const differs = (word) => typedCommon.includes(word) !== name.common.includes(word);
  const typedEnding = typedCommon.includes('private') || typedCommon.includes('limited');
  const endingGap = typedCommon.length === 0 ? 0 : Number(differs('india')) + Number(typedEnding && differs('private'));
  return [
    mistakes,
    onlyCommon,
    startsName ? 0 : 1,
    endingGap,
    name.matchedOn === 'old name' ? 1 : 0,
    Number(differs('india')),
  ];
}

function byBestMatch(a, b) {
  const i = a.rank.findIndex((value, index) => value !== b.rank[index]);
  if (i !== -1) return a.rank[i] - b.rank[i];
  return (
    a.text.localeCompare(b.text) ||
    Number(b.company.status === 'Active') - Number(a.company.status === 'Active') ||
    a.company.state.localeCompare(b.company.state) ||
    a.company.incorporated.localeCompare(b.company.incorporated)
  );
}

// 1 wrong letter is allowed in words of 3 to 5 letters, and 2 in longer words. More than that
// starts to match companies that are not in the list.
function wordMistakes(typed, word) {
  if (word.startsWith(typed)) return 0; // the same word, or a half-typed one
  const isCommon = COMMON_WORDS.has(word);
  const allowed = isCommon || typed.length <= 5 ? 1 : 2;
  if (typed.length < 3 || typed.length - word.length > allowed) return NO_MATCH;

  const { whole, start } = countMistakes(typed, word);
  if (whole <= allowed) return whole;
  return start <= 1 && typed.length >= 6 && !isCommon ? start : NO_MATCH; // half-typed, with a mistake
}

// No two numbers in the list are alike, so 2 wrong characters in a full number are safe.
function numberMistakes(typed, number) {
  if (typed.length > number.length + 2) return NO_MATCH;
  const { whole, start } = countMistakes(typed, number);
  if (whole <= 2) return whole;
  if (start <= 1 && typed.length >= 8) return start;
  const isLastDigits = /^\d{5,7}$/.test(typed) && countMistakes(typed, number.slice(-6)).whole <= 1;
  return isLastDigits ? 1 : NO_MATCH;
}

// Counts the letters that must change to turn `typed` into `word`. A wrong, missing or extra letter
// is 1 mistake, and so are two swapped letters. `start` compares with only the beginning of `word`,
// for a word that is still being typed.
function countMistakes(typed, word) {
  const grid = [Array.from({ length: word.length + 1 }, (_, j) => j)];
  for (let i = 1; i <= typed.length; i++) {
    grid[i] = [i];
    for (let j = 1; j <= word.length; j++) {
      const same = typed[i - 1] === word[j - 1];
      grid[i][j] = Math.min(grid[i - 1][j] + 1, grid[i][j - 1] + 1, grid[i - 1][j - 1] + (same ? 0 : 1));
      const swapped = i > 1 && j > 1 && typed[i - 1] === word[j - 2] && typed[i - 2] === word[j - 1];
      if (swapped) grid[i][j] = Math.min(grid[i][j], grid[i - 2][j - 2] + 1);
    }
  }
  const last = grid[typed.length];
  return { whole: last[word.length], start: Math.min(...last) };
}
