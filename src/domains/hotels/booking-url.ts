import type { HotelConfig } from "./types";

export interface BookingStay {
  adults: number;
  checkin: string; // YYYY-MM-DD
  checkout: string; // YYYY-MM-DD
  /** One age per child; without it HVD gets DEFAULT_CHILD_AGE for each. */
  childAges?: number[];
  children?: number;
  /** Guests below the hotel's child rate (reserve-online.net only). */
  infants?: number;
}

// The HVD engine requires an age per child; most callers only carry a count.
const DEFAULT_CHILD_AGE = 8;

/**
 * Search page of the HVD Hotels booking engine (reservations.hvdhotels.com).
 * Doubles as the scrape URL: prices are server-rendered on this page.
 */
export function buildHvdSearchUrl(
  hotel: HotelConfig,
  stay: BookingStay
): string {
  const children = stay.children ?? 0;
  const guests = JSON.stringify([
    {
      adults: stay.adults,
      children,
      children_ages: Array.from(
        { length: children },
        (_, index) => stay.childAges?.[index] ?? DEFAULT_CHILD_AGE
      ),
    },
  ]);
  // biome-ignore assist/source/useSortedKeys: query order matches the HVD engine's own search URLs (also the scrape URL)
  const query = new URLSearchParams({
    lng: "en-GB",
    currency: "EUR",
    dates: `${stay.checkin}~${stay.checkout}`,
    guests,
  });
  return `${hotel.baseUrl}/search/?${query.toString()}`;
}

/** Deep link into the hotel's own booking engine for the given stay. */
export function buildBookingUrl(hotel: HotelConfig, stay: BookingStay): string {
  if (hotel.strategyType === "hvd") {
    return buildHvdSearchUrl(hotel, stay);
  }
  const children = stay.children ? `&children=${stay.children}` : "";
  const infants = stay.infants ? `&infants=${stay.infants}` : "";
  return `${hotel.baseUrl}/?checkin=${stay.checkin}&checkout=${stay.checkout}&adults=${stay.adults}${children}${infants}`;
}
