import { getHotel } from "@/domains/hotels/registry";
import { getLocation } from "@/domains/locations/registry";
import type { PriceResult } from "@/domains/scraping/types";
import type {
  Comparison,
  ComparisonInput,
  DateScrape,
  StayRequest,
} from "../comparison";
import { buildComparison } from "../comparison";

export const JULY = "2027-07-10";
export const SEPTEMBER = "2027-09-04";

export const ekies = getHotel("ekies");
export const blueCarpet = getHotel("blue-carpet");
export const reinaDelMar = getHotel("reinadelmar");
export const hotels = [ekies, blueCarpet, reinaDelMar];

export function price(
  hotelId: string,
  date: string,
  stayTotal: number,
  roomType?: string
): PriceResult {
  return {
    averagePerNight: stayTotal / 7,
    currency: "EUR",
    date,
    dayOfWeek: "Saturday",
    hotelId,
    hotelName: hotelId,
    isLowestRate: false,
    nights: 7,
    roomType,
    stayTotal,
  };
}

export function compare(
  scrapes: DateScrape[],
  stay: Partial<StayRequest> = {},
  occupancyOf?: ComparisonInput["occupancyOf"]
): Comparison {
  return buildComparison({
    hotels,
    locationOf: getLocation,
    occupancyOf,
    scrapes,
    stay: {
      adults: 2,
      checkins: scrapes.map((scrape) => scrape.checkin),
      childAges: [],
      children: 0,
      nights: 7,
      ...stay,
    },
  });
}

/** Ekies and Blue Carpet priced on both dates; Reina del Mar on neither. */
export function twoDateScrapes(): DateScrape[] {
  return [
    {
      checkin: JULY,
      errors: [{ error: "Hotel processing timeout", hotel: reinaDelMar.id }],
      results: [
        price(ekies.id, JULY, 2800, "Garden Suite"),
        price(ekies.id, JULY, 2100, "Classic <Room>"),
        price(blueCarpet.id, JULY, 4200),
        price(blueCarpet.id, "2027-07-11", 100),
      ],
    },
    {
      checkin: SEPTEMBER,
      errors: [],
      results: [
        price(ekies.id, SEPTEMBER, 1400, "Classic <Room>"),
        price(blueCarpet.id, SEPTEMBER, 4200),
      ],
    },
  ];
}
