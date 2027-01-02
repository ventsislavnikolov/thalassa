import { addDays, format } from "date-fns";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { analyzeDeals } from "@/domains/analysis/combined-scorer";
import type { CombinedAnalysis } from "@/domains/analysis/types";
import { getHotel } from "@/domains/hotels/registry";
import { getLocation } from "@/domains/locations/registry";
import type { ScrapeAllResult } from "@/domains/scraping/engine";
import {
  scrapeHotels,
  scrapeHotelsMultiMonth,
} from "@/domains/scraping/engine";
import type { SearchParams } from "@/domains/scraping/types";
import { OpenMeteoProvider } from "@/domains/weather/providers/open-meteo";
import { requireDefined } from "@/lib/assert";

const requestSchema = z.object({
  adults: z.number().min(1).max(8).default(2),
  checkin: z.string().regex(/^\d{4}-\d{2}-\d{2}$/u),
  children: z.number().min(0).max(6).default(0),
  hotelSlugs: z.array(z.string()).min(1),
  includeWeather: z.boolean().default(false),
  months: z.number().min(1).max(12).optional(),
  nights: z.number().min(1).max(30).default(5),
  searchMode: z.enum(["single", "multi-month", "year"]).default("single"),
  weatherLocation: z.string().optional(),
});

export async function POST(request: NextRequest) {
  const startTime = Date.now();

  try {
    const body = await request.json();
    const parsed = requestSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { details: parsed.error.issues, error: "Invalid request" },
        { status: 400 }
      );
    }

    const {
      checkin,
      nights,
      adults,
      children,
      hotelSlugs,
      searchMode,
      months,
      includeWeather,
      weatherLocation,
    } = parsed.data;

    const hotelIds = hotelSlugs.map((s) => getHotel(s).id);

    const checkoutDate = format(
      addDays(new Date(checkin), nights),
      "yyyy-MM-dd"
    );
    const searchParams: SearchParams = {
      adults,
      checkin,
      checkout: checkoutDate,
      children,
      currency: "EUR",
      infants: 0,
      nights,
    };

    let result: ScrapeAllResult;

    if (searchMode === "single") {
      result = await scrapeHotels(hotelIds, searchParams);
      result.results = result.results.filter((p) => p.date === checkin);
    } else {
      const maxMonths = process.env.VERCEL ? 6 : 12;
      const monthsToCheck = Math.min(
        searchMode === "year" ? 12 : (months ?? 3),
        maxMonths
      );
      result = await scrapeHotelsMultiMonth(
        hotelIds,
        searchParams,
        monthsToCheck
      );
    }

    let weather: CombinedAnalysis[] | null = null;
    if (includeWeather && result.results.length > 0) {
      try {
        const provider = new OpenMeteoProvider();
        const topPrices = result.results.slice(0, 5);
        const dates = topPrices.map((p) => p.date);

        const location = getLocation(
          weatherLocation ??
            getHotel(
              requireDefined(hotelIds[0], "a hotel id, the schema requires one")
            ).locationSlug
        );

        const weatherMap = await provider.fetchForecast(
          location.coordinates,
          dates,
          location.timezone
        );
        weather = analyzeDeals(result.results, weatherMap, 5);
      } catch {
        // Weather failure is non-fatal
      }
    }

    return NextResponse.json({
      meta: {
        errors: result.errors,
        hotelsSearched: hotelIds,
        searchDuration: Date.now() - startTime,
        totalResults: result.results.length,
      },
      results: result.results,
      roomOptions: result.roomOptions,
      weather,
    });
  } catch {
    return NextResponse.json(
      { error: "Failed to fetch hotel prices. Please try again." },
      { status: 500 }
    );
  }
}
