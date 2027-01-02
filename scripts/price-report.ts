// `pnpm report`: compare hotel prices for one or more check-in dates and write
// the comparison as HTML, JSON and (through headless Chrome) PDF. Every run
// hits the live booking sites once per hotel and date; see docs/modules/report.md.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import axios from "axios";
import { z } from "zod/v4";
import { getAllHotels, getHotel } from "@/domains/hotels/registry";
import type { HotelConfig } from "@/domains/hotels/types";
import { getLocation } from "@/domains/locations/registry";
import type { DateScrape, StayRequest } from "@/domains/report/comparison";
import {
  buildComparison,
  checkoutFor,
  filterByRegion,
} from "@/domains/report/comparison";
import { renderReportHtml } from "@/domains/report/html";
import type { Occupancy } from "@/domains/report/occupancy";
import { occupancyFor } from "@/domains/report/occupancy";
import { scrapeHotels } from "@/domains/scraping/engine";
import type { ChildPolicy } from "@/domains/scraping/parsers/child-policy";
import { parseChildPolicy } from "@/domains/scraping/parsers/child-policy";

const CHROME_PATHS = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
];

const USAGE = `Usage: pnpm report --checkin <YYYY-MM-DD> [--checkin <YYYY-MM-DD> ...]
       [--nights 7] [--adults 2] [--child-ages <age,age> | --children 0]
       [--hotels <slug,slug>] [--region <region, country or resort>]
       [--out reports]
`;

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36";
const POLICY_TIMEOUT = 20_000;
const POLICY_DELAY = 150;

const optionsSchema = z.object({
  adults: z.coerce.number().int().min(1).max(8),
  checkins: z
    .array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/u))
    .min(1)
    .max(6),
  childAges: z.array(z.coerce.number().int().min(0).max(17)).max(6),
  children: z.coerce.number().int().min(0).max(6),
  hotels: z.string().optional(),
  nights: z.coerce.number().int().min(1).max(30),
  out: z.string(),
  region: z.string().optional(),
});

type Options = z.infer<typeof optionsSchema>;

function say(message: string): void {
  process.stderr.write(`${message}\n`);
}

function readOptions(): Options {
  const { values } = parseArgs({
    options: {
      adults: { default: "2", type: "string" },
      checkin: { multiple: true, type: "string" },
      "child-ages": { type: "string" },
      children: { default: "0", type: "string" },
      hotels: { type: "string" },
      nights: { default: "7", type: "string" },
      out: { default: "reports", type: "string" },
      region: { type: "string" },
    },
  });
  const checkins = (values.checkin ?? []).flatMap((value) => value.split(","));
  const childAges = (values["child-ages"] ?? "").split(",").filter(Boolean);
  const parsed = optionsSchema.safeParse({
    ...values,
    checkins: [...new Set(checkins)].sort(),
    childAges,
    children: childAges.length > 0 ? childAges.length : values.children,
  });
  if (!parsed.success) {
    say(z.prettifyError(parsed.error));
    say(USAGE);
    process.exit(1);
  }
  return parsed.data;
}

function selectHotels(options: Options): HotelConfig[] {
  const hotels = options.hotels
    ? options.hotels.split(",").map((slug) => getHotel(slug.trim()))
    : getAllHotels();
  const selected = options.region
    ? filterByRegion(hotels, getLocation, options.region)
    : hotels;
  if (selected.length === 0) {
    say("No hotel matches --hotels and --region.");
    process.exit(1);
  }
  return selected;
}

async function readChildPolicy(
  hotel: HotelConfig
): Promise<ChildPolicy | null> {
  try {
    const page = await axios.get<string>(`${hotel.baseUrl}/`, {
      headers: { "User-Agent": USER_AGENT },
      responseType: "text",
      timeout: POLICY_TIMEOUT,
    });
    return parseChildPolicy(page.data);
  } catch {
    return null;
  }
}

/** With child ages, asks each hotel's booking page how it counts them. */
async function readOccupancies(
  hotels: HotelConfig[],
  childAges: number[]
): Promise<Map<string, Occupancy>> {
  const occupancies = new Map<string, Occupancy>();
  if (childAges.length > 0) {
    say(`Reading the child rates of ${hotels.length} hotels...`);
  }
  for (const hotel of hotels) {
    const asksPage = childAges.length > 0 && hotel.strategyType !== "hvd";
    // biome-ignore lint/performance/noAwaitInLoops: booking pages are read one at a time, POLICY_DELAY apart, to throttle requests to the live booking sites
    const policy = asksPage ? await readChildPolicy(hotel) : null;
    occupancies.set(hotel.id, occupancyFor(hotel, policy, childAges));
    if (asksPage) {
      await new Promise((resolve) => setTimeout(resolve, POLICY_DELAY));
    }
  }
  return occupancies;
}

/** Hotels that take the party, grouped by how they count its children. */
function groupByOccupancy(
  hotels: HotelConfig[],
  occupancyOf: (hotel: HotelConfig) => Occupancy
): { hotels: HotelConfig[]; occupancy: Occupancy }[] {
  const groups = new Map<
    string,
    { hotels: HotelConfig[]; occupancy: Occupancy }
  >();
  for (const hotel of hotels) {
    const occupancy = occupancyOf(hotel);
    if (occupancy.excluded !== null) {
      continue;
    }
    const key = `${occupancy.children}/${occupancy.infants}`;
    const group = groups.get(key) ?? { hotels: [], occupancy };
    group.hotels.push(hotel);
    groups.set(key, group);
  }
  return [...groups.values()];
}

async function scrapeDate(
  checkin: string,
  hotels: HotelConfig[],
  stay: StayRequest,
  occupancyOf: (hotel: HotelConfig) => Occupancy
): Promise<DateScrape> {
  const scrape: DateScrape = { checkin, errors: [], results: [] };
  for (const group of groupByOccupancy(hotels, occupancyOf)) {
    const { childAges, children, infants } = group.occupancy;
    say(
      `Reading ${group.hotels.length} hotels for check-in ${checkin} (${children} children, ${infants} infants)...`
    );
    // biome-ignore lint/performance/noAwaitInLoops: groups are read one at a time to throttle requests to the live booking sites
    const { errors, results } = await scrapeHotels(
      group.hotels.map((hotel) => hotel.id),
      {
        adults: stay.adults,
        checkin,
        checkout: checkoutFor(checkin, stay.nights),
        childAges,
        children,
        currency: "EUR",
        infants,
        nights: stay.nights,
      }
    );
    scrape.errors.push(...errors);
    scrape.results.push(...results);
  }
  return scrape;
}

function printPdf(htmlPath: string, pdfPath: string): boolean {
  const chrome = [process.env.CHROME_PATH, ...CHROME_PATHS].find(
    (candidate) => candidate && fs.existsSync(candidate)
  );
  if (!chrome) {
    say("Chrome not found; set CHROME_PATH to get a PDF.");
    return false;
  }
  // A throwaway profile keeps headless Chrome apart from a Chrome that is open.
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "thalassa-report-"));
  const printed = spawnSync(
    chrome,
    [
      "--headless",
      "--disable-gpu",
      "--no-pdf-header-footer",
      `--user-data-dir=${profile}`,
      `--print-to-pdf=${pdfPath}`,
      pathToFileURL(htmlPath).href,
    ],
    { stdio: "ignore" }
  );
  fs.rmSync(profile, { force: true, recursive: true });
  return printed.status === 0 && fs.existsSync(pdfPath);
}

async function main(): Promise<void> {
  const options = readOptions();
  const hotels = selectHotels(options);
  const stay: StayRequest = {
    adults: options.adults,
    checkins: options.checkins,
    childAges: options.childAges,
    children: options.children,
    nights: options.nights,
  };

  const occupancies = await readOccupancies(hotels, stay.childAges);
  const occupancyOf = (hotel: HotelConfig): Occupancy =>
    occupancies.get(hotel.id) ?? occupancyFor(hotel, null, stay.childAges);

  const scrapes: DateScrape[] = [];
  for (const checkin of stay.checkins) {
    // biome-ignore lint/performance/noAwaitInLoops: dates are read one at a time to throttle requests to the live booking sites
    scrapes.push(await scrapeDate(checkin, hotels, stay, occupancyOf));
  }

  const comparison = buildComparison({
    hotels,
    locationOf: getLocation,
    occupancyOf,
    scrapes,
    stay,
  });

  const guests = `${stay.adults}a${stay.children > 0 ? `${stay.children}c` : ""}`;
  const folder = path.resolve(
    options.out,
    `${stay.checkins.join("+")}_${stay.nights}n_${guests}`
  );
  fs.mkdirSync(folder, { recursive: true });
  const htmlPath = path.join(folder, "price-comparison.html");
  const pdfPath = path.join(folder, "price-comparison.pdf");
  fs.writeFileSync(htmlPath, renderReportHtml(comparison, new Date()));
  fs.writeFileSync(
    path.join(folder, "price-comparison.json"),
    `${JSON.stringify(comparison, null, 2)}\n`
  );

  const hasPdf = printPdf(htmlPath, pdfPath);
  say(
    `${comparison.priced.length} of ${hotels.length} hotels returned a price.`
  );
  process.stdout.write(`${hasPdf ? pdfPath : htmlPath}\n`);
}

// The package is CommonJS, so there is no top-level await here.
main().catch((error: unknown) => {
  say(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
