import { format, parse } from "date-fns";
import type {
  Comparison,
  DateSummary,
  HotelRow,
  Pick,
  StayCell,
  StayRequest,
} from "./comparison";

const HTML_ESCAPES: Record<string, string> = {
  "'": "&#39;",
  '"': "&quot;",
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
};
const HTML_SPECIAL = /[&<>"']/gu;
const WIDE_LAYOUT_FROM_DATES = 3;

const euro = new Intl.NumberFormat("en-IE", {
  currency: "EUR",
  maximumFractionDigits: 0,
  style: "currency",
});

const BAND_LABEL = {
  cheap: "Cheap",
  expensive: "Expensive",
  mid: "Mid",
} as const;

export function escapeHtml(text: string): string {
  return text.replace(HTML_SPECIAL, (char) => HTML_ESCAPES[char] as string);
}

function day(date: string): string {
  return format(parse(date, "yyyy-MM-dd", new Date()), "EEE d MMM yyyy");
}

function shortDay(date: string): string {
  return format(parse(date, "yyyy-MM-dd", new Date()), "d MMM");
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

function guests(stay: StayRequest): string {
  const { adults, childAges, children } = stay;
  const noun = children === 1 ? "child" : "children";
  const ages = childAges.length > 0 ? ` (aged ${childAges.join(", ")})` : "";
  const kids = children > 0 ? `, ${children} ${noun}${ages}` : "";
  return `${plural(adults, "adult")}${kids}`;
}

function pickLine(label: string, pick: Pick, multipleDates: boolean): string {
  const when = multipleDates ? ` from ${shortDay(pick.checkin)}` : "";
  return `<p><strong>${label}:</strong> ${escapeHtml(pick.hotelName)}, ${euro.format(pick.stayTotal)}${when} (${euro.format(pick.averagePerNight)} a night)</p>`;
}

function renderAnswer(comparison: Comparison): string {
  const { cheapest, mostExpensive, priced, unpriced, dates } = comparison;
  if (!(cheapest && mostExpensive)) {
    return '<section class="answer"><p><strong>No hotel returned a price for this stay.</strong></p></section>';
  }
  const multipleDates = dates.length > 1;
  const total = priced.length + unpriced.length;
  return `<section class="answer">
${pickLine("Cheapest", cheapest, multipleDates)}
${pickLine("Most expensive", mostExpensive, multipleDates)}
<p class="muted">${priced.length} of ${plural(total, "hotel")} returned a price.</p>
</section>`;
}

function renderDateRow(summary: DateSummary): string {
  const cheapest = summary.cheapest
    ? `${escapeHtml(summary.cheapest.hotelName)}, ${euro.format(summary.cheapest.stayTotal)}`
    : "No prices";
  const middle = summary.median === null ? "" : euro.format(summary.median);
  return `<tr><td>${day(summary.checkin)} to ${day(summary.checkout)}</td><td class="num">${summary.available}</td><td>${cheapest}</td><td class="num">${middle}</td></tr>`;
}

function renderDates(dates: DateSummary[]): string {
  if (dates.length < 2) {
    return "";
  }
  return `<h2>By check-in date</h2>
<table class="dates">
<thead><tr><th>Stay</th><th class="num">Hotels with a price</th><th>Cheapest</th><th class="num">Median price</th></tr></thead>
<tbody>
${dates.map(renderDateRow).join("\n")}
</tbody>
</table>`;
}

function renderCell(cell: StayCell, isBest: boolean): string {
  const link = `<a href="${escapeHtml(cell.bookingUrl)}">Book</a>`;
  if (!cell.offer) {
    return `<td class="price none"><span class="muted">${escapeHtml(cell.reason)}</span>${link}</td>`;
  }
  const { offer } = cell;
  const room = offer.roomType
    ? `<span class="room">${escapeHtml(offer.roomType)}</span>`
    : "";
  return `<td class="price ${offer.band}${isBest ? " best" : ""}"><span class="total">${euro.format(offer.stayTotal)}</span><span class="band">${BAND_LABEL[offer.band]}</span><span class="night">${euro.format(offer.averagePerNight)} a night</span>${room}${link}</td>`;
}

function renderHotel(row: HotelRow): string {
  const { location } = row;
  const note = row.guestNote
    ? `<span class="muted note">${escapeHtml(row.guestNote)}</span>`
    : "";
  return `<td class="hotel"><strong>${escapeHtml(row.hotel.displayName)}</strong><span class="muted">${escapeHtml(location.name)}, ${escapeHtml(location.region)}, ${escapeHtml(location.country)}</span>${note}</td>`;
}

function renderRow(row: HotelRow, index: number, showSaving: boolean): string {
  const cells = row.cells.map((cell) =>
    renderCell(
      cell,
      showSaving && row.saving > 0 && cell.offer?.stayTotal === row.lowest
    )
  );
  const saving =
    row.saving > 0 ? euro.format(row.saving) : '<span class="muted">-</span>';
  const savingCell = showSaving ? `<td class="num">${saving}</td>` : "";
  return `<tr><td class="num">${index + 1}</td>${renderHotel(row)}${cells.join("")}${savingCell}</tr>`;
}

function renderPrices(comparison: Comparison): string {
  if (comparison.priced.length === 0) {
    return "";
  }
  const showSaving = comparison.dates.length > 1;
  const dateHeads = comparison.dates
    .map((summary) => `<th>${shortDay(summary.checkin)}</th>`)
    .join("");
  const savingHead = showSaving ? '<th class="num">Best date saves</th>' : "";
  return `<h2>Hotels, cheapest first</h2>
<table class="prices">
<thead><tr><th class="num">#</th><th>Hotel</th>${dateHeads}${savingHead}</tr></thead>
<tbody>
${comparison.priced.map((row, index) => renderRow(row, index, showSaving)).join("\n")}
</tbody>
</table>`;
}

function renderUnpriced(rows: HotelRow[]): string {
  if (rows.length === 0) {
    return "";
  }
  const items = rows.map((row) => {
    const reasons = [...new Set(row.cells.map((cell) => cell.reason))];
    const link = row.cells[0]
      ? ` <a href="${escapeHtml(row.cells[0].bookingUrl)}">Open booking page</a>`
      : "";
    return `<li><strong>${escapeHtml(row.hotel.displayName)}</strong> (${escapeHtml(row.location.name)}): ${escapeHtml(reasons.join("; "))}.${link}</li>`;
  });
  return `<h2>No price</h2>
<ul class="unpriced">
${items.join("\n")}
</ul>`;
}

const STYLES = `
* { box-sizing: border-box; }
body { color: #17303b; font: 10pt/1.4 -apple-system, "Helvetica Neue", Arial, sans-serif; margin: 0; }
header { border-bottom: 3px solid #0e6b8c; margin-bottom: 12px; padding-bottom: 8px; }
.brand { color: #0e6b8c; font-size: 9pt; font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase; }
h1 { font-size: 20pt; margin: 2px 0; }
h2 { color: #0e6b8c; font-size: 12pt; margin: 18px 0 6px; }
p { margin: 2px 0; }
.muted { color: #6a808a; }
.answer { background: #eef6f9; border-left: 4px solid #0e6b8c; font-size: 11pt; padding: 8px 12px; }
table { border-collapse: collapse; width: 100%; }
th { border-bottom: 2px solid #0e6b8c; font-size: 8.5pt; padding: 4px 6px; text-align: left; }
td { border-bottom: 1px solid #dbe5e9; padding: 5px 6px; vertical-align: top; }
tr { break-inside: avoid; }
.num { text-align: right; white-space: nowrap; }
.hotel span, .price span { display: block; }
.hotel .muted, .night, .room, .band { font-size: 8pt; }
.hotel .note { font-style: italic; }
.price .total { font-size: 11pt; font-weight: 700; }
.price .band { font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; }
.price.cheap { background: #e3f4e8; }
.price.cheap .band { color: #1d6b45; }
.price.expensive { background: #fbe7e4; }
.price.expensive .band { color: #a8382b; }
.price.mid .band { color: #6a808a; }
.price.best .total::after { content: " \\2605"; color: #0e6b8c; }
.room { color: #6a808a; }
a { color: #0e6b8c; font-size: 8.5pt; font-weight: 700; }
.unpriced { margin: 0; padding-left: 18px; }
footer { border-top: 1px solid #dbe5e9; color: #6a808a; font-size: 8pt; margin-top: 18px; padding-top: 6px; }
`;

export function renderReportHtml(
  comparison: Comparison,
  generatedAt: Date
): string {
  const { stay, dates } = comparison;
  const checkins = stay.checkins.map(day).join(" or ");
  const orientation =
    dates.length >= WIDE_LAYOUT_FROM_DATES ? "landscape" : "portrait";
  const star =
    dates.length > 1 ? " A star marks a hotel's cheapest check-in date." : "";
  const childRates =
    stay.childAges.length > 0
      ? " Each hotel sets the age its child rate starts at; the line under a hotel's name says how the children were counted there."
      : "";

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Thalassa price comparison</title>
<style>
@page { margin: 14mm; size: A4 ${orientation}; }
${STYLES}
</style>
</head>
<body>
<header>
<div class="brand">Thalassa</div>
<h1>Price comparison</h1>
<p>${plural(stay.nights, "night")}, ${guests(stay)}, check-in ${checkins}</p>
</header>
${renderAnswer(comparison)}
${renderDates(dates)}
${renderPrices(comparison)}
${renderUnpriced(comparison.unpriced)}
<footer>
Prices were read from each hotel's own booking engine on ${format(generatedAt, "d MMM yyyy 'at' HH:mm")}: the cheapest available room, total for the stay, in EUR. Green is the cheapest third of all prices in this report, red the dearest third.${star}${childRates} Prices change; "Book" opens the hotel's booking page with the stay filled in.
</footer>
</body>
</html>
`;
}
