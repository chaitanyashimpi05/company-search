// Connects the page to the search: reads the box and the filters, then draws the results.
import { createSearch, parseCompanies } from './search.js';

const PAGE_SIZE = 50;
const LONGEST_SENSIBLE_SEARCH = 80; // the longest name in the list has about 45 letters

const get = (id) => document.getElementById(id);
const query = get('query');
const filters = { state: get('state'), status: get('status') };

let companies = [];
let search;
let sameNameAndState = new Map();
let results = [];

// The companies that match the text, before the filters. An empty box means the whole list.
function searchText() {
  if (query.value.trim()) return search(query.value);
  return companies.map((company) => ({ company, matchedOn: 'name', mistakes: 0 }));
}

function update() {
  if (!search) return;
  const found = searchText();
  const passes = (field, { company }) => !filters[field].value || company[field] === filters[field].value;
  results = found.filter((result) => passes('state', result) && passes('status', result));

  // Each filter shows how many results its choices would give.
  showCounts(filters.state, found.filter((result) => passes('status', result)), 'state');
  showCounts(filters.status, found.filter((result) => passes('state', result)), 'status');

  get('clear-search').hidden = !query.value;
  get('clear-filters').hidden = !filtersAreOn();
  get('summary').textContent = summarise();
  get('rows').replaceChildren();
  get('table').hidden = results.length === 0;
  get('message').hidden = results.length > 0;
  if (results.length === 0) explainNothingFound(found.length);
  addRows();
}

function filtersAreOn() {
  return Boolean(filters.state.value || filters.status.value);
}

function showCounts(select, found, field) {
  for (const option of select.options) {
    if (!option.value) continue;
    const count = found.filter(({ company }) => company[field] === option.value).length;
    option.textContent = `${option.value} (${count})`;
  }
}

function summarise() {
  const count = countCompanies(results.length);
  if (results.length === 0) return 'No companies found';
  if (!query.value.trim()) return filtersAreOn() ? count : `All ${count}, A to Z`;
  if (results[0].mistakes === 0) return `${count} found`;
  return `No exact match for “${shorten(query.value)}”. ${count} with a close spelling`;
}

function countCompanies(count) {
  return `${count} ${count === 1 ? 'company' : 'companies'}`;
}

function shorten(text) {
  const clean = text.trim();
  return clean.length > 40 ? `${clean.slice(0, 40)}…` : clean;
}

function explainNothingFound(countWithoutFilters) {
  const text = shorten(query.value);
  if (countWithoutFilters > 0) {
    const verb = countWithoutFilters === 1 ? 'matches' : 'match';
    const subject = text ? `${countCompanies(countWithoutFilters)} ${verb} “${text}”` : 'There are companies in the list';
    showMessage('Nothing matches with these filters', [`${subject}, but not with this state and status.`], 'Clear filters', clearFilters);
  } else if (query.value.trim().length > LONGEST_SENSIBLE_SEARCH) {
    showMessage('That is too long to be a company name', ['Paste only the company name or its number.'], 'Clear search', clearSearch);
  } else {
    showMessage(
      `No company matches “${text}”`,
      [
        'Type only the first word of the name.',
        'Leave out the state and the year. Use the State filter instead.',
        'If you know the company number, type its last 6 digits.',
      ],
      'Clear search',
      clearSearch,
    );
  }
}

function showMessage(title, tips, buttonText, onClick) {
  get('message-title').textContent = title;
  get('message-tips').replaceChildren(...tips.map((tip) => element('li', '', tip)));
  get('message-button').textContent = buttonText;
  get('message-button').onclick = onClick;
}

function addRows() {
  const rows = get('rows');
  const shown = rows.children.length;
  const added = results.slice(shown, shown + PAGE_SIZE).map(drawRow);
  rows.append(...added);
  const left = results.length - rows.children.length;
  get('more').hidden = left === 0;
  get('more').textContent = `Show ${Math.min(left, PAGE_SIZE)} more (${left} left)`;
  return added;
}

function drawRow({ company, matchedOn }) {
  const name = element('td', 'name');
  name.append(element('strong', '', company.name));
  if (company.oldName) {
    const oldName = element('span', matchedOn === 'old name' ? 'old matched' : 'old');
    oldName.append('Old name: ', element('span', '', company.oldName));
    name.append(oldName);
  }
  const twins = sameNameAndState.get(nameAndState(company));
  if (twins > 1) name.append(element('span', 'twins', `${twins} companies in ${company.state} have this name`));

  const status = element('td');
  status.append(element('span', `status ${company.status.toLowerCase().replace(' ', '-')}`, company.status));

  // The last 6 digits are different for every company, so they stand out.
  const number = element('td', 'number');
  number.append(company.number.slice(0, -6), element('b', '', company.number.slice(-6)));

  const cells = [name, element('td', '', company.state), element('td', '', readableDate(company.incorporated)), status, number];
  ['', 'State', 'Started', 'Status', 'Company number'].forEach((label, i) => {
    cells[i].dataset.label = label;
    cells[i].setAttribute('role', 'cell');
  });
  const row = element('tr');
  row.setAttribute('role', 'row');
  row.append(...cells);
  return row;
}

// Text is always added as text, never as HTML, so nothing typed or listed can run as code.
function element(tag, className = '', text = '') {
  const made = document.createElement(tag);
  if (className) made.className = className;
  made.textContent = text;
  return made;
}

function readableDate(date) {
  const options = { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' };
  return new Date(date).toLocaleDateString('en-GB', options);
}

function nameAndState({ name, state }) {
  return `${name.replace('(India)', 'India')}|${state}`;
}

function clearSearch() {
  query.value = '';
  update();
  query.focus();
}

function clearFilters() {
  filters.state.value = '';
  filters.status.value = '';
  update();
  query.focus();
}

async function load() {
  get('message').hidden = true;
  get('summary').textContent = 'Loading the company list…';
  try {
    const response = await fetch('data/companies.csv');
    if (!response.ok) throw new Error(`The server answered ${response.status}`);
    companies = parseCompanies(await response.text()).sort(
      (a, b) => a.name.localeCompare(b.name) || a.state.localeCompare(b.state) || a.incorporated.localeCompare(b.incorporated),
    );
  } catch (error) {
    console.error(error);
    get('summary').textContent = 'The company list did not load';
    showMessage('The company list did not load', ['Check your internet connection, then try again.'], 'Try again', load);
    get('message').hidden = false;
    return;
  }

  search = createSearch(companies);
  for (const company of companies) {
    const key = nameAndState(company);
    sameNameAndState.set(key, (sameNameAndState.get(key) ?? 0) + 1);
  }
  for (const [field, select] of Object.entries(filters)) {
    const values = [...new Set(companies.map((company) => company[field]))].sort();
    select.append(...values.map((value) => new Option(value, value)));
  }
  update();
}

query.addEventListener('input', update);
filters.state.addEventListener('change', update);
filters.status.addEventListener('change', update);
get('form').addEventListener('submit', (event) => event.preventDefault());
get('clear-search').addEventListener('click', clearSearch);
get('clear-filters').addEventListener('click', clearFilters);
get('examples').addEventListener('click', (event) => {
  const { example } = event.target.dataset;
  if (!example) return;
  query.value = example;
  clearFilters();
});
get('more').addEventListener('click', () => {
  const [firstNew] = addRows();
  firstNew.tabIndex = -1; // keyboard users continue from the first new row
  firstNew.focus();
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && event.target === query) clearSearch();
  const isTyping = event.target.matches('input, select');
  if (event.key === '/' && !isTyping && !event.ctrlKey && !event.metaKey && !event.altKey) {
    event.preventDefault();
    query.focus();
  }
});

load();
