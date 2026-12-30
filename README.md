# Company search

A web page that finds the right company in a list of 600 made-up Indian companies, even when the spelling is wrong.

**Live page:** https://chaitanyashimpi05.github.io/company-search/

## What it does

- Finds a company by name, old name or company number, while you type
- Filters by state and status
- Tells apart companies with the same name, by start date, status and company number
- Says clearly when nothing matches, and what to try next
- Lets you download the full list as a CSV file

Try `Vasundhara Healthcare` (wrong spelling), `Harborly Infra` (an old name) or `100137` (the last 6 digits of a company number).

## How it works

Everything runs in the browser. There is no server, database or library.

1. `page.js` loads `data/companies.csv` when the page opens.
2. Each time you type, it passes the text to `search.js`.
3. If the text has digits, the search looks at company numbers first.
4. Otherwise it compares each typed word with the words in current and old names, and counts the wrong letters. It allows 1 in short words (3 to 5 letters) and 2 in longer words.
5. The best match comes first: fewest wrong letters, then current names before old names, then active companies.
6. `page.js` applies the state and status filters and shows the results.

**Example:** `Vasundhara Healthcare` is one letter away from `Vasundhra Healthcare`, so that company is found, and the page says it is a close spelling and not an exact match.

"Private Limited", "Pvt Ltd" and "India" never hide a company. They only change the order.

## Why only 2 wrong letters?

Allowing 3 found more misspelt names, but it also matched companies that are not in the list. For example, "Arihant" matched "Aarohan". Showing the wrong company is worse than saying "no match".

## Known limits

- Spellings with 3 or more wrong letters in one word are often missed, such as "Zefirus" for "Zephyrus".
- Typing the state with the name finds nothing. Use the State filter instead.

## Run it on your computer

You need [Node.js](https://nodejs.org) 22 or newer. There is nothing to install.

```
npm start
```

Then open http://localhost:8000. To run the tests:

```
npm test
```

## Files

| File | What it is |
|---|---|
| `index.html`, `style.css` | The page and its look |
| `page.js` | Connects the page to the search |
| `search.js` | The search |
| `search.test.js` | Tests that run on the real company list |
| `serve.js` | Small server, only for running the page on your computer |
| `data/companies.csv` | The company list |
