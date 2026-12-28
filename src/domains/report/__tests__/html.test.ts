import { describe, expect, it } from "vitest";
import { escapeHtml, renderReportHtml } from "../html";
import { occupancyFor } from "../occupancy";
import {
  compare,
  ekies,
  hotels,
  JULY,
  price,
  reinaDelMar,
  twoDateScrapes,
} from "./fixtures";

const GENERATED_AT = new Date(2026, 11, 18, 14, 5);

describe("escapeHtml", () => {
  it("escapes every HTML special character", () => {
    expect(escapeHtml(`<a href="x">Tom & 'Jerry'</a>`)).toBe(
      "&lt;a href=&quot;x&quot;&gt;Tom &amp; &#39;Jerry&#39;&lt;/a&gt;"
    );
  });
});

describe("renderReportHtml", () => {
  describe("with two check-in dates", () => {
    const html = renderReportHtml(compare(twoDateScrapes()), GENERATED_AT);

    it("states the stay and both dates", () => {
      expect(html).toContain(
        "7 nights, 2 adults, check-in Sat 10 Jul 2027 or Sat 4 Sep 2027"
      );
      expect(html).toContain("size: A4 portrait");
    });

    it("answers with the cheapest and most expensive stay", () => {
      expect(html).toContain(
        `<strong>Cheapest:</strong> ${ekies.displayName}, €1,400 from 4 Sep (€200 a night)`
      );
      expect(html).toContain("<strong>Most expensive:</strong>");
      expect(html).toContain("2 of 3 hotels returned a price.");
    });

    it("summarises each date", () => {
      expect(html).toContain("By check-in date");
      expect(html).toContain("<td>Sat 10 Jul 2027 to Sat 17 Jul 2027</td>");
      expect(html).toContain('<td class="num">€3,150</td>');
    });

    it("shades prices by band and stars the cheapest date", () => {
      expect(html).toContain('<td class="price cheap best">');
      expect(html).toContain('<td class="price mid">');
      expect(html).toContain('<td class="price expensive">');
      expect(html).toContain("A star marks a hotel's cheapest check-in date.");
    });

    it("shows the saving between dates, or a dash without one", () => {
      expect(html).toContain('<td class="num">€700</td>');
      expect(html).toContain(
        '<td class="num"><span class="muted">-</span></td>'
      );
    });

    it("escapes room names and links to the booking page", () => {
      expect(html).toContain('<span class="room">Classic &lt;Room&gt;</span>');
      expect(html).toContain(
        `<a href="${ekies.baseUrl}/?checkin=2027-09-04&amp;checkout=2027-09-11&amp;adults=2">Book</a>`
      );
    });

    it("lists hotels without a price and why", () => {
      expect(html).toContain(
        `<strong>${reinaDelMar.displayName}</strong> (Obzor): Booking site could not be read; No availability.`
      );
      expect(html).toContain("Open booking page</a>");
    });

    it("says when the prices were read", () => {
      expect(html).toContain("on 18 Dec 2026 at 14:05");
    });
  });

  describe("with one check-in date", () => {
    const html = renderReportHtml(
      compare(
        [
          {
            checkin: JULY,
            errors: [],
            results: [
              price(ekies.id, JULY, 2100),
              price(reinaDelMar.id, JULY, 900),
            ],
          },
        ],
        { adults: 1, children: 1, nights: 1 }
      ),
      GENERATED_AT
    );

    it("leaves out the date summary, the saving and the star", () => {
      expect(html).not.toContain("By check-in date");
      expect(html).not.toContain("Best date saves");
      expect(html).not.toContain("A star marks");
      expect(html).not.toContain(" from 10 Jul");
    });

    it("uses singular words for one night, adult and child", () => {
      expect(html).toContain("1 night, 1 adult, 1 child, check-in");
    });

    it("marks a hotel without a price inside the table row", () => {
      const partial = renderReportHtml(
        compare([
          {
            checkin: JULY,
            errors: [],
            results: [price(ekies.id, JULY, 2100)],
          },
          { checkin: "2027-07-17", errors: [], results: [] },
        ]),
        GENERATED_AT
      );
      expect(partial).toContain(
        '<td class="price none"><span class="muted">No availability</span>'
      );
    });
  });

  it("turns the page for three or more dates and counts children", () => {
    const html = renderReportHtml(
      compare(
        ["2027-07-03", JULY, "2027-07-17"].map((checkin) => ({
          checkin,
          errors: [],
          results: [price(ekies.id, checkin, 2100)],
        })),
        { children: 2 }
      ),
      GENERATED_AT
    );
    expect(html).toContain("size: A4 landscape");
    expect(html).toContain("2 adults, 2 children, check-in");
  });

  it("says so when no hotel returned a price", () => {
    const html = renderReportHtml(
      compare([
        { checkin: JULY, errors: [], results: [] },
        { checkin: "2027-07-17", errors: [], results: [] },
      ]),
      GENERATED_AT
    );
    expect(html).toContain("No hotel returned a price for this stay.");
    expect(html).not.toContain("Hotels, cheapest first");
    expect(html).toContain("<td>No prices</td>");
  });

  it("leaves out the no-price list when every hotel has a price", () => {
    const html = renderReportHtml(
      compare([
        {
          checkin: JULY,
          errors: [],
          results: hotels.map((hotel) => price(hotel.id, JULY, 2100)),
        },
      ]),
      GENERATED_AT
    );
    expect(html).not.toContain("<h2>No price</h2>");
    expect(html).toContain("3 of 3 hotels returned a price.");
  });

  it("shows the children's ages and how each hotel counted them", () => {
    const html = renderReportHtml(
      compare(
        [
          {
            checkin: JULY,
            errors: [],
            results: [price(ekies.id, JULY, 2100)],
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
      ),
      GENERATED_AT
    );
    expect(html).toContain("2 adults, 1 child (aged 2), check-in");
    expect(html).toContain(
      '<span class="muted note">Child rate from age 3: 1 infant</span>'
    );
    expect(html).toContain("Does not take children.");
    expect(html).toContain("Each hotel sets the age its child rate starts at");
  });

  it("renders unpriced hotels without a link when no date was read", () => {
    const html = renderReportHtml(compare([]), GENERATED_AT);
    expect(html).toContain(`<strong>${ekies.displayName}</strong>`);
    expect(html).not.toContain("Open booking page");
  });
});
