# Report

`pnpm report` compares hotel prices for one or more check-in dates and writes
the comparison as a PDF. It is run from a terminal, or by an agent that is
given dates in chat; the web app does not use it.

```sh
pnpm report --checkin 2027-07-10 --checkin 2027-09-04 --nights 7 --adults 2
```

- `--checkin <YYYY-MM-DD>`: required; repeat it (or separate with commas) to
  compare up to six dates.
- `--nights` (7), `--adults` (2).
- `--child-ages <age,age>`: one age per child, such as `2,6`. Prefer it to
  `--children <count>` (0), which cannot tell a child from an infant.
- `--hotels <slug,slug>`: only these hotels; the default is every visible one.
- `--region <name>`: only hotels whose location matches by region, country,
  resort name or slug (`Halkidiki`, `Bulgaria`, `pefkochori`).
- `--out <folder>`: where reports go, `reports/` by default (gitignored).

Each run writes `price-comparison.pdf`, `.html` (the PDF's source) and `.json`
(the data) to `<out>/<dates>_<nights>n_<guests>/`, and prints the PDF's path.
The PDF is the HTML printed by headless Chrome; set `CHROME_PATH` when Chrome
is not in a standard place. Without Chrome the run keeps the HTML.

A run hits the live booking sites once per hotel and date, one hotel at a
time: about a minute per date for every hotel. Do not run it in a loop.

## What the report shows

- The cheapest and the most expensive stay overall.
- With several dates, each date's cheapest hotel and median price.
- Every hotel, cheapest first: per date the stay total, the price a night, the
  room, and a "Book" link to the hotel's booking page with the stay filled in
  (`hotels/booking-url.ts`). A star marks a hotel's cheapest date.
- Hotels without a price, with the reason: no availability, or the booking
  site could not be read.

A price is the cheapest room the hotel offers for that exact stay.

## Children

Each hotel sets the age its child rate starts at, so a 2-year-old is a child
in one hotel and an infant in the next. With `--child-ages` the run first
reads every hotel's booking page for that age, then asks each hotel for its
own split of children and infants. The line under a hotel's name says how the
children were counted. A hotel whose booking form has no children field is
listed as "Does not take children" and is not asked for a price. An engine
shared by several properties does not state one age band; its hotels are asked
with every child as a child and say "Age band not found". HVD is sent the ages
themselves.

## Code

- `src/domains/report/comparison.ts`: `buildComparison()` turns the scrape
  results into rows; pure, no network. `priceBand()` decides the shading: the
  cheapest third of all prices in the report is "cheap", the dearest third
  "expensive". Change that rule there, with its tests.
- `src/domains/report/occupancy.ts`: `occupancyFor()` splits the children
  into a hotel's children and infants from its child policy.
- `src/domains/scraping/parsers/child-policy.ts`: `parseChildPolicy()` reads
  that policy from a reserve-online.net booking page.
- `src/domains/report/html.ts`: `renderReportHtml()`, the A4 page.
- `scripts/price-report.ts`: arguments, the child policies, the scrape through
  `scraping/engine.ts`, the files and the Chrome call. It runs through
  `node --import tsx`, which resolves the `@/` imports.
