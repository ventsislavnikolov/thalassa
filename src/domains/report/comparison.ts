import { addDays, format, parse } from "date-fns";
import { buildBookingUrl } from "@/domains/hotels/booking-url";
import type { HotelConfig } from "@/domains/hotels/types";
import type { LocationConfig } from "@/domains/locations/types";
import type { PriceResult } from "@/domains/scraping/types";
import type { Occupancy } from "./occupancy";

export type PriceBand = "cheap" | "mid" | "expensive";

export interface StayRequest {
  adults: number;
  checkins: string[];
  /** One age per child when the ages are known, otherwise empty. */
  childAges: number[];
  children: number;
  nights: number;
}

/** What one scrape of every hotel returned for one check-in date. */
export interface DateScrape {
  checkin: string;
  errors: { error: string; hotel: string }[];
  results: PriceResult[];
}

export interface Offer {
  averagePerNight: number;
  band: PriceBand;
  roomType: string | null;
  stayTotal: number;
}

interface StayCellBase {
  bookingUrl: string;
  checkin: string;
}

/** A hotel on one check-in date: an offer, or the reason there is none. */
export type StayCell = StayCellBase &
  ({ offer: Offer; reason: null } | { offer: null; reason: string });

export interface HotelRow {
  cells: StayCell[];
  /** How this hotel counted the children; null when there is nothing to say. */
  guestNote: string | null;
  hotel: HotelConfig;
  location: LocationConfig;
  lowest: number | null;
  /** Dearest minus cheapest check-in for this hotel; 0 with fewer than two. */
  saving: number;
}

export interface Pick {
  averagePerNight: number;
  checkin: string;
  hotelName: string;
  stayTotal: number;
}

export interface DateSummary {
  available: number;
  cheapest: Pick | null;
  checkin: string;
  checkout: string;
  median: number | null;
}

export interface Comparison {
  cheapest: Pick | null;
  dates: DateSummary[];
  mostExpensive: Pick | null;
  priced: HotelRow[];
  stay: StayRequest;
  unpriced: HotelRow[];
}

export interface ComparisonInput {
  hotels: HotelConfig[];
  locationOf: (slug: string) => LocationConfig;
  /** Per-hotel split of the children; by default all count as children. */
  occupancyOf?: (hotel: HotelConfig) => Occupancy;
  scrapes: DateScrape[];
  stay: StayRequest;
}

const NO_AVAILABILITY = "No availability";
const SITE_UNREADABLE = "Booking site could not be read";
const MIN_PRICES_FOR_BANDS = 3;

export function checkoutFor(checkin: string, nights: number): string {
  const start = parse(checkin, "yyyy-MM-dd", new Date());
  return format(addDays(start, nights), "yyyy-MM-dd");
}

export function median(values: number[]): number | null {
  if (values.length === 0) {
    return null;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const upper = sorted[middle] as number;
  if (sorted.length % 2 === 1) {
    return upper;
  }
  return ((sorted[middle - 1] as number) + upper) / 2;
}

/**
 * The cheapest third of every compared price is "cheap" and the dearest third
 * "expensive". With fewer than three prices, or when every price is the same,
 * there is nothing to rank and all of them are "mid".
 */
export function priceBand(stayTotal: number, allTotals: number[]): PriceBand {
  if (allTotals.length < MIN_PRICES_FOR_BANDS) {
    return "mid";
  }
  const sorted = [...allTotals].sort((a, b) => a - b);
  const third = Math.floor(sorted.length / 3);
  const cheapLimit = sorted[third - 1] as number;
  const expensiveLimit = sorted.at(-third) as number;
  if (cheapLimit === expensiveLimit) {
    return "mid";
  }
  if (stayTotal <= cheapLimit) {
    return "cheap";
  }
  return stayTotal >= expensiveLimit ? "expensive" : "mid";
}

/** Hotels whose location matches `region` by region, country, name or slug. */
export function filterByRegion(
  hotels: HotelConfig[],
  locationOf: (slug: string) => LocationConfig,
  region: string
): HotelConfig[] {
  const wanted = region.trim().toLowerCase();
  return hotels.filter((hotel) => {
    const location = locationOf(hotel.locationSlug);
    return [location.region, location.country, location.name, location.slug]
      .map((value) => value.toLowerCase())
      .includes(wanted);
  });
}

function cheapestResult(
  scrape: DateScrape,
  hotelId: string
): PriceResult | null {
  let best: PriceResult | null = null;
  for (const result of scrape.results) {
    const matches =
      result.hotelId === hotelId && result.date === scrape.checkin;
    if (matches && (best === null || result.stayTotal < best.stayTotal)) {
      best = result;
    }
  }
  return best;
}

function toPick(row: HotelRow, cell: StayCell, offer: Offer): Pick {
  return {
    averagePerNight: offer.averagePerNight,
    checkin: cell.checkin,
    hotelName: row.hotel.displayName,
    stayTotal: offer.stayTotal,
  };
}

function allPicks(rows: HotelRow[]): Pick[] {
  const picks: Pick[] = [];
  for (const row of rows) {
    for (const cell of row.cells) {
      if (cell.offer) {
        picks.push(toPick(row, cell, cell.offer));
      }
    }
  }
  return picks.sort((a, b) => a.stayTotal - b.stayTotal);
}

function summariseDate(
  checkin: string,
  nights: number,
  picks: Pick[]
): DateSummary {
  const onDate = picks.filter((pick) => pick.checkin === checkin);
  return {
    available: onDate.length,
    cheapest: onDate[0] ?? null,
    checkin,
    checkout: checkoutFor(checkin, nights),
    median: median(onDate.map((pick) => pick.stayTotal)),
  };
}

interface CellInput {
  allTotals: number[];
  hotel: HotelConfig;
  occupancy: Occupancy;
  scrape: DateScrape;
  stay: StayRequest;
}

function buildCell({
  allTotals,
  hotel,
  occupancy,
  scrape,
  stay,
}: CellInput): StayCell {
  const base = {
    bookingUrl: buildBookingUrl(hotel, {
      adults: stay.adults,
      checkin: scrape.checkin,
      checkout: checkoutFor(scrape.checkin, stay.nights),
      childAges: occupancy.childAges,
      children: occupancy.children,
      infants: occupancy.infants,
    }),
    checkin: scrape.checkin,
  };
  if (occupancy.excluded !== null) {
    return { ...base, offer: null, reason: occupancy.excluded };
  }
  const result = cheapestResult(scrape, hotel.id);
  if (!result) {
    const failed = scrape.errors.some((error) => error.hotel === hotel.id);
    return {
      ...base,
      offer: null,
      reason: failed ? SITE_UNREADABLE : NO_AVAILABILITY,
    };
  }
  return {
    ...base,
    offer: {
      averagePerNight: result.averagePerNight,
      band: priceBand(result.stayTotal, allTotals),
      roomType: result.roomType ?? null,
      stayTotal: result.stayTotal,
    },
    reason: null,
  };
}

export function buildComparison({
  hotels,
  locationOf,
  occupancyOf,
  scrapes,
  stay,
}: ComparisonInput): Comparison {
  const everyChildCounts: Occupancy = {
    childAges: stay.childAges,
    children: stay.children,
    excluded: null,
    infants: 0,
    note: null,
  };
  const allTotals = scrapes.flatMap((scrape) =>
    hotels.flatMap((hotel) => {
      const result = cheapestResult(scrape, hotel.id);
      return result ? [result.stayTotal] : [];
    })
  );

  const rows: HotelRow[] = hotels.map((hotel) => {
    const occupancy = occupancyOf?.(hotel) ?? everyChildCounts;
    const cells = scrapes.map((scrape) =>
      buildCell({ allTotals, hotel, occupancy, scrape, stay })
    );
    const totals = cells.flatMap((cell) =>
      cell.offer ? [cell.offer.stayTotal] : []
    );
    return {
      cells,
      guestNote: occupancy.note,
      hotel,
      location: locationOf(hotel.locationSlug),
      lowest: totals.length > 0 ? Math.min(...totals) : null,
      saving: totals.length > 1 ? Math.max(...totals) - Math.min(...totals) : 0,
    };
  });

  const priced = rows
    .filter((row) => row.lowest !== null)
    .sort((a, b) => (a.lowest as number) - (b.lowest as number));
  const picks = allPicks(priced);

  return {
    cheapest: picks[0] ?? null,
    dates: scrapes.map((scrape) =>
      summariseDate(scrape.checkin, stay.nights, picks)
    ),
    mostExpensive: picks.at(-1) ?? null,
    priced,
    stay,
    unpriced: rows.filter((row) => row.lowest === null),
  };
}
