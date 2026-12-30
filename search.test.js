// Tests the search on the real company list. Run them with: npm test
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createSearch, parseCompanies } from './search.js';

const csv = readFileSync(new URL('./data/companies.csv', import.meta.url), 'utf8');
const companies = parseCompanies(csv);
const search = createSearch(companies);

// "Pvt Ltd" and "(India)" are only other ways to write "Private Limited" and "India".
const plain = (name) => name.replace('Pvt Ltd', 'Private Limited').replace('(India)', 'India');
const mainName = (name) => plain(name).replace(/ (India|Private|Limited)/g, '');
const matchedName = ({ company, matchedOn }) => plain(matchedOn === 'old name' ? company.oldName : company.name);
const topName = (typed) => search(typed).slice(0, 1).map(matchedName).map(mainName)[0] ?? 'nothing';

// The company must be found, and only companies with exactly the same name may stand above it.
function assertFound(typed, company, matchedOn) {
  const results = search(typed);
  const place = results.findIndex((result) => result.company === company);
  assert.equal(results[place]?.matchedOn, matchedOn, `${typed} should find ${company.number}`);
  for (const above of results.slice(0, place)) assert.equal(matchedName(above), plain(typed));
}

test('reads all 600 companies, also with Windows line endings', () => {
  assert.equal(companies.length, 600);
  assert.deepEqual(companies[3], {
    number: 'U91543WB1991PTC100411',
    name: 'Quillon Agro India Private Limited',
    oldName: 'Everline Foods Pvt Ltd',
    state: 'West Bengal',
    incorporated: '1991-10-04',
    status: 'Active',
    capital: 47400000,
  });
  assert.deepEqual(parseCompanies(csv.replace(/\r?\n/g, '\r\n')), companies);
});

test('refuses a file that is not the company list', () => {
  const header = csv.split(/\r?\n/)[0];
  assert.throws(() => parseCompanies('name,state\nManthan,Kerala'), /unexpected columns/);
  assert.throws(() => parseCompanies(`${header}\nonly,three,cells`), /Line 2 .* 3 columns/);
});

test('finds all 600 companies by name', () => {
  for (const company of companies) assertFound(company.name, company, 'name');
});

test('finds all 90 old names, and says the match is an old name', () => {
  const renamed = companies.filter((company) => company.oldName);
  assert.equal(renamed.length, 90);
  for (const company of renamed) assertFound(company.oldName, company, 'old name');
});

test('finds all 600 companies by number: full, with spaces, last 6 digits, or inside other text', () => {
  for (const company of companies) {
    const { number } = company;
    const spaced = `${number.slice(0, 6)} ${number.slice(6, 12)} ${number.slice(12)}`.toLowerCase();
    for (const typed of [number, spaced, number.slice(-6), `CIN: ${number}, India`]) {
      assert.deepEqual(search(typed), [{ company, matchedOn: 'company number', mistakes: 0 }], typed);
    }
  }
});

test('finds a number with a small typing mistake', () => {
  companies.forEach((company, i) => {
    if (i % 10 !== 0) return;
    const { number } = company;
    const at = (i / 10) % 20;
    const wrong = `${number.slice(0, at)}X${number.slice(at + 1)}`;
    const missing = number.slice(0, at) + number.slice(at + 1);
    const swapped = number.slice(0, at) + number[at + 1] + number[at] + number.slice(at + 2);
    const twoWrong = `${number.slice(0, 15)}OO${number.slice(17)}`; // the letter O typed for a zero
    for (const typed of [wrong, missing, swapped, twoWrong]) assert.equal(search(typed)[0]?.company, company, typed);

    const oneDigitWrong = number.slice(-6, -1) + ((Number(number.at(-1)) + 1) % 10);
    assert.ok(search(oneDigitWrong).some((result) => result.company === company), oneDigitWrong);
  });
});

test('finds a name with one wrong letter, whichever word and letter it is', () => {
  for (const [name, word] of oneNameForEachWord()) {
    for (let at = 0; at < word.length; at++) {
      const [before, letter, after] = [word.slice(0, at), word[at], word.slice(at + 1)];
      const mistakes = [before + after, before + letter + letter + after, `${before}x${after}`];
      if (after) mistakes.push(before + after[0] + letter + after.slice(1));
      for (const wrong of mistakes) assert.equal(topName(name.replace(word, wrong)), name, `${wrong} for ${word}`);
    }
  }
});

test('finds a name with two wrong letters in a longer word', () => {
  for (const [name, word] of oneNameForEachWord().filter(([, word]) => word.length >= 6)) {
    for (let a = 0; a < word.length; a++) {
      for (let b = a + 1; b < word.length; b++) {
        const wrong = `${word.slice(0, a)}x${word.slice(a + 1, b)}x${word.slice(b + 1)}`;
        assert.equal(topName(name.replace(word, wrong)), name, `${wrong} for ${word}`);
      }
    }
  }
});

test('finds names the way people really type them', () => {
  const expected = {
    'Vasundhara Healthcare': 'Vasundhra Healthcare',
    'kaveri trading': 'Kaveriya Trading',
    'Sahydari Foods': 'Sahyadriya Foods',
    'Quilon Steel': 'Quillon Steels',
    'Orkidale Sofware': 'Orchidale Software',
    'jaldara helthcare pvt ltd': 'Jaldhara Healthcare',
    'Parvathi Packging': 'Parvatiya Packaging',
    'M/s. Girnar Infra Pvt. Ltd.': 'Girnar Infra',
    'Blue Peak Health Care': 'Bluepeak Healthcare',
    manthaninfra: 'Manthan Infra',
  };
  for (const [typed, name] of Object.entries(expected)) assert.equal(topName(typed), name, typed);
});

test('leaves out close spellings when something matches exactly', () => {
  // "Indra" starts Indrayani, and is also one letter away from "Infra".
  const names = search('Indra').map(matchedName);
  assert.ok(names.length > 0);
  for (const name of names) assert.match(name, /^Indrayani /);
});

test('shows companies with the same name together, active ones first', () => {
  const twins = search('Indrayani Chemicals Private Limited').slice(0, 3);
  assert.deepEqual(
    twins.map(({ company }) => [company.name, company.state, company.status, company.incorporated]),
    [
      ['Indrayani Chemicals Private Limited', 'Rajasthan', 'Active', '1991-04-06'],
      ['Indrayani Chemicals Private Limited', 'Rajasthan', 'Active', '2014-12-16'],
      ['Indrayani Chemicals Private Limited', 'Rajasthan', 'Amalgamated', '2004-08-10'],
    ],
  );
});

test('India, Private and Limited change the order but never hide a company', () => {
  const india = 'Quillon Agro India Private Limited';
  const other = 'Quillon Agro Private Limited';
  assert.deepEqual(search('Quillon Agro').map(matchedName), [other, other, india, india, other]);
  assert.deepEqual(search('Quillon Agro India').map(matchedName), [india, india, other, other, other]);
  assert.equal(search('Quillon Agro').at(-1).matchedOn, 'old name');
});

test('finds nothing for companies that are not in the list', () => {
  const absent = ['Reliance Industries', 'Tata Steels', 'Krishna Textiles', 'Surya Chemicals', 'Silverline Foods'];
  const tricky = ['Indigo Textiles', 'Priya Foods', 'Manthan Hotels', '999999', 'U99999XX1999PTC999999'];
  for (const typed of [...absent, ...tricky]) assert.deepEqual(search(typed), [], typed);
});

test('handles empty, odd and very long text quickly', () => {
  const start = performance.now();
  const long = ['x'.repeat(100_000), '9'.repeat(100_000), 'manthan '.repeat(20_000)];
  for (const typed of ['', '   ', '...', '&', 'मंथन', '<script>', ...long]) assert.deepEqual(search(typed), []);
  assert.ok(performance.now() - start < 1000);
});

// Every word used in the list, each with one company name that contains it.
function oneNameForEachWord() {
  const names = companies.map((company) => mainName(company.name));
  const words = new Set(names.flatMap((name) => name.split(' ')));
  return [...words].map((word) => [names.find((name) => name.split(' ').includes(word)), word]);
}
