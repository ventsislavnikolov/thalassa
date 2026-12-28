import { describe, expect, it } from "vitest";
import { getLocation } from "@/domains/locations/registry";
import { requireDefined } from "@/lib/assert";
import { checkoutFor, filterByRegion, median, priceBand } from "../comparison";
import { occupancyFor } from "../occupancy";
import {
  blueCarpet,
  compare,
  ekies,
  hotels,
  JULY,
  price,
  reinaDelMar,
  SEPTEMBER,
  twoDateScrapes,
} from "./fixtures";

describe("checkoutFor", () => {
  it("adds the nights across a month end", () => {
    expect(checkoutFor("2027-07-28", 7)).toBe("2027-08-04");
  });
});

describe("median", () => {
  it("is null without values", () => {
    expect(median([])).toBeNull();
  });

  it("takes the middle of an odd count", () => {
    expect(median([30, 10, 20])).toBe(20);
  });

  it("averages the two middle values of an even count", () => {
    expect(median([40, 10, 20, 30])).toBe(25);
  });
});

describe("priceBand", () => {
  const totals = [600, 100, 300, 500, 200, 400];

  it("calls the cheapest third cheap and the dearest third expensive", () => {
    expect(totals.map((total) => priceBand(total, totals))).toEqual([
      "expensive",
      "cheap",
      "mid",
      "expensive",
      "cheap",
      "mid",
    ]);
  });

  it("does not rank fewer than three prices", () => {
    expect(priceBand(100, [100, 900])).toBe("mid");
  });

  it("does not rank identical prices", () => {
    expect(priceBand(500, [500, 500, 500])).toBe("mid");
  });
});

describe("filterByRegion", () => {
  it("matches region, country, resort name or slug, ignoring case", () => {
    const slugs = (region: string) =>
      filterByRegion(hotels, getLocation, region).map((hotel) => hotel.slug);

    expect(slugs("bulgaria")).toEqual([reinaDelMar.slug]);
    expect(slugs(" Halkidiki ")).toContain(blueCarpet.slug);
    expect(slugs(blueCarpet.locationSlug)).toContain(blueCarpet.slug);
    expect(slugs(getLocation(ekies.locationSlug).name)).toContain(ekies.slug);
    expect(slugs("atlantis")).toEqual([]);
  });
});

describe("buildComparison", () => {
  const comparison = compare(twoDateScrapes());

  it("ranks priced hotels by their cheapest check-in", () => {
    expect(comparison.priced.map((row) => row.hotel.id)).toEqual([
      ekies.id,
      blueCarpet.id,
    ]);
    expect(comparison.priced.map((row) => row.lowest)).toEqual([1400, 4200]);
  });

  it("keeps the cheapest room on the exact check-in date", () => {
    const [july] = requireDefined(comparison.priced[0], "the Ekies row").cells;
    expect(july?.offer).toEqual({
      averagePerNight: 300,
      band: "mid",
      roomType: "Classic <Room>",
      stayTotal: 2100,
    });
    const blueCarpetRow = requireDefined(comparison.priced[1], "a second row");
    expect(blueCarpetRow.cells[0]?.offer?.stayTotal).toBe(4200);
    expect(blueCarpetRow.cells[0]?.offer?.roomType).toBeNull();
  });

  it("reports what a hotel saves between its dates", () => {
    expect(comparison.priced.map((row) => row.saving)).toEqual([700, 0]);
  });

  it("bands every price against all prices in the report", () => {
    const bands = comparison.priced.flatMap((row) =>
      row.cells.map((cell) => cell.offer?.band)
    );
    expect(bands).toEqual(["mid", "cheap", "expensive", "expensive"]);
  });

  it("links each cell to the hotel's booking page for that stay", () => {
    const cell = requireDefined(comparison.priced[0]?.cells[1], "a cell");
    expect(cell.bookingUrl).toBe(
      `${ekies.baseUrl}/?checkin=${SEPTEMBER}&checkout=2027-09-11&adults=2`
    );
  });

  it("lists unpriced hotels with the reason per date", () => {
    expect(comparison.unpriced).toHaveLength(1);
    const row = requireDefined(comparison.unpriced[0], "the unpriced row");
    expect(row.hotel.id).toBe(reinaDelMar.id);
    expect(row.lowest).toBeNull();
    expect(row.cells.map((cell) => cell.reason)).toEqual([
      "Booking site could not be read",
      "No availability",
    ]);
  });

  it("names the cheapest and most expensive stay overall", () => {
    expect(comparison.cheapest).toEqual({
      averagePerNight: 200,
      checkin: SEPTEMBER,
      hotelName: ekies.displayName,
      stayTotal: 1400,
    });
    expect(comparison.mostExpensive?.stayTotal).toBe(4200);
  });

  it("summarises each check-in date", () => {
    expect(comparison.dates).toEqual([
      {
        available: 2,
        cheapest: expect.objectContaining({ stayTotal: 2100 }),
        checkin: JULY,
        checkout: "2027-07-17",
        median: 3150,
      },
      {
        available: 2,
        cheapest: expect.objectContaining({ stayTotal: 1400 }),
        checkin: SEPTEMBER,
        checkout: "2027-09-11",
        median: 2800,
      },
    ]);
  });

  it("has no picks when nothing is priced", () => {
    const empty = compare([{ checkin: JULY, errors: [], results: [] }]);
    expect(empty.cheapest).toBeNull();
    expect(empty.mostExpensive).toBeNull();
    expect(empty.priced).toEqual([]);
    expect(empty.unpriced).toHaveLength(hotels.length);
    expect(empty.dates[0]).toMatchObject({
      available: 0,
      cheapest: null,
      median: null,
    });
  });

  it("counts every child as a child unless told how a hotel counts them", () => {
    const family = compare(
      [{ checkin: JULY, errors: [], results: [price(ekies.id, JULY, 2100)] }],
      { childAges: [2], children: 1 }
    );
    const row = requireDefined(family.priced[0], "the Ekies row");
    expect(row.guestNote).toBeNull();
    expect(row.cells[0]?.bookingUrl).toBe(
      `${ekies.baseUrl}/?checkin=${JULY}&checkout=2027-07-17&adults=2&children=1`
    );
  });

  it("uses each hotel's own count of the children", () => {
    const family = compare(
      [
        {
          checkin: JULY,
          errors: [],
          results: [
            price(ekies.id, JULY, 2100),
            price(blueCarpet.id, JULY, 9999),
          ],
        },
      ],
      { childAges: [2], children: 1 },
      (hotel) =>
        occupancyFor(
          hotel,
          hotel.id === ekies.id
            ? { childFrom: 3, kind: "band" }
            : { kind: "adults-only" },
          [2]
        )
    );

    const ekiesRow = requireDefined(family.priced[0], "the Ekies row");
    expect(ekiesRow.guestNote).toBe("Child rate from age 3: 1 infant");
    expect(ekiesRow.cells[0]?.bookingUrl).toBe(
      `${ekies.baseUrl}/?checkin=${JULY}&checkout=2027-07-17&adults=2&infants=1`
    );

    // A scraped price never overrides "does not take children".
    const excluded = requireDefined(
      family.unpriced.find((row) => row.hotel.id === blueCarpet.id),
      "the Blue Carpet row"
    );
    expect(excluded.cells[0]?.reason).toBe("Does not take children");
    // HVD is priced by age, so Reina del Mar gets the ages and no note.
    const hvd = requireDefined(
      family.unpriced.find((row) => row.hotel.id === reinaDelMar.id),
      "the Reina del Mar row"
    );
    expect(hvd.guestNote).toBeNull();
    expect(
      JSON.parse(
        new URL(
          requireDefined(hvd.cells[0], "a cell").bookingUrl
        ).searchParams.get("guests") ?? ""
      )
    ).toEqual([{ adults: 2, children: 1, children_ages: [2] }]);
  });

  it("has no saving for a hotel priced on one date only", () => {
    const single = compare([
      { checkin: JULY, errors: [], results: [price(ekies.id, JULY, 2100)] },
    ]);
    expect(single.priced[0]?.saving).toBe(0);
  });
});
